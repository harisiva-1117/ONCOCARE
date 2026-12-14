import type { ReactNode } from 'react'
import { ArrowLeft, Mail, MapPin, Phone } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Avatar } from '@/components/ui/Avatar'
import { AnatomyVisual } from '@/components/medical/AnatomyVisual'
import { humanise, formatDate } from '@/utils/formatters'
import type { PatientRead } from '@/types/api'

type AnatomyVariant = React.ComponentProps<typeof AnatomyVisual>['variant']

export function anatomyForCondition(records: string[]): AnatomyVariant {
  const text = records.filter(Boolean).join(' ').toLowerCase()

  if (!text.trim()) return 'knee'

  const rules: { variant: AnatomyVariant; patterns: RegExp }[] = [
    {
      variant: 'knee',
      patterns: /\b(knee|knees|patella|patellar|tibial|femoral|acl|pcl|meniscus|meniscal|arthroscopy)\b/,
    },
    {
      variant: 'spine',
      patterns: /\b(spine|spinal|lumbar|cervical|thoracic|sacral|vertebra|vertebrae|disc|discs|back pain|scoliosis|sciatica)\b/,
    },
    {
      variant: 'hip',
      patterns: /\b(hip|hips|femoral head|acetabulum|pelvis|pelvic)\b/,
    },
  ]

  for (const rule of rules) {
    if (rule.patterns.test(text)) return rule.variant
  }

  return 'musculoskeletal'
}

export function PatientHeader({
  patient,
  actions,
  anatomyVariant,
  conditionLabel,
}: {
  patient: PatientRead
  actions?: ReactNode
  anatomyVariant?: AnatomyVariant
  conditionLabel?: string | null
}) {
  const displayName = patient.name ?? patient.patient_code
  const demographics = [
    patient.age !== null && patient.age !== undefined ? `${patient.age} yrs` : null,
    patient.gender ? humanise(patient.gender) : null,
    conditionLabel || (patient.blood_group ? `Blood ${patient.blood_group}` : null),
  ]
    .filter(Boolean)
    .join(' · ')

  return (
    <section className="pt-header patient-header" aria-label="Patient details">
      <div className="pt-header__content">
        <div className="pt-header__top">
          <Link to="/doctor/patients" className="pt-header__back">
            <ArrowLeft size={15} aria-hidden="true" />
            <span>Patients</span>
          </Link>
          {actions ? <div className="pt-header__actions">{actions}</div> : null}
        </div>

        <div className="pt-header__main">
          <Avatar name={patient.name} size="lg" />

          <div className="pt-header__identity">
            <div className="pt-header__name-row">
              <h1 className="pt-header__name">{displayName}</h1>
              <span className={`badge ${patient.user_id ? 'badge--success' : 'badge--neutral'}`}>
                {patient.user_id ? '• Active' : 'Unlinked'}
              </span>
            </div>

            {demographics ? <p className="pt-header__subline">{demographics}</p> : null}

            <dl className="pt-header__facts">
              {patient.phone ? (
                <div className="pt-fact">
                  <dt className="pt-fact__label">
                    <Phone size={13} aria-hidden="true" />
                    <span>Phone:</span>
                  </dt>
                  <dd className="pt-fact__value">
                    <a href={`tel:${patient.phone}`} className="pt-fact__link">
                      {patient.phone}
                    </a>
                  </dd>
                </div>
              ) : null}

              <div className="pt-fact">
                <dt className="pt-fact__label">Patient ID:</dt>
                <dd className="pt-fact__value mono">{patient.patient_code}</dd>
              </div>

              {patient.email ? (
                <div className="pt-fact">
                  <dt className="pt-fact__label">
                    <Mail size={13} aria-hidden="true" />
                  </dt>
                  <dd className="pt-fact__value">
                    <a href={`mailto:${patient.email}`} className="pt-fact__link">
                      {patient.email}
                    </a>
                  </dd>
                </div>
              ) : null}

              {patient.address ? (
                <div className="pt-fact">
                  <dt className="pt-fact__label">
                    <MapPin size={13} aria-hidden="true" />
                  </dt>
                  <dd className="pt-fact__value">{patient.address}</dd>
                </div>
              ) : null}
            </dl>

            <p className="pt-header__registered">
              Registered {formatDate(patient.created_at)}
            </p>
          </div>
        </div>
      </div>

      {anatomyVariant ? (
        <div className="patient-header__visual" aria-hidden="true">
          <AnatomyVisual variant={anatomyVariant} size="md" animated portal="doctor" />
        </div>
      ) : null}
    </section>
  )
}
