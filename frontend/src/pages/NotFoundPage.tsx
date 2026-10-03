import { Link } from 'react-router-dom'
import { Home } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { useAuth } from '@/hooks/useAuth'
import { homePathFor } from '@/utils/permissions'

export default function NotFoundPage() {
  const { user } = useAuth()

  return (
    <div className="empty-state" style={{ minHeight: '60vh' }}>
      <span className="empty-state__icon">
        <Home size={24} aria-hidden="true" />
      </span>
      <p className="empty-state__title">Page not found</p>
      <p className="empty-state__body">
        The page you are looking for does not exist or you do not have access to it.
      </p>
      <Link to={homePathFor(user?.role)}>
        <Button variant="primary">Back to dashboard</Button>
      </Link>
    </div>
  )
}