"""Health and API metadata (section 4)."""

from __future__ import annotations


def test_health_reports_api_and_database_status(client):
    response = client.get("/health")
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["status"] == "healthy"
    assert body["database"] == "connected"


def test_health_is_not_lying_when_the_database_is_down(client, monkeypatch):
    """The check must fail loudly instead of reporting a false 'connected'."""
    from app.core import database

    monkeypatch.setattr(
        database, "check_database_connection", lambda: False, raising=True
    )
    # The route resolves the helper through the module it was imported from.
    import app.main as main_module

    monkeypatch.setattr(main_module, "check_database_connection", lambda: False)

    response = client.get("/health")
    assert response.status_code == 503
    body = response.json()
    assert body["status"] != "healthy"
    assert body["database"] == "unavailable"


def test_openapi_and_docs_are_served(client):
    assert client.get("/openapi.json").status_code == 200
    assert client.get("/docs").status_code == 200
    spec = client.get("/openapi.json").json()
    assert "/api/followups" in spec["paths"]
    assert "/api/consultations/{patient_id}/readiness" in spec["paths"]
