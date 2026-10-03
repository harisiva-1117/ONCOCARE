"""Appointment endpoints."""

from __future__ import annotations

import uuid
from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.core.database import get_db
from app.core.deps import (
    CurrentUser,
    DoctorUser,
    ensure_patient_access,
    ensure_self_doctor_id,
)
from app.models.appointment import Appointment, AppointmentStatus, AppointmentType
from app.models.patient import Patient
from app.models.user import UserRole
from app.schemas.appointment import (
    AppointmentCreate,
    AppointmentRead,
    AppointmentStatusUpdate,
    AppointmentUpdate,
)
from app.schemas.common import Message

router = APIRouter(prefix="/appointments", tags=["Appointments"])


def _scope_query(current_user, patient_id: uuid.UUID | None = None):
    stmt = select(Appointment.id)
    if patient_id is not None:
        return stmt.where(Appointment.patient_id == patient_id)
    if current_user.role == UserRole.DOCTOR:
        return stmt.where(Appointment.doctor_id == current_user.id)
    return stmt.where(Appointment.patient_id.in_(select(Patient.id).where(Patient.user_id == current_user.id)))


def _load(db: Session, appointment_id: uuid.UUID, current_user) -> Appointment:
    appointment = db.scalar(
        select(Appointment)
        .where(Appointment.id == appointment_id)
        .options(joinedload(Appointment.patient), joinedload(Appointment.doctor))
    )
    if appointment is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Appointment not found"
        )
    if current_user.role == UserRole.PATIENT:
        patient = appointment.patient
        if patient is None or patient.user_id != current_user.id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You are not allowed to access another patient's information",
            )
    elif appointment.doctor_id != current_user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This appointment belongs to another doctor",
        )
    return appointment


@router.get("", response_model=list[AppointmentRead], summary="List appointments")
def list_appointments(
    current_user: CurrentUser,
    db: Session = Depends(get_db),
    patient_id: uuid.UUID | None = Query(default=None),
    status_filter: AppointmentStatus | None = Query(default=None, alias="status"),
    appointment_type: AppointmentType | None = Query(default=None),
    from_date: date | None = Query(default=None),
    to_date: date | None = Query(default=None),
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=50, ge=1, le=200),
) -> list[AppointmentRead]:
    scope = _scope_query(current_user, patient_id)
    if patient_id is not None:
        ensure_patient_access(db, current_user, patient_id)

    stmt = select(Appointment).where(Appointment.id.in_(scope)).options(
        joinedload(Appointment.patient), joinedload(Appointment.doctor)
    )
    if status_filter is not None:
        stmt = stmt.where(Appointment.status == status_filter)
    if appointment_type is not None:
        stmt = stmt.where(Appointment.appointment_type == appointment_type)
    if from_date is not None:
        stmt = stmt.where(Appointment.appointment_date >= from_date)
    if to_date is not None:
        stmt = stmt.where(Appointment.appointment_date < to_date)

    rows = db.scalars(
        stmt.order_by(Appointment.appointment_date.desc()).offset(skip).limit(limit)
    ).unique().all()
    return [AppointmentRead.from_model(row) for row in rows]


@router.post(
    "",
    response_model=AppointmentRead,
    status_code=status.HTTP_201_CREATED,
    summary="Book an appointment (doctor only)",
    responses={403: {"model": Message}, 404: {"model": Message}},
)
def create_appointment(
    payload: AppointmentCreate,
    doctor: DoctorUser,
    db: Session = Depends(get_db),
) -> AppointmentRead:
    ensure_patient_access(db, doctor, payload.patient_id)
    # Never trust a client supplied doctor_id: the record always belongs to the
    # authenticated doctor, and a conflicting value is refused.
    ensure_self_doctor_id(doctor, payload.doctor_id)
    appointment = Appointment(
        patient_id=payload.patient_id,
        doctor_id=doctor.id,
        appointment_date=payload.appointment_date,
        appointment_type=payload.appointment_type,
        status=payload.status,
        reason=payload.reason,
        location=payload.location,
        notes=payload.notes,
    )
    db.add(appointment)
    db.commit()
    appointment = _load(db, appointment.id, doctor)
    return AppointmentRead.from_model(appointment)


@router.get(
    "/{appointment_id}",
    response_model=AppointmentRead,
    summary="Fetch an appointment",
    responses={403: {"model": Message}, 404: {"model": Message}},
)
def get_appointment(
    appointment_id: uuid.UUID,
    current_user: CurrentUser,
    db: Session = Depends(get_db),
) -> AppointmentRead:
    return AppointmentRead.from_model(_load(db, appointment_id, current_user))


@router.put(
    "/{appointment_id}",
    response_model=AppointmentRead,
    summary="Update an appointment (doctors; patients may cancel)",
    responses={403: {"model": Message}, 404: {"model": Message}},
)
def update_appointment(
    appointment_id: uuid.UUID,
    payload: AppointmentUpdate,
    current_user: CurrentUser,
    db: Session = Depends(get_db),
) -> AppointmentRead:
    appointment = _load(db, appointment_id, current_user)
    data = payload.model_dump(exclude_unset=True)
    # Defence in depth: an appointment can never be transferred to another
    # doctor or patient, even if the schema ever regains those fields.
    data.pop("doctor_id", None)
    data.pop("patient_id", None)

    if current_user.role == UserRole.PATIENT:
        allowed = {"status", "notes"}
        forbidden = set(data) - allowed
        if forbidden:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Patients may only update: {', '.join(sorted(allowed))}",
            )
        if data.get("status") not in (None, AppointmentStatus.CANCELLED):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Patients can only cancel their own appointments",
            )

    for field, value in data.items():
        setattr(appointment, field, value)
    db.commit()
    return AppointmentRead.from_model(_load(db, appointment_id, current_user))


@router.patch(
    "/{appointment_id}/status",
    response_model=AppointmentRead,
    summary="Update only the appointment status",
    responses={403: {"model": Message}, 404: {"model": Message}},
)
def update_appointment_status(
    appointment_id: uuid.UUID,
    payload: AppointmentStatusUpdate,
    current_user: CurrentUser,
    db: Session = Depends(get_db),
) -> AppointmentRead:
    appointment = _load(db, appointment_id, current_user)
    if current_user.role == UserRole.PATIENT and payload.status != AppointmentStatus.CANCELLED:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Patients can only cancel their own appointments",
        )
    appointment.status = payload.status
    if payload.notes is not None:
        appointment.notes = payload.notes
    db.commit()
    return AppointmentRead.from_model(_load(db, appointment_id, current_user))