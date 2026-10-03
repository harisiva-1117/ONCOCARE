"""SQLAlchemy models for the HealthCare Continuity Platform."""

from app.core.database import Base
from app.models.appointment import Appointment, AppointmentStatus, AppointmentType
from app.models.care_event import CareEvent, CareEventSource, CareEventType
from app.models.consultation import Consultation
from app.models.document import Document, DocumentProcessingStatus, DocumentType
from app.models.followup import Followup, FollowupPriority, FollowupStatus
from app.models.investigation import Investigation, InvestigationStatus
from app.models.medication import Medication, MedicationStatus
from app.models.patient import Gender, Patient
from app.models.user import User, UserRole

__all__ = [
    "Appointment",
    "AppointmentStatus",
    "AppointmentType",
    "Base",
    "CareEvent",
    "CareEventSource",
    "CareEventType",
    "Consultation",
    "Document",
    "DocumentProcessingStatus",
    "DocumentType",
    "Followup",
    "FollowupPriority",
    "FollowupStatus",
    "Gender",
    "Investigation",
    "InvestigationStatus",
    "Medication",
    "MedicationStatus",
    "Patient",
    "User",
    "UserRole",
]