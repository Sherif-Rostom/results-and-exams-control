-- ============================================================================
-- 07_french_rcue_jury.sql
-- System: Result and Exam Control
-- Domain: French BUT Competency System, Coefficients, RCUE & Post-Jury Decisions
-- Updates: Adds last_name & first_name to student_profiles
-- Tables: competencies, offering_competency_coefficients,
--         student_competency_results, student_year_decisions
-- ============================================================================

-- 1. Extend student_profiles to match s1 / s2 / s1-s2 split name columns
ALTER TABLE student_profiles
    ADD COLUMN IF NOT EXISTS last_name VARCHAR(100),
    ADD COLUMN IF NOT EXISTS first_name VARCHAR(100);

CREATE INDEX IF NOT EXISTS idx_student_profiles_last_name ON student_profiles(last_name);
CREATE INDEX IF NOT EXISTS idx_student_profiles_first_name ON student_profiles(first_name);

-- 2. Reference table for the 5 BUT competencies
CREATE TABLE IF NOT EXISTS competencies (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    code VARCHAR(40) UNIQUE NOT NULL,
    title_en VARCHAR(120) NOT NULL,
    title_fr VARCHAR(120),
    sort_order INT NOT NULL DEFAULT 0,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_competencies_sort_order ON competencies(sort_order);

-- Seed the 5 standard BUT MMI competencies safely
INSERT INTO competencies (code, title_en, title_fr, sort_order)
VALUES
    ('UNDERSTAND', 'Understand', 'Comprendre', 1),
    ('DESIGN', 'Design', 'Concevoir', 2),
    ('EXPRESS', 'Express', 'Exprimer', 3),
    ('DEVELOP', 'Develop', 'Développer', 4),
    ('MANAGE', 'Manage / Undertake', 'Entreprendre', 5)
ON CONFLICT (code) DO NOTHING;

-- 3. Competency coefficients per course_offering (Resources & SAEs in S1/S2)
CREATE TABLE IF NOT EXISTS offering_competency_coefficients (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    academic_session_id BIGINT,
    course_offering_id BIGINT,
    competency_id BIGINT,
    element_type VARCHAR(20) NOT NULL DEFAULT 'RESOURCE', -- 'RESOURCE' or 'SAE'
    coefficient NUMERIC(6,2) NOT NULL DEFAULT 0,
    legacy_coeff_ref VARCHAR(100),
    import_batch_id BIGINT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_occ_session_id ON offering_competency_coefficients(academic_session_id);
CREATE INDEX IF NOT EXISTS idx_occ_offering_id ON offering_competency_coefficients(course_offering_id);
CREATE INDEX IF NOT EXISTS idx_occ_competency_id ON offering_competency_coefficients(competency_id);
CREATE INDEX IF NOT EXISTS idx_occ_element_type ON offering_competency_coefficients(element_type);
CREATE INDEX IF NOT EXISTS idx_occ_import_batch_id ON offering_competency_coefficients(import_batch_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_occ_offering_competency
    ON offering_competency_coefficients(course_offering_id, competency_id)
    WHERE course_offering_id IS NOT NULL AND competency_id IS NOT NULL;

-- 4. Student computed competency scores (S1, S2, RCUE average, status codes)
CREATE TABLE IF NOT EXISTS student_competency_results (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    academic_year_label VARCHAR(30),
    s1_session_id BIGINT,
    s2_session_id BIGINT,
    student_profile_id BIGINT,
    competency_id BIGINT,
    s1_score NUMERIC(6,3),
    s1_code VARCHAR(30),               -- ACQ, ATT, ATT and below 8, No grade
    s2_score NUMERIC(6,3),
    s2_code VARCHAR(30),               -- ACQ, ATT, ATT and below 8, No grade
    rcue_average NUMERIC(6,3),         -- (S1 + S2) / 2
    rcue_code VARCHAR(30),             -- ACQ, ATT, ATT and below 8, No grade
    competency_decision VARCHAR(40),   -- ACQUIRED, DEFERRED (compensable), DEFERRED <8
    is_control_locked BOOLEAN NOT NULL DEFAULT FALSE,
    calculated_at TIMESTAMPTZ,
    approved_by_user_id BIGINT,
    approved_at TIMESTAMPTZ,
    legacy_result_ref VARCHAR(100),
    import_batch_id BIGINT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_scr_year_label ON student_competency_results(academic_year_label);
CREATE INDEX IF NOT EXISTS idx_scr_student_id ON student_competency_results(student_profile_id);
CREATE INDEX IF NOT EXISTS idx_scr_competency_id ON student_competency_results(competency_id);
CREATE INDEX IF NOT EXISTS idx_scr_rcue_code ON student_competency_results(rcue_code);
CREATE INDEX IF NOT EXISTS idx_scr_locked ON student_competency_results(is_control_locked);
CREATE INDEX IF NOT EXISTS idx_scr_import_batch_id ON student_competency_results(import_batch_id);

-- 5. Student annual progression & Post-Jury final decision (s1-s2 summary & codes)
CREATE TABLE IF NOT EXISTS student_year_decisions (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    academic_year_label VARCHAR(30),
    academic_level VARCHAR(50),
    student_profile_id BIGINT,
    s1_acquired_count INT NOT NULL DEFAULT 0,
    s1_below_8_count INT NOT NULL DEFAULT 0,
    s2_acquired_count INT NOT NULL DEFAULT 0,
    s2_below_8_count INT NOT NULL DEFAULT 0,
    rcue_acquired_count INT NOT NULL DEFAULT 0,
    rcue_below_8_count INT NOT NULL DEFAULT 0,
    system_year_decision VARCHAR(80),  -- e.g., YEAR ACQUIRED - Progression to Year 2 / YEAR NOT ACQUIRED
    decision_justification TEXT,
    non_acquired_competencies TEXT,
    post_jury_code VARCHAR(20),        -- ADM, NACQ, CMP, AJAR, REO, DEF, DEM, AJAC, ADS, VAL, NVAL
    jury_notes TEXT,
    is_control_locked BOOLEAN NOT NULL DEFAULT FALSE,
    decided_by_user_id BIGINT,
    decided_at TIMESTAMPTZ,
    legacy_decision_ref VARCHAR(100),
    import_batch_id BIGINT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_syd_year_label ON student_year_decisions(academic_year_label);
CREATE INDEX IF NOT EXISTS idx_syd_student_id ON student_year_decisions(student_profile_id);
CREATE INDEX IF NOT EXISTS idx_syd_post_jury_code ON student_year_decisions(post_jury_code);
CREATE INDEX IF NOT EXISTS idx_syd_locked ON student_year_decisions(is_control_locked);
CREATE INDEX IF NOT EXISTS idx_syd_import_batch_id ON student_year_decisions(import_batch_id);
