const express = require('express');
const {
  getStudentCourseGrades,
  computeStudentCompetenciesFromDb,
  saveStudentRcueResults,
  updateJuryDecision,
  lockGradeComponent,
  getStudentSummary,
  getAuditLogs,
} = require('../services/gradesAndRcueService');

const router = express.Router();

router.get('/student/:studentId', async (req, res) => {
  try {
    const studentId = Number(req.params.studentId);
    if (!Number.isInteger(studentId) || studentId <= 0) {
      return res.status(400).json({ status: 'error', message: 'Invalid studentId' });
    }
    const offeringId = req.query.offeringId ? Number(req.query.offeringId) : null;
    const rows = await getStudentCourseGrades(studentId, offeringId);
    return res.json({ student_profile_id: studentId, count: rows.length, grades: rows });
  } catch (err) {
    console.error('Failed to fetch student grades:', err.message);
    return res.status(500).json({ status: 'error', message: 'Failed to load student grades' });
  }
});

router.get('/student/:studentId/rcue', async (req, res) => {
  try {
    const studentId = Number(req.params.studentId);
    if (!Number.isInteger(studentId) || studentId <= 0) {
      return res.status(400).json({ status: 'error', message: 'Invalid studentId' });
    }
    const yearLabel = String(req.query.year || '2026-2027');
    const result = await computeStudentCompetenciesFromDb(studentId, yearLabel);
    return res.json({ status: 'ok', ...result });
  } catch (err) {
    console.error('Failed to compute RCUE:', err.message);
    const code = err.statusCode || 500;
    return res.status(code).json({ status: 'error', message: err.message || 'Failed to compute RCUE results' });
  }
});

router.post('/student/:studentId/rcue/save', async (req, res) => {
  try {
    const studentId = Number(req.params.studentId);
    if (!Number.isInteger(studentId) || studentId <= 0) {
      return res.status(400).json({ status: 'error', message: 'Invalid studentId' });
    }
    const yearLabel = String(req.body?.year || req.query.year || '2026-2027');
    const actorUserId = req.body?.actor_user_id ?? null;
    const saved = await saveStudentRcueResults(studentId, yearLabel, actorUserId);
    return res.json({ status: 'ok', ...saved });
  } catch (err) {
    const code = err.statusCode || 500;
    return res.status(code).json({ status: 'status' in err ? err.status : 'error', message: err.message });
  }
});

router.patch('/year-decisions/:decisionId/jury', async (req, res) => {
  try {
    const decisionId = Number(req.params.decisionId);
    if (!Number.isInteger(decisionId) || decisionId <= 0) {
      return res.status(400).json({ status: 'error', message: 'Invalid decisionId' });
    }
    const updated = await updateJuryDecision(decisionId, req.body || {});
    return res.json({ status: 'ok', decision: updated });
  } catch (err) {
    const code = err.statusCode || 500;
    return res.status(code).json({ status: 'error', message: err.message });
  }
});

router.patch('/components/:componentId/lock', async (req, res) => {
  try {
    const componentId = Number(req.params.componentId);
    if (!Number.isInteger(componentId) || componentId <= 0) {
      return res.status(400).json({ status: 'error', message: 'Invalid componentId' });
    }
    const actorUserId = req.body?.actor_user_id ?? null;
    const component = await lockGradeComponent(componentId, actorUserId);
    return res.json({ status: 'ok', component });
  } catch (err) {
    const code = err.statusCode || 500;
    return res.status(code).json({ status: 'error', message: err.message });
  }
});

router.get('/student/:studentId/summary', async (req, res) => {
  try {
    const summary = await getStudentSummary(req.params.studentId);
    return res.json({ status: 'ok', ...summary });
  } catch (err) {
    const code = err.statusCode || (err.message === 'Invalid studentId' ? 400 : 500);
    return res.status(code).json({ status: 'error', message: err.message });
  }
});

router.get('/audit-logs', async (req, res) => {
  try {
    const logs = await getAuditLogs({
      entityTable: req.query.entity_table,
      entityId: req.query.entity_id,
      limit: req.query.limit,
    });
    return res.json({ status: 'ok', count: logs.length, logs });
  } catch (err) {
    return res.status(500).json({ status: 'error', message: err.message });
  }
});

module.exports = router;


