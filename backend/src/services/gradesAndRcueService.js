const dbModule = require('../config/db');
const pool = dbModule.pool || dbModule;

const ACQUIRED_THRESHOLD = 10.0;
const ELIMINATION_THRESHOLD = 8.0;

function evaluateScoreCode(score) {
  if (score === null || score === undefined || Number.isNaN(Number(score))) {
    return null;
  }
  const numericScore = Number(score);
  if (numericScore >= ACQUIRED_THRESHOLD) {
    return 'ACQ';
  }
  if (numericScore < ELIMINATION_THRESHOLD) {
    return 'ATT and below 8';
  }
  return 'ATT';
}

function computeCompetencySummary(rows) {
  const s1Rows = rows.filter((r) => r.term_number === 1 && r.score !== null);
  const s2Rows = rows.filter((r) => r.term_number === 2 && r.score !== null);

  const weightedAvg = (list) => {
    if (!list.length) return null;
    const totalCoeff = list.reduce((sum, item) => sum + Number(item.coefficient || 1), 0);
    if (totalCoeff <= 0) return null;
    const weightedSum = list.reduce(
      (sum, item) => sum + Number(item.score) * Number(item.coefficient || 1),
      0
    );
    return Number((weightedSum / totalCoeff).toFixed(2));
  };

  const s1Score = weightedAvg(s1Rows);
  const s2Score = weightedAvg(s2Rows);

  const validSemesters = [s1Score, s2Score].filter((v) => v !== null);
  const rcueAverage = validSemesters.length
    ? Number((validSemesters.reduce((a, b) => a + b, 0) / validSemesters.length).toFixed(2))
    : null;

  return {
    s1_score: s1Score,
    s1_code: evaluateScoreCode(s1Score),
    s2_score: s2Score,
    s2_code: evaluateScoreCode(s2Score),
    rcue_average: rcueAverage,
    rcue_code: evaluateScoreCode(rcueAverage),
  };
}

function deriveYearDecision(competencies) {
  const s1AcquiredCount = competencies.filter((c) => c.s1_code === 'ACQ').length;
  const s1Below8Count = competencies.filter((c) => c.s1_code === 'ATT and below 8').length;
  const s2AcquiredCount = competencies.filter((c) => c.s2_code === 'ACQ').length;
  const s2Below8Count = competencies.filter((c) => c.s2_code === 'ATT and below 8').length;
  const rcueAcquiredCount = competencies.filter((c) => c.rcue_code === 'ACQ').length;
  const rcueBelow8Count = competencies.filter(
    (c) =>
      c.rcue_code === 'ATT and below 8' ||
      c.s1_code === 'ATT and below 8' ||
      c.s2_code === 'ATT and below 8'
  ).length;

  const nonAcquired = competencies
    .filter((c) => c.rcue_code !== 'ACQ')
    .map((c) => `${c.competency_code} (${c.rcue_code ?? 'MISSING'})`);

  let systemYearDecision = 'COMPENSATED_OR_JURY';
  let justification = `${rcueAcquiredCount}/${competencies.length} competencies acquired in RCUE; jury evaluation required.`;

  if (rcueBelow8Count > 0) {
    systemYearDecision = 'REMEDIATION_OR_RETAKE';
    justification = `${rcueBelow8Count} competency/competencies below 8.0 detected.`;
  } else if (rcueAcquiredCount === competencies.length && competencies.length > 0) {
    systemYearDecision = 'ACQUIRED';
    justification = 'All competencies acquired in RCUE (>= 10.0).';
  }

  return {
    s1_acquired_count: s1AcquiredCount,
    s1_below_8_count: s1Below8Count,
    s2_acquired_count: s2AcquiredCount,
    s2_below_8_count: s2Below8Count,
    rcue_acquired_count: rcueAcquiredCount,
    rcue_below_8_count: rcueBelow8Count,
    system_year_decision: systemYearDecision,
    decision_justification: justification,
    non_acquired_competencies: nonAcquired.join(', '),
  };
}

async function getStudentCourseGrades(studentId, offeringId = null) {
  const params = [studentId];
  let offeringFilter = '';
  if (offeringId) {
    params.push(offeringId);
    offeringFilter = 'AND sg.course_offering_id = $2';
  }

  const { rows } = await pool.query(
    `
    SELECT
      sg.id AS grade_id,
      sg.student_profile_id,
      sg.course_offering_id,
      c.code AS course_code,
      c.title AS course_title,
      s.code AS session_code,
      gc.code AS component_code,
      gc.title AS component_title,
      gc.is_control_locked,
      sg.score,
      sg.grade_status,
      sg.updated_at
    FROM student_grades sg
    JOIN course_offerings co ON co.id = sg.course_offering_id
    JOIN courses c ON c.id = co.course_id
    LEFT JOIN academic_sessions s ON s.id = sg.academic_session_id
    JOIN grade_components gc ON gc.id = sg.grade_component_id
    WHERE sg.student_profile_id = $1
    ${offeringFilter}
    ORDER BY s.code NULLS LAST, c.code, gc.sort_order, gc.id
    `,
    params
  );
  return rows;
}

async function computeStudentCompetenciesFromDb(studentId, yearLabel = '2026-2027', client = pool) {
  const { rows: competencies } = await client.query(
    `
    SELECT id, code, title_en, title_fr
    FROM competencies
    ORDER BY id
    `
  );

  const { rows: gradeRows } = await client.query(
    `
    SELECT
      occ.competency_id,
      s.id AS session_id,
      s.code AS session_code,
      CASE
        WHEN s.code ILIKE 'S1%' OR s.title ILIKE '%1%' THEN 1
        WHEN s.code ILIKE 'S2%' OR s.title ILIKE '%2%' THEN 2
        ELSE NULL
      END AS term_number,
      occ.coefficient,
      sg.score
    FROM offering_competency_coefficients occ
    JOIN course_offerings co ON co.id = occ.course_offering_id
    LEFT JOIN academic_sessions s ON s.id = COALESCE(occ.academic_session_id, co.academic_session_id)
    JOIN grade_components gc ON gc.course_offering_id = co.id
    LEFT JOIN student_grades sg
      ON sg.course_offering_id = co.id
     AND sg.grade_component_id = gc.id
     AND sg.student_profile_id = $1
    `,
    [studentId]
  );

  return competencies.map((comp) => {
    const matching = gradeRows.filter((r) => Number(r.competency_id) === Number(comp.id));
    const s1Session = matching.find((r) => r.term_number === 1 && r.session_id);
    const s2Session = matching.find((r) => r.term_number === 2 && r.session_id);
    const summary = computeCompetencySummary(matching);
    return {
      competency_id: comp.id,
      competency_code: comp.code,
      title_en: comp.title_en,
      title_fr: comp.title_fr,
      academic_year_label: yearLabel,
      s1_session_id: s1Session ? s1Session.session_id : null,
      s2_session_id: s2Session ? s2Session.session_id : null,
      ...summary,
      competency_decision: summary.rcue_code === 'ACQ' ? 'ACQUIRED' : 'NON_ACQUIRED',
    };
  });
}

async function saveStudentRcueResults(studentId, yearLabel = '2026-2027', actorUserId = null, ipAddress = null) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const { rows: lockedRows } = await client.query(
      `
      SELECT id
      FROM student_competency_results
      WHERE student_profile_id = $1
        AND academic_year_label = $2
        AND is_control_locked = TRUE
      LIMIT 1
      `,
      [studentId, yearLabel]
    );

    if (lockedRows.length > 0) {
      await client.query('ROLLBACK');
      return { locked: true };
    }

    const competencies = await computeStudentCompetenciesFromDb(studentId, yearLabel, client);
    const savedCompetencies = [];

    for (const comp of competencies) {
      const existing = await client.query(
        `
        SELECT id
        FROM student_competency_results
        WHERE student_profile_id = $1
          AND competency_id = $2
          AND academic_year_label = $3
        LIMIT 1
        `,
        [studentId, comp.competency_id, yearLabel]
      );

      let row;
      if (existing.rows.length > 0) {
        const upd = await client.query(
          `
          UPDATE student_competency_results
          SET
            s1_session_id = $1,
            s2_session_id = $2,
            s1_score = $3,
            s1_code = $4,
            s2_score = $5,
            s2_code = $6,
            rcue_average = $7,
            rcue_code = $8,
            competency_decision = $9,
            calculated_at = NOW(),
            updated_at = NOW()
          WHERE id = $10
          RETURNING *
          `,
          [
            comp.s1_session_id,
            comp.s2_session_id,
            comp.s1_score,
            comp.s1_code,
            comp.s2_score,
            comp.s2_code,
            comp.rcue_average,
            comp.rcue_code,
            comp.competency_decision,
            existing.rows[0].id,
          ]
        );
        row = upd.rows[0];
        } else {
          const ins = await client.query(
            `
            INSERT INTO student_competency_results (
              academic_year_label,
              s1_session_id,
              s2_session_id,
              student_profile_id,
              competency_id,
              s1_score,
              s1_code,
              s2_score,
              s2_code,
              rcue_average,
              rcue_code,
              competency_decision,
              is_control_locked,
              calculated_at
            )
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, FALSE, NOW())
            RETURNING *
            `,
            [
              yearLabel,
              comp.s1_session_id,
              comp.s2_session_id,
              studentId,
              comp.competency_id,
              comp.s1_score,
              comp.s1_code,
              comp.s2_score,
              comp.s2_code,
              comp.rcue_average,
              comp.rcue_code,
              comp.competency_decision,
            ]
          );
          row = ins.rows[0];
        
      }

      savedCompetencies.push({
        ...comp,
        result_id: row.id,
        is_control_locked: row.is_control_locked,
      });
    }

    const yearSummary = deriveYearDecision(savedCompetencies);
    const { rows: studentRows } = await client.query(
      `SELECT academic_level FROM student_profiles WHERE id = $1`,
      [studentId]
    );
    const academicLevel = studentRows[0]?.academic_level || 'BUT1';

    const existingDecision = await client.query(
      `
      SELECT id, is_control_locked
      FROM student_year_decisions
      WHERE student_profile_id = $1
        AND academic_year_label = $2
      LIMIT 1
      `,
      [studentId, yearLabel]
    );

    let yearDecision;
    if (existingDecision.rows.length > 0) {
      if (existingDecision.rows[0].is_control_locked) {
        await client.query('ROLLBACK');
        return { locked: true };
      }
      const updDec = await client.query(
        `
        UPDATE student_year_decisions
        SET
          academic_level = $1,
          s1_acquired_count = $2,
          s1_below_8_count = $3,
          s2_acquired_count = $4,
          s2_below_8_count = $5,
          rcue_acquired_count = $6,
          rcue_below_8_count = $7,
          system_year_decision = $8,
          decision_justification = $9,
          non_acquired_competencies = $10,
          decided_by_user_id = $11,
          decided_at = NOW(),
          updated_at = NOW()
        WHERE id = $12
        RETURNING *
        `,
        [
          academicLevel,
          yearSummary.s1_acquired_count,
          yearSummary.s1_below_8_count,
          yearSummary.s2_acquired_count,
          yearSummary.s2_below_8_count,
          yearSummary.rcue_acquired_count,
          yearSummary.rcue_below_8_count,
          yearSummary.system_year_decision,
          yearSummary.decision_justification,
          yearSummary.non_acquired_competencies,
          actorUserId,
          existingDecision.rows[0].id,
        ]
      );
      yearDecision = updDec.rows[0];
      } else {
        const insDec = await client.query(
          `
          INSERT INTO student_year_decisions (
            academic_year_label,
            academic_level,
            student_profile_id,
            s1_acquired_count,
            s1_below_8_count,
            s2_acquired_count,
            s2_below_8_count,
            rcue_acquired_count,
            rcue_below_8_count,
            system_year_decision,
            decision_justification,
            non_acquired_competencies,
            is_control_locked,
            decided_by_user_id,
            decided_at
          )
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, FALSE, $13, NOW())
          RETURNING *
          `,
          [
            yearLabel,
            academicLevel,
            studentId,
            yearSummary.s1_acquired_count,
            yearSummary.s1_below_8_count,
            yearSummary.s2_acquired_count,
            yearSummary.s2_below_8_count,
            yearSummary.rcue_acquired_count,
            yearSummary.rcue_below_8_count,
            yearSummary.system_year_decision,
            yearSummary.decision_justification,
            yearSummary.non_acquired_competencies,
            actorUserId,
          ]
        );
        yearDecision = insDec.rows[0];
      
    }

    await client.query(
      `
      INSERT INTO audit_logs (actor_user_id, action_type, entity_table, entity_id, new_values, ip_address)
      VALUES ($1, 'SAVE_RCUE_DECISION', 'student_year_decisions', $2, $3::jsonb, $4)
      `,
      [
        actorUserId,
        yearDecision ? yearDecision.id : null,
        JSON.stringify({
          student_profile_id: studentId,
          academic_year_label: yearLabel,
          system_year_decision: yearDecision.system_year_decision,
        }),
        ipAddress || null,
      ]
    );

    await client.query('COMMIT');
    return {
      locked: false,
      student_profile_id: studentId,
      academic_year_label: yearLabel,
      competencies: savedCompetencies,
      year_decision: yearDecision,
    };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

async function updateJuryDecision(decisionId, body = {}) {
  const postJuryCode = body.postJuryCode ?? body.jury_decision ?? null;
  const juryNotes = body.juryNotes ?? body.jury_notes ?? null;
  const lockDecision = Boolean(body.lockDecision ?? body.lock_decision ?? body.is_control_locked ?? false);
  const actorUserId = body.actorUserId ?? body.actor_user_id ?? null;
  const ipAddress = body.ipAddress ?? body.ip_address ?? null;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(`SELECT * FROM student_year_decisions WHERE id = $1`, [decisionId]);
    if (!rows.length) {
      await client.query('ROLLBACK');
      return { notFound: true };
    }

    const current = rows[0];
    if (current.is_control_locked) {
      await client.query('ROLLBACK');
      return { locked: true };
    }

    const nextLocked = Boolean(lockDecision);
    const { rows: updatedRows } = await client.query(
      `
      UPDATE student_year_decisions
      SET
        post_jury_code = COALESCE($1, post_jury_code),
        jury_notes = COALESCE($2, jury_notes),
        is_control_locked = $3,
        decided_by_user_id = COALESCE($4, decided_by_user_id),
        decided_at = NOW(),
        updated_at = NOW()
      WHERE id = $5
      RETURNING *
      `,
      [postJuryCode ?? null, juryNotes ?? null, nextLocked, actorUserId, decisionId]
    );

    await client.query(
      `
      INSERT INTO audit_logs (actor_user_id, action_type, entity_table, entity_id, old_values, new_values, ip_address)
      VALUES ($1, 'UPDATE_JURY_DECISION', 'student_year_decisions', $2, $3::jsonb, $4::jsonb, $5)
      `,
      [
        actorUserId,
        decisionId,
        JSON.stringify({
          post_jury_code: current.post_jury_code,
          is_control_locked: current.is_control_locked,
        }),
        JSON.stringify({
          post_jury_code: updatedRows[0].post_jury_code,
          is_control_locked: updatedRows[0].is_control_locked,
        }),
        ipAddress || null,
      ]
    );

    await client.query('COMMIT');
    return { decision: updatedRows[0] };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

async function lockGradeComponent(componentId, actorUserId = null, ipAddress = null) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(`SELECT * FROM grade_components WHERE id = $1`, [componentId]);
    if (!rows.length) {
      await client.query('ROLLBACK');
      return { notFound: true };
    }

    const current = rows[0];
    const { rows: updated } = await client.query(
      `
      UPDATE grade_components
      SET is_control_locked = TRUE, updated_at = NOW()
      WHERE id = $1
      RETURNING *
      `,
      [componentId]
    );

    await client.query(
      `
      INSERT INTO audit_logs (actor_user_id, action_type, entity_table, entity_id, old_values, new_values, ip_address)
      VALUES ($1, 'LOCK_GRADE_COMPONENT', 'grade_components', $2, $3::jsonb, $4::jsonb, $5)
      `,
      [
        actorUserId,
        componentId,
        JSON.stringify({ is_control_locked: current.is_control_locked }),
        JSON.stringify({ is_control_locked: true }),
        ipAddress || null,
      ]
    );

    await client.query('COMMIT');
    return { component: updated[0] };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

async function getStudentSummary(studentId) {
  const sid = Number(studentId);
  if (!Number.isInteger(sid) || sid <= 0) {
    throw new Error('Invalid studentId');
  }

  const studentRes = await pool.query(
    `SELECT * FROM student_profiles WHERE id = $1`,
    [sid]
  );
  if (studentRes.rows.length === 0) {
    const err = new Error('Student not found');
    err.statusCode = 404;
    throw err;
  }

  const gradesRes = await pool.query(
    `SELECT
       sg.id AS grade_id,
       sg.score,
       gc.max_score,
       gc.is_control_locked AS grade_locked,
       sg.updated_at,
       c.code AS course_code,
       c.title AS course_title,
       gc.id AS component_id,
       gc.code AS component_code,
       gc.title AS component_title,
       gc.is_control_locked AS component_locked
     FROM student_grades sg
     JOIN course_offerings co ON co.id = sg.course_offering_id
     JOIN courses c ON c.id = co.course_id
     LEFT JOIN academic_sessions s ON s.id = sg.academic_session_id
     JOIN grade_components gc ON gc.id = sg.grade_component_id
     WHERE sg.student_profile_id = $1
     ORDER BY s.code NULLS LAST, c.code, gc.id`,
    [sid]
  );

  const competenciesRes = await pool.query(
    `SELECT *
     FROM student_competency_results
     WHERE student_profile_id = $1
     ORDER BY id`,
    [sid]
  );

  const decisionRes = await pool.query(
    `SELECT *
     FROM student_year_decisions
     WHERE student_profile_id = $1
     ORDER BY id DESC
     LIMIT 1`,
    [sid]
  );

  return {
    student: studentRes.rows[0],
    grades: gradesRes.rows,
    competencies: competenciesRes.rows,
    year_decision: decisionRes.rows[0] || null,
  };
}
async function getStudentSummary(studentId) {
  const sid = Number(studentId);
  if (!Number.isInteger(sid) || sid <= 0) {
    const err = new Error('Invalid studentId');
    err.statusCode = 400;
    throw err;
  }

  const studentRes = await pool.query(
    `SELECT * FROM student_profiles WHERE id = $1`,
    [sid]
  );
  if (studentRes.rows.length === 0) {
    const err = new Error('Student not found');
    err.statusCode = 404;
    throw err;
  }

  const gradesRes = await pool.query(
    `SELECT
       sg.id AS grade_id,
       sg.score,
       gc.max_score,
       gc.is_control_locked AS grade_locked,
       sg.updated_at,
       c.code AS course_code,
       c.title AS course_title,
       gc.id AS component_id,
       gc.code AS component_code,
       gc.title AS component_title,
       gc.is_control_locked AS component_locked
     FROM student_grades sg
     JOIN course_offerings co ON co.id = sg.course_offering_id
     JOIN courses c ON c.id = co.course_id
     LEFT JOIN academic_sessions s ON s.id = sg.academic_session_id
     JOIN grade_components gc ON gc.id = sg.grade_component_id
     WHERE sg.student_profile_id = $1
     ORDER BY s.code NULLS LAST, c.code, gc.id`,
    [sid]
  );

  const competenciesRes = await pool.query(
    `SELECT *
     FROM student_competency_results
     WHERE student_profile_id = $1
     ORDER BY id`,
    [sid]
  );

  const decisionRes = await pool.query(
    `SELECT *
     FROM student_year_decisions
     WHERE student_profile_id = $1
     ORDER BY id DESC
     LIMIT 1`,
    [sid]
  );

  return {
    student: studentRes.rows[0],
    grades: gradesRes.rows,
    competencies: competenciesRes.rows,
    year_decision: decisionRes.rows[0] || null,
  };
}

async function getAuditLogs({ entityTable, entityId, limit = 50 } = {}) {
  const safeLimit = Math.min(Math.max(Number(limit) || 50, 1), 200);
  const conditions = [];
  const params = [];

  if (entityTable) {
    params.push(String(entityTable));
    conditions.push(`entity_table = $${params.length}`);
  }
  if (entityId !== undefined && entityId !== null && String(entityId) !== '') {
    params.push(Number(entityId));
    conditions.push(`entity_id = $${params.length}`);
  }

  params.push(safeLimit);
  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  const res = await pool.query(
    `SELECT *
     FROM audit_logs
     ${whereClause}
     ORDER BY id DESC
     LIMIT $${params.length}`,
    params
  );

  return res.rows;
}

module.exports = {
getStudentCourseGrades,
computeStudentCompetenciesFromDb,
saveStudentRcueResults,
updateJuryDecision,
lockGradeComponent,
getStudentSummary,
getAuditLogs,
};





