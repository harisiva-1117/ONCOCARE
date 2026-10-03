"""Consultation schemas + consultation-readiness aggregation payloads."""

from __future__ import annotations

import uuid
from datetime import date, datetime

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.models.appointment import AppointmentStatus, AppointmentType
from app.models.document import DocumentType
from app.models.followup import FollowupPriority, FollowupStatus
from app.models.investigation import InvestigationStatus
from app.models.medication import MedicationStatus
from app.schemas.care_event import TimelineItem


class ConsultationBase(BaseModel):
    patient_id: uuid.UUID
    consultation_date: datetime
    appointment_id: uuid.UUID | None = None
    chief_complaint: str | None = None
    summary: str | None = None
    key_changes: str | None = None
    pending_actions: str | None = None
    missing_information: str | None = None
    follow_up_date: datetime | None = None

    @field_validator("consultation_date")
    @classmethod
    def _consultation_not_future(cls, value: datetime) -> datetime:
        # A consultation records a visit that already happened. Scheduling is
        # modelled by appointments and follow-ups, not by future consultations.
        now = datetime.now(value.tzinfo) if value.tzinfo else datetime.now()
        if value > now:
            raise ValueError("consultation_date cannot be in the future")
        return value


class ConsultationCreate(ConsultationBase):
    model_config = ConfigDict(
        extra="forbid",
        json_schema_extra={
            "example": {
                "patient_id": "1c3a5e88-3b3a-4a2c-9c9c-2f0f1a2b3c4d",
                "consultation_date": "2026-09-01T11:00:00+05:30",
                "chief_complaint": "Post-operative pain review",
                "summary": "Recovering well, pain reduced from 7/10 to 3/10.",
                "key_changes": "Mobility improved; physiotherapy continued.",
                "pending_actions": "Complete remaining physiotherapy sessions.",
                "missing_information": "Latest haemoglobin report not available.",
                "follow_up_date": "2026-09-15T11:00:00+05:30",
            }
        }
    )

    doctor_id: uuid.UUID | None = Field(
        default=None,
        description=(
            "Optional. Must match the authenticated doctor - it is never trusted "
            "as an assignment. Omit it to record the consultation for yourself."
        ),
    )


class ConsultationUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    consultation_date: datetime | None = None
    chief_complaint: str | None = None
    summary: str | None = None
    key_changes: str | None = None
    pending_actions: str | None = None
    missing_information: str | None = None
    follow_up_date: datetime | None = None

    @field_validator("consultation_date")
    @classmethod
    def _consultation_not_future(cls, value: datetime | None) -> datetime | None:
        if value is None:
            return value
        now = datetime.now(value.tzinfo) if value.tzinfo else datetime.now()
        if value > now:
            raise ValueError("consultation_date cannot be in the future")
        return value


class ConsultationRead(ConsultationBase):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    doctor_id: uuid.UUID
    created_at: datetime
    updated_at: datetime
    patient_code: str | None = None
    patient_name: str | None = None
    doctor_name: str | None = None

    @classmethod
    def from_model(cls, obj) -> "ConsultationRead":
        patient = getattr(obj, "patient", None)
        doctor = getattr(obj, "doctor", None)
        return cls(
            id=obj.id,
            patient_id=obj.patient_id,
            doctor_id=obj.doctor_id,
            consultation_date=obj.consultation_date,
            appointment_id=obj.appointment_id,
            chief_complaint=obj.chief_complaint,
            summary=obj.summary,
            key_changes=obj.key_changes,
            pending_actions=obj.pending_actions,
            missing_information=obj.missing_information,
            follow_up_date=obj.follow_up_date,
            created_at=obj.created_at,
            updated_at=obj.updated_at,
            patient_code=getattr(patient, "patient_code", None),
            patient_name=getattr(getattr(patient, "user", None), "name", None),
            doctor_name=getattr(doctor, "name", None),
        )


class ConsultationSummary(BaseModel):
    """Condensed, LLM-friendly snapshot of a patient's clinical history."""

    patient_id: uuid.UUID
    patient_code: str
    patient_name: str | None = None
    total_consultations: int = 0
    last_consultation_date: date | None = None
    last_consultation_doctor: str | None = None
    last_summary: str | None = None
    last_key_changes: str | None = None
    last_pending_actions: str | None = None
    last_missing_information: str | None = None
    next_appointment: datetime | None = None
    active_medications: int = 0
    pending_investigations: int = 0
    open_followups: int = 0
    documents_on_file: int = 0
    readiness_score: int = Field(
        default=0, ge=0, le=100, description="0-100 information completeness score"
    )
    generated_at: datetime


# --------------------------------------------------------------------------
# Consultation readiness - deterministic data aggregation layer.
# The optional AI enrichment step will consume this payload later; nothing in
# these endpoints depends on an LLM being available.
# --------------------------------------------------------------------------
class ReadinessInvestigation(BaseModel):
    id: uuid.UUID
    name: str
    category: str | None = None
    investigation_date: date | None = None
    status: InvestigationStatus
    result_summary: str | None = None


class ReadinessMedication(BaseModel):
    id: uuid.UUID
    name: str
    dosage: str | None = None
    frequency: str | None = None
    start_date: date | None = None
    end_date: date | None = None
    status: MedicationStatus


class ReadinessFollowup(BaseModel):
    id: uuid.UUID
    title: str
    description: str | None = None
    due_date: date | None = None
    status: FollowupStatus
    priority: FollowupPriority
    is_overdue: bool = False


class ReadinessConsultation(BaseModel):
    id: uuid.UUID
    consultation_date: datetime
    doctor_name: str | None = None
    summary: str | None = None
    key_changes: str | None = None
    pending_actions: str | None = None
    missing_information: str | None = None


class ReadinessDocument(BaseModel):
    id: uuid.UUID
    file_name: str
    document_type: DocumentType
    created_at: datetime
    has_extracted_text: bool = False


class ReadinessAppointment(BaseModel):
    id: uuid.UUID
    appointment_date: datetime
    appointment_type: AppointmentType
    status: AppointmentStatus
    doctor_name: str | None = None


class TimelineEntry(BaseModel):
    """Backwards-compatible alias for the shared timeline item shape."""

    date: date
    type: str
    title: str
    description: str | None = None
    source: str | None = None
    reference_id: uuid.UUID | None = None


class ReadinessListItem(BaseModel):
    """Generic labelled item used for readiness bullet lists."""

    label: str
    detail: str | None = None
    event_date: date | None = None
    source: str | None = None


class ConsultationReadiness(BaseModel):
    """Aggregated, AI-ready readiness payload for the next consultation."""

    model_config = ConfigDict(
        json_schema_extra={
            "example": {
                "patient_summary": "45 y/o male with 3 previous consultations...",
                "key_changes_since_last_visit": ["Pain score 7/10 -> 3/10"],
                "recent_investigations": [],
                "medication_history": [],
                "pending_investigations": [],
                "pending_followups": [],
                "previous_consultations": [],
                "missing_information": ["Latest haemoglobin report"],
                "timeline": [],
            }
        }
    )

    patient_id: uuid.UUID
    patient_code: str
    patient_name: str | None = None
    patient_summary: str
    readiness_score: int = Field(default=0, ge=0, le=100)
    ready_for_consultation: bool = False
    last_consultation_date: date | None = None
    next_appointment: datetime | None = None
    key_changes_since_last_visit: list[str] = Field(default_factory=list)
    recent_investigations: list[ReadinessInvestigation] = Field(default_factory=list)
    medication_history: list[ReadinessMedication] = Field(default_factory=list)
    pending_investigations: list[ReadinessInvestigation] = Field(default_factory=list)
    pending_followups: list[ReadinessFollowup] = Field(default_factory=list)
    previous_consultations: list[ReadinessConsultation] = Field(default_factory=list)
    missing_information: list[str] = Field(default_factory=list)
    documents: list[ReadinessDocument] = Field(default_factory=list)
    upcoming_appointments: list[ReadinessAppointment] = Field(default_factory=list)
    timeline: list[TimelineItem] = Field(default_factory=list)
    generated_at: datetime