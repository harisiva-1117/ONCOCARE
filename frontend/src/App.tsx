import { Navigate, Route, Routes } from 'react-router-dom'
import AppLayout from '@/components/layout/AppLayout'
import { DoctorRoute, PatientRoute, ProtectedRoute, RoleHome } from '@/routes/ProtectedRoute'
import LoginPage from '@/pages/LoginPage'
import RegisterPage from '@/pages/RegisterPage'
import NotFoundPage from '@/pages/NotFoundPage'
import ProfilePage from '@/pages/ProfilePage'
import DoctorDashboardPage from '@/pages/doctor/DoctorDashboardPage'
import DoctorAnalyticsPage from '@/pages/doctor/DoctorAnalyticsPage'
import PatientsListPage from '@/pages/doctor/PatientsListPage'
import PatientFormPage from '@/pages/doctor/PatientFormPage'
import PatientDetailPage from '@/pages/doctor/PatientDetailPage'
import AppointmentsPage from '@/pages/doctor/AppointmentsPage'
import FollowupsPage from '@/pages/doctor/FollowupsPage'
import ConsultationsPage from '@/pages/doctor/ConsultationsPage'
import InvestigationsPage from '@/pages/doctor/InvestigationsPage'
import MedicationsPage from '@/pages/doctor/MedicationsPage'
import DocumentsPage from '@/pages/doctor/DocumentsPage'
import PatientDashboardPage from '@/pages/patient/PatientDashboardPage'
import PatientProgressPage from '@/pages/patient/PatientProgressPage'
import PatientTimelinePage from '@/pages/patient/PatientTimelinePage'
import {
  PatientAppointmentsPage,
  PatientConsultationsPage,
  PatientDocumentsPage,
  PatientFollowupsPage,
  PatientInvestigationsPage,
  PatientMedicationsPage,
} from '@/pages/patient'
import { useAuth } from '@/hooks/useAuth'
import { homePathFor } from '@/utils/permissions'

/** `/` just forwards to whichever portal the signed-in role belongs to. */
function LandingRedirect() {
  const { user, isInitialising } = useAuth()
  if (isInitialising) return null
  return <Navigate to={homePathFor(user?.role)} replace />
}

export default function App() {
  return (
    <Routes>
      {/* Public */}
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />

      {/* Authenticated shell */}
      <Route
        element={
          <ProtectedRoute>
            <AppLayout />
          </ProtectedRoute>
        }
      >
        <Route path="/" element={<LandingRedirect />} />

        <Route path="/doctor/dashboard" element={<DoctorRoute><DoctorDashboardPage /></DoctorRoute>} />
      <Route path="/doctor/analytics" element={<DoctorRoute><DoctorAnalyticsPage /></DoctorRoute>} />
        <Route path="/doctor/patients" element={<DoctorRoute><PatientsListPage /></DoctorRoute>} />
        <Route path="/doctor/patients/new" element={<DoctorRoute><PatientFormPage /></DoctorRoute>} />
        <Route path="/doctor/patients/:patientId" element={<DoctorRoute><PatientDetailPage /></DoctorRoute>} />
        <Route path="/doctor/patients/:patientId/edit" element={<DoctorRoute><PatientFormPage /></DoctorRoute>} />
        <Route path="/doctor/appointments" element={<DoctorRoute><AppointmentsPage /></DoctorRoute>} />
        <Route path="/doctor/followups" element={<DoctorRoute><FollowupsPage /></DoctorRoute>} />
        <Route path="/doctor/consultations" element={<DoctorRoute><ConsultationsPage /></DoctorRoute>} />
        <Route path="/doctor/investigations" element={<DoctorRoute><InvestigationsPage /></DoctorRoute>} />
        <Route path="/doctor/medications" element={<DoctorRoute><MedicationsPage /></DoctorRoute>} />
        <Route path="/doctor/documents" element={<DoctorRoute><DocumentsPage /></DoctorRoute>} />

        <Route path="/patient/dashboard" element={<PatientRoute><PatientDashboardPage /></PatientRoute>} />
        <Route path="/patient/progress" element={<PatientRoute><PatientProgressPage /></PatientRoute>} />
        <Route path="/patient/timeline" element={<PatientRoute><PatientTimelinePage /></PatientRoute>} />
        <Route path="/patient/appointments" element={<PatientRoute><PatientAppointmentsPage /></PatientRoute>} />
        <Route path="/patient/followups" element={<PatientRoute><PatientFollowupsPage /></PatientRoute>} />
        <Route path="/patient/consultations" element={<PatientRoute><PatientConsultationsPage /></PatientRoute>} />
        <Route path="/patient/investigations" element={<PatientRoute><PatientInvestigationsPage /></PatientRoute>} />
        <Route path="/patient/medications" element={<PatientRoute><PatientMedicationsPage /></PatientRoute>} />
        <Route path="/patient/documents" element={<PatientRoute><PatientDocumentsPage /></PatientRoute>} />

        <Route path="/profile" element={<ProfilePage />} />

        {/* Wrong portal for the signed-in role: send them home. */}
        <Route path="/doctor/*" element={<RoleHome role="patient" />} />
        <Route path="/patient/*" element={<RoleHome role="doctor" />} />

        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  )
}