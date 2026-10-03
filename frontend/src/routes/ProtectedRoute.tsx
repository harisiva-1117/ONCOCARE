/**
 * Route guards.
 *
 * These only decide what to render; the backend remains the security authority
 * and will still return 403 for a role that reaches the wrong endpoint.
 */
import { Navigate, useLocation } from 'react-router-dom'
import type { ReactNode } from 'react'
import { useAuth } from '@/hooks/useAuth'
import type { UserRole } from '@/types/api'
import { FullPageSpinner } from '@/components/ui/Spinner'

/** Requires a valid session; otherwise redirects to /login. */
export function ProtectedRoute({ children }: { children: ReactNode }) {
  const { isAuthenticated, isInitialising } = useAuth()
  const location = useLocation()

  if (isInitialising) return <FullPageSpinner label="Restoring your session" />
  if (!isAuthenticated) {
    // Remember where they were headed so login can return them there.
    return <Navigate to="/login" replace state={{ from: location.pathname }} />
  }
  return <>{children}</>
}

/** Requires the doctor role. A patient is redirected to their own dashboard. */
export function DoctorRoute({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  if (user?.role !== 'doctor') {
    return <Navigate to="/patient/dashboard" replace />
  }
  return <>{children}</>
}

/** Requires the patient role. A doctor is redirected to the doctor dashboard. */
export function PatientRoute({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  if (user?.role !== 'patient') {
    return <Navigate to="/doctor/dashboard" replace />
  }
  return <>{children}</>
}

/** Sends each role to its own home page after signing in. */
export function RoleHome({ role }: { role: UserRole | undefined }) {
  if (role === 'doctor') return <Navigate to="/doctor/dashboard" replace />
  return <Navigate to="/patient/dashboard" replace />
}