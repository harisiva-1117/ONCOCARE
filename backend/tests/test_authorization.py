"""Role-based and object-level authorization (sections 7, 8, 20)."""

from __future__ import annotations

NO_TOKEN_HEADERS = {"Authorization": "Bearer not-a-jwt"}


def test_protected_endpoints_require_a_token(client, world):
    for path in (
        "/api/patients",
        "/api/appointments",
        "/api/followups",
        "/api/consultations",
        "/api/investigations",
        "/api/medications",
        f"/api/documents/patient/{world['patient_a1_id']}",
        f"/api/consultations/{world['patient_a1_id']}/readiness",
        "/api/dashboard/doctor",
    ):
        assert client.get(path).status_code == 401, path
        assert client.get(path, headers=NO_TOKEN_HEADERS).status_code == 401, path


def test_patient_cannot_use_doctor_only_routes(client, world):
    assert client.get(
        "/api/dashboard/doctor", headers=world["patient_a1_auth"]
    ).status_code == 403
    assert client.get(
        "/api/dashboard/doctor/followup-stats", headers=world["patient_a1_auth"]
    ).status_code == 403
    assert client.post(
        "/api/patients",
        headers=world["patient_a1_auth"],
        json={"name": "Self registered", "date_of_birth": "1990-01-01"},
    ).status_code == 403


def test_doctor_cannot_use_patient_only_routes(client, world):
    assert client.get("/api/dashboard/patient", headers=world["doctor_a_headers"]).status_code == 403


def test_doctor_reads_and_updates_own_patient(client, world):
    patient_id = world["patient_a1_id"]
    read = client.get(f"/api/patients/{patient_id}", headers=world["doctor_a_headers"])
    assert read.status_code == 200
    assert read.json()["id"] == patient_id

    updated = client.put(
        f"/api/patients/{patient_id}",
        headers=world["doctor_a_headers"],
        json={"phone": "+91 91111 11111", "address": "Updated by test"},
    )
    assert updated.status_code == 200, updated.text
    assert updated.json()["phone"] == "+91 91111 11111"


def test_doctor_is_denied_a_patient_they_do_not_own(client, world):
    """The core isolation guarantee."""
    other = world["patient_b1_id"]
    assert client.get(f"/api/patients/{other}", headers=world["doctor_a_headers"]).status_code == 403
    assert client.put(
        f"/api/patients/{other}",
        headers=world["doctor_a_headers"],
        json={"phone": "+91 90000 00000"},
    ).status_code == 403
    assert client.get(f"/api/consultations/{other}/readiness", headers=world["doctor_a_headers"]).status_code == 403
    assert client.get(f"/api/documents/patient/{other}", headers=world["doctor_a_headers"]).status_code == 403


def test_patient_sees_only_own_record(client, world):
    body = client.get("/api/patients", headers=world["patient_a1_auth"])
    assert body.status_code == 200
    rows = body.json()
    assert [row["id"] for row in rows] == [world["patient_a1_id"]]
    assert rows[0]["name"] == "Test Patient A1"

    other = client.get(f"/api/patients/{world['patient_a2_id']}", headers=world["patient_a1_auth"])
    assert other.status_code == 403


def test_patient_list_is_scoped_to_self(client, world):
    body = client.get("/api/patients", headers=world["patient_a1_auth"]).json()
    assert [row["id"] for row in body] == [world["patient_a1_id"]]

    doctor_body = client.get("/api/patients", headers=world["doctor_a_headers"]).json()
    doctor_ids = {row["id"] for row in doctor_body}
    assert world["patient_a1_id"] in doctor_ids
    assert world["patient_a2_id"] in doctor_ids
    assert world["patient_b1_id"] not in doctor_ids


def test_doctor_cannot_assign_a_patient_to_another_doctor(client, world):
    """`assigned_doctor_id` must not let a doctor widen their own access."""
    response = client.post(
        "/api/patients",
        headers=world["doctor_a_headers"],
        json={
            "name": "Spoof Attempt",
            "email": f"test.spoof.{world['tag']}@demo-healthcare.org",
            "password": "Test@12345",
            "patient_code": f"T{world['tag']}-SPOOF",
            "date_of_birth": "1990-01-01",
            "gender": "male",
            "assigned_doctor_id": world["doctor_b_id"],
        },
    )
    assert response.status_code == 403
    assert "assigned" in response.json()["detail"].lower()


def test_spoofed_doctor_id_cannot_be_written_on_records(client, world):
    """Regression: a doctor must never file records under another doctor."""
    patient_id = world["patient_a1_id"]
    other_doctor = world["doctor_b_id"]

    for path, payload in (
        (
            "/api/appointments",
            {
                "patient_id": patient_id,
                "appointment_date": "2027-01-01T10:00:00",
                "appointment_type": "new_consultation",
                "doctor_id": other_doctor,
            },
        ),
        (
            "/api/followups",
            {
                "patient_id": patient_id,
                "title": "Spoofed assignment",
                "doctor_id": other_doctor,
            },
        ),
        (
            "/api/consultations",
            {
                "patient_id": patient_id,
                "consultation_date": "2024-01-01T10:00:00",
                "chief_complaint": "Spoofed assignment",
                "doctor_id": other_doctor,
            },
        ),
    ):
        response = client.post(path, headers=world["doctor_a_headers"], json=payload)
        assert response.status_code == 403, path
        assert "doctor" in response.json()["detail"].lower()


def test_matching_doctor_id_is_accepted(client, world):
    """The field stays usable when it agrees with the authenticated doctor."""
    response = client.post(
        "/api/followups",
        headers=world["doctor_a_headers"],
        json={
            "patient_id": world["patient_a1_id"],
            "title": "Self id accepted",
            "doctor_id": world["doctor_a_id"],
        },
    )
    assert response.status_code == 201, response.text
    assert response.json()["doctor_id"] == world["doctor_a_id"]


def test_ownership_cannot_be_moved_with_an_update(client, world):
    """`doctor_id` / `patient_id` are rejected on update, not silently ignored."""
    followup = client.post(
        "/api/followups",
        headers=world["doctor_a_headers"],
        json={"patient_id": world["patient_a1_id"], "title": "Immutable ownership"},
    ).json()

    for payload in ({"doctor_id": world["doctor_b_id"]}, {"patient_id": world["patient_a2_id"]}):
        response = client.put(
            f"/api/followups/{followup['id']}",
            headers=world["doctor_a_headers"],
            json=payload,
        )
        assert response.status_code == 422, payload

    after = client.get(f"/api/followups/{followup['id']}", headers=world["doctor_a_headers"]).json()
    assert after["doctor_id"] == world["doctor_a_id"]
    assert after["patient_id"] == world["patient_a1_id"]


def test_missing_resources_return_404_not_500(client, world):
    import uuid

    ghost = uuid.uuid4()
    assert client.get(f"/api/patients/{ghost}", headers=world["doctor_a_headers"]).status_code == 404
    assert client.get(f"/api/followups/{ghost}", headers=world["doctor_a_headers"]).status_code == 404
    assert client.get(f"/api/consultations/{ghost}", headers=world["doctor_a_headers"]).status_code == 404
