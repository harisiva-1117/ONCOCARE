import { useCallback, useState } from 'react'
import * as appointmentsApi from '@/api/appointments'
import * as consultationsApi from '@/api/consultations'
import * as documentsApi from '@/api/documents'
import * as followupsApi from '@/api/followups'
import * as investigationsApi from '@/api/investigations'
import * as medicationsApi from '@/api/medications'
import { PageHeader, type Crumb } from '@/components/layout/PageHeader'
import { DocumentViewer } from '@/components/doctor/DocumentViewer'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { EmptyState } from '@/components/ui/EmptyState'
import {
  AppointmentStatusBadge,
  FollowupStatusBadge,
  PriorityBadge,
  StatusBadge,
} from '@/components/ui/StatusBadges'
import { SkeletonTable } from '@/components/ui/Spinner'
import { useApi } from '@/hooks/useApi'
import { useAuth } from '@/hooks/useAuth'
import { formatDate, formatDateTime, formatRelativeDay, humanise } from '@/utils/formatters'
import type { DocumentRead } from '@/types/api'
import { CalendarDays, ClipboardCheck, ClipboardList, FileText, FlaskConical, Pill } from 'lucide-react'

/**
 * The patient portal has no record ids to route by, so each record type is
 * served from the signed-in patient's own id (from GET /api/auth/me). The
 * backend scopes these list endpoints to the caller, so no patient filter is
 * sent.
 */
type RecordKind = 'appointments' | 'followups' | 'consultations' | 'investigations' | 'medications' | 'documents'

const CONFIG: Record<
  RecordKind,
  {
    title: string
    subtitle: string
    crumb: string
    icon: typeof CalendarDays
    empty: string
  }
> = {
  appointments: {
    title: 'My appointments',
    subtitle: 'Visits scheduled with your doctor.',
    crumb: 'Appointments',
    icon: CalendarDays,
    empty: 'No appointments have been scheduled yet.',
  },
  followups: {
    title: 'My follow-ups',
    subtitle: 'Recovery check-ins your doctor has planned.',
    crumb: 'Follow-ups',
    icon: ClipboardCheck,
    empty: 'No follow-ups have been assigned yet.',
  },
  consultations: {
    title: 'My consultations',
    subtitle: 'Notes recorded during your visits.',
    crumb: 'Consultations',
    icon: ClipboardList,
    empty: 'No consultations recorded yet.',
  },
  investigations: {
    title: 'My investigations',
    subtitle: 'Imaging and lab tests ordered for you.',
    crumb: 'Investigations',
    icon: FlaskConical,
    empty: 'No investigations have been ordered yet.',
  },
  medications: {
    title: 'My medications',
    subtitle: 'Medications prescribed to you.',
    crumb: 'Medications',
    icon: Pill,
    empty: 'No medications have been prescribed yet.',
  },
  documents: {
    title: 'My documents',
    subtitle: 'Reports and scans on your record.',
    crumb: 'Documents',
    icon: FileText,
    empty: 'No documents have been uploaded yet.',
  },
}

export function PatientRecordsPage({ kind }: { kind: RecordKind }) {
  const { user } = useAuth()
  const patientId = user?.patient_id ?? ''
  const config = CONFIG[kind]
  const [viewerDoc, setViewerDoc] = useState<DocumentRead | null>(null)

  const loader = useCallback(async () => {
    if (!patientId) return []
    const params = { limit: 100 } as const
    switch (kind) {
      case 'appointments':
        return appointmentsApi.listAppointments(params)
      case 'followups':
        return followupsApi.listFollowups(params)
      case 'consultations':
        return consultationsApi.listConsultations(params)
      case 'investigations':
        return investigationsApi.listInvestigations(params)
      case 'medications':
        return medicationsApi.listMedications(params)
      case 'documents':
        return documentsApi.listPatientDocuments(patientId)
    }
  }, [kind, patientId])

  const { data, isLoading, error, reload } = useApi<unknown[]>(loader, [kind, patientId])

  const breadcrumbs: Crumb[] = [
    { label: 'Overview', to: '/patient/dashboard' },
    { label: config.crumb },
  ]

  if (!patientId) {
    return (
      <>
        <PageHeader title={config.title} breadcrumbs={breadcrumbs} />
        <Alert variant="warning">
          Your account is not linked to a patient record yet. Contact the hospital to have your record
          associated with your login.
        </Alert>
      </>
    )
  }

  return (
    <>
      <PageHeader title={config.title} subtitle={config.subtitle} breadcrumbs={breadcrumbs} />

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
          ) : !data || data.length === 0 ? (
            <EmptyState icon={<config.icon size={22} aria-hidden="true" />} title={config.empty} />
          ) : (
            <div className="table-wrap">
              <RecordTable
                kind={kind}
                rows={data}
                onOpenDocument={kind === 'documents' ? setViewerDoc : undefined}
              />
            </div>
          )}
        </div>
      </Card>

      {viewerDoc ? (
        <DocumentViewer document={viewerDoc} onClose={() => setViewerDoc(null)} />
      ) : null}
    </>
  )
}

function RecordTable({
  kind,
  rows,
  onOpenDocument,
}: {
  kind: RecordKind
  rows: unknown[]
  onOpenDocument?: (document: DocumentRead) => void
}) {
  switch (kind) {
    case 'appointments':
      return (
        <table className="table">
          <thead>
            <tr>
              <th>When</th>
              <th>Type</th>
              <th>Reason</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const item = row as {
                id: string
                appointment_date: string
                appointment_type: string
                reason?: string | null
                status: string
              }
              return (
                <tr key={item.id}>
                  <td className="table__primary">{formatDateTime(item.appointment_date)}</td>
                  <td className="small">{humanise(item.appointment_type)}</td>
                  <td className="small muted">{item.reason ?? '—'}</td>
                  <td>
                    <AppointmentStatusBadge status={item.status} />
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      )

    case 'followups':
      return (
        <table className="table">
          <thead>
            <tr>
              <th>Due date</th>
              <th>Priority</th>
              <th>Status</th>
              <th>Notes</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const item = row as {
                id: string
                followup_date: string
                priority?: string | null
                status: string
                notes?: string | null
              }
              return (
                <tr key={item.id}>
                  <td className="table__primary">
                    {formatDate(item.followup_date)}
                    <span className="cell-sub" style={{ display: 'block' }}>
                      {formatRelativeDay(item.followup_date)}
                    </span>
                  </td>
                  <td>
                    <PriorityBadge priority={item.priority ?? null} />
                  </td>
                  <td>
                    <FollowupStatusBadge status={item.status} />
                  </td>
                  <td className="small muted truncate" style={{ maxWidth: 260 }}>
                    {item.notes ?? '—'}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      )

    case 'consultations':
      return (
        <table className="table">
          <thead>
            <tr>
              <th>Date</th>
              <th>Complaint</th>
              <th>Diagnosis</th>
              <th>Plan</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const item = row as {
                id: string
                consultation_date: string
                chief_complaint?: string | null
                diagnosis?: string | null
                treatment_plan?: string | null
              }
              return (
                <tr key={item.id}>
                  <td className="table__primary">{formatDate(item.consultation_date)}</td>
                  <td className="small truncate" style={{ maxWidth: 200 }}>
                    {item.chief_complaint ?? '—'}
                  </td>
                  <td className="small truncate" style={{ maxWidth: 200 }}>
                    {item.diagnosis ?? '—'}
                  </td>
                  <td className="small truncate" style={{ maxWidth: 240 }}>
                    {item.treatment_plan ?? '—'}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      )

    case 'investigations':
      return (
        <table className="table">
          <thead>
            <tr>
              <th>Test</th>
              <th>Type</th>
              <th>Ordered</th>
              <th>Status</th>
              <th>Findings</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const item = row as {
                id: string
                name: string
                category: string | null
                investigation_date: string | null
                status: string | null
                result_summary: string | null
              }
              return (
                <tr key={item.id}>
                  <td className="table__primary">{item.name}</td>
                  <td className="small muted">{item.category ?? '—'}</td>
                  <td className="small muted">{formatDate(item.investigation_date)}</td>
                  <td>
                    <StatusBadge status={item.status} />
                  </td>
                  <td className="small muted truncate" style={{ maxWidth: 240 }}>
                    {item.result_summary ?? '—'}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      )

    case 'medications':
      return (
        <table className="table">
          <thead>
            <tr>
              <th>Medication</th>
              <th>Dosage</th>
              <th>Frequency</th>
              <th>Period</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const item = row as {
                id: string
                name: string
                dosage?: string | null
                frequency: string | null
                start_date: string
                end_date?: string | null
                status: string
              }
              return (
                <tr key={item.id}>
                  <td className="table__primary">{item.name}</td>
                  <td className="small muted">{item.dosage ?? '—'}</td>
                  <td className="small muted">{item.frequency ? humanise(item.frequency) : '—'}</td>
                  <td className="small muted">
                    {formatDate(item.start_date)}
                    {item.end_date ? ` – ${formatDate(item.end_date)}` : ''}
                  </td>
                  <td>
                    <StatusBadge status={item.status} />
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      )

    case 'documents':
      return (
        <table className="table">
          <thead>
            <tr>
              <th>File</th>
              <th>Type</th>
              <th>Uploaded</th>
              <th>Status</th>
              <th aria-label="Actions" />
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const item = row as DocumentRead
              return (
                <tr key={item.id}>
                  <td className="table__primary">{item.file_name}</td>
                  <td className="small muted">{humanise(item.document_type)}</td>
                  <td className="small muted">{formatDateTime(item.created_at)}</td>
                  <td>
                    <StatusBadge status={item.processing_status} />
                  </td>
                  <td style={{ textAlign: 'right' }}>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => onOpenDocument?.(item)}
                    >
                      View
                    </Button>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      )
  }
}

export function PatientAppointmentsPage() {
  return <PatientRecordsPage kind="appointments" />
}
export function PatientFollowupsPage() {
  return <PatientRecordsPage kind="followups" />
}
export function PatientConsultationsPage() {
  return <PatientRecordsPage kind="consultations" />
}
export function PatientInvestigationsPage() {
  return <PatientRecordsPage kind="investigations" />
}
export function PatientMedicationsPage() {
  return <PatientRecordsPage kind="medications" />
}
export function PatientDocumentsPage() {
  return <PatientRecordsPage kind="documents" />
}