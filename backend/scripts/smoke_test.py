"""End-to-end smoke test for the HealthCare Continuity Platform backend.

Starts nothing itself - run it against an already running server:

    uvicorn app.main:app --reload        # terminal 1
    python -m scripts.smoke_test         # terminal 2

Every check prints PASS / FAIL and the script exits non-zero if anything failed.
"""

from __future__ import annotations

import sys
import uuid

import httpx

BASE_URL = "http://127.0.0.1:8000"
PASSWORD = "Demo@12345"
DOCTOR = ("anita.rao@demo.clinic", PASSWORD)
DOCTOR_2 = ("vikram.shetty@demo.clinic", PASSWORD)
PATIENT = ("ravi.kumar@demo-healthcare.org", PASSWORD)
OTHER_PATIENT = ("meera.nair@demo-healthcare.org", PASSWORD)

results: list[tuple[str, bool, str]] = []


def check(name: str, condition: bool, detail: str = "") -> bool:
    results.append((name, condition, detail))
    print(f"[{'PASS' if condition else 'FAIL'}] {name}" + (f"  -> {detail}" if detail else ""))
    return condition


def login(client: httpx.Client, credentials: tuple[str, str]) -> dict:
    response = client.post(
        "/api/auth/login", json={"email": credentials[0], "password": credentials[1]}
    )
    response.raise_for_status()
    return response.json()


def auth(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def main() -> int:
    client = httpx.Client(base_url=BASE_URL, timeout=45.0)

    print("\n=== 1. Health & documentation ===")
    health = client.get("/health")
    body = health.json() if health.status_code == 200 else {}
    check("GET /health -> 200", health.status_code == 200, str(body))
    check("database reported connected", body.get("database") == "connected")
    check("status reported healthy", body.get("status") == "healthy")

    docs = client.get("/docs")
    check("GET /docs -> 200 (Swagger UI)", docs.status_code == 200)
    redoc = client.get("/redoc")
    check("GET /redoc -> 200", redoc.status_code == 200)
    schema = client.get("/openapi.json")
    schema_body = schema.json() if schema.status_code == 200 else {}
    check(
        "GET /openapi.json -> 200 with tags",
        schema.status_code == 200 and len(schema_body.get("tags", [])) >= 9,
        f"{len(schema_body.get('tags', []))} tags / {len(schema_body.get('paths', {}))} paths",
    )

    print("\n=== 2. Authentication ===")
    bad = client.post("/api/auth/login", json={"email": DOCTOR[0], "password": "wrong-password"})
    check("login with wrong password -> 401", bad.status_code == 401, bad.text[:80])

    doctor_session = login(client, DOCTOR)
    doctor_token = doctor_session["access_token"]
    check("doctor login -> token", bool(doctor_token), doctor_session["user"]["role"])
    check(
        "login response contains user object",
        set(doctor_session["user"]) >= {"id", "name", "email", "role"},
    )
    check("login response hides password hash", "password_hash" not in doctor_session["user"])

    doctor2_token = login(client, DOCTOR_2)["access_token"]
    patient_session = login(client, PATIENT)
    patient_token = patient_session["access_token"]
    other_token = login(client, OTHER_PATIENT)["access_token"]

    anonymous = client.get("/api/patients")
    check("GET /api/patients without token -> 401", anonymous.status_code == 401)

    me = client.get("/api/auth/me", headers=auth(patient_token))
    me_body = me.json()
    check("GET /api/auth/me (patient) -> 200", me.status_code == 200, me.text[:120])
    check("patient /me exposes patient_id", bool(me_body.get("patient_id")))

    # The logged-in patient's own profile id - every isolation check below must
    # target a *different* patient to be meaningful.
    own_id = me_body.get("patient_id")

    unique = uuid.uuid4().hex[:8]
    volunteer_email = f"test.volunteer.{unique}@demo-healthcare.org"
    registered = client.post(
        "/api/auth/register",
        json={
            "name": "Test Volunteer",
            "email": volunteer_email,
            "password": "Demo@12345",
            "role": "patient",
            "date_of_birth": "1995-02-11",
            "gender": "female",
            "phone": "+91 98100 99999",
        },
    )
    check(
        "POST /api/auth/register (patient) -> 201",
        registered.status_code == 201,
        registered.text[:120],
    )
    duplicate = client.post(
        "/api/auth/register",
        json={
            "name": "Test Volunteer",
            "email": volunteer_email,
            "password": "Demo@12345",
            "role": "patient",
        },
    )
    check("duplicate registration -> 409", duplicate.status_code == 409, duplicate.text[:80])

    bad_login_shape = client.post("/api/auth/login", json={"email": "not-an-email"})
    check("invalid payload -> 422", bad_login_shape.status_code == 422)

    print("\n=== 3. Doctor: patients & timeline ===")
    d = auth(doctor_token)
    patients = client.get("/api/patients", headers=d)
    patient_list = patients.json() if patients.status_code == 200 else []
    check("GET /api/patients (doctor) -> 200", patients.status_code == 200, f"{len(patient_list)} patients")
    check(
        "doctor sees only assigned patients",
        len(patient_list) == 3,
        f"{len(patient_list)} assigned (Anita Rao: Ravi, Meera, Deepa)",
    )

    other_doctor = auth(doctor2_token)
    patients_d2 = client.get("/api/patients", headers=other_doctor).json()
    codes_d1 = {p["patient_code"] for p in patient_list}
    codes_d2 = {p["patient_code"] for p in patients_d2}
    check("assigned sets differ between doctors", codes_d1.isdisjoint(codes_d2), f"{codes_d1} vs {codes_d2}")

    # `pid` must be a patient assigned to this doctor AND different from the
    # logged-in patient's own profile, so that isolation checks are meaningful.
    candidates = [p for p in patient_list if p["id"] != own_id] or patient_list
    check(
        "doctor has an assigned patient other than the logged-in patient",
        len(patient_list) > 1,
        f"own={own_id} candidates={[p['patient_code'] for p in candidates]}",
    )
    # Prefer a candidate with consultation history so readiness is meaningful.
    chosen = candidates[0]
    for cand in candidates:
        probe = client.get(f"/api/patients/{cand['id']}/readiness", headers=d)
        if probe.status_code == 200 and probe.json().get("previous_consultations"):
            chosen = cand
            break
    first_patient = chosen
    pid = chosen["id"]
    detail = client.get(f"/api/patients/{pid}", headers=d)
    check("GET /api/patients/{id} -> 200", detail.status_code == 200, first_patient["patient_code"])
    check("patient read includes derived age", "age" in detail.json())

    timeline = client.get(f"/api/patients/{pid}/timeline", headers=d)
    events = timeline.json().get("events", []) if timeline.status_code == 200 else []
    check("GET /api/patients/{id}/timeline -> 200", timeline.status_code == 200, f"{len(events)} events")
    dates = [e["date"] for e in events]
    check("timeline sorted by date", dates == sorted(dates), f"{dates[:3]}...")
    check("timeline has typed entries", all({"date", "type", "title"} <= set(e) for e in events))
    check(
        "timeline includes several event types",
        len({e["type"] for e in events}) >= 3,
        str(sorted({e["type"] for e in events})),
    )
    no_dupe = len(events) == len({(e["type"], e.get("reference_id"), e["date"]) for e in events})
    check("timeline has no duplicate events", no_dupe)

    print("\n=== 4. Doctor: follow-ups (Use Case 01) ===")
    created_patient = client.post(
        "/api/patients",
        headers=d,
        json={
            "name": "Smoke Test Patient",
            "email": f"smoke.patient.{unique}@demo-healthcare.org",
            "password": PASSWORD,
            "patient_code": f"HCP-9{unique[:3]}",
            "date_of_birth": "1990-06-01",
            "gender": "male",
            "phone": "+91 90000 90001",
        },
    )
    check(
        "POST /api/patients (doctor) -> 201",
        created_patient.status_code == 201,
        created_patient.text[:120],
    )
    new_pid = created_patient.json()["id"] if created_patient.status_code == 201 else None

    listed = client.get("/api/followups", headers=d)
    check("GET /api/followups -> 200", listed.status_code == 200, f"{len(listed.json())} rows")
    pending = client.get("/api/followups/pending", headers=d)
    check("GET /api/followups/pending -> 200", pending.status_code == 200, f"{len(pending.json())} pending")
    check("pending list only contains pending rows", all(f["status"] == "pending" for f in pending.json()))
    missed = client.get("/api/followups/missed", headers=d)
    check("GET /api/followups/missed -> 200", missed.status_code == 200, f"{len(missed.json())} missed")
    check("missed list only contains missed rows", all(f["status"] == "missed" for f in missed.json()))
    stats = client.get("/api/followups/stats", headers=d)
    check("GET /api/followups/stats -> 200", stats.status_code == 200, stats.text[:140])

    created_followup = client.post(
        "/api/followups",
        headers=d,
        json={
            "patient_id": pid,
            "title": "Smoke test follow-up",
            "description": "Created by the smoke test",
            "due_date": "2026-12-01",
            "priority": "high",
        },
    )
    check("POST /api/followups -> 201", created_followup.status_code == 201, created_followup.text[:120])
    fu_id = created_followup.json()["id"] if created_followup.status_code == 201 else None

    fetched = client.get(f"/api/followups/{fu_id}", headers=d)
    check("GET /api/followups/{id} -> 200", fetched.status_code == 200)

    updated = client.put(
        f"/api/followups/{fu_id}", headers=d, json={"status": "completed", "priority": "low"}
    )
    check(
        "PUT /api/followups/{id} -> 200",
        updated.status_code == 200 and updated.json()["status"] == "completed",
        updated.text[:120],
    )
    check("completed_at set automatically", bool(updated.json().get("completed_at")))

    filtered = client.get("/api/followups?status=completed", headers=d)
    check(
        "GET /api/followups?status=completed filters",
        filtered.status_code == 200 and all(f["status"] == "completed" for f in filtered.json()),
    )

    deleted = client.delete(f"/api/followups/{fu_id}", headers=d)
    check("DELETE /api/followups/{id} -> 204", deleted.status_code == 204)
    gone = client.get(f"/api/followups/{fu_id}", headers=d)
    check("deleted follow-up -> 404", gone.status_code == 404, gone.text[:80])

    print("\n=== 5. Doctor: consultation readiness (Use Case 02) ===")
    readiness = client.get(f"/api/consultations/{pid}/readiness", headers=d)
    r_body = readiness.json() if readiness.status_code == 200 else {}
    check("GET /api/consultations/{id}/readiness -> 200", readiness.status_code == 200, readiness.text[:100])
    required_keys = {
        "patient_summary",
        "key_changes_since_last_visit",
        "recent_investigations",
        "medication_history",
        "pending_investigations",
        "pending_followups",
        "previous_consultations",
        "missing_information",
        "timeline",
    }
    check(
        "readiness payload has every required key",
        required_keys <= set(r_body),
        str(sorted(required_keys - set(r_body))),
    )
    check("readiness summary is a real string", bool(r_body.get("patient_summary")), (r_body.get("patient_summary") or "")[:90])
    check("readiness timeline is populated", len(r_body.get("timeline", [])) > 0)
    check("readiness has previous consultations", len(r_body.get("previous_consultations", [])) > 0)

    summary = client.get(f"/api/consultations/{pid}/summary", headers=d)
    check("GET /api/consultations/{id}/summary -> 200", summary.status_code == 200, summary.text[:100])

    consultation_timeline = client.get(f"/api/consultations/{pid}/timeline", headers=d)
    check(
        "GET /api/consultations/{id}/timeline -> 200",
        consultation_timeline.status_code == 200,
        f"{consultation_timeline.json().get('count')} events",
    )

    consultations = client.get("/api/consultations", headers=d)
    check("GET /api/consultations -> 200", consultations.status_code == 200, f"{len(consultations.json())} rows")

    print("\n=== 6. Doctor: appointments, investigations, medications ===")
    appts = client.get("/api/appointments", headers=d)
    check("GET /api/appointments -> 200", appts.status_code == 200, f"{len(appts.json())} rows")
    new_appt = client.post(
        "/api/appointments",
        headers=d,
        json={
            "patient_id": pid,
            "appointment_date": "2026-12-05T10:30:00+05:30",
            "appointment_type": "follow_up",
            "reason": "Smoke test appointment",
        },
    )
    check("POST /api/appointments -> 201", new_appt.status_code == 201, new_appt.text[:100])
    appt_id = new_appt.json()["id"] if new_appt.status_code == 201 else None
    patched = client.patch(f"/api/appointments/{appt_id}/status", headers=d, json={"status": "completed"})
    check(
        "PATCH /api/appointments/{id}/status -> 200",
        patched.status_code == 200 and patched.json()["status"] == "completed",
    )

    inv = client.post(
        "/api/investigations",
        headers=d,
        json={"patient_id": pid, "name": "Smoke test panel", "category": "Laboratory", "status": "pending"},
    )
    check("POST /api/investigations -> 201", inv.status_code == 201, inv.text[:100])
    inv_id = inv.json()["id"] if inv.status_code == 201 else None
    inv_done = client.put(
        f"/api/investigations/{inv_id}",
        headers=d,
        json={"status": "completed", "result_summary": "All values within range."},
    )
    check(
        "PUT /api/investigations/{id} -> 200",
        inv_done.status_code == 200 and inv_done.json()["status"] == "completed",
    )
    inv_list = client.get("/api/investigations?status=pending", headers=d)
    check(
        "GET /api/investigations?status=pending filters",
        inv_list.status_code == 200 and all(i["status"] == "pending" for i in inv_list.json()),
    )

    med = client.post(
        "/api/medications",
        headers=d,
        json={
            "patient_id": pid,
            "name": "Smoke test medicine",
            "dosage": "10 mg",
            "frequency": "Once daily",
            "status": "active",
        },
    )
    check("POST /api/medications -> 201", med.status_code == 201, med.text[:100])
    med_id = med.json()["id"] if med.status_code == 201 else None
    med_stopped = client.put(f"/api/medications/{med_id}", headers=d, json={"status": "stopped"})
    check("PUT /api/medications/{id} -> 200", med_stopped.status_code == 200)
    med_list = client.get("/api/medications?active_only=true", headers=d)
    check("GET /api/medications?active_only -> 200", med_list.status_code == 200)

    print("\n=== 7. Doctor: documents ===")
    docs_for_patient = client.get(f"/api/documents/patient/{pid}", headers=d)
    check(
        "GET /api/documents/patient/{id} -> 200",
        docs_for_patient.status_code == 200,
        f"{len(docs_for_patient.json())} documents",
    )
    files = docs_for_patient.json()
    if files:
        one = client.get(f"/api/documents/{files[0]['id']}", headers=d)
        check("GET /api/documents/{id} -> 200", one.status_code == 200, one.text[:100])

    upload = client.post(
        "/api/documents/upload",
        headers=d,
        files={"file": ("smoke-test-report.txt", b"SYNTHETIC SMOKE TEST DOCUMENT", "text/plain")},
        data={"patient_id": pid, "document_type": "clinical_note", "description": "Smoke test upload"},
    )
    check("POST /api/documents/upload -> 201", upload.status_code == 201, upload.text[:140])
    doc_id = upload.json()["id"] if upload.status_code == 201 else None
    if doc_id:
        ocr = client.post(f"/api/documents/{doc_id}/ocr", headers=d)
        check(
            "POST /api/documents/{id}/ocr -> 200 (hook)",
            ocr.status_code == 200,
            ocr.json().get("processing_status") if ocr.status_code == 200 else ocr.text[:80],
        )
        removed = client.delete(f"/api/documents/{doc_id}", headers=d)
        check("DELETE /api/documents/{id} -> 204", removed.status_code == 204)
        after_delete = client.get(f"/api/documents/{doc_id}", headers=d)
        check("deleted document -> 404", after_delete.status_code == 404)

    print("\n=== 8. Doctor dashboard ===")
    dashboard = client.get("/api/dashboard/doctor", headers=d)
    dash = dashboard.json() if dashboard.status_code == 200 else {}
    expected_dashboard_keys = {
        "total_patients",
        "pending_followups",
        "missed_followups",
        "todays_appointments",
        "pending_investigations",
        "recent_patients",
        "patients_requiring_attention",
    }
    check("GET /api/dashboard/doctor -> 200", dashboard.status_code == 200, dashboard.text[:100])
    check(
        "doctor dashboard has every required key",
        expected_dashboard_keys <= set(dash),
        str(sorted(expected_dashboard_keys - set(dash))),
    )
    check("dashboard total_patients is a number", isinstance(dash.get("total_patients"), int))
    check(
        "dashboard counts follow-ups",
        isinstance(dash.get("pending_followups"), int)
        and isinstance(dash.get("missed_followups"), int)
        and isinstance(dash.get("high_priority_followups"), int),
    )
    check("dashboard lists recent patients", len(dash.get("recent_patients", [])) > 0)
    check(
        "patients_requiring_attention has reasons",
        all(item.get("reasons") for item in dash.get("patients_requiring_attention", [])),
    )
    followup_stats = client.get("/api/dashboard/doctor/followup-stats", headers=d)
    check("GET /api/dashboard/doctor/followup-stats -> 200", followup_stats.status_code == 200, followup_stats.text[:120])

    print("\n=== 9. Patient portal & data isolation ===")
    p = auth(patient_token)
    own = client.get("/api/patients", headers=p)
    own_list = own.json() if own.status_code == 200 else []
    check("GET /api/patients (patient) -> 200", own.status_code == 200)
    check("patient sees exactly one profile", len(own_list) == 1, f"{len(own_list)} profiles")
    own_id = own_list[0]["id"] if own_list else None
    check("own profile id matches /me", own_id == me_body.get("patient_id"))

    own_detail = client.get(f"/api/patients/{own_id}", headers=p)
    check("patient can read own profile", own_detail.status_code == 200)

    forbidden = client.get(f"/api/patients/{pid}", headers=p)
    check(
        "patient reading another patient -> 403",
        forbidden.status_code == 403,
        forbidden.text[:90],
    )

    other = auth(other_token)
    other_id = client.get("/api/patients", headers=other).json()[0]["id"]
    cross = client.get(f"/api/patients/{other_id}", headers=p)
    check("patient reading 2nd other patient -> 403", cross.status_code == 403, cross.text[:90])

    forbidden_update = client.put(
        f"/api/patients/{pid}", headers=p, json={"phone": "+91 00000 00000"}
    )
    check("patient updating another patient -> 403", forbidden_update.status_code == 403)

    forbidden_timeline = client.get(f"/api/patients/{pid}/timeline", headers=p)
    check("patient reading another timeline -> 403", forbidden_timeline.status_code == 403)

    forbidden_readiness = client.get(f"/api/consultations/{pid}/readiness", headers=p)
    check("patient reading another readiness -> 403", forbidden_readiness.status_code == 403)

    forbidden_summary = client.get(f"/api/consultations/{pid}/summary", headers=p)
    check("patient reading another summary -> 403", forbidden_summary.status_code == 403)

    forbidden_docs = client.get(f"/api/documents/patient/{pid}", headers=p)
    check("patient reading another documents -> 403", forbidden_docs.status_code == 403)

    patient_followups = client.get("/api/followups", headers=p)
    pf = patient_followups.json() if patient_followups.status_code == 200 else []
    check("patient follow-up list scoped to self", all(f["patient_id"] == own_id for f in pf), f"{len(pf)} rows")

    if pf:
        blocked = client.get(f"/api/followups/{pf[0]['id']}", headers=other)
        check("patient reading another patient's follow-up -> 403", blocked.status_code == 403)
        blocked_edit = client.put(
            f"/api/followups/{pf[0]['id']}", headers=other, json={"status": "completed"}
        )
        check("patient updating another patient's follow-up -> 403", blocked_edit.status_code == 403)

    patient_create_followup = client.post(
        "/api/followups",
        headers=p,
        json={"patient_id": own_id, "title": "Should be blocked", "priority": "low"},
    )
    check("patient creating a follow-up -> 403", patient_create_followup.status_code == 403)

    patient_doctor_dashboard = client.get("/api/dashboard/doctor", headers=p)
    check("patient reading doctor dashboard -> 403", patient_doctor_dashboard.status_code == 403)

    doctor_patient_dashboard = client.get("/api/dashboard/patient", headers=d)
    check("doctor reading patient dashboard -> 403", doctor_patient_dashboard.status_code == 403)

    own_update = client.put(
        f"/api/patients/{own_id}", headers=p, json={"phone": "+91 98100 55555", "address": "1 Test Lane"}
    )
    check(
        "patient updating own profile -> 200",
        own_update.status_code == 200 and own_update.json()["phone"] == "+91 98100 55555",
        own_update.text[:100],
    )

    own_timeline = client.get(f"/api/patients/{own_id}/timeline", headers=p)
    own_events = own_timeline.json().get("events", []) if own_timeline.status_code == 200 else []
    check("patient reading own timeline -> 200", own_timeline.status_code == 200, f"{len(own_events)} events")

    own_investigations = client.get(f"/api/investigations?patient_id={own_id}", headers=p)
    check(
        "patient investigations scoped to self",
        own_investigations.status_code == 200
        and all(i["patient_id"] == own_id for i in own_investigations.json()),
    )

    forbidden_upload = client.post(
        "/api/documents/upload",
        headers=p,
        files={"file": ("x.txt", b"nope", "text/plain")},
        data={"patient_id": pid, "document_type": "other"},
    )
    check("patient uploading for another patient -> 403", forbidden_upload.status_code == 403)

    # Uploads are a clinician action: a patient may not attach files, not even
    # to their own record. Documents are added by the treating doctor.
    patient_own_upload = client.post(
        "/api/documents/upload",
        headers=p,
        files={"file": ("patient-upload.txt", b"synthetic patient upload", "text/plain")},
        data={"patient_id": own_id, "document_type": "clinical_note"},
    )
    check(
        "patient uploading own document -> 403",
        patient_own_upload.status_code == 403,
        patient_own_upload.text[:100],
    )

    doctor_doc = client.post(
        "/api/documents/upload",
        headers=d,
        files={"file": ("ownership-check.txt", b"synthetic", "text/plain")},
        data={"patient_id": own_id, "document_type": "clinical_note"},
    )
    if doctor_doc.status_code == 201:
        pdoc = doctor_doc.json()["id"]
        other_delete = client.delete(f"/api/documents/{pdoc}", headers=other)
        check("other patient deleting it -> 403", other_delete.status_code == 403)
        own_delete = client.delete(f"/api/documents/{pdoc}", headers=d)
        check("treating doctor deleting it -> 204", own_delete.status_code == 204)

    print("\n=== 10. Patient dashboard ===")
    patient_dashboard = client.get("/api/dashboard/patient", headers=p)
    pd = patient_dashboard.json() if patient_dashboard.status_code == 200 else {}
    expected_patient_keys = {
        "next_appointment",
        "pending_followups",
        "pending_investigations",
        "recent_documents",
        "recent_care_events",
    }
    check("GET /api/dashboard/patient -> 200", patient_dashboard.status_code == 200, patient_dashboard.text[:100])
    check(
        "patient dashboard has every required key",
        expected_patient_keys <= set(pd),
        str(sorted(expected_patient_keys - set(pd))),
    )
    check(
        "patient dashboard rows belong to self",
        all(f["patient_id"] == own_id for f in pd.get("pending_followups", [])),
    )
    check("patient dashboard next_appointment is an object", isinstance(pd.get("next_appointment"), dict))

    print("\n=== 11. Error handling ===")
    missing = client.get("/api/patients/00000000-0000-0000-0000-000000000000", headers=d)
    check("unknown patient -> 404", missing.status_code == 404, missing.text[:80])
    check("error body uses {detail}", "detail" in missing.json())

    bad_uuid = client.get("/api/patients/not-a-uuid", headers=d)
    check("malformed uuid -> 422", bad_uuid.status_code == 422, bad_uuid.text[:80])

    garbage_token = client.get("/api/patients", headers={"Authorization": "Bearer not-a-jwt"})
    check("invalid token -> 401", garbage_token.status_code == 401)

    missing_followup = client.get("/api/followups/00000000-0000-0000-0000-000000000000", headers=d)
    check("unknown follow-up -> 404", missing_followup.status_code == 404)

    unassigned_doctor = auth(doctor2_token)
    blocked_for_other_doctor = client.get(f"/api/patients/{pid}", headers=unassigned_doctor)
    check(
        "doctor reading a patient not assigned to them -> 403",
        blocked_for_other_doctor.status_code == 403,
        blocked_for_other_doctor.text[:90],
    )

    if new_pid:
        cleanup = client.delete(f"/api/followups/{client.get('/api/followups?limit=1', headers=d).json()[0]['id']}", headers=d)
        check("cleanup follow-up delete works", cleanup.status_code in (204, 404))

    print("\n=== 12. Regression: strict payloads & data integrity ===")
    # Every write endpoint must reject unknown fields instead of silently
    # dropping them (that is how the "patient_code" and "title" bugs hid).
    strict_cases = [
        (
            "POST /api/appointments",
            client.post(
                "/api/appointments",
                headers=d,
                json={
                    "patient_id": pid,
                    "appointment_date": "2026-11-21T10:00:00",
                    "appointment_type": "new_consultation",
                    "urgency": "high",
                },
            ),
        ),
        (
            "POST /api/followups",
            client.post(
                "/api/followups",
                headers=d,
                json={
                    "patient_id": pid,
                    "title": "Strict check",
                    "due_date": "2026-11-30",
                    "priority": "medium",
                    "owner_doctor": True,
                },
            ),
        ),
        (
            "POST /api/consultations",
            client.post(
                "/api/consultations",
                headers=d,
                json={
                    "patient_id": pid,
                    "consultation_date": "2026-09-20T10:00:00",
                    "chief_complaint": "strict check",
                    "treatment_plan": "typo field",
                },
            ),
        ),
        (
            "POST /api/investigations",
            client.post(
                "/api/investigations",
                headers=d,
                json={
                    "patient_id": pid,
                    "name": "Strict check",
                    "category": "Imaging",
                    "investigation_date": "2026-09-20",
                    "status": "ordered",
                    "ordered_by_me": True,
                },
            ),
        ),
        (
            "POST /api/medications",
            client.post(
                "/api/medications",
                headers=d,
                json={
                    "patient_id": pid,
                    "name": "Strict check",
                    "dosage": "1 tablet",
                    "frequency": "BD",
                    "route": "oral",
                    "start_date": "2026-09-20",
                    "status": "active",
                    "prescribed_by_me": True,
                },
            ),
        ),
        (
            "POST /api/documents/metadata",
            client.post(
                "/api/documents/metadata",
                headers=d,
                json={
                    "patient_id": pid,
                    "file_name": "strict-check.pdf",
                    "document_type": "lab_report",
                    "storage_path": "strict/check.pdf",
                    "file_size": 10,
                },
            ),
        ),
        (
            "POST /api/auth/register",
            client.post(
                "/api/auth/register",
                json={
                    "name": "Strict Check",
                    "email": f"strict.{unique}@demo-healthcare.org",
                    "password": PASSWORD,
                    "role": "patient",
                    "specialization": "Orthopaedics",
                },
            ),
        ),
    ]
    for label, response in strict_cases:
        check(
            f"unknown field rejected by {label} -> 422",
            response.status_code == 422,
            f"{response.status_code} {response.text[:70]}",
        )

    # Patient self-service / integrity.
    listed_again = client.get("/api/patients", headers=d).json()
    check(
        "patient list exposes name and email",
        all(x.get("name") and x.get("email") for x in listed_again),
        str([(x.get("patient_code"), x.get("name")) for x in listed_again][:3]),
    )
    check(
        "patient detail exposes name and email",
        bool(detail.json().get("name")) and bool(detail.json().get("email")),
        f"{detail.json().get('name')} / {detail.json().get('email')}",
    )

    self_reg_doctor = client.post(
        "/api/auth/register",
        json={
            "name": "Self Service Doctor",
            "email": f"selfdoc.{unique}@demo.clinic",
            "password": PASSWORD,
            "role": "doctor",
        },
    )
    check(
        "public registration as doctor -> 403",
        self_reg_doctor.status_code == 403,
        f"{self_reg_doctor.status_code} {self_reg_doctor.text[:80]}",
    )

    if new_pid:
        # A patient a doctor just registered must be immediately visible to
        # that doctor, even before any appointment/follow-up/consultation
        # links the two records together.
        creator_read = client.get(f"/api/patients/{new_pid}", headers=d)
        check(
            "creating doctor can read the patient they just created",
            creator_read.status_code == 200,
            f"{creator_read.status_code} {creator_read.text[:70]}",
        )
        check(
            "newly created patient appears in the doctor's list",
            new_pid in {x["id"] for x in client.get("/api/patients", headers=d).json()},
        )
        check(
            "unrelated doctor still cannot read the new patient",
            client.get(f"/api/patients/{new_pid}", headers=unassigned_doctor).status_code == 403,
        )
        # A patient may edit its own profile but must not backdate its own DOB
        # or rewrite the doctor-assigned patient_code.
        own = login(client, (f"smoke.patient.{unique}@demo-healthcare.org", PASSWORD))["access_token"]
        future_dob = client.put(
            f"/api/patients/{new_pid}",
            headers=auth(own),
            json={"date_of_birth": "2090-01-01"},
        )
        check(
            "patient update with future date_of_birth -> 422",
            future_dob.status_code == 422,
            f"{future_dob.status_code} {future_dob.text[:70]}",
        )
        after = client.get(f"/api/patients/{new_pid}", headers=d).json()
        check(
            "rejected future DOB left the row unchanged",
            after.get("date_of_birth") == "1990-06-01",
            str(after.get("date_of_birth")),
        )
        code_rewrite = client.put(
            f"/api/patients/{new_pid}",
            headers=auth(own),
            json={"patient_code": "HACK-0001"},
        )
        check(
            "patient cannot rewrite patient_code -> 422",
            code_rewrite.status_code == 422,
            f"{code_rewrite.status_code} {code_rewrite.text[:70]}",
        )

    # Consultation dates describe visits that already happened.
    future_consultation = client.post(
        "/api/consultations",
        headers=d,
        json={
            "patient_id": pid,
            "consultation_date": "2090-01-01T10:00:00",
            "chief_complaint": "future visit",
        },
    )
    check(
        "consultation dated in the future -> 422",
        future_consultation.status_code == 422,
        f"{future_consultation.status_code} {future_consultation.text[:70]}",
    )

    past_consultation = client.post(
        "/api/consultations",
        headers=d,
        json={
            "patient_id": pid,
            "consultation_date": "2026-09-20T10:00:00",
            "chief_complaint": "Regression consultation",
            "summary": "Stable",
            "follow_up_date": "2026-12-01T10:00:00",
        },
    )
    check(
        "past consultation with a future follow-up -> 201",
        past_consultation.status_code == 201,
        f"{past_consultation.status_code} {past_consultation.text[:90]}",
    )
    if past_consultation.status_code == 201:
        cons_id = past_consultation.json()["id"]
        backdated = client.put(
            f"/api/consultations/{cons_id}",
            headers=d,
            json={"consultation_date": "2090-01-01T10:00:00"},
        )
        check(
            "moving a consultation into the future -> 422",
            backdated.status_code == 422,
            f"{backdated.status_code} {backdated.text[:70]}",
        )
        check(
            "rejected backdating left the consultation unchanged",
            client.get(f"/api/consultations/{cons_id}", headers=d)
            .json()
            .get("consultation_date", "")
            .startswith("2026-09-20"),
        )
        check(
            "cleanup consultation delete",
            client.delete(f"/api/consultations/{cons_id}", headers=d).status_code == 204,
        )

    # Medication date integrity on create *and* update must not half-apply.
    bad_med_create = client.post(
        "/api/medications",
        headers=d,
        json={
            "patient_id": pid,
            "name": "Regression Bad Dates",
            "dosage": "500 mg",
            "frequency": "BD",
            "route": "oral",
            "start_date": "2026-09-20",
            "end_date": "2026-09-01",
            "status": "active",
        },
    )
    check(
        "medication created with end_date before start_date -> 422",
        bad_med_create.status_code == 422,
        f"{bad_med_create.status_code} {bad_med_create.text[:70]}",
    )

    med = client.post(
        "/api/medications",
        headers=d,
        json={
            "patient_id": pid,
            "name": "Regression Med",
            "dosage": "500 mg",
            "frequency": "BD",
            "route": "oral",
            "start_date": "2026-09-01",
            "status": "active",
        },
    )
    if med.status_code == 201:
        med_id = med.json()["id"]
        bad_med = client.put(
            f"/api/medications/{med_id}",
            headers=d,
            json={"end_date": "2026-08-01"},
        )
        check(
            "medication end_date before start_date -> 422",
            bad_med.status_code == 422,
            f"{bad_med.status_code} {bad_med.text[:70]}",
        )
        check(
            "rejected medication update left the row unchanged",
            client.get(f"/api/medications/{med_id}", headers=d).json().get("end_date") is None,
        )
        check(
            "medication history is not deletable (405 by design)",
            client.delete(f"/api/medications/{med_id}", headers=d).status_code == 405,
        )

    # Follow-up date filters must actually filter.
    window = client.get(
        "/api/followups", headers=d, params={"due_from": "2099-01-01", "due_to": "2099-12-31"}
    )
    check(
        "follow-up due_from/due_to window returns nothing",
        window.status_code == 200 and window.json() == [],
        f"{window.status_code} {window.text[:70]}",
    )
    wide = client.get("/api/followups", headers=d, params={"due_from": "2000-01-01"})
    check(
        "follow-up wide window returns more than the narrow one",
        wide.status_code == 200 and len(wide.json()) > len(window.json()),
        f"{len(wide.json()) if wide.status_code == 200 else '?'} > {len(window.json()) if window.status_code == 200 else '?'}",
    )

    # Multipart uploads must reject unknown form fields too.
    bad_form = client.post(
        "/api/documents/upload",
        headers=d,
        files={"file": ("regression.txt", b"regression", "text/plain")},
        data={"patient_id": str(pid), "title": "not a form field"},
    )
    check(
        "upload with an unknown form field -> 422",
        bad_form.status_code == 422,
        f"{bad_form.status_code} {bad_form.text[:80]}",
    )

    client.close()

    passed = sum(1 for _, ok, _ in results if ok)
    failed = [(n, d) for n, ok, d in results if not ok]
    print("\n==================================================================")
    print(f"TOTAL: {len(results)} checks | PASSED: {passed} | FAILED: {len(failed)}")
    if failed:
        print("\nFailures:")
        for name, detail in failed:
            print(f"  - {name}  {detail}")
    print("==================================================================")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())