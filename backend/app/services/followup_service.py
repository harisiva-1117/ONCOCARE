"""Follow-up service - care-coordination workflow (no clinical logic)."""

from __future__ import annotations

from datetime import date, datetime, timezone

from fastapi import HTTPException, status
from sqlalchemy import Select, func, select
from sqlalchemy.orm import Session, joinedload

from app.models.care_event import CareEventSource, CareEventType
from app.core.deps import ensure_self_doctor_id
from app.models.followup import Followup, FollowupPriority, FollowupStatus
from app.models.patient import Patient
from app.models.user import User, UserRole
from app.schemas.followup import FollowupCreate, FollowupStats, FollowupUpdate
from app.services.timeline_service import delete_care_event_by_reference, record_care_event


def _base_query() -> Select:
    return select(Followup).options(
        joinedload(Followup.patient).joinedload(Patient.user),
        joinedload(Followup.doctor),
    )


# ------------------------------------------------------------------- access rules
def ensure_followup_access(db: Session, user: User, followup: Followup) -> Followup:
    """Doctors may act on follow-ups they created; patients on their own."""
    if user.role == UserRole.PATIENT:
        patient = followup.patient
        if patient is None or patient.user_id != user.id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You are not allowed to access another patient's information",
            )
        return followup

    if followup.doctor_id != user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This follow-up belongs to another doctor",
        )
    return followup


def get_followup(db: Session, user: User, followup_id) -> Followup:
    followup = db.get(Followup, followup_id)
    if followup is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Follow-up not found"
        )
    return ensure_followup_access(db, user, followup)


# ---------------------------------------------------------------------- queries
def list_followups(
    db: Session,
    user: User,
    *,
    patient_ids: Select,
    status_filter: FollowupStatus | None = None,
    priority: FollowupPriority | None = None,
    due_from: date | None = None,
    due_to: date | None = None,
    search: str | None = None,
    skip: int = 0,
    limit: int = 50,
) -> tuple[list[Followup], int]:
    """List follow-ups scoped to what the caller is allowed to see."""
    stmt = _base_query().where(Followup.patient_id.in_(patient_ids))
    count_stmt = select(func.count(Followup.id)).where(Followup.patient_id.in_(patient_ids))

    if status_filter is not None:
        stmt = stmt.where(Followup.status == status_filter)
        count_stmt = count_stmt.where(Followup.status == status_filter)
    if priority is not None:
        stmt = stmt.where(Followup.priority == priority)
        count_stmt = count_stmt.where(Followup.priority == priority)
    if due_from is not None:
        stmt = stmt.where(Followup.due_date.is_not(None), Followup.due_date >= due_from)
        count_stmt = count_stmt.where(
            Followup.due_date.is_not(None), Followup.due_date >= due_from
        )
    if due_to is not None:
        stmt = stmt.where(Followup.due_date.is_not(None), Followup.due_date <= due_to)
        count_stmt = count_stmt.where(
            Followup.due_date.is_not(None), Followup.due_date <= due_to
        )
    if search:
        pattern = f"%{search.strip()}%"
        stmt = stmt.where(
            Followup.title.ilike(pattern) | Followup.description.ilike(pattern)
        )
        count_stmt = count_stmt.where(
            Followup.title.ilike(pattern) | Followup.description.ilike(pattern)
        )

    total = db.scalar(count_stmt) or 0
    rows = db.scalars(
        stmt.order_by(Followup.due_date.asc().nulls_last(), Followup.created_at.desc())
        .offset(skip)
        .limit(limit)
    ).unique().all()
    return list(rows), total


def pending_followups(db: Session, patient_ids: Select) -> list[Followup]:
    rows = db.scalars(
        _base_query()
        .where(Followup.patient_id.in_(patient_ids), Followup.status == FollowupStatus.PENDING)
        .order_by(Followup.due_date.asc().nulls_last(), Followup.priority.desc())
    ).unique().all()
    return list(rows)


def missed_followups(db: Session, patient_ids: Select) -> list[Followup]:
    rows = db.scalars(
        _base_query()
        .where(Followup.patient_id.in_(patient_ids), Followup.status == FollowupStatus.MISSED)
        .order_by(Followup.due_date.asc().nulls_last())
    ).unique().all()
    return list(rows)


def get_followup_stats(db: Session, patient_ids: Select) -> FollowupStats:
    today = date.today()

    def _count(*conditions) -> int:
        return (
            db.scalar(
                select(func.count(Followup.id)).where(
                    Followup.patient_id.in_(patient_ids), *conditions
                )
            )
            or 0
        )

    return FollowupStats(
        total=_count(),
        pending=_count(Followup.status == FollowupStatus.PENDING),
        missed=_count(Followup.status == FollowupStatus.MISSED),
        completed=_count(Followup.status == FollowupStatus.COMPLETED),
        cancelled=_count(Followup.status == FollowupStatus.CANCELLED),
        high_priority=_count(Followup.priority == FollowupPriority.HIGH),
        overdue=_count(
            Followup.status == FollowupStatus.PENDING,
            Followup.due_date.is_not(None),
            Followup.due_date < today,
        ),
    )


# ----------------------------------------------------------------------- writes
def create_followup(db: Session, payload: FollowupCreate, doctor: User) -> Followup:
    # A client supplied doctor_id is never trusted: the follow-up always belongs
    # to the authenticated doctor.
    ensure_self_doctor_id(doctor, payload.doctor_id)
    followup = Followup(
        patient_id=payload.patient_id,
        doctor_id=doctor.id,
        title=payload.title,
        description=payload.description,
        instructions=payload.instructions,
        due_date=payload.due_date,
        status=payload.status,
        priority=payload.priority,
    )
    if followup.status == FollowupStatus.COMPLETED and followup.completed_at is None:
        followup.completed_at = datetime.now(timezone.utc)

    db.add(followup)
    db.flush()

    record_care_event(
        db,
        patient_id=followup.patient_id,
        event_type=CareEventType.FOLLOWUP,
        event_date=followup.due_date or date.today(),
        title=followup.title,
        description=followup.description,
        source=CareEventSource.DOCTOR,
        reference_id=followup.id,
    )
    db.refresh(followup)
    return followup


def update_followup(db: Session, followup: Followup, payload: FollowupUpdate) -> Followup:
    data = payload.model_dump(exclude_unset=True)
    # Defence in depth: the update schema no longer exposes `doctor_id`, but
    # ownership must never change even if that ever slips.
    data.pop("doctor_id", None)
    data.pop("patient_id", None)
    new_status: FollowupStatus | None = data.get("status")

    if new_status == FollowupStatus.COMPLETED and followup.completed_at is None:
        followup.completed_at = datetime.now(timezone.utc)
    elif new_status and new_status != FollowupStatus.COMPLETED:
        followup.completed_at = None

    for field, value in data.items():
        setattr(followup, field, value)

    db.flush()

    record_care_event(
        db,
        patient_id=followup.patient_id,
        event_type=CareEventType.FOLLOWUP,
        event_date=followup.due_date or followup.created_at.date(),
        title=followup.title,
        description=followup.description,
        source=CareEventSource.DOCTOR,
        reference_id=followup.id,
    )
    db.refresh(followup)
    return followup


def delete_followup(db: Session, followup: Followup) -> None:
    delete_care_event_by_reference(db, CareEventType.FOLLOWUP, followup.id)
    db.delete(followup)
    db.flush()


def patient_ids_for_user(db: Session, user: User) -> Select:
    """Scope subquery: a doctor sees assigned patients, a patient sees only itself."""
    if user.role == UserRole.DOCTOR:
        from app.core.deps import assigned_patient_ids_query

        return assigned_patient_ids_query(user.id)
    return select(Patient.id).where(Patient.user_id == user.id)


__all__ = [
    "create_followup",
    "delete_followup",
    "ensure_followup_access",
    "get_followup",
    "get_followup_stats",
    "list_followups",
    "missed_followups",
    "patient_ids_for_user",
    "pending_followups",
    "update_followup",
]