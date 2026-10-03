"""Dashboard endpoints for both portals."""

from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import DoctorUser, PatientUser, get_patient_for_user
from app.schemas.followup import FollowupStats
from app.services import dashboard_service, followup_service

router = APIRouter(prefix="/dashboard", tags=["Dashboard"])


@router.get(
    "/doctor",
    summary="Doctor dashboard",
    description=(
        "Counters and worklists for the signed-in doctor: total patients, "
        "pending / missed / completed / high-priority follow-ups, today's "
        "appointments, pending investigations, recent patients and the patients "
        "who need administrative follow-up."
    ),
)
def doctor_dashboard(doctor: DoctorUser, db: Session = Depends(get_db)) -> dict:
    return dashboard_service.get_doctor_dashboard(db, doctor)


@router.get(
    "/doctor/followup-stats",
    response_model=FollowupStats,
    summary="Follow-up counters only",
)
def doctor_followup_stats(doctor: DoctorUser, db: Session = Depends(get_db)) -> FollowupStats:
    scope = dashboard_service.doctor_patient_scope(db, doctor)
    return followup_service.get_followup_stats(db, scope)


@router.get(
    "/patient",
    summary="Patient dashboard",
    description=(
        "Only the authenticated patient's own data: next appointment, pending "
        "follow-ups, pending investigations, recent documents and recent care events."
    ),
)
def patient_dashboard(patient_user: PatientUser, db: Session = Depends(get_db)) -> dict:
    patient = get_patient_for_user(db, patient_user)
    return dashboard_service.get_patient_dashboard(db, patient)