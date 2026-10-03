"""Authentication schemas."""

from __future__ import annotations

import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

from app.models.user import UserRole

# Demo-friendly minimum length; a production build would also enforce strength rules.
PASSWORD_MIN_LENGTH = 8


class UserCreate(BaseModel):
    """Registration payload."""

    model_config = ConfigDict(
        extra="forbid",
        json_schema_extra={
            "example": {
                "name": "Dr. Anita Rao",
                "email": "anita.rao@demo.clinic",
                "password": "Demo@12345",
                "role": "doctor",
            }
        }
    )

    name: str = Field(..., min_length=2, max_length=150)
    email: EmailStr
    password: str = Field(..., min_length=PASSWORD_MIN_LENGTH, max_length=128)
    role: UserRole = UserRole.PATIENT

    # Optional patient profile fields (used when role = patient).
    date_of_birth: str | None = Field(default=None, description="YYYY-MM-DD")
    gender: str | None = None
    phone: str | None = Field(default=None, max_length=30)
    address: str | None = None

    @field_validator("password")
    @classmethod
    def _password_not_blank(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("password must not be blank")
        return value

    @field_validator("name")
    @classmethod
    def _name_stripped(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise ValueError("name must contain at least 2 non-space characters")
        return cleaned


class LoginRequest(BaseModel):
    model_config = ConfigDict(
        extra="forbid",
        json_schema_extra={
            "example": {"email": "doctor@demo.clinic", "password": "Demo@12345"}
        }
    )

    email: EmailStr
    password: str = Field(..., min_length=1)


class AuthUser(BaseModel):
    """The user object returned inside the login / register response."""

    model_config = ConfigDict(from_attributes=True, protected_namespaces=())

    id: uuid.UUID
    name: str
    email: EmailStr
    role: UserRole
    is_active: bool = True
    created_at: datetime | None = None


class Token(BaseModel):
    model_config = ConfigDict(
        json_schema_extra={
            "example": {
                "access_token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
                "token_type": "bearer",
                "user": {
                    "id": "0f9b1f6e-2f0a-4a1f-9d5a-1b2c3d4e5f60",
                    "name": "Dr. Anita Rao",
                    "email": "anita.rao@demo.clinic",
                    "role": "doctor",
                },
            }
        }
    )

    access_token: str
    token_type: str = "bearer"
    expires_in: int | None = Field(default=None, description="Token lifetime in seconds")
    user: AuthUser


class UserRead(BaseModel):
    """`GET /api/auth/me` response - never contains the password hash."""

    model_config = ConfigDict(from_attributes=True, protected_namespaces=())

    id: uuid.UUID
    name: str
    email: EmailStr
    role: UserRole
    is_active: bool = True
    created_at: datetime | None = None
    patient_id: uuid.UUID | None = Field(
        default=None, description="Present when the logged-in user is a patient"
    )