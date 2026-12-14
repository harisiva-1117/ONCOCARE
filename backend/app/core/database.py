"""Database engine, session factory and declarative base."""

from __future__ import annotations

import logging
import os
from collections.abc import Generator
from typing import Any

from sqlalchemy import create_engine, text
from sqlalchemy.engine import Engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker
from sqlalchemy.pool import NullPool

from app.core.config import settings

logger = logging.getLogger(__name__)

# Vercel (and AWS Lambda) set these variables. A serverless invocation can run in
# a brand-new container, and many containers each holding a private pool would
# exhaust Supabase's connection limit. `NullPool` makes every request open and
# close its own connection, leaving multiplexing to the Supavisor pooler
# (port 6543). Long-lived local processes keep the small SQLAlchemy pool.
_IS_SERVERLESS = bool(
    os.getenv("VERCEL")
    or os.getenv("AWS_LAMBDA_FUNCTION_NAME")
    or os.getenv("AWS_EXECUTION_ENV")
)

_engine_options: dict[str, Any] = {
    "pool_pre_ping": True,
    "echo": False,
    "future": True,
}
if _IS_SERVERLESS:
    _engine_options["poolclass"] = NullPool
    # psycopg2 accepts `connect_timeout`; fail fast instead of hanging a function.
    _engine_options["connect_args"] = {"connect_timeout": 10}
else:
    _engine_options.update(pool_size=5, max_overflow=10, pool_timeout=30)


class Base(DeclarativeBase):
    """Declarative base shared by every SQLAlchemy model."""

    def to_dict(self) -> dict[str, Any]:
        return {c.name: getattr(self, c.name) for c in self.__table__.columns}


engine: Engine = create_engine(settings.database_url, **_engine_options)

SessionLocal = sessionmaker(
    bind=engine,
    autoflush=False,
    autocommit=False,
    expire_on_commit=False,
    class_=Session,
)


def get_db() -> Generator[Session, None, None]:
    """FastAPI dependency that yields a database session per request."""
    db: Session = SessionLocal()
    try:
        yield db
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()


def check_database_connection() -> bool:
    """Run a real `SELECT 1` against the database.

    Returns True when the database answers, False otherwise. Never raises and
    never logs credentials.
    """
    try:
        with engine.connect() as connection:
            connection.execute(text("SELECT 1"))
        return True
    except Exception as exc:  # pragma: no cover - depends on infrastructure
        logger.warning("Database connectivity check failed: %s", type(exc).__name__)
        return False


def init_db() -> None:
    """Import models so that `Base.metadata` is fully populated.

    Alembic owns the schema in normal operation; this is only used by tests
    and the optional `--create-all` bootstrap path.
    """
    import app.models  # noqa: F401  (side-effect: registers all mappers)

    Base.metadata.create_all(bind=engine)