# API_MAPPING.md — Complete Backend API Contract & Screen Mapping

All endpoints are verified directly against `backend/app/routers/*.py` and live `GET /openapi.json` (`36` paths under prefix `/api` plus `/health`). **No endpoints or fields have been invented.**

---

## 1. Authentication (`/api/auth`)

| Method | Path | Auth | Request | Response | Error Codes |
|---|---|---|---|---|---|
| `POST` | `/api/auth/login` | Public | `LoginRequest { email, password }` | `Token { access_token, token_type, expires_in, user: AuthUser }` | `401`, `403`, `422` |
| `POST` | `/api/auth/register` | Public (patient only) | `UserCreate { name, email, password, role="patient", date_of_birth?, gender?, phone?, address? }` | `201 Token` | `403` (if role != patient), `409` (duplicate email), `422` |
| `GET` | `/api/auth/me` | Bearer JWT | — | `UserRead { id, name, email, role, is_active, created_at, patient_id }` | `401`, `403` |

---

## 2. Dashboard (`/api/dashboard`)

| Method | Path | Auth | Response Fields |
|---|---|---|---|
| `GET` | `/api/dashboard/doctor` | Doctor | `generated_at`, `total_patients`, `pending_followups`, `missed_followups`, `completed_followups`, `cancelled_followups`, `high_priority_followups`, `overdue_followups`, `pending_investigations`, `todays_appointments`, `scheduled_appointments_upcoming`, `total_documents`, `recent_patients[]`, `patients_requiring_attention[]`, `todays_appointment_list[]`, `pending_followup_list[]`, `missed_followup_list[]`, `window_days` |
| `GET` | `/api/dashboard/doctor/followup-stats` | Doctor | `FollowupStats { total, pending, missed, completed, cancelled, high_priority, overdue }` |
| `GET` | `/api/dashboard/patient` | Patient | `generated_at`, `patient`, `next_appointment`, `upcoming_appointments[]`, `pending_followups[]`, `pending_investigations[]`, `recent_documents[]`, `recent_care_events[]`, `counts { total_appointments, total_consultations, total_documents, active_medications, missed_followups, completed_followups }` |

---

## 3. Patients & Timeline & Date Context (`/api/patients`)

| Method | Path | Auth | Query / Body | Response |
|---|---|---|---|---|
| `GET` | `/api/patients` | Any (Doctor: assigned only; Patient: self) | `?search=&skip=0&limit=50` (max 200) | `PatientRead[] { id, user_id, patient_code, name, email, age, date_of_birth, gender, phone, address, blood_group, created_at, updated_at }` |
| `POST` | `/api/patients` | Doctor | `PatientCreate { name?, email?, password?, patient_code?, date_of_birth?, gender?, phone?, address?, blood_group?, assigned_doctor_id? }` | `201 PatientRead` |
| `GET` | `/api/patients/{patient_id}` | Assigned Doctor or Self | — | `PatientRead` (`403`, `404`) |
| `PUT` | `/api/patients/{patient_id}` | Assigned Doctor or Self (contact fields only) | `PatientUpdate { name?, phone?, address?, date_of_birth?, gender?, blood_group?, email? }` | `PatientRead` (`403`, `404`) |
| `GET` | `/api/patients/{patient_id}/timeline` | Assigned Doctor or Self | `?limit=` (1..500) | `TimelineResponse { patient_id, patient_code, patient_name, count, events: TimelineItem[] { date, type, title, description, source, reference_id } }` |
| `GET` | `/api/patients/{patient_id}/timeline/{event_date}` | Assigned Doctor or Self | `event_date` (`YYYY-MM-DD`) | `DateContext { date, patient_id, patient_code, patient_name, counts, events[], consultations[], appointments[], investigations[], medications[], followups[], documents[], previous_event_date, has_doctor_note, generated_at }` |
| `POST` | `/api/patients/{patient_id}/timeline/{event_date}/summarize` | **Doctor only** | `DateSummaryRequest { include_documents=true, include_previous_context=true, note? }` | `DateSummary { date, patient_name, visit_summary, key_findings[], investigations[], medications[], follow_up[], documents_reviewed[], missing_information[], comparison_with_previous, generated_by, disclaimer }` (`503` if AI disabled, `502` on provider error) |

---

## 4. Appointments (`/api/appointments`)

| Method | Path | Auth | Query / Body | Response |
|---|---|---|---|---|
| `GET` | `/api/appointments` | Doctor (own) or Patient (self) | `?patient_id=&status=&appointment_type=&from_date=&to_date=&skip=0&limit=50` | `AppointmentRead[] { id, patient_id, doctor_id, appointment_date, appointment_type, status, reason, location, notes, patient_code, patient_name, doctor_name, created_at, updated_at, is_today }` |
| `POST` | `/api/appointments` | Doctor | `AppointmentCreate` | `201 AppointmentRead` |
| `GET` | `/api/appointments/{appointment_id}` | Owning Doctor or Self | — | `AppointmentRead` |
| `PUT` | `/api/appointments/{appointment_id}` | Owning Doctor or Self (patients: `status=cancelled` & `notes` only) | `AppointmentUpdate` | `AppointmentRead` |
| `PATCH` | `/api/appointments/{appointment_id}/status` | Owning Doctor or Self (cancel only) | `AppointmentStatusUpdate { status, notes? }` | `AppointmentRead` |

---

## 5. Follow-ups (`/api/followups`)

| Method | Path | Auth | Query / Body | Response |
|---|---|---|---|---|
| `GET` | `/api/followups/pending` | Any (scoped) | — | `FollowupRead[]` |
| `GET` | `/api/followups/missed` | Any (scoped) | — | `FollowupRead[]` |
| `GET` | `/api/followups/stats` | Any (scoped) | — | `FollowupStats` |
| `GET` | `/api/followups` | Any (scoped) | `?patient_id=&status=&priority=&due_from=&due_to=&search=&skip=0&limit=50` | `FollowupRead[]` |
| `POST` | `/api/followups` | Doctor | `FollowupCreate` | `201 FollowupRead` |
| `GET` | `/api/followups/{followup_id}` | Owning Doctor or Self | — | `FollowupRead` |
| `PUT` | `/api/followups/{followup_id}` | Owning Doctor | `FollowupUpdate` | `FollowupRead` |
| `DELETE` | `/api/followups/{followup_id}` | Owning Doctor | — | `204 No Content` |

---

## 6. Consultations & Readiness (`/api/consultations`)

| Method | Path | Auth | Query / Body | Response |
|---|---|---|---|---|
| `GET` | `/api/consultations/{patient_id}/readiness` | Assigned Doctor or Self | — | `ConsultationReadiness { patient_id, patient_code, patient_name, patient_summary, readiness_score, ready_for_consultation, last_consultation_date, next_appointment, key_changes_since_last_visit[], recent_investigations[], medication_history[], pending_investigations[], pending_followups[], previous_consultations[], missing_information[], documents[], upcoming_appointments[], timeline[], generated_at }` |
| `GET` | `/api/consultations/{patient_id}/timeline` | Assigned Doctor or Self | `?limit=` | `TimelineResponse` |
| `GET` | `/api/consultations/{patient_id}/summary` | Assigned Doctor or Self | — | `ConsultationSummary { patient_id, patient_code, patient_name, total_consultations, last_consultation_date, last_consultation_doctor, last_summary, last_key_changes, last_pending_actions, last_missing_information, next_appointment, active_medications, pending_investigations, open_followups, documents_on_file, readiness_score, generated_at }` |
| `GET` | `/api/consultations` | Any (scoped) | `?patient_id=&skip=0&limit=50` | `ConsultationRead[]` |
| `POST` | `/api/consultations` | Doctor | `ConsultationCreate` | `201 ConsultationRead` |
| `GET` | `/api/consultations/{consultation_id}` | Owning Doctor or Self | — | `ConsultationRead` |
| `PUT` | `/api/consultations/{consultation_id}` | Owning Doctor | `ConsultationUpdate` | `ConsultationRead` |
| `DELETE` | `/api/consultations/{consultation_id}` | Owning Doctor | — | `204 No Content` |

---

## 7. Investigations (`/api/investigations`)

| Method | Path | Auth | Query / Body | Response |
|---|---|---|---|---|
| `GET` | `/api/investigations` | Any (scoped) | `?patient_id=&status=&skip=0&limit=50` | `InvestigationRead[] { id, patient_id, name, category, investigation_date, result_summary, status, notes, ordered_by, created_at, updated_at, patient_code, patient_name }` |
| `POST` | `/api/investigations` | Doctor | `InvestigationCreate` | `201 InvestigationRead` |
| `GET` | `/api/investigations/{investigation_id}` | Assigned Doctor or Self | — | `InvestigationRead` |
| `PUT` | `/api/investigations/{investigation_id}` | Doctor | `InvestigationUpdate` | `InvestigationRead` |

---

## 8. Medications (`/api/medications`)

| Method | Path | Auth | Query / Body | Response |
|---|---|---|---|---|
| `GET` | `/api/medications` | Any (scoped) | `?patient_id=&status=&active_only=false&skip=0&limit=50` | `MedicationRead[] { id, patient_id, name, dosage, frequency, route, start_date, end_date, status, notes, prescribed_by, created_at, updated_at, patient_code, patient_name }` |
| `POST` | `/api/medications` | Doctor | `MedicationCreate` | `201 MedicationRead` |
| `GET` | `/api/medications/{medication_id}` | Assigned Doctor or Self | — | `MedicationRead` |
| `PUT` | `/api/medications/{medication_id}` | Doctor | `MedicationUpdate` | `MedicationRead` |

---

## 9. Documents (`/api/documents`)

| Method | Path | Auth | Query / Body | Response |
|---|---|---|---|---|
| `POST` | `/api/documents/upload` | Doctor | `multipart/form-data`: `patient_id`, `document_type`, `description?`, `document_date?`, `consultation_id?`, `file` | `201 DocumentRead` |
| `POST` | `/api/documents/metadata` | Assigned Doctor or Self | `DocumentCreate` | `201 DocumentRead` |
| `GET` | `/api/documents/patient/{patient_id}` | Assigned Doctor or Self | `?skip=0&limit=100` | `DocumentRead[]` |
| `GET` | `/api/documents/{document_id}` | Assigned Doctor or Self | — | `DocumentRead` |
| `PUT` | `/api/documents/{document_id}` | Assigned Doctor | `DocumentUpdate` | `DocumentRead` |
| `GET` | `/api/documents/{document_id}/content` | Assigned Doctor or Self | `?download=false` | Binary stream (`Content-Disposition: inline\|attachment`, `Cache-Control: private, no-store`) |
| `POST` | `/api/documents/{document_id}/interpret` | **Doctor only** | `DocumentInterpretationRequest { question? }` | `DocumentInterpretation { document_id, file_name, document_type, reported_findings, reported_impression, key_information[], not_stated[], source_pages[], generated_by, disclaimer }` (`422` if no text extracted, `503` if AI disabled) |
| `POST` | `/api/documents/{document_id}/ocr` | Doctor | — | `DocumentRead` |
| `DELETE` | `/api/documents/{document_id}` | Assigned Doctor or Uploader Patient | — | `204 No Content` |

---

## 10. System (`/health`)

| Method | Path | Auth | Response |
|---|---|---|---|
| `GET` | `/health` | Public | `200 { status: "healthy", database: "connected", version, environment }` or `503 { status: "degraded", database: "unavailable", ... }` |

---

## 11. Screen-to-API Mapping & Missing Capabilities

| Reference Screen | Primary APIs Used | Missing Backend Capabilities (Explicitly Handled Without Fabrication) |
|---|---|---|
| **1. Doctor Login** | `POST /api/auth/login`, `GET /api/auth/me` | No password-reset endpoint; no Google/Microsoft OAuth endpoints (show honest info notice when clicked / omit live OAuth claim). |
| **2. Doctor Dashboard** | `GET /api/dashboard/doctor`, `GET /api/dashboard/doctor/followup-stats` | No historical time-series or `% vs last month/week` endpoints; no live notifications feed endpoint (bell shows real overdue/pending alerts derived from dashboard data). |
| **3. Doctor Patient List** | `GET /api/patients`, `GET /api/consultations/{id}/summary` (bounded per page), `POST /api/patients` | No discrete `condition` or `status` field on `PatientRead`, and no server-side status-filter/total-count on `GET /api/patients`. Derived client-side from `ConsultationSummary` (`last_summary`, `last_consultation_date`, `next_appointment`, `open_followups`, `pending_investigations`, `documents_on_file`). |
| **4. Doctor Patient Details** | `GET /api/patients/{id}`, `GET /api/patients/{id}/timeline`, `GET /api/appointments`, `GET /api/consultations`, `GET /api/followups`, `GET /api/investigations`, `GET /api/medications`, `GET /api/documents/patient/{id}` | No discrete `condition` field on `PatientRead` (derived from latest consultation/timeline chief complaint or omitted cleanly). |
| **5. Doctor Date Details Drawer** | `GET /api/patients/{id}/timeline/{date}`, `POST /api/patients/{id}/timeline/{date}/summarize`, `POST /api/documents/upload`, `POST /api/documents/{id}/interpret` | Requires server-side `AI_PROVIDER` for `/summarize` (`503` handled cleanly with explicit explanation). |
| **6. Document Viewer** | `GET /api/documents/{id}/content`, `GET /api/documents/{id}/content?download=true`, `POST /api/documents/{id}/interpret` | PDF page thumbnails: rendered client-side when browser/canvas supports it or via clean page navigator; AI interpretation requires `AI_PROVIDER` + extracted text (`503`/`422` handled cleanly). |
| **7. Patient Login** | `POST /api/auth/login`, `GET /api/auth/me`, `POST /api/auth/register` | No password-reset endpoint (shows admin/clinic contact note). |
| **8. Patient Dashboard** | `GET /api/dashboard/patient`, `GET /api/consultations/{id}/readiness` | No `Messages` backend endpoint (route/nav omitted or clearly marked unsupported; never fabricated). No clinical recovery percentage field — uses real `readiness_score` and real milestone completion counts. |
| **9. Patient Timeline** | `GET /api/patients/{id}/timeline` (via `user.patient_id`) | None — full timeline endpoint works for authenticated patient. |
| **10. Patient Date Details** | `GET /api/patients/{id}/timeline/{date}`, `GET /api/documents/{id}/content`, `GET /api/medications` | `POST .../summarize` is doctor-only (`403` for patients). Patient drawer provides a deterministic plain-language recap ("What Happened") built strictly from the date's fetched records and states plainly that AI clinical summary is clinician-only. |

