import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import type { AnatomyVisual } from '@/components/medical/AnatomyVisual'
import { AnatomyHero, JointVisualization } from '@/components/medical/MedicalVisuals'

type AnatomyVariant = React.ComponentProps<typeof AnatomyVisual>['variant']

interface DashboardHeroProps {
  eyebrow?: string
  title: string
  subtitle?: string
  strapline?: string
  actions?: { label: string; to: string; variant?: 'primary' | 'secondary' }[]
  variant?: AnatomyVariant
  portal?: 'doctor' | 'patient'
  callout?: { title: string; parts: string[]; linkLabel?: string; onOpen3D?: () => void }
  side?: ReactNode
  children?: ReactNode
}

/**
 * Reference-matched Dashboard Hero band.
 * Left column holds greeting + optional embedded KPI grid (`children`);
 * Right column holds the large 3D medical visualization + anatomical callout / focus card.
 */
export function DashboardHero({
  eyebrow,
  title,
  subtitle,
  strapline,
  actions,
  variant = 'knee',
  portal = 'doctor',
  callout,
  side,
  children,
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

        {children ? <div className="hero__kpis">{children}</div> : null}
      </div>

      <div className="hero__visual">
        <AnatomyHero variant={variant} size="xl" animated portal={portal} />

        {callout ? (
          <div className="hero__callout">
            <JointVisualization
              title={callout.title}
              parts={callout.parts}
              linkLabel={callout.linkLabel}
              onAction={callout.onOpen3D}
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
  actionTo?: string
  actionLabel?: string
}

/**
 * Wide glowing bottom Clinical AI Assistant panel (Reference Screen 2).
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
        {patientsNeedingAttention === 1 ? 'patient has' : 'patients have'} pending actions requiring
        clinical review.
      </li>,
    )
  }
  if (pendingInvestigations > 0) {
    lines.push(
      <li key="investigations">
        <strong>{pendingInvestigations}</strong>{' '}
        {pendingInvestigations === 1 ? 'investigation is' : 'investigations are'} awaiting results.
      </li>,
    )
  }
  if (overdueFollowups > 0) {
    lines.push(
      <li key="followups">
        <strong>{overdueFollowups}</strong>{' '}
        {overdueFollowups === 1 ? 'follow-up is' : 'follow-ups are'} past due.
      </li>,
    )
  }
  if (todaysAppointments > 0) {
    lines.push(
      <li key="appointments">
        <strong>{todaysAppointments}</strong>{' '}
        {todaysAppointments === 1 ? 'appointment is' : 'appointments are'} scheduled today.
      </li>,
    )
  }

  return (
    <section className="ai-panel" aria-label="Clinical AI Assistant">
      <span className="ai-panel__badge" aria-hidden="true">
        AI
      </span>

      <div className="ai-panel__body">
        <h2 className="ai-panel__title">Clinical AI Assistant</h2>

        {lines.length > 0 ? (
          <ul className="ai-panel__list">{lines}</ul>
        ) : (
          <p className="muted small">
            All queues are clear. No overdue follow-ups, no pending investigations and no remaining
            appointments today.
          </p>
        )}
      </div>

      <Link to={actionTo} className="ai-panel__action" aria-label={actionLabel} title={actionLabel}>
        <ArrowRight size={17} aria-hidden="true" />
      </Link>
    </section>
  )
}

export default DashboardHero
