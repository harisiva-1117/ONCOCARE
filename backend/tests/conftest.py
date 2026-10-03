"""Shared pytest fixtures.

The suite runs against the configured PostgreSQL database but **never resets or
wipes it**: every fixture user/patient is created with a unique suffix and
removed again during teardown, so the demo dataset is left untouched.
"""

from __future__ import annotations

import uuid
from datetime import date, datetime, timedelta, timezone
from typing import Any, Iterator

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import delete, select

from app.core.database import SessionLocal
from app.core.security import hash_password
from app.main import app
from app.models.appointment import Appointment
from app.models.care_event import CareEvent
from app.models.consultation import Consultation
from app.models.document import Document
from app.models.followup import Followup
from app.models.investigation import Investigation
from app.models.medication import Medication
from app.models.patient import Patient
from app.models.user import User, UserRole

TEST_PASSWORD = "Test@12345"

# Fixed offsets so assertions about "past" and "future" stay stable.
PAST = date.today() - timedelta(days=30)
FUTURE = date.today() + timedelta(days=30)


# --------------------------------------------------------------------- helpers
def _create_doctor(db, name: str, email: str) -> User:
    """Insert a doctor directly.

    There is no public doctor self-registration (it is refused on purpose), so
    tests provision doctors the way an administrator would.
    """
    user = User(
        name=name,
        email=email,
        password_hash=hash_password(TEST_PASSWORD),
        role=UserRole.DOCTOR,
        is_active=True,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


def _delete_world(patient_ids: list[uuid.UUID], email_tag: str) -> None:
    """Remove everything the suite created, in foreign-key safe order.

    Accounts are matched on the unique per-run email tag so that patient login
    rows (whose ids the API never exposes) are removed too.
    """
    with SessionLocal() as db:
        if patient_ids:
            for model in (
                CareEvent,
                Document,
                Medication,
                Investigation,
                Consultation,
                Followup,
                Appointment,
            ):
                db.execute(delete(model).where(model.patient_id.in_(patient_ids)))
            db.execute(delete(Patient).where(Patient.id.in_(patient_ids)))
        db.execute(
            delete(User).where(User.email.like(f"%{email_tag}%"))
        )
        db.commit()


# -------------------------------------------------------------------- fixtures
@pytest.fixture(scope="session")
def client() -> Iterator[TestClient]:
    """FastAPI test client with the application lifespan running."""
    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture(scope="session")
def world(client: TestClient) -> Iterator[dict[str, Any]]:
    """Two doctors, three patients and a small clinical history.

    * ``doctor_a`` owns ``patient_a1`` / ``patient_a2``
    * ``doctor_b`` owns ``patient_b1`` (used for the "not assigned" checks)
    """
    tag = uuid.uuid4().hex[:8]
    emails = {
        "doctor_a": f"test.docA.{tag}@demo.clinic",
        "doctor_b": f"test.docB.{tag}@demo.clinic",
    }

    with SessionLocal() as db:
        doctor_a = _create_doctor(db, "Test Doctor A", emails["doctor_a"])
        doctor_b = _create_doctor(db, "Test Doctor B", emails["doctor_b"])
        doctor_a_id, doctor_b_id = doctor_a.id, doctor_b.id

    patient_ids: list[uuid.UUID] = []
    ctx: dict[str, Any] = {"tag": tag}

    def _token(email: str) -> str:
        response = client.post(
            "/api/auth/login", json={"email": email, "password": TEST_PASSWORD}
        )
        assert response.status_code == 200, response.text
        return response.json()["access_token"]

    def _auth(token: str) -> dict[str, str]:
        return {"Authorization": f"Bearer {token}"}

    def _create_patient(owner_token: str, code: str, name: str, email: str, dob: date):
        response = client.post(
            "/api/patients",
            headers=_auth(owner_token),
            json={
                "name": name,
                "email": email,
                "password": TEST_PASSWORD,
                "patient_code": code,
                "date_of_birth": dob.isoformat(),
                "gender": "male",
                "phone": "+91 90000 00000",
            },
        )
        assert response.status_code == 201, response.text
        body = response.json()
        patient_ids.append(uuid.UUID(body["id"]))
        return body

    ctx["doctor_a_token"] = _token(emails["doctor_a"])
    ctx["doctor_b_token"] = _token(emails["doctor_b"])
    ctx["doctor_a_id"] = str(doctor_a_id)
    ctx["doctor_b_id"] = str(doctor_b_id)
    ctx["doctor_a_email"] = emails["doctor_a"]
    ctx["doctor_b_email"] = emails["doctor_b"]
    ctx["auth"] = _auth

    ctx["patient_a1"] = _create_patient(
        ctx["doctor_a_token"], f"T{tag}-A1", "Test Patient A1", f"test.a1.{tag}@demo-healthcare.org", date(1990, 5, 20)
    )
    ctx["patient_a2"] = _create_patient(
        ctx["doctor_a_token"], f"T{tag}-A2", "Test Patient A2", f"test.a2.{tag}@demo-healthcare.org", date(1985, 8, 2)
    )
    ctx["patient_b1"] = _create_patient(
        ctx["doctor_b_token"], f"T{tag}-B1", "Test Patient B1", f"test.b1.{tag}@demo-healthcare.org", date(1978, 1, 15)
    )
    ctx["patient_a1_id"] = ctx["patient_a1"]["id"]
    ctx["patient_a2_id"] = ctx["patient_a2"]["id"]
    ctx["patient_b1_id"] = ctx["patient_b1"]["id"]

    def _patient_token(email: str) -> str:
        return _token(email)

    ctx["patient_a1_email"] = f"test.a1.{tag}@demo-healthcare.org"
    ctx["patient_a2_email"] = f"test.a2.{tag}@demo-healthcare.org"
    ctx["patient_b1_email"] = f"test.b1.{tag}@demo-healthcare.org"
    ctx["patient_a1_token"] = _patient_token(ctx["patient_a1_email"])
    ctx["patient_a2_token"] = _patient_token(ctx["patient_a2_email"])
    ctx["patient_a1_auth"] = _auth(ctx["patient_a1_token"])
    ctx["patient_a2_auth"] = _auth(ctx["patient_a2_token"])
    ctx["doctor_a_headers"] = _auth(ctx["doctor_a_token"])
    ctx["doctor_b_headers"] = _auth(ctx["doctor_b_token"])

    # Give patient A1 some history so readiness and the timeline are meaningful.
    client.post(
        "/api/appointments",
        headers=ctx["doctor_a_headers"],
        json={
            "patient_id": ctx["patient_a1_id"],
            "appointment_date": f"{FUTURE.isoformat()}T10:00:00",
            "appointment_type": "follow_up",
            "reason": "Routine review",
        },
    )
    client.post(
        "/api/consultations",
        headers=ctx["doctor_a_headers"],
        json={
            "patient_id": ctx["patient_a1_id"],
            "consultation_date": f"{PAST.isoformat()}T09:00:00",
            "chief_complaint": "Knee pain review",
            "summary": "Improving",
        },
    )
    ctx["consultation"] = client.post(
        "/api/consultations",
        headers=ctx["doctor_a_headers"],
        json={
            "patient_id": ctx["patient_a1_id"],
            "consultation_date": f"{PAST.isoformat()}T11:00:00",
            "chief_complaint": "Second earlier visit",
            "summary": "Swelling reduced, mobility improving",
            "key_changes": "Range of motion 70 to 95 degrees",
            "pending_actions": "Continue physiotherapy",
        },
    ).json()

    try:
        yield ctx
    finally:
        _delete_world(patient_ids, tag)


@pytest.fixture()
def upload_dir(tmp_path, monkeypatch) -> Iterator[Any]:
    """Redirect document storage to a temporary directory for upload tests."""
    from app.core import config

    target = tmp_path / "uploads"
    monkeypatch.setattr(config.settings, "UPLOAD_DIR", str(target))
    yield target
