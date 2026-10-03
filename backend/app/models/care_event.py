"""Care event - a denormalised row powering the patient journey timeline."""

from __future__ import annotations

import enum
import uuid
from datetime import date, datetime
from typing import TYPE_CHECKING

from sqlalchemy import (
    Date,
    DateTime,
    Enum as SAEnum,
    ForeignKey,
    Index,
    String,
    Text,
    func,
)
from sqlalchemy.dialects.postgresql import UUID as PGUUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base

if TYPE_CHECKING:  # pragma: no cover - typing only
    from app.models.patient import Patient


class CareEventType(str, enum.Enum):
    CONSULTATION = "consultation"
    INVESTIGATION = "investigation"
    MEDICATION = "medication"
    APPOINTMENT = "appointment"
    FOLLOWUP = "followup"
    DOCUMENT = "document"


class CareEventSource(str, enum.Enum):
    """Where the timeline entry came from - lets the AI layer reason about provenance."""

    SYSTEM = "system"
    DOCTOR = "doctor"
    PATIENT = "patient"
    IMPORT = "import"


class CareEvent(Base):
    __tablename__ = "care_events"
    __table_args__ = (Index("ix_care_events_patient_date", "patient_id", "event_date"),)

    id: Mapped[uuid.UUID] = mapped_column(
        PGUUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    patient_id: Mapped[uuid.UUID] = mapped_column(
        PGUUID(as_uuid=True),
        ForeignKey("patients.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    event_type: Mapped[CareEventType] = mapped_column(
        SAEnum(
            CareEventType,
            name="care_event_type",
            native_enum=False,
            length=30,
            validate_strings=True,
        ),
        nullable=False,
        index=True,
    )
    event_date: Mapped[date] = mapped_column(Date, nullable=False, index=True)
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[str | None] = mapped_column(Text)
    source: Mapped[str] = mapped_column(
        String(30), nullable=False, default=CareEventSource.SYSTEM.value
    )
    # Optional pointer back to the originating record (appointment/consultation/...).
    reference_id: Mapped[uuid.UUID | None] = mapped_column(PGUUID(as_uuid=True))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    patient: Mapped["Patient"] = relationship(back_populates="care_events")

    def __repr__(self) -> str:  # pragma: no cover - debug helper
        return f"<CareEvent {self.event_type.value} on {self.event_date}>"