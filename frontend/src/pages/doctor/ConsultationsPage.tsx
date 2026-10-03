import { useCallback } from 'react'
import { useSearchParams } from 'react-router-dom'
import { ClipboardList } from 'lucide-react'
import * as consultationsApi from '@/api/consultations'
import { PageHeader } from '@/components/layout/PageHeader'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { EmptyState } from '@/components/ui/EmptyState'
import { SkeletonTable } from '@/components/ui/Spinner'
import { useApi } from '@/hooks/useApi'
import { formatDate } from '@/utils/formatters'
import type { ConsultationListParams } from '@/types/api'

export default function ConsultationsPage() {
  const [params, setParams] = useSearchParams()
  const patientFilter = params.get('patient_id') ?? ''

  const listParams: ConsultationListParams = {
    patient_id: patientFilter || undefined,
    limit: 100,
  }
  const key = JSON.stringify(listParams)
  const loader = useCallback(
    () => consultationsApi.listConsultations(listParams),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [key],
  )

  const { data, isLoading, error, reload } = useApi(loader, [key])
  const consultations = data ?? []

  return (
    <>
      <PageHeader
        title="Consultations"
        subtitle="Every clinical note recorded for your patients."
        breadcrumbs={[{ label: 'Dashboard', to: '/doctor/dashboard' }, { label: 'Consultations' }]}
        actions={
          patientFilter ? (
            <Button
              variant="secondary"
              onClick={() => setParams({}, { replace: true })}
            >
              Clear patient filter
            </Button>
          ) : null
        }
      />

      <Card flush>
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
            <SkeletonTable rows={6} columns={4} />
          ) : consultations.length === 0 ? (
            <EmptyState
              icon={<ClipboardList size={22} aria-hidden="true" />}
              title="No consultations"
              body="Consultations recorded for your patients will appear here."
            />
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Patient</th>
                    <th>Date</th>
                    <th>Chief complaint</th>
                    <th>Summary</th>
                    <th>Pending actions</th>
                  </tr>
                </thead>
                <tbody>
                  {consultations.map((consultation) => (
                    <tr key={consultation.id}>
                      <td className="table__primary">{consultation.patient_name ?? '—'}</td>
                      <td className="small muted">{formatDate(consultation.consultation_date)}</td>
                      <td className="small truncate" style={{ maxWidth: 200 }}>
                        {consultation.chief_complaint ?? '—'}
                      </td>
                      <td className="small truncate" style={{ maxWidth: 240 }}>
                        {consultation.summary ?? '—'}
                      </td>
                      <td className="small muted truncate" style={{ maxWidth: 200 }}>
                        {consultation.pending_actions ?? '—'}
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