import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import type { AnatomyVisual } from '@/components/medical/AnatomyVisual'
import { AnatomyHero, JointVisualization } from '@/components/medical/MedicalVisuals'

type AnatomyVariant = React.ComponentProps<typeof AnatomyVisual>['variant']

interface DashboardHeroProps {
  /** Small uppercase line above the title, e.g. "Good afternoon,". */
  eyebrow?: string
  /** Main greeting, e.g. "Dr. Anita Rao". */
  title: string
  /** One supporting line under the title. */
  subtitle?: string
  /** The positioning statement, e.g. "Your clinical workspace". */
  strapline?: string
  /** Primary + secondary calls to action. */
  actions?: { label: string; to: string; variant?: 'primary' | 'secondary' }[]
  /** Which anatomy visual occupies the dedicated visual region. */
  variant?: AnatomyVariant
  /**
   * Floating anatomical callout, e.g. { title: 'Knee Joint', parts: [...] }.
   * Rendered inside the visual region only, never over the copy.
   */
  callout?: { title: string; parts: string[]; linkLabel?: string }
  /**
   * Optional real content shown alongside the anatomy figure (e.g. the patient's
   * focus area). It is deliberately NOT inside the decorative aria-hidden region,
   * because it carries information the user needs to read.
   */
  side?: ReactNode
}

/**
 * Doctor dashboard hero.
 *
 * Layout is a two-column grid: copy on the left, a large anatomy visualisation
 * in a dedicated column on the right. The imagery is never a background layer,
 * so clinical text keeps full contrast at every breakpoint. Below the tablet
 * breakpoint the visual moves under the copy and dims.
 */
export function DashboardHero({
  eyebrow,
  title,
  subtitle,
  strapline,
  actions,
  variant = 'knee',
  callout,
  side,
}: DashboardHeroProps) {
  return (
    <section className="hero" aria-label={title}>
      <div className="hero__copy">
        {eyebrow ? <p className="hero__eyebrow">{eyebrow}</p> : null}
        <h1 className="hero__title">{title}</h1>
        {strapline ? <p className="hero__strapline">{strapline}</p> : null}
        {subtitle ? <p className="hero__subtitle">{subtitle}</p> : null}

        {actions && actions.length > 0 ? (
          <div className="hero__actions">
            {actions.map((action) => (
              <Link
                key={action.to + action.label}
                to={action.to}
                className={`btn btn--${action.variant ?? 'primary'}`}
              >
                {action.label}
              </Link>
            ))}
          </div>
        ) : null}
      </div>

      {/*
        The anatomy figure itself is decorative, so only the figure is hidden
        from assistive tech. `side` sits outside that region because it carries
        real, readable content.
      */}
      <div className="hero__visual">
        <AnatomyHero variant={variant} size="xl" animated />

        {callout ? (
          <div className="hero__callout">
            <JointVisualization
              title={callout.title}
              parts={callout.parts}
              linkLabel={callout.linkLabel}
            />
          </div>
        ) : null}

        {side}
      </div>
    </section>
  )
}

interface AIInsightPanelProps {
  pendingInvestigations: number
  overdueFollowups: number
  todaysAppointments: number
  patientsNeedingAttention: number
  /** Where the trailing arrow action navigates. */
  actionTo?: string
  actionLabel?: string
}

/**
 * Clinical AI Assistant.
 *
 * Deliberately a wide briefing band, not a chat window: a dark gradient surface
 * with a cyan bloom, carrying only counts the dashboard actually returned. It
 * points at real records; it never generates guidance.
 */
export function AIInsightPanel({
  pendingInvestigations,
  overdueFollowups,
  todaysAppointments,
  patientsNeedingAttention,
  actionTo = '/doctor/patients',
  actionLabel = 'Open patients',
}: AIInsightPanelProps) {
  const lines: ReactNode[] = []

  if (patientsNeedingAttention > 0) {
    lines.push(
      <li key="attention">
        <strong>{patientsNeedingAttention}</strong>{' '}
        {patientsNeedingAttention === 1 ? 'patient needs' : 'patients need'} attention based on
        recent activity.
      </li>,
    )
  }
  if (pendingInvestigations > 0) {
    lines.push(
      <li key="investigations">
        <strong>{pendingInvestigations}</strong>{' '}
        {pendingInvestigations === 1 ? 'investigation is' : 'investigations are'} still pending.
      </li>,
    )
  }
  if (overdueFollowups > 0) {
    lines.push(
      <li key="followups">
        <strong>{overdueFollowups}</strong>{' '}
        {overdueFollowups === 1 ? 'follow-up is' : 'follow-ups are'} past the due date.
      </li>,
    )
  }
  if (todaysAppointments > 0) {
    lines.push(
      <li key="appointments">
        <strong>{todaysAppointments}</strong>{' '}
        {todaysAppointments === 1 ? 'appointment is' : 'appointments are'} scheduled for today.
      </li>,
    )
  }

  return (
    <section className="ai-panel" aria-label="Clinical AI Assistant">
      <span className="ai-panel__icon" aria-hidden="true">
        <SparkleIcon />
      </span>

      <div className="ai-panel__body">
        <h2 className="ai-panel__title">Clinical AI Assistant</h2>

        {lines.length > 0 ? (
          <ul className="ai-panel__list">{lines}</ul>
        ) : (
          <p className="muted small">
            Nothing is outstanding right now. No overdue follow-ups, no pending investigations and
            no appointments scheduled for today.
          </p>
        )}
      </div>

      <Link to={actionTo} className="ai-panel__action" aria-label={actionLabel} title={actionLabel}>
        <ArrowRight size={17} aria-hidden="true" />
      </Link>
    </section>
  )
}

/** Four-point star with cardinal rays - reads as "intelligence", not a chat bubble. */
function SparkleIcon() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 3v4M12 17v4M3 12h4M17 12h4" />
      <path d="M12 8.5 13.6 12 12 15.5 10.4 12 12 8.5Z" />
    </svg>
  )
}

export default DashboardHero
