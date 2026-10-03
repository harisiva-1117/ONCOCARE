/** Dashboards - see /docs Dashboard tag. */
import { get } from './client'
import type { DoctorDashboard, FollowupStats, PatientDashboard } from '@/types/api'

/** `GET /api/dashboard/doctor` - doctor only. */
export function getDoctorDashboard() {
  return get<DoctorDashboard>('/api/dashboard/doctor')
}

/** `GET /api/dashboard/doctor/followup-stats` - doctor only. */
export function getDoctorFollowupStats() {
  return get<FollowupStats>('/api/dashboard/doctor/followup-stats')
}

/** `GET /api/dashboard/patient` - patient only. */
export function getPatientDashboard() {
  return get<PatientDashboard>('/api/dashboard/patient')
}