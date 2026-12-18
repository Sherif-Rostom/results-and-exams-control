import { getReqLang, normalizeLang, tBackend } from "../utils/i18n.js";
import { Router } from "express";
import { createRequire } from "module";
import XLSX from "xlsx";
import { execFile } from "node:child_process";
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const require = createRequire(import.meta.url);
const { pool } = require("../config/db");

const router = Router();

router.get("/students-summary", async (req, res) => {
  const lang = getReqLang(req);
  try {
    const { minAvg, search } = req.query;
    const conditions = [];
    const params = [];

    if (minAvg !== undefined) {
      params.push(Number(minAvg));
      conditions.push(`avg_out_of_20 >= $${params.length}`);
    }

    if (search) {
      params.push(`%${search.trim()}%`);
      conditions.push(`(student_code ILIKE $${params.length} OR full_name ILIKE $${params.length})`);
    }

    const whereClause = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
    const sql = `
      SELECT *
      FROM vw_student_summary_20
      ${whereClause}
      ORDER BY student_code ASC
    `;

    const { rows } = await pool.query(sql, params);
    res.json({ count: rows.length, data: rows });
  } catch (err) {
    console.error("Error fetching students summary:", err);
    res.status(500).json({ error: err.message });
  }
});

router.get("/students/:studentCode/courses", async (req, res) => {
  try {
    const { studentCode } = req.params;
    const sql = `
      SELECT
        sp.id AS student_profile_id,
        sp.student_code,
        u.full_name,
        v.course_offering_id,
        v.score_out_of_20
      FROM student_profiles sp
      LEFT JOIN users u ON sp.user_id = u.id
      JOIN vw_student_course_grades_20 v ON v.student_profile_id = sp.id
      WHERE sp.student_code = $1
      ORDER BY v.course_offering_id ASC
    `;

    const { rows } = await pool.query(sql, [studentCode]);
    if (!rows.length) {
      return res.status(404).json({ error: "Student not found" });
    }

    res.json({
      student_code: studentCode,
      full_name: rows[0].full_name,
      courses_count: rows.length,
      courses: rows,
    });
  } catch (err) {
    console.error("Error fetching student courses:", err);
    res.status(500).json({ error: err.message });
  }
});

router.get("/export-xlsx", async (req, res) => {
  try {
    const backendDir = path.resolve(__dirname, "..", "..");
    const scriptPath = path.join(backendDir, "merge_into_template.py");
    const populatedPath = path.join(backendDir, "notes_s1_s2_populated.xlsx");
    const fallbackPath = path.join(backendDir, "notes_s1_s2_English.xlsx");

    execFile("python", [scriptPath], { cwd: backendDir }, (err, _stdout, stderr) => {
      if (err) {
        console.warn("merge_into_template.py warning:", stderr || err.message);
      }

      const fileToSend = fs.existsSync(populatedPath) ? populatedPath : fallbackPath;
      res.download(fileToSend, "control_grades_report.xlsx", (downloadErr) => {
        if (downloadErr && !res.headersSent) {
          console.error("Error sending exported xlsx:", downloadErr);
          res.status(500).json({ error: downloadErr.message });
        }
      });
    });
  } catch (err) {
    console.error("Error exporting xlsx:", err);
    res.status(500).json({ error: err.message });
  }
});
export default router;