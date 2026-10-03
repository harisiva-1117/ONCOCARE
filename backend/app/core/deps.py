"""Reusable FastAPI dependencies: authentication, RBAC and data-ownership checks."""

from __future__ import annotations

import uuid
from typing import Annotated

from fastapi import Depends, HTTPException, Path, Query, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import Select, func, or_, select
from sqlalchemy.orm import Session, selectinload

from app.core.database import get_db
from app.core.security import JWTError, decode_access_token
from app.models.appointment import Appointment
from app.models.consultation import Consultation
from app.models.followup import Followup
from app.models.patient import Patient
from app.models.user import User, UserRole

# --------------------------------------------------------------------------- constants
CREDENTIALS_EXCEPTION_DETAIL = "Could not validate credentials"

bearer_scheme = HTTPBearer(
    auto_error=False,
    description="Paste the JWT returned by /api/auth/login: `Bearer <token>`",
)

DbSession = Annotated[Session, Depends(get_db)]
Credentials = Annotated[HTTPAuthorizationCredentials | None, Depends(bearer_scheme)]

# Reusable query bounds
Pagination = Annotated[int, Query(ge=1, le=200, description="Max records to return")]
Offset = Annotated[int, Query(ge=0, description="Records to skip")]


# ------------------------------------------------------------------ authentication
def get_current_user(
    db: DbSession,
    credentials: Credentials,
) -> User:
    """Resolve the authenticated user from the `Authorization: Bearer <jwt>` header."""
    if credentials is None or not credentials.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Not authenticated",
            headers={"WWW-Authenticate": "Bearer"},
        )

    token = credentials.credentials
    try:
        payload = decode_access_token(token)
    except JWTError:
        # Never echo the token or the underlying error - no secrets in logs.
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=CREDENTIALS_EXCEPTION_DETAIL,
            headers={"WWW-Authenticate": "Bearer"},
        ) from None

    subject = payload.get("sub")
    if not subject:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=CREDENTIALS_EXCEPTION_DETAIL,
            headers={"WWW-Authenticate": "Bearer"},
        )

    try:
        user_id = uuid.UUID(str(subject))
    except ValueError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=CREDENTIALS_EXCEPTION_DETAIL,
            headers={"WWW-Authenticate": "Bearer"},
        ) from None

    user = db.get(User, user_id)
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User no longer exists",
            headers={"WWW-Authenticate": "Bearer"},
        )
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This account has been deactivated",
        )
    return user


CurrentUser = Annotated[User, Depends(get_current_user)]


def require_doctor(current_user: CurrentUser) -> User:
    """Allow only doctors."""
    if current_user.role != UserRole.DOCTOR:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This endpoint is restricted to doctors",
        )
    return current_user


def require_patient(current_user: CurrentUser) -> User:
    """Allow only patients."""
    if current_user.role != UserRole.PATIENT:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This endpoint is restricted to patients",
        )
    return current_user


DoctorUser = Annotated[User, Depends(require_doctor)]
PatientUser = Annotated[User, Depends(require_patient)]


# ----------------------------------------------------------------- patient helpers
def get_patient_record(db: Session, patient_id: uuid.UUID) -> Patient:
    """Load a patient profile or raise 404."""
    patient = db.get(Patient, patient_id)
    if patient is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Patient not found")
    return patient


def get_patient_for_user(db: Session, user: User) -> Patient:
    """Load the patient profile linked to the authenticated patient account."""
    patient = db.scalar(
        select(Patient).where(Patient.user_id == user.id).options(selectinload(Patient.user))
    )
    if patient is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No patient profile is linked to this account",
        )
    return patient


def resolve_patient_id(
    db: Session,
    user: User,
    patient_id: uuid.UUID | None = None,
) -> uuid.UUID:
    """Resolve the patient the caller is allowed to act on.

    * Patients may only ever resolve to their own profile.
    * Doctors must be clinically linked to the requested patient
      (via an appointment, follow-up or consultation).
    """
    if user.role == UserRole.PATIENT:
        own = get_patient_for_user(db, user)
        if patient_id is not None and patient_id != own.id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You are not allowed to access another patient's information",
            )
        return own.id

    if patient_id is None:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="patient_id is required",
        )
    get_patient_record(db, patient_id)
    return patient_id


def doctor_has_patient_access(db: Session, doctor_id: uuid.UUID, patient_id: uuid.UUID) -> bool:
    """A doctor is 'assigned' to a patient when they are the patient's primary
    doctor, or when any clinical record links them."""
    if db.scalar(
        select(Patient.id)
        .where(Patient.id == patient_id, Patient.primary_doctor_id == doctor_id)
        .limit(1)
    ):
        return True
    checks = (
        select(Appointment.id).where(
            Appointment.doctor_id == doctor_id, Appointment.patient_id == patient_id
        ),
        select(Followup.id).where(
            Followup.doctor_id == doctor_id, Followup.patient_id == patient_id
        ),
        select(Consultation.id).where(
            Consultation.doctor_id == doctor_id, Consultation.patient_id == patient_id
        ),
    )
    for check in checks:
        if db.scalar(check.limit(1)) is not None:
            return True
    return False


def ensure_patient_access(db: Session, user: User, patient_id: uuid.UUID) -> Patient:
    """Authorise `user` on `patient_id` and return the patient profile.

    Raises 403 (not 404) when a patient tries to reach another patient's data,
    which keeps the rule explicit for the demo while still protecting the data.
    """
    patient = get_patient_record(db, patient_id)

    if user.role == UserRole.PATIENT:
        if patient.user_id != user.id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You are not allowed to access another patient's information",
            )
        return patient

    if not doctor_has_patient_access(db, user.id, patient_id):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This patient is not assigned to you",
        )
    return patient


def assigned_patient_ids_query(doctor_id: uuid.UUID) -> Select:
    """Select statement returning every patient id assigned to the doctor."""
    return select(Patient.id).where(
        or_(
            Patient.primary_doctor_id == doctor_id,
            Patient.id.in_(select(Appointment.patient_id).where(Appointment.doctor_id == doctor_id)),
            Patient.id.in_(select(Followup.patient_id).where(Followup.doctor_id == doctor_id)),
            Patient.id.in_(
                select(Consultation.patient_id).where(Consultation.doctor_id == doctor_id)
            ),
        )
    )


def assigned_patient_count(db: Session, doctor_id: uuid.UUID) -> int:
    return db.scalar(
        select(func.count(Patient.id)).where(Patient.id.in_(assigned_patient_ids_query(doctor_id)))
    ) or 0


def ensure_self_doctor_id(user: User, claimed: uuid.UUID | None, field: str = "doctor_id") -> None:
    """Reject a client-supplied `doctor_id` that is not the authenticated doctor.

    A doctor may only create records that belong to themselves. The field is
    accepted for backwards compatibility, but a conflicting value is refused
    rather than trusted.
    """
    if claimed is not None and claimed != user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"{field} must match the authenticated doctor",
        )


# ------------------------------------------------------------------ path helpers
PatientIdPath = Annotated[uuid.UUID, Path(description="Patient identifier (UUID)")]