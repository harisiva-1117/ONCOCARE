# Deploying ORTHOCARE on Vercel (single project, two services)

This project deploys as **one Vercel project** using
[Vercel Services](https://vercel.com/docs/services):

| Service | Root | Framework | Public route |
| --- | --- | --- | --- |
| `frontend` | `frontend/` | `vite` (React + TypeScript) | `/*` (default) |
| `backend` | `backend/` | `fastapi` (Python 3.12) | `/api/*` |

The database and document storage stay in **Supabase**; Vercel only runs the two
application services.

```
Browser
  │
  ├── /            -> frontend service (Vite static build + SPA fallback)
  └── /api/*       -> backend service (FastAPI, existing /api routers)
                          │
                          ├── Supabase PostgreSQL (Supavisor pooler, port 6543)
                          └── Supabase Storage (private bucket)
```

---

## 1. One-time Vercel project settings

1. Import the GitHub repository as a **new Vercel project**. Leave the project
   root as the repository root (the folder containing `vercel.json`).
2. Open **Settings → Build and Deployment** and set **Framework Preset =
   Services**. A project builds as services only when this setting is selected
   **and** `vercel.json` contains a `services` block.
3. Do not add a Root Directory override. `vercel.json` defines each service
   root (`frontend/`, `backend/`).
4. No build command, output directory, or install command is needed at the
   project level; each service keeps its own defaults:
   - frontend: `npm run build` → `dist/`
   - backend: FastAPI entrypoint at `backend/app/main.py` (`app` instance)

> Vercel Services is in **Beta** and available on all plans. If the Services
> preset is not visible in your team, stop here and confirm availability before
> changing the architecture.

### Routing

`vercel.json` exposes the two services with ordered rewrites:

- `/api/(.*)` → `backend` (the service receives the path unchanged, so the
  existing `/api/...` FastAPI routers match directly)
- `/(.*)` → `frontend` (catch-all, so the frontend stays the public default)

The frontend service itself rewrites deep links to `/index.html` so React
Router URLs such as `/doctor/patients/<id>` work on refresh. Static files are
served from the filesystem before that rewrite applies.

`/api/health` is the public health check. `/health` also exists for local
development, but Vercel routes `/health` to the frontend.

---

## 2. Environment variables in Vercel

Set these under **Settings → Environment Variables** for Production (and
Preview if you want preview deployments to work). Values are never committed.

### Backend-only (do not prefix with `VITE_`)

| Variable | Required | Value |
| --- | --- | --- |
| `DATABASE_URL` | **Yes** | Supavisor pooler URL, see §3 |
| `JWT_SECRET_KEY` | **Yes** | Existing long random signing secret |
| `JWT_ALGORITHM` | No | `HS256` (default) |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | No | `60` (default) |
| `ENVIRONMENT` | Yes | `production` |
| `DEBUG` | No | `false` |
| `CORS_ORIGINS` | Yes | `https://<your-project>.vercel.app` (the real frontend origin) |
| `STORAGE_BACKEND` | **Yes** | `supabase` |
| `SUPABASE_URL` | **Yes** | `https://<project-ref>.supabase.co` |
| `SUPABASE_SECRET_KEY` | **Yes** | Supabase **secret / service-role** key (server only) |
| `SUPABASE_STORAGE_BUCKET` | No | `patient-documents` (default) |
| `MAX_UPLOAD_SIZE_MB` | No | `4` on Vercel (see the upload limit note below) |
| `LOG_LEVEL` | No | `INFO` |
| `AI_PROVIDER` | No | Empty disables AI endpoints (they return 503) |
| `AI_BASE_URL`, `AI_API_KEY`, `AI_MODEL` | No | Only for the optional AI feature |

The backend pins Python **3.12** through `backend/.python-version` and Vercel's
FastAPI preset auto-detects the existing `app` instance in
`backend/app/main.py`. `vercel.json` raises that function's `maxDuration` to 60
seconds. No second FastAPI app or Uvicorn process is added; Vercel invokes the
ASGI app directly.

`SUPABASE_PUBLISHABLE_KEY` is optional for the backend and is **not** needed by
the browser; this app never calls Supabase directly.

Do **not** add `DB_HOST`, `DB_PASSWORD`, `JWT_SECRET_KEY`, `SUPABASE_SECRET_KEY`
or `DATABASE_URL` with a `VITE_` prefix. Anything prefixed with `VITE_` is
compiled into the public JavaScript bundle.

### Frontend (public)

| Variable | Required | Value |
| --- | --- | --- |
| `VITE_API_BASE_URL` | No | Leave unset/empty. The app uses same-origin `/api/...`. |

`frontend/.env.production` is committed with an empty `VITE_API_BASE_URL`, so a
developer's local `frontend/.env` (which may contain
`http://localhost:8000`) can never leak into a production build. The built
bundle calls only relative `/api/...` URLs.

Only set `VITE_API_BASE_URL` if the API is ever hosted on a different origin,
for example `https://api.example.com` (the `/api` prefix is added by the code).
Never put a secret in a `VITE_` variable.

---

## 3. Supabase PostgreSQL connection for Vercel

Vercel Functions use IPv4 egress; the direct Supabase database host
(`db.<ref>.supabase.co`) is **IPv6-only**, so the direct URL will time out from
Vercel. Use the **Supavisor transaction pooler**:

```
postgresql://postgres.<project-ref>:<password>@aws-1-<region>.pooler.supabase.com:6543/postgres?sslmode=require
```

- Find the exact host/user in **Supabase → Project Settings → Database →
  Connection string → Connection pooling**. Use **Transaction** mode (port
  `6543`) for serverless.
- Keep `sslmode=require`.
- Percent-encode reserved characters in the password (`@` → `%40`, `:` →
  `%3A`, `/` → `%2F`, `#` → `%23`).
- The backend detects `VERCEL` automatically and switches SQLAlchemy to
  `NullPool`, so each invocation opens and closes one connection instead of
  keeping a private pool. Supavisor performs the actual pooling.
- Do **not** run `alembic upgrade head` during startup or from a Vercel
  function. Migrations are a manual, reviewed operation.

Local development can keep using the direct host or the pooler; no code change
is needed.

---

## 4. Supabase Storage (private patient documents)

Vercel's filesystem is ephemeral and read-only outside `/tmp`, so local disk
storage cannot hold uploaded documents in production. The backend already
supports Supabase Storage (`app/services/document_service.py`), so this is a
configuration change only:

1. Create a **private** bucket (default name `patient-documents`). The backend
   creates it on first upload if the secret key allows it, but creating it in
   the dashboard is recommended.
2. Set `STORAGE_BACKEND=supabase`, `SUPABASE_URL`, `SUPABASE_SECRET_KEY`,
   `SUPABASE_STORAGE_BUCKET`.
3. Do **not** make the bucket public and do not add public object URLs to the
   app. Downloads continue to stream through
   `GET /api/documents/{id}/content`, which re-checks JWT + patient ownership
   on every request.
4. Existing document rows stored with `storage_provider='local'` will not have
   their bytes on Vercel. Migrate those objects to the bucket (and update the
   path/provider) before relying on old documents in production. The current
   `documents` table is empty, so there is nothing to migrate today.

If storage is misconfigured on Vercel, uploads fail with **503** and a clear
message instead of writing a file that disappears after the cold start.

### Vercel request and response limits

Vercel Functions accept request bodies up to **4.5 MB** by default, and their
non-streamed responses are also limited to **4.5 MB**. A document is uploaded
through `/api/documents/upload` and downloaded through
`/api/documents/{id}/content`, so a single file must stay below that limit:

- Set `MAX_UPLOAD_SIZE_MB=4` in Vercel so the backend returns its own readable
  `413` for oversized files.
- Do not raise it to 10 on Vercel: the platform would reject the request before
  FastAPI can respond with a useful error.
- Larger files would need a different design (browser uploads directly to
  Supabase Storage with a short-lived signed upload URL, plus streamed
  downloads). That is **not implemented** today.

Local development is unaffected and can keep `MAX_UPLOAD_SIZE_MB=10`.

---

## 5. Security notes

- The browser only talks to the same-origin `/api/*`; it never receives a
  database URL, JWT secret or Supabase secret key.
- CORS is an explicit allow-list (`CORS_ORIGINS`), never `*`, and
  `allow_credentials=True` stays on. Same-origin production traffic does not
  need CORS, but the setting keeps a split-origin deployment possible.
- The document endpoint adds `Cache-Control: private, no-store`; do not put a
  shared CDN cache in front of `/api/*`.
- Supabase RLS is enabled on all application tables with no anon/authenticated
  grants, so the publishable key cannot read patient data via PostgREST.
- Keep `DEBUG=false` and `LOG_LEVEL=INFO` in production. The backend masks the
  database password in its startup log.

---

## 6. Testing before/after deployment

Local checks (no production writes):

```bash
# backend - use a disposable/local database, never the production URL
cd backend
python -m compileall -q app
python -c "from app.main import app; print(len(app.openapi()['paths']))"
alembic upgrade head          # only on the disposable test database
pytest -q

# frontend
cd frontend
npm run build
```

Verified on this machine:

- `npm run build` succeeds and the bundle contains no `http://localhost:8000`.
- The FastAPI app imports, exposes 36 documented paths, `/api/health` returns
  `200` with `"database": "connected"`, and unauthenticated `/api/auth/me`
  returns `401`.
- The full backend suite passes **96 / 96** against a disposable local
  PostgreSQL 18 database (`alembic upgrade head`, then pytest). The production
  Supabase database was not written to.
- With `VERCEL=1` simulated, SQLAlchemy reports `NullPool`, and
  `STORAGE_BACKEND=supabase` without keys raises the intended `503` guard
  instead of falling back to disk.
- `vercel.json` parses and its structure was checked against Vercel's published
  JSON schema (`services`, service-level `functions`, and
  `destination: { "service": ... }` rewrites).

`vercel build` was **not** run: the Vercel CLI is not installed in this
environment. First-deployment validation is therefore still required on Vercel.

After the first Vercel deployment:

1. `GET https://<project>.vercel.app/api/health` → `200` with
   `"database": "connected"`.
2. `GET https://<project>.vercel.app/` → the React login page.
3. Doctor and patient login, dashboard, patient list/detail, timeline and
   date drawer.
4. Upload one small PDF as a doctor, confirm it appears and opens in the
   viewer (this proves Supabase Storage + the authenticated streaming
   endpoint), then delete it.
5. Confirm an unauthenticated `GET /api/patients/...` returns `401`, and a
   patient cannot read another patient's record (`403`).

Do not seed demo data or run migrations against production to test the
deployment.
