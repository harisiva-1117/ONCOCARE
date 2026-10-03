"""Consultation readiness, timeline and summary (sections 10, 20)."""

from __future__ import annotations

from datetime import date, timedelta

import pytest


@pytest.fixture()
def patient_with_history(client, world):
    """Patient A1 already has an appointment and two consultations."""
    return world["patient_a1_id"]


def test_readiness_returns_structured_clinical_data(client, world, patient_with_history):
    response = client.get(
        f"/api/consultations/{patient_with_history}/readiness",
        headers=world["doctor_a_headers"],
    )
    assert response.status_code == 200, response.text
    body = response.json()

    for key in (
        "patient_id",
        "patient_code",
        "patient_summary",
        "readiness_score",
        "ready_for_consultation",
        "key_changes_since_last_visit",
        "recent_investigations",
        "medication_history",
        "pending_investigations",
        "pending_followups",
        "previous_consultations",
        "missing_information",
        "timeline",
        "generated_at",
    ):
        assert key in body, f"readiness payload is missing '{key}'"

    assert body["patient_id"] == patient_with_history
    assert isinstance(body["readiness_score"], int)
    assert 0 <= body["readiness_score"] <= 100
    assert isinstance(body["ready_for_consultation"], bool)
    assert body["patient_summary"].strip()


def test_readiness_uses_real_consultation_history(client, world, patient_with_history):
    body = client.get(
        f"/api/consultations/{patient_with_history}/readiness",
        headers=world["doctor_a_headers"],
    ).json()
    assert body["last_consultation_date"] is not None
    assert len(body["previous_consultations"]) >= 2
    assert body["next_appointment"] is not None


def test_timeline_is_chronological(client, world, patient_with_history):
    body = client.get(
        f"/api/consultations/{patient_with_history}/timeline",
        headers=world["doctor_a_headers"],
    )
    assert body.status_code == 200, body.text
    events = body.json()["events"]
    assert events, "the timeline must not be empty for a patient with history"

    dates = [event["date"] for event in events]
    assert dates == sorted(dates), "timeline events must be ordered oldest first"
    for event in events:
        assert set(event) >= {"date", "type", "title", "source"}


def test_readiness_and_timeline_block_other_doctors_and_other_patients(
    client, world, patient_with_history
):
    paths = (
        f"/api/consultations/{patient_with_history}/readiness",
        f"/api/consultations/{patient_with_history}/timeline",
        f"/api/consultations/{patient_with_history}/summary",
    )
    for path in paths:
        assert client.get(path, headers=world["doctor_b_headers"]).status_code == 403, path
        assert client.get(path, headers=world["patient_a2_auth"]).status_code == 403, path
        assert client.get(path).status_code == 401, path
        # The owning patient may read their own readiness.
        assert client.get(path, headers=world["patient_a1_auth"]).status_code == 200, path


def test_summary_is_generated_from_real_data(client, world, patient_with_history):
    body = client.get(
        f"/api/consultations/{patient_with_history}/summary",
        headers=world["doctor_a_headers"],
    )
    assert body.status_code == 200, body.text
    payload = body.json()
    assert payload["patient_id"] == patient_with_history
    assert payload["total_consultations"] >= 2
    assert payload["last_consultation_date"] is not None
    assert payload["last_summary"], "the summary must quote the stored clinical note"
    assert 0 <= payload["readiness_score"] <= 100


def test_consultation_dates_may_not_be_in_the_future(client, world):
    future = (date.today() + timedelta(days=3)).isoformat()
    response = client.post(
        "/api/consultations",
        headers=world["doctor_a_headers"],
        json={
            "patient_id": world["patient_a1_id"],
            "consultation_date": f"{future}T10:00:00",
            "chief_complaint": "From the future",
        },
    )
    assert response.status_code == 422
    assert "future" in response.text.lower()


def test_consultation_crud_round_trip(client, world):
    created = client.post(
        "/api/consultations",
        headers=world["doctor_a_headers"],
        json={
            "patient_id": world["patient_a2_id"],
            "consultation_date": f"{(date.today() - timedelta(days=2)).isoformat()}T12:00:00",
            "chief_complaint": "Shoulder review",
            "summary": "Grade 2 supraspinatus tear",
            "key_changes": "Pain improved from 7/10 to 3/10",
            "pending_actions": "Review in 4 weeks",
        },
    )
    assert created.status_code == 201, created.text
    consultation = created.json()
    assert consultation["doctor_id"] == world["doctor_a_id"]

    updated = client.put(
        f"/api/consultations/{consultation['id']}",
        headers=world["doctor_a_headers"],
        json={"pending_actions": "Continue physiotherapy for 4 weeks"},
    )
    assert updated.status_code == 200
    assert updated.json()["pending_actions"] == "Continue physiotherapy for 4 weeks"

    assert client.delete(
        f"/api/consultations/{consultation['id']}", headers=world["doctor_a_headers"]
    ).status_code in (200, 204)
