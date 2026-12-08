const { pool } = require('../config/db');

async function listCompetencies() {
  const result = await pool.query(
    `SELECT id, code, title_en, title_fr, sort_order, is_active
     FROM competencies
     WHERE is_active = TRUE
     ORDER BY sort_order ASC, id ASC`
  );
  return result.rows;
}

function classifyScore(score) {
  if (score === null || score === undefined || Number.isNaN(Number(score))) {
    return { code: null, decision: null, isAcquired: false, isBelow8: false };
  }
  const num = Number(score);
  if (num >= 10) {
    return { code: 'ACQ', decision: 'ACQUIRED', isAcquired: true, isBelow8: false };
  }
  if (num >= 8) {
    return { code: 'ATT', decision: 'DEFERRED (compensable)', isAcquired: false, isBelow8: false };
  }
  return { code: 'ATT and below 8', decision: 'DEFERRED <8', isAcquired: false, isBelow8: true };
}

function evaluateStudentCompetencies(items = []) {
  const evaluated = items.map((item) => {
    const s1 = item.s1_score !== undefined && item.s1_score !== null ? Number(item.s1_score) : null;
    const s2 = item.s2_score !== undefined && item.s2_score !== null ? Number(item.s2_score) : null;

    const s1Eval = classifyScore(s1);
    const s2Eval = classifyScore(s2);

    const hasBoth = s1 !== null && s2 !== null;
    const rcueAverage = hasBoth ? Number(((s1 + s2) / 2).toFixed(3)) : null;
    const rcueEval = hasBoth ? classifyScore(rcueAverage) : classifyScore(null);

    return {
      competency_code: item.competency_code,
      s1_score: s1,
      s1_code: s1Eval.code,
      s2_score: s2,
      s2_code: s2Eval.code,
      rcue_average: rcueAverage,
      rcue_code: rcueEval.code,
      competency_decision: hasBoth ? rcueEval.decision : null,
      rcue_acquired: rcueEval.isAcquired,
      rcue_below_8: rcueEval.isBelow8,
    };
  });

  const rcueAcquiredCount = evaluated.filter((x) => x.rcue_acquired).length;
  const rcueBelow8Count = evaluated.filter((x) => x.rcue_below_8).length;
  const nonAcquired = evaluated
    .filter((x) => x.rcue_average !== null && !x.rcue_acquired)
    .map((x) => x.competency_code);

  const yearAcquired = evaluated.length > 0 && rcueAcquiredCount === evaluated.length;

  return {
    competencies: evaluated,
    summary: {
      total_competencies: evaluated.length,
      rcue_acquired_count: rcueAcquiredCount,
      rcue_below_8_count: rcueBelow8Count,
      non_acquired_competencies: nonAcquired,
      system_year_decision: yearAcquired
        ? 'YEAR ACQUIRED - Progression to next year'
        : 'YEAR NOT ACQUIRED - Jury / RCUE review required',
    },
  };
}

module.exports = { listCompetencies, classifyScore, evaluateStudentCompetencies };
