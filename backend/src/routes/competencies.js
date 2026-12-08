const express = require('express');
const { listCompetencies, evaluateStudentCompetencies } = require('../services/competenciesService');

const router = express.Router();

router.get('/', async (req, res) => {
  try {
    const data = await listCompetencies();
    res.json({ count: data.length, competencies: data });
  } catch (err) {
    console.error('Failed to fetch competencies:', err.message);
    res.status(500).json({ status: 'error', message: 'Failed to load competencies' });
  }
});

router.post('/evaluate', (req, res) => {
  try {
    const { items } = req.body || {};
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ status: 'error', message: 'items array is required' });
    }
    const result = evaluateStudentCompetencies(items);
    res.json(result);
  } catch (err) {
    console.error('Evaluation error:', err.message);
    res.status(400).json({ status: 'error', message: 'Invalid evaluation payload' });
  }
});

module.exports = router;
