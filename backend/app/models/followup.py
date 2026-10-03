"""Follow-up action - the core care-coordination workflow object."""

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


class FollowupStatus(str, enum.Enum):
    PENDING = "pending"
    COMPLETED = "completed"
    MISSED = "missed"
    CANCELLED = "cancelled"


class FollowupPriority(str, enum.Enum):
    LOW = "low"
    MEDIUM = "medium"
    HIGH = "high"


class Followup(Base):
    __tablename__ = "followups"
    __table_args__ = (
        Index("ix_followups_doctor_status", "doctor_id", "status"),
        Index("ix_followups_patient_status", "patient_id", "status"),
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
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[str | None] = mapped_column(Text)
    instructions: Mapped[str | None] = mapped_column(Text)
    due_date: Mapped[date | None] = mapped_column(Date, index=True)
    status: Mapped[FollowupStatus] = mapped_column(
        SAEnum(
            FollowupStatus,
            name="followup_status",
            native_enum=False,
            length=20,
            validate_strings=True,
        ),
        nullable=False,
        default=FollowupStatus.PENDING,
        index=True,
    )
    priority: Mapped[FollowupPriority] = mapped_column(
        SAEnum(
            FollowupPriority,
            name="followup_priority",
            native_enum=False,
            length=20,
            validate_strings=True,
        ),
        nullable=False,
        default=FollowupPriority.MEDIUM,
        index=True,
    )
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
        onupdate=func.now(),
    )

    patient: Mapped["Patient"] = relationship(back_populates="followups")
    doctor: Mapped["User"] = relationship(foreign_keys=[doctor_id])

    def is_overdue(self, today: date | None = None) -> bool:
        if self.status != FollowupStatus.PENDING or self.due_date is None:
            return False
        return self.due_date < (today or date.today())

    def __repr__(self) -> str:  # pragma: no cover - debug helper
        return f"<Followup {self.id} status={self.status.value}>"