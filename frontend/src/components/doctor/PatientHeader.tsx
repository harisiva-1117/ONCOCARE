import type { ReactNode } from 'react'
import { CalendarDays, Mail, MapPin, Phone, UserRound } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Avatar } from '@/components/ui/Avatar'
import { AnatomyVisual } from '@/components/medical/AnatomyVisual'
import { humanise, formatDate } from '@/utils/formatters'
import type { PatientRead } from '@/types/api'

type AnatomyVariant = React.ComponentProps<typeof AnatomyVisual>['variant']

/**
 * Choose the joint visual from the patient's actual recorded conditions.
 *
 * The keywords are matched against text the doctor really wrote (chief
 * complaint, consultation summary, appointment reason). Nothing is assumed: a
 * patient with no matching text falls back to a neutral anatomy visual rather
 * than being given a knee or spine they may not have a problem with.
 */
export function anatomyForCondition(records: string[]): AnatomyVariant {
  const text = records.filter(Boolean).join(' ').toLowerCase()

  if (!text.trim()) return 'musculoskeletal'

  const rules: { variant: AnatomyVariant; patterns: RegExp }[] = [
    { variant: 'knee', patterns: /\b(knee|knees|patella|patellar|tibial|femoral|acl|pcl|meniscus|meniscal|arthroscopy)\b/ },
    { variant: 'spine', patterns: /\b(spine|spinal|lumbar|cervical|thoracic|sacral|vertebra|vertebrae|disc|discs|back pain|scoliosis|sciatica)\b/ },
    { variant: 'hip', patterns: /\b(hip|hips|hippocampal|femoral head|acetabulum|pelvis|pelvic)\b/ },
    { variant: 'shoulder', patterns: /\b(shoulder|shoulders|clavicle|clavicular|acromioclavicular|rotator cuff|deltoid)\b/ },
  ]

  for (const rule of rules) {
    if (rule.patterns.test(text)) return rule.variant
  }

  return 'musculoskeletal'
}

/**
 * Patient identity header.
 *
 * Every value comes from the patient record; nothing is defaulted to a
 * placeholder name, and missing demographics are simply omitted rather than
 * shown as "unknown".
 */
export function PatientHeader({
  patient,
  actions,
  anatomyVariant,
  lastVisitDate,
  nextFollowUpDate,
}: {
  patient: PatientRead
  actions?: ReactNode
  /** Joint visual for the header's dedicated visual column. */
  anatomyVariant?: AnatomyVariant
  lastVisitDate?: string | null
  nextFollowUpDate?: string | null
}) {
  const displayName = patient.name ?? patient.patient_code

  return (
    <section className="pt-header patient-header" aria-label="Patient details">
      <div className="pt-header__top">
        <Link to="/doctor/patients" className="pt-header__back">
          <ArrowLeftIcon />
          <span>Patients</span>
        </Link>
        {actions ? <div className="pt-header__actions">{actions}</div> : null}
      </div>

      <div className="pt-header__main">
        <Avatar name={patient.name} size="lg" />

        <div className="pt-header__identity">
          <div className="pt-header__name-row">
            <h1 className="pt-header__name">{displayName}</h1>
            <span className="pt-header__code">{patient.patient_code}</span>
          </div>

          <dl className="pt-header__facts">
            {patient.age !== null ? <Fact icon={<UserRound size={14} />} value={`${patient.age} yrs`} /> : null}
            {patient.gender ? <Fact value={humanise(patient.gender)} /> : null}
            {patient.date_of_birth ? (
              <Fact icon={<CalendarDays size={14} />} value={formatDate(patient.date_of_birth)} />
            ) : null}
            {patient.blood_group ? <Fact value={`Blood ${patient.blood_group}`} /> : null}
            {patient.phone ? <Fact icon={<Phone size={14} />} value={patient.phone} href={`tel:${patient.phone}`} /> : null}
            {patient.email ? <Fact icon={<Mail size={14} />} value={patient.email} href={`mailto:${patient.email}`} /> : null}
            {patient.address ? <Fact icon={<MapPin size={14} />} value={patient.address} /> : null}
          </dl>

          <p className="pt-header__registered">
            Registered {formatDate(patient.created_at)}
            <span className="pt-header__sep" aria-hidden="true">
              &middot;
            </span>
            {patient.user_id ? 'Portal account active' : 'No portal account'}
          </p>

          {lastVisitDate || nextFollowUpDate ? (
            <p className="pt-header__registered">
              {lastVisitDate ? <>Last visit: {formatDate(lastVisitDate)}</> : null}
              {lastVisitDate && nextFollowUpDate ? (
                <span className="pt-header__sep" aria-hidden="true">
                  &middot;
                </span>
              ) : null}
              {nextFollowUpDate ? <>Next follow-up: {formatDate(nextFollowUpDate)}</> : null}
            </p>
          ) : null}
        </div>

        {/* Condition-specific anatomy, confined to its own column. Decorative. */}
        {anatomyVariant ? (
          <div className="patient-header__visual" aria-hidden="true">
            <AnatomyVisual variant={anatomyVariant} size="md" animated />
          </div>
        ) : null}
      </div>
    </section>
  )
}

function Fact({
  icon,
  value,
  href,
}: {
  icon?: ReactNode
  value: string
  href?: string
}) {
  return (
    <div className="pt-fact">
      <dt className="pt-fact__label">
        {icon}
        <span className="visually-hidden"> </span>
      </dt>
      <dd className="pt-fact__value">
        {href ? (
          <a href={href} className="pt-fact__link">
            {value}
          </a>
        ) : (
          value
        )}
      </dd>
    </div>
  )
}

function ArrowLeftIcon() {
  return (
    <svg
      width="15"
      height="15"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M19 12H5" />
      <path d="m12 19-7-7 7-7" />
    </svg>
  )
}
