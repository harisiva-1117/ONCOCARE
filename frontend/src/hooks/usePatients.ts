/** Patient list + single patient loading. */
import { useCallback, useMemo, useState } from 'react'
import * as patientsApi from '@/api/patients'
import { useApi } from './useApi'

export function usePatients() {
  const [search, setSearch] = useState('')
  const [committedSearch, setCommittedSearch] = useState('')

  const loader = useCallback(
    () => patientsApi.listPatients({ search: committedSearch || undefined, limit: 100 }),
    [committedSearch],
  )

  const state = useApi(loader, [committedSearch])
  const patients = useMemo(() => state.data ?? [], [state.data])

  /** Debounce-free: filtering happens on submit or as the user clears the box. */
  const applySearch = useCallback((value: string) => {
    setSearch(value)
    setCommittedSearch(value.trim())
  }, [])

  return { ...state, patients, search, applySearch }
}

export function usePatient(patientId: string | undefined) {
  const loader = useCallback(() => {
    if (!patientId) return Promise.reject(new Error('Missing patient id'))
    return patientsApi.getPatient(patientId)
  }, [patientId])

  return useApi(loader, [patientId])
}