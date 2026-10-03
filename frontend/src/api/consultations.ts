/** Consultations, readiness (Use Case 02) and the care timeline. */
import { del, get, post, put } from './client'
import type {
  ConsultationCreate,
  ConsultationListParams,
  ConsultationRead,
  ConsultationReadiness,
  ConsultationSummary,
  ConsultationUpdate,
  TimelineResponse,
} from '@/types/api'

/** `GET /api/consultations` */
export function listConsultations(params: ConsultationListParams = {}) {
  return get<ConsultationRead[]>('/api/consultations', { ...params })
}

/** `GET /api/consultations/{consultation_id}` */
export function getConsultation(consultationId: string) {
  return get<ConsultationRead>(`/api/consultations/${consultationId}`)
}

/** `POST /api/consultations` - doctor only. `doctor_id` may be omitted. */
export function createConsultation(payload: ConsultationCreate) {
  return post<ConsultationRead>('/api/consultations', payload)
}

/** `PUT /api/consultations/{consultation_id}` */
export function updateConsultation(consultationId: string, payload: ConsultationUpdate) {
  return put<ConsultationRead>(`/api/consultations/${consultationId}`, payload)
}

/** `DELETE /api/consultations/{consultation_id}` */
export function deleteConsultation(consultationId: string) {
  return del<void>(`/api/consultations/${consultationId}`)
}

/**
 * `GET /api/consultations/{patient_id}/readiness`
 *
 * The aggregated, deterministic pre-consultation brief. `readiness_score` and
 * `ready_for_consultation` are computed by the backend and rendered as-is.
 */
export function getReadiness(patientId: string) {
  return get<ConsultationReadiness>(`/api/consultations/${patientId}/readiness`)
}

/** `GET /api/consultations/{patient_id}/timeline` */
export function getConsultationTimeline(patientId: string) {
  return get<TimelineResponse>(`/api/consultations/${patientId}/timeline`)
}

/** `GET /api/consultations/{patient_id}/summary` */
export function getConsultationSummary(patientId: string) {
  return get<ConsultationSummary>(`/api/consultations/${patientId}/summary`)
}