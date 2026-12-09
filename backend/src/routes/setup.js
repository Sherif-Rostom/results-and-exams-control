const express = require('express');
const { pool } = require('../config/db');

const router = express.Router();

// ==========================================
// المرحلة 1: السنوات الدراسية والمقررات والعروض
// ==========================================

router.get('/sessions', async (req, res) => {
  try {
    const { rows } = await pool.query(
      'SELECT * FROM academic_sessions ORDER BY id DESC'
    );
    res.json({ status: 'ok', sessions: rows });
  } catch (err) {
    console.error('Error fetching academic_sessions:', err.message);
    res.status(500).json({ status: 'error', message: err.message });
  }
});

router.post('/sessions', async (req, res) => {
  const { code, title, start_date, end_date, is_active } = req.body;
  if (!title || !String(title).trim()) {
    return res.status(400).json({ status: 'error', message: 'title is required' });
  }
  try {
    const { rows } = await pool.query(
      `
      INSERT INTO academic_sessions (code, title, start_date, end_date, is_active)
      VALUES ($1, $2, $3, $4, $5)
      RETURNING *
      `,
      [
        code ? String(code).trim() : null,
        String(title).trim(),
        start_date || null,
        end_date || null,
        Boolean(is_active),
      ]
    );
    res.status(201).json({ status: 'ok', session: rows[0] });
  } catch (err) {
    console.error('Error inserting academic_session:', err.message);
    res.status(500).json({ status: 'error', message: err.message });
  }
});

router.get('/courses', async (req, res) => {
  try {
    const { rows } = await pool.query(
      'SELECT * FROM courses ORDER BY id DESC'
    );
    res.json({ status: 'ok', courses: rows });
  } catch (err) {
    console.error('Error fetching courses:', err.message);
    res.status(500).json({ status: 'error', message: err.message });
  }
});

router.post('/courses', async (req, res) => {
  const { code, title, credit_hours, description, is_active } = req.body;
  if (!title || !String(title).trim()) {
    return res.status(400).json({ status: 'error', message: 'title is required' });
  }
  try {
    const { rows } = await pool.query(
      `
      INSERT INTO courses (code, title, credit_hours, description, is_active)
      VALUES ($1, $2, $3, $4, $5)
      RETURNING *
      `,
      [
        code ? String(code).trim() : null,
        String(title).trim(),
        credit_hours !== undefined && credit_hours !== '' ? Number(credit_hours) : null,
        description ? String(description).trim() : null,
        is_active === undefined ? true : Boolean(is_active),
      ]
    );
    res.status(201).json({ status: 'ok', course: rows[0] });
  } catch (err) {
    console.error('Error inserting course:', err.message);
    res.status(500).json({ status: 'error', message: err.message });
  }
});

router.get('/offerings', async (req, res) => {
  try {
    const { rows } = await pool.query(
      `
      SELECT
        co.*,
        s.title AS session_title,
        s.code AS session_code,
        c.title AS course_title,
        c.code AS course_code
      FROM course_offerings co
      LEFT JOIN academic_sessions s ON s.id = co.academic_session_id
      LEFT JOIN courses c ON c.id = co.course_id
      ORDER BY co.id DESC
      `
    );
    res.json({ status: 'ok', offerings: rows });
  } catch (err) {
    console.error('Error fetching course_offerings:', err.message);
    res.status(500).json({ status: 'error', message: err.message });
  }
});

router.post('/offerings', async (req, res) => {
  const { academic_session_id, course_id, instructor_user_id, section_label } = req.body;
  if (!academic_session_id || !course_id) {
    return res.status(400).json({
      status: 'error',
      message: 'academic_session_id and course_id are required',
    });
  }
  try {
    const { rows } = await pool.query(
      `
      INSERT INTO course_offerings (academic_session_id, course_id, instructor_user_id, section_label)
      VALUES ($1, $2, $3, $4)
      RETURNING *
      `,
      [
        Number(academic_session_id),
        Number(course_id),
        instructor_user_id ? Number(instructor_user_id) : null,
        section_label ? String(section_label).trim() : null,
      ]
    );
    res.status(201).json({ status: 'ok', offering: rows[0] });
  } catch (err) {
    console.error('Error inserting course_offering:', err.message);
    res.status(500).json({ status: 'error', message: err.message });
  }
});

// ==========================================
// المرحلة 2: الطلاب والقيد والدرجات
// ==========================================

router.get('/students', async (req, res) => {
  try {
    const { rows } = await pool.query(
      'SELECT * FROM student_profiles ORDER BY id DESC'
    );
    res.json({ status: 'ok', students: rows });
  } catch (err) {
    console.error('Error fetching student_profiles:', err.message);
    res.status(500).json({ status: 'error', message: err.message });
  }
});

router.post('/students', async (req, res) => {
  const { student_code, full_name_ar, full_name_en, academic_level, group_name } = req.body;
  if (!student_code || !String(student_code).trim() || !full_name_ar || !String(full_name_ar).trim()) {
    return res.status(400).json({
      status: 'error',
      message: 'student_code and full_name_ar are required',
    });
  }
  try {
    const { rows } = await pool.query(
      `
      INSERT INTO student_profiles (student_code, full_name_ar, full_name_en, academic_level, group_name)
      VALUES ($1, $2, $3, $4, $5)
      RETURNING *
      `,
      [
        String(student_code).trim(),
        String(full_name_ar).trim(),
        full_name_en ? String(full_name_en).trim() : null,
        academic_level ? String(academic_level).trim() : null,
        group_name ? String(group_name).trim() : null,
      ]
    );
    res.status(201).json({ status: 'ok', student: rows[0] });
  } catch (err) {
    console.error('Error inserting student_profile:', err.message);
    res.status(500).json({ status: 'error', message: err.message });
  }
});

router.post('/enrollments', async (req, res) => {
  const { student_profile_id, course_offering_id } = req.body;
  if (!student_profile_id || !course_offering_id) {
    return res.status(400).json({
      status: 'error',
      message: 'student_profile_id and course_offering_id are required',
    });
  }
  try {
    const { rows } = await pool.query(
      `
      INSERT INTO course_enrollments (student_profile_id, course_offering_id)
      VALUES ($1, $2)
      RETURNING *
      `,
      [Number(student_profile_id), Number(course_offering_id)]
    );
    res.status(201).json({ status: 'ok', enrollment: rows[0] });
  } catch (err) {
    console.error('Error inserting course_enrollment:', err.message);
    res.status(500).json({ status: 'error', message: err.message });
  }
});

router.post('/grades', async (req, res) => {
  const { course_enrollment_id, grade_component_id, score, grade_status } = req.body;
  if (!course_enrollment_id || !grade_component_id || score === undefined || score === '') {
    return res.status(400).json({
      status: 'error',
      message: 'course_enrollment_id, grade_component_id, and score are required',
    });
  }
  try {
    const { rows } = await pool.query(
      `
      INSERT INTO student_grades (course_enrollment_id, grade_component_id, score, grade_status)
      VALUES ($1, $2, $3, $4)
      RETURNING *
      `,
      [
        Number(course_enrollment_id),
        Number(grade_component_id),
        Number(score),
        grade_status ? String(grade_status).trim() : 'draft',
      ]
    );
    res.status(201).json({ status: 'ok', grade: rows[0] });
  } catch (err) {
    console.error('Error inserting student_grade:', err.message);
    res.status(500).json({ status: 'error', message: err.message });
  }
});

module.exports = router;