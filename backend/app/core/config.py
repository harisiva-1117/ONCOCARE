"""Application configuration loaded from environment variables / `.env`.

All secrets (database password, JWT secret, Supabase keys) are read from the
environment only. Nothing sensitive is hard-coded in this module.
"""

from __future__ import annotations

from functools import lru_cache
from pathlib import Path
from typing import List
from urllib.parse import quote_plus

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy.engine import URL

# backend/app/core/config.py -> backend/
BASE_DIR: Path = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    """Runtime settings for the HealthCare Continuity Platform backend."""

    model_config = SettingsConfigDict(
        env_file=str(BASE_DIR / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    # ------------------------------------------------------------------ app
    APP_NAME: str = "HealthCare Continuity Platform API"
    APP_VERSION: str = "1.0.0"
    ENVIRONMENT: str = "development"
    DEBUG: bool = False
    API_V1_PREFIX: str = "/api"

    # -------------------------------------------------------------- database
    DB_HOST: str = Field(..., description="PostgreSQL host (Supabase direct connection)")
    DB_PORT: int = 5432
    DB_NAME: str = "postgres"
    DB_USER: str = "postgres"
    DB_PASSWORD: str = Field(..., description="Database password - never commit this")
    DB_SSLMODE: str = "require"

    # ------------------------------------------------------------------ jwt
    JWT_SECRET_KEY: str = Field(..., description="Secret used to sign access tokens")
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60

    # ----------------------------------------------------------------- cors
    CORS_ORIGINS: str = "http://localhost:5173"

    # ------------------------------------------------------------- supabase
    SUPABASE_URL: str | None = None
    SUPABASE_PUBLISHABLE_KEY: str | None = None
    SUPABASE_SECRET_KEY: str | None = None

    # -------------------------------------------------------------- storage
    # `local` writes to UPLOAD_DIR on disk; `supabase` uses Supabase Storage
    # (implemented in app/services/document_service.py).
    STORAGE_BACKEND: str = "local"
    UPLOAD_DIR: str = "uploads"
    MAX_UPLOAD_SIZE_MB: int = 10

    # -------------------------------------------------------------- logging
    LOG_LEVEL: str = "INFO"

    # ------------------------------------------------------------------ ai
    # The AI layer is optional and server-side only. Nothing here is ever
    # exposed to the browser: React -> FastAPI -> provider.
    # `openai_compatible` talks to any endpoint that implements
    # POST {base_url}/chat/completions (OpenAI, Groq, Together, Ollama,
    # LM Studio, vLLM, ...). Leaving AI_PROVIDER empty disables the AI features
    # and the endpoints return 503 rather than inventing a summary.
    AI_PROVIDER: str = ""
    AI_BASE_URL: str = "https://api.openai.com/v1"
    AI_API_KEY: str | None = None
    AI_MODEL: str = "gpt-4o-mini"
    AI_TIMEOUT_SECONDS: float = 60.0
    # Upper bound on the prompt characters sent to the model, so a very large
    # document set cannot blow the context window.
    AI_MAX_CONTEXT_CHARS: int = 40_000
    # Cap on how much extracted text is included per document.
    AI_MAX_DOCUMENT_CHARS: int = 6_000

    @property
    def ai_enabled(self) -> bool:
        """True when a provider is configured *and* usable.

        A local provider (Ollama / LM Studio / vLLM) needs no API key; a hosted
        one does.
        """
        provider = self.AI_PROVIDER.strip().lower()
        if not provider:
            return False
        if self.AI_API_KEY and self.AI_API_KEY.strip():
            return True
        host = self.AI_BASE_URL.lower()
        return any(local in host for local in ("localhost", "127.0.0.1", "0.0.0.0"))

    @field_validator("DB_PASSWORD", "JWT_SECRET_KEY")
    @classmethod
    def _must_not_be_empty(cls, value: str) -> str:
        if not value or not value.strip():
            raise ValueError("required secret must not be empty")
        return value

    # ----------------------------------------------------------- properties
    @property
    def cors_origin_list(self) -> List[str]:
        """Parse the comma separated `CORS_ORIGINS` value into a list."""
        return [origin.strip() for origin in self.CORS_ORIGINS.split(",") if origin.strip()]

    @property
    def database_url(self) -> str:
        """SQLAlchemy (psycopg2) connection URL built from the discrete vars.

        The credentials are percent-encoded so passwords containing reserved
        characters (`@`, `:`, `/`, `#`) still produce a valid URL.
        """
        return (
            f"postgresql+psycopg2://{quote_plus(self.DB_USER)}:{quote_plus(self.DB_PASSWORD)}"
            f"@{self.DB_HOST}:{self.DB_PORT}/{self.DB_NAME}"
            f"?sslmode={self.DB_SSLMODE}"
        )

    @property
    def sqlalchemy_url(self) -> URL:
        """Structured URL object (credentials escaped by SQLAlchemy itself)."""
        return URL.create(
            drivername="postgresql+psycopg2",
            username=self.DB_USER,
            password=self.DB_PASSWORD,
            host=self.DB_HOST,
            port=self.DB_PORT,
            database=self.DB_NAME,
            query={"sslmode": self.DB_SSLMODE},
        )

    @property
    def database_url_safe(self) -> str:
        """Connection URL with the password masked - safe for logs and errors."""
        return (
            f"postgresql+psycopg2://{self.DB_USER}:***@{self.DB_HOST}"
            f":{self.DB_PORT}/{self.DB_NAME}"
        )

    @property
    def upload_path(self) -> Path:
        target = Path(self.UPLOAD_DIR)
        if not target.is_absolute():
            target = BASE_DIR / target
        return target

    @property
    def max_upload_size_bytes(self) -> int:
        return self.MAX_UPLOAD_SIZE_MB * 1024 * 1024


@lru_cache
def get_settings() -> Settings:
    """Return a cached `Settings` instance."""
    return Settings()


settings: Settings = get_settings()