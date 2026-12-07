-- ============================================================================
-- 05_enrollments_grades.sql
-- System: Result and Exam Control
-- Domain: Enrollments & Grading/Control
-- Tables: course_enrollments, grade_components, student_grades
-- ============================================================================

CREATE TABLE IF NOT EXISTS course_enrollments (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    academic_session_id BIGINT,
    course_offering_id BIGINT,
    student_profile_id BIGINT,
    enrollment_status VARCHAR(30) NOT NULL DEFAULT 'enrolled',
    enrolled_at TIMESTAMPTZ,
    legacy_enrollment_ref VARCHAR(100),
    import_batch_id BIGINT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_enrollments_session_id ON course_enrollments(academic_session_id);
CREATE INDEX IF NOT EXISTS idx_enrollments_offering_id ON course_enrollments(course_offering_id);
CREATE INDEX IF NOT EXISTS idx_enrollments_student_id ON course_enrollments(student_profile_id);
CREATE INDEX IF NOT EXISTS idx_enrollments_status ON course_enrollments(enrollment_status);
CREATE INDEX IF NOT EXISTS idx_enrollments_legacy_ref ON course_enrollments(legacy_enrollment_ref);
CREATE INDEX IF NOT EXISTS idx_enrollments_import_batch_id ON course_enrollments(import_batch_id);

CREATE TABLE IF NOT EXISTS grade_components (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    course_offering_id BIGINT,
    code VARCHAR(50),
    title VARCHAR(120) NOT NULL,
    max_score NUMERIC(6,2) NOT NULL,
    weight_percentage NUMERIC(5,2),
    sort_order INT NOT NULL DEFAULT 0,
    is_control_locked BOOLEAN NOT NULL DEFAULT FALSE,
    legacy_component_ref VARCHAR(100),
    import_batch_id BIGINT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_grade_components_offering_id ON grade_components(course_offering_id);
CREATE INDEX IF NOT EXISTS idx_grade_components_code ON grade_components(code);
CREATE INDEX IF NOT EXISTS idx_grade_components_locked ON grade_components(is_control_locked);
CREATE INDEX IF NOT EXISTS idx_grade_components_legacy_ref ON grade_components(legacy_component_ref);
CREATE INDEX IF NOT EXISTS idx_grade_components_import_batch_id ON grade_components(import_batch_id);

CREATE TABLE IF NOT EXISTS student_grades (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    academic_session_id BIGINT,
    course_offering_id BIGINT,
    grade_component_id BIGINT,
    student_profile_id BIGINT,
    score NUMERIC(6,2),
    grade_status VARCHAR(30) NOT NULL DEFAULT 'draft',
    entered_by_user_id BIGINT,
    approved_by_user_id BIGINT,
    approved_at TIMESTAMPTZ,
    remarks VARCHAR(255),
    legacy_grade_ref VARCHAR(100),
    import_batch_id BIGINT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_student_grades_session_id ON student_grades(academic_session_id);
CREATE INDEX IF NOT EXISTS idx_student_grades_offering_id ON student_grades(course_offering_id);
CREATE INDEX IF NOT EXISTS idx_student_grades_component_id ON student_grades(grade_component_id);
CREATE INDEX IF NOT EXISTS idx_student_grades_student_id ON student_grades(student_profile_id);
CREATE INDEX IF NOT EXISTS idx_student_grades_status ON student_grades(grade_status);
CREATE INDEX IF NOT EXISTS idx_student_grades_entered_by ON student_grades(entered_by_user_id);
CREATE INDEX IF NOT EXISTS idx_student_grades_approved_by ON student_grades(approved_by_user_id);
CREATE INDEX IF NOT EXISTS idx_student_grades_legacy_ref ON student_grades(legacy_grade_ref);
CREATE INDEX IF NOT EXISTS idx_student_grades_import_batch_id ON student_grades(import_batch_id);
