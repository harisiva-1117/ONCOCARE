"""Follow-up endpoints - the core care-coordination workflow."""

from __future__ import annotations

import uuid
from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import CurrentUser, DoctorUser, ensure_patient_access
from app.models.followup import FollowupPriority, FollowupStatus
from app.models.patient import Patient
from app.models.user import User, UserRole
from app.schemas.common import Message
from app.schemas.followup import FollowupCreate, FollowupRead, FollowupStats, FollowupUpdate
from app.services import followup_service
from app.services.followup_service import patient_ids_for_user

router = APIRouter(prefix="/followups", tags=["Follow-ups"])


def _single_patient_scope(db: Session, current_user: User, patient_id: uuid.UUID):
    """Restrict a query to one patient, re-checking the ownership rule."""
    if current_user.role == UserRole.DOCTOR:
        return select(Patient.id).where(Patient.id == patient_id)
    return select(Patient.id).where(Patient.id == patient_id, Patient.user_id == current_user.id)


# NOTE: static paths must be declared before `/{followup_id}` so they are matched first.


@router.get(
    "/pending",
    response_model=list[FollowupRead],
    summary="Pending follow-up actions for the caller",
)
def pending_followups(
    current_user: CurrentUser,
    db: Session = Depends(get_db),
) -> list[FollowupRead]:
    rows = followup_service.pending_followups(db, patient_ids_for_user(db, current_user))
    return [FollowupRead.from_model(row) for row in rows]


@router.get(
    "/missed",
    response_model=list[FollowupRead],
    summary="Missed follow-up actions for the caller",
)
def missed_followups(
    current_user: CurrentUser,
    db: Session = Depends(get_db),
) -> list[FollowupRead]:
    rows = followup_service.missed_followups(db, patient_ids_for_user(db, current_user))
    return [FollowupRead.from_model(row) for row in rows]


@router.get(
    "/stats",
    response_model=FollowupStats,
    summary="Aggregated follow-up counters (dashboard support)",
)
def followup_statistics(
    current_user: CurrentUser,
    db: Session = Depends(get_db),
) -> FollowupStats:
    return followup_service.get_followup_stats(db, patient_ids_for_user(db, current_user))


@router.get(
    "",
    response_model=list[FollowupRead],
    summary="List follow-ups (filterable)",
)
def list_followups(
    current_user: CurrentUser,
    db: Session = Depends(get_db),
    patient_id: uuid.UUID | None = Query(default=None),
    status_filter: FollowupStatus | None = Query(default=None, alias="status"),
    priority: FollowupPriority | None = Query(default=None),
    due_from: date | None = Query(default=None, description="Only follow-ups due on/after this date"),
    due_to: date | None = Query(default=None, description="Only follow-ups due on/before this date"),
    search: str | None = Query(default=None, max_length=200),
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=50, ge=1, le=200),
) -> list[FollowupRead]:
    patient_ids = patient_ids_for_user(db, current_user)
    if patient_id is not None:
        ensure_patient_access(db, current_user, patient_id)
        patient_ids = _single_patient_scope(db, current_user, patient_id)

    rows, _total = followup_service.list_followups(
        db,
        current_user,
        patient_ids=patient_ids,
        status_filter=status_filter,
        priority=priority,
        due_from=due_from,
        due_to=due_to,
        search=search,
        skip=skip,
        limit=limit,
    )
    return [FollowupRead.from_model(row) for row in rows]


@router.post(
    "",
    response_model=FollowupRead,
    status_code=status.HTTP_201_CREATED,
    summary="Create a follow-up action (doctor only)",
    responses={403: {"model": Message}, 404: {"model": Message}},
)
def create_followup(
    payload: FollowupCreate,
    doctor: DoctorUser,
    db: Session = Depends(get_db),
) -> FollowupRead:
    # The doctor must be allowed to see this patient.
    ensure_patient_access(db, doctor, payload.patient_id)
    followup = followup_service.create_followup(db, payload, doctor)
    db.commit()
    return FollowupRead.from_model(followup)


@router.get(
    "/{followup_id}",
    response_model=FollowupRead,
    summary="Fetch a follow-up by id",
    responses={403: {"model": Message}, 404: {"model": Message}},
)
def get_followup(
    followup_id: uuid.UUID,
    current_user: CurrentUser,
    db: Session = Depends(get_db),
) -> FollowupRead:
    followup = followup_service.get_followup(db, current_user, followup_id)
    return FollowupRead.from_model(followup)


@router.put(
    "/{followup_id}",
    response_model=FollowupRead,
    summary="Update a follow-up (status, priority, dates, notes)",
    responses={403: {"model": Message}, 404: {"model": Message}},
)
def update_followup(
    followup_id: uuid.UUID,
    payload: FollowupUpdate,
    current_user: CurrentUser,
    db: Session = Depends(get_db),
) -> FollowupRead:
    followup = followup_service.get_followup(db, current_user, followup_id)
    if current_user.role != UserRole.DOCTOR:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only doctors can update follow-up actions",
        )
    updated = followup_service.update_followup(db, followup, payload)
    db.commit()
    return FollowupRead.from_model(updated)


@router.delete(
    "/{followup_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete a follow-up action",
    responses={403: {"model": Message}, 404: {"model": Message}},
)
def delete_followup(
    followup_id: uuid.UUID,
    current_user: CurrentUser,
    db: Session = Depends(get_db),
) -> None:
    followup = followup_service.get_followup(db, current_user, followup_id)
    if current_user.role != UserRole.DOCTOR:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only doctors can delete follow-up actions",
        )
    followup_service.delete_followup(db, followup)
    db.commit()