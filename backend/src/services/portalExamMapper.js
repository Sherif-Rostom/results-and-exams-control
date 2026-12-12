export function buildExamControlPayload(portalData) {
  const { meta, students = [], courses = [], records = [] } = portalData;

  const recordsByStudent = new Map();
  for (const rec of records) {
    if (!recordsByStudent.has(rec.student_id)) {
      recordsByStudent.set(rec.student_id, []);
    }

    const parsedFinalScore =
      rec.final_score === null || rec.final_score === undefined || rec.final_score === ""
        ? null
        : Number(rec.final_score);

    const parsedAttendanceScore =
      rec.attendance_score === null || rec.attendance_score === undefined || rec.attendance_score === ""
        ? null
        : Number(rec.attendance_score);

    recordsByStudent.get(rec.student_id).push({
      course_id: rec.course_id,
      subject_code: String(rec.subject_code).trim(),
      course_name: rec.course_name,
      course_type: rec.course_type,
      coefficient: Number(rec.coefficient ?? 1),
      final_score: Number.isNaN(parsedFinalScore) ? null : parsedFinalScore,
      attendance_score: Number.isNaN(parsedAttendanceScore) ? null : parsedAttendanceScore,
      total_sessions: Number(rec.total_sessions ?? 0),
      present_count: Number(rec.present_count ?? 0),
      absent_count: Number(rec.absent_count ?? 0),
    });
  }

  const byYear = { 1: [], 2: [], 3: [] };

  for (const st of students) {
    const yr = Number(st.year_level);
    const studentGrades = recordsByStudent.get(st.student_id) || [];

    const gradesMap = {};
    for (const g of studentGrades) {
      gradesMap[g.subject_code] = g;
    }

    const enrichedStudent = {
      student_id: st.student_id,
      student_code: st.student_code,
      full_name: st.full_name,
      first_name: st.first_name,
      last_name: st.last_name,
      email: st.email,
      program: st.program,
      year_level: yr,
      semester: Number(st.semester),
      gradesByCode: gradesMap,
    };

    if (byYear[yr]) {
      byYear[yr].push(enrichedStudent);
    }
  }

  const coursesByYear = {
    1: courses.filter((c) => Number(c.year_level) === 1),
    2: courses.filter((c) => Number(c.year_level) === 2),
    3: courses.filter((c) => Number(c.year_level) === 3),
  };

  return {
    meta,
    coursesByYear,
    studentsByYear: byYear,
  };
}