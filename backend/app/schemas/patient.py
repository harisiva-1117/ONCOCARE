"""Patient schemas."""

from __future__ import annotations

import uuid
from datetime import date, datetime

from pydantic import (
    BaseModel,
    ConfigDict,
    EmailStr,
    Field,
    field_validator,
    model_validator,
)

from app.models.patient import Gender

ROLE_RESTRICTED_FIELDS_NOTE = (
    "Patients may only update their own contact details; clinical fields are read-only."
)


class PatientBase(BaseModel):
    date_of_birth: date | None = None
    gender: Gender | None = None
    phone: str | None = Field(default=None, max_length=30)
    address: str | None = None
    blood_group: str | None = Field(default=None, max_length=10)

    @field_validator("date_of_birth")
    @classmethod
    def _dob_not_future(cls, value: date | None) -> date | None:
        if value and value > date.today():
            raise ValueError("date_of_birth cannot be in the future")
        return value


class PatientCreate(PatientBase):
    """Doctor-facing creation payload.

    A linked `users` row (role = patient) is created automatically when an email
    is supplied so the patient can log in to the patient portal.
    """

    model_config = ConfigDict(
        extra="forbid",
        json_schema_extra={
            "example": {
                "name": "Ravi Kumar",
                "email": "ravi.kumar@example.test",
                "password": "Demo@12345",
                "patient_code": "HCP-0001",
                "date_of_birth": "1988-04-12",
                "gender": "male",
                "phone": "+91 90000 00001",
                "address": "12 Example Street, Example City",
            }
        }
    )

    patient_code: str | None = Field(
        default=None,
        max_length=30,
        description="Optional; auto-generated as HCP-XXXX when omitted",
    )
    name: str | None = Field(default=None, max_length=150)
    email: EmailStr | None = None
    password: str | None = Field(default=None, min_length=8, max_length=128)
    assigned_doctor_id: uuid.UUID | None = Field(
        default=None, description="Optional: create the first appointment link to a doctor"
    )


class PatientUpdate(BaseModel):
    """All fields optional - only the provided ones are updated."""

    model_config = ConfigDict(
        extra="forbid",
        json_schema_extra={
            "example": {
                "phone": "+91 90000 00999",
                "address": "48 Updated Avenue, Example City",
                "blood_group": "O+",
            }
        }
    )

    name: str | None = Field(default=None, max_length=150)
    phone: str | None = Field(default=None, max_length=30)
    address: str | None = None
    date_of_birth: date | None = None
    gender: Gender | None = None
    blood_group: str | None = Field(default=None, max_length=10)
    email: EmailStr | None = None

    @field_validator("date_of_birth")
    @classmethod
    def _dob_not_future(cls, value: date | None) -> date | None:
        if value and value > date.today():
            raise ValueError("date_of_birth cannot be in the future")
        return value


class PatientRead(PatientBase):
    """Patient profile returned by the API (joined with its user account)."""

    model_config = ConfigDict(from_attributes=True, protected_namespaces=())

    id: uuid.UUID
    user_id: uuid.UUID | None = None
    patient_code: str
    name: str | None = None
    email: EmailStr | None = None
    age: int | None = Field(default=None, description="Derived from date_of_birth")
    created_at: datetime
    updated_at: datetime

    @model_validator(mode="after")
    def _derive_age(self) -> "PatientRead":
        if self.age is None and self.date_of_birth:
            today = date.today()
            self.age = (
                today.year
                - self.date_of_birth.year
                - ((today.month, today.day) < (self.date_of_birth.month, self.date_of_birth.day))
            )
        return self


class PatientSummary(BaseModel):
    """Compact patient reference used inside timelines and dashboards."""

    model_config = ConfigDict(from_attributes=True, protected_namespaces=())

    id: uuid.UUID
    patient_code: str
    name: str | None = None
    gender: Gender | None = None
    age: int | None = None