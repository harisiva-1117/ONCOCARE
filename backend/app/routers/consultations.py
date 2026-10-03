"""Consultation endpoints + consultation-readiness aggregation."""

from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import CurrentUser, DoctorUser, ensure_patient_access
from app.schemas.care_event import TimelineResponse
from app.schemas.common import Message
from app.schemas.consultation import (
    ConsultationCreate,
    ConsultationRead,
    ConsultationReadiness,
    ConsultationSummary,
    ConsultationUpdate,
)
from app.services import consultation_service
from app.services.followup_service import patient_ids_for_user
from app.services.timeline_service import build_timeline

router = APIRouter(prefix="/consultations", tags=["Consultations"])


# NOTE: patient-scoped routes are declared before `/{consultation_id}`.


@router.get(
    "/{patient_id}/readiness",
    response_model=ConsultationReadiness,
    summary="Consultation readiness for a patient",
    description=(
        "Deterministic aggregation of everything on file before the next visit: "
        "summary, key changes, investigations, medications, pending follow-ups, "
        "previous consultations, missing information and the timeline. "
        "No LLM is required for this endpoint."
    ),
    responses={403: {"model": Message}, 404: {"model": Message}},
)
def get_readiness(
    patient_id: uuid.UUID,
    current_user: CurrentUser,
    db: Session = Depends(get_db),
) -> ConsultationReadiness:
    patient = ensure_patient_access(db, current_user, patient_id)
    return consultation_service.build_readiness(db, patient)


@router.get(
    "/{patient_id}/timeline",
    response_model=TimelineResponse,
    summary="Patient timeline (same projection as /api/patients/{id}/timeline)",
    responses={403: {"model": Message}, 404: {"model": Message}},
)
def get_consultation_timeline(
    patient_id: uuid.UUID,
    current_user: CurrentUser,
    db: Session = Depends(get_db),
    limit: int | None = Query(default=None, ge=1, le=500),
) -> TimelineResponse:
    patient = ensure_patient_access(db, current_user, patient_id)
    events = build_timeline(db, patient)
    if limit:
        events = events[:limit]
    return TimelineResponse(
        patient_id=patient.id,
        patient_code=patient.patient_code,
        patient_name=patient.user.name if patient.user else None,
        count=len(events),
        events=events,
    )


@router.get(
    "/{patient_id}/summary",
    response_model=ConsultationSummary,
    summary="Condensed consultation summary for a patient",
    responses={403: {"model": Message}, 404: {"model": Message}},
)
def get_summary(
    patient_id: uuid.UUID,
    current_user: CurrentUser,
    db: Session = Depends(get_db),
) -> ConsultationSummary:
    patient = ensure_patient_access(db, current_user, patient_id)
    return consultation_service.build_summary(db, patient)


@router.get("", response_model=list[ConsultationRead], summary="List consultations")
def list_consultations(
    current_user: CurrentUser,
    db: Session = Depends(get_db),
    patient_id: uuid.UUID | None = Query(default=None),
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=50, ge=1, le=200),
) -> list[ConsultationRead]:
    if patient_id is not None:
        ensure_patient_access(db, current_user, patient_id)
        scope = patient_ids_for_user(db, current_user)
        rows, _total = consultation_service.list_consultations(
            db, patient_ids=scope, skip=skip, limit=limit
        )
        rows = [r for r in rows if r.patient_id == patient_id]
    else:
        rows, _total = consultation_service.list_consultations(
            db, patient_ids=patient_ids_for_user(db, current_user), skip=skip, limit=limit
        )
    return [ConsultationRead.from_model(row) for row in rows]


@router.post(
    "",
    response_model=ConsultationRead,
    status_code=status.HTTP_201_CREATED,
    summary="Record a consultation (doctor only)",
    responses={403: {"model": Message}, 404: {"model": Message}},
)
def create_consultation(
    payload: ConsultationCreate,
    doctor: DoctorUser,
    db: Session = Depends(get_db),
) -> ConsultationRead:
    ensure_patient_access(db, doctor, payload.patient_id)
    consultation = consultation_service.create_consultation(db, payload, doctor)
    db.commit()
    return ConsultationRead.from_model(consultation)


@router.get(
    "/{consultation_id}",
    response_model=ConsultationRead,
    summary="Fetch a consultation",
    responses={403: {"model": Message}, 404: {"model": Message}},
)
def get_consultation(
    consultation_id: uuid.UUID,
    current_user: CurrentUser,
    db: Session = Depends(get_db),
) -> ConsultationRead:
    return ConsultationRead.from_model(
        consultation_service.get_consultation(db, current_user, consultation_id)
    )


@router.put(
    "/{consultation_id}",
    response_model=ConsultationRead,
    summary="Update a consultation (owning doctor only)",
    responses={403: {"model": Message}, 404: {"model": Message}},
)
def update_consultation(
    consultation_id: uuid.UUID,
    payload: ConsultationUpdate,
    current_user: CurrentUser,
    db: Session = Depends(get_db),
) -> ConsultationRead:
    consultation = consultation_service.get_consultation(db, current_user, consultation_id)
    if current_user.role.value != "doctor":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only the treating doctor can edit a consultation",
        )
    updated = consultation_service.update_consultation(db, consultation, payload)
    db.commit()
    return ConsultationRead.from_model(updated)


@router.delete(
    "/{consultation_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete a consultation (owning doctor only)",
    responses={403: {"model": Message}, 404: {"model": Message}},
)
def delete_consultation(
    consultation_id: uuid.UUID,
    current_user: CurrentUser,
    db: Session = Depends(get_db),
) -> None:
    consultation = consultation_service.get_consultation(db, current_user, consultation_id)
    if current_user.role.value != "doctor":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only the treating doctor can delete a consultation",
        )
    consultation_service.delete_consultation(db, consultation)
    db.commit()