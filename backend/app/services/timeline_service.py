"""Timeline service.

The patient journey timeline is built by *merging* two sources:

1. the denormalised ``care_events`` table (written by ``record_care_event`` on
   every create/update, and editable manually), and
2. the authoritative clinical tables (consultations, investigations,
   medications, appointments, follow-ups, documents).

Merging guarantees the timeline never has gaps, while de-duplicating on
``(event_type, reference_id)`` guarantees it never repeats an event. An optional
AI enrichment layer can later be appended as an extra pass without changing the
contract of this module.
"""

from __future__ import annotations

from datetime import date, datetime, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.models.appointment import Appointment
from app.models.care_event import CareEvent, CareEventSource, CareEventType
from app.models.consultation import Consultation
from app.models.document import Document
from app.models.followup import Followup
from app.models.investigation import Investigation
from app.models.medication import Medication
from app.models.patient import Patient
from app.schemas.care_event import TimelineItem

# Event priority when two entries share the same calendar date.
_TYPE_ORDER = {
    CareEventType.CONSULTATION.value: 0,
    CareEventType.INVESTIGATION.value: 1,
    CareEventType.MEDICATION.value: 2,
    CareEventType.FOLLOWUP.value: 3,
    CareEventType.APPOINTMENT.value: 4,
    CareEventType.DOCUMENT.value: 5,
}


def record_care_event(
    db: Session,
    *,
    patient_id,
    event_type: CareEventType,
    event_date: date,
    title: str,
    description: str | None = None,
    source: CareEventSource | str = CareEventSource.SYSTEM,
    reference_id=None,
    flush: bool = True,
) -> CareEvent | None:
    """Append a timeline entry. Safe to call repeatedly (same reference = one row)."""
    existing = None
    if reference_id is not None:
        existing = db.scalar(
            select(CareEvent).where(
                CareEvent.patient_id == patient_id,
                CareEvent.event_type == event_type,
                CareEvent.reference_id == reference_id,
            )
        )
    source_value = source.value if isinstance(source, CareEventSource) else str(source)
    if existing is not None:
        existing.event_date = event_date
        existing.title = title
        existing.description = description
        existing.source = source_value
        if flush:
            db.flush()
        return existing

    event = CareEvent(
        patient_id=patient_id,
        event_type=event_type,
        event_date=event_date,
        title=title,
        description=description,
        source=source_value,
        reference_id=reference_id,
    )
    db.add(event)
    if flush:
        db.flush()
    return event


def delete_care_event_by_reference(db: Session, event_type: CareEventType, reference_id) -> None:
    db.query(CareEvent).filter(
        CareEvent.event_type == event_type, CareEvent.reference_id == reference_id
    ).delete(synchronize_session=False)


# --------------------------------------------------------------------- builders
def _consultation_items(rows: list[Consultation]) -> list[TimelineItem]:
    return [
        TimelineItem(
            date=(row.consultation_date or datetime.now(timezone.utc)).date(),
            type=CareEventType.CONSULTATION.value,
            title=row.chief_complaint or "Consultation",
            description=row.summary,
            source=CareEventSource.DOCTOR.value,
            reference_id=row.id,
        )
        for row in rows
    ]


def _investigation_items(rows: list[Investigation]) -> list[TimelineItem]:
    items = []
    for row in rows:
        description = row.result_summary or f"Investigation {row.status.value}"
        items.append(
            TimelineItem(
                date=row.investigation_date or row.created_at.date(),
                type=CareEventType.INVESTIGATION.value,
                title=row.name,
                description=description,
                source=CareEventSource.DOCTOR.value,
                reference_id=row.id,
            )
        )
    return items


def _medication_items(rows: list[Medication]) -> list[TimelineItem]:
    items = []
    for row in rows:
        parts = [p for p in (row.dosage, row.frequency) if p]
        items.append(
            TimelineItem(
                date=row.start_date or row.created_at.date(),
                type=CareEventType.MEDICATION.value,
                title=f"Medication: {row.name}",
                description=" - ".join(parts) if parts else None,
                source=CareEventSource.DOCTOR.value,
                reference_id=row.id,
            )
        )
    return items


def _appointment_items(rows: list[Appointment]) -> list[TimelineItem]:
    return [
        TimelineItem(
            date=(row.appointment_date or datetime.now(timezone.utc)).date(),
            type=CareEventType.APPOINTMENT.value,
            title=f"Appointment ({row.appointment_type.value.replace('_', ' ').title()})",
            description=row.reason or row.notes,
            source=CareEventSource.SYSTEM.value,
            reference_id=row.id,
        )
        for row in rows
    ]


def _followup_items(rows: list[Followup]) -> list[TimelineItem]:
    return [
        TimelineItem(
            date=row.due_date or row.created_at.date(),
            type=CareEventType.FOLLOWUP.value,
            title=row.title,
            description=row.description or f"Follow-up {row.status.value}",
            source=CareEventSource.DOCTOR.value,
            reference_id=row.id,
        )
        for row in rows
    ]


def _document_items(rows: list[Document]) -> list[TimelineItem]:
    from app.services.document_service import document_clinical_date

    return [
        TimelineItem(
            date=document_clinical_date(row),
            type=CareEventType.DOCUMENT.value,
            title=row.file_name,
            description=row.document_type.value.replace("_", " ").title(),
            source=CareEventSource.PATIENT.value,
            reference_id=row.id,
        )
        for row in rows
    ]


def _stored_care_event_items(rows: list[CareEvent]) -> list[TimelineItem]:
    return [
        TimelineItem(
            date=row.event_date,
            type=row.event_type.value,
            title=row.title,
            description=row.description,
            source=row.source,
            reference_id=row.reference_id,
        )
        for row in rows
    ]


def build_timeline(db: Session, patient: Patient) -> list[TimelineItem]:
    """Return every chronological care event for `patient`, oldest first."""
    pid = patient.id

    consultations = db.scalars(
        select(Consultation)
        .where(Consultation.patient_id == pid)
        .options(selectinload(Consultation.doctor))
        .order_by(Consultation.consultation_date.asc())
    ).all()
    investigations = db.scalars(
        select(Investigation)
        .where(Investigation.patient_id == pid)
        .order_by(Investigation.investigation_date.asc().nulls_last())
    ).all()
    medications = db.scalars(
        select(Medication)
        .where(Medication.patient_id == pid)
        .order_by(Medication.start_date.asc().nulls_last())
    ).all()
    appointments = db.scalars(
        select(Appointment)
        .where(Appointment.patient_id == pid)
        .order_by(Appointment.appointment_date.asc())
    ).all()
    followups = db.scalars(
        select(Followup)
        .where(Followup.patient_id == pid)
        .order_by(Followup.due_date.asc().nulls_last())
    ).all()
    documents = db.scalars(
        select(Document).where(Document.patient_id == pid).order_by(Document.created_at.asc())
    ).all()

    derived: list[TimelineItem] = []
    derived += _consultation_items(consultations)
    derived += _investigation_items(investigations)
    derived += _medication_items(medications)
    derived += _appointment_items(appointments)
    derived += _followup_items(followups)
    derived += _document_items(documents)

    derived_keys = {
        (item.type, item.reference_id) for item in derived if item.reference_id is not None
    }

    stored = db.scalars(
        select(CareEvent)
        .where(CareEvent.patient_id == pid)
        .order_by(CareEvent.event_date.asc())
    ).all()
    manual = [
        item
        for item in _stored_care_event_items(stored)
        if (item.type, item.reference_id) not in derived_keys
    ]

    merged = derived + manual
    merged.sort(
        key=lambda item: (item.date, _TYPE_ORDER.get(item.type, 99), item.title.lower())
    )
    return merged


__all__ = [
    "build_timeline",
    "delete_care_event_by_reference",
    "record_care_event",
]