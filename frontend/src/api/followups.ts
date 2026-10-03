/** Follow-ups - Use Case 01. See /docs Follow-ups tag. */
import { del, get, post, put } from './client'
import type {
  FollowupCreate,
  FollowupListParams,
  FollowupRead,
  FollowupStats,
  FollowupUpdate,
} from '@/types/api'

/** `GET /api/followups` - scoped to the caller, filterable. */
export function listFollowups(params: FollowupListParams = {}) {
  return get<FollowupRead[]>('/api/followups', { ...params })
}

/** `GET /api/followups/pending` */
export function listPendingFollowups() {
  return get<FollowupRead[]>('/api/followups/pending')
}

/** `GET /api/followups/missed` */
export function listMissedFollowups() {
  return get<FollowupRead[]>('/api/followups/missed')
}

/** `GET /api/followups/stats` */
export function getFollowupStats() {
  return get<FollowupStats>('/api/followups/stats')
}

/** `GET /api/followups/{followup_id}` */
export function getFollowup(followupId: string) {
  return get<FollowupRead>(`/api/followups/${followupId}`)
}

/**
 * `POST /api/followups` - doctor only.
 *
 * `doctor_id` and `patient_id` ownership rules are enforced server-side: the
 * UI never sends `doctor_id`.
 */
export function createFollowup(payload: FollowupCreate) {
  return post<FollowupRead>('/api/followups', payload)
}

/** `PUT /api/followups/{followup_id}` - doctor only. */
export function updateFollowup(followupId: string, payload: FollowupUpdate) {
  return put<FollowupRead>(`/api/followups/${followupId}`, payload)
}

/** `DELETE /api/followups/{followup_id}` - doctor only. */
export function deleteFollowup(followupId: string) {
  return del<void>(`/api/followups/${followupId}`)
}