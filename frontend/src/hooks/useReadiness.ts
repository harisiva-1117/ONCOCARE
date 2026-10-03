import { useEffect, useState } from 'react'
import { getReadiness } from '@/api/consultations'
import type { ConsultationReadiness } from '@/types/api'

/**
 * Readiness brief for the signed-in patient.
 *
 * GET /api/consultations/{patient_id}/readiness is readable by the patient for
 * their own record, so `readiness_score` here is computed by the backend - it is
 * not a client-side guess.
 *
 * `readiness_score` is nullable: when the backend cannot derive a score it
 * returns null, and the UI must say so rather than showing 0%.
 */
export function useReadiness(patientId: string | undefined | null) {
  const [data, setData] = useState<ConsultationReadiness | null>(null)
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!patientId) return

    let cancelled = false
    setIsLoading(true)
    setError(null)

    getReadiness(patientId)
      .then((result) => {
        if (!cancelled) setData(result)
      })
      .catch((err: unknown) => {
        if (cancelled) return
        setData(null)
        // Non-fatal: the rest of the dashboard does not depend on this.
        setError(err instanceof Error ? err.message : 'Readiness score unavailable.')
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [patientId])

  return { data, isLoading, error }
}
