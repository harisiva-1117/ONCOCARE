"""Pydantic v2 API schemas grouped by domain."""

from app.schemas.appointment import (
    AppointmentCreate,
    AppointmentRead,
    AppointmentStatusUpdate,
    AppointmentUpdate,
)
from app.schemas.auth import AuthUser, LoginRequest, Token, UserCreate, UserRead
from app.schemas.care_event import (
    CareEventRead,
    TimelineItem,
    TimelineResponse,
)
from app.schemas.common import Message, Page, PageMeta
from app.schemas.consultation import (
    ConsultationCreate,
    ConsultationRead,
    ConsultationReadiness,
    ConsultationSummary,
    ConsultationUpdate,
    ReadinessFollowup,
    ReadinessListItem,
)
from app.schemas.date_context import (
    DateContext,
    DateContextCounts,
    DateSummary,
    DateSummaryFinding,
    DateSummaryRequest,
    DocumentInterpretation,
    DocumentInterpretationRequest,
)
from app.schemas.document import (
    DateContextDocument,
    DocumentCreate,
    DocumentListItem,
    DocumentRead,
    DocumentUpdate,
)
from app.schemas.followup import FollowupCreate, FollowupRead, FollowupStats, FollowupUpdate
from app.schemas.investigation import (
    InvestigationCreate,
    InvestigationRead,
    InvestigationUpdate,
)
from app.schemas.medication import MedicationCreate, MedicationRead, MedicationUpdate
from app.schemas.patient import (
    PatientCreate,
    PatientRead,
    PatientSummary,
    PatientUpdate,
)

__all__ = [
    "AppointmentCreate",
    "AppointmentRead",
    "AppointmentStatusUpdate",
    "AppointmentUpdate",
    "AuthUser",
    "CareEventRead",
    "ConsultationCreate",
    "ConsultationRead",
    "ConsultationReadiness",
    "ConsultationSummary",
    "ConsultationUpdate",
    "DateContext",
    "DateContextCounts",
    "DateContextDocument",
    "DateSummary",
    "DateSummaryFinding",
    "DateSummaryRequest",
    "DocumentCreate",
    "DocumentInterpretation",
    "DocumentInterpretationRequest",
    "DocumentListItem",
    "DocumentRead",
    "DocumentUpdate",
    "FollowupCreate",
    "FollowupRead",
    "FollowupStats",
    "FollowupUpdate",
    "InvestigationCreate",
    "InvestigationRead",
    "InvestigationUpdate",
    "LoginRequest",
    "MedicationCreate",
    "MedicationRead",
    "MedicationUpdate",
    "Message",
    "Page",
    "PageMeta",
    "PatientCreate",
    "PatientRead",
    "PatientSummary",
    "PatientUpdate",
    "ReadinessFollowup",
    "ReadinessListItem",
    "TimelineItem",
    "TimelineResponse",
    "Token",
    "UserCreate",
    "UserRead",
]