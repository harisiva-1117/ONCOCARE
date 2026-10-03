"""Medication schemas."""

from __future__ import annotations

import uuid
from datetime import date, datetime

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.models.medication import MedicationStatus


class MedicationBase(BaseModel):
    patient_id: uuid.UUID
    name: str = Field(..., min_length=2, max_length=200)
    dosage: str | None = Field(default=None, max_length=100)
    frequency: str | None = Field(default=None, max_length=100)
    route: str | None = Field(default=None, max_length=50)
    start_date: date | None = None
    end_date: date | None = None
    status: MedicationStatus = MedicationStatus.ACTIVE
    notes: str | None = None

    @model_validator(mode="after")
    def _date_order(self) -> "MedicationBase":
        if self.start_date and self.end_date and self.end_date < self.start_date:
            raise ValueError("end_date cannot be before start_date")
        return self


class MedicationCreate(MedicationBase):
    model_config = ConfigDict(
        extra="forbid",
        json_schema_extra={
            "example": {
                "patient_id": "1c3a5e88-3b3a-4a2c-9c9c-2f0f1a2b3c4d",
                "name": "Paracetamol 500mg",
                "dosage": "500 mg",
                "frequency": "Twice daily with food",
                "start_date": "2026-09-01",
                "end_date": "2026-09-15",
                "status": "active",
            }
        }
    )

    prescribed_by: uuid.UUID | None = Field(
        default=None, description="Defaults to the authenticated doctor"
    )


class MedicationUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str | None = Field(default=None, min_length=2, max_length=200)
    dosage: str | None = Field(default=None, max_length=100)
    frequency: str | None = Field(default=None, max_length=100)
    route: str | None = Field(default=None, max_length=50)
    start_date: date | None = None
    end_date: date | None = None
    status: MedicationStatus | None = None
    notes: str | None = None


class MedicationRead(MedicationBase):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    prescribed_by: uuid.UUID | None = None
    created_at: datetime
    updated_at: datetime
    patient_code: str | None = None
    patient_name: str | None = None

    @classmethod
    def from_model(cls, obj) -> "MedicationRead":
        patient = getattr(obj, "patient", None)
        return cls(
            id=obj.id,
            patient_id=obj.patient_id,
            name=obj.name,
            dosage=obj.dosage,
            frequency=obj.frequency,
            route=obj.route,
            start_date=obj.start_date,
            end_date=obj.end_date,
            status=obj.status,
            notes=obj.notes,
            prescribed_by=obj.prescribed_by,
            created_at=obj.created_at,
            updated_at=obj.updated_at,
            patient_code=getattr(patient, "patient_code", None),
            patient_name=getattr(getattr(patient, "user", None), "name", None),
        )