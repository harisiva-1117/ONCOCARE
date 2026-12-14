# UI_IMPLEMENTATION_PLAN.md — Complete 10-Screen Reference Reconstruction Plan

## 1. Master Reference Mapping (10 Screens)

| # | Reference Screen | Route / State | Theme | Existing Page / Component | Action |
|---|---|---|---|---|---|
| 1 | **Doctor Login** | `/login` (default / `?portal=doctor`) | Dark (`#03070C`) | `src/pages/LoginPage.tsx` | **Complete Redesign** (60/40 split, 3D glowing spine anatomy, 4 feature rows, dark glass card, portal switcher to Patient Login) |
| 2 | **Doctor Dashboard** | `/doctor/dashboard` | Dark (`#03070C`) | `src/pages/doctor/DoctorDashboardPage.tsx`, `DashboardHero.tsx`, `MetricCard.tsx` | **Complete Redesign** (greeting + 2x2 KPI grid with mini charts on left, large 3D knee joint + `Knee Joint` callout card on right, wide glowing `Clinical AI Assistant` bottom panel, real worklists below) |
| 3 | **Doctor Patient List** | `/doctor/patients` | Dark (`#03070C`) | `src/pages/doctor/PatientsListPage.tsx` | **Complete Redesign** (filter pills `All` / `Active` / `Follow-up` / `New` with counts, search, `+ Add Patient`, compact avatar table with `Patient`, `Age / Gender`, `Condition`, `Last Visit`, `Next Follow-up`, `Status`, pagination) |
| 4 | **Doctor Patient Details** | `/doctor/patients/:patientId` | Dark (`#03070C`) | `src/pages/doctor/PatientDetailPage.tsx`, `PatientHeader.tsx`, `PatientSummary.tsx`, `RecordNavigation.tsx`, `ClinicalTimeline.tsx` | **Complete Redesign** (profile header with avatar + joint visual + phone/ID/status, 4 summary cards `Last Visit`, `Next Follow-up`, `Total Documents`, `Ongoing Medications`, 7 tabs `Overview`, `Appointments`, `Consultations`, `Follow-ups`, `Investigations`, `Medications`, `Documents`, 2-column Clinical Timeline) |
| 5 | **Date Details Drawer (Doctor)** | Slide-over drawer on `PatientDetailPage` | Dark (`#070D14` / `#0B141E`) | `src/components/doctor/DateDetailDrawer.tsx` | **Complete Redesign** (Top glowing `AI Clinical Summary` card with `Generate` button, `Visit / Consultation` card with `View`, `Investigations (N)`, `Medications (N)`, `Documents (N)` with `Open` & `...` Interpret, upload zone) |
| 6 | **Document Viewer** | Full-screen dark viewer modal from Drawer/Docs | Dark (`#03070C`) | `src/components/doctor/DocumentViewer.tsx` | **Complete Redesign** (Header with filename, upload date/size, `Download`, `Interpret with AI`, `Close`; Left page-thumbnails rail; Center dark preview canvas with zoom `- / +`, fit-to-screen, page nav; Side AI Interpretation drawer/panel) |
| 7 | **Patient Login** | `/login?portal=patient` (or portal toggle -> light) | Light (`#F4F8FC`) | `src/pages/LoginPage.tsx` | **Complete Redesign** (True light-theme 60/40 split, 3D running/striding mobility visual with highlighted orange/red knee, `Your journey to better mobility.` + 4 bullets, crisp white card `Welcome back Patient`, `Sign in`, `Create an account` link) |
| 8 | **Patient Dashboard** | `/patient/dashboard` | Light (`#F4F8FC`) | `src/pages/patient/PatientDashboardPage.tsx`, `RecoveryProgress.tsx` | **Complete Redesign** (`GOOD MORNING, <Name> / Your recovery journey` hero with 3D rehabilitation visual + `Your Focus Area` card on right, 4 KPI cards `Next Appointment`, `Follow-up Due`, `Medications`, `Documents`, circular `Recovery Progress` gauge + 4-stage milestone stepper, calendar-badge `Upcoming Appointment` panel) |
| 9 | **Patient Timeline** | `/patient/timeline` (and linked from Progress/Dashboard) | Light (`#F4F8FC`) | New `src/pages/patient/PatientTimelinePage.tsx` + `PatientProgressPage.tsx` | **Create & Integrate** (`My Care Journey` title + subtitle, clean vertical timeline with color-coded nodes, patient-friendly descriptions, click any entry/date to open Patient Date Details Drawer) |
| 10 | **Patient Date Details** | Slide-over drawer on Patient Timeline / Dashboard | Light (`#FFFFFF`) | `src/components/patient/PatientDateDrawer.tsx` | **Complete Redesign** (`17 August 2026 / Your records for this date` header, `AI Summary (For You)` / plain-language recap card with honest backend capability note, `What Happened`, `Documents` with `Open` triggering viewer, `Medications` with `View` detail) |

---

## 2. Design System Specification (`src/styles/globals.css` & `design-system`)

### Doctor Portal (Default: DARK)
- Background: `#03070C`
- Sidebar: `#070D14`
- Card: `#0B141E`
- Elevated surface: `#101C28`
- Border: `#1B2C3B`
- Primary (Teal/Cyan): `#00D5CF`
- Blue: `#168BFF`
- Purple: `#9B6BFF`
- Success: `#20D69A`
- Warning: `#F5A623`
- Danger: `#F87171`
- Text: `#F5F8FC`
- Muted: `#91A2B5`

### Patient Portal (Default: LIGHT)
- Background: `#F4F8FC`
- Sidebar & Surface: `#FFFFFF`
- Surface-2: `#F8FBFE`
- Border: `#E2ECF5`
- Primary (Teal): `#087F83`
- Blue: `#168BFF`
- Success: `#17976A`
- Text: `#122033`
- Muted: `#718096`

### Layout Proportions (Matched to Reference)
- Sidebar width: `236px` (`--sidebar-w: 236px`)
- Topbar height: `60px` (`--topbar-h: 60px`)
- Login split: `60%` left visual hero / `40%` right auth panel
- Date Details Drawer width: `min(460px, 100vw)` (or `500px` for comfortable reading while keeping timeline visible behind)
- Typography: `'Inter'`, tight display tracking (`-0.025em`), clear hierarchy (`GOOD AFTERNOON,` uppercase muted eyebrow -> `Dr. Anita Rao` bold `32px` -> `Your clinical workspace` muted subtitle).

---

## 3. Required Medical Visual Assets (`frontend/src/assets/medical/`)

All 6 high-resolution realistic 3D medical renders will be generated via `image-generator` and stored in `frontend/src/assets/medical/`:
1. `doctor-full-body-anatomy.png` — Dark navy/black (`#03070C`) studio 3D translucent human torso & skeletal anatomy with glowing cyan/blue body silhouette and fiery orange/amber illuminated spine & vertebrae (Screen 1).
2. `doctor-spine-visual.png` — Dark (`#03070C`) detailed 3D cervical/lumbar spine & nerve root render with cyan skeletal rim and amber highlight (Patient Details condition variant).
3. `doctor-knee-joint.png` — Dark (`#03070C`) realistic 3D anatomical knee joint (femur, patella, meniscus, tibia) in translucent blue/cyan with glowing orange/red articular inflammation highlight (Screens 2 & 4).
4. `doctor-hip-joint.png` — Dark (`#03070C`) realistic 3D anatomical hip joint (pelvis/acetabulum & femoral head) in translucent cyan with warm amber joint highlight (Patient Details condition variant).
5. `patient-rehabilitation.png` — Bright icy white/sky-blue (`#F4F8FC`) 3D translucent running/striding athletic human figure with glowing cyan body and highlighted warm orange/red knee joint (Screens 7 & 8).
6. `patient-knee-recovery.png` — Bright light-theme (`#F4F8FC`) 3D knee rehabilitation visualization showing smooth articular cartilage & cyan/teal motion arcs (Patient Focus / Progress).

---

## 4. Routing & Navigation Changes (`src/App.tsx` & `AppLayout.tsx`)

- **Doctor Sidebar:**
  - Branding: `ORTHOCARE / Doctor Portal`
  - Top group: `Dashboard` (`/doctor/dashboard`), `Patients` (`/doctor/patients`), `Appointments` (`/doctor/appointments`), `Follow-ups` (`/doctor/followups`)
  - Section `RECORDS`: `Consultations` (`/doctor/consultations`), `Investigations` (`/doctor/investigations`), `Medications` (`/doctor/medications`), `Documents` (`/doctor/documents`)
  - Bottom: `Analytics` (`/doctor/analytics`)
  - Footer: Doctor Avatar + Name + `Orthopaedic Surgeon`
- **Patient Sidebar:**
  - Branding: `ORTHOCARE / Patient Portal`
  - Links: `Dashboard` (`/patient/dashboard`), `My Appointments` (`/patient/appointments`), `My Consultations` (`/patient/consultations`), `My Documents` (`/patient/documents`), `My Progress` (`/patient/progress`), `Care Journey` (`/patient/timeline`), `My Medications` (`/patient/medications`). (Note: `Messages` is not linked to fake UI because no messaging API exists; if shown, or omitted per "Messages, only if supported", we follow "Messages, only if supported" and omit unsupported dead messaging.)
- **Topbar:**
  - Search input (`Search patients by name or phone...` for doctors; `Search...` quick filter for patients)
  - Notification bell popover showing real live alerts from dashboard data (overdue follow-ups / pending investigations for doctor; due follow-ups / upcoming appointment for patient) so the bell is interactive and 100% real, never a dead button!
  - Theme toggle (optional in menu/topbar while defaulting Doctor=Dark, Patient=Light)
  - Avatar + Name + Role + Dropdown (`My profile`, `Toggle theme`, `Sign out`)

---

## 5. Implementation Sequence

1. **Design System & Tokens:** Update `globals.css`, `shell.css`, `layout.css`, `components.css`, `login.css`, `pages.css`, `patient.css`, `timeline.css`, `medical.css` to match reference hex colors, spacing, shadows, borders, and typography.
2. **Generate Medical 3D Assets:** Generate all 6 realistic 3D medical renders in `frontend/src/assets/medical/` and wire `MedicalVisuals.tsx` / `AnatomyVisual.tsx` to render them seamlessly with dark/light blending (`mix-blend-mode` / subtle vignette masks).
3. **Screen 1 & Screen 7 (Dual-Theme Login + Register):** Rebuild `LoginPage.tsx` so Doctor Login is full-screen dark (`#03070C`) with 60/40 split, `doctor-full-body-anatomy.png`, 4 feature rows, and dark card; and switching to Patient Login transitions cleanly to full-screen light (`#F4F8FC`) with `patient-rehabilitation.png`, `Your journey to better mobility.`, 4 bullets, and crisp white login card. Fix overlap defect completely.
4. **Shell (`AppLayout.tsx`):** Match sidebar width (`236px`), icon-badge styling, active pill/glow, topbar search, interactive real-data notification popover, and profile dropdown.
5. **Screen 2 (Doctor Dashboard):** Greeting hero with 2x2 KPI cards (each with icon, real API count, and miniature Recharts bar/area visualization of real breakdown data), large right-side 3D knee joint + `Knee Joint` callout card (`Femur`, `Patella`, `Cartilage`, `Meniscus`, `Tibia`, `3D View ->` modal/focus), wide glowing `Clinical AI Assistant` alert panel, plus live worklists below.
6. **Screen 3 (Doctor Patient List):** Filter tabs (`All`, `Active`, `Follow-up`, `New` with live counts), search, `+ Add Patient`, compact avatar table (`Patient`, `Age / Gender`, `Condition`, `Last Visit`, `Next Follow-up`, `Status`), pagination, row click -> `/doctor/patients/:id`.
7. **Screen 4 (Doctor Patient Details + 2-Column Clinical Timeline):** Patient header card with avatar, demographics, phone, ID, active status, anatomical joint preview; 4 summary cards (`Last Visit`, `Next Follow-up`, `Total Documents`, `Ongoing Medications`); 7-tab `RecordNavigation` (`Overview`, `Appointments`, `Consultations`, `Follow-ups`, `Investigations`, `Medications`, `Documents`); 2-column chronological `ClinicalTimeline` on `Overview` with click-to-open Date Details Drawer.
8. **Screen 5 (Doctor Date Details Drawer):** Rebuild `DateDetailDrawer.tsx` to match Reference Screen 5: glowing top `AI Clinical Summary` card (`Generate` button -> `POST .../summarize`), `Visit / Consultation` card with `View`, `Investigations`, `Medications`, `Documents` (`Open` -> Screen 6 Viewer, `...` -> `POST /api/documents/{id}/interpret`), and inline upload.
9. **Screen 6 (Document Viewer):** Rebuild `DocumentViewer.tsx` as a full-screen dark inspection workspace: top header (`filename`, `Uploaded date · size`, `Download`, `Interpret with AI`, `Close`), left page thumbnails rail, center preview with zoom/fit/page controls, and collapsible AI Interpretation side panel.
10. **Screens 8, 9, 10 (Patient Portal):**
    - Screen 8 (`PatientDashboardPage.tsx`): Light-theme hero with `GOOD MORNING, <Name> / Your recovery journey`, `patient-rehabilitation.png` + `Your Focus Area` card (`Mobility`, `Strength`, `Pain Relief`, `Recovery`), 4 KPI cards (`Next Appointment`, `Follow-up Due`, `Medications`, `Documents`), circular `Recovery Progress` gauge (from real `readiness_score` when available) + 4-stage milestone stepper, and `Upcoming Appointment` card with date badge.
    - Screen 9 (`PatientTimelinePage.tsx`): Dedicated `My Care Journey` route (`/patient/timeline`) with clean vertical timeline, patient-friendly descriptions, and click-to-open `PatientDateDrawer`.
    - Screen 10 (`PatientDateDrawer.tsx`): Light right-side drawer with `AI Summary (For You)` (honest plain-language summary + backend doctor-only AI notice), `What Happened`, `Documents` (`Open` -> DocumentViewer), `Medications` (`View` -> medication details).
11. **Secondary Doctor & Patient Pages:** Ensure Appointments, Follow-ups, Consultations, Investigations, Medications, Documents, Analytics, and Patient Records pages inherit the exact refined dark/light design system and have zero dead buttons.
12. **Visual QA & Build Verification:** Run `npm run typecheck` and `npm run build`, inspect all 10 screens in headless Chromium against the reference image, fix any layout/spacing/color discrepancies, and verify zero console errors.

