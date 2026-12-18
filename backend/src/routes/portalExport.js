import { getReqLang, normalizeLang, tBackend } from "../utils/i18n.js";
import express from "express";
import path from "path";
import { fileURLToPath } from "url";
import { createRequire } from "module";
import { exportAllYearsAndSheets } from "../services/portalExcelExporter.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const backendDir = path.resolve(__dirname, "../..");

const require = createRequire(import.meta.url);
const { pool } = require("../config/db.js");

const router = express.Router();

const TEMPLATE_PATH = path.join(backendDir, "notes_s1_s2_FR_EN.xlsx");
const OUTPUT_PATH = path.join(backendDir, "output_s1_s2_populated.xlsx");

router.get("/export-workbook", async (req, res) => {
  const lang = getReqLang(req);
try {
const academicYear = String(req.query.academic_year || "2026-2027").trim();
const { rows } = await pool.query(
  `
  SELECT
    id,
    student_id,
    student_name,
    course_code,
    course_name,
    academic_year,
    final_score,
    grade,
    manually_edited
  FROM dm_portal_final_results
  WHERE academic_year = $1
  ORDER BY student_id ASC, course_code ASC
  `,
  [academicYear]
);

const studentsMap = new Map();

for (const r of rows) {
  const sid = String(r.student_id);
  if (!studentsMap.has(sid)) {
    const fullName = String(r.student_name || "").trim();
    const parts = fullName.split(/\s+/).filter(Boolean);
    studentsMap.set(sid, {
      student_id: r.student_id,
      student_code: sid,
      full_name: fullName,
      first_name: parts[0] || "",
      last_name: parts.slice(1).join(" "),
      gradesByCode: {},
    });
  }

  const st = studentsMap.get(sid);
  const codeKey = String(r.course_code || "").trim();
  if (codeKey) {
    const numericScore =
      r.final_score !== null && r.final_score !== undefined && r.final_score !== ""
        ? Number(r.final_score)
        : null;
    st.gradesByCode[codeKey] = {
      course_code: codeKey,
      course_name: r.course_name,
      final_score: numericScore,
      grade: r.grade,
      manually_edited: Boolean(r.manually_edited),
    };
  }
}

const allStudents = Array.from(studentsMap.values());
const mappedPayload = {
  meta: {
    academic_year: academicYear,
    students_count: allStudents.length,
  },
  students: allStudents,
  studentsByYear: {
    1: allStudents,
    2: allStudents,
    3: allStudents,
  },
};

const exportResult = exportAllYearsAndSheets({
  templatePath: TEMPLATE_PATH,
  outputPath: OUTPUT_PATH,
  mappedPayload,
  years: [1, 2, 3],
  sheets: ["s1", "s2"],
});

if (req.query.summary === "1" || req.query.summary === "true") {
  return res.json({
    ok: true,
    source: "dm_portal_final_results",
    totalUniqueStudents: allStudents.length,
    ...exportResult,
  });
}

return res.download(OUTPUT_PATH, "notes_s1_s2_populated.xlsx");
} catch (err) {
console.error("Export workbook error:", err);
return res.status(500).json({
  ok: false,
  error: err?.message || "Failed to export Excel workbook",
});
}
});

export default router;
