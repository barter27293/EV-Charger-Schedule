const express = require('express');
const router = express.Router();
const db = require('../db');

router.get('/', (req, res) => {
  const rows = db.prepare('SELECT * FROM config').all();
  const config = {};
  for (const row of rows) config[row.key] = row.value;
  res.json(config);
});

router.put('/', (req, res) => {
  const allowed = ['working_hours_start', 'working_hours_end', 'working_days', 'booking_horizon_weeks'];
  const upsert = db.prepare('INSERT INTO config (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value');
  const updates = db.transaction((data) => {
    for (const key of allowed) {
      if (key in data) upsert.run(key, String(data[key]));
    }
  });
  updates(req.body);
  const rows = db.prepare('SELECT * FROM config').all();
  const config = {};
  for (const row of rows) config[row.key] = row.value;
  res.json(config);
});

module.exports = router;
