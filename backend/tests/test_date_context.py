"""Date-context view, document content streaming and the AI endpoints.

Covers the behaviour the clinical timeline depends on:

* clicking a date returns EVERYTHING on that date, not one event;
* several documents on one date all appear;
* a date with no activity, a date with a single event and a date with only
  documents all behave sensibly;
* the stored file can be opened without any storage path leaking;
* the AI endpoints never fabricate a result and never reach a provider from the
  browser.
"""

from __future__ import annotations

import io
from datetime import date, timedelta

from app.models.document import DocumentProcessingStatus

# A minimal, valid single-page PDF with a real text layer.
def _pdf_bytes(text: str) -> bytes:
    """Build a tiny PDF containing `text` so pypdf can read it back."""
    escaped = text.replace("\\", r"\\").replace("(", r"\(").replace(")", r"\)")
    stream = f"BT /F1 12 Tf 72 700 Td ({escaped}) Tj ET".encode("latin-1")

    objects = [
        b"<< /Type /Catalog /Pages 2 0 R >>",
        b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] "
        b"/Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>",
        b"<< /Length " + str(len(stream)).encode() + b" >>\nstream\n" + stream + b"\nendstream",
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    ]

    out = bytearray(b"%PDF-1.4\n")
    offsets = []
    for index, body in enumerate(objects, start=1):
        offsets.append(len(out))
        out += f"{index} 0 obj\n".encode() + body + b"\nendobj\n"

    xref_at = len(out)
    out += f"xref\n0 {len(objects) + 1}\n".encode()
    out += b"0000000000 65535 f \n"
    for offset in offsets:
        out += f"{offset:010d} 00000 n \n".encode()
    out += (
        f"trailer\n<< /Size {len(objects) + 1} /Root 1 0 R >>\nstartxref\n{xref_at}\n%%EOF\n"
    ).encode()
    return bytes(out)


PNG_BYTES = (
    b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01"
    b"\x08\x06\x00\x00\x00\x1f\x15\xc4\x89\x00\x00\x00\nIDATx\x9cc\x00\x01"
    b"\x00\x00\x05\x00\x01\r\n-\xb4\x00\x00\x00\x00IEND\xaeB`\x82"
)

# 18 September 2026 - the "everything on one day" scenario.
RICH_DAY = date(2026, 9, 18)
EARLIER_DAY = date(2026, 9, 10)


def _upload(
    client,
    world,
    file_name: str,
    content: bytes,
    content_type: str,
    *,
    patient_id: str | None = None,
    document_type: str = "other",
    document_date: str | None = None,
    consultation_id: str | None = None,
    headers: dict | None = None,
):
    data: dict[str, str] = {
        "patient_id": patient_id or world["patient_a1_id"],
        "document_type": document_type,
    }
    if document_date:
        data["document_date"] = document_date
    if consultation_id:
        data["consultation_id"] = consultation_id
    return client.post(
        "/api/documents/upload",
        headers=headers or world["doctor_a_headers"],
        files={"file": (file_name, io.BytesIO(content), content_type)},
        data=data,
    )


def _rich_day_world(client, world, upload_dir) -> dict:
    """Build a patient day with a consultation, tests, meds, follow-up and PDFs."""
    patient_id = world["patient_a1_id"]
    headers = world["doctor_a_headers"]

    consultation = client.post(
        "/api/consultations",
        headers=headers,
        json={
            "patient_id": patient_id,
            "consultation_date": f"{RICH_DAY.isoformat()}T10:00:00",
            "chief_complaint": "Right knee follow-up",
            "summary": "Patient reports reduced pain",
            "key_changes": "Swelling settled",
        },
    ).json()

    for name in ("Complete Blood Count", "X-ray Right Knee"):
        client.post(
            "/api/investigations",
            headers=headers,
            json={
                "patient_id": patient_id,
                "name": name,
                "investigation_date": RICH_DAY.isoformat(),
                "status": "completed",
                "result_summary": "No acute fracture reported",
            },
        )

    client.post(
        "/api/medications",
        headers=headers,
        json={
            "patient_id": patient_id,
            "name": "Paracetamol 500 mg",
            "dosage": "500 mg",
            "frequency": "Twice daily",
            "start_date": RICH_DAY.isoformat(),
            "status": "active",
        },
    )

    client.post(
        "/api/followups",
        headers=headers,
        json={
            "patient_id": patient_id,
            "title": "Review after 2 weeks",
            # The timeline dates a follow-up by its due date, so a follow-up that
            # is *about* the selected day must be due on it to appear on it.
            "due_date": RICH_DAY.isoformat(),
            "description": "Physiotherapy progress",
        },
    )

    documents = []
    for name, kind in (
        ("Doctor_Visit_Note.pdf", "clinical_note"),
        ("Xray_Report.pdf", "imaging_report"),
        ("CBC_Report.pdf", "lab_report"),
    ):
        response = _upload(
            client,
            world,
            name,
            _pdf_bytes(f"Report body for {name}"),
            "application/pdf",
            document_type=kind,
            document_date=RICH_DAY.isoformat(),
        )
        assert response.status_code == 201, response.text
        documents.append(response.json())

    # A patient-supplied document on the same day.
    patient_doc = _upload(
        client,
        world,
        "Patient_Discharge_Record.pdf",
        _pdf_bytes("Patient provided discharge record"),
        "application/pdf",
        document_type="discharge_summary",
        document_date=RICH_DAY.isoformat(),
        headers=world["patient_a1_auth"],
    )
    if patient_doc.status_code == 201:
        documents.append(patient_doc.json())

    return {"consultation": consultation, "documents": documents}


# ---------------------------------------------------------------- date context
def test_date_context_groups_everything_recorded_that_day(client, world, upload_dir):
    _rich_day_world(client, world, upload_dir)

    response = client.get(
        f"/api/patients/{world['patient_a1_id']}/timeline/{RICH_DAY.isoformat()}",
        headers=world["doctor_a_headers"],
    )
    assert response.status_code == 200, response.text
    body = response.json()

    assert body["date"] == RICH_DAY.isoformat()
    assert body["patient_id"] == world["patient_a1_id"]

    # Every category on that day is present, not just the clicked event.
    assert len(body["consultations"]) == 1
    assert body["consultations"][0]["chief_complaint"] == "Right knee follow-up"
    assert {row["name"] for row in body["investigations"]} == {
        "Complete Blood Count",
        "X-ray Right Knee",
    }
    assert [row["name"] for row in body["medications"]] == ["Paracetamol 500 mg"]
    assert len(body["followups"]) == 1
    assert len(body["documents"]) >= 3

    counts = body["counts"]
    assert counts["consultations"] == 1
    assert counts["investigations"] == 2
    assert counts["medications"] == 1
    assert counts["followups"] == 1
    assert counts["documents"] >= 3
    assert counts["clinical_events"] == counts["consultations"] + counts["investigations"] + (
        counts["medications"] + counts["followups"] + counts["documents"]
    )

    # The timeline rows for the clicked date come back too.
    assert body["events"]
    assert all(event["date"] == RICH_DAY.isoformat() for event in body["events"])


def test_date_context_lists_every_document_on_the_date(client, world, upload_dir):
    _rich_day_world(client, world, upload_dir)

    body = client.get(
        f"/api/patients/{world['patient_a1_id']}/timeline/{RICH_DAY.isoformat()}",
        headers=world["doctor_a_headers"],
    ).json()

    names = {doc["file_name"] for doc in body["documents"]}
    # "Show every document belonging to that date", not just the latest one.
    assert "Doctor_Visit_Note.pdf" in names
    assert "Xray_Report.pdf" in names
    assert "CBC_Report.pdf" in names
    # The world fixture is session-scoped, so an earlier test may already have
    # filed the same file names; what matters is that none were dropped.
    assert body["counts"]["documents"] == len(body["documents"]) >= 3
    assert body["has_doctor_note"] is True
    for doc in body["documents"]:
        assert doc["document_date"] == RICH_DAY.isoformat()
        assert "storage_path" not in doc


def test_date_context_never_exposes_a_storage_path(client, world, upload_dir):
    created = _upload(
        client,
        world,
        "scan.pdf",
        _pdf_bytes("A report"),
        "application/pdf",
        document_type="lab_report",
    )
    assert created.status_code == 201, created.text
    assert "storage_path" not in created.json()

    document_id = created.json()["id"]
    detail = client.get(
        f"/api/documents/{document_id}", headers=world["doctor_a_headers"]
    ).json()
    assert "storage_path" not in detail
    assert detail["document_date"] is None, "no date supplied means the upload date"


def test_date_context_reports_a_previous_date_when_one_exists(client, world, upload_dir):
    _rich_day_world(client, world, upload_dir)
    # Seed an explicit earlier visit so the assertion does not depend on the
    # wall-clock date (the conftest history is a fixed 30-day offset).
    earlier = client.post(
        "/api/consultations",
        headers=world["doctor_a_headers"],
        json={
            "patient_id": world["patient_a1_id"],
            "consultation_date": f"{EARLIER_DAY.isoformat()}T09:00:00",
            "chief_complaint": "Baseline visit",
            "summary": "Baseline recorded",
        },
    )
    assert earlier.status_code == 201, earlier.text

    body = client.get(
        f"/api/patients/{world['patient_a1_id']}/timeline/{RICH_DAY.isoformat()}",
        headers=world["doctor_a_headers"],
    ).json()

    # A comparison baseline genuinely exists; it is reported rather than invented.
    assert body["previous_event_date"] == EARLIER_DAY.isoformat()
    assert date.fromisoformat(body["previous_event_date"]) < RICH_DAY


def test_empty_date_returns_200_with_empty_lists(client, world):
    """Section 28: a date with nothing on it must still render."""
    response = client.get(
        f"/api/patients/{world['patient_a1_id']}/timeline/2020-01-01",
        headers=world["doctor_a_headers"],
    )
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["events"] == []
    assert body["documents"] == []
    assert body["consultations"] == []
    assert body["counts"]["clinical_events"] == 0
    assert body["previous_event_date"] is None


def test_single_event_date_returns_only_that_event(client, world):
    """Section 28: a date with one event."""
    body = client.get(
        f"/api/patients/{world['patient_a1_id']}/timeline/2020-01-01",
        headers=world["doctor_a_headers"],
    ).json()
    assert body["counts"]["clinical_events"] == 0

    solo = date(2026, 3, 3)
    client.post(
        "/api/investigations",
        headers=world["doctor_a_headers"],
        json={
            "patient_id": world["patient_a2_id"],
            "name": "Lone Test",
            "investigation_date": solo.isoformat(),
            "status": "completed",
            "result_summary": "Only record on this date",
        },
    )
    body = client.get(
        f"/api/patients/{world['patient_a2_id']}/timeline/{solo.isoformat()}",
        headers=world["doctor_a_headers"],
    ).json()
    assert body["counts"]["clinical_events"] == 1
    assert body["counts"]["investigations"] == 1
    assert body["counts"]["documents"] == 0


def test_documents_only_date_without_a_consultation(client, world, upload_dir):
    """Section 28: several PDFs but no consultation on the same day."""
    day = date(2026, 4, 4)
    for name in ("A.pdf", "B.pdf", "C.pdf"):
        response = _upload(
            client,
            world,
            name,
            _pdf_bytes(f"body of {name}"),
            "application/pdf",
            patient_id=world["patient_a2_id"],
            document_type="other",
            document_date=day.isoformat(),
        )
        assert response.status_code == 201, response.text

    body = client.get(
        f"/api/patients/{world['patient_a2_id']}/timeline/{day.isoformat()}",
        headers=world["doctor_a_headers"],
    ).json()

    assert body["consultations"] == []
    assert body["counts"]["documents"] == 3
    assert body["counts"]["documents"] == len(body["documents"])
    assert {doc["file_name"] for doc in body["documents"]} == {"A.pdf", "B.pdf", "C.pdf"}


def test_date_context_authorises_only_the_assigned_doctor(client, world, upload_dir):
    _rich_day_world(client, world, upload_dir)
    url = f"/api/patients/{world['patient_a1_id']}/timeline/{RICH_DAY.isoformat()}"

    assert client.get(url, headers=world["doctor_b_headers"]).status_code == 403
    assert client.get(url).status_code == 401


def test_patient_can_read_their_own_date_context(client, world, upload_dir):
    _rich_day_world(client, world, upload_dir)
    response = client.get(
        f"/api/patients/{world['patient_a1_id']}/timeline/{RICH_DAY.isoformat()}",
        headers=world["patient_a1_auth"],
    )
    assert response.status_code == 200, response.text
    assert response.json()["patient_id"] == world["patient_a1_id"]


# ------------------------------------------------------------------ upload date
def test_upload_accepts_a_clinical_date_and_links_the_consultation(client, world, upload_dir):
    # Uses patient A2 so the shared fixture's A1 readiness data (which other
    # tests assert on) is left untouched.
    consultation = client.post(
        "/api/consultations",
        headers=world["doctor_a_headers"],
        json={
            "patient_id": world["patient_a2_id"],
            "consultation_date": f"{RICH_DAY.isoformat()}T10:00:00",
            "chief_complaint": "Visit note target",
            "summary": "Written copy filed against this visit",
        },
    ).json()

    response = _upload(
        client,
        world,
        "Visit_Note.pdf",
        _pdf_bytes("Written copy of the visit"),
        "application/pdf",
        patient_id=world["patient_a2_id"],
        document_type="clinical_note",
        document_date=RICH_DAY.isoformat(),
        consultation_id=consultation["id"],
    )
    assert response.status_code == 201, response.text
    body = response.json()
    assert body["document_date"] == RICH_DAY.isoformat()
    assert body["consultation_id"] == consultation["id"]


def test_upload_infers_the_date_from_the_consultation(client, world, upload_dir):
    consultation = client.post(
        "/api/consultations",
        headers=world["doctor_a_headers"],
        json={
            "patient_id": world["patient_a2_id"],
            "consultation_date": f"{RICH_DAY.isoformat()}T14:00:00",
            "chief_complaint": "Inferred date",
            "summary": "Date inferred from the visit",
        },
    ).json()

    response = _upload(
        client,
        world,
        "Inferred.pdf",
        _pdf_bytes("text"),
        "application/pdf",
        patient_id=world["patient_a2_id"],
        consultation_id=consultation["id"],
    )
    assert response.status_code == 201, response.text
    assert response.json()["document_date"] == RICH_DAY.isoformat()


def test_upload_rejects_a_consultation_from_another_patient(client, world, upload_dir):
    other = client.post(
        "/api/consultations",
        headers=world["doctor_a_headers"],
        json={
            "patient_id": world["patient_a2_id"],
            "consultation_date": f"{RICH_DAY.isoformat()}T10:00:00",
            "chief_complaint": "Belongs to another patient",
        },
    ).json()

    response = _upload(
        client,
        world,
        "Mismatch.pdf",
        _pdf_bytes("text"),
        "application/pdf",
        consultation_id=other["id"],
    )
    assert response.status_code == 422
    assert "does not belong to this patient" in response.json()["detail"]


def test_upload_still_rejects_unknown_form_fields(client, world, upload_dir):
    response = client.post(
        "/api/documents/upload",
        headers=world["doctor_a_headers"],
        files={"file": ("x.pdf", io.BytesIO(_pdf_bytes("x")), "application/pdf")},
        data={"patient_id": world["patient_a1_id"], "surprise": "1"},
    )
    assert response.status_code == 422
    assert "Unexpected form field" in response.json()["detail"]


# ------------------------------------------------------------- document content
def test_document_content_streams_the_original_bytes(client, world, upload_dir):
    payload = b"%PDF-1.4 report content marker"
    created = _upload(
        client,
        world,
        "marker.pdf",
        payload,
        "application/pdf",
        document_type="lab_report",
    )
    assert created.status_code == 201, created.text
    document_id = created.json()["id"]

    response = client.get(
        f"/api/documents/{document_id}/content", headers=world["doctor_a_headers"]
    )
    assert response.status_code == 200, response.text
    assert response.content == payload
    assert response.headers["content-type"].startswith("application/pdf")
    assert "inline" in response.headers["content-disposition"]
    assert "marker.pdf" in response.headers["content-disposition"]
    # The storage location never appears in a response header either.
    assert "uploads" not in response.headers["content-disposition"]


def test_document_content_can_be_sent_as_an_attachment(client, world, upload_dir):
    created = _upload(
        client, world, "att.pdf", _pdf_bytes("x"), "application/pdf"
    )
    document_id = created.json()["id"]
    response = client.get(
        f"/api/documents/{document_id}/content?download=true",
        headers=world["doctor_a_headers"],
    )
    assert response.status_code == 200
    assert "attachment" in response.headers["content-disposition"]


def test_document_content_authorises_the_caller(client, world, upload_dir):
    created = _upload(client, world, "secret.pdf", _pdf_bytes("x"), "application/pdf")
    document_id = created.json()["id"]
    url = f"/api/documents/{document_id}/content"

    assert client.get(url).status_code == 401
    assert client.get(url, headers=world["doctor_b_headers"]).status_code == 403
    # The owning patient may open their own document.
    assert client.get(url, headers=world["patient_a1_auth"]).status_code == 200


def test_document_content_404s_when_the_file_is_gone(client, world, upload_dir):
    created = _upload(client, world, "gone.pdf", _pdf_bytes("x"), "application/pdf")
    document_id = created.json()["id"]

    for path in upload_dir.rglob("*gone.pdf"):
        path.unlink()

    response = client.get(
        f"/api/documents/{document_id}/content", headers=world["doctor_a_headers"]
    )
    assert response.status_code == 404


# ------------------------------------------------------------------- text layer
def test_ocr_extracts_text_from_a_real_pdf(client, world, upload_dir):
    created = _upload(
        client,
        world,
        "extract.pdf",
        _pdf_bytes("Haemoglobin 13.1 g/dL, white cell count normal."),
        "application/pdf",
        document_type="lab_report",
    )
    document_id = created.json()["id"]

    response = client.post(
        f"/api/documents/{document_id}/ocr", headers=world["doctor_a_headers"]
    )
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["processing_status"] == DocumentProcessingStatus.OCR_COMPLETED.value
    assert "Haemoglobin" in (body["extracted_text"] or "")


def test_a_scanned_image_is_reported_as_not_extracted(client, world, upload_dir):
    created = _upload(
        client, world, "scan.png", PNG_BYTES, "image/png", document_type="imaging_report"
    )
    document_id = created.json()["id"]

    body = client.post(
        f"/api/documents/{document_id}/ocr", headers=world["doctor_a_headers"]
    ).json()
    # Honest outcome: pending, not "successfully read as empty".
    assert body["processing_status"] == DocumentProcessingStatus.OCR_PENDING.value
    assert not body["extracted_text"]


# --------------------------------------------------------------------------- ai
def test_date_summary_requires_a_doctor(client, world, upload_dir):
    _rich_day_world(client, world, upload_dir)
    url = f"/api/patients/{world['patient_a1_id']}/timeline/{RICH_DAY.isoformat()}/summarize"

    assert client.post(url).status_code == 401
    assert client.post(url, headers=world["doctor_b_headers"]).status_code == 403
    assert client.post(url, headers=world["patient_a1_auth"]).status_code == 403


def test_date_summary_503s_rather_than_inventing_a_summary(client, world, upload_dir, monkeypatch):
    """With no provider configured the endpoint must not fabricate a summary."""
    from app.core import config

    monkeypatch.setattr(config.settings, "AI_PROVIDER", "")
    monkeypatch.setattr(config.settings, "AI_API_KEY", None)

    _rich_day_world(client, world, upload_dir)
    response = client.post(
        f"/api/patients/{world['patient_a1_id']}/timeline/{RICH_DAY.isoformat()}/summarize",
        headers=world["doctor_a_headers"],
        json={},
    )
    assert response.status_code == 503
    assert "not configured" in response.json()["detail"]


def test_date_summary_sends_every_record_of_the_date_to_the_provider(
    client, world, upload_dir, monkeypatch
):
    """The prompt must contain all of the day's records, not a single one."""
    from app.core import config
    from app.services import ai_service

    captured: dict = {}

    class RecordingProvider(ai_service.AiProvider):
        name = "recording:test"

        def complete_json(self, system: str, user: str) -> dict:
            captured["system"] = system
            captured["user"] = user
            return {
                "visit_summary": "Orthopaedic follow-up.",
                "key_findings": [{"statement": "Reduced pain.", "source": "Consultation"}],
                "investigations": [
                    {"statement": "X-ray - no acute fracture.", "source": "Xray_Report.pdf"}
                ],
                "medications": [{"statement": "Paracetamol recorded.", "source": "Medication"}],
                "follow_up": [{"statement": "Review in 2 weeks.", "source": "Follow-up"}],
                "documents_reviewed": ["Xray_Report.pdf"],
                "missing_information": ["No blood pressure recorded"],
            }

    monkeypatch.setattr(config.settings, "AI_PROVIDER", "openai_compatible")
    monkeypatch.setattr(config.settings, "AI_API_KEY", "test-key")
    monkeypatch.setattr(config.settings, "AI_BASE_URL", "http://localhost:9/v1")
    monkeypatch.setattr(
        ai_service, "get_ai_provider", lambda: RecordingProvider()
    )

    _rich_day_world(client, world, upload_dir)
    response = client.post(
        f"/api/patients/{world['patient_a1_id']}/timeline/{RICH_DAY.isoformat()}/summarize",
        headers=world["doctor_a_headers"],
        json={},
    )
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["date"] == RICH_DAY.isoformat()
    assert body["generated_by"] == "recording:test"
    assert "Review against the original clinical records" in body["disclaimer"]

    prompt = captured["user"]
    # Everything on the date is represented.
    for expected in (
        "Right knee follow-up",
        "Complete Blood Count",
        "X-ray Right Knee",
        "Paracetamol 500 mg",
        "Review after 2 weeks",
        "Xray_Report.pdf",
        "CBC_Report.pdf",
        "Doctor_Visit_Note.pdf",
    ):
        assert expected in prompt, f"{expected!r} missing from the AI prompt"

    # And the no-fabrication rules travel with the prompt.
    assert "Never invent" in captured["system"]


def test_date_summary_body_is_validated(client, world):
    response = client.post(
        f"/api/patients/{world['patient_a1_id']}/timeline/{RICH_DAY.isoformat()}/summarize",
        headers=world["doctor_a_headers"],
        json={"include_documents": "yes please"},
    )
    assert response.status_code == 422


def test_document_interpret_requires_a_doctor(client, world, upload_dir):
    created = _upload(
        client,
        world,
        "interp.pdf",
        _pdf_bytes("Haemoglobin 13.1 g/dL"),
        "application/pdf",
        document_type="lab_report",
    )
    document_id = created.json()["id"]
    url = f"/api/documents/{document_id}/interpret"

    assert client.post(url).status_code == 401
    assert client.post(url, headers=world["doctor_b_headers"]).status_code == 403
    assert client.post(url, headers=world["patient_a1_auth"]).status_code == 403


def test_document_interpret_503s_rather_than_inventing(client, world, upload_dir, monkeypatch):
    from app.core import config

    monkeypatch.setattr(config.settings, "AI_PROVIDER", "")
    created = _upload(
        client,
        world,
        "noai.pdf",
        _pdf_bytes("Haemoglobin 13.1 g/dL"),
        "application/pdf",
        document_type="lab_report",
    )
    response = client.post(
        f"/api/documents/{created.json()['id']}/interpret",
        headers=world["doctor_a_headers"],
        json={},
    )
    assert response.status_code == 503


def test_document_interpret_refuses_when_no_text_could_be_read(
    client, world, upload_dir, monkeypatch
):
    from app.core import config
    from app.services import ai_service

    class NeverCalled(ai_service.AiProvider):
        name = "never:test"

        def complete_json(self, system: str, user: str) -> dict:
            raise AssertionError("the provider must not be called without text")

    monkeypatch.setattr(config.settings, "AI_PROVIDER", "openai_compatible")
    monkeypatch.setattr(config.settings, "AI_API_KEY", "test-key")
    monkeypatch.setattr(ai_service, "get_ai_provider", lambda: NeverCalled())

    created = _upload(
        client, world, "scan2.png", PNG_BYTES, "image/png", document_type="imaging_report"
    )
    response = client.post(
        f"/api/documents/{created.json()['id']}/interpret",
        headers=world["doctor_a_headers"],
        json={},
    )
    assert response.status_code == 422
    assert "No text could be extracted" in response.json()["detail"]


def test_document_interpret_reads_only_the_requested_file(
    client, world, upload_dir, monkeypatch
):
    from app.core import config
    from app.services import ai_service

    captured: dict = {}

    class RecordingProvider(ai_service.AiProvider):
        name = "recording:test"

        def complete_json(self, system: str, user: str) -> dict:
            captured["user"] = user
            return {
                "reported_findings": "Haemoglobin 13.1 g/dL.",
                "reported_impression": "Within normal limits.",
                "key_information": ["White cell count normal"],
                "not_stated": ["No platelet count"],
                "source_pages": [1],
            }

    monkeypatch.setattr(config.settings, "AI_PROVIDER", "openai_compatible")
    monkeypatch.setattr(config.settings, "AI_API_KEY", "test-key")
    monkeypatch.setattr(ai_service, "get_ai_provider", lambda: RecordingProvider())

    target = _upload(
        client,
        world,
        "Target_Report.pdf",
        _pdf_bytes("Haemoglobin 13.1 g/dL and normal white cell count."),
        "application/pdf",
        document_type="lab_report",
    ).json()
    _upload(
        client,
        world,
        "Other_Report.pdf",
        _pdf_bytes("SECRET MARKER FROM ANOTHER DOCUMENT"),
        "application/pdf",
        document_type="lab_report",
    )

    response = client.post(
        f"/api/documents/{target['id']}/interpret",
        headers=world["doctor_a_headers"],
        json={"question": "What does the haemoglobin say?"},
    )
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["document_id"] == target["id"]
    assert body["file_name"] == "Target_Report.pdf"
    assert body["document_type"] == "lab_report"
    assert body["source_pages"] == [1]
    assert "No platelet count" in body["not_stated"]

    # Only the requested document's text is sent - document interpretation is
    # not a date summary.
    assert "Haemoglobin 13.1" in captured["user"]
    assert "SECRET MARKER" not in captured["user"]
    assert "What does the haemoglobin say?" in captured["user"]


def test_unusable_provider_output_is_reported_not_guessed(client, world, upload_dir, monkeypatch):
    from app.core import config
    from app.services import ai_service

    class BadProvider(ai_service.AiProvider):
        name = "bad:test"

        def complete_json(self, system: str, user: str) -> dict:
            raise ai_service.AiProviderError("The AI provider did not return a structured result.")

    monkeypatch.setattr(config.settings, "AI_PROVIDER", "openai_compatible")
    monkeypatch.setattr(config.settings, "AI_API_KEY", "test-key")
    monkeypatch.setattr(ai_service, "get_ai_provider", lambda: BadProvider())

    created = _upload(
        client,
        world,
        "bad.pdf",
        _pdf_bytes("some text"),
        "application/pdf",
        document_type="lab_report",
    )
    response = client.post(
        f"/api/documents/{created.json()['id']}/interpret",
        headers=world["doctor_a_headers"],
        json={},
    )
    assert response.status_code == 502


def test_json_parser_accepts_fenced_and_chatty_replies():
    from app.services.ai_service import _parse_json_object

    assert _parse_json_object('{"a": 1}') == {"a": 1}
    assert _parse_json_object('```json\n{"a": 2}\n```') == {"a": 2}
    assert _parse_json_object('Sure! Here you go:\n{"a": 3}\nHope that helps.') == {"a": 3}


def test_findings_accept_strings_and_objects():
    from app.services.ai_service import _clean_findings

    plain = _clean_findings(["one", "", None, "two"])
    assert [f.statement for f in plain] == ["one", "two"]

    rich = _clean_findings([{"statement": "x", "source": "CBC"}, {"nope": 1}])
    assert len(rich) == 1
    assert rich[0].source == "CBC"


# ------------------------------------------------- empty results must not look valid
def _empty_reply_provider(ai_service, reply: dict):
    class EmptyProvider(ai_service.AiProvider):
        name = "empty:test"

        def complete_json(self, system: str, user: str) -> dict:
            return dict(reply)

    return EmptyProvider()


def test_an_empty_interpretation_is_an_error_not_a_clean_bill_of_health(
    client, world, upload_dir, monkeypatch
):
    """A reply with nothing in it must not render as "this document says nothing".

    Returning 200 with every field null would be indistinguishable in the UI from
    a genuine finding of nothing, which is a clinical claim we cannot support.
    """
    from app.core import config
    from app.services import ai_service

    monkeypatch.setattr(config.settings, "AI_PROVIDER", "openai_compatible")
    monkeypatch.setattr(config.settings, "AI_API_KEY", "test-key")
    monkeypatch.setattr(
        ai_service,
        "get_ai_provider",
        lambda: _empty_reply_provider(
            ai_service,
            {
                "reported_findings": None,
                "reported_impression": "   ",
                "key_information": [],
                "not_stated": [],
                "source_pages": [],
            },
        ),
    )

    created = _upload(
        client,
        world,
        "empty-interpret.pdf",
        _pdf_bytes("some real text"),
        "application/pdf",
        document_type="lab_report",
    )
    response = client.post(
        f"/api/documents/{created.json()['id']}/interpret",
        headers=world["doctor_a_headers"],
        json={},
    )
    assert response.status_code == 502, response.text
    assert "reported_findings" not in response.text


def test_an_empty_date_summary_is_an_error_rather_than_an_empty_day(
    client, world, upload_dir, monkeypatch
):
    """The same rule for the date summary: empty means the model did not answer."""
    from app.core import config
    from app.services import ai_service

    monkeypatch.setattr(config.settings, "AI_PROVIDER", "openai_compatible")
    monkeypatch.setattr(config.settings, "AI_API_KEY", "test-key")
    monkeypatch.setattr(
        ai_service,
        "get_ai_provider",
        lambda: _empty_reply_provider(
            ai_service,
            {
                "visit_summary": None,
                "key_findings": [],
                "investigations": [],
                "medications": [],
                "follow_up": [],
                "documents_reviewed": [],
                "missing_information": [],
                "comparison_with_previous": None,
            },
        ),
    )

    day = _rich_day_world(client, world, upload_dir)
    response = client.post(
        f"/api/patients/{world['patient_a1_id']}/timeline/{RICH_DAY.isoformat()}/summarize",
        headers=world["doctor_a_headers"],
        json={},
    )
    assert response.status_code == 502, response.text
    assert "key_findings" not in response.text
    assert day["documents"]


def test_comparison_is_dropped_when_no_previous_date_was_supplied(
    client, world, upload_dir, monkeypatch
):
    """A comparison may only survive if earlier records were actually sent."""
    from app.core import config
    from app.services import ai_service

    monkeypatch.setattr(config.settings, "AI_PROVIDER", "openai_compatible")
    monkeypatch.setattr(config.settings, "AI_API_KEY", "test-key")
    monkeypatch.setattr(
        ai_service,
        "get_ai_provider",
        lambda: _empty_reply_provider(
            ai_service,
            {
                "visit_summary": "A visit happened.",
                "key_findings": [{"statement": "Something.", "source": "Consultation"}],
                "investigations": [],
                "medications": [],
                "follow_up": [],
                "documents_reviewed": [],
                "missing_information": [],
                "comparison_with_previous": "Better than the previous visit.",
            },
        ),
    )

    day = _rich_day_world(client, world, upload_dir)
    # include_previous_context=False means no earlier records reach the model,
    # so any comparison it returns would be invented.
    response = client.post(
        f"/api/patients/{world['patient_a1_id']}/timeline/{RICH_DAY.isoformat()}/summarize",
        headers=world["doctor_a_headers"],
        json={"include_previous_context": False},
    )
    assert response.status_code == 200, response.text
    assert response.json()["comparison_with_previous"] is None
    assert day["documents"]


# ----------------------------------------------------------------- no key leakage
def test_ai_credentials_are_never_exposed(client, world):
    """The provider key stays on the server: no response may echo it back."""
    body = client.get("/openapi.json").json()
    serialised = str(body)
    assert "AI_API_KEY" not in serialised
    assert "api_key" not in serialised.lower()

    # A configured key must not leak through the AI endpoints either, whether
    # the call succeeds or fails.
    from app.core import config
    from app.services import ai_service

    monkey = config.settings.AI_API_KEY
    config.settings.AI_API_KEY = "sk-should-never-be-echoed"
    try:
        created = _upload(
            client,
            world,
            "leakcheck.pdf",
            _pdf_bytes("text"),
            "application/pdf",
            document_type="lab_report",
        )
        response = client.post(
            f"/api/documents/{created.json()['id']}/interpret",
            headers=world["doctor_a_headers"],
            json={},
        )
        assert "sk-should-never-be-echoed" not in response.text
        assert config.settings.AI_BASE_URL not in response.text
    finally:
        config.settings.AI_API_KEY = monkey