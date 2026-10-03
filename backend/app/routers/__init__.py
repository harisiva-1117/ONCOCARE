"""API routers."""

from app.routers import (
    appointments,
    auth,
    consultations,
    dashboard,
    documents,
    followups,
    investigations,
    medications,
    patients,
)

__all__ = [
    "appointments",
    "auth",
    "consultations",
    "dashboard",
    "documents",
    "followups",
    "investigations",
    "medications",
    "patients",
]