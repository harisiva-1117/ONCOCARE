/**
 * API types for the HealthCare Continuity Platform.
 *
 * Every interface in this file is derived from the backend's live OpenAPI
 * schema (http://localhost:8000/openapi.json) - field names, optionality and
 * nullability match the backend exactly. Do not invent fields here.
 *
 * The two dashboard endpoints are returned as untyped objects by FastAPI, so
 * their shapes were probed against the running service instead (see
 * `DoctorDashboard` / `PatientDashboard`).
 */

/* ------------------------------------------------------------------ enums */

export type UserRole = 'doctor' | 'patient';

export type Gender = 'male' | 'female' | 'other' | 'undisclosed';

export type AppointmentType =
  | 'new_consultation'
  | 'follow_up'
  | 'review'
  | 'teleconsultation'
  | 'procedure'
  | 'emergency';

export type AppointmentStatus = 'scheduled' | 'completed' | 'missed' | 'cancelled';

export type FollowupStatus = 'pending' | 'completed' | 'missed' | 'cancelled';

export type FollowupPriority = 'low' | 'medium' | 'high';

export type InvestigationStatus = 'ordered' | 'pending' | 'completed';

export type MedicationStatus = 'active' | 'completed' | 'stopped' | 'on_hold';

export type DocumentType =
  | 'lab_report'
  | 'imaging_report'
  | 'prescription'
  | 'discharge_summary'
  | 'referral_letter'
  | 'clinical_note'
  | 'other';

export type DocumentProcessingStatus =
  | 'uploaded'
  | 'ocr_pending'
  | 'ocr_completed'
  | 'ocr_failed'
  | 'processed';

/* ------------------------------------------------------------------- auth */

export interface LoginRequest {
  email: string;
  password: string;
}

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  is_active: boolean | null;
  created_at: string | null;
}

export interface Token {
  access_token: string;
  token_type: string | null;
  expires_in: number | null;
  user: AuthUser;
}

export interface UserRead {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  is_active: boolean | null;
  created_at: string | null;
  /** Present for patient accounts: the Patient row this login controls. */
  patient_id: string | null;
}

export interface UserCreate {
  name: string;
  email: string;
  password: string;
  role: UserRole | null;
  date_of_birth: string | null;
  gender: string | null;
  phone: string | null;
  address: string | null;
}

/* --------------------------------------------------------------- messages */

export interface Message {
  detail: string;
}

export interface ValidationError {
  loc: (string | number)[];
  msg: string;
  type: string;
  input: string | null;
  ctx: Record<string, unknown> | null;
}

export interface HTTPValidationError {
  detail: ValidationError[] | string | null;
}

/* --------------------------------------------------------------- patients */

export interface PatientRead {
  date_of_birth: string | null;
  gender: Gender | null;
  phone: string | null;
  address: string | null;
  blood_group: string | null;
  id: string;
  user_id: string | null;
  patient_code: string;
  name: string | null;
  email: string | null;
  /** Derived server-side from date_of_birth. */
  age: number | null;
  created_at: string;
  updated_at: string;
}

export interface PatientCreate {
  date_of_birth: string | null;
  gender: Gender | null;
  phone: string | null;
  address: string | null;
  blood_group: string | null;
  patient_code: string | null;
  name: string | null;
  email: string | null;
  password: string | null;
  assigned_doctor_id: string | null;
}

export interface PatientUpdate {
  name: string | null;
  phone: string | null;
  address: string | null;
  date_of_birth: string | null;
  gender: Gender | null;
  blood_group: string | null;
  email: string | null;
}

/* ----------------------------------------------------------- appointments */

export interface AppointmentRead {
  patient_id: string;
  appointment_date: string;
  appointment_type: AppointmentType | null;
  reason: string | null;
  location: string | null;
  notes: string | null;
  status: AppointmentStatus | null;
  id: string;
  doctor_id: string;
  patient_code: string | null;
  patient_name: string | null;
  doctor_name: string | null;
  created_at: string;
  updated_at: string;
  is_today: boolean | null;
}

export interface AppointmentCreate {
  patient_id: string;
  appointment_date: string;
  appointment_type: AppointmentType | null;
  reason: string | null;
  location: string | null;
  notes: string | null;
  status: AppointmentStatus | null;
  doctor_id: string | null;
}

export interface AppointmentUpdate {
  appointment_date: string | null;
  appointment_type: AppointmentType | null;
  reason: string | null;
  location: string | null;
  notes: string | null;
  status: AppointmentStatus | null;
}

export interface AppointmentStatusUpdate {
  status: AppointmentStatus;
  notes: string | null;
}

/* -------------------------------------------------------------- followups */

export interface FollowupRead {
  patient_id: string;
  title: string;
  description: string | null;
  instructions: string | null;
  due_date: string | null;
  priority: FollowupPriority | null;
  status: FollowupStatus | null;
  id: string;
  doctor_id: string;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
  patient_code: string | null;
  patient_name: string | null;
  doctor_name: string | null;
  is_overdue: boolean | null;
}

export interface FollowupCreate {
  patient_id: string;
  title: string;
  description: string | null;
  instructions: string | null;
  due_date: string | null;
  priority: FollowupPriority | null;
  status: FollowupStatus | null;
  /**
   * Optional on the backend but must match the authenticated doctor, otherwise
   * the request is refused with 403. The UI omits it entirely.
   */
  doctor_id: string | null;
}

export interface FollowupUpdate {
  title: string | null;
  description: string | null;
  instructions: string | null;
  due_date: string | null;
  status: FollowupStatus | null;
  priority: FollowupPriority | null;
  completed_at: string | null;
}

export interface FollowupStats {
  total: number | null;
  pending: number | null;
  missed: number | null;
  completed: number | null;
  cancelled: number | null;
  high_priority: number | null;
  overdue: number | null;
}

/* ---------------------------------------------------------- consultations */

export interface ConsultationRead {
  patient_id: string;
  consultation_date: string;
  appointment_id: string | null;
  chief_complaint: string | null;
  summary: string | null;
  key_changes: string | null;
  pending_actions: string | null;
  missing_information: string | null;
  follow_up_date: string | null;
  id: string;
  doctor_id: string;
  created_at: string;
  updated_at: string;
  patient_code: string | null;
  patient_name: string | null;
  doctor_name: string | null;
}

export interface ConsultationCreate {
  patient_id: string;
  consultation_date: string;
  appointment_id: string | null;
  chief_complaint: string | null;
  summary: string | null;
  key_changes: string | null;
  pending_actions: string | null;
  missing_information: string | null;
  follow_up_date: string | null;
  doctor_id: string | null;
}

export interface ConsultationUpdate {
  consultation_date: string | null;
  chief_complaint: string | null;
  summary: string | null;
  key_changes: string | null;
  pending_actions: string | null;
  missing_information: string | null;
  follow_up_date: string | null;
}

export interface ConsultationSummary {
  patient_id: string;
  patient_code: string;
  patient_name: string | null;
  total_consultations: number | null;
  last_consultation_date: string | null;
  last_consultation_doctor: string | null;
  last_summary: string | null;
  last_key_changes: string | null;
  last_pending_actions: string | null;
  last_missing_information: string | null;
  next_appointment: string | null;
  active_medications: number | null;
  pending_investigations: number | null;
  open_followups: number | null;
  documents_on_file: number | null;
  readiness_score: number | null;
  generated_at: string;
}

/* -------------------------------------------- consultation readiness (UC02) */

export interface ReadinessInvestigation {
  id: string;
  name: string;
  category: string | null;
  investigation_date: string | null;
  status: InvestigationStatus;
  result_summary: string | null;
}

export interface ReadinessMedication {
  id: string;
  name: string;
  dosage: string | null;
  frequency: string | null;
  start_date: string | null;
  end_date: string | null;
  status: MedicationStatus;
}

export interface ReadinessFollowup {
  id: string;
  title: string;
  description: string | null;
  due_date: string | null;
  status: FollowupStatus;
  priority: FollowupPriority;
  is_overdue: boolean | null;
}

export interface ReadinessConsultation {
  id: string;
  consultation_date: string;
  doctor_name: string | null;
  summary: string | null;
  key_changes: string | null;
  pending_actions: string | null;
  missing_information: string | null;
}

export interface ReadinessDocument {
  id: string;
  file_name: string;
  document_type: DocumentType;
  created_at: string;
  has_extracted_text: boolean | null;
}

export interface ReadinessAppointment {
  id: string;
  appointment_date: string;
  appointment_type: AppointmentType;
  status: AppointmentStatus;
  doctor_name: string | null;
}

export interface ConsultationReadiness {
  patient_id: string;
  patient_code: string;
  patient_name: string | null;
  patient_summary: string;
  readiness_score: number | null;
  ready_for_consultation: boolean | null;
  last_consultation_date: string | null;
  next_appointment: string | null;
  key_changes_since_last_visit: string[] | null;
  recent_investigations: ReadinessInvestigation[] | null;
  medication_history: ReadinessMedication[] | null;
  pending_investigations: ReadinessInvestigation[] | null;
  pending_followups: ReadinessFollowup[] | null;
  previous_consultations: ReadinessConsultation[] | null;
  missing_information: string[] | null;
  documents: ReadinessDocument[] | null;
  upcoming_appointments: ReadinessAppointment[] | null;
  timeline: TimelineItem[] | null;
  generated_at: string;
}

/* --------------------------------------------------------------- timeline */

export interface TimelineItem {
  date: string;
  type: string;
  title: string;
  description: string | null;
  source: string | null;
  reference_id: string | null;
}

export interface TimelineResponse {
  patient_id: string;
  patient_code: string | null;
  patient_name: string | null;
  count: number | null;
  events: TimelineItem[] | null;
}

/* ------------------------------------------------------- date detail drawer */

/**
 * `GET /api/patients/{patient_id}/timeline/{event_date}`
 *
 * Everything recorded for one patient on one calendar day. The date is the
 * grouping key: `events` is what the doctor clicked, the typed lists below are
 * the full records behind them, and `counts` is computed by the backend.
 */
export interface DateContextCounts {
  clinical_events: number;
  consultations: number;
  appointments: number;
  investigations: number;
  medications: number;
  followups: number;
  documents: number;
}

/** A document as it appears inside the date view (no storage path). */
export interface DateContextDocument {
  id: string;
  patient_id: string;
  file_name: string;
  file_type: string | null;
  document_type: DocumentType;
  description: string | null;
  processing_status: DocumentProcessingStatus;
  created_at: string;
  file_size: number | null;
  document_date: string | null;
  consultation_id: string | null;
  uploaded_by_name: string | null;
  uploaded_by_role: 'doctor' | 'patient' | null;
  has_extracted_text: boolean;
}

export interface DateContext {
  date: string;
  patient_id: string;
  patient_code: string | null;
  patient_name: string | null;
  counts: DateContextCounts;
  events: TimelineItem[];
  consultations: ConsultationRead[];
  appointments: AppointmentRead[];
  investigations: InvestigationRead[];
  medications: MedicationRead[];
  followups: FollowupRead[];
  documents: DateContextDocument[];
  /** Nearest earlier date with activity, so comparisons are never invented. */
  previous_event_date: string | null;
  has_doctor_note: boolean;
  generated_at: string;
}

export interface DateSummaryRequest {
  include_documents?: boolean;
  include_previous_context?: boolean;
  note?: string | null;
}

export interface DateSummaryFinding {
  statement: string;
  source: string | null;
}

/** `POST /api/patients/{patient_id}/timeline/{event_date}/summarize` */
export interface DateSummary {
  date: string;
  patient_name: string | null;
  visit_summary: string | null;
  key_findings: DateSummaryFinding[];
  investigations: DateSummaryFinding[];
  medications: DateSummaryFinding[];
  follow_up: DateSummaryFinding[];
  documents_reviewed: string[];
  missing_information: string[];
  comparison_with_previous: string | null;
  generated_by: string;
  disclaimer: string;
}

/** `POST /api/documents/{document_id}/interpret` - one document, not the date. */
export interface DocumentInterpretationRequest {
  question?: string | null;
}

export interface DocumentInterpretation {
  document_id: string;
  file_name: string;
  document_type: DocumentType;
  reported_findings: string | null;
  reported_impression: string | null;
  key_information: string[];
  not_stated: string[];
  source_pages: number[];
  generated_by: string;
  disclaimer: string;
}

/* --------------------------------------------------------- investigations */

export interface InvestigationRead {
  patient_id: string;
  name: string;
  category: string | null;
  investigation_date: string | null;
  result_summary: string | null;
  status: InvestigationStatus | null;
  notes: string | null;
  id: string;
  ordered_by: string | null;
  created_at: string;
  updated_at: string;
  patient_code: string | null;
  patient_name: string | null;
}

export interface InvestigationCreate {
  patient_id: string;
  name: string;
  category: string | null;
  investigation_date: string | null;
  result_summary: string | null;
  status: InvestigationStatus | null;
  notes: string | null;
  ordered_by: string | null;
}

export interface InvestigationUpdate {
  name: string | null;
  category: string | null;
  investigation_date: string | null;
  result_summary: string | null;
  status: InvestigationStatus | null;
  notes: string | null;
}

/* ------------------------------------------------------------ medications */

export interface MedicationRead {
  patient_id: string;
  name: string;
  dosage: string | null;
  frequency: string | null;
  route: string | null;
  start_date: string | null;
  end_date: string | null;
  status: MedicationStatus | null;
  notes: string | null;
  id: string;
  prescribed_by: string | null;
  created_at: string;
  updated_at: string;
  patient_code: string | null;
  patient_name: string | null;
}

export interface MedicationCreate {
  patient_id: string;
  name: string;
  dosage: string | null;
  frequency: string | null;
  route: string | null;
  start_date: string | null;
  end_date: string | null;
  status: MedicationStatus | null;
  notes: string | null;
  prescribed_by: string | null;
}

export interface MedicationUpdate {
  name: string | null;
  dosage: string | null;
  frequency: string | null;
  route: string | null;
  start_date: string | null;
  end_date: string | null;
  status: MedicationStatus | null;
  notes: string | null;
}

/* -------------------------------------------------------------- documents */

export interface DocumentRead {
  id: string;
  patient_id: string;
  uploaded_by: string;
  file_name: string;
  file_type: string | null;
  storage_provider: string | null;
  document_type: DocumentType;
  file_size: number | null;
  description: string | null;
  extracted_text: string | null;
  processing_status: DocumentProcessingStatus | null;
  created_at: string;
  document_date: string | null;
  consultation_id: string | null;
  patient_code: string | null;
  patient_name: string | null;
  uploaded_by_name: string | null;
}

export interface DocumentCreate {
  patient_id: string;
  file_name: string;
  document_type: DocumentType | null;
  description: string | null;
  storage_path: string;
  file_type: string | null;
  extracted_text: string | null;
  processing_status: DocumentProcessingStatus | null;
}

export interface DocumentUpdate {
  document_type: DocumentType | null;
  description: string | null;
  extracted_text: string | null;
  processing_status: DocumentProcessingStatus | null;
}

/* -------------------------------------------------------------- dashboards */

/** `GET /api/dashboard/doctor` - untyped by FastAPI, probed live. */
export interface DashboardPatientCard {
  id: string;
  patient_code: string;
  name: string | null;
  gender: Gender | null;
  age: number | null;
}

export interface DashboardAttentionRow extends DashboardPatientCard {
  reasons: string[];
  attention_score: number;
}

export interface DashboardRecentPatient extends DashboardPatientCard {
  last_activity: string | null;
}

export interface DoctorDashboard {
  generated_at: string;
  total_patients: number;
  pending_followups: number;
  missed_followups: number;
  completed_followups: number;
  cancelled_followups: number;
  high_priority_followups: number;
  overdue_followups: number;
  pending_investigations: number;
  todays_appointments: number;
  scheduled_appointments_upcoming: number;
  total_documents: number;
  recent_patients: DashboardRecentPatient[];
  patients_requiring_attention: DashboardAttentionRow[];
  todays_appointment_list: AppointmentRead[];
  pending_followup_list: FollowupRead[];
  missed_followup_list: FollowupRead[];
  window_days: number;
}

/** `GET /api/dashboard/patient` - untyped by FastAPI, probed live. */
export interface PatientDashboardAppointment {
  id?: string;
  appointment_date?: string;
  appointment_type?: AppointmentType;
  status?: AppointmentStatus;
  doctor_name?: string | null;
  reason?: string | null;
}

export interface PatientDashboardCounts {
  total_appointments: number;
  total_consultations: number;
  total_documents: number;
  active_medications: number;
  missed_followups: number;
  completed_followups: number;
}

export interface PatientDashboard {
  generated_at: string;
  patient: DashboardPatientCard;
  /** `{}` when the patient has no upcoming appointment. */
  next_appointment: PatientDashboardAppointment | null;
  upcoming_appointments: PatientDashboardAppointment[];
  pending_followups: ReadinessFollowup[];
  pending_investigations: ReadinessInvestigation[];
  recent_documents: ReadinessDocument[];
  recent_care_events: TimelineItem[];
  counts: PatientDashboardCounts;
}

/* ------------------------------------------------------------ query types */

export interface PageParams {
  skip?: number;
  limit?: number;
}

export interface PatientListParams extends PageParams {
  search?: string;
}

export interface AppointmentListParams extends PageParams {
  patient_id?: string;
  status?: AppointmentStatus;
  appointment_type?: AppointmentType;
  from_date?: string;
  to_date?: string;
}

export interface FollowupListParams extends PageParams {
  patient_id?: string;
  status?: FollowupStatus;
  priority?: FollowupPriority;
  due_from?: string;
  due_to?: string;
  search?: string;
}

export interface ConsultationListParams extends PageParams {
  patient_id?: string;
}

export interface InvestigationListParams extends PageParams {
  patient_id?: string;
  status?: InvestigationStatus;
}

export interface MedicationListParams extends PageParams {
  patient_id?: string;
  status?: MedicationStatus;
  active_only?: boolean;
}