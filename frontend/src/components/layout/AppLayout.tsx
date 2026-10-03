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
import { Avatar } from '@/components/ui/Avatar'
import { useAuth } from '@/hooks/useAuth'
import { useTheme } from '@/hooks/useTheme'
import { homePathFor, isDoctor } from '@/utils/permissions'

/** Shown under the name in the topbar + sidebar footer. */
const DOCTOR_SPECIALITY = 'Orthopaedic Surgeon'

interface NavItem {
  to: string
  label: string
  icon: typeof LayoutDashboard
  /** Marks the link active for nested routes too. */
  end?: boolean
}

/** Navigation groups match the reference sidebar exactly. */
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
    section: 'Records',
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
  { to: '/patient/medications', label: 'My Medications', icon: Pill },
  { to: '/patient/documents', label: 'My Documents', icon: FileText },
  { to: '/patient/progress', label: 'My Progress', icon: TrendingUp },
  // NOTE: "Messages" is deliberately absent. No messaging endpoint exists, and
  // inventing one is not allowed - see the API limitations section of the report.
]

export default function AppLayout() {
  const { user, signOut } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [isNavOpen, setIsNavOpen] = useState(false)
  const [isMenuOpen, setIsMenuOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)

  const doctor = isDoctor(user?.role)
  const navSections = doctor ? DOCTOR_NAV : [{ items: PATIENT_NAV }]
  const { skin, toggle } = useTheme(doctor ? 'doctor' : 'patient')

  // A route change should close the mobile drawer.
  useEffect(() => {
    setIsNavOpen(false)
    setIsMenuOpen(false)
  }, [location.pathname])

  // The two portals share one component language but carry different visual
  // personalities, so the palette is driven by classes on <body>: the portal
  // picks the family, and `is-dark` / `is-light` picks the skin within it.
  useEffect(() => {
    const { body } = document
    body.classList.remove('theme-doctor', 'theme-patient', 'is-dark', 'is-light')
    body.classList.add(doctor ? 'theme-doctor' : 'theme-patient')
    body.classList.add(skin === 'dark' ? 'is-dark' : 'is-light')
    return () => {
      body.classList.remove('theme-doctor', 'theme-patient', 'is-dark', 'is-light')
    }
  }, [doctor, skin])

  // Close the user menu on outside click or Escape.
  useEffect(() => {
    if (!isMenuOpen) return

    function onPointerDown(event: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setIsMenuOpen(false)
      }
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setIsMenuOpen(false)
    }

    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [isMenuOpen])

  function handleSignOut() {
    // No logout endpoint exists, so the token is discarded client-side.
    signOut()
    navigate('/login', { replace: true })
  }

  return (
    <div className={`app-shell${doctor ? ' app-shell--doctor' : ' app-shell--patient'}`}>
      <a className="skip-link" href="#main-content">
        Skip to content
      </a>

      <aside
        className={`sidebar${isNavOpen ? ' is-open' : ''}`}
        aria-label="Sidebar"
      >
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
          {/* Only rendered as a control on mobile; hidden by CSS on desktop. */}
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
              <div className="stack-sm" style={{ gap: 2 }}>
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
          {/* Signed-in identity block, per the reference sidebar footer. */}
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

        {doctor ? (
          <div className="topbar__search">
            <Search className="topbar__search-icon" size={16} aria-hidden="true" />
            <input
              type="search"
              placeholder="Search patients by name or phone"
              aria-label="Search patients"
              onKeyDown={(event) => {
                if (event.key !== 'Enter') return
                const value = event.currentTarget.value.trim()
                navigate(value ? `/doctor/patients?q=${encodeURIComponent(value)}` : '/doctor/patients')
              }}
            />
          </div>
        ) : (
          <span className="topbar__spacer" />
        )}

        <div className="topbar__spacer" />

        {/* Theme toggle. The portal decides the default; this persists an
            explicit choice to localStorage. */}
        <button
          type="button"
          className="icon-button theme-toggle"
          onClick={toggle}
          aria-label={`Switch to ${skin === 'dark' ? 'light' : 'dark'} theme`}
          title={`Switch to ${skin === 'dark' ? 'light' : 'dark'} theme`}
        >
          {skin === 'dark' ? <Sun size={17} aria-hidden="true" /> : <Moon size={17} aria-hidden="true" />}
        </button>

        {/* Notifications are a read-only surface here: there is no
            notifications endpoint, so nothing is fabricated. */}
        <button
          type="button"
          className="icon-button"
          aria-label="Notifications"
          title="No new notifications"
          disabled
        >
          <Bell size={18} aria-hidden="true" />
        </button>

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
                {skin === 'dark' ? <Sun size={16} aria-hidden="true" /> : <Moon size={16} aria-hidden="true" />}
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