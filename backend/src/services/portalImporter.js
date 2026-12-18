import mysql from "mysql2/promise";

function getPortalDbConfig() {
  return {
    host: process.env.PORTAL_DB_HOST || "127.0.0.1",
    port: Number(process.env.PORTAL_DB_PORT || 3307),
    user: process.env.PORTAL_DB_USER || "root",
    password: process.env.PORTAL_DB_PASSWORD || "",
    database: process.env.PORTAL_DB_NAME || "digital_marketing_portal",
    waitForConnections: true,
    connectionLimit: 5,
  };
}

function splitName(fullName = "") {
  const parts = String(fullName).trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return { firstName: "", lastName: "" };
  if (parts.length === 1) return { firstName: parts[0], lastName: "" };
  return {
    firstName: parts[0],
    lastName: parts.slice(1).join(" "),
  };
}

export async function fetchSemester1PortalData() {
  const pool = mysql.createPool(getPortalDbConfig());

  try {
    const [[activeTerm]] = await pool.execute(`
      SELECT
        t.term_id,
        t.label AS term_label,
        t.semester,
        ay.academic_year_id,
        ay.label AS academic_year
      FROM terms t
      JOIN academic_years ay ON t.academic_year_id = ay.academic_year_id
      WHERE t.status = 'active'
      LIMIT 1
    `);

    if (!activeTerm) {
      throw new Error("لا يوجد ترم نشط (active) في جدول terms.");
    }

    const [studentRows] = await pool.execute(
      `
      SELECT
        student_id,
        student_code,
        full_name,
        email,
        program,
        year_level,
        semester
      FROM students
      WHERE semester = ?
      ORDER BY year_level ASC, full_name ASC
      `,
      [activeTerm.semester]
    );

    const students = studentRows.map((s) => {
      const { firstName, lastName } = splitName(s.full_name);
      return {
        ...s,
        first_name: firstName,
        last_name: lastName,
      };
    });

    const [courses] = await pool.execute(
      `
      SELECT
        c.course_id,
        c.year_level,
        c.semester,
        c.course_type,
        c.subject_code,
        c.course_name,
        c.coefficient,
        c.total_hours,
        c.doctor_id,
        d.full_name AS doctor_name
      FROM courses c
      LEFT JOIN doctors d ON c.doctor_id = d.doctor_id
      WHERE c.semester = ?
      ORDER BY c.year_level ASC, c.course_type ASC, c.subject_code ASC
      `,
      [activeTerm.semester]
    );

    const [records] = await pool.execute(
      `
      SELECT
        s.student_id,
        s.student_code,
        s.full_name AS student_name,
        s.year_level,
        c.course_id,
        c.subject_code,
        c.course_name,
        c.course_type,
        c.coefficient,
        eg.attendance_score,
        eg.final_score,
        COALESCE(att.total_sessions, 0) AS total_sessions,
        COALESCE(att.present_count, 0) AS present_count,
        COALESCE(att.absent_count, 0) AS absent_count
      FROM students s
      JOIN courses c
        ON c.year_level = s.year_level
        AND c.semester = s.semester
        AND c.program = s.program
      LEFT JOIN evaluation_grades eg
        ON eg.student_id = s.student_id
        AND eg.course_id = c.course_id
        AND eg.term_id = ?
      LEFT JOIN (
        SELECT
          ar.student_id,
          ds.course_id,
          COUNT(*) AS total_sessions,
          SUM(ar.status = 'PRESENT') AS present_count,
          SUM(ar.status = 'ABSENT') AS absent_count
        FROM attendance_records ar
        JOIN doctor_schedules ds ON ar.schedule_id = ds.schedule_id
        WHERE ar.term_id = ?
        GROUP BY ar.student_id, ds.course_id
      ) att
        ON att.student_id = s.student_id
        AND att.course_id = c.course_id
      WHERE s.semester = ?
      ORDER BY s.year_level ASC, s.full_name ASC, c.subject_code ASC
      `,
      [activeTerm.term_id, activeTerm.term_id, activeTerm.semester]
    );

    return {
      meta: {
        ...activeTerm,
        students_count: students.length,
        courses_count: courses.length,
        graded_records_count: records.filter((r) => r.final_score !== null).length,
      },
      students,
      courses,
      records,
    };
  } finally {
    await pool.end();
  }
}
