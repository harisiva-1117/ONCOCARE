# HealthCare Continuity Platform — Backend

FastAPI backend for the healthcare-continuity MVP: doctors track assigned patients,
follow-ups, consultation readiness and document history; patients see only their own
record. PostgreSQL (Supabase) storage, JWT auth, role-based access control, Alembic
migrations and synthetic demo data.

No frontend and no AI/RAG in this phase (deliberately postponed).

---

## Status

| Item | State |
| --- | --- |
| Migration applied to Supabase | ✅ head `c7d41a9b6e20` (on `b20c4c18b321`) |
| Seed data | ✅ 7 users / 5 patients / 50 clinical rows |
| Backend test suite (pytest) | ✅ **62 / 62 tests passing** |
| End-to-end smoke test | ✅ **134 / 134 checks passing** |
| OpenAPI | ✅ 32 paths, 48 operations |

---

## Tech stack

* Python 3.11, FastAPI 0.142.2, Uvicorn 0.52.3
* SQLAlchemy 2.0 (ORM) + Alembic 1.20 (migrations)
* PostgreSQL 17 (Supabase) via psycopg2, TLS enforced
* Pydantic v2 / pydantic-settings, python-jose (JWT), passlib + bcrypt
* pytest + httpx for the test suites

---

## Project layout

```
backend/
├── .env                     # real secrets – git-ignored, never commit
├── .env.example             # template for a fresh setup
├── .gitignore
├── alembic.ini
├── alembic/
│   ├── env.py               # reads the URL from app settings (no creds in ini)
│   ├── script.py.mako
│   └── versions/
│       ├── b20c4c18b321_initial_healthcare_continuity_schema.py
│       └── c7d41a9b6e20_add_primary_doctor_to_patients.py
├── app/
│   ├── main.py              # app factory, CORS, lifespan, /health, routers
│   ├── core/
│   │   ├── config.py        # env settings, safe URL builders, secret validation
│   │   ├── database.py      # engine/session, Base, live connectivity check
│   │   ├── deps.py          # get_current_user, require_doctor/patient, assignment
│   │   └── security.py      # bcrypt hashing, JWT create/verify
│   ├── models/              # 9 SQLAlchemy models + enums
│   ├── schemas/             # Pydantic request/response models per module
│   ├── routers/             # 9 routers (auth, patients, followups, …)
│   └── services/            # business logic (timeline, readiness, dashboards, files)
├── scripts/
│   ├── seed_demo_data.py    # synthetic demo dataset (+ guarded --reset)
│   └── smoke_test.py        # 134-check end-to-end & isolation harness
├── uploads/                 # local storage fallback (.gitkeep)
└── requirements.txt
```

---

## Quick start

```powershell
cd "D:\ORTHOCARE MAHESH\backend"

# 1. virtual environment
python -m venv .venv
.\.venv\Scripts\Activate.ps1

# 2. dependencies
pip install -r requirements.txt

# 3. configuration
copy .env.example .env      # then fill in DB_HOST / DB_PASSWORD / JWT_SECRET_KEY
# The repository copy of .env is already populated for the Supabase project.

# 4. database schema
python -m alembic upgrade head

# 5. synthetic demo data (destructive – see note)
python -m scripts.seed_demo_data --reset

# 6. run
uvicorn app.main:app --reload
```

Then open:

* Swagger UI – <http://localhost:8000/docs>
* ReDoc – <http://localhost:8000/redoc>
* Health – <http://localhost:8000/health>

Startup command required by the brief: `uvicorn app.main:app --reload`
(equivalent verified form: `python -W ignore -m uvicorn app.main:app --host 127.0.0.1 --port 8000`).

### Note on `--reset`

The seeder **never deletes rows implicitly**. If the tables already contain users it aborts
with an error and asks you to pass `--reset`, which wipes *every* row in all nine tables.
Only use `--reset` against a demo database.

---

## Demo accounts

Password for all accounts: **`Demo@12345`**

| Role | Email | Notes |
| --- | --- | --- |
| Doctor | `anita.rao@demo.clinic` | Dr. Anita Rao — Ravi, Meera, Deepa |
| Doctor | `vikram.shetty@demo.clinic` | Dr. Vikram Shetty — Imran, Samuel |
| Patient | `ravi.kumar@demo-healthcare.org` | Ravi Kumar Sharma (HCP-0001) |
| Patient | `meera.nair@demo-healthcare.org` | Meera Nair (HCP-0002) |
| Patient | `imran.qureshi@demo-healthcare.org` | Imran Qureshi (HCP-0003) |
| Patient | `deepa.venkatesan@demo-healthcare.org` | Deepa Venkatesan (HCP-0004) |
| Patient | `samuel.fernandes@demo-healthcare.org` | Samuel Fernandes (HCP-0005) |

Required demo scenarios included in the seed:

* pending follow-up — Meera Nair (HCP-0002), physiotherapy photos
* missed follow-up — Samuel Fernandes (HCP-0005), BP log review
* pending investigation — Ravi Kumar Sharma (HCP-0001), Vitamin D panel
* completed follow-up — Ravi Kumar Sharma (HCP-0001), X-ray report

Seed totals: 2 doctors, 5 patients, 8 appointments, 8 follow-ups, 5 consultations,
8 investigations, 5 medications, 6 documents, 10 care events. All counts are
deterministic after `scripts/seed_demo_data.py --reset`.

---

## Database schema

| Table | Purpose |
| --- | --- |
| `users` | doctor / patient accounts, bcrypt hash, optional `patient_id` link |
| `patients` | demographics, `patient_code` (HCP-000n), optional owning user, `primary_doctor_id` |
| `appointments` | scheduled visits, type, status, doctor + patient |
| `followups` | follow-up tasks, due date, priority, status, `completed_at` |
| `consultations` | visit records, chief complaint, diagnosis notes, plan |
| `investigations` | labs / imaging, category, status, results |
| `medications` | prescriptions, dosage, frequency, status |
| `documents` | metadata, storage path, mime type, OCR status |
| `care_events` | denormalised timeline entries |
| `alembic_version` | migration bookkeeping |

All primary keys are UUIDs. Enums are stored as `VARCHAR` with check constraints
(`native_enum=False`) so they can be extended without a type migration.

---

## API

All routes are under `/api`, all require `Authorization: Bearer <token>` except
`/api/auth/login`, `/api/auth/register` and `/health`. Responses and errors use
`{"detail": "..."}`.

### Auth — `/api/auth`
| Method | Path | Purpose |
| --- | --- | --- |
| POST | `/api/auth/register` | self-registration (patient); returns token |
| POST | `/api/auth/login` | email + password → JWT |
| GET | `/api/auth/me` | current user + `patient_id` when applicable |

### Patients — `/api/patients`
| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/patients` | doctor: assigned patients · patient: own profile |
| POST | `/api/patients` | doctor creates a patient (with login) |
| GET | `/api/patients/{id}` | profile + derived `age` |
| PUT | `/api/patients/{id}` | update profile/contact details |
| GET | `/api/patients/{id}/timeline` | merged chronological timeline |

### Follow-ups — `/api/followups` (Use Case 01)
| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/followups` | scoped list, filter by `status`, `patient_id`, `priority` |
| GET | `/api/followups/pending` | pending only |
| GET | `/api/followups/missed` | missed / overdue only |
| GET | `/api/followups/stats` | totals by status, high-priority, overdue |
| POST | `/api/followups` | create |
| GET/PUT/DELETE | `/api/followups/{id}` | read / update (auto-sets `completed_at`) / delete |

### Consultations & readiness — `/api/consultations` (Use Case 02)
| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/consultations` | scoped list |
| POST | `/api/consultations` | record a consultation |
| GET/PUT/DELETE | `/api/consultations/{id}` | read / update / delete |
| GET | `/api/consultations/{patient_id}/readiness` | full pre-visit readiness bundle |
| GET | `/api/consultations/{patient_id}/summary` | condensed readiness (top-level) |
| GET | `/api/consultations/{patient_id}/timeline` | timeline alias |

Readiness payload keys (19): `patient_id`, `patient_code`, `patient_name`,
`patient_summary`, `key_changes_since_last_visit`, `last_consultation_date`,
`recent_investigations`, `medication_history`, `pending_investigations`,
`pending_followups`, `previous_consultations`, `missing_information`, `documents`,
`upcoming_appointments`, `next_appointment`, `timeline`, `readiness_score`,
`ready_for_consultation`, `generated_at`.

### Appointments, investigations, medications
`/api/appointments` (GET, POST, GET/PUT by id, PATCH `/{id}/status`),
`/api/investigations` (GET, POST, GET/PUT by id),
`/api/medications` (GET, POST, GET/PUT by id).

### Documents — `/api/documents`
All routes are doctor-only for writes; a patient may read their own documents.

| Method | Path | Purpose |
| --- | --- | --- |
| POST | `/api/documents/upload` | multipart upload (doctor only; size/type/filename validated) |
| POST | `/api/documents/metadata` | register an externally stored file |
| GET | `/api/documents/patient/{patient_id}` | list documents for a patient |
| GET/PUT/DELETE | `/api/documents/{id}` | read / update metadata / delete |
| GET | `/api/documents/{id}/content` | stream the original bytes after authorising the caller |
| POST | `/api/documents/{id}/ocr` | extract the text layer |
| POST | `/api/documents/{id}/interpret` | AI interpretation of this one document (doctor only) |

Uploads are validated in a fixed order — content type allowlist, then size, then
write — and the stored file name is stripped of any directory component before it
reaches the database, so `../../etc/passwd.png` is persisted as `passwd.png` and can
only ever be written inside the configured upload root.

`POST /api/documents/upload` also accepts optional `document_date` (the clinical day
the document belongs to) and `consultation_id` (links it to that visit and lets the
date be inferred). The timeline dates a document by `document_date`, falling back to
its upload time.

`storage_path` is deliberately absent from every response schema. The bytes are served
only by `GET /api/documents/{id}/content`, which resolves and reads the file after
`ensure_patient_access`, so no filesystem layout ever reaches the browser.

`POST /api/documents/{id}/ocr` is a real extraction step, not a placeholder: PDFs are
read with `pypdf`, DOCX with `zipfile` + XML, and plain text directly. A scanned image
has no text layer and stays `ocr_pending` — the endpoint reports that honestly rather
than returning invented content.

### Date context and AI — `/api/patients/{id}/timeline`
The date is the grouping key. One response carries every consultation, appointment,
investigation, medication, follow-up and document recorded on a single calendar day,
so the doctor's UI never has to stitch several requests together to answer "what
happened on the 30th?".

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/patients/{id}/timeline/{event_date}` | all records for that date, real counts, the date's timeline rows, the nearest earlier event date, and whether a doctor note exists |
| POST | `/api/patients/{id}/timeline/{event_date}/summarize` | AI summary of that date (doctor only) |

The summary is assembled server-side from one prompt containing that date's records
(plus extracted document text, passed as a side map so the payload the browser receives
stays lean). Sections may be empty. A `comparison_with_previous` is only ever returned
when a previous event date genuinely exists and its records were actually sent.

Grounding rules enforced in `app/services/ai_service.py`:

- With no provider configured the endpoints return **503** — never a canned summary.
- A provider reply that contains no usable content raises **502** rather than returning
  an empty-but-successful result, which would otherwise read in the UI as a finding of
  "nothing".
- Document interpretation and the date summary are separate operations; the
  interpretation prompt contains only the requested file's text.

Configure the provider in `.env` (see `AI_*` in `.env.example`). `openai_compatible`
calls `POST {AI_BASE_URL}/chat/completions`, so hosted providers and local ones such as
Ollama work the same way. Keys stay server-side and are never echoed in a response.

### Dashboards — `/api/dashboard`
| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/dashboard/doctor` | totals, today's appointments, recent patients, `patients_requiring_attention` |
| GET | `/api/dashboard/doctor/followup-stats` | follow-up breakdown |
| GET | `/api/dashboard/patient` | own profile, next appointment, active medications, pending items, documents |

### System
| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/health` | app + live database check |
| GET | `/docs`, `/redoc`, `/openapi.json` | interactive documentation |

---

## Access control

| Scenario | Doctor | Patient |
| --- | --- | --- |
| List patients | assigned only | own profile only |
| Read/update profile | assigned only | own profile only |
| Timeline / readiness / summary | assigned only | own only |
| Follow-ups | assigned patients | read own; create/update denied |
| Appointments, consultations, investigations, medications | assigned patients | read own; writes denied |
| Documents | assigned patients (read/upload/delete) | read own; upload and delete denied |
| Doctor dashboard | own caseload | 403 |
| Patient dashboard | 403 | own record |

"A patient is assigned to a doctor" when either:

1. `patients.primary_doctor_id` points at that doctor — set automatically when a
   doctor registers the patient, so a brand-new patient is immediately readable by
   its creator; or
2. an appointment, follow-up or consultation links the two records.

Both rules are enforced centrally in `app/core/deps.py`, not per route.

Record ownership is immutable. On create, `doctor_id` (and `assigned_doctor_id`) may
be echoed back but must match the authenticated doctor, otherwise the request is
refused with `403` — a client can never file work under someone else. On update,
`doctor_id` and `patient_id` are not accepted at all (`422` for those who try), so an
appointment, follow-up or consultation can never be transferred to another doctor or
patient after the fact.

---

## Design decisions

* **Readiness without AI.** `/readiness` is deterministic PostgreSQL aggregation:
  a narrative summary plus completeness flags (`missing_information`) and a
  `readiness_score` (0–100) built from the completeness of demographics, history,
  pending items and documents. No diagnosis, no risk prediction, no LLM call —
  this keeps results explainable and the AI phase reversible.
* **One timeline source of truth.** Source tables and `care_events` are merged and
  deduplicated by `(type, reference_id)` so a visit is not listed twice.
* **Storage abstraction.** `document_service` writes to `UPLOAD_DIR` by default and
  can target Supabase Storage via `STORAGE_BACKEND=supabase`. Metadata always lives in
  PostgreSQL. OCR is an interface with a queued no-op implementation that returns
  `ocr_pending` when no provider is configured.
* **Secrets.** All credentials come from `.env` (git-ignored). `DB_PASSWORD` and
  `JWT_SECRET_KEY` are validated non-empty, the connection URL is percent-encoded
  (passwords containing `@`/`:` still work) and logs only ever print the masked
  `database_url_safe`.
* **Enums as VARCHAR + CHECK** to allow value additions without type migrations.

---

## Testing

### 1. Automated test suite (pytest) - primary gate

`tests/` is a pytest + `TestClient` suite that runs in-process and needs the server
*not* to be running:

```powershell
python -m pytest              # 62 tests
python -m pytest -v           # per-test names
python -m pytest tests/test_authorization.py   # a single module
```

| Module | Focus |
| --- | --- |
| `tests/test_health.py` | health reports API **and** database status, fails closed when the DB is down, OpenAPI/docs |
| `tests/test_auth.py` | patient registration, doctor self-registration refused, duplicate email, weak password, bad role, doctor + patient login, wrong password, missing password, missing/invalid/tampered/expired token, no secret leakage in responses |
| `tests/test_authorization.py` | every protected route needs a token, patient-only and doctor-only routes, cross-patient isolation, `assigned_doctor_id` spoofing, `doctor_id` spoofing on all three record types, ownership cannot be moved by update, 404s for unknown ids |
| `tests/test_followups.py` | create/read/update, `completed_at` stamping and clearing, status + priority, past **and** future due dates, doctor-only update/delete, list scoping and filters, unknown-field and length rejection |
| `tests/test_readiness.py` | readiness payload structure, real consultation history, chronological timeline, cross-patient denial, summary content, future-date rejection, CRUD round trip |
| `tests/test_documents.py` | valid upload, path-traversal filename neutralised, oversized rejected, disallowed and spoofed content types, empty file, unknown form field, patient upload refused, delete ownership |
| `tests/test_clinical_records.py` | dashboard counters reconciled against the database, follow-up stats add up, patient dashboard scoping, appointment status flow, investigation/medication lifecycles, patients cannot create clinical records, JSON 404 |

The suite **never resets or wipes the database**: every fixture user and patient is
created with a unique per-run tag and deleted again on teardown, in foreign-key safe
order, so the demo dataset is untouched. Upload tests redirect `UPLOAD_DIR` to a
temporary directory. Doctor accounts are inserted directly (as an administrator would)
because public doctor self-registration is deliberately refused.

### 2. End-to-end smoke harness (live server)

`scripts/smoke_test.py` is an httpx harness that runs against a live server and covers
health/docs, authentication, RBAC, every CRUD group, dashboard payloads, filtering,
validation, error shapes and cross-patient isolation.

```powershell
# terminal 1
uvicorn app.main:app --port 8000

# terminal 2
python -m scripts.seed_demo_data --reset
python -m scripts.smoke_test
```

Latest result: **134 checks, 134 passed, 0 failed**, with zero 5xx responses in the
server log. The suite covers the seven isolation assertions where a patient attempts
to read or modify another patient's profile, timeline, readiness, summary and
documents (all 403), plus regression checks for every defect found during the manual
audit: unknown-field rejection on all write endpoints (JSON *and* multipart), doctor
self-registration, future date-of-birth and future consultation dates, medication date
ordering, follow-up due-date windows, and a doctor being able to read back a patient
they just registered.

The suite is re-runnable: it generates unique emails/codes per run, but seeding first
gives deterministic counts.

---

## Environment variables

See `.env.example`. Required: `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`,
`JWT_SECRET_KEY`. Optional: `ENVIRONMENT`, `DEBUG`, `DB_SSLMODE`, `JWT_ALGORITHM`,
`ACCESS_TOKEN_EXPIRE_MINUTES`, `CORS_ORIGINS`, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`,
`SUPABASE_SECRET_KEY`, `STORAGE_BACKEND`, `UPLOAD_DIR`, `MAX_UPLOAD_SIZE_MB`, `LOG_LEVEL`.

AI (optional — the date summary and document interpretation return 503 until
`AI_PROVIDER` is set): `AI_PROVIDER`, `AI_BASE_URL`, `AI_API_KEY`, `AI_MODEL`,
`AI_TIMEOUT_SECONDS`, `AI_MAX_CONTEXT_CHARS`, `AI_MAX_DOCUMENT_CHARS`.

---

## Known limitations (next phases)

* No image OCR engine: a scanned image has no text layer, so it can be opened and read
  by a clinician but not fed to the AI. A real OCR provider is the next step.
* AI output is validated and grounded in the records sent, but it is not verified
  against the source documents — the disclaimer shown in the UI is load-bearing.
* Supabase Storage is not wired up; files are read from `UPLOAD_DIR` via the storage
  backend abstraction.
* No refresh tokens / token revocation (60-minute access tokens).
* No refresh tokens / token revocation (60-minute access tokens).
* List endpoints return a bare JSON array: `skip`/`limit` are supported but no
  `total` count or cursors are exposed.
* Write endpoints reject unknown fields (`422`), so a typo'd or renamed field fails
  loudly instead of being silently dropped.
* Appointments, consultations, investigations and medications have no `DELETE` route by
  design — clinical history is corrected or discontinued via `status`, not removed.
* All demo data is synthetic; no PHI-handling or audit-log features yet.