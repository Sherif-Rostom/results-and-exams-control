-- ============================================================================
-- seed_sample_data.sql
-- System: Result and Exam Control
-- Purpose: Sample test data for development, queries, and verification
-- Note: Safe to re-run; tagged under batch_code 'SEED_SAMPLE_2026_01'
-- ============================================================================

INSERT INTO import_batches (batch_code, source_system, target_table, records_total, records_inserted, status, notes)
VALUES ('SEED_SAMPLE_2026_01', 'sample_seed_script', 'all_core_tables', 10, 10, 'completed', 'Initial sample dataset for testing')
ON CONFLICT (batch_code) DO NOTHING;

INSERT INTO roles (code, name, description)
VALUES
    ('super_admin', 'Super Admin', 'Full system and exam control administration'),
    ('control_officer', 'Exam Control Officer', 'Manages grade lock, verification, and results'),
    ('faculty_instructor', 'Faculty Instructor', 'Enters course grades, attendance, and assignments'),
    ('student', 'Student', 'Views enrolled courses, tasks, and published results')
ON CONFLICT (code) DO NOTHING;

INSERT INTO permissions (code, name, module_name)
VALUES
    ('grades.view', 'View Grades', 'grading'),
    ('grades.enter', 'Enter Grades', 'grading'),
    ('grades.approve', 'Approve & Lock Grades', 'control'),
    ('imports.run', 'Run Data Imports', 'imports'),
    ('audit.view', 'View Audit Logs', 'audit')
ON CONFLICT (code) DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
CROSS JOIN permissions p
WHERE r.code = 'super_admin'
ON CONFLICT (role_id, permission_id) DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
JOIN permissions p ON p.code IN ('grades.view', 'grades.approve', 'audit.view')
WHERE r.code = 'control_officer'
ON CONFLICT (role_id, permission_id) DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
JOIN permissions p ON p.code IN ('grades.view', 'grades.enter')
WHERE r.code = 'faculty_instructor'
ON CONFLICT (role_id, permission_id) DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
JOIN permissions p ON p.code IN ('grades.view')
WHERE r.code = 'student'
ON CONFLICT (role_id, permission_id) DO NOTHING;

WITH b AS (
    SELECT id FROM import_batches WHERE batch_code = 'SEED_SAMPLE_2026_01'
),
u_admin AS (
    INSERT INTO users (username, email, full_name, status, legacy_user_id, legacy_source_table, import_batch_id)
    SELECT 'rec_control', 'control.test@ufe.edu.eg', 'Exam Control Lead', 'active', 1, 'admins', b.id
    FROM b
    ON CONFLICT (username) DO UPDATE SET full_name = EXCLUDED.full_name
    RETURNING id
),
u_prof AS (
    INSERT INTO users (username, email, full_name, status, legacy_user_id, legacy_source_table, import_batch_id)
    SELECT 'prof_sherif', 'sherif.rostom.test@ufe.edu.eg', 'Dr. Sherif Rostom', 'active', 10, 'doctors', b.id
    FROM b
    ON CONFLICT (username) DO UPDATE SET full_name = EXCLUDED.full_name
    RETURNING id
),
u_stu1 AS (
    INSERT INTO users (username, email, full_name, status, legacy_user_id, legacy_source_table, import_batch_id)
    SELECT 'stu_20260101', 'stu101.test@ufe.edu.eg', 'Sara Hassan', 'active', 1001, 'students', b.id
    FROM b
    ON CONFLICT (username) DO UPDATE SET full_name = EXCLUDED.full_name
    RETURNING id
),
u_stu2 AS (
    INSERT INTO users (username, email, full_name, status, legacy_user_id, legacy_source_table, import_batch_id)
    SELECT 'stu_20260102', 'stu102.test@ufe.edu.eg', 'Omar Khaled', 'active', 1002, 'students', b.id
    FROM b
    ON CONFLICT (username) DO UPDATE SET full_name = EXCLUDED.full_name
    RETURNING id
),
r_ctrl AS (SELECT id FROM roles WHERE code = 'control_officer'),
r_prof AS (SELECT id FROM roles WHERE code = 'faculty_instructor'),
r_stu  AS (SELECT id FROM roles WHERE code = 'student')
INSERT INTO user_roles (user_id, role_id)
SELECT u_admin.id, r_ctrl.id FROM u_admin, r_ctrl
UNION ALL
SELECT u_prof.id, r_prof.id FROM u_prof, r_prof
UNION ALL
SELECT u_stu1.id, r_stu.id FROM u_stu1, r_stu
UNION ALL
SELECT u_stu2.id, r_stu.id FROM u_stu2, r_stu
ON CONFLICT (user_id, role_id) DO NOTHING;

DO $$
DECLARE
    v_batch_id BIGINT;
    v_prof_user_id BIGINT;
    v_stu1_user_id BIGINT;
    v_stu2_user_id BIGINT;
    v_sess_id BIGINT;
    v_crs1_id BIGINT;
    v_crs2_id BIGINT;
    v_off1_id BIGINT;
    v_off2_id BIGINT;
    v_stu1_prof_id BIGINT;
    v_stu2_prof_id BIGINT;
    v_asg1_id BIGINT;
    v_comp_cw_id BIGINT;
    v_comp_fin_id BIGINT;
BEGIN
    SELECT id INTO v_batch_id FROM import_batches WHERE batch_code = 'SEED_SAMPLE_2026_01';
    SELECT id INTO v_prof_user_id FROM users WHERE username = 'prof_sherif';
    SELECT id INTO v_stu1_user_id FROM users WHERE username = 'stu_20260101';
    SELECT id INTO v_stu2_user_id FROM users WHERE username = 'stu_20260102';

    -- تجنب التكرار لو تم تشغيل السكربت أكثر من مرة
    IF NOT EXISTS (SELECT 1 FROM academic_sessions WHERE code = '2026-2027-S1' AND import_batch_id = v_batch_id) THEN
        INSERT INTO academic_sessions (code, title, start_date, end_date, is_active, legacy_academic_year_id, import_batch_id)
        VALUES ('2026-2027-S1', 'Academic Session 2026-2027 (Semester 1)', '2026-09-15', '2027-01-31', TRUE, 2026, v_batch_id)
        RETURNING id INTO v_sess_id;

        INSERT INTO courses (code, title, credit_hours, description, legacy_course_id, import_batch_id)
        VALUES ('DM-WEB-201', 'Web & Backend Systems', 3.00, 'Sample course for testing enrollments and grades', 201, v_batch_id)
        RETURNING id INTO v_crs1_id;

        INSERT INTO courses (code, title, credit_hours, description, legacy_course_id, import_batch_id)
        VALUES ('DM-SEC-202', 'Hosting & Information Security', 3.00, 'Sample course for testing control workflows', 202, v_batch_id)
        RETURNING id INTO v_crs2_id;

        INSERT INTO staff_profiles (user_id, staff_code, academic_title, department, staff_type, legacy_doctor_id, import_batch_id)
        VALUES (v_prof_user_id, 'STF-010', 'Dr.', 'Digital Marketing', 'faculty', 10, v_batch_id);

        INSERT INTO student_profiles (user_id, student_code, full_name_en, full_name_ar, academic_level, group_name, legacy_student_id, import_batch_id)
        VALUES (v_stu1_user_id, '20260101', 'Sara Hassan', 'سارة حسن', 'Year 3', 'Group A', 1001, v_batch_id)
        RETURNING id INTO v_stu1_prof_id;

        INSERT INTO student_profiles (user_id, student_code, full_name_en, full_name_ar, academic_level, group_name, legacy_student_id, import_batch_id)
        VALUES (v_stu2_user_id, '20260102', 'Omar Khaled', 'عمر خالد', 'Year 3', 'Group A', 1002, v_batch_id)
        RETURNING id INTO v_stu2_prof_id;

        INSERT INTO course_offerings (academic_session_id, course_id, instructor_user_id, section_label, legacy_schedule_id, import_batch_id)
        VALUES (v_sess_id, v_crs1_id, v_prof_user_id, 'Sec A', 501, v_batch_id)
        RETURNING id INTO v_off1_id;

        INSERT INTO course_offerings (academic_session_id, course_id, instructor_user_id, section_label, legacy_schedule_id, import_batch_id)
        VALUES (v_sess_id, v_crs2_id, v_prof_user_id, 'Sec A', 502, v_batch_id)
        RETURNING id INTO v_off2_id;

        INSERT INTO course_enrollments (academic_session_id, course_offering_id, student_profile_id, enrollment_status, enrolled_at, import_batch_id)
        VALUES
            (v_sess_id, v_off1_id, v_stu1_prof_id, 'enrolled', NOW(), v_batch_id),
            (v_sess_id, v_off1_id, v_stu2_prof_id, 'enrolled', NOW(), v_batch_id),
            (v_sess_id, v_off2_id, v_stu1_prof_id, 'enrolled', NOW(), v_batch_id);

        INSERT INTO attendance_records (academic_session_id, course_offering_id, student_profile_id, session_date, attendance_status, recorded_by_user_id, import_batch_id)
        VALUES
            (v_sess_id, v_off1_id, v_stu1_prof_id, CURRENT_DATE, 'present', v_prof_user_id, v_batch_id),
            (v_sess_id, v_off1_id, v_stu2_prof_id, CURRENT_DATE, 'late', v_prof_user_id, v_batch_id);

        INSERT INTO assignments (course_offering_id, title, description, max_score, due_at, allowed_extensions, allow_multiple_files, import_batch_id)
        VALUES (v_off1_id, 'Lab 1 - Relational Schema & Queries', 'Sample practical task', 10.00, NOW() + INTERVAL '7 days', 'sql,pdf,zip', FALSE, v_batch_id)
        RETURNING id INTO v_asg1_id;

        INSERT INTO assignment_submissions (assignment_id, student_profile_id, submitted_at, file_path, submission_status, raw_score, feedback, import_batch_id)
        VALUES
            (v_asg1_id, v_stu1_prof_id, NOW(), '/uploads/seed/lab1_sara.sql', 'graded', 9.50, 'Clean query structure', v_batch_id),
            (v_asg1_id, v_stu2_prof_id, NOW(), '/uploads/seed/lab1_omar.sql', 'submitted', NULL, NULL, v_batch_id);

        INSERT INTO grade_components (course_offering_id, code, title, max_score, weight_percentage, sort_order, is_control_locked, import_batch_id)
        VALUES (v_off1_id, 'CW', 'Coursework & Practical', 40.00, 40.00, 1, FALSE, v_batch_id)
        RETURNING id INTO v_comp_cw_id;

        INSERT INTO grade_components (course_offering_id, code, title, max_score, weight_percentage, sort_order, is_control_locked, import_batch_id)
        VALUES (v_off1_id, 'FINAL', 'Final Exam', 60.00, 60.00, 2, TRUE, v_batch_id)
        RETURNING id INTO v_comp_fin_id;

        INSERT INTO student_grades (academic_session_id, course_offering_id, grade_component_id, student_profile_id, score, grade_status, entered_by_user_id, approved_by_user_id, approved_at, remarks, import_batch_id)
        VALUES
            (v_sess_id, v_off1_id, v_comp_cw_id, v_stu1_prof_id, 36.50, 'approved', v_prof_user_id, v_prof_user_id, NOW(), 'Seed coursework grade', v_batch_id),
            (v_sess_id, v_off1_id, v_comp_cw_id, v_stu2_prof_id, 32.00, 'submitted', v_prof_user_id, NULL, NULL, 'Seed coursework grade', v_batch_id),
            (v_sess_id, v_off1_id, v_comp_fin_id, v_stu1_prof_id, 52.00, 'locked', v_prof_user_id, v_prof_user_id, NOW(), 'Locked control final grade', v_batch_id);

        INSERT INTO audit_logs (actor_user_id, action_type, entity_table, entity_id, new_values)
        VALUES (v_prof_user_id, 'seed', 'student_grades', v_comp_fin_id, '{"seed_batch": "SEED_SAMPLE_2026_01"}'::jsonb);
    END IF;
END $$;
