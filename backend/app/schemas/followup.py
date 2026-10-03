"""Follow-up schemas."""

from __future__ import annotations

import uuid
from datetime import date, datetime

from pydantic import BaseModel, ConfigDict, Field

from app.models.followup import FollowupPriority, FollowupStatus


class FollowupBase(BaseModel):
    patient_id: uuid.UUID
    title: str = Field(..., min_length=2, max_length=200)
    description: str | None = None
    instructions: str | None = None
    due_date: date | None = None
    priority: FollowupPriority = FollowupPriority.MEDIUM
    status: FollowupStatus = FollowupStatus.PENDING


class FollowupCreate(FollowupBase):
    model_config = ConfigDict(
        extra="forbid",
        json_schema_extra={
            "example": {
                "patient_id": "1c3a5e88-3b3a-4a2c-9c9c-2f0f1a2b3c4d",
                "title": "Upload post-operative wound photo",
                "description": "Ask the patient to share a photo of the incision site.",
                "instructions": "Take the photo in daylight, 2 metres away.",
                "due_date": "2026-09-10",
                "priority": "high",
            }
        }
    )

    doctor_id: uuid.UUID | None = Field(
        default=None,
        description=(
            "Optional. Must match the authenticated doctor - it is never trusted "
            "as an assignment. Omit it to assign the follow-up to yourself."
        ),
    )


class FollowupUpdate(BaseModel):
    model_config = ConfigDict(
        extra="forbid",
        json_schema_extra={
            "example": {
                "status": "completed",
                "priority": "low",
                "due_date": "2026-09-20",
                "description": "Reviewed over phone on 19 Sep 2026.",
            }
        }
    )

    title: str | None = Field(default=None, min_length=2, max_length=200)
    description: str | None = None
    instructions: str | None = None
    due_date: date | None = None
    status: FollowupStatus | None = None
    priority: FollowupPriority | None = None
    completed_at: datetime | None = None
    # `doctor_id` is intentionally absent: a follow-up can never be transferred
    # to another doctor after creation.


class FollowupRead(FollowupBase):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    doctor_id: uuid.UUID
    completed_at: datetime | None = None
    created_at: datetime
    updated_at: datetime
    patient_code: str | None = None
    patient_name: str | None = None
    doctor_name: str | None = None
    is_overdue: bool = False

    @classmethod
    def from_model(cls, obj) -> "FollowupRead":
        patient = getattr(obj, "patient", None)
        doctor = getattr(obj, "doctor", None)
        return cls(
            id=obj.id,
            patient_id=obj.patient_id,
            doctor_id=obj.doctor_id,
            title=obj.title,
            description=obj.description,
            instructions=obj.instructions,
            due_date=obj.due_date,
            status=obj.status,
            priority=obj.priority,
            completed_at=obj.completed_at,
            created_at=obj.created_at,
            updated_at=obj.updated_at,
            patient_code=getattr(patient, "patient_code", None),
            patient_name=getattr(getattr(patient, "user", None), "name", None),
            doctor_name=getattr(doctor, "name", None),
            is_overdue=obj.is_overdue(),
        )


class FollowupStats(BaseModel):
    """Aggregated counters required by the doctor dashboard."""

    model_config = ConfigDict(
        json_schema_extra={
            "example": {
                "total": 8,
                "pending": 3,
                "missed": 1,
                "completed": 3,
                "cancelled": 1,
                "high_priority": 2,
                "overdue": 1,
            }
        }
    )

    total: int = 0
    pending: int = 0
    missed: int = 0
    completed: int = 0
    cancelled: int = 0
    high_priority: int = 0
    overdue: int = 0