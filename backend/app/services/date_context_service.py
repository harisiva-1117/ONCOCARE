"""Date-scoped clinical context.

The clinical timeline is the navigation layer and stays as it is. When a doctor
selects one date, this service answers the single question *"what happened on
this day?"* by:

1. reusing :func:`build_timeline` and keeping only the rows whose date matches -
   so the drawer always shows exactly what the doctor clicked, with the same
   de-duplication rules as the timeline itself; then
2. resolving each row's ``reference_id`` back to the authoritative clinical
   record, so the drawer carries full detail rather than a one-line summary.

No clinical query is duplicated here: the timeline merge and the per-resource
rules stay in the modules that own them.
"""

from __future__ import annotations

from datetime import date, datetime, timezone
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Load, Session, joinedload

from app.models.appointment import Appointment
from app.models.care_event import CareEventType
from app.models.consultation import Consultation
from app.models.document import Document
from app.models.followup import Followup
from app.models.investigation import Investigation
from app.models.medication import Medication
from app.models.patient import Patient
from app.schemas.appointment import AppointmentRead
from app.schemas.consultation import ConsultationRead
from app.schemas.date_context import DateContext, DateContextCounts
from app.schemas.document import DateContextDocument
from app.schemas.followup import FollowupRead
from app.schemas.investigation import InvestigationRead
from app.schemas.medication import MedicationRead
from app.services.document_service import document_clinical_date
from app.services.timeline_service import build_timeline


def _by_id(rows, ids: set[UUID]) -> dict[UUID, object]:
    """Index ORM rows by id, keeping only the ids we actually need."""
    return {row.id: row for row in rows if row.id in ids}


def _ids_by_type(events, event_type: CareEventType) -> set[UUID]:
    return {
        event.reference_id
        for event in events
        if event.type == event_type.value and event.reference_id is not None
    }


def _load_records(db: Session, patient: Patient, events) -> dict[str, list]:
    """Load the full clinical records referenced by `events`, grouped by type."""
    pid = patient.id

    consultation_ids = _ids_by_type(events, CareEventType.CONSULTATION)
    appointment_ids = _ids_by_type(events, CareEventType.APPOINTMENT)
    investigation_ids = _ids_by_type(events, CareEventType.INVESTIGATION)
    medication_ids = _ids_by_type(events, CareEventType.MEDICATION)
    followup_ids = _ids_by_type(events, CareEventType.FOLLOWUP)
    document_ids = _ids_by_type(events, CareEventType.DOCUMENT)

    # A stored care event may point at a record that has since been deleted, so
    # each query is scoped to the patient's own rows as well as the referenced
    # ids. Nothing outside this patient can ever be loaded.
    def scoped(model, ids, loaders=()):
        """Load this patient's own rows for `ids`, eagerly loading relationships.

        Every query is scoped to the patient's rows as well as the referenced
        ids, so a stale ``reference_id`` can never pull in another patient's
        record.
        """
        if not ids:
            return []
        if isinstance(loaders, Load):
            loaders = (loaders,)
        return list(
            db.scalars(
                select(model).where(model.patient_id == pid, model.id.in_(ids))
                .options(*loaders)
            )
            .unique()
            .all()
        )

    consultations = sorted(
        _by_id(
            scoped(
                Consultation,
                consultation_ids,
                loaders=(
                    joinedload(Consultation.patient).joinedload(Patient.user),
                    joinedload(Consultation.doctor),
                ),
            ),
            consultation_ids,
        ).values(),
        key=lambda row: row.consultation_date,
    )

    appointments = sorted(
        _by_id(
            scoped(
                Appointment,
                appointment_ids,
                loaders=(
                    joinedload(Appointment.patient).joinedload(Patient.user),
                    joinedload(Appointment.doctor),
                ),
            ),
            appointment_ids,
        ).values(),
        key=lambda row: row.appointment_date,
    )

    investigations = sorted(
        _by_id(
            scoped(
                Investigation,
                investigation_ids,
                loaders=joinedload(Investigation.patient).joinedload(Patient.user),
            ),
            investigation_ids,
        ).values(),
        key=lambda row: (row.investigation_date or date.min, row.name.lower()),
    )

    medications = sorted(
        _by_id(
            scoped(
                Medication,
                medication_ids,
                loaders=joinedload(Medication.patient).joinedload(Patient.user),
            ),
            medication_ids,
        ).values(),
        key=lambda row: (row.start_date or date.min, row.name.lower()),
    )

    followups = sorted(
        _by_id(
            scoped(
                Followup,
                followup_ids,
                loaders=(
                    joinedload(Followup.patient).joinedload(Patient.user),
                    joinedload(Followup.doctor),
                ),
            ),
            followup_ids,
        ).values(),
        key=lambda row: (row.due_date or date.min, row.title.lower()),
    )

    documents = sorted(
        _by_id(
            scoped(
                Document,
                document_ids,
                loaders=(joinedload(Document.patient), joinedload(Document.uploader)),
            ),
            document_ids,
        ).values(),
        key=lambda row: (document_clinical_date(row), row.file_name.lower()),
    )

    return {
        "consultations": consultations,
        "appointments": appointments,
        "investigations": investigations,
        "medications": medications,
        "followups": followups,
        "documents": documents,
    }


def _previous_event_date(events, target: date) -> date | None:
    """Nearest earlier timeline date, or None when the target is the first one."""
    earlier = [event.date for event in events if event.date < target]
    return max(earlier) if earlier else None


def build_date_context(db: Session, patient: Patient, target: date) -> DateContext:
    """Return every clinical record for `patient` recorded on `target`.

    A date with no activity is valid and returns empty lists rather than a 404,
    so the drawer can explain what it found (and offer an upload) instead of
    failing.
    """
    all_events = build_timeline(db, patient)
    day_events = [event for event in all_events if event.date == target]
    records = _load_records(db, patient, day_events)

    # Every document dated to `target` must appear, even one whose timeline row
    # was stored manually rather than derived: the date is the grouping key.
    known_document_ids = {doc.id for doc in records["documents"]}
    extra_documents = [
        doc
        for doc in db.scalars(
            select(Document)
            .where(Document.patient_id == patient.id)
            .options(joinedload(Document.patient), joinedload(Document.uploader))
        ).unique().all()
        if document_clinical_date(doc) == target and doc.id not in known_document_ids
    ]
    records["documents"].extend(extra_documents)

    documents = [
        DateContextDocument.from_model(doc, uploader=doc.uploader)
        for doc in records["documents"]
    ]

    counts = DateContextCounts(
        clinical_events=len(day_events),
        consultations=len(records["consultations"]),
        appointments=len(records["appointments"]),
        investigations=len(records["investigations"]),
        medications=len(records["medications"]),
        followups=len(records["followups"]),
        documents=len(documents),
    )

    has_doctor_note = any(
        doc.document_type.value == "clinical_note"
        and getattr(doc.uploader, "role", None) is not None
        and doc.uploader.role.value == "doctor"
        for doc in records["documents"]
    )

    return DateContext(
        date=target,
        patient_id=patient.id,
        patient_code=patient.patient_code,
        patient_name=patient.user.name if patient.user else None,
        counts=counts,
        events=day_events,
        consultations=[ConsultationRead.from_model(row) for row in records["consultations"]],
        appointments=[AppointmentRead.from_model(row) for row in records["appointments"]],
        investigations=[
            InvestigationRead.from_model(row) for row in records["investigations"]
        ],
        medications=[MedicationRead.from_model(row) for row in records["medications"]],
        followups=[FollowupRead.from_model(row) for row in records["followups"]],
        documents=documents,
        previous_event_date=_previous_event_date(all_events, target),
        has_doctor_note=has_doctor_note,
        generated_at=datetime.now(timezone.utc),
    )


__all__ = ["build_date_context"]