"""Document schemas."""

from __future__ import annotations

import uuid
from datetime import date, datetime

from pydantic import BaseModel, ConfigDict, Field

from app.models.document import DocumentProcessingStatus, DocumentType


class DocumentBase(BaseModel):
    patient_id: uuid.UUID
    file_name: str = Field(..., min_length=1, max_length=255)
    document_type: DocumentType = DocumentType.OTHER
    description: str | None = None


class DocumentCreate(DocumentBase):
    """Metadata-only creation (used when the file already lives in storage)."""

    model_config = ConfigDict(
        extra="forbid",
        json_schema_extra={
            "example": {
                "patient_id": "1c3a5e88-3b3a-4a2c-9c9c-2f0f1a2b3c4d",
                "file_name": "discharge-summary.pdf",
                "file_type": "application/pdf",
                "storage_path": "patients/1c3a5e88/discharge-summary.pdf",
                "document_type": "discharge_summary",
            }
        }
    )

    storage_path: str = Field(..., min_length=1, max_length=500)
    file_type: str | None = Field(default=None, max_length=150)
    extracted_text: str | None = None
    processing_status: DocumentProcessingStatus = DocumentProcessingStatus.UPLOADED


class DocumentUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    document_type: DocumentType | None = None
    description: str | None = None
    extracted_text: str | None = None
    processing_status: DocumentProcessingStatus | None = None


class DocumentRead(BaseModel):
    """Document metadata. `extracted_text` is only exposed to clinicians.

    `storage_path` is deliberately absent: it is an internal storage identifier,
    not a URL. Clients fetch the bytes from `GET /api/documents/{id}/content`,
    which authorises the caller first.
    """

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    patient_id: uuid.UUID
    uploaded_by: uuid.UUID
    file_name: str
    file_type: str | None = None
    storage_provider: str = "local"
    document_type: DocumentType
    file_size: int | None = None
    description: str | None = None
    extracted_text: str | None = None
    processing_status: DocumentProcessingStatus = DocumentProcessingStatus.UPLOADED
    created_at: datetime
    document_date: date | None = None
    consultation_id: uuid.UUID | None = None
    patient_code: str | None = None
    patient_name: str | None = None
    uploaded_by_name: str | None = None

    @classmethod
    def from_model(cls, obj) -> "DocumentRead":
        patient = getattr(obj, "patient", None)
        uploader = getattr(obj, "uploader", None)
        return cls(
            id=obj.id,
            patient_id=obj.patient_id,
            uploaded_by=obj.uploaded_by,
            file_name=obj.file_name,
            file_type=obj.file_type,
            storage_provider=obj.storage_provider,
            document_type=obj.document_type,
            file_size=obj.file_size,
            description=obj.description,
            extracted_text=obj.extracted_text,
            processing_status=obj.processing_status,
            created_at=obj.created_at,
            document_date=obj.document_date,
            consultation_id=obj.consultation_id,
            patient_code=getattr(patient, "patient_code", None),
            patient_name=getattr(getattr(patient, "user", None), "name", None),
            uploaded_by_name=getattr(uploader, "name", None),
        )


class DocumentListItem(BaseModel):
    """Lightweight entry used in dashboards / timelines (no extracted text)."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    patient_id: uuid.UUID
    file_name: str
    file_type: str | None = None
    document_type: DocumentType
    description: str | None = None
    processing_status: DocumentProcessingStatus = DocumentProcessingStatus.UPLOADED
    created_at: datetime


class DateContextDocument(DocumentListItem):
    """Document as it appears inside a single-date clinical view.

    Adds who uploaded it, which date it belongs to, whether its text has been
    extracted, and whether a doctor has already written a note for that date
    (`is_doctor_note` backs the "don't upload it twice" behaviour).
    """

    file_size: int | None = None
    document_date: date | None = None
    consultation_id: uuid.UUID | None = None
    uploaded_by_name: str | None = None
    uploaded_by_role: str | None = None
    has_extracted_text: bool = False

    @classmethod
    def from_model(cls, obj, uploader=None) -> "DateContextDocument":
        return cls(
            id=obj.id,
            patient_id=obj.patient_id,
            file_name=obj.file_name,
            file_type=obj.file_type,
            document_type=obj.document_type,
            description=obj.description,
            processing_status=obj.processing_status,
            created_at=obj.created_at,
            file_size=obj.file_size,
            document_date=obj.document_date,
            consultation_id=obj.consultation_id,
            uploaded_by_name=getattr(uploader, "name", None),
            uploaded_by_role=(
                uploader.role.value if getattr(uploader, "role", None) else None
            ),
            has_extracted_text=bool(obj.extracted_text),
        )