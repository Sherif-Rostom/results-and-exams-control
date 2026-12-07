-- ============================================================================
-- 03_profiles.sql
-- System: Result and Exam Control
-- Domain: People & Profiles (student_profiles, staff_profiles)
-- ============================================================================

CREATE TABLE IF NOT EXISTS student_profiles (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id BIGINT,
    student_code VARCHAR(60),
    full_name_en VARCHAR(150),
    full_name_ar VARCHAR(150),
    academic_level VARCHAR(50),
    group_name VARCHAR(60),
    status VARCHAR(30) NOT NULL DEFAULT 'active',
    legacy_student_id BIGINT,
    import_batch_id BIGINT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_student_profiles_user_id ON student_profiles(user_id);
CREATE INDEX IF NOT EXISTS idx_student_profiles_student_code ON student_profiles(student_code);
CREATE INDEX IF NOT EXISTS idx_student_profiles_status ON student_profiles(status);
CREATE INDEX IF NOT EXISTS idx_student_profiles_legacy_student_id ON student_profiles(legacy_student_id);
CREATE INDEX IF NOT EXISTS idx_student_profiles_import_batch_id ON student_profiles(import_batch_id);

CREATE TABLE IF NOT EXISTS staff_profiles (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id BIGINT,
    staff_code VARCHAR(60),
    academic_title VARCHAR(60),
    department VARCHAR(100),
    staff_type VARCHAR(40) NOT NULL DEFAULT 'faculty',
    legacy_doctor_id BIGINT,
    legacy_admin_id BIGINT,
    import_batch_id BIGINT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_staff_profiles_user_id ON staff_profiles(user_id);
CREATE INDEX IF NOT EXISTS idx_staff_profiles_staff_code ON staff_profiles(staff_code);
CREATE INDEX IF NOT EXISTS idx_staff_profiles_staff_type ON staff_profiles(staff_type);
CREATE INDEX IF NOT EXISTS idx_staff_profiles_legacy_doctor_id ON staff_profiles(legacy_doctor_id);
CREATE INDEX IF NOT EXISTS idx_staff_profiles_legacy_admin_id ON staff_profiles(legacy_admin_id);
CREATE INDEX IF NOT EXISTS idx_staff_profiles_import_batch_id ON staff_profiles(import_batch_id);
