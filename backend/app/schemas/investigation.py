"""Investigation schemas."""

from __future__ import annotations

import uuid
from datetime import date, datetime

from pydantic import BaseModel, ConfigDict, Field

from app.models.investigation import InvestigationStatus


class InvestigationBase(BaseModel):
    patient_id: uuid.UUID
    name: str = Field(..., min_length=2, max_length=200)
    category: str | None = Field(default=None, max_length=100)
    investigation_date: date | None = None
    result_summary: str | None = None
    status: InvestigationStatus = InvestigationStatus.ORDERED
    notes: str | None = None


class InvestigationCreate(InvestigationBase):
    model_config = ConfigDict(
        extra="forbid",
        json_schema_extra={
            "example": {
                "patient_id": "1c3a5e88-3b3a-4a2c-9c9c-2f0f1a2b3c4d",
                "name": "Complete Blood Count",
                "category": "Laboratory",
                "investigation_date": "2026-09-05",
                "status": "pending",
            }
        }
    )

    ordered_by: uuid.UUID | None = Field(
        default=None, description="Defaults to the authenticated doctor"
    )


class InvestigationUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str | None = Field(default=None, min_length=2, max_length=200)
    category: str | None = None
    investigation_date: date | None = None
    result_summary: str | None = None
    status: InvestigationStatus | None = None
    notes: str | None = None


class InvestigationRead(InvestigationBase):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    ordered_by: uuid.UUID | None = None
    created_at: datetime
    updated_at: datetime
    patient_code: str | None = None
    patient_name: str | None = None

    @classmethod
    def from_model(cls, obj) -> "InvestigationRead":
        patient = getattr(obj, "patient", None)
        return cls(
            id=obj.id,
            patient_id=obj.patient_id,
            name=obj.name,
            category=obj.category,
            investigation_date=obj.investigation_date,
            result_summary=obj.result_summary,
            status=obj.status,
            notes=obj.notes,
            ordered_by=obj.ordered_by,
            created_at=obj.created_at,
            updated_at=obj.updated_at,
            patient_code=getattr(patient, "patient_code", None),
            patient_name=getattr(getattr(patient, "user", None), "name", None),
        )