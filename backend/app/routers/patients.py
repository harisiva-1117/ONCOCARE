"""Patient profile endpoints + journey timeline."""

from __future__ import annotations

import uuid
from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import CurrentUser, DoctorUser, ensure_patient_access, get_patient_record
from app.models.document import Document
from app.models.user import UserRole
from app.schemas.care_event import TimelineResponse
from app.schemas.common import Message
from app.schemas.date_context import DateContext, DateSummary, DateSummaryRequest
from app.schemas.patient import PatientCreate, PatientRead, PatientUpdate
from app.services import ai_service, document_service
from app.services.date_context_service import build_date_context
from app.services.patient_service import (
    create_patient,
    get_patient_timeline,
    list_patients_for_user,
    update_patient,
)

router = APIRouter(prefix="/patients", tags=["Patients"])


@router.get(
    "",
    response_model=list[PatientRead],
    summary="List patients visible to the caller",
    description=(
        "Doctors receive only their assigned patients (their primary doctor, or "
        "linked via an appointment, follow-up or consultation). Patients receive "
        "only their own profile."
    ),
)
def list_patients(
    current_user: CurrentUser,
    db: Session = Depends(get_db),
    search: str | None = Query(default=None, max_length=120, description="Code, name, email or phone"),
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=50, ge=1, le=200),
) -> list[PatientRead]:
    patients, _total = list_patients_for_user(
        db, current_user, search=search, skip=skip, limit=limit
    )
    return [PatientRead.model_validate(p, from_attributes=True) for p in patients]


@router.post(
    "",
    response_model=PatientRead,
    status_code=status.HTTP_201_CREATED,
    summary="Create a patient profile (doctor only)",
    responses={403: {"model": Message}, 400: {"model": Message}},
)
def create_new_patient(
    payload: PatientCreate,
    doctor: DoctorUser,
    db: Session = Depends(get_db),
) -> PatientRead:
    if payload.assigned_doctor_id and payload.assigned_doctor_id != doctor.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="assigned_doctor_id must match the authenticated doctor",
        )
    patient = create_patient(db, payload, doctor)
    db.commit()
    db.refresh(patient)
    return PatientRead.model_validate(patient, from_attributes=True)


@router.get(
    "/{patient_id}",
    response_model=PatientRead,
    summary="Fetch a single patient profile",
    responses={403: {"model": Message}, 404: {"model": Message}},
)
def get_patient(
    patient_id: uuid.UUID,
    current_user: CurrentUser,
    db: Session = Depends(get_db),
) -> PatientRead:
    patient = ensure_patient_access(db, current_user, patient_id)
    return PatientRead.model_validate(patient, from_attributes=True)


@router.put(
    "/{patient_id}",
    response_model=PatientRead,
    summary="Update a patient profile",
    description="Patients may update their own contact details only.",
    responses={403: {"model": Message}, 404: {"model": Message}},
)
def edit_patient(
    patient_id: uuid.UUID,
    payload: PatientUpdate,
    current_user: CurrentUser,
    db: Session = Depends(get_db),
) -> PatientRead:
    patient = get_patient_record(db, patient_id)
    if current_user.role == UserRole.PATIENT:
        if patient.user_id != current_user.id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You are not allowed to access another patient's information",
            )
    else:
        ensure_patient_access(db, current_user, patient_id)

    updated = update_patient(db, patient, payload, current_user)
    db.refresh(updated)
    # Serialise before committing: a response that cannot be built must never
    # leave half-validated data behind in the database.
    read = PatientRead.model_validate(updated, from_attributes=True)
    db.commit()
    return read


@router.get(
    "/{patient_id}/timeline/{event_date}",
    response_model=DateContext,
    summary="Everything recorded for a patient on one calendar day",
    description=(
        "The date-context view behind the clinical timeline. Clicking a timeline "
        "date calls this endpoint and receives every consultation, appointment, "
        "investigation, medication, follow-up and document recorded on that day, "
        "grouped into one payload - not a single event. A date with no activity "
        "returns empty lists (200) rather than 404."
    ),
    responses={403: {"model": Message}, 404: {"model": Message}},
)
def get_timeline_date_context(
    patient_id: uuid.UUID,
    event_date: date,
    current_user: CurrentUser,
    db: Session = Depends(get_db),
) -> DateContext:
    patient = ensure_patient_access(db, current_user, patient_id)
    return build_date_context(db, patient, event_date)


@router.post(
    "/{patient_id}/timeline/{event_date}/summarize",
    response_model=DateSummary,
    summary="AI summary of a single date (doctor only)",
    description=(
        "Summarises the selected date. The backend gathers every record dated to "
        "that day - including the text extracted from that day's documents - and "
        "sends only those to the AI provider, so the prompt is date-scoped "
        "rather than the whole patient history. Requires an AI provider to be "
        "configured on the server (503 otherwise); no summary is ever "
        "fabricated."
    ),
    responses={
        403: {"model": Message},
        404: {"model": Message},
        422: {"model": Message},
        502: {"model": Message},
        503: {"model": Message},
    },
)
def summarize_timeline_date(
    patient_id: uuid.UUID,
    event_date: date,
    doctor: DoctorUser,
    db: Session = Depends(get_db),
    payload: DateSummaryRequest = DateSummaryRequest(),
) -> DateSummary:
    patient = ensure_patient_access(db, doctor, patient_id)
    context = build_date_context(db, patient, event_date)

    previous_context = None
    if payload.include_previous_context and context.previous_event_date:
        previous_context = build_date_context(
            db, patient, context.previous_event_date
        )

    # Document text is extracted server-side and handed to the AI layer as a
    # side map, so the date-context payload the browser receives stays lean while
    # the prompt still sees every document dated to that day.
    document_text: dict[str, str] = {}
    if payload.include_documents:
        for doc in context.documents:
            model = db.get(Document, doc.id)
            if model is None:
                continue
            document_service.ensure_extracted_text(db, model)
            doc.has_extracted_text = bool(model.extracted_text)
            if model.extracted_text:
                document_text[str(doc.id)] = model.extracted_text
        db.flush()

    return ai_service.summarize_date(
        context=context,
        document_text=document_text,
        include_documents=payload.include_documents,
        include_previous_context=payload.include_previous_context,
        note=payload.note,
        previous_context=previous_context,
    )


@router.get(
    "/{patient_id}/timeline",
    response_model=TimelineResponse,
    summary="Chronological patient journey timeline",
    description=(
        "Merges consultations, investigations, medications, appointments, follow-ups, "
        "documents and manually added care events, sorted by date."
    ),
    responses={403: {"model": Message}, 404: {"model": Message}},
)
def get_timeline(
    patient_id: uuid.UUID,
    current_user: CurrentUser,
    db: Session = Depends(get_db),
    limit: int | None = Query(default=None, ge=1, le=500),
) -> TimelineResponse:
    patient = ensure_patient_access(db, current_user, patient_id)
    events = get_patient_timeline(db, patient)
    if limit:
        events = events[:limit]
    return TimelineResponse(
        patient_id=patient.id,
        patient_code=patient.patient_code,
        patient_name=patient.user.name if patient.user else None,
        count=len(events),
        events=events,
    )