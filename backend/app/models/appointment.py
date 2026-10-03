"""Appointment between a patient and a doctor."""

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
    from app.models.user import User


class AppointmentStatus(str, enum.Enum):
    SCHEDULED = "scheduled"
    COMPLETED = "completed"
    MISSED = "missed"
    CANCELLED = "cancelled"


class AppointmentType(str, enum.Enum):
    NEW_CONSULTATION = "new_consultation"
    FOLLOW_UP = "follow_up"
    REVIEW = "review"
    TELECONSULTATION = "teleconsultation"
    PROCEDURE = "procedure"
    EMERGENCY = "emergency"


class Appointment(Base):
    __tablename__ = "appointments"
    __table_args__ = (
        Index("ix_appointments_doctor_date", "doctor_id", "appointment_date"),
        Index("ix_appointments_patient_date", "patient_id", "appointment_date"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        PGUUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    patient_id: Mapped[uuid.UUID] = mapped_column(
        PGUUID(as_uuid=True),
        ForeignKey("patients.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    doctor_id: Mapped[uuid.UUID] = mapped_column(
        PGUUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    appointment_date: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )
    appointment_type: Mapped[AppointmentType] = mapped_column(
        SAEnum(
            AppointmentType,
            name="appointment_type",
            native_enum=False,
            length=30,
            validate_strings=True,
        ),
        nullable=False,
        default=AppointmentType.FOLLOW_UP,
    )
    status: Mapped[AppointmentStatus] = mapped_column(
        SAEnum(
            AppointmentStatus,
            name="appointment_status",
            native_enum=False,
            length=20,
            validate_strings=True,
        ),
        nullable=False,
        default=AppointmentStatus.SCHEDULED,
        index=True,
    )
    reason: Mapped[str | None] = mapped_column(Text)
    location: Mapped[str | None] = mapped_column(String(120))
    notes: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
        onupdate=func.now(),
    )

    patient: Mapped["Patient"] = relationship(back_populates="appointments")
    doctor: Mapped["User"] = relationship(foreign_keys=[doctor_id])

    @property
    def appointment_day(self) -> date | None:
        return self.appointment_date.date() if self.appointment_date else None

    def __repr__(self) -> str:  # pragma: no cover - debug helper
        return f"<Appointment {self.id} status={self.status.value}>"