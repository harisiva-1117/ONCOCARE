"""add clinical date and consultation link to documents

A doctor's written copy must be attachable to the *visit* it belongs to, not
only to the moment it was uploaded. `documents.document_date` carries the
clinical date (NULL falls back to the upload date, so existing rows behave
exactly as before) and `documents.consultation_id` optionally links the file to
the consultation it was written for.

Both columns are additive and nullable: no existing document changes meaning and
the downgrade is a straight drop.

Revision ID: e2a5f7c1b934
Revises: c7d41a9b6e20
Create Date: 2026-10-02

"""

from __future__ import annotations

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "e2a5f7c1b934"
down_revision = "c7d41a9b6e20"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "documents",
        sa.Column("document_date", sa.Date(), nullable=True),
    )
    op.create_index("ix_documents_document_date", "documents", ["document_date"])

    op.add_column(
        "documents",
        sa.Column("consultation_id", postgresql.UUID(as_uuid=True), nullable=True),
    )
    op.create_index("ix_documents_consultation_id", "documents", ["consultation_id"])
    op.create_foreign_key(
        "fk_documents_consultation_id",
        "documents",
        "consultations",
        ["consultation_id"],
        ["id"],
        ondelete="SET NULL",
    )


def downgrade() -> None:
    op.drop_constraint("fk_documents_consultation_id", "documents", type_="foreignkey")
    op.drop_index("ix_documents_consultation_id", table_name="documents")
    op.drop_index("ix_documents_document_date", table_name="documents")
    op.drop_column("documents", "consultation_id")
    op.drop_column("documents", "document_date")