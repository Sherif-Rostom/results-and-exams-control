-- ============================================================================
-- 02_academic.sql
-- System: Result and Exam Control
-- Domain: Academic Structure (academic_sessions, courses, course_offerings)
-- ============================================================================

CREATE TABLE IF NOT EXISTS academic_sessions (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    code VARCHAR(50),
    title VARCHAR(120) NOT NULL,
    start_date DATE,
    end_date DATE,
    is_active BOOLEAN NOT NULL DEFAULT FALSE,
    legacy_academic_year_id BIGINT,
    import_batch_id BIGINT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_academic_sessions_code ON academic_sessions(code);
CREATE INDEX IF NOT EXISTS idx_academic_sessions_is_active ON academic_sessions(is_active);
CREATE INDEX IF NOT EXISTS idx_academic_sessions_legacy_year_id ON academic_sessions(legacy_academic_year_id);
CREATE INDEX IF NOT EXISTS idx_academic_sessions_import_batch_id ON academic_sessions(import_batch_id);

CREATE TABLE IF NOT EXISTS courses (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    code VARCHAR(50),
    title VARCHAR(180) NOT NULL,
    credit_hours NUMERIC(4,2),
    description TEXT,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    legacy_course_id BIGINT,
    import_batch_id BIGINT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_courses_code ON courses(code);
CREATE INDEX IF NOT EXISTS idx_courses_is_active ON courses(is_active);
CREATE INDEX IF NOT EXISTS idx_courses_legacy_course_id ON courses(legacy_course_id);
CREATE INDEX IF NOT EXISTS idx_courses_import_batch_id ON courses(import_batch_id);

CREATE TABLE IF NOT EXISTS course_offerings (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    academic_session_id BIGINT,
    course_id BIGINT,
    instructor_user_id BIGINT,
    section_label VARCHAR(60),
    legacy_schedule_id BIGINT,
    legacy_doctor_id BIGINT,
    import_batch_id BIGINT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_course_offerings_session_id ON course_offerings(academic_session_id);
CREATE INDEX IF NOT EXISTS idx_course_offerings_course_id ON course_offerings(course_id);
CREATE INDEX IF NOT EXISTS idx_course_offerings_instructor_id ON course_offerings(instructor_user_id);
CREATE INDEX IF NOT EXISTS idx_course_offerings_legacy_schedule_id ON course_offerings(legacy_schedule_id);
CREATE INDEX IF NOT EXISTS idx_course_offerings_legacy_doctor_id ON course_offerings(legacy_doctor_id);
CREATE INDEX IF NOT EXISTS idx_course_offerings_import_batch_id ON course_offerings(import_batch_id);
