"""Document metadata (binary file kept in Supabase Storage / local uploads)."""

from __future__ import annotations

import enum
import uuid
from datetime import date, datetime
from typing import TYPE_CHECKING

from sqlalchemy import (
    BigInteger,
    Date,
    DateTime,
    Enum as SAEnum,
    ForeignKey,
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


class DocumentType(str, enum.Enum):
    LAB_REPORT = "lab_report"
    IMAGING_REPORT = "imaging_report"
    PRESCRIPTION = "prescription"
    DISCHARGE_SUMMARY = "discharge_summary"
    REFERRAL_LETTER = "referral_letter"
    CLINICAL_NOTE = "clinical_note"
    OTHER = "other"


class DocumentProcessingStatus(str, enum.Enum):
    """Lifecycle hook so OCR / AI enrichment can be added later without a migration."""

    UPLOADED = "uploaded"
    OCR_PENDING = "ocr_pending"
    OCR_COMPLETED = "ocr_completed"
    OCR_FAILED = "ocr_failed"
    PROCESSED = "processed"


class Document(Base):
    __tablename__ = "documents"

    id: Mapped[uuid.UUID] = mapped_column(
        PGUUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    patient_id: Mapped[uuid.UUID] = mapped_column(
        PGUUID(as_uuid=True),
        ForeignKey("patients.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    uploaded_by: Mapped[uuid.UUID] = mapped_column(
        PGUUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    file_name: Mapped[str] = mapped_column(String(255), nullable=False)
    file_type: Mapped[str | None] = mapped_column(String(150))
    storage_path: Mapped[str] = mapped_column(String(500), nullable=False)
    storage_provider: Mapped[str] = mapped_column(
        String(20), nullable=False, default="local"
    )
    document_type: Mapped[DocumentType] = mapped_column(
        SAEnum(
            DocumentType,
            name="document_type",
            native_enum=False,
            length=30,
            validate_strings=True,
        ),
        nullable=False,
        default=DocumentType.OTHER,
        index=True,
    )
    file_size: Mapped[int | None] = mapped_column(BigInteger)
    description: Mapped[str | None] = mapped_column(Text)
    # Clinical date of the document. Distinct from `created_at` (the upload
    # moment) so a doctor can file a written note against the visit it belongs
    # to even when they upload it later. NULL means "use the upload date".
    document_date: Mapped[date | None] = mapped_column(Date, index=True)
    # Set when the document belongs to a specific consultation/visit.
    consultation_id: Mapped[uuid.UUID | None] = mapped_column(
        PGUUID(as_uuid=True),
        ForeignKey("consultations.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    # Populated later by the OCR worker / AI pipeline.
    extracted_text: Mapped[str | None] = mapped_column(Text)
    processing_status: Mapped[DocumentProcessingStatus] = mapped_column(
        SAEnum(
            DocumentProcessingStatus,
            name="document_processing_status",
            native_enum=False,
            length=20,
            validate_strings=True,
        ),
        nullable=False,
        default=DocumentProcessingStatus.UPLOADED,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now(), index=True
    )

    patient: Mapped["Patient"] = relationship(back_populates="documents")
    uploader: Mapped["User"] = relationship(foreign_keys=[uploaded_by])

    def __repr__(self) -> str:  # pragma: no cover - debug helper
        return f"<Document {self.file_name} type={self.document_type.value}>"