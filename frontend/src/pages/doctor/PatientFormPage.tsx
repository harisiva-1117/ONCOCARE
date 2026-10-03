import { useEffect, useState, type FormEvent } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import * as patientsApi from '@/api/patients'
import { toApiError, type ApiError } from '@/api/client'
import { PageHeader } from '@/components/layout/PageHeader'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { SelectField, TextAreaField, TextField } from '@/components/ui/FormFields'
import { SkeletonStats } from '@/components/ui/Spinner'
import { useApi } from '@/hooks/useApi'
import { useAuth } from '@/hooks/useAuth'
import { canRegisterPatients } from '@/utils/permissions'
import type { Gender, PatientCreate, PatientUpdate } from '@/types/api'

const GENDERS: { value: Gender; label: string }[] = [
  { value: 'male', label: 'Male' },
  { value: 'female', label: 'Female' },
  { value: 'other', label: 'Other' },
  { value: 'undisclosed', label: 'Prefer not to say' },
]

const EMPTY = {
  name: '',
  email: '',
  phone: '',
  gender: '' as Gender | '',
  date_of_birth: '',
  blood_group: '',
  address: '',
  patient_code: '',
}

/**
 * Combined create/edit screen; the presence of a route param switches the mode.
 *
 * The API deliberately accepts no `doctor_id` here: a new patient is always
 * assigned to the authenticated doctor, and the assigned doctor of an existing
 * patient cannot be reassigned through this form.
 */
export default function PatientFormPage() {
  const { patientId } = useParams<{ patientId: string }>()
  const isEdit = Boolean(patientId)
  const navigate = useNavigate()
  const { user } = useAuth()

  const existing = useApi(
    () => (patientId ? patientsApi.getPatient(patientId) : Promise.resolve(null)),
    [patientId],
  )

  const [form, setForm] = useState({ ...EMPTY })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [apiError, setApiError] = useState<ApiError | null>(null)
  const [isSaving, setIsSaving] = useState(false)

  const loaded = existing.data
  useEffect(() => {
    if (!patientId || !loaded) return
    setForm({
      name: loaded.name ?? '',
      email: loaded.email ?? '',
      phone: loaded.phone ?? '',
      gender: loaded.gender ?? '',
      date_of_birth: loaded.date_of_birth ?? '',
      blood_group: loaded.blood_group ?? '',
      address: loaded.address ?? '',
      patient_code: loaded.patient_code ?? '',
    })
  }, [patientId, loaded])

  function update(field: keyof typeof EMPTY, value: string) {
    setForm((current) => ({ ...current, [field]: value }))
    setErrors((current) => {
      if (!current[field]) return current
      const next = { ...current }
      delete next[field]
      return next
    })
  }

  function validate(): boolean {
    const next: Record<string, string> = {}
    if (!form.name.trim()) next.name = 'Patient name is required'
    if (form.email && !/^\S+@\S+\.\S+$/.test(form.email.trim())) {
      next.email = 'Enter a valid email address'
    }
    if (form.date_of_birth && new Date(form.date_of_birth) > new Date()) {
      next.date_of_birth = 'Date of birth cannot be in the future'
    }
    setErrors(next)
    return Object.keys(next).length === 0
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    setApiError(null)
    if (!validate()) return

    setIsSaving(true)
    try {
      if (patientId) {
        // PatientUpdate has no patient_code: the code is assigned by the server.
        const payload: PatientUpdate = {
          name: form.name.trim(),
          email: form.email.trim() || null,
          phone: form.phone.trim() || null,
          gender: form.gender === '' ? null : form.gender,
          date_of_birth: form.date_of_birth || null,
          blood_group: form.blood_group.trim() || null,
          address: form.address.trim() || null,
        }
        const updated = await patientsApi.updatePatient(patientId, payload)
        navigate(`/doctor/patients/${updated.id}`, { replace: true })
      } else {
        // `assigned_doctor_id` is omitted so the backend assigns the caller.
        const payload: PatientCreate = {
          name: form.name.trim(),
          email: form.email.trim() || null,
          phone: form.phone.trim() || null,
          gender: form.gender === '' ? null : form.gender,
          date_of_birth: form.date_of_birth || null,
          blood_group: form.blood_group.trim() || null,
          address: form.address.trim() || null,
          patient_code: form.patient_code.trim() || null,
          password: null,
          assigned_doctor_id: null,
        }
        const created = await patientsApi.createPatient(payload)
        navigate(`/doctor/patients/${created.id}`, { replace: true })
      }
    } catch (err) {
      setApiError(toApiError(err))
    } finally {
      setIsSaving(false)
    }
  }

  if (!isEdit && !canRegisterPatients(user?.role)) {
    return (
      <>
        <PageHeader title="Register patient" />
        <Alert variant="error">
          Only doctors can register patients. Contact your administrator if you need access.
        </Alert>
      </>
    )
  }

  if (isEdit && existing.isLoading) {
    return (
      <>
        <PageHeader title="Edit patient" />
        <SkeletonStats count={3} />
      </>
    )
  }

  return (
    <>
      <PageHeader
        title={isEdit ? 'Edit patient' : 'Register patient'}
        subtitle={
          isEdit
            ? 'Update demographics and contact details. The assigned doctor cannot be changed here.'
            : 'Create a new patient record. The patient will be assigned to you.'
        }
        breadcrumbs={[
          { label: 'Dashboard', to: '/doctor/dashboard' },
          { label: 'Patients', to: '/doctor/patients' },
          { label: isEdit ? 'Edit' : 'New' },
        ]}
      />

      {existing.error ? <Alert variant="error">{existing.error.message}</Alert> : null}

      <form onSubmit={onSubmit} noValidate>
        <div className="stack">
          {apiError ? <Alert variant="error">{apiError.message}</Alert> : null}

          <Card title="Identity">
            <div className="form-grid">
              <TextField
                label="Full name"
                value={form.name}
                error={errors.name}
                onChange={(event) => update('name', event.target.value)}
                required
              />
              <SelectField
                label="Gender"
                options={GENDERS}
                placeholder="Not specified"
                value={form.gender}
                onChange={(event) => update('gender', event.target.value)}
              />
              <TextField
                label="Date of birth"
                type="date"
                value={form.date_of_birth}
                max={new Date().toISOString().slice(0, 10)}
                error={errors.date_of_birth}
                onChange={(event) => update('date_of_birth', event.target.value)}
              />
              <TextField
                label="Blood group"
                placeholder="e.g. O+"
                value={form.blood_group}
                onChange={(event) => update('blood_group', event.target.value)}
              />
              {isEdit ? (
                <TextField
                  label="Patient code"
                  value={form.patient_code}
                  disabled
                  hint="Assigned by the system and read-only"
                />
              ) : (
                <TextField
                  label="Patient code"
                  placeholder="Optional - generated if left blank"
                  value={form.patient_code}
                  onChange={(event) => update('patient_code', event.target.value)}
                />
              )}
            </div>
          </Card>

          <Card title="Contact">
            <div className="form-grid">
              <TextField
                label="Phone"
                type="tel"
                placeholder="Optional"
                value={form.phone}
                onChange={(event) => update('phone', event.target.value)}
              />
              <TextField
                label="Email"
                type="email"
                placeholder="Optional"
                value={form.email}
                error={errors.email}
                onChange={(event) => update('email', event.target.value)}
              />
            </div>
            <div style={{ marginTop: 'var(--sp-4)' }}>
              <TextAreaField
                label="Address"
                value={form.address}
                onChange={(event) => update('address', event.target.value)}
              />
            </div>
          </Card>

          <div className="row">
            <Button type="submit" loading={isSaving} loadingLabel="Saving">
              {isEdit ? 'Save changes' : 'Register patient'}
            </Button>
            <Button variant="secondary" onClick={() => navigate(-1)}>
              Cancel
            </Button>
          </div>
        </div>
      </form>
    </>
  )
}