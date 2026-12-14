# PROJECT_AUDIT.md — ORTHOCARE Existing Project Audit

## 1. Executive Summary & Architecture Overview

ORTHOCARE (internally titled **HealthCare Continuity Platform**) is a full-stack, role-separated healthcare continuity web application designed around two portals:
1. **Doctor Portal** (default dark theme) — patient caseload management, clinical timelines, date-scoped context drawers, AI-assisted date summarization & single-document interpretation, appointments, follow-ups, consultations, investigations, medications, and document uploads/viewing.
2. **Patient Portal** (default light theme) — personal dashboard, care journey timeline, date-scoped plain-language recap drawer, appointments, consultations, medications, documents, and readiness/progress tracking.

The application uses a decoupled **React SPA (Vite + TypeScript)** frontend communicating over REST/JSON with a **FastAPI** backend backed by **PostgreSQL** (configured for Supabase PostgreSQL via `psycopg2` and Alembic migrations) and local-disk document storage (`backend/uploads/`).

---

## 2. Verified Technology Stack

### Backend (`backend/requirements.txt`)
- **Framework:** FastAPI `0.142.2`, Uvicorn `0.52.3`, `python-multipart >= 0.0.9`
- **Database & ORM:** SQLAlchemy `>=2.0,<2.1`, Alembic `>=1.13`, `psycopg2-binary >= 2.9.9` (PostgreSQL)
- **Validation & Config:** Pydantic `>=2.7,<3`, `pydantic-settings >= 2.3`, `python-dotenv >= 1.0.1`, `email-validator >= 2.1`
- **Security & Auth:** `python-jose[cryptography] >= 3.3` (HS256 JWT), `passlib[bcrypt] == 1.7.4`, `bcrypt == 4.0.1`
- **Document Processing:** `pypdf >= 4.2` (PDF text-layer extraction), stdlib `zipfile` (DOCX XML extraction)
- **AI Layer:** `httpx >= 0.27` talking to OpenAI-compatible `/chat/completions` (`AI_PROVIDER` optional; currently unconfigured in `backend/.env`)
- **Testing:** `pytest >= 8.0` (`9.1.1` installed), `httpx >= 0.27`

### Frontend (`frontend/package.json`)
- **Framework:** React `18.3.1`, React DOM `18.3.1`, TypeScript `5.6.3`
- **Bundler:** Vite `5.4.11` (`vite.config.ts` with `@` alias -> `./src` and manual chunks for `react`, `charts`, `icons`)
- **Routing:** `react-router-dom ^6.28.0`
- **HTTP Client:** `axios ^1.7.9`
- **Icons & Charts:** `lucide-react ^0.469.0`, `recharts ^2.15.0`
- **Styling:** Custom layered CSS tokens and stylesheets (`src/styles/*.css`), no Tailwind CSS

---

## 3. Backend Structure (`backend/`)

- `app/main.py`: FastAPI app setup, CORS middleware (`CORS_ORIGINS`, `expose_headers=["Content-Disposition"]`), global exception handlers (`StarletteHTTPException`, `RequestValidationError`, `SQLAlchemyError`, `Exception`), `/health`, `/docs`, `/redoc`, `/openapi.json`, and inclusion of 9 API routers under `/api`.
- `app/core/`:
  - `config.py`: `Settings` via `pydantic-settings` reading `.env`. Includes `ai_enabled`, `database_url`, `upload_path`, `max_upload_size_bytes` (10 MB default).
  - `database.py`: SQLAlchemy engine (`pool_pre_ping=True`, `pool_size=5`), `SessionLocal`, `get_db`, `check_database_connection()`.
  - `security.py`: `hash_password`, `verify_password`, `create_access_token`, `decode_access_token` (HS256, 60 min expiry).
  - `deps.py`: `get_current_user`, `require_doctor`, `require_patient`, `doctor_has_patient_access`, `ensure_patient_access`, `assigned_patient_ids_query`, `ensure_self_doctor_id`.
- `app/models/`: 9 SQLAlchemy ORM models (`User`, `Patient`, `Appointment`, `Followup`, `Consultation`, `Investigation`, `Medication`, `Document`, `CareEvent`).
- `app/schemas/`: Pydantic v2 request/response schemas for all 9 resources + `date_context.py` (`DateContext`, `DateSummary`, `DocumentInterpretation`).
- `app/routers/`: `auth.py`, `patients.py`, `appointments.py`, `followups.py`, `consultations.py`, `investigations.py`, `medications.py`, `documents.py`, `dashboard.py`.
- `app/services/`: `ai_service.py`, `consultation_service.py`, `dashboard_service.py`, `date_context_service.py`, `document_service.py`, `followup_service.py`, `patient_service.py`, `timeline_service.py`.
- `alembic/versions/`:
  1. `b20c4c18b321_initial_healthcare_continuity_schema.py` — creates all 9 core tables.
  2. `c7d41a9b6e20_add_primary_doctor_to_patients.py` — adds `patients.primary_doctor_id` FK -> `users.id`.
  3. `e2a5f7c1b934_add_document_clinical_date_and_consultation.py` — adds `documents.document_date` and `documents.consultation_id` FK -> `consultations.id`.
- `scripts/seed_demo_data.py`: Seeds 2 doctors (`Dr. Anita Rao`, `Dr. Vikram Shetty`), 5 patients, 8 appointments, 8 follow-ups, 5 consultations, 8 investigations, 5 medications, 10 care events, and 6 documents.

---

## 4. Database Schema & Relationships

| Table | Key Columns & Foreign Keys | Relationships |
|---|---|---|
| `users` | `id (UUID PK)`, `name`, `email (unique)`, `password_hash`, `role (doctor\|patient)`, `is_active` | 1:0..1 `patient_profile` (`Patient.user_id`) |
| `patients` | `id (UUID PK)`, `user_id (unique FK -> users.id)`, `patient_code (unique)`, `primary_doctor_id (FK -> users.id)`, `date_of_birth`, `gender`, `phone`, `address`, `blood_group` | Belongs to `User` (optional login) and `primary_doctor`; owns `appointments`, `followups`, `consultations`, `investigations`, `medications`, `documents`, `care_events` |
| `appointments` | `id`, `patient_id (FK -> patients.id)`, `doctor_id (FK -> users.id)`, `appointment_date`, `appointment_type`, `status`, `reason`, `location`, `notes` | Links doctor & patient; establishes assignment |
| `followups` | `id`, `patient_id (FK)`, `doctor_id (FK)`, `title`, `description`, `instructions`, `due_date`, `status`, `priority`, `completed_at` | Synced to `care_events` on create/update |
| `consultations` | `id`, `patient_id (FK)`, `doctor_id (FK)`, `consultation_date`, `appointment_id (FK -> appointments.id)`, `chief_complaint`, `summary`, `key_changes`, `pending_actions`, `missing_information`, `follow_up_date` | Synced to `care_events` on create/update |
| `investigations` | `id`, `patient_id (FK)`, `ordered_by (FK -> users.id)`, `name`, `category`, `investigation_date`, `result_summary`, `status`, `notes` | Synced to `care_events` on create/update |
| `medications` | `id`, `patient_id (FK)`, `prescribed_by (FK -> users.id)`, `name`, `dosage`, `frequency`, `route`, `start_date`, `end_date`, `status`, `notes` | Synced to `care_events` on create/update |
| `documents` | `id`, `patient_id (FK)`, `uploaded_by (FK -> users.id)`, `file_name`, `file_type`, `storage_path`, `storage_provider`, `document_type`, `file_size`, `description`, `document_date`, `consultation_id (FK -> consultations.id)`, `extracted_text`, `processing_status` | Clinical date = `document_date ?? created_at.date()`; synced to `care_events` |
| `care_events` | `id`, `patient_id (FK)`, `event_type`, `event_date`, `title`, `description`, `source`, `reference_id` | Denormalized timeline table merged & deduplicated with authoritative tables in `timeline_service.build_timeline` |

### Ownership & Access Rules
- **Patient:** Can only access rows where `Patient.user_id == current_user.id`. Cannot upload, interpret, or delete doctor-uploaded documents; cannot trigger AI date summary (`403`); can only cancel (`status = cancelled`) their own appointments.
- **Doctor:** Can access patients where `Patient.primary_doctor_id == doctor.id` OR the doctor is linked via any `Appointment`, `Followup`, or `Consultation`. Can create patients, clinical records, upload documents, trigger OCR, run AI date summary, and run AI document interpretation.

---

## 5. Frontend Structure (`frontend/src/`)

- `context/AuthContext.tsx`: Persists JWT in `localStorage` (`hcc.access_token`), calls `GET /api/auth/me` on mount and after login, handles global 401 logout.
- `routes/ProtectedRoute.tsx`: `ProtectedRoute`, `DoctorRoute`, `PatientRoute`, `RoleHome`.
- `api/`: Centralized Axios wrapper (`client.ts`) and resource modules (`auth.ts`, `patients.ts`, `dashboard.ts`, `consultations.ts`, `appointments.ts`, `followups.ts`, `investigations.ts`, `medications.ts`, `documents.ts`).
- `hooks/`: `useApi`, `useAuth`, `useDashboard`, `usePatients`, `usePatientSummaries`, `useReadiness`, `useTheme`.
- `components/`:
  - `layout/`: `AppLayout.tsx` (sidebar + topbar + theme toggle + dropdown), `PageHeader.tsx`.
  - `doctor/`: `DashboardHero.tsx`, `MetricCard.tsx`, `PatientHeader.tsx`, `PatientSummary.tsx`, `SummaryStat.tsx`, `RecordNavigation.tsx`, `ClinicalTimeline.tsx`, `DateDetailDrawer.tsx`, `DocumentUpload.tsx`, `DocumentViewer.tsx`.
  - `patient/`: `PatientDateDrawer.tsx`, `RecoveryProgress.tsx`, `CareAssistantPanel.tsx`.
  - `medical/`: `ClinicalHeroVisual.tsx`, `AnatomyVisual.tsx`, `KneeJointGlyph.tsx`, `MedicalVisuals.tsx` (all inline SVGs; `src/assets/images/` is empty).
  - `ui/` & `charts/`: Reusable primitives and Recharts wrappers.
- `pages/`:
  - Public: `LoginPage.tsx`, `RegisterPage.tsx`
  - Doctor: `DoctorDashboardPage.tsx`, `PatientsListPage.tsx`, `PatientDetailPage.tsx`, `PatientFormPage.tsx`, `AppointmentsPage.tsx`, `FollowupsPage.tsx`, `ConsultationsPage.tsx`, `InvestigationsPage.tsx`, `MedicationsPage.tsx`, `DocumentsPage.tsx`, `DoctorAnalyticsPage.tsx`
  - Patient: `PatientDashboardPage.tsx`, `PatientProgressPage.tsx`, `PatientRecordsPage.tsx`
  - Shared: `ProfilePage.tsx`, `NotFoundPage.tsx`

---

## 6. Baseline Execution & Verification Results (Stage 1 Step 6)

1. **Backend startup (`uvicorn app.main:app`):** Started cleanly on `http://127.0.0.1:8000`. `/docs` (200), `/redoc` (200), `/openapi.json` (200, 36 paths, 99,044 bytes).
2. **Database connectivity (`/health`):** Returned `503 Service Unavailable` (`database=unavailable`). Diagnostic check confirmed `psycopg2.OperationalError: could not translate host name "db.tcnifyzhtkhtmxnwkxda.supabase.co" to address: Name or service not known` (NXDOMAIN via both local DNS and `8.8.8.8`). Note: `.audit/logs/backend.err` shows this Supabase host previously resolved on 2026-10-05, indicating the remote Supabase project hostname is no longer resolving. Per `BACKEND PROTECTION`, `backend/.env` and Supabase configuration were NOT modified.
3. **Backend pytest suite (`python -m pytest`):** Ran all 96 tests: `7 passed, 3 failed, 86 errors` — all 89 failures/errors stem from the unreachable Supabase hostname (`db.tcnifyzhtkhtmxnwkxda.supabase.co` NXDOMAIN) during DB fixture setup/health check; the 7 non-DB tests passed.
4. **Frontend startup (`npm run dev`):** Started cleanly on `http://127.0.0.1:5173`.
5. **Frontend production build (`npm run build`):** Succeeded (`tsc -b && vite build` exited 0 in 11.80s).
6. **Baseline browser audit (Playwright Chromium on `/login` and `/register`):** `0` console errors, `0` failed network requests.

---

## 7. Identified Problems & Gaps vs. Reference UI

### Visual & UX Problems in Existing Frontend
1. **Login Page (`LoginPage.tsx`, `login.css`):**
   - **Text overlap defect:** Observed in baseline screenshot `before_login_doctor.png` and `before_login_patient.png` — the bottom footer (`ORTHOPAEDIC MANAGEMENT SYSTEM · SECURE CLINICAL WORKSPACE`) overlaps the 3rd feature item (`Consultations, investigations and medications`) due to `.lg__copy-variant` using `position: absolute` inside `.lg__copy` without enough vertical reservation.
   - **Patient Login is dark instead of light:** Reference Screen 7 is a bright **light-theme** Patient Login (`#F4F8FC` / `#FFFFFF`) with a running/striding 3D mobility render featuring a glowing orange/red knee, whereas the existing app keeps Patient Login dark.
   - **Basic SVG illustrations instead of 3D medical imagery:** `ClinicalHeroVisual.tsx` and `AnatomyVisual.tsx` render flat geometric vector shapes instead of realistic translucent glowing 3D anatomical renders (`src/assets/medical/`).
   - **Missing reference details on Doctor Login (Screen 1):** Reference shows glowing 3D torso/spine/pelvis/ribcage with orange/amber glowing spine, 4 compact dark feature pills/rows, and a sleek glassmorphic right card (`Welcome back Doctor`, `Sign in to your clinical workspace`, `dr@hospital.org` placeholder, `Forgot password?`, teal `Sign in`, optional disabled/info social buttons or admin-provision note).
2. **Doctor Dashboard (Screen 2):**
   - Hero and metric cards are stacked differently from reference: reference has greeting (`GOOD AFTERNOON, Dr. Anita Rao`), 4 compact metric cards with **miniature bar/line charts** in a 2x2 grid on the left, **large 3D knee joint visual + `Knee Joint` callout card** (`Femur`, `Patella`, `Cartilage`, `Meniscus`, `Tibia`, `3D View ->`) spanning vertically on the right, and a wide glowing **Clinical AI Assistant** panel across the bottom.
   - Existing palette uses `#05080C` / `#080D14` / `#22D3EE` instead of the exact reference palette (`#03070C`, `#070D14`, `#0B141E`, `#101C28`, `#1B2C3B`, `#00D5CF`, `#168BFF`, `#9B6BFF`, `#20D69A`).
3. **Doctor Patient List (Screen 3):**
   - Missing filter tabs (`All`, `Active`, `Follow-up`, `New` with counts), missing `+ Add Patient` button styling, missing compact row density and pagination bar (`< 1 2 3 ... >`), and columns differ slightly (`Patient`, `Age / Gender`, `Condition`, `Last Visit`, `Next Follow-up`, `Status`).
4. **Doctor Patient Details & Timeline (Screen 4):**
   - Existing `PatientSummary` only renders 3 cards (`Last visit`, `Pending follow-ups`, `Documents`), missing the **4th card (`Ongoing Medications`)** and `Next Follow-up` label.
   - Navigation tabs are missing `Overview` and `Appointments` and `Follow-ups` in the horizontal tab strip (Reference has: `Overview`, `Appointments`, `Consultations`, `Follow-ups`, `Investigations`, `Medications`, `Documents`).
   - Clinical Timeline in reference uses a **two-column timeline grid** with clean glowing dots, event title, formatted date, card description, and source tag (`· doctor`, `· system`, `· patient`) — existing timeline is a narrow single-column list.
5. **Doctor Date Details Drawer (Screen 5):**
   - Existing `DateDetailDrawer.tsx` puts the `AI Summarize This Date` button at the **bottom** in a sticky footer and renders the AI summary at the bottom, whereas Reference Screen 5 places **AI Clinical Summary** with its `Generate` button as the **top prominent glowing card** inside the drawer (`18 September 2026 / Clinical activity`), followed by `Visit / Consultation`, `Investigations (N)`, `Medications (N)`, and `Documents (N)` with `Open` + `...` (interpret) buttons.
6. **Document Viewer (Screen 6):**
   - Existing `DocumentViewer.tsx` is a basic `<Modal>` with an `<iframe>` and no thumbnail sidebar, no custom dark toolbar header (`filename`, `Uploaded date · size`, `Download`, `Interpret with AI`, `Close`), no zoom/fit controls, and no inline AI Interpretation results panel.
7. **Patient Dashboard (Screen 8):**
   - Missing the light-theme `Your Focus Area` card (`Right Knee` + Mobility/Strength/Pain Relief/Recovery bullets) integrated into the 3D rehabilitation visual hero, missing the **circular 65%-style Recovery Progress gauge** + milestone stepper (`Assessment -> Treatment -> Rehabilitation -> Recovery`), and missing the calendar-badge style **Upcoming Appointment** card (`02 OCT`, `Orthopaedic follow-up`, `Dr. Anita Rao`, `10:30 AM`, `View details ->`).
8. **Patient Timeline & Patient Date Details (Screens 9 & 10):**
   - Currently there is no dedicated `/patient/timeline` ("My Care Journey") view matching Screen 9 (the timeline is buried inside `PatientDashboardPage` and `PatientProgressPage`!).
   - `PatientDateDrawer.tsx` omits the `AI Summary (For You)` card (which must truthfully note that AI summary requires doctor access or show `Generate` only if supported — see `API_MAPPING.md`), and omits inline `Open` document viewer and `View` medication detail triggers shown in Reference Screen 10.

### Backend / Environment Limitations (No Backend Modification Allowed)
1. **Supabase DB host NXDOMAIN:** `db.tcnifyzhtkhtmxnwkxda.supabase.co` cannot be resolved currently; user needs to restore/update `backend/.env` DB connection for live DB persistence.
2. **AI Provider unconfigured:** `AI_PROVIDER` is not set in `backend/.env`, so `/summarize` and `/interpret` return `503`. Frontend must handle `503` gracefully without fabricating AI text.
3. **Missing Backend Capabilities (Explicitly Documented, Never Fabricated):**
   - No `condition` or `primary_complaint` column on `Patient` (derived from `ConsultationSummary.last_summary` / `chief_complaint` or shown as `—`).
   - No `status` enum on `Patient` (derived strictly from `open_followups` / `pending_investigations` / `documents_on_file`).
   - No Patient-accessible AI date summary endpoint (`POST /api/patients/{id}/timeline/{date}/summarize` returns `403` for patients).
   - No `Messages` / chat endpoint between patient and doctor.
   - No `Forgot password` / password reset endpoint.
   - No OAuth (`Google` / `Microsoft`) endpoints.
   - No server-side `Notifications` feed endpoint.
   - No historical time-series endpoint for dashboard metric sparklines or `"vs last week"` deltas (miniature charts on Screen 2 will visualize real breakdown data returned by `GET /api/dashboard/doctor` & `GET /api/dashboard/doctor/followup-stats` without inventing percentage deltas).
   - No server-side recovery percentage field (Patient Recovery Progress uses real `readiness_score` from `GET /api/consultations/{id}/readiness` and real milestone counts from `GET /api/dashboard/patient` / timeline).

