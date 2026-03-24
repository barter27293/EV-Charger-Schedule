const express = require('express');
const router = express.Router();
const db = require('../db');

router.get('/', (req, res) => {
  const rows = db.prepare('SELECT * FROM chargers WHERE active = 1 ORDER BY id').all();
  res.json(rows);
});

router.post('/', (req, res) => {
  const { name, description } = req.body;
  if (!name || !name.trim()) return res.status(400).json({ error: 'Name is required' });
  const result = db.prepare('INSERT INTO chargers (name, description) VALUES (?, ?)').run(name.trim(), description || null);
  const row = db.prepare('SELECT * FROM chargers WHERE id = ?').get(result.lastInsertRowid);
  res.status(201).json(row);
});

router.put('/:id', (req, res) => {
  const { name, description } = req.body;
  if (!name || !name.trim()) return res.status(400).json({ error: 'Name is required' });
  const result = db.prepare('UPDATE chargers SET name = ?, description = ? WHERE id = ? AND active = 1').run(name.trim(), description || null, req.params.id);
  if (result.changes === 0) return res.status(404).json({ error: 'Charger not found' });
  const row = db.prepare('SELECT * FROM chargers WHERE id = ?').get(req.params.id);
  res.json(row);
});

router.delete('/:id', (req, res) => {
  const result = db.prepare('UPDATE chargers SET active = 0 WHERE id = ? AND active = 1').run(req.params.id);
  if (result.changes === 0) return res.status(404).json({ error: 'Charger not found' });
  res.json({ success: true });
});

module.exports = router;
