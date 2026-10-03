"""Medication endpoints."""

from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.core.database import get_db
from app.core.deps import CurrentUser, DoctorUser, ensure_patient_access
from app.models.medication import Medication, MedicationStatus
from app.models.patient import Patient
from app.models.user import UserRole
from app.schemas.common import Message
from app.schemas.medication import MedicationCreate, MedicationRead, MedicationUpdate

router = APIRouter(prefix="/medications", tags=["Medications"])


def _patient_scope(current_user):
    if current_user.role == UserRole.DOCTOR:
        from app.core.deps import assigned_patient_ids_query

        return assigned_patient_ids_query(current_user.id)
    return select(Patient.id).where(Patient.user_id == current_user.id)


def _load(db: Session, medication_id: uuid.UUID, current_user) -> Medication:
    medication = db.scalar(
        select(Medication)
        .where(Medication.id == medication_id)
        .options(joinedload(Medication.patient))
    )
    if medication is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Medication not found"
        )
    ensure_patient_access(db, current_user, medication.patient_id)
    return medication


@router.get("", response_model=list[MedicationRead], summary="List medications")
def list_medications(
    current_user: CurrentUser,
    db: Session = Depends(get_db),
    patient_id: uuid.UUID | None = Query(default=None),
    status_filter: MedicationStatus | None = Query(default=None, alias="status"),
    active_only: bool = Query(default=False),
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=50, ge=1, le=200),
) -> list[MedicationRead]:
    stmt = select(Medication).where(Medication.patient_id.in_(_patient_scope(current_user))).options(
        joinedload(Medication.patient)
    )
    if patient_id is not None:
        ensure_patient_access(db, current_user, patient_id)
        stmt = stmt.where(Medication.patient_id == patient_id)
    if status_filter is not None:
        stmt = stmt.where(Medication.status == status_filter)
    elif active_only:
        stmt = stmt.where(Medication.status == MedicationStatus.ACTIVE)

    rows = db.scalars(
        stmt.order_by(Medication.start_date.desc().nulls_last()).offset(skip).limit(limit)
    ).unique().all()
    return [MedicationRead.from_model(row) for row in rows]


@router.post(
    "",
    response_model=MedicationRead,
    status_code=status.HTTP_201_CREATED,
    summary="Prescribe a medication (doctor only)",
    responses={403: {"model": Message}, 404: {"model": Message}},
)
def create_medication(
    payload: MedicationCreate,
    doctor: DoctorUser,
    db: Session = Depends(get_db),
) -> MedicationRead:
    ensure_patient_access(db, doctor, payload.patient_id)
    medication = Medication(
        patient_id=payload.patient_id,
        name=payload.name,
        dosage=payload.dosage,
        frequency=payload.frequency,
        route=payload.route,
        start_date=payload.start_date,
        end_date=payload.end_date,
        status=payload.status,
        notes=payload.notes,
        prescribed_by=payload.prescribed_by or doctor.id,
    )
    db.add(medication)
    db.flush()
    _sync_care_event(db, medication)
    db.commit()
    return MedicationRead.from_model(_load(db, medication.id, doctor))


def _sync_care_event(db: Session, medication: Medication) -> None:
    from app.models.care_event import CareEventSource, CareEventType
    from app.services.timeline_service import record_care_event

    parts = [p for p in (medication.dosage, medication.frequency) if p]
    record_care_event(
        db,
        patient_id=medication.patient_id,
        event_type=CareEventType.MEDICATION,
        event_date=medication.start_date or medication.created_at.date(),
        title=f"Medication: {medication.name}",
        description=" - ".join(parts) if parts else None,
        source=CareEventSource.DOCTOR,
        reference_id=medication.id,
    )


@router.get(
    "/{medication_id}",
    response_model=MedicationRead,
    summary="Fetch a medication record",
    responses={403: {"model": Message}, 404: {"model": Message}},
)
def get_medication(
    medication_id: uuid.UUID,
    current_user: CurrentUser,
    db: Session = Depends(get_db),
) -> MedicationRead:
    return MedicationRead.from_model(_load(db, medication_id, current_user))


@router.put(
    "/{medication_id}",
    response_model=MedicationRead,
    summary="Update a medication record",
    responses={403: {"model": Message}, 404: {"model": Message}},
)
def update_medication(
    medication_id: uuid.UUID,
    payload: MedicationUpdate,
    current_user: CurrentUser,
    db: Session = Depends(get_db),
) -> MedicationRead:
    medication = _load(db, medication_id, current_user)
    if current_user.role != UserRole.DOCTOR:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only doctors can update medication records",
        )
    changes = payload.model_dump(exclude_unset=True)
    for field, value in changes.items():
        setattr(medication, field, value)

    # Validate the merged result, not just the fields present in the payload.
    if medication.start_date and medication.end_date:
        if medication.end_date < medication.start_date:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="end_date cannot be before start_date",
            )

    db.flush()
    _sync_care_event(db, medication)
    read = MedicationRead.from_model(_load(db, medication_id, current_user))
    db.commit()
    return read