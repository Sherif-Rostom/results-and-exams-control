import path from "path";
import { fileURLToPath } from "url";
import { createRequire } from "module";
import XLSX from "xlsx";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const require = createRequire(import.meta.url);
const { pool } = require("./config/db");


const cliLangArg = process.argv.find((a) => a.startsWith("--lang="));
const reportLang = String((cliLangArg ? cliLangArg.split("=")[1] : process.env.REPORT_LANG) || "ar").toLowerCase();
const activeLang = ["ar", "en", "fr"].includes(reportLang) ? reportLang : "ar";

const activeLabels = {
  ar: {
    student_profile_id: "\u0631\u0642\u0645 \u0645\u0644\u0641 \u0627\u0644\u0637\u0627\u0644\u0628",
    student_code: "\u0643\u0648\u062f \u0627\u0644\u0637\u0627\u0644\u0628",
    full_name: "\u0627\u0633\u0645 \u0627\u0644\u0637\u0627\u0644\u0628",
    courses_cnt: "\u0639\u062f\u062f \u0627\u0644\u0645\u0642\u0631\u0631\u0627\u062a",
    avg_out_of_20: "\u0627\u0644\u0645\u062a\u0648\u0633\u0637 / 20",
    present_cnt: "\u0645\u0631\u0627\u062a \u0627\u0644\u062d\u0636\u0648\u0631",
    total_sessions: "\u0625\u062c\u0645\u0627\u0644\u064a \u0627\u0644\u0645\u062d\u0627\u0636\u0631\u0627\u062a",
    att_pct: "\u0646\u0633\u0628\u0629 \u0627\u0644\u062d\u0636\u0648\u0631 %",
    course_offering_id: "\u0631\u0642\u0645 \u0637\u0631\u062d \u0627\u0644\u0645\u0642\u0631\u0631",
    score_out_of_20: "\u0627\u0644\u062f\u0631\u062c\u0629 / 20",
    courses_count: "\u0639\u062f\u062f \u0627\u0644\u0645\u0642\u0631\u0631\u0627\u062a",
    attendance_pct: "\u0646\u0633\u0628\u0629 \u0627\u0644\u062d\u0636\u0648\u0631 %",
    offeringPrefix: "\u0639\u0631\u0636"
  },
  en: {
    student_profile_id: "Student Profile ID",
    student_code: "Student Code",
    full_name: "Student Name",
    courses_cnt: "Courses Count",
    avg_out_of_20: "Average / 20",
    present_cnt: "Present Count",
    total_sessions: "Total Sessions",
    att_pct: "Attendance %",
    course_offering_id: "Course Offering ID",
    score_out_of_20: "Score / 20",
    courses_count: "Courses Count",
    attendance_pct: "Attendance %",
    offeringPrefix: "Offering"
  },
  fr: {
    student_profile_id: "ID Profil \u00c9tudiant",
    student_code: "Code \u00e9tudiant",
    full_name: "Nom de l'\u00e9tudiant",
    courses_cnt: "Nombre de cours",
    avg_out_of_20: "Moyenne / 20",
    present_cnt: "Pr\u00e9sences",
    total_sessions: "Total s\u00e9ances",
    att_pct: "Assiduit\u00e9 %",
    course_offering_id: "ID Offre de cours",
    score_out_of_20: "Note / 20",
    courses_count: "Nombre de cours",
    attendance_pct: "Assiduit\u00e9 %",
    offeringPrefix: "Offre"
  }
}[activeLang];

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
        [activeLabels.student_code]: r.student_code,
        [activeLabels.full_name]: r.full_name,
        [activeLabels.courses_count]: r.courses_count ?? "",
        [activeLabels.avg_out_of_20]: r.avg_out_of_20 ?? "",
        [activeLabels.attendance_pct]: r.attendance_pct ?? "",
      };
      for (const id of offeringIds) {
        out[`${activeLabels.offeringPrefix}_${id}`] = r[`Offering_${id}`] ?? "";
      }
      return out;
    });

    const wb = XLSX.utils.book_new();
    const localizedSummaryRows = summaryRows.map((r) => ({
      [activeLabels.student_profile_id]: r.student_profile_id ?? "",
      [activeLabels.student_code]: r.student_code ?? "",
      [activeLabels.full_name]: r.full_name ?? "",
      [activeLabels.courses_cnt]: r.courses_cnt ?? "",
      [activeLabels.avg_out_of_20]: r.avg_out_of_20 ?? "",
      [activeLabels.present_cnt]: r.present_cnt ?? "",
      [activeLabels.total_sessions]: r.total_sessions ?? "",
      [activeLabels.att_pct]: r.att_pct ?? "",
    }));

    const localizedCourseRows = courseRows.map((r) => ({
      [activeLabels.student_code]: r.student_code ?? "",
      [activeLabels.full_name]: r.full_name ?? "",
      [activeLabels.course_offering_id]: r.course_offering_id ?? "",
      [activeLabels.score_out_of_20]: r.score_out_of_20 ?? "",
    }));

    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(localizedSummaryRows),
      "Students_Summary_20"
    );
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(localizedCourseRows),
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