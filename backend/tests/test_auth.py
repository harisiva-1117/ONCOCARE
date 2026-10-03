"""Authentication and registration (section 13 / section 20)."""

from __future__ import annotations

import uuid

from tests.conftest import TEST_PASSWORD


def test_register_patient_returns_201_and_can_log_in(client):
    email = f"test.reg.{uuid.uuid4().hex[:8]}@demo-healthcare.org"
    response = client.post(
        "/api/auth/register",
        json={
            "name": "Registered Patient",
            "email": email,
            "password": TEST_PASSWORD,
            "role": "patient",
            "date_of_birth": "1992-03-14",
            "gender": "female",
        },
    )
    assert response.status_code == 201, response.text
    body = response.json()
    assert body["user"]["role"] == "patient"
    assert body["user"]["email"] == email
    assert body["access_token"]

    login = client.post("/api/auth/login", json={"email": email, "password": TEST_PASSWORD})
    assert login.status_code == 200
    assert login.json()["access_token"]


def test_register_doctor_via_public_api_is_refused(client):
    """Doctor accounts are provisioned by an admin, never self-registered."""
    response = client.post(
        "/api/auth/register",
        json={
            "name": "Self Service Doctor",
            "email": f"test.selfdoc.{uuid.uuid4().hex[:8]}@demo.clinic",
            "password": TEST_PASSWORD,
            "role": "doctor",
        },
    )
    assert response.status_code == 403
    assert "patient" in response.json()["detail"].lower()


def test_register_rejects_duplicate_email(client):
    email = f"test.dup.{uuid.uuid4().hex[:8]}@demo-healthcare.org"
    payload = {
        "name": "Duplicate Test",
        "email": email,
        "password": TEST_PASSWORD,
        "role": "patient",
    }
    assert client.post("/api/auth/register", json=payload).status_code == 201
    assert client.post("/api/auth/register", json=payload).status_code == 409


def test_register_rejects_weak_password_and_bad_role(client):
    weak = client.post(
        "/api/auth/register",
        json={
            "name": "Weak Password",
            "email": f"test.weak.{uuid.uuid4().hex[:8]}@demo-healthcare.org",
            "password": "short",
            "role": "patient",
        },
    )
    assert weak.status_code == 422

    bad_role = client.post(
        "/api/auth/register",
        json={
            "name": "Bad Role",
            "email": f"test.role.{uuid.uuid4().hex[:8]}@demo-healthcare.org",
            "password": TEST_PASSWORD,
            "role": "admin",
        },
    )
    assert bad_role.status_code == 422


def test_login_doctor_and_patient(client, world):
    doctor = client.post(
        "/api/auth/login",
        json={"email": world["doctor_a_email"], "password": TEST_PASSWORD},
    )
    assert doctor.status_code == 200
    assert doctor.json()["user"]["role"] == "doctor"

    patient = client.post(
        "/api/auth/login",
        json={"email": world["patient_a1_email"], "password": TEST_PASSWORD},
    )
    assert patient.status_code == 200
    assert patient.json()["user"]["role"] == "patient"


def test_login_with_wrong_password_is_401(client, world):
    response = client.post(
        "/api/auth/login", json={"email": world["doctor_a_email"], "password": "wrong-password"}
    )
    assert response.status_code == 401
    assert "detail" in response.json()


def test_login_missing_password_is_422(client, world):
    response = client.post("/api/auth/login", json={"email": world["doctor_a_email"]})
    assert response.status_code == 422


def test_me_requires_a_valid_token(client, world):
    missing = client.get("/api/auth/me")
    assert missing.status_code == 401

    garbage = client.get("/api/auth/me", headers={"Authorization": "Bearer not-a-jwt"})
    assert garbage.status_code == 401

    tampered = client.get(
        "/api/auth/me",
        headers={"Authorization": f"{world['doctor_a_token']}tampered"},
    )
    assert tampered.status_code == 401

    ok = client.get("/api/auth/me", headers=world["doctor_a_headers"])
    assert ok.status_code == 200
    assert ok.json()["email"] == world["doctor_a_email"]


def test_expired_token_is_rejected(client, world):
    """A token signed with an already expired `exp` must not authenticate."""
    from datetime import timedelta

    from app.core.security import create_access_token

    expired = create_access_token(
        world["doctor_a_id"], expires_delta=timedelta(minutes=-5)
    )
    response = client.get(
        "/api/auth/me", headers={"Authorization": f"Bearer {expired}"}
    )
    assert response.status_code == 401


def test_responses_never_leak_secrets(client, world):
    responses = [
        client.post(
            "/api/auth/login",
            json={"email": world["doctor_a_email"], "password": TEST_PASSWORD},
        ),
        client.get("/api/auth/me", headers=world["doctor_a_headers"]),
        client.get("/api/patients", headers=world["doctor_a_headers"]),
    ]
    for response in responses:
        assert response.status_code == 200
        text = response.text
        assert "password_hash" not in text
        payload = response.json()
        users = payload.get("user") if isinstance(payload, dict) else None
        if isinstance(users, dict):
            assert "password" not in users
            assert "password_hash" not in users
        for secret_marker in ("JWT_SECRET", "DB_PASSWORD", "postgresql://", "psycopg2"):
            assert secret_marker not in text
