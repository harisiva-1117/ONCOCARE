/** Patients, the per-patient timeline, and the date-detail view behind it. */
import { get, post, put } from './client'
import type {
  DateContext,
  DateSummary,
  DateSummaryRequest,
  PatientCreate,
  PatientListParams,
  PatientRead,
  PatientUpdate,
  TimelineResponse,
} from '@/types/api'

/** `GET /api/patients` - doctors see their caseload, patients see themselves. */
export function listPatients(params: PatientListParams = {}) {
  return get<PatientRead[]>('/api/patients', { ...params })
}

/** `GET /api/patients/{patient_id}` */
export function getPatient(patientId: string) {
  return get<PatientRead>(`/api/patients/${patientId}`)
}

/** `POST /api/patients` - doctor only. */
export function createPatient(payload: PatientCreate) {
  return post<PatientRead>('/api/patients', payload)
}

/** `PUT /api/patients/{patient_id}` - `patient_code` is immutable. */
export function updatePatient(patientId: string, payload: PatientUpdate) {
  return put<PatientRead>(`/api/patients/${patientId}`, payload)
}

/** `GET /api/patients/{patient_id}/timeline` */
export function getPatientTimeline(patientId: string) {
  return get<TimelineResponse>(`/api/patients/${patientId}/timeline`)
}

/**
 * `GET /api/patients/{patient_id}/timeline/{date}`
 *
 * Called when the doctor clicks a timeline date. The backend does the grouping
 * and returns every consultation, investigation, medication, follow-up and
 * document for that day - the client never filters the timeline itself.
 */
export function getPatientDateContext(patientId: string, date: string) {
  return get<DateContext>(`/api/patients/${patientId}/timeline/${encodeURIComponent(date)}`)
}

/**
 * `POST /api/patients/{patient_id}/timeline/{date}/summarize` - doctor only.
 *
 * The request only names the patient and the date; the backend decides what is
 * in scope and gathers it. Returns 503 when no AI provider is configured.
 */
export function summarizePatientDate(
  patientId: string,
  date: string,
  payload: DateSummaryRequest = {},
) {
  return post<DateSummary>(
    `/api/patients/${patientId}/timeline/${encodeURIComponent(date)}/summarize`,
    payload,
  )
}