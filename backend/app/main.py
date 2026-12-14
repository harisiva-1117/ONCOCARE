"""HealthCare Continuity Platform - FastAPI application entry point."""

from __future__ import annotations

import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request, status
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy.exc import SQLAlchemyError
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.core.config import settings
from app.core.database import check_database_connection, engine
from app.routers import (
    appointments,
    auth,
    consultations,
    dashboard,
    documents,
    followups,
    investigations,
    medications,
    patients,
)

logging.basicConfig(
    level=getattr(logging, settings.LOG_LEVEL.upper(), logging.INFO),
    format="%(asctime)s | %(levelname)-8s | %(name)s | %(message)s",
)
logger = logging.getLogger("app")

API_DESCRIPTION = """
**HealthCare Continuity Platform** - care-coordination backend for a continuity of
care MVP.

### Roles
* **doctor** - sees only the patients assigned to them; manages follow-up actions,
  consultations, investigations and medications.
* **patient** - sees only their own profile, appointments, documents and timeline.

### Authentication
Call `POST /api/auth/login` and send the returned token as
`Authorization: Bearer <access_token>`.

This backend performs **care coordination only** - it does not diagnose, triage or
predict clinical risk.
"""

TAGS_METADATA = [
    {"name": "Authentication", "description": "Registration, login and current user."},
    {"name": "Patients", "description": "Patient profiles and the journey timeline."},
    {"name": "Appointments", "description": "Doctor-patient appointments."},
    {"name": "Follow-ups", "description": "Follow-up actions (Use Case 01)."},
    {
        "name": "Consultations",
        "description": "Consultation records and consultation readiness (Use Case 02).",
    },
    {"name": "Investigations", "description": "Labs, imaging and other investigations."},
    {"name": "Medications", "description": "Prescribed and current medications."},
    {"name": "Documents", "description": "Document metadata, uploads and OCR hook."},
    {"name": "Dashboard", "description": "Doctor and patient dashboard aggregates."},
    {"name": "System", "description": "Health check and service metadata."},
]

@asynccontextmanager
async def lifespan(app: FastAPI):
    """Startup/shutdown hooks (replaces the deprecated on_event handlers)."""
    db_ok = check_database_connection()
    logger.info(
        "%s v%s starting | environment=%s | database=%s (%s)",
        settings.APP_NAME,
        settings.APP_VERSION,
        settings.ENVIRONMENT,
        "connected" if db_ok else "unavailable",
        settings.database_url_safe,
    )
    logger.info("API docs: /docs | ReDoc: /redoc | health: /health and /api/health")
    yield
    engine.dispose()
    logger.info("Database connection pool disposed, application shut down cleanly")


app = FastAPI(
    title=settings.APP_NAME,
    version=settings.APP_VERSION,
    description=API_DESCRIPTION,
    openapi_tags=TAGS_METADATA,
    docs_url="/docs",
    redoc_url="/redoc",
    openapi_url="/openapi.json",
    lifespan=lifespan,
    contact={"name": "HealthCare Continuity Platform"},
    license_info={"name": "MIT"},
)

# --------------------------------------------------------------------- CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["Content-Disposition"],
)

# ------------------------------------------------------------ error handling
ERROR_RESPONSES = {
    400: {"description": "Bad request"},
    401: {"description": "Missing or invalid access token"},
    403: {"description": "Authenticated but not allowed to access this resource"},
    404: {"description": "Resource not found"},
    422: {"description": "Request validation error"},
    500: {"description": "Internal server error"},
}


@app.exception_handler(StarletteHTTPException)
async def http_exception_handler(request: Request, exc: StarletteHTTPException) -> JSONResponse:
    """Ensure every error uses the `{"detail": "..."}` shape."""
    return JSONResponse(
        status_code=exc.status_code,
        content={"detail": exc.detail},
        headers=getattr(exc, "headers", None),
    )


@app.exception_handler(RequestValidationError)
async def validation_exception_handler(
    request: Request, exc: RequestValidationError
) -> JSONResponse:
    """Validation failures keep the standard 422 shape but with a readable summary."""
    errors = exc.errors()
    first = errors[0] if errors else {}
    location = ".".join(str(part) for part in first.get("loc", []) if part != "body")
    message = first.get("msg", "Invalid request payload")
    detail = f"{location}: {message}" if location else message
    return JSONResponse(
        status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
        content={"detail": detail, "errors": _jsonable_errors(errors)},
    )


@app.exception_handler(SQLAlchemyError)
async def sqlalchemy_exception_handler(request: Request, exc: SQLAlchemyError) -> JSONResponse:
    """Never leak SQL, credentials or connection strings to the client."""
    logger.error("Database error while handling %s: %s", request.url.path, type(exc).__name__)
    return JSONResponse(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        content={"detail": "A database error occurred. Please try again."},
    )


@app.exception_handler(Exception)
async def unhandled_exception_handler(request: Request, exc: Exception) -> JSONResponse:
    logger.error("Unhandled error on %s: %s", request.url.path, type(exc).__name__)
    return JSONResponse(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        content={"detail": "Internal server error"},
    )


def _jsonable_errors(errors: list[dict]) -> list[dict]:
    """Strip non-serialisable objects (e.g. exception instances) from errors."""
    clean = []
    for err in errors:
        item = {k: v for k, v in err.items() if k != "ctx"}
        if "ctx" in err:
            item["ctx"] = {k: str(v) for k, v in (err["ctx"] or {}).items()}
        clean.append(item)
    return clean


# ------------------------------------------------------------------- routers
app.include_router(auth.router, prefix=settings.API_V1_PREFIX)
app.include_router(patients.router, prefix=settings.API_V1_PREFIX)
app.include_router(appointments.router, prefix=settings.API_V1_PREFIX)
app.include_router(followups.router, prefix=settings.API_V1_PREFIX)
app.include_router(consultations.router, prefix=settings.API_V1_PREFIX)
app.include_router(investigations.router, prefix=settings.API_V1_PREFIX)
app.include_router(medications.router, prefix=settings.API_V1_PREFIX)
app.include_router(documents.router, prefix=settings.API_V1_PREFIX)
app.include_router(dashboard.router, prefix=settings.API_V1_PREFIX)


# ------------------------------------------------------------------- system
# Behind the Vercel services rewrite `/api/*` reaches this app unchanged, so the
# public health check is `/api/health`. `/health` stays available for local dev
# and for platforms that proxy the backend without an `/api` prefix.
@app.get(
    "/api/health",
    tags=["System"],
    summary="Liveness + real database connectivity check",
    include_in_schema=False,
    responses={500: ERROR_RESPONSES[500]},
)
@app.get(
    "/health",
    tags=["System"],
    summary="Liveness + real database connectivity check",
    responses={500: ERROR_RESPONSES[500]},
)
def health() -> JSONResponse:
    database_ok = check_database_connection()
    payload = {
        "status": "healthy" if database_ok else "degraded",
        "database": "connected" if database_ok else "unavailable",
        "version": settings.APP_VERSION,
        "environment": settings.ENVIRONMENT,
    }
    return JSONResponse(
        status_code=(
            status.HTTP_200_OK if database_ok else status.HTTP_503_SERVICE_UNAVAILABLE
        ),
        content=payload,
    )


@app.get("/", tags=["System"], summary="Service banner", include_in_schema=False)
def root() -> dict:
    return {
        "service": settings.APP_NAME,
        "version": settings.APP_VERSION,
        "docs": "/docs",
        "redoc": "/redoc",
        "health": "/health",
        "api_prefix": settings.API_V1_PREFIX,
    }