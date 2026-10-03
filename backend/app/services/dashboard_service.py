"""Dashboard aggregation for both portals (doctor and patient)."""

from __future__ import annotations

from datetime import date, datetime, timedelta, timezone

from sqlalchemy import Select, func, select
from sqlalchemy.orm import Session, joinedload, selectinload

from app.core.deps import assigned_patient_ids_query
from app.models.appointment import Appointment, AppointmentStatus
from app.models.care_event import CareEvent
from app.models.consultation import Consultation
from app.models.document import Document
from app.models.followup import Followup, FollowupStatus
from app.models.investigation import Investigation, InvestigationStatus
from app.models.medication import Medication, MedicationStatus
from app.models.patient import Patient
from app.models.user import User
from app.schemas.appointment import AppointmentRead
from app.schemas.care_event import TimelineItem
from app.schemas.document import DocumentListItem
from app.schemas.followup import FollowupRead
from app.schemas.patient import PatientSummary


def _now() -> datetime:
    return datetime.now(timezone.utc)


# ============================================================== doctor dashboard
def get_doctor_dashboard(db: Session, doctor: User, timeline_days: int = 30) -> dict:
    """Aggregated counters + worklists for the doctor portal."""
    assigned: Select = assigned_patient_ids_query(doctor.id)
    today = date.today()

    def _count(model, *conditions) -> int:
        return (
            db.scalar(
                select(func.count(model.id)).where(model.patient_id.in_(assigned), *conditions)
            )
            or 0
        )

    total_patients = (
        db.scalar(select(func.count(Patient.id)).where(Patient.id.in_(assigned))) or 0
    )

    day_start = datetime.combine(today, datetime.min.time(), tzinfo=timezone.utc)
    day_end = day_start + timedelta(days=1)
    todays_appointments = (
        db.scalar(
            select(func.count(Appointment.id)).where(
                Appointment.doctor_id == doctor.id,
                Appointment.appointment_date >= day_start,
                Appointment.appointment_date < day_end,
                Appointment.status == AppointmentStatus.SCHEDULED,
            )
        )
        or 0
    )

    today_appointments_rows = db.scalars(
        select(Appointment)
        .where(
            Appointment.doctor_id == doctor.id,
            Appointment.appointment_date >= day_start,
            Appointment.appointment_date < day_end,
        )
        .options(joinedload(Appointment.patient), joinedload(Appointment.doctor))
        .order_by(Appointment.appointment_date.asc())
    ).unique().all()

    pending_followups_rows = db.scalars(
        select(Followup)
        .where(
            Followup.patient_id.in_(assigned),
            Followup.status == FollowupStatus.PENDING,
        )
        .options(joinedload(Followup.patient), joinedload(Followup.doctor))
        .order_by(Followup.due_date.asc().nulls_last())
        .limit(10)
    ).unique().all()

    missed_followups_rows = db.scalars(
        select(Followup)
        .where(
            Followup.patient_id.in_(assigned),
            Followup.status == FollowupStatus.MISSED,
        )
        .options(joinedload(Followup.patient), joinedload(Followup.doctor))
        .order_by(Followup.due_date.asc().nulls_last())
        .limit(10)
    ).unique().all()

    # ------------------------------------------------------------- recent patients
    last_activity = (
        select(
            Appointment.patient_id.label("patient_id"),
            func.max(Appointment.appointment_date).label("last_seen"),
        )
        .where(Appointment.patient_id.in_(assigned))
        .group_by(Appointment.patient_id)
        .subquery()
    )
    recent_rows = db.execute(
        select(Patient, last_activity.c.last_seen)
        .join(last_activity, last_activity.c.patient_id == Patient.id)
        .options(joinedload(Patient.user))
        .order_by(last_activity.c.last_seen.desc())
        .limit(5)
    ).unique().all()

    recent_patients = [
        {
            **_patient_card(patient),
            "last_activity": last_seen.isoformat() if last_seen else None,
        }
        for patient, last_seen in recent_rows
    ]

    # ----------------------------------------------- patients requiring attention
    attention = _patients_requiring_attention(db, assigned, today, limit=10)

    return {
        "generated_at": _now(),
        "total_patients": total_patients,
        "pending_followups": _count(Followup, Followup.status == FollowupStatus.PENDING),
        "missed_followups": _count(Followup, Followup.status == FollowupStatus.MISSED),
        "completed_followups": _count(Followup, Followup.status == FollowupStatus.COMPLETED),
        "cancelled_followups": _count(Followup, Followup.status == FollowupStatus.CANCELLED),
        "high_priority_followups": _count(
            Followup,
            Followup.status == FollowupStatus.PENDING,
            Followup.priority == "high",
        ),
        "overdue_followups": _count(
            Followup,
            Followup.status == FollowupStatus.PENDING,
            Followup.due_date.is_not(None),
            Followup.due_date < today,
        ),
        "pending_investigations": _count(
            Investigation,
            Investigation.status.in_(
                [InvestigationStatus.ORDERED, InvestigationStatus.PENDING]
            ),
        ),
        "todays_appointments": todays_appointments,
        "scheduled_appointments_upcoming": (
            db.scalar(
                select(func.count(Appointment.id)).where(
                    Appointment.doctor_id == doctor.id,
                    Appointment.status == AppointmentStatus.SCHEDULED,
                    Appointment.appointment_date >= _now(),
                )
            )
            or 0
        ),
        "total_documents": _count(Document),
        "recent_patients": recent_patients,
        "patients_requiring_attention": attention,
        "todays_appointment_list": [
            AppointmentRead.from_model(row, today).model_dump(mode="json")
            for row in today_appointments_rows
        ],
        "pending_followup_list": [FollowupRead.from_model(f).model_dump(mode="json") for f in pending_followups_rows],
        "missed_followup_list": [FollowupRead.from_model(f).model_dump(mode="json") for f in missed_followups_rows],
        "window_days": timeline_days,
    }


def _patient_card(patient: Patient) -> dict:
    return PatientSummary(
        id=patient.id,
        patient_code=patient.patient_code,
        name=patient.user.name if patient.user else None,
        gender=patient.gender,
        age=_age(patient),
    ).model_dump(mode="json")


def _age(patient: Patient) -> int | None:
    if not patient.date_of_birth:
        return None
    today = date.today()
    return today.year - patient.date_of_birth.year - (
        (today.month, today.day) < (patient.date_of_birth.month, patient.date_of_birth.day)
    )


def _patients_requiring_attention(
    db: Session, assigned: Select, today: date, limit: int = 10
) -> list[dict]:
    """Worklist based purely on administrative signals (not clinical risk)."""
    missed_by_patient = dict(
        db.execute(
            select(Followup.patient_id, func.count(Followup.id))
            .where(
                Followup.patient_id.in_(assigned),
                Followup.status == FollowupStatus.MISSED,
            )
            .group_by(Followup.patient_id)
        ).all()
    )
    overdue_by_patient = dict(
        db.execute(
            select(Followup.patient_id, func.count(Followup.id))
            .where(
                Followup.patient_id.in_(assigned),
                Followup.status == FollowupStatus.PENDING,
                Followup.due_date.is_not(None),
                Followup.due_date < today,
            )
            .group_by(Followup.patient_id)
        ).all()
    )
    pending_inv_by_patient = dict(
        db.execute(
            select(Investigation.patient_id, func.count(Investigation.id))
            .where(
                Investigation.patient_id.in_(assigned),
                Investigation.status.in_(
                    [InvestigationStatus.ORDERED, InvestigationStatus.PENDING]
                ),
            )
            .group_by(Investigation.patient_id)
        ).all()
    )

    scores: dict[object, int] = {}
    for mapping, weight in (
        (missed_by_patient, 40),
        (overdue_by_patient, 25),
        (pending_inv_by_patient, 10),
    ):
        for patient_id, count in mapping.items():
            scores[patient_id] = scores.get(patient_id, 0) + weight * min(int(count), 5)

    if not scores:
        return []

    ordered_ids = sorted(scores, key=lambda pid: scores[pid], reverse=True)[:limit]
    patients = db.scalars(
        select(Patient)
        .where(Patient.id.in_(ordered_ids))
        .options(joinedload(Patient.user))
    ).unique().all()
    by_id = {p.id: p for p in patients}

    result = []
    for patient_id in ordered_ids:
        patient = by_id.get(patient_id)
        if patient is None:
            continue
        reasons: list[str] = []
        if missed_by_patient.get(patient_id):
            reasons.append(f"{missed_by_patient[patient_id]} missed follow-up(s)")
        if overdue_by_patient.get(patient_id):
            reasons.append(f"{overdue_by_patient[patient_id]} overdue follow-up(s)")
        if pending_inv_by_patient.get(patient_id):
            reasons.append(
                f"{pending_inv_by_patient[patient_id]} investigation(s) awaiting results"
            )
        result.append(
            {
                **_patient_card(patient),
                "reasons": reasons,
                "attention_score": scores[patient_id],
            }
        )
    return result


# ============================================================= patient dashboard
def get_patient_dashboard(db: Session, patient: Patient) -> dict:
    """Everything shown on the patient portal home screen - own data only."""
    now = _now()

    next_appointment = db.scalar(
        select(Appointment)
        .where(
            Appointment.patient_id == patient.id,
            Appointment.status == AppointmentStatus.SCHEDULED,
            Appointment.appointment_date >= now,
        )
        .options(selectinload(Appointment.doctor))
        .order_by(Appointment.appointment_date.asc())
        .limit(1)
    )

    pending_followups = db.scalars(
        select(Followup)
        .where(Followup.patient_id == patient.id, Followup.status == FollowupStatus.PENDING)
        .options(joinedload(Followup.patient), joinedload(Followup.doctor))
        .order_by(Followup.due_date.asc().nulls_last())
    ).unique().all()

    pending_investigations = db.scalars(
        select(Investigation)
        .where(
            Investigation.patient_id == patient.id,
            Investigation.status.in_([InvestigationStatus.ORDERED, InvestigationStatus.PENDING]),
        )
        .order_by(Investigation.investigation_date.asc().nulls_last())
    ).all()

    recent_documents = db.scalars(
        select(Document)
        .where(Document.patient_id == patient.id)
        .order_by(Document.created_at.desc())
        .limit(10)
    ).all()

    recent_care_events = db.scalars(
        select(CareEvent)
        .where(CareEvent.patient_id == patient.id)
        .order_by(CareEvent.event_date.desc(), CareEvent.created_at.desc())
        .limit(15)
    ).all()

    upcoming_appointments = db.scalars(
        select(Appointment)
        .where(
            Appointment.patient_id == patient.id,
            Appointment.appointment_date >= now,
            Appointment.status != AppointmentStatus.CANCELLED,
        )
        .options(selectinload(Appointment.doctor))
        .order_by(Appointment.appointment_date.asc())
        .limit(5)
    ).unique().all()

    counts = {
        "total_appointments": db.scalar(
            select(func.count(Appointment.id)).where(Appointment.patient_id == patient.id)
        )
        or 0,
        "total_consultations": db.scalar(
            select(func.count()).select_from(Consultation).where(
                Consultation.patient_id == patient.id
            )
        )
        or 0,
        "total_documents": db.scalar(
            select(func.count(Document.id)).where(Document.patient_id == patient.id)
        )
        or 0,
        "active_medications": db.scalar(
            select(func.count(Medication.id)).where(
                Medication.patient_id == patient.id,
                Medication.status == MedicationStatus.ACTIVE,
            )
        )
        or 0,
        "missed_followups": db.scalar(
            select(func.count(Followup.id)).where(
                Followup.patient_id == patient.id,
                Followup.status == FollowupStatus.MISSED,
            )
        )
        or 0,
        "completed_followups": db.scalar(
            select(func.count(Followup.id)).where(
                Followup.patient_id == patient.id,
                Followup.status == FollowupStatus.COMPLETED,
            )
        )
        or 0,
    }

    return {
        "generated_at": now,
        "patient": _patient_card(patient),
        "next_appointment": (
            AppointmentRead.from_model(next_appointment).model_dump(mode="json")
            if next_appointment
            else {}
        ),
        "upcoming_appointments": [
            AppointmentRead.from_model(a).model_dump(mode="json") for a in upcoming_appointments
        ],
        "pending_followups": [
            FollowupRead.from_model(f).model_dump(mode="json") for f in pending_followups
        ],
        "pending_investigations": [
            _investigation_card(inv) for inv in pending_investigations
        ],
        "recent_documents": [
            DocumentListItem.model_validate(doc, from_attributes=True).model_dump(mode="json")
            for doc in recent_documents
        ],
        "recent_care_events": [
            TimelineItem(
                date=event.event_date,
                type=event.event_type.value,
                title=event.title,
                description=event.description,
                source=event.source,
                reference_id=event.reference_id,
            ).model_dump(mode="json")
            for event in recent_care_events
        ],
        "counts": counts,
    }


def _investigation_card(inv: Investigation) -> dict:
    return {
        "id": str(inv.id),
        "name": inv.name,
        "category": inv.category,
        "investigation_date": inv.investigation_date.isoformat() if inv.investigation_date else None,
        "status": inv.status.value,
        "result_summary": inv.result_summary,
    }


def doctor_patient_scope(db: Session, doctor: User) -> Select:
    return assigned_patient_ids_query(doctor.id)


__all__ = [
    "doctor_patient_scope",
    "get_doctor_dashboard",
    "get_patient_dashboard",
]