/**
 * Per-patient consultation summaries for the doctor patient list.
 *
 * GET /api/patients returns demographics only - no condition, last visit, next
 * follow-up or status. Those live on GET /api/consultations/{id}/summary, which
 * is per patient. To fill those columns without changing the backend we fan out
 * one summary call per rendered row.
 *
 * N+1 mitigation:
 *  - only the patients actually on screen are requested;
 *  - requests run with bounded concurrency rather than all at once;
 *  - one failure degrades that single row instead of failing the table.
 */
import { useEffect, useRef, useState } from 'react'
import * as consultationsApi from '@/api/consultations'
import type { ConsultationSummary } from '@/types/api'

/** How many summary requests may be in flight at once. */
const CONCURRENCY = 4

export type PatientSummaryMap = Record<string, ConsultationSummary | 'error'>

function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = []
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size))
  return out
}

export function usePatientSummaries(patientIds: string[]): PatientSummaryMap {
  const [summaries, setSummaries] = useState<PatientSummaryMap>({})
  // Guards against a fast re-render issuing the same fan-out twice.
  const requested = useRef(new Set<string>())
  const key = patientIds.join(',')

  useEffect(() => {
    /*
      Forget patients that have left the list *before* deciding what to fetch.
      The eviction has to happen here rather than in the cache-trimming effect
      below: effects run in declaration order, so the fetch effect sees this
      commit's id list first. Without this, an id stayed in `requested` forever
      while its summary was trimmed away, and re-adding that patient (clearing a
      search, changing page) left the row stuck on its skeleton because the id
      looked "already requested".
    */
    const live = new Set(patientIds)
    for (const id of requested.current) {
      if (!live.has(id)) requested.current.delete(id)
    }

    const ids = patientIds.filter((id) => id && !requested.current.has(id))
    if (ids.length === 0) return

    ids.forEach((id) => requested.current.add(id))
    let cancelled = false

    async function run() {
      for (const group of chunk(ids, CONCURRENCY)) {
        await Promise.all(
          group.map(async (id) => {
            try {
              const summary = await consultationsApi.getConsultationSummary(id)
              if (!cancelled) {
                setSummaries((prev) => ({ ...prev, [id]: summary }))
              }
            } catch {
              // A single unavailable summary should not break the whole table.
              if (!cancelled) {
                setSummaries((prev) => ({ ...prev, [id]: 'error' }))
              }
            }
          }),
        )
      }
    }

    void run()
    return () => {
      cancelled = true
    }
    // `key` is the stable identity of the id list.
  }, [key])

  // Drop summaries for patients that have left the list, so the map cannot grow
  // without bound while the clinician pages through results.
  useEffect(() => {
    const live = new Set(patientIds)
    setSummaries((prev) => {
      const next: PatientSummaryMap = {}
      let changed = false
      for (const [id, value] of Object.entries(prev)) {
        if (live.has(id)) next[id] = value
        else changed = true
      }
      return changed ? next : prev
    })
  }, [key])

  return summaries
}
