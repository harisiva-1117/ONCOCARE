/** Medications - see /docs Medications tag. */
import { get, post, put } from './client'
import type {
  MedicationCreate,
  MedicationListParams,
  MedicationRead,
  MedicationUpdate,
} from '@/types/api'

/** `GET /api/medications` */
export function listMedications(params: MedicationListParams = {}) {
  return get<MedicationRead[]>('/api/medications', { ...params })
}

/** `POST /api/medications` - doctor only. */
export function createMedication(payload: MedicationCreate) {
  return post<MedicationRead>('/api/medications', payload)
}

/** `PUT /api/medications/{medication_id}` */
export function updateMedication(medicationId: string, payload: MedicationUpdate) {
  return put<MedicationRead>(`/api/medications/${medicationId}`, payload)
}