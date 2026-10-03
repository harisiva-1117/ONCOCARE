"""Consultation service - history CRUD plus the consultation-readiness aggregation.

This module is a *deterministic data aggregation layer*: everything below is
computed from PostgreSQL rows only. An LLM/RAG step can be bolted on later by
taking `ConsultationReadiness` as input - no endpoint currently requires it.
"""

from __future__ import annotations

from datetime import date, datetime, timedelta, timezone

from fastapi import HTTPException, status
from sqlalchemy import Select, func, select
from sqlalchemy.orm import Session, joinedload, selectinload

from app.core.deps import ensure_self_doctor_id
from app.models.appointment import Appointment, AppointmentStatus
from app.models.care_event import CareEventSource, CareEventType
from app.models.consultation import Consultation
from app.models.document import Document
from app.models.followup import Followup, FollowupStatus
from app.models.investigation import Investigation, InvestigationStatus
from app.models.medication import Medication, MedicationStatus
from app.models.patient import Patient
from app.models.user import User, UserRole
from app.schemas.consultation import (
    ConsultationCreate,
    ConsultationReadiness,
    ConsultationSummary,
    ConsultationUpdate,
    ReadinessAppointment,
    ReadinessConsultation,
    ReadinessDocument,
    ReadinessFollowup,
    ReadinessInvestigation,
    ReadinessMedication,
)
from app.services.timeline_service import (
    build_timeline,
    delete_care_event_by_reference,
    record_care_event,
)

RECENT_INVESTIGATION_WINDOW_DAYS = 90
PREVIOUS_CONSULTATION_LIMIT = 5
RECENT_INVESTIGATION_LIMIT = 10
MEDICATION_LIMIT = 20
FOLLOWUP_LIMIT = 20


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _age_string(patient: Patient) -> str:
    if not patient.date_of_birth:
        return "age unknown"
    today = date.today()
    years = today.year - patient.date_of_birth.year - (
        (today.month, today.day) < (patient.date_of_birth.month, patient.date_of_birth.day)
    )
    return f"{years} years"


# ------------------------------------------------------------------- access rules
def ensure_consultation_access(db: Session, user: User, consultation: Consultation) -> Consultation:
    if user.role == UserRole.PATIENT:
        patient = consultation.patient
        if patient is None or patient.user_id != user.id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You are not allowed to access another patient's information",
            )
        return consultation

    if consultation.doctor_id != user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This consultation belongs to another doctor",
        )
    return consultation


def get_consultation(db: Session, user: User, consultation_id) -> Consultation:
    consultation = db.get(Consultation, consultation_id)
    if consultation is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Consultation not found"
        )
    return ensure_consultation_access(db, user, consultation)


# ----------------------------------------------------------------------- queries
def list_consultations(
    db: Session,
    *,
    patient_ids: Select,
    skip: int = 0,
    limit: int = 50,
) -> tuple[list[Consultation], int]:
    stmt = (
        select(Consultation)
        .where(Consultation.patient_id.in_(patient_ids))
        .options(joinedload(Consultation.patient), joinedload(Consultation.doctor))
        .order_by(Consultation.consultation_date.desc())
    )
    total = (
        db.scalar(
            select(func.count(Consultation.id)).where(Consultation.patient_id.in_(patient_ids))
        )
        or 0
    )
    rows = db.scalars(stmt.offset(skip).limit(limit)).unique().all()
    return list(rows), total


def get_patient_consultations(db: Session, patient_id, limit: int | None = None) -> list[Consultation]:
    stmt = (
        select(Consultation)
        .where(Consultation.patient_id == patient_id)
        .options(selectinload(Consultation.doctor))
        .order_by(Consultation.consultation_date.desc())
    )
    if limit:
        stmt = stmt.limit(limit)
    return list(db.scalars(stmt).unique().all())


# ------------------------------------------------------------------------ writes
def create_consultation(db: Session, payload: ConsultationCreate, doctor: User) -> Consultation:
    # A client supplied doctor_id is never trusted: the record always belongs to
    # the authenticated doctor.
    ensure_self_doctor_id(doctor, payload.doctor_id)
    consultation = Consultation(
        patient_id=payload.patient_id,
        doctor_id=doctor.id,
        consultation_date=payload.consultation_date,
        appointment_id=payload.appointment_id,
        chief_complaint=payload.chief_complaint,
        summary=payload.summary,
        key_changes=payload.key_changes,
        pending_actions=payload.pending_actions,
        missing_information=payload.missing_information,
        follow_up_date=payload.follow_up_date,
    )
    db.add(consultation)
    db.flush()

    record_care_event(
        db,
        patient_id=consultation.patient_id,
        event_type=CareEventType.CONSULTATION,
        event_date=consultation.consultation_date.date(),
        title=consultation.chief_complaint or "Consultation",
        description=consultation.summary,
        source=CareEventSource.DOCTOR,
        reference_id=consultation.id,
    )
    db.refresh(consultation)
    return consultation


def update_consultation(db: Session, consultation: Consultation, payload: ConsultationUpdate) -> Consultation:
    data = payload.model_dump(exclude_unset=True)
    # Defence in depth: ownership must never change through an update.
    data.pop("doctor_id", None)
    data.pop("patient_id", None)
    for field, value in data.items():
        setattr(consultation, field, value)
    db.flush()

    record_care_event(
        db,
        patient_id=consultation.patient_id,
        event_type=CareEventType.CONSULTATION,
        event_date=consultation.consultation_date.date(),
        title=consultation.chief_complaint or "Consultation",
        description=consultation.summary,
        source=CareEventSource.DOCTOR,
        reference_id=consultation.id,
    )
    db.refresh(consultation)
    return consultation


def delete_consultation(db: Session, consultation: Consultation) -> None:
    delete_care_event_by_reference(db, CareEventType.CONSULTATION, consultation.id)
    db.delete(consultation)
    db.flush()


# ------------------------------------------------------- readiness aggregation
def _split_lines(value: str | None) -> list[str]:
    if not value:
        return []
    return [line.strip(" -*\t") for line in value.replace("\r", "").split("\n") if line.strip(" -*\t")]


def _investigations(db: Session, patient_id) -> list[Investigation]:
    return list(
        db.scalars(
            select(Investigation)
            .where(Investigation.patient_id == patient_id)
            .order_by(Investigation.investigation_date.desc().nulls_last())
        ).all()
    )


def _medications(db: Session, patient_id) -> list[Medication]:
    return list(
        db.scalars(
            select(Medication)
            .where(Medication.patient_id == patient_id)
            .order_by(Medication.start_date.desc().nulls_last())
            .limit(MEDICATION_LIMIT)
        ).all()
    )


def _followups(db: Session, patient_id) -> list[Followup]:
    return list(
        db.scalars(
            select(Followup)
            .where(Followup.patient_id == patient_id)
            .order_by(Followup.due_date.asc().nulls_last())
            .limit(FOLLOWUP_LIMIT)
        ).all()
    )


def _documents(db: Session, patient_id) -> list[Document]:
    return list(
        db.scalars(
            select(Document)
            .where(Document.patient_id == patient_id)
            .order_by(Document.created_at.desc())
            .limit(20)
        ).all()
    )


def _next_appointment(db: Session, patient_id) -> Appointment | None:
    return db.scalar(
        select(Appointment)
        .where(
            Appointment.patient_id == patient_id,
            Appointment.status == AppointmentStatus.SCHEDULED,
            Appointment.appointment_date >= _now(),
        )
        .options(selectinload(Appointment.doctor))
        .order_by(Appointment.appointment_date.asc())
        .limit(1)
    )


def build_readiness(db: Session, patient: Patient) -> ConsultationReadiness:
    """Aggregate everything a clinician needs before the next consultation."""
    consultations = get_patient_consultations(db, patient.id)
    previous = consultations[:PREVIOUS_CONSULTATION_LIMIT]
    last_consultation = previous[0] if previous else None
    last_visit_date = last_consultation.consultation_date.date() if last_consultation else None

    investigations = _investigations(db, patient.id)
    cutoff = date.today() - timedelta(days=RECENT_INVESTIGATION_WINDOW_DAYS)
    recent = [
        inv
        for inv in investigations
        if inv.status == InvestigationStatus.COMPLETED
        and (inv.investigation_date or inv.created_at.date()) >= cutoff
    ][:RECENT_INVESTIGATION_LIMIT]
    pending_investigations = [
        inv
        for inv in investigations
        if inv.status in (InvestigationStatus.ORDERED, InvestigationStatus.PENDING)
    ]

    medications = _medications(db, patient.id)
    active_medications = [m for m in medications if m.status == MedicationStatus.ACTIVE]

    followups = _followups(db, patient.id)
    pending_followups = [f for f in followups if f.status == FollowupStatus.PENDING]
    overdue_followups = [f for f in pending_followups if f.is_overdue()]

    documents = _documents(db, patient.id)
    next_appointment = _next_appointment(db, patient.id)

    # ---------------------------------------------------------- key changes
    key_changes: list[str] = []
    if last_consultation:
        key_changes.extend(_split_lines(last_consultation.key_changes))
        if not _split_lines(last_consultation.key_changes) and last_consultation.summary:
            key_changes.append(last_consultation.summary.strip())
    if last_visit_date:
        for inv in investigations:
            inv_date = inv.investigation_date or inv.created_at.date()
            if inv_date > last_visit_date and inv.status == InvestigationStatus.COMPLETED:
                result = f" ({inv.result_summary})" if inv.result_summary else ""
                key_changes.append(f"Investigation '{inv.name}' completed on {inv_date}{result}")
        for med in medications:
            start = med.start_date
            if start and start > last_visit_date:
                key_changes.append(f"Medication '{med.name}' started on {start}")
            if med.status == MedicationStatus.STOPPED and med.end_date and med.end_date > last_visit_date:
                key_changes.append(f"Medication '{med.name}' stopped on {med.end_date}")
    if not key_changes and last_consultation:
        key_changes.append("No changes recorded since the previous visit.")

    # --------------------------------------------------- missing information
    missing: list[str] = []
    if not consultations:
        missing.append("No previous consultation has been recorded for this patient.")
    if not investigations:
        missing.append("No investigations on record.")
    elif not any(inv.status == InvestigationStatus.COMPLETED for inv in investigations):
        missing.append("No completed investigation results are available yet.")
    if not medications:
        missing.append("No medication history on record.")
    if not documents:
        missing.append("No referral, discharge or lab documents uploaded.")
    for inv in pending_investigations:
        missing.append(f"Awaiting the result of '{inv.name}' (status: {inv.status.value}).")
    for followup in overdue_followups:
        missing.append(f"Follow-up action '{followup.title}' was due on {followup.due_date}.")
    if last_consultation:
        missing.extend(_split_lines(last_consultation.missing_information))

    # ------------------------------------------------------- patient summary
    gender = patient.gender.value if patient.gender else "unspecified"
    summary_parts = [
        f"{patient.patient_code} - {patient_display_name(patient) or 'Unnamed patient'}, "
        f"{_age_string(patient)} {gender}."
    ]
    if last_consultation:
        summary_parts.append(
            f"{len(consultations)} consultation(s) on record; last visit "
            f"{last_visit_date} by {getattr(last_consultation.doctor, 'name', 'unknown doctor')}."
        )
        if last_consultation.summary:
            summary_parts.append(f"Last summary: {last_consultation.summary.strip()}")
    else:
        summary_parts.append("This is the first recorded consultation for the patient.")
    summary_parts.append(f"{len(active_medications)} active medication(s).")
    summary_parts.append(
        f"{len(pending_investigations)} investigation(s) awaiting results, "
        f"{len(pending_followups)} follow-up action(s) pending"
        + (f" ({len(overdue_followups)} overdue)" if overdue_followups else "")
        + "."
    )
    if next_appointment:
        summary_parts.append(
            f"Next appointment: {next_appointment.appointment_date.isoformat()}."
        )
    patient_summary = " ".join(summary_parts)

    score, ready = _readiness_score(
        has_consultations=bool(consultations),
        has_completed_investigation=any(
            inv.status == InvestigationStatus.COMPLETED for inv in investigations
        ),
        has_medications=bool(medications),
        has_documents=bool(documents),
        pending_investigation_count=len(pending_investigations),
        overdue_followup_count=len(overdue_followups),
    )

    return ConsultationReadiness(
        patient_id=patient.id,
        patient_code=patient.patient_code,
        patient_name=patient_display_name(patient),
        patient_summary=patient_summary,
        readiness_score=score,
        ready_for_consultation=ready,
        last_consultation_date=last_visit_date,
        next_appointment=next_appointment.appointment_date if next_appointment else None,
        key_changes_since_last_visit=key_changes,
        recent_investigations=[
            ReadinessInvestigation(
                id=inv.id,
                name=inv.name,
                category=inv.category,
                investigation_date=inv.investigation_date,
                status=inv.status,
                result_summary=inv.result_summary,
            )
            for inv in recent
        ],
        medication_history=[
            ReadinessMedication(
                id=med.id,
                name=med.name,
                dosage=med.dosage,
                frequency=med.frequency,
                start_date=med.start_date,
                end_date=med.end_date,
                status=med.status,
            )
            for med in medications
        ],
        pending_investigations=[
            ReadinessInvestigation(
                id=inv.id,
                name=inv.name,
                category=inv.category,
                investigation_date=inv.investigation_date,
                status=inv.status,
                result_summary=inv.result_summary,
            )
            for inv in pending_investigations
        ],
        pending_followups=[
            ReadinessFollowup(
                id=f.id,
                title=f.title,
                description=f.description,
                due_date=f.due_date,
                status=f.status,
                priority=f.priority,
                is_overdue=f.is_overdue(),
            )
            for f in pending_followups
        ],
        previous_consultations=[
            ReadinessConsultation(
                id=c.id,
                consultation_date=c.consultation_date,
                doctor_name=getattr(c.doctor, "name", None),
                summary=c.summary,
                key_changes=c.key_changes,
                pending_actions=c.pending_actions,
                missing_information=c.missing_information,
            )
            for c in previous
        ],
        missing_information=missing,
        documents=[
            ReadinessDocument(
                id=doc.id,
                file_name=doc.file_name,
                document_type=doc.document_type,
                created_at=doc.created_at,
                has_extracted_text=bool(doc.extracted_text),
            )
            for doc in documents
        ],
        upcoming_appointments=[
            ReadinessAppointment(
                id=a.id,
                appointment_date=a.appointment_date,
                appointment_type=a.appointment_type,
                status=a.status,
                doctor_name=getattr(a.doctor, "name", None),
            )
            for a in db.scalars(
                select(Appointment)
                .where(
                    Appointment.patient_id == patient.id,
                    Appointment.status == AppointmentStatus.SCHEDULED,
                    Appointment.appointment_date >= _now(),
                )
                .options(selectinload(Appointment.doctor))
                .order_by(Appointment.appointment_date.asc())
                .limit(5)
            ).unique().all()
        ],
        timeline=build_timeline(db, patient),
        generated_at=_now(),
    )


def _readiness_score(
    *,
    has_consultations: bool,
    has_completed_investigation: bool,
    has_medications: bool,
    has_documents: bool,
    pending_investigation_count: int,
    overdue_followup_count: int,
) -> tuple[int, bool]:
    """Information-completeness score (0-100). NOT a clinical risk score."""
    score = 100
    if not has_consultations:
        score -= 25
    if not has_completed_investigation:
        score -= 20
    if not has_medications:
        score -= 15
    if not has_documents:
        score -= 15
    score -= min(pending_investigation_count, 3) * 5
    score -= min(overdue_followup_count, 3) * 10
    score = max(0, min(100, score))
    return score, score >= 70


def build_summary(db: Session, patient: Patient) -> ConsultationSummary:
    """Condensed snapshot used by the patient dashboard / AI prompt builder."""
    consultations = get_patient_consultations(db, patient.id)
    last = consultations[0] if consultations else None

    total_consultations = (
        db.scalar(select(func.count(Consultation.id)).where(Consultation.patient_id == patient.id))
        or 0
    )
    active_medications = (
        db.scalar(
            select(func.count(Medication.id)).where(
                Medication.patient_id == patient.id,
                Medication.status == MedicationStatus.ACTIVE,
            )
        )
        or 0
    )
    pending_investigations = (
        db.scalar(
            select(func.count(Investigation.id)).where(
                Investigation.patient_id == patient.id,
                Investigation.status.in_(
                    [InvestigationStatus.ORDERED, InvestigationStatus.PENDING]
                ),
            )
        )
        or 0
    )
    open_followups = (
        db.scalar(
            select(func.count(Followup.id)).where(
                Followup.patient_id == patient.id,
                Followup.status == FollowupStatus.PENDING,
            )
        )
        or 0
    )
    documents_on_file = (
        db.scalar(select(func.count(Document.id)).where(Document.patient_id == patient.id)) or 0
    )
    next_appointment = _next_appointment(db, patient.id)

    readiness = build_readiness(db, patient)

    return ConsultationSummary(
        patient_id=patient.id,
        patient_code=patient.patient_code,
        patient_name=patient_display_name(patient),
        total_consultations=total_consultations,
        last_consultation_date=last.consultation_date.date() if last else None,
        last_consultation_doctor=getattr(last.doctor, "name", None) if last else None,
        last_summary=last.summary if last else None,
        last_key_changes=last.key_changes if last else None,
        last_pending_actions=last.pending_actions if last else None,
        last_missing_information=last.missing_information if last else None,
        next_appointment=next_appointment.appointment_date if next_appointment else None,
        active_medications=active_medications,
        pending_investigations=pending_investigations,
        open_followups=open_followups,
        documents_on_file=documents_on_file,
        readiness_score=readiness.readiness_score,
        generated_at=_now(),
    )


def patient_display_name(patient: Patient) -> str | None:
    return patient.user.name if patient.user else None


__all__ = [
    "build_readiness",
    "build_summary",
    "create_consultation",
    "delete_consultation",
    "ensure_consultation_access",
    "get_consultation",
    "get_patient_consultations",
    "list_consultations",
    "patient_display_name",
    "update_consultation",
]