"""Authentication endpoints: register, login, me."""

from __future__ import annotations

import logging

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import CurrentUser
from app.core.security import create_access_token, token_expiry_seconds, verify_password
from app.models.patient import Gender
from app.models.user import User, UserRole
from app.schemas.auth import AuthUser, LoginRequest, Token, UserCreate, UserRead
from app.schemas.common import Message
from app.services.patient_service import register_patient_user

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/auth", tags=["Authentication"])


def _build_token(user: User) -> Token:
    token = create_access_token(
        subject=str(user.id), role=user.role.value, extra_claims={"email": user.email}
    )
    return Token(
        access_token=token,
        token_type="bearer",
        expires_in=token_expiry_seconds(),
        user=AuthUser.model_validate(user),
    )


@router.post(
    "/register",
    response_model=Token,
    status_code=status.HTTP_201_CREATED,
    summary="Register a patient account",
    responses={
        403: {"model": Message, "description": "Self-registration is limited to patients"},
        409: {"model": Message, "description": "Email already registered"},
    },
)
def register(payload: UserCreate, db: Session = Depends(get_db)) -> Token:
    # Self-service signup must never be able to mint a doctor account; doctors
    # are provisioned by an administrator (demo: scripts/seed_demo_data.py).
    if payload.role != UserRole.PATIENT:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=(
                "Self-registration is limited to patient accounts. "
                "Doctor accounts are provisioned by an administrator."
            ),
        )

    email = payload.email.lower()
    if db.scalar(select(User.id).where(func.lower(User.email) == email)):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email address already exists",
        )

    dob = None
    if payload.date_of_birth:
        from datetime import date as _date

        try:
            dob = _date.fromisoformat(payload.date_of_birth)
        except ValueError:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="date_of_birth must use the YYYY-MM-DD format",
            ) from None
    gender = None
    if payload.gender:
        try:
            gender = Gender(payload.gender.lower())
        except ValueError:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"gender must be one of {[g.value for g in Gender]}",
            ) from None
    user, _patient = register_patient_user(
        db,
        name=payload.name,
        email=email,
        password=payload.password,
        date_of_birth=dob,
        gender=gender,
        phone=payload.phone,
        address=payload.address,
    )

    db.commit()
    db.refresh(user)
    return _build_token(user)


@router.post(
    "/login",
    response_model=Token,
    summary="Exchange email + password for a JWT",
    responses={
        401: {"model": Message, "description": "Invalid credentials"},
    },
)
def login(payload: LoginRequest, db: Session = Depends(get_db)) -> Token:
    user = db.scalar(select(User).where(func.lower(User.email) == payload.email.lower()))
    # Same error for unknown email and wrong password - no user enumeration.
    if user is None or not verify_password(payload.password, user.password_hash):
        logger.info("Failed login attempt for email %s", payload.email.lower())
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect email or password",
            headers={"WWW-Authenticate": "Bearer"},
        )
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This account has been deactivated",
        )
    return _build_token(user)


@router.get(
    "/me",
    response_model=UserRead,
    summary="Current authenticated user",
)
def me(current_user: CurrentUser, db: Session = Depends(get_db)) -> UserRead:
    from app.models.patient import Patient

    patient = db.scalar(select(Patient.id).where(Patient.user_id == current_user.id))
    return UserRead(
        id=current_user.id,
        name=current_user.name,
        email=current_user.email,
        role=current_user.role,
        is_active=current_user.is_active,
        created_at=current_user.created_at,
        patient_id=patient,
    )