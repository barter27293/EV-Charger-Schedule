const express = require('express');
const router = express.Router();
const db = require('../db');
const { v4: uuidv4 } = require('uuid');

// Parse ISO week string "YYYY-WW" and return array of date strings [Mon..Sun]
function weekDates(weekStr) {
  const [year, week] = weekStr.split('-').map(Number);
  // Jan 4 is always in week 1
  const jan4 = new Date(Date.UTC(year, 0, 4));
  const dayOfWeek = jan4.getUTCDay() || 7; // Mon=1..Sun=7
  const monday = new Date(jan4);
  monday.setUTCDate(jan4.getUTCDate() - (dayOfWeek - 1) + (week - 1) * 7);
  const dates = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date(monday);
    d.setUTCDate(monday.getUTCDate() + i);
    dates.push(d.toISOString().slice(0, 10));
  }
  return dates;
}

router.get('/', (req, res) => {
  const { week } = req.query;
  if (!week || !/^\d{4}-\d{1,2}$/.test(week)) {
    return res.status(400).json({ error: 'week param required (YYYY-WW)' });
  }
  const dates = weekDates(week);
  const placeholders = dates.map(() => '?').join(',');
  const rows = db.prepare(`SELECT * FROM bookings WHERE date IN (${placeholders})`).all(...dates);
  res.json(rows);
});

router.post('/', (req, res) => {
  const { charger_id, date, hour, employee_name } = req.body;
  if (!charger_id || !date || hour == null || !employee_name) {
    return res.status(400).json({ error: 'charger_id, date, hour, employee_name are required' });
  }

  // Validate not in the past
  const slotDate = new Date(`${date}T${String(hour).padStart(2, '0')}:00:00Z`);
  // Use local midnight comparison: slot is past if date+hour < now
  const now = new Date();
  const nowUTC = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours());
  if (slotDate.getTime() < nowUTC) {
    return res.status(400).json({ error: 'Cannot book a slot in the past' });
  }

  // Validate booking horizon
  const config = db.prepare('SELECT * FROM config').all();
  const cfg = {};
  for (const row of config) cfg[row.key] = row.value;
  const horizonWeeks = parseInt(cfg.booking_horizon_weeks || '4');
  const maxDate = new Date();
  maxDate.setDate(maxDate.getDate() + horizonWeeks * 7);
  if (slotDate > maxDate) {
    return res.status(400).json({ error: `Cannot book more than ${horizonWeeks} weeks ahead` });
  }

  try {
    const id = uuidv4();
    const created_at = new Date().toISOString();
    db.prepare('INSERT INTO bookings (id, charger_id, date, hour, employee_name, created_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(id, charger_id, date, hour, employee_name, created_at);
    const row = db.prepare('SELECT * FROM bookings WHERE id = ?').get(id);
    res.status(201).json(row);
  } catch (err) {
    if (err.code === 'SQLITE_CONSTRAINT_UNIQUE') {
      return res.status(409).json({ error: 'Slot just taken — please choose another.' });
    }
    throw err;
  }
});

router.delete('/:id', (req, res) => {
  const result = db.prepare('DELETE FROM bookings WHERE id = ?').run(req.params.id);
  if (result.changes === 0) return res.status(404).json({ error: 'Booking not found' });
  res.json({ success: true });
});

module.exports = router;
