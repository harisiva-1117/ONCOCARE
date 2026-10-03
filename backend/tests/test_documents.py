"""Document upload security: type, size, path traversal (sections 11, 19, 20)."""

from __future__ import annotations

import io

PNG_BYTES = (
    b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01"
    b"\x08\x06\x00\x00\x00\x1f\x15\xc4\x89\x00\x00\x00\nIDATx\x9cc\x00\x01"
    b"\x00\x00\x05\x00\x01\r\n-\xb4\x00\x00\x00\x00IEND\xaeB`\x82"
)


def _upload(client, world, filename, content, content_type, **extra_fields):
    return client.post(
        "/api/documents/upload",
        headers=world["doctor_a_headers"],
        files={"file": (filename, io.BytesIO(content), content_type)},
        data={"patient_id": world["patient_a1_id"], "document_type": "imaging_report", **extra_fields},
    )


def test_upload_stores_a_valid_image(client, world, upload_dir):
    response = _upload(client, world, "xray.png", PNG_BYTES, "image/png")
    assert response.status_code == 201, response.text
    body = response.json()
    assert body["patient_id"] == world["patient_a1_id"]
    assert body["file_name"] == "xray.png"
    assert body["processing_status"] in ("uploaded", "ocr_pending", "ocr_completed", "processed")
    assert list(upload_dir.rglob("*xray.png")), "the file must exist under the upload root"


def test_path_traversal_filename_is_neutralised(client, world, upload_dir):
    response = _upload(client, world, "../../../../etc/passwd.png", PNG_BYTES, "image/png")
    assert response.status_code == 201, response.text

    stored = response.json()["file_name"]
    assert "/" not in stored and "\\" not in stored
    assert ".." not in stored
    assert stored == "passwd.png"

    files = [path for path in upload_dir.rglob("*") if path.is_file()]
    assert files, "the file must land under the upload root"
    root = upload_dir.resolve()
    for path in files:
        assert path.name.endswith("passwd.png")
        assert root in path.resolve().parents, "the file escaped the upload root"


def test_oversized_upload_is_rejected(client, world, upload_dir):
    from app.core.config import settings

    payload = b"\x00" * (settings.MAX_UPLOAD_SIZE_MB * 1024 * 1024 + 1024)
    response = _upload(client, world, "huge.png", payload, "image/png")
    assert response.status_code in (400, 413)
    assert not list(upload_dir.rglob("huge.png"))


def test_disallowed_content_type_is_rejected(client, world, upload_dir):
    response = _upload(client, world, "payload.exe", b"MZ\x90\x00binary", "application/octet-stream")
    assert response.status_code in (400, 415, 422)
    assert not list(upload_dir.rglob("*.exe"))


def test_spoofed_extension_is_rejected(client, world, upload_dir):
    """A `.png` name with a forbidden content type must not be stored."""
    response = _upload(client, world, "sneaky.png", b"#!/bin/sh\nrm -rf /", "application/x-sh")
    assert response.status_code in (400, 415, 422)
    assert not list(upload_dir.rglob("sneaky.png"))


def test_empty_file_is_rejected(client, world, upload_dir):
    response = _upload(client, world, "empty.png", b"", "image/png")
    assert response.status_code in (400, 422)
    assert not list(upload_dir.rglob("empty.png"))


def test_unknown_form_field_is_rejected(client, world):
    response = _upload(client, world, "ok.png", PNG_BYTES, "image/png", patient_id_override="x")
    assert response.status_code == 422


def test_patient_cannot_upload_and_other_doctor_cannot_read(client, world, upload_dir):
    denied = client.post(
        "/api/documents/upload",
        headers=world["patient_a1_auth"],
        files={"file": ("x.png", io.BytesIO(PNG_BYTES), "image/png")},
        data={"patient_id": world["patient_a1_id"], "document_type": "imaging_report"},
    )
    assert denied.status_code == 403

    mine = _upload(client, world, "mine.png", PNG_BYTES, "image/png")
    assert mine.status_code == 201
    document_id = mine.json()["id"]
    assert client.get(
        f"/api/documents/{document_id}", headers=world["doctor_b_headers"]
    ).status_code == 403
    assert client.get(
        f"/api/documents/{document_id}", headers=world["patient_a1_auth"]
    ).status_code in (200, 403)


def test_delete_removes_the_row(client, world, upload_dir):
    created = _upload(client, world, "temp.png", PNG_BYTES, "image/png").json()
    assert client.delete(
        f"/api/documents/{created['id']}", headers=world["patient_a1_auth"]
    ).status_code in (403, 404, 200)
    assert client.delete(
        f"/api/documents/{created['id']}", headers=world["doctor_a_headers"]
    ).status_code in (200, 204)
