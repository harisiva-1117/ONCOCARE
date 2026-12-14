import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import {
  Activity,
  BarChart3,
  Bell,
  CalendarDays,
  ChevronDown,
  ClipboardCheck,
  ClipboardList,
  FileText,
  FlaskConical,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Pill,
  Search,
  Settings,
  Sun,
  TrendingUp,
  Users,
  X,
} from 'lucide-react'
import * as dashboardApi from '@/api/dashboard'
import { Avatar } from '@/components/ui/Avatar'
import { useAuth } from '@/hooks/useAuth'
import { useTheme } from '@/hooks/useTheme'
import { homePathFor, isDoctor } from '@/utils/permissions'
import { formatDate } from '@/utils/formatters'

const DOCTOR_SPECIALITY = 'Orthopaedic Surgeon'

interface NavItem {
  to: string
  label: string
  icon: typeof LayoutDashboard
  end?: boolean
}

const DOCTOR_NAV: { section?: string; items: NavItem[] }[] = [
  {
    items: [
      { to: '/doctor/dashboard', label: 'Dashboard', icon: LayoutDashboard, end: true },
      { to: '/doctor/patients', label: 'Patients', icon: Users, end: true },
      { to: '/doctor/appointments', label: 'Appointments', icon: CalendarDays },
      { to: '/doctor/followups', label: 'Follow-ups', icon: ClipboardCheck },
    ],
  },
  {
    section: 'RECORDS',
    items: [
      { to: '/doctor/consultations', label: 'Consultations', icon: ClipboardList },
      { to: '/doctor/investigations', label: 'Investigations', icon: FlaskConical },
      { to: '/doctor/medications', label: 'Medications', icon: Pill },
      { to: '/doctor/documents', label: 'Documents', icon: FileText },
    ],
  },
  {
    items: [{ to: '/doctor/analytics', label: 'Analytics', icon: BarChart3 }],
  },
]

const PATIENT_NAV: NavItem[] = [
  { to: '/patient/dashboard', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/patient/appointments', label: 'My Appointments', icon: CalendarDays },
  { to: '/patient/consultations', label: 'My Consultations', icon: ClipboardList },
  { to: '/patient/documents', label: 'My Documents', icon: FileText },
  { to: '/patient/progress', label: 'My Progress', icon: TrendingUp },
  { to: '/patient/timeline', label: 'My Care Journey', icon: History },
  { to: '/patient/medications', label: 'My Medications', icon: Pill },
]

interface AlertNotice {
  id: string
  title: string
  meta: string
  to: string
}

export default function AppLayout() {
  const { user, signOut } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [isNavOpen, setIsNavOpen] = useState(false)
  const [isMenuOpen, setIsMenuOpen] = useState(false)
  const [isNotifOpen, setIsNotifOpen] = useState(false)
  const [alerts, setAlerts] = useState<AlertNotice[] | null>(null)
  const [loadingAlerts, setLoadingAlerts] = useState(false)
  const [searchDraft, setSearchDraft] = useState('')
  const menuRef = useRef<HTMLDivElement>(null)
  const notifRef = useRef<HTMLDivElement>(null)

  const doctor = isDoctor(user?.role)
  const navSections = doctor ? DOCTOR_NAV : [{ items: PATIENT_NAV }]
  const { skin, toggle } = useTheme(doctor ? 'doctor' : 'patient')

  useEffect(() => {
    setIsNavOpen(false)
    setIsMenuOpen(false)
    setIsNotifOpen(false)
  }, [location.pathname])

  useEffect(() => {
    const { body } = document
    body.classList.remove('theme-doctor', 'theme-patient', 'is-dark', 'is-light')
    body.classList.add(doctor ? 'theme-doctor' : 'theme-patient')
    body.classList.add(skin === 'dark' ? 'is-dark' : 'is-light')
    return () => {
      body.classList.remove('theme-doctor', 'theme-patient', 'is-dark', 'is-light')
    }
  }, [doctor, skin])

  useEffect(() => {
    if (!isMenuOpen && !isNotifOpen) return

    function onPointerDown(event: MouseEvent) {
      const target = event.target as Node
      if (isMenuOpen && menuRef.current && !menuRef.current.contains(target)) {
        setIsMenuOpen(false)
      }
      if (isNotifOpen && notifRef.current && !notifRef.current.contains(target)) {
        setIsNotifOpen(false)
      }
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setIsMenuOpen(false)
        setIsNotifOpen(false)
      }
    }

    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [isMenuOpen, isNotifOpen])

  async function toggleNotifications() {
    const next = !isNotifOpen
    setIsNotifOpen(next)
    if (!next) return

    setLoadingAlerts(true)
    try {
      if (doctor) {
        const dash = await dashboardApi.getDoctorDashboard()
        const items: AlertNotice[] = []
        if (dash.overdue_followups > 0) {
          items.push({
            id: 'overdue',
            title: `${dash.overdue_followups} overdue follow-up${dash.overdue_followups === 1 ? '' : 's'}`,
            meta: 'Requires clinical action',
            to: '/doctor/followups?status=pending',
          })
        }
        if (dash.pending_investigations > 0) {
          items.push({
            id: 'inv',
            title: `${dash.pending_investigations} investigation${dash.pending_investigations === 1 ? '' : 's'} awaiting results`,
            meta: 'Reports to review',
            to: '/doctor/investigations?status=pending',
          })
        }
        if (dash.todays_appointments > 0) {
          items.push({
            id: 'appt',
            title: `${dash.todays_appointments} appointment${dash.todays_appointments === 1 ? '' : 's'} scheduled today`,
            meta: 'Today’s schedule',
            to: '/doctor/appointments',
          })
        }
        setAlerts(items)
      } else {
        const dash = await dashboardApi.getPatientDashboard()
        const items: AlertNotice[] = []
        if (dash.next_appointment?.appointment_date) {
          items.push({
            id: 'next-appt',
            title: 'Upcoming appointment',
            meta: formatDate(dash.next_appointment.appointment_date),
            to: '/patient/appointments',
          })
        }
        if (dash.pending_followups.length > 0) {
          items.push({
            id: 'followups',
            title: `${dash.pending_followups.length} follow-up action${dash.pending_followups.length === 1 ? '' : 's'} due`,
            meta: 'View your follow-ups',
            to: '/patient/followups',
          })
        }
        if (dash.pending_investigations.length > 0) {
          items.push({
            id: 'pending-inv',
            title: `${dash.pending_investigations.length} test${dash.pending_investigations.length === 1 ? '' : 's'} awaiting results`,
            meta: 'View your investigations',
            to: '/patient/investigations',
          })
        }
        setAlerts(items)
      }
    } catch {
      setAlerts([])
    } finally {
      setLoadingAlerts(false)
    }
  }

  function handleSignOut() {
    signOut()
    navigate('/login', { replace: true })
  }

  return (
    <div className={`app-shell${doctor ? ' app-shell--doctor' : ' app-shell--patient'}`}>
      <a className="skip-link" href="#main-content">
        Skip to content
      </a>

      <aside className={`sidebar${isNavOpen ? ' is-open' : ''}`} aria-label="Sidebar">
        <div className="sidebar__brand-wrap">
          <Link
            to={homePathFor(user?.role)}
            className="brand"
            style={{ color: 'inherit', flex: '1 1 auto', minWidth: 0 }}
          >
            <span className="brand__mark" aria-hidden="true">
              <Activity size={18} />
            </span>
            <span className="brand__text">
              <span className="brand__name">ORTHOCARE</span>
              <span className="brand__sub">{doctor ? 'Doctor Portal' : 'Patient Portal'}</span>
            </span>
          </Link>
          <button
            type="button"
            className="icon-button sidebar__close"
            aria-label="Close navigation"
            onClick={() => setIsNavOpen(false)}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <nav className="sidebar__nav" aria-label="Main">
          {navSections.map((group, index) => (
            <div key={group.section ?? index}>
              {group.section ? (
                <p className="sidebar__section" id={`nav-group-${index}`}>
                  {group.section}
                </p>
              ) : null}
              <div className="stack-sm" style={{ gap: 3 }}>
                {group.items.map((item) => (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    className={({ isActive }) => `nav-link${isActive ? ' is-active' : ''}`}
                  >
                    <item.icon size={17} aria-hidden="true" />
                    <span>{item.label}</span>
                  </NavLink>
                ))}
              </div>
            </div>
          ))}
        </nav>

        <div className="sidebar__footer">
          <button
            type="button"
            className="sidebar__identity"
            onClick={() => setIsMenuOpen((open) => !open)}
            aria-haspopup="menu"
            aria-expanded={isMenuOpen}
          >
            <Avatar name={user?.name} />
            <span className="sidebar__identity-text">
              <span className="sidebar__identity-name truncate">{user?.name ?? 'Account'}</span>
              <span className="sidebar__identity-role truncate">
                {doctor ? DOCTOR_SPECIALITY : 'Patient'}
              </span>
            </span>
          </button>
        </div>
      </aside>

      {isNavOpen ? (
        <button
          type="button"
          className="nav-scrim"
          aria-label="Close navigation"
          onClick={() => setIsNavOpen(false)}
        />
      ) : null}

      <header className="topbar">
        <button
          type="button"
          className="icon-button nav-toggle"
          aria-label="Open navigation"
          aria-expanded={isNavOpen}
          onClick={() => setIsNavOpen(true)}
        >
          {isNavOpen ? <X size={19} aria-hidden="true" /> : <Menu size={19} aria-hidden="true" />}
        </button>

        <div className="topbar__search">
          <Search className="topbar__search-icon" size={16} aria-hidden="true" />
          <input
            type="search"
            value={searchDraft}
            onChange={(event) => setSearchDraft(event.target.value)}
            placeholder={
              doctor ? 'Search patients by name or phone...' : 'Search your care journey...'
            }
            aria-label={doctor ? 'Search patients' : 'Search your care journey'}
            onKeyDown={(event) => {
              if (event.key !== 'Enter') return
              const value = searchDraft.trim()
              if (doctor) {
                navigate(
                  value ? `/doctor/patients?q=${encodeURIComponent(value)}` : '/doctor/patients',
                )
              } else {
                navigate(
                  value ? `/patient/timeline?q=${encodeURIComponent(value)}` : '/patient/timeline',
                )
              }
            }}
          />
        </div>

        <div className="topbar__spacer" />

        <button
          type="button"
          className="icon-button theme-toggle"
          onClick={toggle}
          aria-label={`Switch to ${skin === 'dark' ? 'light' : 'dark'} theme`}
          title={`Switch to ${skin === 'dark' ? 'light' : 'dark'} theme`}
        >
          {skin === 'dark' ? (
            <Sun size={17} aria-hidden="true" />
          ) : (
            <Moon size={17} aria-hidden="true" />
          )}
        </button>

        <div style={{ position: 'relative' }} ref={notifRef}>
          <button
            type="button"
            className="icon-button"
            aria-label="Clinical alerts"
            aria-expanded={isNotifOpen}
            onClick={() => void toggleNotifications()}
          >
            <Bell size={18} aria-hidden="true" />
            {alerts && alerts.length > 0 ? <span className="icon-button__dot" /> : null}
          </button>

          {isNotifOpen ? (
            <div className="dropdown" role="dialog" aria-label="Alerts" style={{ minWidth: 280 }}>
              <div className="dropdown__header">
                <p className="strong small">Notifications</p>
                <p className="xsmall subtle">Live items from your records</p>
              </div>
              {loadingAlerts ? (
                <p className="xsmall muted" style={{ padding: '8px 10px' }}>
                  Checking records…
                </p>
              ) : !alerts || alerts.length === 0 ? (
                <p className="xsmall muted" style={{ padding: '8px 10px' }}>
                  No urgent alerts right now.
                </p>
              ) : (
                <div className="stack-sm" style={{ gap: 4 }}>
                  {alerts.map((item) => (
                    <Link
                      key={item.id}
                      to={item.to}
                      className="dropdown__item"
                      onClick={() => setIsNotifOpen(false)}
                      style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 2 }}
                    >
                      <span className="small strong">{item.title}</span>
                      <span className="xsmall subtle">{item.meta}</span>
                    </Link>
                  ))}
                </div>
              )}
            </div>
          ) : null}
        </div>

        <span className="topbar__divider" aria-hidden="true" />

        <div style={{ position: 'relative' }} ref={menuRef}>
          <button
            type="button"
            className="user-menu"
            onClick={() => setIsMenuOpen((open) => !open)}
            aria-haspopup="menu"
            aria-expanded={isMenuOpen}
          >
            <Avatar name={user?.name} />
            <span className="stack-sm" style={{ gap: 0, alignItems: 'flex-start' }}>
              <span className="user-menu__name truncate">{user?.name ?? 'Account'}</span>
              <span className="user-menu__role">
                {doctor ? DOCTOR_SPECIALITY : 'Patient'}
              </span>
            </span>
            <ChevronDown size={15} aria-hidden="true" />
          </button>

          {isMenuOpen ? (
            <div className="dropdown" role="menu">
              <div className="dropdown__header">
                <p className="strong small truncate">{user?.name}</p>
                <p className="xsmall subtle truncate">{user?.email}</p>
              </div>
              <Link to="/profile" className="dropdown__item" role="menuitem">
                <Settings size={16} aria-hidden="true" />
                <span>My profile</span>
              </Link>
              <button
                type="button"
                role="menuitem"
                className="dropdown__item"
                onClick={toggle}
              >
                {skin === 'dark' ? (
                  <Sun size={16} aria-hidden="true" />
                ) : (
                  <Moon size={16} aria-hidden="true" />
                )}
                <span>{skin === 'dark' ? 'Light theme' : 'Dark theme'}</span>
              </button>
              <button
                type="button"
                role="menuitem"
                className="dropdown__item dropdown__item--danger"
                onClick={handleSignOut}
              >
                <LogOut size={16} aria-hidden="true" />
                <span>Sign out</span>
              </button>
            </div>
          ) : null}
        </div>
      </header>

      <main className="main" id="main-content">
        <div className="main__inner">
          <Outlet />
        </div>
      </main>
    </div>
  )
}
