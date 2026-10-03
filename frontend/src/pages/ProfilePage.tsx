import { useAuth } from '@/hooks/useAuth'
import { PageHeader } from '@/components/layout/PageHeader'
import { Card } from '@/components/ui/Card'
import { UserBlock } from '@/components/ui/Avatar'
import { formatDate } from '@/utils/formatters'

/**
 * Read-only profile. The backend exposes no "update my account" endpoint, so
 * this screen deliberately shows values only.
 */
export default function ProfilePage() {
  const { user } = useAuth()

  return (
    <>
      <PageHeader title="My profile" subtitle="Your account details as held by the clinic." />

      <div className="stack">
        <Card title="Account">
          <UserBlock name={user?.name} role={user?.role} email={user?.email} size="lg" />
        </Card>

        <Card title="Details">
          <dl className="stack-sm" style={{ margin: 0 }}>
            <div className="spread">
              <dt className="muted small">Email</dt>
              <dd className="small" style={{ margin: 0 }}>{user?.email ?? '—'}</dd>
            </div>
            <div className="spread">
              <dt className="muted small">Role</dt>
              <dd className="small" style={{ margin: 0, textTransform: 'capitalize' }}>
                {user?.role ?? '—'}
              </dd>
            </div>
            <div className="spread">
              <dt className="muted small">Status</dt>
              <dd className="small" style={{ margin: 0 }}>
                {user?.is_active === false ? 'Inactive' : 'Active'}
              </dd>
            </div>
            <div className="spread">
              <dt className="muted small">Registered</dt>
              <dd className="small" style={{ margin: 0 }}>{formatDate(user?.created_at)}</dd>
            </div>
          </dl>
        </Card>
      </div>
    </>
  )
}