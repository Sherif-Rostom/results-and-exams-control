import path from "path";
import { fileURLToPath } from "url";
import { createRequire } from "module";
import XLSX from "xlsx";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const require = createRequire(import.meta.url);
const { pool } = require("./config/db");

async function exportWorkbook() {
  try {
    const summaryRes = await pool.query(`
      SELECT *
      FROM vw_student_summary_20
      ORDER BY student_code ASC
    `);

    const coursesRes = await pool.query(`
      SELECT
        sp.student_code,
        u.full_name,
        v.course_offering_id,
        v.score_out_of_20
      FROM vw_student_course_grades_20 v
      JOIN student_profiles sp ON v.student_profile_id = sp.id
      LEFT JOIN users u ON sp.user_id = u.id
      ORDER BY sp.student_code ASC, v.course_offering_id ASC
    `);

    const summaryRows = summaryRes.rows;
    const courseRows = coursesRes.rows;

    const offeringIds = Array.from(
      new Set(courseRows.map((r) => r.course_offering_id))
    ).sort((a, b) => Number(a) - Number(b));

    const byStudent = new Map();
    for (const s of summaryRows) {
      byStudent.set(s.student_code, {
        student_code: s.student_code,
        full_name: s.full_name,
        courses_count: s.courses_count,
        avg_out_of_20: s.avg_out_of_20,
        attendance_pct: s.attendance_pct,
      });
    }

    for (const c of courseRows) {
      if (!byStudent.has(c.student_code)) {
        byStudent.set(c.student_code, {
          student_code: c.student_code,
          full_name: c.full_name,
        });
      }
      const rowObj = byStudent.get(c.student_code);
      rowObj[`Offering_${c.course_offering_id}`] = c.score_out_of_20;
    }

    const pivotRows = Array.from(byStudent.values()).map((r) => {
      const out = {
        student_code: r.student_code,
        full_name: r.full_name,
        courses_count: r.courses_count ?? "",
        avg_out_of_20: r.avg_out_of_20 ?? "",
        attendance_pct: r.attendance_pct ?? "",
      };
      for (const id of offeringIds) {
        out[`Offering_${id}`] = r[`Offering_${id}`] ?? "";
      }
      return out;
    });

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(summaryRows),
      "Students_Summary_20"
    );
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(courseRows),
      "Course_Grades_20"
    );
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(pivotRows),
      "Student_Pivot_20"
    );

    const outPath = path.resolve(__dirname, "../control_grades_report.xlsx");
    XLSX.writeFile(wb, outPath);

    console.log("Exported successfully to:", outPath);
    console.log("Summary rows:", summaryRows.length);
    console.log("Course grade rows:", courseRows.length);
    console.log("Offerings columns:", offeringIds.length);
  } catch (err) {
    console.error("Export failed:", err);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

exportWorkbook();