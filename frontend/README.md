# Health-a-thon — Frontend

React + TypeScript + Vite client for the Orthopaedic Management System backend.

## Requirements

- Node.js 20 or newer (developed on 24.17)
- The backend running on `http://localhost:8000`

## Getting started

```bash
npm install
cp .env.example .env     # Windows: copy .env.example .env
npm run dev
```

The app is served at http://localhost:5173.

## Configuration

| Variable | Purpose | Default |
| --- | --- | --- |
| `VITE_API_BASE_URL` | Base URL of the backend API | `http://localhost:8000` |

Only variables prefixed with `VITE_` are exposed to the browser. Never put a
database URL, JWT secret or any other server-side secret in this file — anything
here is shipped to the client.

## Scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | Vite dev server with hot reload |
| `npm run build` | Type-check then build to `dist/` |
| `npm run preview` | Serve the production build locally |

## Architecture

```
src/
  api/         one module per backend resource; all calls go through client.ts
  components/
    charts/    Recharts wrappers (area, bar, line, donut)
    layout/    app shell, sidebar, topbar, page header
    ui/        button, card, badge, modal, form fields, tables, feedback states
  context/     AuthContext — session state
  hooks/       useApi (loading/error/retry), useAuth, resource hooks
  pages/       doctor/ and patient/ route components
  routes/      ProtectedRoute, DoctorRoute, PatientRoute
  styles/      globals, layout, components, pages
  types/       api.ts — generated from the backend OpenAPI schema
  utils/       formatters, permissions
```

### Data flow

`client.ts` owns the Axios instance: it reads `VITE_API_BASE_URL`, attaches the
bearer token, and normalises every failure into an `ApiError`. A 401 from any
request clears the stored token and notifies `AuthContext`, which signs the user
out. Components never construct their own Axios client or hard-code a URL.

`useApi` wraps each request with the four states the UI must always handle:
loading, error, empty and ready.

### Type safety

`src/types/api.ts` is derived from the backend's live `/openapi.json`, so field
names and nullability match the service exactly. Two endpoints
(`/api/dashboard/doctor` and `/api/dashboard/patient`) are untyped dictionaries
in the OpenAPI schema; their shapes were probed against the running service and
are declared manually with a note saying so.

Update the types when the backend contract changes — do not add fields the API
does not return.

## Clicking a date in the Clinical Timeline

`pages/doctor/PatientDetailPage.tsx` renders the timeline exactly as before; the only
change is that each entry is a `<button>` carrying its date. Clicking it opens
`components/doctor/DateDetailDrawer.tsx`, which fetches
`GET /api/patients/{id}/timeline/{date}` and shows:

- real per-category counts for that day, from the API rather than hard-coded;
- consultations, appointments, investigations, medications and follow-ups for that date;
- every document dated that day, including ones the patient uploaded;
- an upload control that files a new file against the selected date (and links it to
  that day's consultation when there is one);
- an AI summary button for the whole date, and a separate **Interpret** action per
  document.

The timeline's existing classes, spacing and typography are untouched — `.timeline__hit`
only resets the button defaults and adds the hover/focus affordance and a chevron.

Documents open in `components/doctor/DocumentViewer.tsx`. It fetches the bytes through
the shared Axios client (`fetchDocumentBlob`) so the bearer token is attached, then
previews them from an object URL and revokes it on close. An `<iframe src>` pointed at a
plain URL would not carry the token, and the backend deliberately exposes no storage path.

AI states are all handled: a staged progress list while summarising, a real error when
the server has no provider configured (503) or the provider failed (502), and the
returned disclaimer is rendered verbatim. The UI never fabricates a summary.

## Authorisation

The backend is the security authority. The frontend role guards in
`routes/ProtectedRoute.tsx` and the helpers in `utils/permissions.ts` only
decide what to render and prevent pointless requests; the API independently
refuses unauthorised access with 403.

There is no logout endpoint. Signing out clears the stored token locally.

## Conventions

- No CSS framework. All styling lives in `src/styles/`, using the custom
  properties defined in `globals.css`.
- Accessible by default: labelled form fields with wired `aria-describedby`,
  keyboard-dismissible modals, visible focus rings, a skip link, and
  `prefers-reduced-motion` support.
- Responsive down to 360px; the sidebar becomes a drawer below 900px.

## Verifying against the backend

With the backend running:

```bash
npm run build
```

Then sign in with an account from the backend's `seed_demo_data.py` output.