import { useCallback } from 'react'
import { useSearchParams } from 'react-router-dom'
import { FlaskConical } from 'lucide-react'
import * as investigationsApi from '@/api/investigations'
import { PageHeader } from '@/components/layout/PageHeader'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { EmptyState } from '@/components/ui/EmptyState'
import { SelectField } from '@/components/ui/FormFields'
import { StatusBadge } from '@/components/ui/StatusBadges'
import { SkeletonTable } from '@/components/ui/Spinner'
import { useApi } from '@/hooks/useApi'
import { INVESTIGATION_STATUSES } from '@/utils/permissions'
import { formatDate, humanise } from '@/utils/formatters'
import type { InvestigationListParams, InvestigationStatus } from '@/types/api'

const STATUS_OPTIONS = INVESTIGATION_STATUSES.map((value) => ({ value, label: humanise(value) }))

export default function InvestigationsPage() {
  const [params, setParams] = useSearchParams()
  const statusFilter = (params.get('status') as InvestigationStatus | null) ?? ''
  const patientFilter = params.get('patient_id') ?? ''

  const listParams: InvestigationListParams = {
    status: statusFilter || undefined,
    patient_id: patientFilter || undefined,
    limit: 100,
  }
  const key = JSON.stringify(listParams)
  const loader = useCallback(
    () => investigationsApi.listInvestigations(listParams),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [key],
  )

  const { data, isLoading, error, reload } = useApi(loader, [key])
  const investigations = data ?? []

  function setFilter(next: Partial<Record<'status' | 'patient_id', string>>) {
    const merged = { status: statusFilter, patient_id: patientFilter, ...next }
    const clean = Object.entries(merged).filter(([, v]) => v) as [string, string][]
    setParams(Object.fromEntries(clean), { replace: true })
  }

  return (
    <>
      <PageHeader
        title="Investigations"
        subtitle="Imaging and lab tests ordered for your patients."
        breadcrumbs={[{ label: 'Dashboard', to: '/doctor/dashboard' }, { label: 'Investigations' }]}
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
          ) : investigations.length === 0 ? (
            <EmptyState
              icon={<FlaskConical size={22} aria-hidden="true" />}
              title="No investigations"
              body="Investigations recorded for your patients will appear here."
            />
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Patient</th>
                    <th>Investigation</th>
                    <th>Category</th>
                    <th>Date</th>
                    <th>Status</th>
                    <th>Result summary</th>
                  </tr>
                </thead>
                <tbody>
                  {investigations.map((investigation) => (
                    <tr key={investigation.id}>
                      <td className="table__primary">{investigation.patient_name ?? '—'}</td>
                      <td className="small">{investigation.name}</td>
                      <td className="small muted">{investigation.category ?? '—'}</td>
                      <td className="small muted">{formatDate(investigation.investigation_date)}</td>
                      <td>
                        {investigation.status ? (
                          <StatusBadge status={investigation.status} />
                        ) : (
                          <span className="subtle">—</span>
                        )}
                      </td>
                      <td className="small muted truncate" style={{ maxWidth: 260 }}>
                        {investigation.result_summary ?? '—'}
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