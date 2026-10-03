"""Dashboards, appointments, investigations and medications (sections 12-15, 20)."""

from __future__ import annotations

from datetime import date, timedelta

FUTURE_APPOINTMENT = (date.today() + timedelta(days=7)).isoformat() + "T10:00:00"


def test_doctor_dashboard_is_computed_not_hard_coded(client, world):
    response = client.get("/api/dashboard/doctor", headers=world["doctor_a_headers"])
    assert response.status_code == 200, response.text
    body = response.json()
    for key in (
        "total_patients",
        "pending_followups",
        "missed_followups",
        "completed_followups",
        "overdue_followups",
        "high_priority_followups",
        "pending_investigations",
        "recent_patients",
        "patients_requiring_attention",
        "generated_at",
    ):
        assert key in body, f"doctor dashboard is missing '{key}'"

    # The counters must agree with the underlying data, not be invented.
    scoped = client.get("/api/followups", headers=world["doctor_a_headers"]).json()
    pending = [row for row in scoped if row["status"] == "pending"]
    assert body["pending_followups"] == len(pending)
    patients = client.get("/api/patients", headers=world["doctor_a_headers"]).json()
    assert body["total_patients"] == len(patients)


def test_followup_stats_endpoint(client, world):
    response = client.get("/api/dashboard/doctor/followup-stats", headers=world["doctor_a_headers"])
    assert response.status_code == 200, response.text
    body = response.json()
    for key in ("total", "pending", "missed", "completed", "cancelled", "high_priority", "overdue"):
        assert key in body, key
    assert body["total"] == body["pending"] + body["missed"] + body["completed"] + body["cancelled"]


def test_patient_dashboard_is_scoped_to_the_requester(client, world):
    mine = client.get("/api/dashboard/patient", headers=world["patient_a1_auth"])
    assert mine.status_code == 200, mine.text
    assert mine.json()["patient"]["id"] == world["patient_a1_id"]

    other = client.get("/api/dashboard/patient", headers=world["patient_a2_auth"])
    assert other.json()["patient"]["id"] == world["patient_a2_id"]


def test_appointment_crud_and_status_flow(client, world):
    created = client.post(
        "/api/appointments",
        headers=world["doctor_a_headers"],
        json={
            "patient_id": world["patient_a2_id"],
            "appointment_date": FUTURE_APPOINTMENT,
            "appointment_type": "procedure",
            "reason": "ACL reconstruction",
            "location": "Block C, Room 3",
        },
    )
    assert created.status_code == 201, created.text
    appointment = created.json()
    assert appointment["doctor_id"] == world["doctor_a_id"]
    assert appointment["status"] == "scheduled"

    confirmed = client.patch(
        f"/api/appointments/{appointment['id']}/status",
        headers=world["doctor_a_headers"],
        json={"status": "completed"},
    )
    assert confirmed.status_code == 200, confirmed.text
    assert confirmed.json()["status"] == "completed"

    listed = client.get("/api/appointments", headers=world["doctor_a_headers"])
    assert listed.status_code == 200
    assert all(row["patient_id"] != world["patient_b1_id"] for row in listed.json())


def test_appointment_cannot_be_edited_by_another_doctor_or_patient(client, world):
    created = client.post(
        "/api/appointments",
        headers=world["doctor_a_headers"],
        json={"patient_id": world["patient_a2_id"], "appointment_date": FUTURE_APPOINTMENT},
    ).json()
    for headers in (world["doctor_b_headers"], world["patient_a1_auth"]):
        assert client.put(
            f"/api/appointments/{created['id']}", headers=headers, json={"reason": "hijack"}
        ).status_code == 403


def test_investigation_lifecycle(client, world):
    created = client.post(
        "/api/investigations",
        headers=world["doctor_a_headers"],
        json={"patient_id": world["patient_a1_id"], "name": "MRI knee", "status": "ordered"},
    )
    assert created.status_code == 201, created.text
    investigation = created.json()
    assert investigation["ordered_by"] == world["doctor_a_id"]

    completed = client.put(
        f"/api/investigations/{investigation['id']}",
        headers=world["doctor_a_headers"],
        json={"status": "completed", "result_summary": "ACL tear confirmed"},
    )
    assert completed.status_code == 200
    assert completed.json()["status"] == "completed"
    assert client.get(
        "/api/investigations", headers=world["doctor_a_headers"]
    ).status_code == 200


def test_medication_lifecycle(client, world):
    created = client.post(
        "/api/medications",
        headers=world["doctor_a_headers"],
        json={
            "patient_id": world["patient_a1_id"],
            "name": "Paracetamol 500mg",
            "dosage": "500 mg",
            "frequency": "Twice daily",
            "status": "active",
        },
    )
    assert created.status_code == 201, created.text
    medication = created.json()
    assert medication["prescribed_by"] == world["doctor_a_id"]

    stopped = client.put(
        f"/api/medications/{medication['id']}",
        headers=world["doctor_a_headers"],
        json={"status": "stopped"},
    )
    assert stopped.status_code == 200
    assert stopped.json()["status"] == "stopped"
    assert client.get(
        "/api/medications", headers=world["doctor_a_headers"]
    ).status_code == 200


def test_patient_cannot_create_clinical_records(client, world):
    assert client.post(
        "/api/investigations",
        headers=world["patient_a1_auth"],
        json={"patient_id": world["patient_a1_id"], "name": "Self ordered"},
    ).status_code == 403
    assert client.post(
        "/api/medications",
        headers=world["patient_a1_auth"],
        json={"patient_id": world["patient_a1_id"], "name": "Self prescribed"},
    ).status_code == 403
    assert client.post(
        "/api/appointments",
        headers=world["patient_a1_auth"],
        json={"patient_id": world["patient_a1_id"], "appointment_date": FUTURE_APPOINTMENT},
    ).status_code == 403


def test_unknown_endpoint_returns_json_404(client):
    response = client.get("/api/does-not-exist")
    assert response.status_code == 404
    assert response.headers["content-type"].startswith("application/json")
