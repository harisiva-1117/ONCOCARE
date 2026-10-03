/**
 * Frontend permission helpers.
 *
 * These mirror the backend's access rules so the UI can hide actions a user
 * cannot perform. They are a usability layer only - the API is still enforced.
 */
import type {
  AppointmentStatus,
  AppointmentType,
  DocumentType,
  FollowupPriority,
  FollowupStatus,
  InvestigationStatus,
  MedicationStatus,
  UserRole,
} from '@/types/api'

export function isDoctor(role: UserRole | undefined): boolean {
  return role === 'doctor'
}

export function isPatient(role: UserRole | undefined): boolean {
  return role === 'patient'
}

/** Doctors register patients and run every clinical action. */
export function canRegisterPatients(role: UserRole | undefined): boolean {
  return isDoctor(role)
}

export function canEditPatient(_role: UserRole | undefined): boolean {
  return true
}

/** Follow-ups are the doctor's to manage; patients may only read their own. */
export function canManageFollowups(role: UserRole | undefined): boolean {
  return isDoctor(role)
}

/** Uploads, metadata edits, deletion and OCR are doctor-only. */
export function canManageDocuments(role: UserRole | undefined): boolean {
  return isDoctor(role)
}

export function canCreateClinicalRecords(role: UserRole | undefined): boolean {
  return isDoctor(role)
}

/** Only a completed follow-up may be reopened by a doctor. */
export function canMarkComplete(role: UserRole | undefined, status: FollowupStatus | null): boolean {
  return isDoctor(role) && status !== 'completed'
}

export function canReopenFollowup(role: UserRole | undefined, status: FollowupStatus | null): boolean {
  return isDoctor(role) && status === 'completed'
}

export function canDeleteFollowup(role: UserRole | undefined): boolean {
  return isDoctor(role)
}

/* -------------------------------------------------------------- taxonomies */

export const FOLLOWUP_STATUSES: FollowupStatus[] = [
  'pending',
  'completed',
  'missed',
  'cancelled',
]

export const FOLLOWUP_PRIORITIES: FollowupPriority[] = ['high', 'medium', 'low']

export const APPOINTMENT_STATUSES: AppointmentStatus[] = [
  'scheduled',
  'completed',
  'missed',
  'cancelled',
]

export const APPOINTMENT_TYPES: AppointmentType[] = [
  'new_consultation',
  'follow_up',
  'review',
  'teleconsultation',
  'procedure',
  'emergency',
]

export const INVESTIGATION_STATUSES: InvestigationStatus[] = ['ordered', 'pending', 'completed']

export const MEDICATION_STATUSES: MedicationStatus[] = ['active', 'completed', 'stopped', 'on_hold']

export const DOCUMENT_TYPES: DocumentType[] = [
  'lab_report',
  'imaging_report',
  'prescription',
  'discharge_summary',
  'referral_letter',
  'clinical_note',
  'other',
]

/** Maps an enum value to a badge tone used by the CSS design system. */
export function statusTone(
  value: string | null | undefined,
): 'neutral' | 'info' | 'success' | 'warning' | 'danger' | 'purple' {
  switch (value) {
    case 'pending':
    case 'ordered':
    case 'active':
    case 'scheduled':
    case 'uploaded':
    case 'ocr_pending':
      return 'info'
    case 'completed':
    case 'processed':
    case 'ocr_completed':
      return 'success'
    case 'missed':
    case 'cancelled':
    case 'stopped':
    case 'ocr_failed':
      return 'danger'
    case 'on_hold':
    case 'high':
      return 'warning'
    case 'review':
    case 'teleconsultation':
    case 'procedure':
    case 'new_consultation':
    case 'follow_up':
      return 'purple'
    case 'emergency':
      return 'danger'
    default:
      return 'neutral'
  }
}

export function priorityTone(priority: string | null | undefined): 'neutral' | 'warning' | 'info' | 'danger' {
  switch (priority) {
    case 'high':
      return 'danger'
    case 'medium':
      return 'warning'
    case 'low':
      return 'info'
    default:
      return 'neutral'
  }
}

/** Home route for a role. */
export function homePathFor(role: UserRole | undefined): string {
  return isDoctor(role) ? '/doctor/dashboard' : '/patient/dashboard'
}