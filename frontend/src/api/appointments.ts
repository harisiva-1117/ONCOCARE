/** Appointments - see /docs Appointments tag. */
import { get, patch, post, put } from './client'
import type {
  AppointmentCreate,
  AppointmentListParams,
  AppointmentRead,
  AppointmentStatusUpdate,
  AppointmentUpdate,
} from '@/types/api'

/** `GET /api/appointments` - filter by patient, status, type or date window. */
export function listAppointments(params: AppointmentListParams = {}) {
  return get<AppointmentRead[]>('/api/appointments', { ...params })
}

/** `GET /api/appointments/{appointment_id}` */
export function getAppointment(appointmentId: string) {
  return get<AppointmentRead>(`/api/appointments/${appointmentId}`)
}

/** `POST /api/appointments` - doctor only. `doctor_id` may be omitted. */
export function createAppointment(payload: AppointmentCreate) {
  return post<AppointmentRead>('/api/appointments', payload)
}

/** `PUT /api/appointments/{appointment_id}` */
export function updateAppointment(appointmentId: string, payload: AppointmentUpdate) {
  return put<AppointmentRead>(`/api/appointments/${appointmentId}`, payload)
}

/** `PATCH /api/appointments/{appointment_id}/status` */
export function updateAppointmentStatus(
  appointmentId: string,
  payload: AppointmentStatusUpdate,
) {
  return patch<AppointmentRead>(`/api/appointments/${appointmentId}/status`, payload)
}