import { useId, useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import {
  Activity,
  CalendarCheck2,
  ClipboardList,
  FileSearch,
  KeyRound,
  LockKeyhole,
  Mail,
  ShieldCheck,
  Sparkles,
  Stethoscope,
  UserRound,
  type LucideIcon,
} from 'lucide-react'
import logoUrl from '@/assets/orthocare-logo.svg'
import { useAuth } from '@/hooks/useAuth'
import { homePathFor } from '@/utils/permissions'
import { ClinicalHeroVisual, type HeroVariant } from '@/components/medical/ClinicalHeroVisual'
import { KneeJointGlyph } from '@/components/medical/KneeJointGlyph'

type PortalRole = 'doctor' | 'patient'

interface RoleCopy {
  label: string
  icon: LucideIcon
  /** Chip above the headline; states what this portal is for. */
  kicker: string
  /** Split so one phrase can take the gradient accent. */
  headline: [string, string]
  sub: string
  cardTitle: string
  cardLede: string
  placeholder: string
  cta: string
  features: { icon: LucideIcon; text: string }[]
}

/**
 * Copy and imagery per portal.
 *
 * The role switch is a *presentation and expectation* control only. It never
 * decides who is allowed in: the backend derives the role from the account and
 * navigation below always follows the role the server actually returned.
 * Otherwise picking "patient" and signing in with a doctor account would either
 * mislabel the session or wrongly block it.
 */
const ROLE_COPY: Record<PortalRole, RoleCopy> = {
  doctor: {
    label: 'Doctor',
    icon: Stethoscope,
    kicker: 'Clinical intelligence',
    headline: ['Orthopaedic', 'intelligence for better clinical decisions.'],
    sub: 'Understand the patient. Understand the journey. Make better clinical decisions.',
    cardTitle: 'Welcome back, Doctor',
    cardLede: 'Sign in to your clinical workspace.',
    placeholder: 'you@hospital.org',
    cta: 'Sign in as doctor',
    features: [
      { icon: CalendarCheck2, text: 'Complete patient journey in one place' },
      { icon: ClipboardList, text: 'Consultations, investigations and medications' },
      { icon: FileSearch, text: 'AI-assisted clinical summaries' },
      { icon: ShieldCheck, text: 'Secure role-based patient access' },
    ],
  },
  patient: {
    label: 'Patient',
    icon: UserRound,
    kicker: 'Recovery and better mobility',
    headline: ['Recovery and', 'better mobility.'],
    sub: 'See your visits, test results and medicines, and follow your recovery step by step.',
    cardTitle: 'Welcome back',
    cardLede: 'Continue your recovery journey.',
    placeholder: 'you@example.com',
    cta: 'Sign in as patient',
    features: [
      { icon: Activity, text: 'Your recovery journey, clearly explained' },
      { icon: ClipboardList, text: 'Test results and medicines in plain language' },
      { icon: CalendarCheck2, text: 'Every appointment and follow-up recorded' },
      { icon: ShieldCheck, text: 'Only you and your care team can see your records' },
    ],
  },
}

const ROLES: PortalRole[] = ['doctor', 'patient']

export default function LoginPage() {
  const { signIn, isSigningIn, error, clearError } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [fieldErrors, setFieldErrors] = useState<{ email?: string; password?: string }>({})
  const [intent, setIntent] = useState<PortalRole>('doctor')
  const [showResetNote, setShowResetNote] = useState(false)
  const uid = useId()
  const emailId = `${uid}-email`
  const passwordId = `${uid}-password`

  const copy = ROLE_COPY[intent]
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
    // Follow the role the server returned, not the one selected above.
    if (user) navigate(from ?? homePathFor(user.role), { replace: true })
  }

  return (
    <div className="lg">
      {/* ================================================== LEFT: hero */}
      <section className="lg__hero">
        <div className="lg__visuals" aria-hidden="true">
          {/*
            Both renders stay mounted and crossfade, so switching roles
            transitions the anatomy instead of swapping it. ClinicalHeroVisual
            namespaces its gradient ids per instance, which is what makes two
            copies safe on one page.
          */}
          {ROLES.map((role) => (
            <div
              key={role}
              className={`lg__visual${intent === role ? ' is-active' : ''}`}
            >
              <ClinicalHeroVisual variant={role as HeroVariant} />
            </div>
          ))}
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
          {ROLES.map((role) => {
            const roleCopy = ROLE_COPY[role]
            const selected = intent === role
            return (
              /*
                Both variants stay mounted so CSS can crossfade them, but the
                inactive one is aria-hidden *and* visibility:hidden, which keeps
                it out of the accessibility tree and out of the tab order.
                `hidden` would have been simpler but display:none cannot animate.
              */
              <div
                key={role}
                className="lg__copy-variant"
                data-active={selected}
                aria-hidden={!selected}
              >
                <span className="lg__kicker">
                  <span className="lg__kicker-dot" aria-hidden="true" />
                  {roleCopy.kicker}
                </span>

                <div className="lg__headline-stack">
                  <h1 className="lg__headline">
                    {roleCopy.headline[0]}
                    <br />
                    <em>{roleCopy.headline[1]}</em>
                  </h1>
                </div>

                <p className="lg__sub">{roleCopy.sub}</p>

                <ul className="lg__features">
                  {roleCopy.features.map(({ icon: Icon, text }) => (
                    <li key={text}>
                      <span className="lg__feature-icon">
                        <Icon size={15} strokeWidth={1.8} aria-hidden="true" />
                      </span>
                      <span>{text}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )
          })}
        </div>

        <p className="lg__foot">
          <span>Orthopaedic Management System</span>
          <span className="lg__foot-dot" aria-hidden="true" />
          <span>Secure clinical workspace</span>
        </p>
      </section>

      {/* ================================================== RIGHT: form */}
      <main className="lg__panel">
        <div className="lg__float" aria-hidden="true">
          <KneeJointGlyph />
        </div>

        <div className="lg__card">
          <span className="lg__eyebrow">Sign in</span>
          <h2 className="lg__title">{copy.cardTitle}</h2>
          <p className="lg__lede">{copy.cardLede}</p>

          {/*
            Radigroup rather than two loose buttons: arrow keys move between the
            options and only one is ever exposed as checked.
          */}
          <div
            className="lg__roles"
            role="radiogroup"
            aria-label="Which portal are you signing in to?"
            onKeyDown={(event) => {
              if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
              event.preventDefault()
              const step = event.key === 'ArrowRight' ? 1 : -1
              const index = (ROLES.indexOf(intent) + step + ROLES.length) % ROLES.length
              const nextRole = ROLES[index] ?? 'doctor'
              setIntent(nextRole)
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
                  onClick={() => setIntent(role)}
                >
                  <Icon size={16} strokeWidth={1.9} aria-hidden="true" />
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
                  <Mail size={17} strokeWidth={1.8} aria-hidden="true" />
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
                  <LockKeyhole size={17} strokeWidth={1.8} aria-hidden="true" />
                </span>
                <input
                  id={passwordId}
                  className="lg__input"
                  type="password"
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
              </div>
              {fieldErrors.password ? (
                <span className="lg__error" id={`${passwordId}-err`}>
                  {fieldErrors.password}
                </span>
              ) : null}
            </div>

            <div className="lg__row">
              <span className="lg__check">
                <KeyRound size={14} strokeWidth={1.8} aria-hidden="true" />
                Role is decided by your account
              </span>
              {/*
                The backend exposes no password-reset endpoint, so this must not
                be a link to a page that does not exist. It states the truth
                instead.
              */}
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
              <p className="lg__legal" style={{ textAlign: 'left', margin: '-6px 0 0' }}>
                Self-service password reset is not available here. Ask your clinic
                administrator to reset it.
              </p>
            ) : null}

            <button className="lg__submit" type="submit" disabled={isSigningIn}>
              {isSigningIn ? (
                <>
                  <span className="lg__spinner" aria-hidden="true" />
                  <span>Signing in</span>
                </>
              ) : (
                <>
                  <Sparkles size={16} strokeWidth={2} aria-hidden="true" />
                  <span>{copy.cta}</span>
                </>
              )}
            </button>
          </form>

          {intent === 'patient' ? (
            <p className="lg__signup">
              New patient? <Link to="/register">Create an account</Link>
            </p>
          ) : (
            <p className="lg__signup">
              Are you a patient? <Link to="/login" onClick={() => setIntent('patient')}>Switch to patient sign in</Link>
            </p>
          )}
        </div>

        <p className="lg__legal">
          Protected clinical system. Authorised users only. All access is logged.
        </p>
      </main>
    </div>
  )
}
