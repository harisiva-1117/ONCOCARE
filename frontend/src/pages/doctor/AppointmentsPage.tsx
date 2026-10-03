import { useCallback, useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { CalendarDays } from 'lucide-react'
import * as appointmentsApi from '@/api/appointments'
import * as patientsApi from '@/api/patients'
import { toApiError, type ApiError } from '@/api/client'
import { PageHeader } from '@/components/layout/PageHeader'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { EmptyState } from '@/components/ui/EmptyState'
import { Modal } from '@/components/ui/Modal'
import { SelectField, TextAreaField, TextField } from '@/components/ui/FormFields'
import { AppointmentStatusBadge } from '@/components/ui/StatusBadges'
import { SkeletonTable } from '@/components/ui/Spinner'
import { useApi } from '@/hooks/useApi'
import { APPOINTMENT_STATUSES, APPOINTMENT_TYPES } from '@/utils/permissions'
import { formatDateTime, humanise } from '@/utils/formatters'
import type { AppointmentCreate, AppointmentListParams, AppointmentStatus } from '@/types/api'

const STATUS_OPTIONS = APPOINTMENT_STATUSES.map((value) => ({ value, label: humanise(value) }))

const EMPTY = {
  patient_id: '',
  appointment_date: '',
  appointment_type: 'new_consultation' as AppointmentCreate['appointment_type'],
  reason: '',
  location: '',
  notes: '',
  status: 'scheduled' as AppointmentStatus,
}

export default function AppointmentsPage() {
  const [params, setParams] = useSearchParams()
  const statusFilter = (params.get('status') as AppointmentStatus | null) ?? ''
  const typeFilter = params.get('appointment_type') ?? ''
  const patientFilter = params.get('patient_id') ?? ''

  const listParams: AppointmentListParams = {
    status: statusFilter || undefined,
    appointment_type: (typeFilter || undefined) as AppointmentListParams['appointment_type'],
    patient_id: patientFilter || undefined,
    limit: 100,
  }
  const key = JSON.stringify(listParams)
  const loader = useCallback(
    () => appointmentsApi.listAppointments(listParams),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [key],
  )

  const { data, isLoading, error, reload } = useApi(loader, [key])
  const [isEditorOpen, setIsEditorOpen] = useState(false)

  const appointments = data ?? []

  function setFilter(next: Partial<Record<'status' | 'appointment_type' | 'patient_id', string>>) {
    const merged = {
      status: statusFilter,
      appointment_type: typeFilter,
      patient_id: patientFilter,
      ...next,
    }
    const clean = Object.entries(merged).filter(([, v]) => v) as [string, string][]
    setParams(Object.fromEntries(clean), { replace: true })
  }

  return (
    <>
      <PageHeader
        title="Appointments"
        subtitle="Schedule and track patient visits."
        breadcrumbs={[{ label: 'Dashboard', to: '/doctor/dashboard' }, { label: 'Appointments' }]}
        actions={
          <Button icon={<CalendarDays size={16} aria-hidden="true" />} onClick={() => setIsEditorOpen(true)}>
            New appointment
          </Button>
        }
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
          <SelectField
            label="Type"
            options={APPOINTMENT_TYPES.map((value) => ({ value, label: humanise(value) }))}
            placeholder="All types"
            value={typeFilter}
            onChange={(event) => setFilter({ appointment_type: event.target.value })}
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
          ) : appointments.length === 0 ? (
            <EmptyState
              icon={<CalendarDays size={22} aria-hidden="true" />}
              title="No appointments"
              body="Schedule an appointment to see it listed here."
              actionLabel="New appointment"
              onAction={() => setIsEditorOpen(true)}
            />
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Patient</th>
                    <th>When</th>
                    <th>Type</th>
                    <th>Status</th>
                    <th>Reason</th>
                    <th aria-label="Change status" />
                  </tr>
                </thead>
                <tbody>
                  {appointments.map((appointment) => (
                    <tr key={appointment.id}>
                      <td className="table__primary">{appointment.patient_name ?? '—'}</td>
                      <td className="small muted">{formatDateTime(appointment.appointment_date)}</td>
                      <td className="small">{humanise(appointment.appointment_type)}</td>
                      <td>
                        {appointment.status ? (
                          <AppointmentStatusBadge status={appointment.status} />
                        ) : (
                          <span className="subtle">—</span>
                        )}
                      </td>
                      <td className="small muted truncate" style={{ maxWidth: 220 }}>
                        {appointment.reason ?? '—'}
                      </td>
                      <td className="right nowrap">
                        <StatusSelect
                          appointmentId={appointment.id}
                          current={appointment.status}
                          onDone={reload}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </Card>

      <AppointmentEditor
        isOpen={isEditorOpen}
        defaultPatientId={patientFilter}
        onClose={() => setIsEditorOpen(false)}
        onSaved={() => {
          setIsEditorOpen(false)
          reload()
        }}
      />
    </>
  )
}

/** Inline status changer; the API decides which transitions are allowed. */
function StatusSelect({
  appointmentId,
  current,
  onDone,
}: {
  appointmentId: string
  current: AppointmentStatus | null
  onDone: () => void
}) {
  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function change(next: AppointmentStatus) {
    if (next === current) return
    setIsSaving(true)
    setError(null)
    try {
      // AppointmentStatusUpdate requires every field of the schema.
      await appointmentsApi.updateAppointmentStatus(appointmentId, {
        status: next,
        notes: null,
      })
      onDone()
    } catch (err) {
      setError(toApiError(err).message)
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <span className="row-sm">
      <select
        className="select"
        style={{ width: 'auto', padding: '5px 10px', fontSize: 'var(--fs-sm)' }}
        value={current ?? ''}
        disabled={isSaving}
        aria-label="Change appointment status"
        onChange={(event) => change(event.target.value as AppointmentStatus)}
      >
        <option value="">—</option>
        {STATUS_OPTIONS.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      {error ? (
        <span className="xsmall" style={{ color: 'var(--c-danger)' }} title={error}>
          !
        </span>
      ) : null}
    </span>
  )
}

function AppointmentEditor({
  isOpen,
  defaultPatientId,
  onClose,
  onSaved,
}: {
  isOpen: boolean
  defaultPatientId?: string
  onClose: () => void
  onSaved: () => void
}) {
  const [form, setForm] = useState({ ...EMPTY, patient_id: defaultPatientId ?? '' })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [apiError, setApiError] = useState<ApiError | null>(null)
  const [isSaving, setIsSaving] = useState(false)

  const patients = useApi(useCallback(() => patientsApi.listPatients({ limit: 100 }), []))

  useEffect(() => {
    if (isOpen) setForm((current) => ({ ...current, patient_id: defaultPatientId ?? '' }))
  }, [isOpen, defaultPatientId])

  function update(field: keyof typeof EMPTY, value: string) {
    setForm((current) => ({ ...current, [field]: value }))
  }

  function validate(): boolean {
    const next: Record<string, string> = {}
    if (!form.patient_id) next.patient_id = 'Select a patient'
    if (!form.appointment_date) next.appointment_date = 'Choose a date and time'
    setErrors(next)
    return Object.keys(next).length === 0
  }

  async function submit() {
    setApiError(null)
    if (!validate()) return

    setIsSaving(true)
    try {
      const payload: AppointmentCreate = {
        patient_id: form.patient_id,
        // datetime-local has no timezone; convert to a full ISO instant.
        appointment_date: new Date(form.appointment_date).toISOString(),
        appointment_type: form.appointment_type,
        reason: form.reason.trim() || null,
        location: form.location.trim() || null,
        notes: form.notes.trim() || null,
        status: form.status,
        // Omitted so the backend assigns the authenticated doctor.
        doctor_id: null,
      }
      await appointmentsApi.createAppointment(payload)
      onSaved()
    } catch (err) {
      setApiError(toApiError(err))
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <Modal
      title="New appointment"
      isOpen={isOpen}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={isSaving} loadingLabel="Creating" onClick={submit}>
            Create appointment
          </Button>
        </>
      }
    >
      <div className="form-grid">
        {apiError ? (
          <div style={{ gridColumn: '1 / -1' }}>
            <Alert variant="error">{apiError.message}</Alert>
          </div>
        ) : null}

        <div style={{ gridColumn: '1 / -1' }}>
          <SelectField
            label="Patient"
            options={(patients.data ?? []).map((patient) => ({
              value: patient.id,
              label: patient.name ?? patient.patient_code,
            }))}
            placeholder={patients.isLoading ? 'Loading patients…' : 'Select a patient'}
            value={form.patient_id}
            error={errors.patient_id}
            onChange={(event) => update('patient_id', event.target.value)}
            required
          />
        </div>

        <TextField
          label="Date and time"
          type="datetime-local"
          value={form.appointment_date}
          error={errors.appointment_date}
          onChange={(event) => update('appointment_date', event.target.value)}
          required
        />
        <SelectField
          label="Type"
          options={APPOINTMENT_TYPES.map((value) => ({ value, label: humanise(value) }))}
          placeholder="Select type"
          value={form.appointment_type ?? ''}
          onChange={(event) => update('appointment_type', event.target.value)}
        />
        <TextField
          label="Location"
          placeholder="e.g. OPD 2, Room 14"
          value={form.location}
          onChange={(event) => update('location', event.target.value)}
        />
        <SelectField
          label="Status"
          options={STATUS_OPTIONS}
          value={form.status}
          onChange={(event) => update('status', event.target.value)}
        />
        <div style={{ gridColumn: '1 / -1' }}>
          <TextField
            label="Reason"
            placeholder="e.g. Post-operative review"
            value={form.reason}
            onChange={(event) => update('reason', event.target.value)}
          />
        </div>
        <div style={{ gridColumn: '1 / -1' }}>
          <TextAreaField
            label="Notes"
            value={form.notes}
            onChange={(event) => update('notes', event.target.value)}
          />
        </div>
      </div>
    </Modal>
  )
}