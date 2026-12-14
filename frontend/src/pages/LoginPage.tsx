import { useEffect, useId, useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import {
  Activity,
  CalendarCheck2,
  ClipboardList,
  Eye,
  EyeOff,
  FileSearch,
  KeyRound,
  LockKeyhole,
  Mail,
  ShieldCheck,
  Sparkles,
  Stethoscope,
  TrendingUp,
  UserRound,
  Users,
  type LucideIcon,
} from 'lucide-react'
import logoUrl from '@/assets/orthocare-logo.svg'
import { MEDICAL_ASSETS } from '@/assets/medical'
import { useAuth } from '@/hooks/useAuth'
import { homePathFor } from '@/utils/permissions'

type PortalRole = 'doctor' | 'patient'

interface RoleCopy {
  label: string
  icon: LucideIcon
  portalSub: string
  headline: string
  cardTitle: string
  cardLede: string
  placeholder: string
  cta: string
  features: { icon: LucideIcon; text: string }[]
  image: string
  imageAlt: string
}

const ROLE_COPY: Record<PortalRole, RoleCopy> = {
  doctor: {
    label: 'Doctor',
    icon: Stethoscope,
    portalSub: 'Doctor Portal',
    headline: 'Orthopaedic intelligence for better clinical decisions.',
    cardTitle: 'Welcome back Doctor',
    cardLede: 'Sign in to your clinical workspace',
    placeholder: 'dr@hospital.org',
    cta: 'Sign in',
    features: [
      { icon: Users, text: 'Patient Management' },
      { icon: Sparkles, text: 'Clinical AI Assistant' },
      { icon: FileSearch, text: 'Document Intelligence' },
      { icon: TrendingUp, text: 'Better Outcomes' },
    ],
    image: MEDICAL_ASSETS.doctorFullBodyAnatomy,
    imageAlt: '3D human spine and skeletal anatomy visualization',
  },
  patient: {
    label: 'Patient',
    icon: UserRound,
    portalSub: 'Patient Portal',
    headline: 'Your journey to better mobility.',
    cardTitle: 'Welcome back Patient',
    cardLede: 'Sign in to your account',
    placeholder: 'you@example.com',
    cta: 'Sign in',
    features: [
      { icon: Activity, text: 'Track your progress' },
      { icon: ClipboardList, text: 'View your reports' },
      { icon: ShieldCheck, text: 'Stay connected' },
      { icon: CalendarCheck2, text: 'Follow your care plan' },
    ],
    image: MEDICAL_ASSETS.patientRehabilitation,
    imageAlt: '3D patient mobility and knee recovery visualization',
  },
}

const ROLES: PortalRole[] = ['doctor', 'patient']

export default function LoginPage() {
  const { signIn, isSigningIn, error, clearError } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [searchParams, setSearchParams] = useSearchParams()

  const initialPortal: PortalRole =
    searchParams.get('portal') === 'patient' ? 'patient' : 'doctor'

  const [intent, setIntent] = useState<PortalRole>(initialPortal)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [fieldErrors, setFieldErrors] = useState<{ email?: string; password?: string }>({})
  const [showResetNote, setShowResetNote] = useState(false)

  const uid = useId()
  const emailId = `${uid}-email`
  const passwordId = `${uid}-password`

  useEffect(() => {
    const q = searchParams.get('portal')
    if (q === 'patient' || q === 'doctor') {
      setIntent(q)
    }
  }, [searchParams])

  function selectPortal(role: PortalRole) {
    setIntent(role)
    setShowResetNote(false)
    clearError()
    setSearchParams(role === 'patient' ? { portal: 'patient' } : {}, { replace: true })
  }

  const copy = ROLE_COPY[intent]
  const isPatientPortal = intent === 'patient'
  const from = (location.state as { from?: string } | null)?.from

  function validate(): boolean {
    const next: { email?: string; password?: string } = {}
    if (!email.trim()) next.email = 'Enter your email address'
    else if (!/^\S+@\S+\.\S+$/.test(email.trim())) next.email = 'Enter a valid email address'
    if (!password) next.password = 'Enter your password'
    setFieldErrors(next)
    return Object.keys(next).length === 0
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    clearError()
    if (!validate()) return
    const user = await signIn(email.trim(), password)
    if (user) navigate(from ?? homePathFor(user.role), { replace: true })
  }

  return (
    <div className={`lg ${isPatientPortal ? 'lg--patient' : 'lg--doctor'}`}>
      {/* ================================================== LEFT (60%): Visual Hero */}
      <section className="lg__hero">
        <div className="lg__visual-stage" aria-hidden="true">
          <img
            src={copy.image}
            alt=""
            className={`lg__anatomy-img${isPatientPortal ? ' lg__anatomy-img--patient' : ''}`}
            draggable={false}
          />
          {isPatientPortal ? <span className="lg__knee-beacon" /> : null}
        </div>

        <header className="lg__brand">
          <span className="lg__brand-mark">
            <img src={logoUrl} alt="" width={20} height={20} />
          </span>
          <span className="lg__brand-text">
            <span className="lg__brand-name">ORTHOCARE</span>
            <span className="lg__brand-sub">{copy.portalSub}</span>
          </span>
        </header>

        <div className="lg__content">
          <h1 className="lg__headline">{copy.headline}</h1>

          <ul className="lg__features">
            {copy.features.map(({ icon: Icon, text }) => (
              <li key={text} className="lg__feature-row">
                <span className="lg__feature-icon">
                  <Icon size={16} strokeWidth={1.9} aria-hidden="true" />
                </span>
                <span className="lg__feature-text">{text}</span>
              </li>
            ))}
          </ul>
        </div>

        <footer className="lg__foot">
          <span>Orthopaedic Continuity Platform</span>
          <span className="lg__foot-dot" aria-hidden="true" />
          <span>{isPatientPortal ? 'Patient Care Portal' : 'Clinical Intelligence'}</span>
        </footer>
      </section>

      {/* ================================================== RIGHT (40%): Auth Card */}
      <main className="lg__panel">
        <div className="lg__card">
          <div className="lg__card-head">
            <h2 className="lg__title">{copy.cardTitle}</h2>
            <p className="lg__lede">{copy.cardLede}</p>
          </div>

          <div
            className="lg__roles"
            role="radiogroup"
            aria-label="Select portal theme"
            onKeyDown={(event) => {
              if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
              event.preventDefault()
              const step = event.key === 'ArrowRight' ? 1 : -1
              const index = (ROLES.indexOf(intent) + step + ROLES.length) % ROLES.length
              const nextRole = ROLES[index] ?? 'doctor'
              selectPortal(nextRole)
              document.getElementById(`lg-role-${nextRole}`)?.focus()
            }}
          >
            {ROLES.map((role) => {
              const option = ROLE_COPY[role]
              const Icon = option.icon
              const selected = intent === role
              return (
                <button
                  key={role}
                  id={`lg-role-${role}`}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  tabIndex={selected ? 0 : -1}
                  className="lg__role"
                  onClick={() => selectPortal(role)}
                >
                  <Icon size={15} strokeWidth={1.9} aria-hidden="true" />
                  <span>{option.label}</span>
                </button>
              )
            })}
          </div>

          {error ? (
            <p className="lg__alert" role="alert">
              <span aria-hidden="true">!</span>
              <span>{error.message}</span>
            </p>
          ) : null}

          <form className="lg__form" onSubmit={onSubmit} noValidate>
            <div className="lg__field">
              <label className="lg__label" htmlFor={emailId}>
                Email address
              </label>
              <div className="lg__control">
                <span className="lg__control-icon">
                  <Mail size={16} strokeWidth={1.8} aria-hidden="true" />
                </span>
                <input
                  id={emailId}
                  className="lg__input"
                  type="email"
                  name="email"
                  autoComplete="username"
                  placeholder={copy.placeholder}
                  value={email}
                  aria-invalid={fieldErrors.email ? true : undefined}
                  aria-describedby={fieldErrors.email ? `${emailId}-err` : undefined}
                  onChange={(event) => {
                    setEmail(event.target.value)
                    if (fieldErrors.email) setFieldErrors((f) => ({ ...f, email: undefined }))
                  }}
                  required
                />
              </div>
              {fieldErrors.email ? (
                <span className="lg__error" id={`${emailId}-err`}>
                  {fieldErrors.email}
                </span>
              ) : null}
            </div>

            <div className="lg__field">
              <label className="lg__label" htmlFor={passwordId}>
                Password
              </label>
              <div className="lg__control">
                <span className="lg__control-icon">
                  <LockKeyhole size={16} strokeWidth={1.8} aria-hidden="true" />
                </span>
                <input
                  id={passwordId}
                  className="lg__input lg__input--pw"
                  type={showPassword ? 'text' : 'password'}
                  name="password"
                  autoComplete="current-password"
                  placeholder="Enter your password"
                  value={password}
                  aria-invalid={fieldErrors.password ? true : undefined}
                  aria-describedby={fieldErrors.password ? `${passwordId}-err` : undefined}
                  onChange={(event) => {
                    setPassword(event.target.value)
                    if (fieldErrors.password) setFieldErrors((f) => ({ ...f, password: undefined }))
                  }}
                  required
                />
                <button
                  type="button"
                  className="lg__eye"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
              {fieldErrors.password ? (
                <span className="lg__error" id={`${passwordId}-err`}>
                  {fieldErrors.password}
                </span>
              ) : null}
            </div>

            <div className="lg__row">
              <span className="lg__check">
                <KeyRound size={13} strokeWidth={1.8} aria-hidden="true" />
                Role verified by server
              </span>
              <button
                type="button"
                className="lg__forgot"
                aria-expanded={showResetNote}
                onClick={() => setShowResetNote((v) => !v)}
              >
                Forgot password?
              </button>
            </div>

            {showResetNote ? (
              <p className="lg__reset-note">
                Self-service password reset is not configured on this server. Please contact your
                clinic administrator for credential assistance.
              </p>
            ) : null}

            <button className="lg__submit" type="submit" disabled={isSigningIn}>
              {isSigningIn ? (
                <>
                  <span className="lg__spinner" aria-hidden="true" />
                  <span>Signing in</span>
                </>
              ) : (
                <span>{copy.cta}</span>
              )}
            </button>
          </form>

          {isPatientPortal ? (
            <p className="lg__signup">
              New patient? <Link to="/register">Create an account</Link>
            </p>
          ) : (
            <p className="lg__signup">
              New here?{' '}
              <button
                type="button"
                className="lg__inline-link"
                onClick={() => selectPortal('patient')}
              >
                Switch to Patient Portal
              </button>
            </p>
          )}
        </div>

        <p className="lg__legal">
          Protected clinical system. Authorised users only.
        </p>
      </main>
    </div>
  )
}
