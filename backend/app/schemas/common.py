"""Common response envelopes shared across routers."""

from __future__ import annotations

from typing import Generic, TypeVar

from pydantic import BaseModel, Field

T = TypeVar("T")


class Message(BaseModel):
    """Simple `{ "detail": ... }` style acknowledgement."""

    detail: str = Field(..., examples=["Operation completed successfully"])


class PageMeta(BaseModel):
    total: int = Field(..., ge=0, description="Total number of matching records")
    limit: int = Field(..., ge=1)
    offset: int = Field(..., ge=0)
    has_more: bool = False


class Page(BaseModel, Generic[T]):
    """Lightweight pagination wrapper."""

    items: list[T]
    meta: PageMeta