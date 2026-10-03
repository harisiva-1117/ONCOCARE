import { useState, type FormEvent, type InputHTMLAttributes } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import * as authApi from '@/api/auth'
import { toApiError, type ApiError } from '@/api/client'
import { AlertTriangle, LogIn, ShieldCheck } from 'lucide-react'
import logoUrl from '@/assets/orthocare-logo.svg'
import { ClinicalHeroVisual } from '@/components/medical/ClinicalHeroVisual'
import { useAuth } from '@/hooks/useAuth'
import type { Gender } from '@/types/api'

const GENDERS: { value: Gender; label: string }[] = [
  { value: 'male', label: 'Male' },
  { value: 'female', label: 'Female' },
  { value: 'other', label: 'Other' },
]

const MIN_PASSWORD = 8

export default function RegisterPage() {
  const navigate = useNavigate()
  const { signIn } = useAuth()
  const [form, setForm] = useState({
    full_name: '',
    email: '',
    phone: '',
    gender: '' as Gender | '',
    date_of_birth: '',
    address: '',
    password: '',
    confirm_password: '',
  })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [apiError, setApiError] = useState<ApiError | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)

  function update(field: keyof typeof form, value: string) {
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

    if (!form.full_name.trim()) next.full_name = 'Enter your full name'
    if (!form.email.trim()) next.email = 'Enter your email address'
    else if (!/^\S+@\S+\.\S+$/.test(form.email.trim())) next.email = 'Enter a valid email address'
    if (!form.gender) next.gender = 'Select your gender'
    if (!form.date_of_birth) next.date_of_birth = 'Select your date of birth'
    else if (new Date(form.date_of_birth) > new Date()) next.date_of_birth = 'Date of birth cannot be in the future'
    if (form.password.length < MIN_PASSWORD) {
      next.password = `Password must be at least ${MIN_PASSWORD} characters`
    }
    if (form.password !== form.confirm_password) {
      next.confirm_password = 'Passwords do not match'
    }

    setErrors(next)
    return Object.keys(next).length === 0
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    setApiError(null)
    if (!validate()) return

    setIsSubmitting(true)
    try {
      // Registration is patient-only on the backend; doctors are provisioned
      // by an administrator, so the role is never sent from the browser.
      await authApi.register({
        email: form.email.trim(),
        password: form.password,
        name: form.full_name.trim(),
        phone: form.phone.trim() || null,
        gender: (form.gender || null) as Gender | null,
        date_of_birth: form.date_of_birth || null,
        address: form.address.trim() || null,
        role: 'patient',
      })

      // Registration returns the created user but no token, so sign in to get
      // a session. Going through the context keeps a single token store.
      const profile = await signIn(form.email.trim(), form.password)
      if (profile) {
        navigate('/patient/dashboard', { replace: true })
      } else {
        setApiError({
          status: 201,
          message: 'Your account was created. Please sign in to continue.',
          fieldErrors: {},
          isNetworkError: false,
        })
      }
    } catch (err) {
      setApiError(toApiError(err))
    } finally {
      setIsSubmitting(false)
    }
  }

  const field = (
    key: keyof typeof form,
    label: string,
    props: InputHTMLAttributes<HTMLInputElement> = {},
  ) => {
    const id = `rg-${key}`
    return (
      <div className="lg__field">
        <label className="lg__label" htmlFor={id}>
          {label}
        </label>
        <div className="lg__control">
          <input
            id={id}
            className="lg__input"
            name={key}
            value={form[key]}
            aria-invalid={errors[key] ? true : undefined}
            aria-describedby={errors[key] ? `${id}-err` : undefined}
            onChange={(event) => update(key, event.target.value)}
            {...props}
          />
        </div>
        {errors[key] ? (
          <span className="lg__error" id={`${id}-err`}>
            {errors[key]}
          </span>
        ) : null}
      </div>
    )
  }

  return (
    <div className="lg">
      <section className="lg__hero">
        <div className="lg__visuals" aria-hidden="true">
          <div className="lg__visual is-active">
            <ClinicalHeroVisual variant="patient" />
          </div>
        </div>

        <div className="lg__brand">
          <span className="lg__brand-mark">
            <img src={logoUrl} alt="" width={22} height={22} />
          </span>
          <span>
            <span className="lg__brand-name">ORTHOCARE</span>
            <span className="lg__brand-sub">Orthopaedic Intelligence</span>
          </span>
        </div>

        <div className="lg__copy">
          <span className="lg__kicker is-active">
            <span className="lg__kicker-dot" aria-hidden="true" />
            Patient registration
          </span>
          <div className="lg__headline-stack">
            <h1 className="lg__headline is-active">
              Create your
              <br />
              <em>patient account.</em>
            </h1>
          </div>
          <p className="lg__sub">
            One account for your appointments, test results, medicines and documents.
          </p>
          <ul className="lg__features">
            <li>
              <span className="lg__feature-icon">
                <ShieldCheck size={15} strokeWidth={1.8} aria-hidden="true" />
              </span>
              <span>Your records stay private, visible only to you and your doctor</span>
            </li>
            <li>
              <span className="lg__feature-icon">
                <LogIn size={15} strokeWidth={1.8} aria-hidden="true" />
              </span>
              <span>Sign in afterwards to track appointments, follow-ups and documents</span>
            </li>
          </ul>
        </div>

        <p className="lg__foot">
          <span>Orthopaedic Management System</span>
          <span className="lg__foot-dot" aria-hidden="true" />
          <span>Doctor accounts are provisioned by the hospital</span>
        </p>
      </section>

      <main className="lg__panel">
        <div className="lg__card">
          <span className="lg__eyebrow">Patient registration</span>
          <h2 className="lg__title">Create your account</h2>
          <p className="lg__lede">It takes a minute. Fields marked below are required.</p>

          {apiError ? (
            <p className="lg__alert" role="alert">
              <span aria-hidden="true">!</span>
              <span>{apiError.message}</span>
            </p>
          ) : null}

          <form className="lg__form" onSubmit={onSubmit} noValidate>
            {field('full_name', 'Full name', {
              autoComplete: 'name',
              placeholder: 'As per your hospital record',
              required: true,
            })}
            {field('email', 'Email address', {
              type: 'email',
              autoComplete: 'email',
              placeholder: 'you@example.com',
              required: true,
            })}

            <div className="rg__pair">
              {field('phone', 'Phone', {
                type: 'tel',
                autoComplete: 'tel',
                placeholder: 'Optional',
              })}
              <div className="lg__field">
                <label className="lg__label" htmlFor="rg-gender">
                  Gender
                </label>
                <div className="lg__control">
                  <select
                    id="rg-gender"
                    className="lg__input lg__select"
                    name="gender"
                    value={form.gender}
                    aria-invalid={errors.gender ? true : undefined}
                    aria-describedby={errors.gender ? 'rg-gender-err' : undefined}
                    onChange={(event) => update('gender', event.target.value)}
                    required
                  >
                    <option value="">Select</option>
                    {GENDERS.map((g) => (
                      <option key={g.value} value={g.value}>
                        {g.label}
                      </option>
                    ))}
                  </select>
                </div>
                {errors.gender ? (
                  <span className="lg__error" id="rg-gender-err">
                    {errors.gender}
                  </span>
                ) : null}
              </div>
            </div>

            {field('date_of_birth', 'Date of birth', {
              type: 'date',
              max: new Date().toISOString().slice(0, 10),
              required: true,
            })}
            {field('address', 'Address', {
              autoComplete: 'street-address',
              placeholder: 'Optional',
            })}

            <div className="rg__pair">
              {field('password', 'Password', {
                type: 'password',
                autoComplete: 'new-password',
                placeholder: `At least ${MIN_PASSWORD} characters`,
                required: true,
              })}
              {field('confirm_password', 'Confirm password', {
                type: 'password',
                autoComplete: 'new-password',
                required: true,
              })}
            </div>

            <button className="lg__submit" type="submit" disabled={isSubmitting}>
              {isSubmitting ? (
                <>
                  <span className="lg__spinner" aria-hidden="true" />
                  <span>Creating account</span>
                </>
              ) : (
                <span>Create account</span>
              )}
            </button>
          </form>

          <p className="lg__signup">
            Already registered? <Link to="/login">Sign in</Link>
          </p>

          <p className="lg__legal" style={{ textAlign: 'left' }}>
            <AlertTriangle size={13} strokeWidth={1.8} aria-hidden="true" /> Contact the hospital
            to link your record with a doctor.
          </p>
        </div>
      </main>
    </div>
  )
}
