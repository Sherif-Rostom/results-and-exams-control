import { getReqLang, normalizeLang, tBackend } from "../utils/i18n.js";
import { Router } from "express";
import { createRequire } from "module";

const require = createRequire(import.meta.url);
const { pool } = require("../config/db");

const router = Router();

router.get("/students", async (req, res) => {
  const lang = getReqLang(req);
  try {
    const includeTest = String(req.query.include_test || "") === "1";
    const whereClause = includeTest ? "" : "WHERE id NOT IN (1, 4)";
    const { rows } = await pool.query(
      `SELECT id, student_code,
              COALESCE(NULLIF(TRIM(full_name_en), ''), NULLIF(TRIM(full_name_ar), ''), student_code) AS display_name,
              full_name_en, full_name_ar, academic_level, group_name, status
       FROM student_profiles
       ${whereClause}
       ORDER BY id ASC`
    );
    res.json({ students: rows });
  } catch (err) {
    console.error("Error fetching transcript students:", err.message);
    res.status(500).json({ error: "Failed to load students list" });
  }
});

router.get("/:studentId", async (req, res) => {
    const lang = ["ar", "en", "fr"].includes(String(req.query.lang || "").toLowerCase()) ? String(req.query.lang).toLowerCase() : "ar";
  try {
    const studentId = Number(req.params.studentId);
    if (!Number.isInteger(studentId) || studentId <= 0) {
      return res.status(400).json({ error: "Invalid studentId" });
    }

    const profileRes = await pool.query(
      `SELECT id, user_id, student_code, full_name_en, full_name_ar, academic_level, group_name, status
       FROM student_profiles
       WHERE id = $1`,
      [studentId]
    );
    if (profileRes.rows.length === 0) {
      return res.status(404).json({ error: "Student not found" });
    }

    const summaryRes = await pool.query(
      `SELECT student_profile_id, student_code, full_name, courses_cnt, avg_out_of_20, present_cnt, total_sessions, att_pct
       FROM vw_student_summary_20
       WHERE student_profile_id = $1`,
      [studentId]
    );

    const coursesRes = await pool.query(
      `SELECT g.course_offering_id,
              g.score_out_of_20,
              co.course_id,
              co.academic_session_id,
              c.code AS course_code,
              c.title AS course_title,
              s.code AS session_code,
              COALESCE(s.code, co.academic_session_id::text) AS session_name
       FROM vw_student_course_grades_20 g
       LEFT JOIN course_offerings co ON co.id = g.course_offering_id
       LEFT JOIN courses c ON c.id = co.course_id
       LEFT JOIN academic_sessions s ON s.id = co.academic_session_id
       WHERE g.student_profile_id = $1
       ORDER BY COALESCE(s.id, 0), COALESCE(c.code, ''), g.course_offering_id`,
      [studentId]
    );

    const decisionsRes = await pool.query(
      `SELECT id, academic_year_label, academic_level,
              s1_acquired_count, s1_below_8_count,
              s2_acquired_count, s2_below_8_count,
              rcue_acquired_count, rcue_below_8_count,
              system_year_decision, decision_justification,
              non_acquired_competencies, post_jury_code, jury_notes, is_control_locked
       FROM student_year_decisions
       WHERE student_profile_id = $1
       ORDER BY id DESC`,
      [studentId]
    );

    const prof = profileRes.rows[0];
    const displayName =
      lang === "ar"
        ? (prof.full_name_ar || prof.full_name_en || prof.student_code)
        : (prof.full_name_en || prof.full_name_ar || prof.student_code);

    res.json({
      lang,
      student: { ...prof, display_name: displayName },
      summary: summaryRes.rows[0] || null,
      courses: coursesRes.rows,
      decisions: decisionsRes.rows,
    });
  } catch (err) {
    console.error("Error generating transcript:", err.message);
    res.status(500).json({ error: "Failed to generate student transcript" });
  }
});

export default router;
