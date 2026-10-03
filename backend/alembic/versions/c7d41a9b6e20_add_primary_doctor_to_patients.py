"""add primary doctor to patients

A doctor who creates a patient could not read that patient back, because
assignment was inferred only from clinical records (appointments, follow-ups,
consultations). `patients.primary_doctor_id` records the creating/attending
doctor explicitly so a freshly created patient is immediately visible to the
doctor who registered them.

Revision ID: c7d41a9b6e20
Revises: b20c4c18b321
Create Date: 2026-10-01

"""

from __future__ import annotations

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "c7d41a9b6e20"
down_revision = "b20c4c18b321"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "patients",
        sa.Column("primary_doctor_id", postgresql.UUID(as_uuid=True), nullable=True),
    )
    op.create_index(
        "ix_patients_primary_doctor_id", "patients", ["primary_doctor_id"]
    )
    op.create_foreign_key(
        "fk_patients_primary_doctor_id",
        "patients",
        "users",
        ["primary_doctor_id"],
        ["id"],
        ondelete="SET NULL",
    )


def downgrade() -> None:
    op.drop_constraint("fk_patients_primary_doctor_id", "patients", type_="foreignkey")
    op.drop_index("ix_patients_primary_doctor_id", table_name="patients")
    op.drop_column("patients", "primary_doctor_id")
