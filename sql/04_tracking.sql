-- ============================================================================
-- 04_tracking.sql
-- System: Result and Exam Control
-- Domain: Tracking & Tasks (attendance_records, assignments, assignment_submissions)
-- ============================================================================

CREATE TABLE IF NOT EXISTS attendance_records (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    academic_session_id BIGINT,
    course_offering_id BIGINT,
    student_profile_id BIGINT,
    session_date DATE,
    attendance_status VARCHAR(30) NOT NULL DEFAULT 'present',
    notes VARCHAR(255),
    recorded_by_user_id BIGINT,
    legacy_attendance_id BIGINT,
    legacy_schedule_id BIGINT,
    import_batch_id BIGINT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_attendance_session_id ON attendance_records(academic_session_id);
CREATE INDEX IF NOT EXISTS idx_attendance_offering_id ON attendance_records(course_offering_id);
CREATE INDEX IF NOT EXISTS idx_attendance_student_id ON attendance_records(student_profile_id);
CREATE INDEX IF NOT EXISTS idx_attendance_session_date ON attendance_records(session_date);
CREATE INDEX IF NOT EXISTS idx_attendance_status ON attendance_records(attendance_status);
CREATE INDEX IF NOT EXISTS idx_attendance_recorded_by ON attendance_records(recorded_by_user_id);
CREATE INDEX IF NOT EXISTS idx_attendance_legacy_attendance_id ON attendance_records(legacy_attendance_id);
CREATE INDEX IF NOT EXISTS idx_attendance_legacy_schedule_id ON attendance_records(legacy_schedule_id);
CREATE INDEX IF NOT EXISTS idx_attendance_import_batch_id ON attendance_records(import_batch_id);

CREATE TABLE IF NOT EXISTS assignments (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    course_offering_id BIGINT,
    title VARCHAR(180) NOT NULL,
    description TEXT,
    max_score NUMERIC(6,2),
    due_at TIMESTAMPTZ,
    allowed_extensions VARCHAR(120),
    allow_multiple_files BOOLEAN NOT NULL DEFAULT FALSE,
    legacy_assignment_id BIGINT,
    import_batch_id BIGINT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_assignments_offering_id ON assignments(course_offering_id);
CREATE INDEX IF NOT EXISTS idx_assignments_due_at ON assignments(due_at);
CREATE INDEX IF NOT EXISTS idx_assignments_legacy_assignment_id ON assignments(legacy_assignment_id);
CREATE INDEX IF NOT EXISTS idx_assignments_import_batch_id ON assignments(import_batch_id);

CREATE TABLE IF NOT EXISTS assignment_submissions (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    assignment_id BIGINT,
    student_profile_id BIGINT,
    submitted_at TIMESTAMPTZ,
    file_path VARCHAR(255),
    submission_status VARCHAR(30) NOT NULL DEFAULT 'submitted',
    raw_score NUMERIC(6,2),
    feedback TEXT,
    legacy_submission_id BIGINT,
    import_batch_id BIGINT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_submissions_assignment_id ON assignment_submissions(assignment_id);
CREATE INDEX IF NOT EXISTS idx_submissions_student_id ON assignment_submissions(student_profile_id);
CREATE INDEX IF NOT EXISTS idx_submissions_status ON assignment_submissions(submission_status);
CREATE INDEX IF NOT EXISTS idx_submissions_legacy_submission_id ON assignment_submissions(legacy_submission_id);
CREATE INDEX IF NOT EXISTS idx_submissions_import_batch_id ON assignment_submissions(import_batch_id);
