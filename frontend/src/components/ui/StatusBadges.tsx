import { statusTone, priorityTone } from '@/utils/permissions'
import { Badge, type Tone } from './Badge'

/** Appointment status pill. */
export function AppointmentStatusBadge({ status }: { status: string }) {
  return <Badge tone={statusTone(status) as Tone} value={status} />
}

/** Follow-up status pill, which carries extra meaning for `missed`. */
export function FollowupStatusBadge({ status }: { status: string }) {
  return <Badge tone={statusTone(status) as Tone} value={status} />
}

/** Follow-up priority pill. */
export function PriorityBadge({ priority }: { priority: string | null }) {
  if (!priority) return <span className="subtle">—</span>
  return <Badge tone={priorityTone(priority) as Tone} value={priority} />
}

/** Generic status pill for investigations, medications and documents. */
export function StatusBadge({ status }: { status: string | null }) {
  if (!status) return <span className="subtle">—</span>
  return <Badge tone={statusTone(status) as Tone} value={status} />
}