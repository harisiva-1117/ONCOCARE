"""Appointment schemas."""

from __future__ import annotations

import uuid
from datetime import date, datetime

from pydantic import BaseModel, ConfigDict, Field

from app.models.appointment import AppointmentStatus, AppointmentType


class AppointmentBase(BaseModel):
    patient_id: uuid.UUID
    appointment_date: datetime = Field(
        ..., description="ISO-8601 timestamp, e.g. 2026-09-01T10:30:00+05:30"
    )
    appointment_type: AppointmentType = AppointmentType.FOLLOW_UP
    reason: str | None = None
    location: str | None = Field(default=None, max_length=120)
    notes: str | None = None
    status: AppointmentStatus = AppointmentStatus.SCHEDULED


class AppointmentCreate(AppointmentBase):
    model_config = ConfigDict(
        extra="forbid",
        json_schema_extra={
            "example": {
                "patient_id": "1c3a5e88-3b3a-4a2c-9c9c-2f0f1a2b3c4d",
                "appointment_date": "2026-09-01T10:30:00+05:30",
                "appointment_type": "follow_up",
                "reason": "Routine post-operative review",
                "location": "OPD Block A, Room 204",
            }
        }
    )

    doctor_id: uuid.UUID | None = Field(
        default=None,
        description=(
            "Optional. Must match the authenticated doctor - it is never trusted "
            "as an assignment. Omit it to book for yourself."
        ),
    )


class AppointmentUpdate(BaseModel):
    """Doctor-editable fields.

    `doctor_id` and `patient_id` are intentionally absent: an appointment can
    never be transferred to another doctor or patient after creation.
    """

    model_config = ConfigDict(extra="forbid")

    appointment_date: datetime | None = None
    appointment_type: AppointmentType | None = None
    reason: str | None = None
    location: str | None = None
    notes: str | None = None
    status: AppointmentStatus | None = None


class AppointmentStatusUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    status: AppointmentStatus
    notes: str | None = None


class AppointmentRead(AppointmentBase):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    doctor_id: uuid.UUID
    patient_code: str | None = Field(default=None, description="Denormalised for lists")
    patient_name: str | None = None
    doctor_name: str | None = None
    created_at: datetime
    updated_at: datetime
    is_today: bool = Field(default=False, description="Helper flag for dashboards")

    @classmethod
    def from_model(cls, obj, today: date | None = None) -> "AppointmentRead":
        patient = getattr(obj, "patient", None)
        doctor = getattr(obj, "doctor", None)
        return cls(
            id=obj.id,
            patient_id=obj.patient_id,
            doctor_id=obj.doctor_id,
            appointment_date=obj.appointment_date,
            appointment_type=obj.appointment_type,
            status=obj.status,
            reason=obj.reason,
            location=obj.location,
            notes=obj.notes,
            patient_code=getattr(patient, "patient_code", None),
            patient_name=getattr(getattr(patient, "user", None), "name", None),
            doctor_name=getattr(doctor, "name", None),
            created_at=obj.created_at,
            updated_at=obj.updated_at,
            is_today=(today or date.today()) == obj.appointment_date.date(),
        )