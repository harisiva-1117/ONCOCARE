import { useCallback } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Pill } from 'lucide-react'
import * as medicationsApi from '@/api/medications'
import { PageHeader } from '@/components/layout/PageHeader'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { EmptyState } from '@/components/ui/EmptyState'
import { SelectField } from '@/components/ui/FormFields'
import { StatusBadge } from '@/components/ui/StatusBadges'
import { SkeletonTable } from '@/components/ui/Spinner'
import { useApi } from '@/hooks/useApi'
import { MEDICATION_STATUSES } from '@/utils/permissions'
import { formatDate, humanise } from '@/utils/formatters'
import type { MedicationListParams, MedicationStatus } from '@/types/api'

const STATUS_OPTIONS = MEDICATION_STATUSES.map((value) => ({ value, label: humanise(value) }))

export default function MedicationsPage() {
  const [params, setParams] = useSearchParams()
  const statusFilter = (params.get('status') as MedicationStatus | null) ?? ''
  const patientFilter = params.get('patient_id') ?? ''
  const activeOnly = params.get('active_only') === 'true'

  const listParams: MedicationListParams = {
    status: statusFilter || undefined,
    patient_id: patientFilter || undefined,
    active_only: activeOnly || undefined,
    limit: 100,
  }
  const key = JSON.stringify(listParams)
  const loader = useCallback(
    () => medicationsApi.listMedications(listParams),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [key],
  )

  const { data, isLoading, error, reload } = useApi(loader, [key])
  const medications = data ?? []

  function setFilter(next: Partial<Record<'status' | 'patient_id' | 'active_only', string>>) {
    const merged = {
      status: statusFilter,
      patient_id: patientFilter,
      active_only: activeOnly ? 'true' : '',
      ...next,
    }
    const clean = Object.entries(merged).filter(([, v]) => v) as [string, string][]
    setParams(Object.fromEntries(clean), { replace: true })
  }

  return (
    <>
      <PageHeader
        title="Medications"
        subtitle="Prescriptions and their current status."
        breadcrumbs={[{ label: 'Dashboard', to: '/doctor/dashboard' }, { label: 'Medications' }]}
      />

      <Card flush>
        <div className="filter-bar">
          <SelectField
            label="Status"
            options={STATUS_OPTIONS}
            placeholder="All statuses"
            value={statusFilter}
            onChange={(event) => setFilter({ status: event.target.value })}
          />
          <div className="field">
            <span className="field__label">&nbsp;</span>
            <label className="checkbox" style={{ paddingTop: 8 }}>
              <input
                type="checkbox"
                checked={activeOnly}
                onChange={(event) =>
                  setFilter({ active_only: event.target.checked ? 'true' : '' })
                }
              />
              <span className="small">Active only</span>
            </label>
          </div>
          {patientFilter ? (
            <Button variant="secondary" onClick={() => setFilter({ patient_id: '' })}>
              Clear patient filter
            </Button>
          ) : null}
        </div>

        <div className="card__body">
          {error ? (
            <Alert variant="error">
              {error.message}
              <div style={{ marginTop: 8 }}>
                <Button variant="secondary" size="sm" onClick={reload}>
                  Retry
                </Button>
              </div>
            </Alert>
          ) : isLoading ? (
            <SkeletonTable rows={6} columns={5} />
          ) : medications.length === 0 ? (
            <EmptyState
              icon={<Pill size={22} aria-hidden="true" />}
              title="No medications"
              body="Prescriptions recorded for your patients will appear here."
            />
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Patient</th>
                    <th>Medication</th>
                    <th>Dosage</th>
                    <th>Frequency</th>
                    <th>Route</th>
                    <th>Period</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {medications.map((medication) => (
                    <tr key={medication.id}>
                      <td className="table__primary">{medication.patient_name ?? '—'}</td>
                      <td className="small">{medication.name}</td>
                      <td className="small muted">{medication.dosage ?? '—'}</td>
                      <td className="small muted">
                        {medication.frequency ? humanise(medication.frequency) : '—'}
                      </td>
                      <td className="small muted">{medication.route ?? '—'}</td>
                      <td className="small muted">
                        {formatDate(medication.start_date)}
                        {medication.end_date ? ` – ${formatDate(medication.end_date)}` : ''}
                      </td>
                      <td>
                        {medication.status ? (
                          <StatusBadge status={medication.status} />
                        ) : (
                          <span className="subtle">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </Card>
    </>
  )
}