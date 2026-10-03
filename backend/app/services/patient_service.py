"""Patient profile service - CRUD, listing rules and ownership enforcement."""

from __future__ import annotations

from datetime import date

from fastapi import HTTPException, status
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, joinedload

from app.core.deps import assigned_patient_ids_query
from app.core.security import hash_password
from app.models.patient import Patient
from app.models.user import User, UserRole
from app.schemas.patient import PatientCreate, PatientUpdate
from app.services.timeline_service import build_timeline

PATIENT_CODE_PREFIX = "HCP"


# ------------------------------------------------------------------- utilities
def generate_patient_code(db: Session) -> str:
    """Return a unique human readable patient code, e.g. ``HCP-0007``."""
    count = db.scalar(select(func.count(Patient.id))) or 0
    for offset in range(1, 10000):
        candidate = f"{PATIENT_CODE_PREFIX}-{count + offset:04d}"
        exists = db.scalar(select(Patient.id).where(Patient.patient_code == candidate).limit(1))
        if exists is None:
            return candidate
    raise HTTPException(  # pragma: no cover - astronomically unlikely
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        detail="Unable to allocate a patient code",
    )


def _patient_base_query():
    return select(Patient).options(
        joinedload(Patient.user),
    )


def get_patient_by_code(db: Session, patient_code: str) -> Patient | None:
    return db.scalar(_patient_base_query().where(Patient.patient_code == patient_code))


# --------------------------------------------------------------------- queries
def list_patients_for_user(
    db: Session,
    user: User,
    *,
    search: str | None = None,
    skip: int = 0,
    limit: int = 50,
) -> tuple[list[Patient], int]:
    """List the patients the caller is allowed to see.

    * doctor -> only assigned patients
    * patient -> only their own profile
    """
    stmt = _patient_base_query()
    count_stmt = select(func.count(Patient.id))

    if user.role == UserRole.DOCTOR:
        assigned = assigned_patient_ids_query(user.id)
        stmt = stmt.where(Patient.id.in_(assigned))
        count_stmt = count_stmt.where(Patient.id.in_(assigned))
    else:
        stmt = stmt.where(Patient.user_id == user.id)
        count_stmt = count_stmt.where(Patient.user_id == user.id)

    if search:
        pattern = f"%{search.strip()}%"
        # Name/email live on the linked user row - match through an EXISTS subquery.
        name_match = (
            select(Patient.id).join(User, User.id == Patient.user_id).where(
                or_(User.name.ilike(pattern), User.email.ilike(pattern))
            )
        )
        stmt = stmt.where(
            or_(
                Patient.patient_code.ilike(pattern),
                Patient.phone.ilike(pattern),
                Patient.id.in_(name_match),
            )
        )
        count_stmt = count_stmt.where(
            or_(
                Patient.patient_code.ilike(pattern),
                Patient.phone.ilike(pattern),
                Patient.id.in_(name_match),
            )
        )

    total = db.scalar(count_stmt) or 0
    patients = db.scalars(
        stmt.order_by(Patient.patient_code.asc()).offset(skip).limit(limit)
    ).unique().all()
    return list(patients), total


# ---------------------------------------------------------------------- writes
def create_patient(db: Session, payload: PatientCreate, created_by: User) -> Patient:
    """Create a patient profile (and a login account when an email is supplied)."""
    email = payload.email.lower() if payload.email else None
    if email:
        existing = db.scalar(select(User).where(func.lower(User.email) == email))
        if existing is not None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="A user with this email address already exists",
            )

    patient_code = payload.patient_code or generate_patient_code(db)
    if db.scalar(select(Patient.id).where(Patient.patient_code == patient_code).limit(1)):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Patient code '{patient_code}' is already in use",
        )

    user: User | None = None
    if email:
        if not payload.password:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="password is required when creating a patient account",
            )
        user = User(
            name=payload.name or email.split("@")[0].title(),
            email=email,
            password_hash=hash_password(payload.password),
            role=UserRole.PATIENT,
        )
        db.add(user)
        db.flush()

    patient = Patient(
        user_id=user.id if user else None,
        patient_code=patient_code,
        primary_doctor_id=created_by.id if created_by.role == UserRole.DOCTOR else None,
        date_of_birth=payload.date_of_birth,
        gender=payload.gender,
        phone=payload.phone,
        address=payload.address,
        blood_group=payload.blood_group,
    )
    db.add(patient)
    db.flush()

    if payload.assigned_doctor_id:
        # Creating an appointment row establishes the doctor-patient assignment.
        from app.models.appointment import Appointment, AppointmentStatus, AppointmentType

        db.add(
            Appointment(
                patient_id=patient.id,
                doctor_id=payload.assigned_doctor_id,
                appointment_date=date.today(),
                appointment_type=AppointmentType.NEW_CONSULTATION,
                status=AppointmentStatus.COMPLETED,
                notes="Auto-created registration visit to establish care assignment",
            )
        )
        db.flush()

    db.refresh(patient)
    return patient


def update_patient(db: Session, patient: Patient, payload: PatientUpdate, user: User) -> Patient:
    """Update a profile. Patients may edit their own contact details only."""
    data = payload.model_dump(exclude_unset=True)

    if user.role == UserRole.PATIENT:
        allowed = {"name", "phone", "address", "gender", "blood_group", "date_of_birth", "email"}
        forbidden = set(data) - allowed
        if forbidden:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"You are not allowed to update: {', '.join(sorted(forbidden))}",
            )

    email = data.pop("email", None)
    if email is not None and patient.user is not None:
        email = email.lower()
        clash = db.scalar(
            select(User).where(func.lower(User.email) == email, User.id != patient.user_id)
        )
        if clash is not None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="A user with this email address already exists",
            )
        patient.user.email = email

    name = data.pop("name", None)
    if name is not None and patient.user is not None:
        patient.user.name = name

    for field, value in data.items():
        setattr(patient, field, value)

    db.flush()
    db.refresh(patient)
    return patient


def register_patient_user(
    db: Session,
    *,
    name: str,
    email: str,
    password: str,
    date_of_birth: date | None = None,
    gender=None,
    phone: str | None = None,
    address: str | None = None,
) -> tuple[User, Patient]:
    """Used by self-registration: creates the account *and* the patient profile."""
    email = email.lower()
    if db.scalar(select(User).where(func.lower(User.email) == email)):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email address already exists",
        )

    user = User(
        name=name,
        email=email,
        password_hash=hash_password(password),
        role=UserRole.PATIENT,
    )
    db.add(user)
    db.flush()

    patient = Patient(
        user_id=user.id,
        patient_code=generate_patient_code(db),
        date_of_birth=date_of_birth,
        gender=gender,
        phone=phone,
        address=address,
    )
    db.add(patient)
    db.flush()
    db.refresh(patient)
    return user, patient


# -------------------------------------------------------------------- timeline
def get_patient_timeline(db: Session, patient: Patient) -> list:
    return build_timeline(db, patient)


def patient_display_name(patient: Patient) -> str | None:
    return patient.user.name if patient.user else None


__all__ = [
    "create_patient",
    "generate_patient_code",
    "get_patient_by_code",
    "get_patient_timeline",
    "list_patients_for_user",
    "patient_display_name",
    "register_patient_user",
    "update_patient",
]