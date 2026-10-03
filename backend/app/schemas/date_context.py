"""Schemas for the "click a date, see everything for that date" view.

The date is the grouping key: one response carries every consultation,
appointment, investigation, medication, follow-up and document recorded on that
calendar day, plus the timeline rows themselves so the drawer can highlight what
the doctor clicked.
"""

from __future__ import annotations

import uuid
from datetime import date, datetime

from pydantic import BaseModel, ConfigDict, Field

from app.schemas.appointment import AppointmentRead
from app.schemas.care_event import TimelineItem
from app.schemas.consultation import ConsultationRead
from app.schemas.document import DateContextDocument
from app.schemas.followup import FollowupRead
from app.schemas.investigation import InvestigationRead
from app.schemas.medication import MedicationRead


class DateContextCounts(BaseModel):
    """Real counts for the header - never hard-coded."""

    clinical_events: int = 0
    consultations: int = 0
    appointments: int = 0
    investigations: int = 0
    medications: int = 0
    followups: int = 0
    documents: int = 0


class DateContext(BaseModel):
    """Everything recorded for one patient on one calendar day."""

    model_config = ConfigDict(
        json_schema_extra={
            "example": {
                "date": "2026-09-18",
                "patient_id": "1c3a5e88-3b3a-4a2c-9c9c-2f0f1a2b3c4d",
                "patient_code": "PT-0001",
                "patient_name": "Ravi Kumar Sharma",
                "counts": {
                    "clinical_events": 6,
                    "consultations": 1,
                    "appointments": 1,
                    "investigations": 2,
                    "medications": 1,
                    "followups": 1,
                    "documents": 4,
                },
                "events": [],
                "consultations": [],
                "appointments": [],
                "investigations": [],
                "medications": [],
                "followups": [],
                "documents": [],
                "previous_event_date": "2026-09-10",
                "has_doctor_note": True,
            }
        }
    )

    date: date
    patient_id: uuid.UUID
    patient_code: str | None = None
    patient_name: str | None = None

    counts: DateContextCounts = Field(default_factory=DateContextCounts)
    events: list[TimelineItem] = Field(default_factory=list)
    consultations: list[ConsultationRead] = Field(default_factory=list)
    appointments: list[AppointmentRead] = Field(default_factory=list)
    investigations: list[InvestigationRead] = Field(default_factory=list)
    medications: list[MedicationRead] = Field(default_factory=list)
    followups: list[FollowupRead] = Field(default_factory=list)
    documents: list[DateContextDocument] = Field(default_factory=list)

    # Nearest earlier date that has any clinical event. Supplied so the AI may
    # make a comparison only when one really exists - never invented.
    previous_event_date: date | None = None
    # True when a doctor has already uploaded a written note for this date.
    has_doctor_note: bool = False
    generated_at: datetime


class DateSummaryRequest(BaseModel):
    """Body for the AI date summary.

    `include_documents` defaults to True so the summary always covers the PDFs on
    the date; the client may turn it off to get the structured-record summary
    alone.
    """

    model_config = ConfigDict(extra="forbid")

    include_documents: bool = True
    include_previous_context: bool = True
    note: str | None = Field(
        default=None,
        max_length=500,
        description="Optional clinician question to focus the summary.",
    )


class DateSummaryFinding(BaseModel):
    statement: str
    source: str | None = Field(
        default=None,
        description="Which record the statement came from, e.g. 'CBC' or a file name.",
    )


class DateSummary(BaseModel):
    """Structured, date-scoped summary. Sections may be empty - never invented."""

    model_config = ConfigDict(
        json_schema_extra={
            "example": {
                "date": "2026-09-18",
                "patient_name": "Ravi Kumar Sharma",
                "visit_summary": "Orthopaedic follow-up for right knee symptoms.",
                "key_findings": [
                    {"statement": "Patient reported reduced pain.", "source": "Consultation"}
                ],
                "investigations": [
                    {"statement": "X-ray - no acute fracture reported.", "source": "Xray_Report.pdf"}
                ],
                "medications": [{"statement": "Paracetamol 500 mg recorded.", "source": "Medication"}],
                "follow_up": [{"statement": "Review in 2 weeks.", "source": "Follow-up"}],
                "documents_reviewed": ["Doctor visit note", "X-ray report"],
                "missing_information": ["No blood pressure recorded"],
                "comparison_with_previous": None,
                "generated_by": "openai_compatible:gpt-4o-mini",
            }
        }
    )

    date: date
    patient_name: str | None = None
    visit_summary: str | None = None
    key_findings: list[DateSummaryFinding] = Field(default_factory=list)
    investigations: list[DateSummaryFinding] = Field(default_factory=list)
    medications: list[DateSummaryFinding] = Field(default_factory=list)
    follow_up: list[DateSummaryFinding] = Field(default_factory=list)
    documents_reviewed: list[str] = Field(default_factory=list)
    missing_information: list[str] = Field(default_factory=list)
    comparison_with_previous: str | None = None
    generated_by: str
    disclaimer: str = (
        "AI-generated summary. Review against the original clinical records "
        "before making clinical decisions."
    )


class DocumentInterpretationRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    question: str | None = Field(
        default=None,
        max_length=500,
        description="Optional focus for the interpretation, e.g. 'summarise the impression'.",
    )


class DocumentInterpretation(BaseModel):
    """Interpretation of ONE document - distinct from the date summary."""

    model_config = ConfigDict(
        json_schema_extra={
            "example": {
                "document_id": "8f14e45f-ceea-467a-9c8a-1b2c3d4e5f60",
                "file_name": "Xray_Report.pdf",
                "document_type": "imaging_report",
                "reported_findings": "No fracture line seen.",
                "reported_impression": "No acute fracture.",
                "key_information": ["Laterality not stated in the report."],
                "not_stated": ["No comparison study available."],
                "source_pages": [1, 2],
                "generated_by": "openai_compatible:gpt-4o-mini",
            }
        }
    )

    document_id: uuid.UUID
    file_name: str
    document_type: str
    reported_findings: str | None = None
    reported_impression: str | None = None
    key_information: list[str] = Field(default_factory=list)
    not_stated: list[str] = Field(default_factory=list)
    source_pages: list[int] = Field(default_factory=list)
    generated_by: str
    disclaimer: str = (
        "AI-generated interpretation of a single document. Review the original "
        "document before making clinical decisions."
    )


class AiUnavailableError(BaseModel):
    """Returned with HTTP 503 when no AI provider is configured."""

    detail: str