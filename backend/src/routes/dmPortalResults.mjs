import { Router } from "express";
import { createRequire } from "module";

const require = createRequire(import.meta.url);
const { pool } = require("../config/db.js");

const router = Router();

async function ensureTable() {
await pool.query(`
CREATE TABLE IF NOT EXISTS dm_portal_final_results (
  id SERIAL PRIMARY KEY,
  student_id INTEGER NOT NULL,
  student_name VARCHAR(255) NOT NULL DEFAULT '',
  course_code VARCHAR(64) NOT NULL,
  course_name VARCHAR(255) NOT NULL DEFAULT '',
  academic_year VARCHAR(32) NOT NULL,
  final_score NUMERIC(6,2),
  grade VARCHAR(32),
  manually_edited BOOLEAN NOT NULL DEFAULT FALSE,
  synced_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_dm_portal_student_course_year UNIQUE (student_id, course_code, academic_year)
);
`);
}

function normalizeFetchedRecords(fetched, fallbackYear) {
if (Array.isArray(fetched)) return fetched;
if (!fetched || typeof fetched !== "object") return [];

const academicYear = String(
fetched.meta?.academic_year ||
  fetched.academic_year ||
  fetched.activeTerm?.academic_year ||
  fallbackYear ||
  ""
).trim();

const sourceList = Array.isArray(fetched.records)
? fetched.records
: Array.isArray(fetched.results)
  ? fetched.results
  : [];

return sourceList.map((r) => {
const rawScore = r.final_score ?? r.total_score ?? r.score ?? r.mark ?? null;
const cCode = String(r.course_code ?? r.subject_code ?? r.code ?? "").trim();
return {
  student_id: Number(r.student_id ?? r.id),
  student_name: String(r.student_name ?? r.full_name ?? r.name ?? "").trim(),
  course_code: cCode,
  course_name: String(r.course_name ?? "").trim(),
  academic_year: String(r.academic_year ?? academicYear).trim(),
  final_score: rawScore,
  grade: r.grade ?? r.letter_grade ?? r.status ?? null,
};
});
}

router.get("/results", async (req, res) => {
try {
await ensureTable();
const { academic_year, q } = req.query;
const params = [];
const conditions = [];

if (academic_year) {
  params.push(String(academic_year).trim());
  conditions.push(`academic_year = $${params.length}`);
}
if (q) {
  params.push(`%${String(q).trim()}%`);
  conditions.push(
    `(CAST(student_id AS TEXT) ILIKE $${params.length} OR student_name ILIKE $${params.length} OR course_code ILIKE $${params.length} OR course_name ILIKE $${params.length})`
  );
}

const whereSql = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
const { rows } = await pool.query(
  `SELECT * FROM dm_portal_final_results ${whereSql} ORDER BY academic_year DESC, student_id ASC, course_code ASC`,
  params
);
res.json({ count: rows.length, results: rows });
} catch (err) {
console.error("GET /api/dm-portal/results error:", err);
res.status(500).json({ error: err.message });
}
});

router.post("/sync", async (req, res) => {
try {
await ensureTable();
let records = Array.isArray(req.body?.records) ? req.body.records : null;

if (!records) {
  const importer = await import("../services/portalImporter.js");
  if (typeof importer.fetchSemester1PortalData === "function") {
    const fetched = await importer.fetchSemester1PortalData(req.body || {});
    records = normalizeFetchedRecords(fetched, req.body?.academic_year);
  } else if (typeof importer.fetchPortalFinalResults === "function") {
    const fetched = await importer.fetchPortalFinalResults(req.body || {});
    records = normalizeFetchedRecords(fetched, req.body?.academic_year);
  }
}

if (!Array.isArray(records) || records.length === 0) {
  return res.status(400).json({
    error: "لم يتم العثور على سجلات نتائج من fetchSemester1PortalData() أو في records.",
  });
}

let upserted = 0;
let skippedManual = 0;

for (const r of records) {
  const studentId = Number(r.student_id);
  const courseCode = String(r.course_code || "").trim();
  const academicYear = String(r.academic_year || req.body?.academic_year || "").trim();
  if (!studentId || !courseCode || !academicYear) continue;

  const studentName = String(r.student_name ?? r.full_name ?? r.name ?? "").trim();
  const courseName = String(r.course_name ?? "").trim();
  const finalScore =
    r.final_score === "" || r.final_score === null || r.final_score === undefined
      ? null
      : Number(r.final_score);
  const grade = r.grade === undefined || r.grade === null ? null : String(r.grade).trim();

  const result = await pool.query(
    `
    INSERT INTO dm_portal_final_results (
      student_id, student_name, course_code, course_name, academic_year,
      final_score, grade, manually_edited, synced_at, updated_at
    )
    VALUES ($1, $2, $3, $4, $5, $6, $7, FALSE, NOW(), NOW())
    ON CONFLICT (student_id, course_code, academic_year)
    DO UPDATE SET
      student_name = EXCLUDED.student_name,
      course_name = EXCLUDED.course_name,
      final_score = EXCLUDED.final_score,
      grade = EXCLUDED.grade,
      synced_at = NOW(),
      updated_at = NOW()
    WHERE dm_portal_final_results.manually_edited IS FALSE
    RETURNING id
    `,
    [studentId, studentName, courseCode, courseName, academicYear, finalScore, grade]
  );

  if (result.rowCount > 0) upserted += 1;
  else skippedManual += 1;
}

res.json({ ok: true, synced_count: upserted, skipped_manual_count: skippedManual });
} catch (err) {
console.error("POST /api/dm-portal/sync error:", err);
res.status(500).json({ error: err.message });
}
});

router.patch("/results/:id", async (req, res) => {
try {
await ensureTable();
const id = Number(req.params.id);
if (!id) return res.status(400).json({ error: "رقم سجل غير صحيح" });

const { student_name, course_name, final_score, grade } = req.body || {};
const scoreVal =
  final_score === "" || final_score === null || final_score === undefined
    ? null
    : Number(final_score);

const { rows } = await pool.query(
  `
  UPDATE dm_portal_final_results
  SET
    student_name = COALESCE($1, student_name),
    course_name = COALESCE($2, course_name),
    final_score = $3,
    grade = $4,
    manually_edited = TRUE,
    updated_at = NOW()
  WHERE id = $5
  RETURNING *
  `,
  [
    student_name !== undefined ? String(student_name).trim() : null,
    course_name !== undefined ? String(course_name).trim() : null,
    scoreVal,
    grade !== undefined && grade !== null && String(grade).trim() !== ""
      ? String(grade).trim()
      : null,
    id,
  ]
);

if (!rows.length) return res.status(404).json({ error: "السجل غير موجود" });
res.json({ ok: true, result: rows[0] });
} catch (err) {
console.error("PATCH /api/dm-portal/results/:id error:", err);
res.status(500).json({ error: err.message });
}
});

export default router;
