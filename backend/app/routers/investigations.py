"""Investigation endpoints."""

from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.core.database import get_db
from app.core.deps import CurrentUser, DoctorUser, ensure_patient_access
from app.models.investigation import Investigation, InvestigationStatus
from app.models.patient import Patient
from app.models.user import UserRole
from app.schemas.common import Message
from app.schemas.investigation import (
    InvestigationCreate,
    InvestigationRead,
    InvestigationUpdate,
)

router = APIRouter(prefix="/investigations", tags=["Investigations"])


def _patient_scope(current_user):
    if current_user.role == UserRole.DOCTOR:
        from app.core.deps import assigned_patient_ids_query

        return assigned_patient_ids_query(current_user.id)
    return select(Patient.id).where(Patient.user_id == current_user.id)


def _load(db: Session, investigation_id: uuid.UUID, current_user) -> Investigation:
    investigation = db.scalar(
        select(Investigation)
        .where(Investigation.id == investigation_id)
        .options(joinedload(Investigation.patient))
    )
    if investigation is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Investigation not found"
        )
    ensure_patient_access(db, current_user, investigation.patient_id)
    return investigation


@router.get(
    "",
    response_model=list[InvestigationRead],
    summary="List investigations (filterable)",
)
def list_investigations(
    current_user: CurrentUser,
    db: Session = Depends(get_db),
    patient_id: uuid.UUID | None = Query(default=None),
    status_filter: InvestigationStatus | None = Query(default=None, alias="status"),
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=50, ge=1, le=200),
) -> list[InvestigationRead]:
    scope = _patient_scope(current_user)
    stmt = select(Investigation).where(Investigation.patient_id.in_(scope)).options(
        joinedload(Investigation.patient)
    )
    if patient_id is not None:
        ensure_patient_access(db, current_user, patient_id)
        stmt = stmt.where(Investigation.patient_id == patient_id)
    if status_filter is not None:
        stmt = stmt.where(Investigation.status == status_filter)

    rows = db.scalars(
        stmt.order_by(
            Investigation.investigation_date.desc().nulls_last(),
            Investigation.created_at.desc(),
        )
        .offset(skip)
        .limit(limit)
    ).unique().all()
    return [InvestigationRead.from_model(row) for row in rows]


@router.post(
    "",
    response_model=InvestigationRead,
    status_code=status.HTTP_201_CREATED,
    summary="Order an investigation (doctor only)",
    responses={403: {"model": Message}, 404: {"model": Message}},
)
def create_investigation(
    payload: InvestigationCreate,
    doctor: DoctorUser,
    db: Session = Depends(get_db),
) -> InvestigationRead:
    ensure_patient_access(db, doctor, payload.patient_id)
    investigation = Investigation(
        patient_id=payload.patient_id,
        name=payload.name,
        category=payload.category,
        investigation_date=payload.investigation_date,
        result_summary=payload.result_summary,
        status=payload.status,
        notes=payload.notes,
        ordered_by=payload.ordered_by or doctor.id,
    )
    db.add(investigation)
    db.flush()
    _sync_care_event(db, investigation)
    db.commit()
    return InvestigationRead.from_model(_load(db, investigation.id, doctor))


def _sync_care_event(db: Session, investigation: Investigation) -> None:
    from app.models.care_event import CareEventSource, CareEventType
    from app.services.timeline_service import record_care_event

    record_care_event(
        db,
        patient_id=investigation.patient_id,
        event_type=CareEventType.INVESTIGATION,
        event_date=investigation.investigation_date
        or investigation.created_at.date(),
        title=investigation.name,
        description=investigation.result_summary or f"Investigation {investigation.status.value}",
        source=CareEventSource.DOCTOR,
        reference_id=investigation.id,
    )


@router.get(
    "/{investigation_id}",
    response_model=InvestigationRead,
    summary="Fetch an investigation",
    responses={403: {"model": Message}, 404: {"model": Message}},
)
def get_investigation(
    investigation_id: uuid.UUID,
    current_user: CurrentUser,
    db: Session = Depends(get_db),
) -> InvestigationRead:
    return InvestigationRead.from_model(_load(db, investigation_id, current_user))


@router.put(
    "/{investigation_id}",
    response_model=InvestigationRead,
    summary="Update an investigation result / status",
    responses={403: {"model": Message}, 404: {"model": Message}},
)
def update_investigation(
    investigation_id: uuid.UUID,
    payload: InvestigationUpdate,
    current_user: CurrentUser,
    db: Session = Depends(get_db),
) -> InvestigationRead:
    investigation = _load(db, investigation_id, current_user)
    if current_user.role != UserRole.DOCTOR:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only doctors can update investigations",
        )
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(investigation, field, value)
    db.flush()
    _sync_care_event(db, investigation)
    db.commit()
    return InvestigationRead.from_model(_load(db, investigation_id, current_user))