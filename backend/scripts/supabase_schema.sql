-- ORTHOCARE / HealthCare Continuity Platform - Supabase schema
-- Generated from the SQLAlchemy models (Alembic head e2a5f7c1b934).
-- Safe to run more than once: tables, indexes and the Alembic stamp are
-- created only when missing. It never drops or alters existing data.

CREATE TABLE IF NOT EXISTS alembic_version (
    version_num VARCHAR(32) NOT NULL,
    CONSTRAINT alembic_version_pkc PRIMARY KEY (version_num)
);
INSERT INTO alembic_version (version_num) VALUES ('e2a5f7c1b934')
ON CONFLICT (version_num) DO NOTHING;

CREATE TABLE IF NOT EXISTS users (
	id UUID NOT NULL, 
	name VARCHAR(150) NOT NULL, 
	email VARCHAR(320) NOT NULL, 
	password_hash VARCHAR(255) NOT NULL, 
	role VARCHAR(20) NOT NULL, 
	is_active BOOLEAN NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	PRIMARY KEY (id)
);
CREATE UNIQUE INDEX IF NOT EXISTS ix_users_email ON users (email);
CREATE INDEX IF NOT EXISTS ix_users_role ON users (role);

CREATE TABLE IF NOT EXISTS patients (
	id UUID NOT NULL, 
	user_id UUID, 
	patient_code VARCHAR(30) NOT NULL, 
	primary_doctor_id UUID, 
	date_of_birth DATE, 
	gender VARCHAR(20), 
	phone VARCHAR(30), 
	address TEXT, 
	blood_group VARCHAR(10), 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	PRIMARY KEY (id), 
	UNIQUE (user_id), 
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE SET NULL, 
	FOREIGN KEY(primary_doctor_id) REFERENCES users (id) ON DELETE SET NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS ix_patients_patient_code ON patients (patient_code);
CREATE INDEX IF NOT EXISTS ix_patients_primary_doctor_id ON patients (primary_doctor_id);

CREATE TABLE IF NOT EXISTS appointments (
	id UUID NOT NULL, 
	patient_id UUID NOT NULL, 
	doctor_id UUID NOT NULL, 
	appointment_date TIMESTAMP WITH TIME ZONE NOT NULL, 
	appointment_type VARCHAR(30) NOT NULL, 
	status VARCHAR(20) NOT NULL, 
	reason TEXT, 
	location VARCHAR(120), 
	notes TEXT, 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(patient_id) REFERENCES patients (id) ON DELETE CASCADE, 
	FOREIGN KEY(doctor_id) REFERENCES users (id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS ix_appointments_doctor_date ON appointments (doctor_id, appointment_date);
CREATE INDEX IF NOT EXISTS ix_appointments_patient_date ON appointments (patient_id, appointment_date);
CREATE INDEX IF NOT EXISTS ix_appointments_patient_id ON appointments (patient_id);
CREATE INDEX IF NOT EXISTS ix_appointments_status ON appointments (status);

CREATE TABLE IF NOT EXISTS care_events (
	id UUID NOT NULL, 
	patient_id UUID NOT NULL, 
	event_type VARCHAR(30) NOT NULL, 
	event_date DATE NOT NULL, 
	title VARCHAR(200) NOT NULL, 
	description TEXT, 
	source VARCHAR(30) NOT NULL, 
	reference_id UUID, 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(patient_id) REFERENCES patients (id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS ix_care_events_event_date ON care_events (event_date);
CREATE INDEX IF NOT EXISTS ix_care_events_event_type ON care_events (event_type);
CREATE INDEX IF NOT EXISTS ix_care_events_patient_date ON care_events (patient_id, event_date);
CREATE INDEX IF NOT EXISTS ix_care_events_patient_id ON care_events (patient_id);

CREATE TABLE IF NOT EXISTS followups (
	id UUID NOT NULL, 
	patient_id UUID NOT NULL, 
	doctor_id UUID NOT NULL, 
	title VARCHAR(200) NOT NULL, 
	description TEXT, 
	instructions TEXT, 
	due_date DATE, 
	status VARCHAR(20) NOT NULL, 
	priority VARCHAR(20) NOT NULL, 
	completed_at TIMESTAMP WITH TIME ZONE, 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(patient_id) REFERENCES patients (id) ON DELETE CASCADE, 
	FOREIGN KEY(doctor_id) REFERENCES users (id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS ix_followups_doctor_status ON followups (doctor_id, status);
CREATE INDEX IF NOT EXISTS ix_followups_due_date ON followups (due_date);
CREATE INDEX IF NOT EXISTS ix_followups_patient_id ON followups (patient_id);
CREATE INDEX IF NOT EXISTS ix_followups_patient_status ON followups (patient_id, status);
CREATE INDEX IF NOT EXISTS ix_followups_priority ON followups (priority);
CREATE INDEX IF NOT EXISTS ix_followups_status ON followups (status);

CREATE TABLE IF NOT EXISTS investigations (
	id UUID NOT NULL, 
	patient_id UUID NOT NULL, 
	name VARCHAR(200) NOT NULL, 
	category VARCHAR(100), 
	ordered_by UUID, 
	investigation_date DATE, 
	result_summary TEXT, 
	status VARCHAR(20) NOT NULL, 
	notes TEXT, 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(patient_id) REFERENCES patients (id) ON DELETE CASCADE, 
	FOREIGN KEY(ordered_by) REFERENCES users (id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS ix_investigations_investigation_date ON investigations (investigation_date);
CREATE INDEX IF NOT EXISTS ix_investigations_patient_id ON investigations (patient_id);
CREATE INDEX IF NOT EXISTS ix_investigations_patient_status ON investigations (patient_id, status);
CREATE INDEX IF NOT EXISTS ix_investigations_status ON investigations (status);

CREATE TABLE IF NOT EXISTS medications (
	id UUID NOT NULL, 
	patient_id UUID NOT NULL, 
	prescribed_by UUID, 
	name VARCHAR(200) NOT NULL, 
	dosage VARCHAR(100), 
	frequency VARCHAR(100), 
	route VARCHAR(50), 
	start_date DATE, 
	end_date DATE, 
	status VARCHAR(20) NOT NULL, 
	notes TEXT, 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(patient_id) REFERENCES patients (id) ON DELETE CASCADE, 
	FOREIGN KEY(prescribed_by) REFERENCES users (id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS ix_medications_patient_id ON medications (patient_id);
CREATE INDEX IF NOT EXISTS ix_medications_status ON medications (status);

CREATE TABLE IF NOT EXISTS consultations (
	id UUID NOT NULL, 
	patient_id UUID NOT NULL, 
	doctor_id UUID NOT NULL, 
	consultation_date TIMESTAMP WITH TIME ZONE NOT NULL, 
	appointment_id UUID, 
	chief_complaint TEXT, 
	summary TEXT, 
	key_changes TEXT, 
	pending_actions TEXT, 
	missing_information TEXT, 
	follow_up_date TIMESTAMP WITH TIME ZONE, 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(patient_id) REFERENCES patients (id) ON DELETE CASCADE, 
	FOREIGN KEY(doctor_id) REFERENCES users (id) ON DELETE CASCADE, 
	FOREIGN KEY(appointment_id) REFERENCES appointments (id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS ix_consultations_consultation_date ON consultations (consultation_date);
CREATE INDEX IF NOT EXISTS ix_consultations_patient_date ON consultations (patient_id, consultation_date);
CREATE INDEX IF NOT EXISTS ix_consultations_patient_id ON consultations (patient_id);

CREATE TABLE IF NOT EXISTS documents (
	id UUID NOT NULL, 
	patient_id UUID NOT NULL, 
	uploaded_by UUID NOT NULL, 
	file_name VARCHAR(255) NOT NULL, 
	file_type VARCHAR(150), 
	storage_path VARCHAR(500) NOT NULL, 
	storage_provider VARCHAR(20) NOT NULL, 
	document_type VARCHAR(30) NOT NULL, 
	file_size BIGINT, 
	description TEXT, 
	document_date DATE, 
	consultation_id UUID, 
	extracted_text TEXT, 
	processing_status VARCHAR(20) NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(patient_id) REFERENCES patients (id) ON DELETE CASCADE, 
	FOREIGN KEY(uploaded_by) REFERENCES users (id) ON DELETE CASCADE, 
	FOREIGN KEY(consultation_id) REFERENCES consultations (id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS ix_documents_consultation_id ON documents (consultation_id);
CREATE INDEX IF NOT EXISTS ix_documents_created_at ON documents (created_at);
CREATE INDEX IF NOT EXISTS ix_documents_document_date ON documents (document_date);
CREATE INDEX IF NOT EXISTS ix_documents_document_type ON documents (document_type);
CREATE INDEX IF NOT EXISTS ix_documents_patient_id ON documents (patient_id);

-- ---------------------------------------------------------------------------
-- Security hardening (Supabase).
-- The React app only talks to FastAPI, never to PostgREST. Enabling RLS with
-- no policies means the publishable/anon key can read zero rows even if the
-- public schema is exposed. The backend connects as the table owner and is
-- unaffected.
-- ---------------------------------------------------------------------------
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE patients ENABLE ROW LEVEL SECURITY;
ALTER TABLE appointments ENABLE ROW LEVEL SECURITY;
ALTER TABLE followups ENABLE ROW LEVEL SECURITY;
ALTER TABLE consultations ENABLE ROW LEVEL SECURITY;
ALTER TABLE investigations ENABLE ROW LEVEL SECURITY;
ALTER TABLE medications ENABLE ROW LEVEL SECURITY;
ALTER TABLE documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE care_events ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
        EXECUTE 'REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon';
        EXECUTE 'REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon';
        EXECUTE 'ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM anon';
        EXECUTE 'ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM anon';
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
        EXECUTE 'REVOKE ALL ON ALL TABLES IN SCHEMA public FROM authenticated';
        EXECUTE 'REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM authenticated';
        EXECUTE 'ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM authenticated';
        EXECUTE 'ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM authenticated';
    END IF;
END
$$;


