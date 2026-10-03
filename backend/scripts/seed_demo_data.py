"""Seed the database with clearly SYNTHETIC demo data.

Usage
-----
    cd backend
    python -m scripts.seed_demo_data --reset   # wipe existing rows, then seed

``--reset`` is mandatory whenever the tables are not already empty: the seeder
never deletes data implicitly, so pointing it at a real database by accident
cannot destroy records.

Creates (per the MVP brief):
    2 doctors, 5 patients, 8 appointments, 8 follow-ups, 5 consultations,
    8 investigations, 5 medication records, 10 care events, 6 document records

All names, codes and clinical notes below are fictional and used for the
hackathon demo only. Demo accounts share the password ``Demo@12345``.
"""

from __future__ import annotations

import argparse
import sys
from datetime import date, datetime, time, timedelta, timezone

from sqlalchemy import delete, func, select

from app.core.database import SessionLocal, engine
from app.core.security import hash_password
from app.models import (
    Appointment,
    AppointmentStatus,
    AppointmentType,
    Base,
    CareEvent,
    CareEventSource,
    CareEventType,
    Consultation,
    Document,
    DocumentProcessingStatus,
    DocumentType,
    Followup,
    FollowupPriority,
    FollowupStatus,
    Gender,
    Investigation,
    InvestigationStatus,
    Medication,
    MedicationStatus,
    Patient,
    User,
    UserRole,
)

DEMO_PASSWORD = "Demo@12345"
TZ = timezone.utc


def dt(days: int = 0, hour: int = 10, minute: int = 0) -> datetime:
    """Absolute timestamp `days` relative to today (negative = past)."""
    return datetime.combine(date.today() + timedelta(days=days), time(hour, minute), tzinfo=TZ)


def dd(days: int) -> date:
    return date.today() + timedelta(days=days)


# --------------------------------------------------------------------- fixtures
DOCTORS = [
    {
        "name": "Dr. Anita Rao",
        "email": "anita.rao@demo.clinic",
        "specialty_note": "Orthopaedics",
    },
    {
        "name": "Dr. Vikram Shetty",
        "email": "vikram.shetty@demo.clinic",
        "specialty_note": "General Medicine",
    },
]

# name, email, dob, gender, phone, address, blood_group, primary_doctor_index
PATIENTS = [
    (
        "Ravi Kumar Sharma",
        "ravi.kumar@demo-healthcare.org",
        dd(-10950),
        Gender.MALE,
        "+91 98100 10001",
        "14 Lake View Apartments, Rosewood City",
        "O+",
        0,
    ),
    (
        "Meera Nair",
        "meera.nair@demo-healthcare.org",
        dd(-9125),
        Gender.FEMALE,
        "+91 98100 10002",
        "7B Palm Grove Residency, Greenfield Nagar",
        "A+",
        0,
    ),
    (
        "Imran Qureshi",
        "imran.qureshi@demo-healthcare.org",
        dd(-14200),
        Gender.MALE,
        "+91 98100 10003",
        "221 Station Road, Hillview Colony",
        "B+",
        1,
    ),
    (
        "Deepa Venkatesan",
        "deepa.venkatesan@demo-healthcare.org",
        dd(-7300),
        Gender.FEMALE,
        "+91 98100 10004",
        "9 Tulip Enclave, Springfield Park",
        "AB+",
        0,
    ),
    (
        "Samuel Fernandes",
        "samuel.fernandes@demo-healthcare.org",
        dd(-11600),
        Gender.MALE,
        "+91 98100 10005",
        "33 Harbour View, Coastal District",
        "O-",
        1,
    ),
]

# patient_index, doctor_index, day offset, type, status, reason, hour
APPOINTMENTS = [
    (0, 0, -45, AppointmentType.NEW_CONSULTATION, AppointmentStatus.COMPLETED, "Right knee pain after a fall", 10),
    (1, 0, -30, AppointmentType.REVIEW, AppointmentStatus.COMPLETED, "Physiotherapy progress review", 11),
    (2, 1, -25, AppointmentType.NEW_CONSULTATION, AppointmentStatus.COMPLETED, "Persistent cough and mild fever", 16),
    (3, 0, -14, AppointmentType.FOLLOW_UP, AppointmentStatus.COMPLETED, "Post-operative wound check", 9),
    (4, 1, -7, AppointmentType.FOLLOW_UP, AppointmentStatus.MISSED, "Blood pressure re-check", 15),
    (0, 0, -2, AppointmentType.FOLLOW_UP, AppointmentStatus.COMPLETED, "Knee rehabilitation review", 10),
    (3, 0, 1, AppointmentType.FOLLOW_UP, AppointmentStatus.SCHEDULED, "Suture removal review", 11),
    (1, 0, 4, AppointmentType.TELECONSULTATION, AppointmentStatus.SCHEDULED, "Discuss home exercise plan", 18),
]

# patient_index, doctor_index, title, description, due_offset, status, priority
FOLLOWUPS = [
    (
        1,
        0,
        "Upload physiotherapy progress photos",
        "Ask the patient to share photos of the knee exercises performed at home.",
        5,
        FollowupStatus.PENDING,
        FollowupPriority.HIGH,
    ),
    (
        3,
        0,
        "Confirm wound dressing change",
        "Verify the dressing was changed every morning as instructed.",
        2,
        FollowupStatus.PENDING,
        FollowupPriority.MEDIUM,
    ),
    (
        4,
        1,
        "Blood pressure log review",
        "Missed the scheduled re-check - reschedule a new appointment.",
        -4,
        FollowupStatus.MISSED,
        FollowupPriority.HIGH,
    ),
    (
        0,
        0,
        "Send the completed mobility questionnaire",
        "Collect the pre/during post-op mobility questionnaire.",
        -1,
        FollowupStatus.MISSED,
        FollowupPriority.MEDIUM,
    ),
    (
        0,
        0,
        "Review the 6-week X-ray report",
        "Radiology report for the follow-up scan has been uploaded by the patient.",
        -6,
        FollowupStatus.COMPLETED,
        FollowupPriority.MEDIUM,
    ),
    (
        2,
        1,
        "Complete the 5-day antibiotic course",
        "Confirm the patient finished the full course of antibiotics.",
        -10,
        FollowupStatus.COMPLETED,
        FollowupPriority.HIGH,
    ),
    (
        3,
        0,
        "Home dressing kit delivery check",
        "Confirm the dressing kit reached the pharmacy and is usable.",
        -12,
        FollowupStatus.COMPLETED,
        FollowupPriority.LOW,
    ),
    (
        1,
        0,
        "Update the emergency contact number",
        "Collect an updated emergency contact before the next visit.",
        14,
        FollowupStatus.PENDING,
        FollowupPriority.LOW,
    ),
]

# patient_index, doctor_index, day offset, chief complaint, summary, key changes, ...
CONSULTATIONS = [
    (
        0,
        0,
        -2,
        "Six-week knee rehabilitation review",
        "Mobility improved; able to walk unaided for 15 minutes. Pain reduced from 7/10 to 3/10.",
        "Range of motion improved to 110 degrees\nPain score reduced from 7/10 to 3/10\nWalks unaided",
        "Continue physiotherapy twice a week\nReview X-ray in 4 weeks",
        "Latest X-ray report not yet uploaded",
    ),
    (
        3,
        0,
        -14,
        "Post-operative wound check",
        "Incision healing well with no signs of infection. Sutures due for removal.",
        "No redness or discharge at the incision site\nSutures removed candidate",
        "Book suture removal appointment",
        "Discharge summary not on file",
    ),
    (
        1,
        0,
        -30,
        "Physiotherapy progress review",
        "Reports doing home exercises twice a day. Mild stiffness after sitting for long hours.",
        "Home exercise adherence improved\nSitting stiffness reported",
        "Continue exercises\nAdd a morning walk to the routine",
        "No recent blood work on file",
    ),
    (
        2,
        1,
        -25,
        "Cough and low-grade fever review",
        "Symptoms consistent with a viral upper respiratory infection. No breathing difficulty.",
        "Fever settled after 3 days\nDry cough reduced",
        "Complete antibiotic course\nReport if symptoms return",
        "Chest X-ray report not available",
    ),
    (
        1,
        0,
        -75,
        "Initial orthopaedic assessment",
        "Baseline assessment before starting physiotherapy. No structural injury identified.",
        "Baseline mobility recorded",
        "Start physiotherapy programme",
        "All baseline blood work missing",
    ),
]

# patient_index, name, category, day offset, status, result summary
INVESTIGATIONS = [
    (0, "Knee X-Ray (AP and Lateral)", "Imaging", -1, InvestigationStatus.COMPLETED, "No new fracture line. Mild degenerative change at the patellofemoral joint."),
    (0, "Complete Blood Count", "Laboratory", -30, InvestigationStatus.COMPLETED, "Haemoglobin 13.1 g/dL. White cell count within normal limits."),
    (0, "Vitamin D Panel", "Laboratory", 3, InvestigationStatus.PENDING, None),
    (1, "Haemoglobin and Iron Studies", "Laboratory", 2, InvestigationStatus.ORDERED, None),
    (1, "Physiotherapy Assessment Score", "Clinical", -20, InvestigationStatus.COMPLETED, "Mobility score improved from 42 to 61 out of 100."),
    (2, "Chest X-Ray", "Imaging", -22, InvestigationStatus.COMPLETED, "No consolidation. Cardiomediastinal silhouette normal."),
    (2, "Sputum Culture", "Laboratory", -8, InvestigationStatus.PENDING, None),
    (3, "Wound Swab Culture", "Laboratory", -10, InvestigationStatus.COMPLETED, "No growth after 48 hours of incubation."),
]

# patient_index, name, dosage, frequency, start offset, end offset, status
MEDICATIONS = [
    (0, "Paracetamol 500 mg", "500 mg", "Every 8 hours as needed", -14, 4, MedicationStatus.ACTIVE),
    (1, "Ibuprofen 400 mg", "400 mg", "Twice daily after food", -28, 6, MedicationStatus.ACTIVE),
    (3, "Amoxicillin 500 mg", "500 mg", "Three times daily for 7 days", -13, -6, MedicationStatus.COMPLETED),
    (2, "Cetirizine 10 mg", "10 mg", "Once daily at night", -20, 10, MedicationStatus.ACTIVE),
    (1, "Physiotherapy gel (topical)", "Apply liberally", "Twice daily", -30, 20, MedicationStatus.STOPPED),
]

# patient_index, doctor_index, event date offset, event type, title, description, source
CARE_EVENTS = [
    (0, 0, -75, CareEventType.CONSULTATION, "Initial orthopaedic assessment", "Baseline assessment recorded before starting physiotherapy.", CareEventSource.DOCTOR.value),
    (0, 0, -45, CareEventType.APPOINTMENT, "First orthopaedic appointment", "Right knee pain after a fall.", CareEventSource.SYSTEM.value),
    (0, 0, -30, CareEventType.INVESTIGATION, "Complete Blood Count", "Haemoglobin 13.1 g/dL. White cell count within normal limits.", CareEventSource.DOCTOR.value),
    (0, 0, -14, CareEventType.MEDICATION, "Medication: Paracetamol 500 mg", "500 mg - Every 8 hours as needed", CareEventSource.DOCTOR.value),
    (0, 0, -2, CareEventType.CONSULTATION, "Six-week knee rehabilitation review", "Mobility improved; able to walk unaided for 15 minutes.", CareEventSource.DOCTOR.value),
    (1, 0, -30, CareEventType.CONSULTATION, "Initial orthopaedic assessment", "Baseline assessment before starting physiotherapy.", CareEventSource.DOCTOR.value),
    (2, 1, -25, CareEventType.CONSULTATION, "Cough and low-grade fever review", "Viral upper respiratory infection; supportive care advised.", CareEventSource.DOCTOR.value),
    (3, 0, -14, CareEventType.CONSULTATION, "Post-operative wound check", "Incision healing well with no signs of infection.", CareEventSource.DOCTOR.value),
    (4, 1, -7, CareEventType.APPOINTMENT, "Blood pressure re-check", "Patient did not attend the scheduled appointment.", CareEventSource.SYSTEM.value),
    (1, 0, -1, CareEventType.DOCUMENT, "home-exercise-log.pdf", "Clinical note uploaded by the patient.", CareEventSource.PATIENT.value),
]

# patient_index, uploader_index(0=doctor,1=patient-user), file name, type, doc type, created offset
DOCUMENTS = [
    (0, 0, "knee-xray-report.pdf", "application/pdf", DocumentType.IMAGING_REPORT, -1),
    (0, 0, "discharge-summary-ortho.pdf", "application/pdf", DocumentType.DISCHARGE_SUMMARY, -46),
    (1, 1, "home-exercise-log.pdf", "application/pdf", DocumentType.CLINICAL_NOTE, -1),
    (2, 0, "chest-xray-impression.pdf", "application/pdf", DocumentType.IMAGING_REPORT, -22),
    (3, 0, "prescription-week1.jpg", "image/jpeg", DocumentType.PRESCRIPTION, -13),
    (3, 1, "referral-letter-cardiology.pdf", "application/pdf", DocumentType.REFERRAL_LETTER, -11),
]

EXTRACTED_TEXT = {
    "knee-xray-report.pdf": "IMPRESSION: No acute fracture. Mild patellofemoral degenerative change. Clinical correlation advised.",
    "discharge-summary-ortho.pdf": "DISCHARGE SUMMARY: Admitted for observation, conservative management, discharged stable. Advice: rest, ice, elevation.",
    "home-exercise-log.pdf": "Patient log: exercises performed 6 days out of 7. Pain reduced after session.",
    "chest-xray-impression.pdf": "IMPRESSION: Normal study. No consolidation, effusion or pneumothorax.",
    "prescription-week1.jpg": "Rx: Amoxicillin 500 mg TDS x 7 days. Paracetamol 500 mg SOS.",
    "referral-letter-cardiology.pdf": "Referral: please evaluate exertional breathlessness. ECG attached.",
}


# ------------------------------------------------------------------------- seed
def reset(db) -> None:
    """Delete demo content in FK-safe order. Explicitly requested by the caller."""
    for model in (
        CareEvent,
        Document,
        Medication,
        Investigation,
        Consultation,
        Followup,
        Appointment,
        Patient,
        User,
    ):
        db.execute(delete(model))
    db.commit()
    print("Existing rows removed.")


def has_existing_rows(db) -> bool:
    return db.scalar(select(func.count()).select_from(User)) or 0


def seed(do_reset: bool) -> dict:
    password_hash = hash_password(DEMO_PASSWORD)

    with SessionLocal() as db:
        if do_reset:
            reset(db)
        elif has_existing_rows(db):
            raise SystemExit(
                "Refusing to seed: the database already contains users.\n"
                "Re-run with --reset to wipe every existing row first "
                "(this deletes ALL data)."
            )

        # ---------------------------------------------------------- doctors
        doctors: list[User] = []
        for row in DOCTORS:
            user = User(
                name=row["name"],
                email=row["email"],
                password_hash=password_hash,
                role=UserRole.DOCTOR,
                is_active=True,
            )
            db.add(user)
            doctors.append(user)
        db.flush()

        # --------------------------------------------------------- patients
        patients: list[Patient] = []
        for index, row in enumerate(PATIENTS):
            name, email, dob, gender, phone, address, blood, doctor_idx = row
            user = User(
                name=name,
                email=email,
                password_hash=password_hash,
                role=UserRole.PATIENT,
                is_active=True,
            )
            db.add(user)
            db.flush()
            patient = Patient(
                user_id=user.id,
                patient_code=f"HCP-{index + 1:04d}",
                primary_doctor_id=doctors[doctor_idx].id,
                date_of_birth=dob,
                gender=gender,
                phone=phone,
                address=address,
                blood_group=blood,
            )
            db.add(patient)
            patients.append(patient)
        db.flush()

        # ------------------------------------------------------ appointments
        appointments: list[Appointment] = []
        for p_idx, d_idx, offset, appt_type, appt_status, reason, hour in APPOINTMENTS:
            appointment = Appointment(
                patient_id=patients[p_idx].id,
                doctor_id=doctors[d_idx].id,
                appointment_date=dt(offset, hour),
                appointment_type=appt_type,
                status=appt_status,
                reason=reason,
                location="OPD Block A, Room 204" if d_idx == 0 else "OPD Block B, Room 112",
            )
            db.add(appointment)
            appointments.append(appointment)

        # ---------------------------------------------------- consultations
        consultations: list[Consultation] = []
        for (
            p_idx,
            d_idx,
            offset,
            complaint,
            summary,
            key_changes,
            pending,
            missing,
        ) in CONSULTATIONS:
            consultation = Consultation(
                patient_id=patients[p_idx].id,
                doctor_id=doctors[d_idx].id,
                consultation_date=dt(offset, 11),
                chief_complaint=complaint,
                summary=summary,
                key_changes=key_changes,
                pending_actions=pending,
                missing_information=missing,
                follow_up_date=dt(offset + 21, 11) if p_idx in (0, 3) else None,
            )
            db.add(consultation)
            consultations.append(consultation)

        # ---------------------------------------------------------- followups
        followups: list[Followup] = []
        for p_idx, d_idx, title, description, due, fstatus, priority in FOLLOWUPS:
            completed_at = None
            if fstatus == FollowupStatus.COMPLETED:
                completed_at = dt(due + 1, 16)
            followup = Followup(
                patient_id=patients[p_idx].id,
                doctor_id=doctors[d_idx].id,
                title=title,
                description=description,
                instructions="Contact the clinic if anything looks unusual.",
                due_date=dd(due),
                status=fstatus,
                priority=priority,
                completed_at=completed_at,
            )
            db.add(followup)
            followups.append(followup)

        # ------------------------------------------------------ investigations
        investigations: list[Investigation] = []
        for p_idx, name, category, offset, istatus, result in INVESTIGATIONS:
            investigation = Investigation(
                patient_id=patients[p_idx].id,
                name=name,
                category=category,
                investigation_date=dd(offset) if offset < 0 else None,
                result_summary=result,
                status=istatus,
                ordered_by=doctors[p_idx % 2].id,
                notes=None if result else "Result awaited from the laboratory.",
            )
            db.add(investigation)
            investigations.append(investigation)

        # --------------------------------------------------------- medications
        medications: list[Medication] = []
        for p_idx, name, dosage, frequency, start, end, mstatus in MEDICATIONS:
            medication = Medication(
                patient_id=patients[p_idx].id,
                name=name,
                dosage=dosage,
                frequency=frequency,
                route="Oral" if "gel" not in name.lower() else "Topical",
                start_date=dd(start),
                end_date=dd(end),
                status=mstatus,
                prescribed_by=doctors[p_idx % 2].id,
            )
            db.add(medication)
            medications.append(medication)
        db.flush()

        # ----------------------------------------------------------- documents
        documents: list[Document] = []
        for p_idx, uploader_idx, file_name, file_type, doc_type, offset in DOCUMENTS:
            document = Document(
                patient_id=patients[p_idx].id,
                uploaded_by=doctors[uploader_idx].id,
                file_name=file_name,
                file_type=file_type,
                storage_path=f"patients/{patients[p_idx].id}/{file_name}",
                storage_provider="supabase",
                document_type=doc_type,
                file_size=184_320,
                description=f"Synthetic demo {doc_type.value.replace('_', ' ')}",
                extracted_text=EXTRACTED_TEXT.get(file_name),
                processing_status=(
                    DocumentProcessingStatus.OCR_COMPLETED
                    if file_name in EXTRACTED_TEXT
                    else DocumentProcessingStatus.UPLOADED
                ),
                created_at=dt(offset, 12),
            )
            db.add(document)
            documents.append(document)
        db.flush()

        # --------------------------------------------------------- care events
        # reference_id points back at the originating clinical record so the timeline
        # merge never shows the same event twice.
        def _find(items, predicate):
            return next((item for item in items if predicate(item)), None)

        reference_lookup = {
            CareEventType.CONSULTATION: lambda p, off: _find(
                consultations,
                lambda c: c.patient_id == patients[p].id
                and c.consultation_date.date() == dd(off),
            ),
            CareEventType.MEDICATION: lambda p, off: _find(
                medications,
                lambda m: m.patient_id == patients[p].id and m.start_date == dd(off),
            ),
            CareEventType.INVESTIGATION: lambda p, off: _find(
                investigations,
                lambda i: i.patient_id == patients[p].id
                and i.investigation_date == dd(off),
            ),
            CareEventType.APPOINTMENT: lambda p, off: _find(
                appointments,
                lambda a: a.patient_id == patients[p].id
                and a.appointment_date.date() == dd(off),
            ),
            CareEventType.DOCUMENT: lambda p, off: _find(
                documents,
                lambda d: d.patient_id == patients[p].id
                and d.created_at.date() == dd(off),
            ),
            CareEventType.FOLLOWUP: lambda p, off: _find(
                followups,
                lambda f: f.patient_id == patients[p].id and f.due_date == dd(off),
            ),
        }

        care_events: list[CareEvent] = []
        for p_idx, _d_idx, offset, etype, title, description, source in CARE_EVENTS:
            source_record = reference_lookup[etype](p_idx, offset)
            event = CareEvent(
                patient_id=patients[p_idx].id,
                event_type=etype,
                event_date=dd(offset),
                title=title,
                description=description,
                source=source,
                reference_id=source_record.id if source_record is not None else None,
            )
            db.add(event)
            care_events.append(event)

        # Link consultations to their appointments where dates line up.
        for consultation in consultations:
            match = next(
                (
                    a
                    for a in appointments
                    if a.patient_id == consultation.patient_id
                    and a.appointment_date.date()
                    == consultation.consultation_date.date()
                ),
                None,
            )
            if match is not None:
                consultation.appointment_id = match.id

        db.commit()

        summary = {
            "doctors": len(doctors),
            "patients": len(patients),
            "appointments": len(appointments),
            "followups": len(followups),
            "consultations": len(consultations),
            "investigations": len(investigations),
            "medications": len(medications),
            "documents": len(documents),
            "care_events": len(care_events),
        }

        # -------------------------------------------------------- verification
        counts = {
            "users": db.scalar(select(func.count(User.id))),
            "patients": db.scalar(select(func.count(Patient.id))),
            "appointments": db.scalar(select(func.count(Appointment.id))),
            "followups": db.scalar(select(func.count(Followup.id))),
            "consultations": db.scalar(select(func.count(Consultation.id))),
            "investigations": db.scalar(select(func.count(Investigation.id))),
            "medications": db.scalar(select(func.count(Medication.id))),
            "documents": db.scalar(select(func.count(Document.id))),
            "care_events": db.scalar(select(func.count(CareEvent.id))),
        }
        summary["db_counts"] = counts

    engine.dispose()
    return summary


def main() -> int:
    parser = argparse.ArgumentParser(description="Seed synthetic demo data")
    parser.add_argument(
        "--reset",
        action="store_true",
        help="Delete all existing rows before seeding (required for a non-empty database)",
    )
    args = parser.parse_args()

    print("Seeding synthetic demo data ...")
    summary = seed(do_reset=args.reset)

    print("\n--- Seed summary -------------------------------------------------")
    for key, value in summary.items():
        if key == "db_counts":
            continue
        print(f"  {key:<14}: {value}")
    print("\n--- Verified row counts ------------------------------------------")
    for key, value in summary["db_counts"].items():
        print(f"  {key:<14}: {value}")

    print("\n--- Demo accounts (password: Demo@12345) -------------------------")
    for row in DOCTORS:
        print(f"  DOCTOR   {row['email']:<28} {row['name']}")
    for name, email, *_rest in PATIENTS:
        print(f"  PATIENT  {email:<28} {name}")

    print("\nRequired scenarios covered:")
    print("  pending follow-up .......... Meera Nair (HCP-0002) - physiotherapy photos")
    print("  missed follow-up ........... Samuel Fernandes (HCP-0005) - BP log review")
    print("  pending investigation ...... Ravi Kumar Sharma (HCP-0001) - Vitamin D Panel")
    print("  completed follow-up ........ Ravi Kumar Sharma (HCP-0001) - X-ray report")
    return 0


if __name__ == "__main__":
    sys.exit(main())