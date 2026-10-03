"""Follow-up actions: lifecycle, statuses and authorization (sections 8, 9, 20)."""

from __future__ import annotations

from datetime import date, timedelta

import pytest

PAST_DUE = (date.today() - timedelta(days=5)).isoformat()
FUTURE_DUE = (date.today() + timedelta(days=5)).isoformat()


@pytest.fixture()
def followup(client, world):
    response = client.post(
        "/api/followups",
        headers=world["doctor_a_headers"],
        json={
            "patient_id": world["patient_a1_id"],
            "title": "Send physiotherapy summary",
            "description": "Ask for the latest session notes.",
            "instructions": "Upload the PDF from the clinic portal.",
            "due_date": FUTURE_DUE,
            "priority": "high",
        },
    )
    assert response.status_code == 201, response.text
    return response.json()


def test_create_followup_defaults_to_the_authenticated_doctor(client, world, followup):
    assert followup["doctor_id"] == world["doctor_a_id"]
    assert followup["patient_id"] == world["patient_a1_id"]
    assert followup["status"] == "pending"
    assert followup["priority"] == "high"
    assert followup["title"] == "Send physiotherapy summary"


def test_read_a_single_followup_as_doctor_and_patient(client, world, followup):
    assert client.get(f"/api/followups/{followup['id']}", headers=world["doctor_a_headers"]).status_code == 200
    assert client.get(f"/api/followups/{followup['id']}", headers=world["patient_a1_auth"]).status_code == 200


def test_patient_cannot_update_a_followup(client, world, followup):
    response = client.put(
        f"/api/followups/{followup['id']}",
        headers=world["patient_a1_auth"],
        json={"status": "completed"},
    )
    assert response.status_code == 403


def test_doctor_can_update_status_and_priority(client, world, followup):
    response = client.put(
        f"/api/followups/{followup['id']}",
        headers=world["doctor_a_headers"],
        json={"status": "completed", "priority": "low", "description": "Reviewed by phone."},
    )
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["status"] == "completed"
    assert body["priority"] == "low"
    assert body["description"] == "Reviewed by phone."
    assert body["completed_at"] is not None, "completing must stamp completed_at"


def test_reopening_clears_completed_at(client, world, followup):
    client.put(
        f"/api/followups/{followup['id']}",
        headers=world["doctor_a_headers"],
        json={"status": "completed"},
    )
    reopened = client.put(
        f"/api/followups/{followup['id']}",
        headers=world["doctor_a_headers"],
        json={"status": "pending"},
    )
    assert reopened.status_code == 200
    assert reopened.json()["completed_at"] is None


def test_invalid_status_is_rejected(client, world, followup):
    response = client.put(
        f"/api/followups/{followup['id']}",
        headers=world["doctor_a_headers"],
        json={"status": "teleported"},
    )
    assert response.status_code == 422


def test_due_date_past_and_future_are_both_accepted(client, world):
    past = client.post(
        "/api/followups",
        headers=world["doctor_a_headers"],
        json={"patient_id": world["patient_a1_id"], "title": "Overdue check-in", "due_date": PAST_DUE},
    )
    assert past.status_code == 201

    future = client.post(
        "/api/followups",
        headers=world["doctor_a_headers"],
        json={"patient_id": world["patient_a1_id"], "title": "Upcoming check-in", "due_date": FUTURE_DUE},
    )
    assert future.status_code == 201


def test_list_and_patient_scoped_listing(client, world, followup):
    listed = client.get("/api/followups", headers=world["doctor_a_headers"])
    assert listed.status_code == 200
    assert isinstance(listed.json(), list)
    assert followup["id"] in {row["id"] for row in listed.json()}

    scoped = client.get(
        "/api/followups", headers=world["doctor_a_headers"], params={"patient_id": world["patient_a1_id"]}
    )
    assert scoped.status_code == 200
    assert scoped.json()
    assert all(row["patient_id"] == world["patient_a1_id"] for row in scoped.json())


def test_pending_and_missed_shortcuts_are_scoped_to_the_doctor(client, world, followup):
    pending = client.get("/api/followups/pending", headers=world["doctor_a_headers"])
    assert pending.status_code == 200
    assert all(row["status"] == "pending" for row in pending.json())
    assert all(row["doctor_id"] == world["doctor_a_id"] for row in pending.json())

    missed = client.get("/api/followups/missed", headers=world["doctor_a_headers"])
    assert missed.status_code == 200
    assert all(row["status"] == "missed" for row in missed.json())


def test_patient_listing_is_scoped_to_their_own_followups(client, world, followup):
    body = client.get("/api/followups", headers=world["patient_a1_auth"]).json()
    assert all(row["patient_id"] == world["patient_a1_id"] for row in body)

    denied = client.get(
        "/api/followups", headers=world["doctor_a_headers"], params={"patient_id": world["patient_b1_id"]}
    )
    assert denied.status_code == 403


def test_delete_requires_a_doctor_and_works(client, world, followup):
    assert client.delete(
        f"/api/followups/{followup['id']}", headers=world["patient_a1_auth"]
    ).status_code == 403

    deleted = client.delete(f"/api/followups/{followup['id']}", headers=world["doctor_a_headers"])
    assert deleted.status_code in (200, 204), deleted.text
    assert client.get(f"/api/followups/{followup['id']}", headers=world["doctor_a_headers"]).status_code == 404


def test_create_rejects_unknown_fields_and_a_short_title(client, world):
    unknown = client.post(
        "/api/followups",
        headers=world["doctor_a_headers"],
        json={"patient_id": world["patient_a1_id"], "title": "Extra field", "is_admin": True},
    )
    assert unknown.status_code == 422

    too_short = client.post(
        "/api/followups",
        headers=world["doctor_a_headers"],
        json={"patient_id": world["patient_a1_id"], "title": "x"},
    )
    assert too_short.status_code == 422
