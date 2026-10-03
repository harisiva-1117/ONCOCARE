/** Investigations - see /docs Investigations tag. */
import { get, post, put } from './client'
import type {
  InvestigationCreate,
  InvestigationListParams,
  InvestigationRead,
  InvestigationUpdate,
} from '@/types/api'

/** `GET /api/investigations` */
export function listInvestigations(params: InvestigationListParams = {}) {
  return get<InvestigationRead[]>('/api/investigations', { ...params })
}

/** `POST /api/investigations` - doctor only. */
export function createInvestigation(payload: InvestigationCreate) {
  return post<InvestigationRead>('/api/investigations', payload)
}

/** `PUT /api/investigations/{investigation_id}` */
export function updateInvestigation(
  investigationId: string,
  payload: InvestigationUpdate,
) {
  return put<InvestigationRead>(`/api/investigations/${investigationId}`, payload)
}