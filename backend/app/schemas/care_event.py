"""Care-event / timeline schemas."""

from __future__ import annotations

import uuid
from datetime import date, datetime

from pydantic import BaseModel, ConfigDict, Field

from app.models.care_event import CareEventType


class CareEventRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    patient_id: uuid.UUID
    event_type: CareEventType
    event_date: date
    title: str
    description: str | None = None
    source: str | None = None
    reference_id: uuid.UUID | None = None
    created_at: datetime

    @classmethod
    def from_model(cls, obj) -> "CareEventRead":
        return cls(
            id=obj.id,
            patient_id=obj.patient_id,
            event_type=obj.event_type,
            event_date=obj.event_date,
            title=obj.title,
            description=obj.description,
            source=obj.source,
            reference_id=obj.reference_id,
            created_at=obj.created_at,
        )


class TimelineItem(BaseModel):
    """Timeline projection consumed by the frontend journey view."""

    model_config = ConfigDict(
        json_schema_extra={
            "example": {
                "date": "2026-09-01",
                "type": "consultation",
                "title": "Follow-up consultation",
                "description": "Routine follow-up",
                "source": "system",
            }
        }
    )

    date: date
    type: str
    title: str
    description: str | None = None
    source: str | None = None
    reference_id: uuid.UUID | None = None


class TimelineResponse(BaseModel):
    patient_id: uuid.UUID
    patient_code: str | None = None
    patient_name: str | None = None
    count: int = 0
    events: list[TimelineItem] = Field(default_factory=list)