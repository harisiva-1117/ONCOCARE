/** Dashboard loading for both portals. */
import { useCallback } from 'react'
import * as dashboardApi from '@/api/dashboard'
import { useApi } from './useApi'

export function useDoctorDashboard() {
  const loader = useCallback(() => dashboardApi.getDoctorDashboard(), [])
  return useApi(loader)
}

export function usePatientDashboard() {
  const loader = useCallback(() => dashboardApi.getPatientDashboard(), [])
  return useApi(loader)
}

/**
 * Follow-up aggregates for Doctor Analytics.
 *
 * `GET /api/dashboard/doctor/followup-stats` is a separate call from the main
 * dashboard, so Analytics composes both. Every count it returns is nullable, so
 * the page must handle nulls rather than treating them as zero.
 */
export function useFollowupStats() {
  const loader = useCallback(() => dashboardApi.getDoctorFollowupStats(), [])
  return useApi(loader)
}