const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');

const dataDir = path.join(__dirname, '..', 'data');
if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });

const db = new Database(path.join(dataDir, 'db.sqlite'));

db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
  CREATE TABLE IF NOT EXISTS chargers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    description TEXT,
    active INTEGER DEFAULT 1
  );

  CREATE TABLE IF NOT EXISTS employees (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    active INTEGER DEFAULT 1
  );

  CREATE TABLE IF NOT EXISTS bookings (
    id TEXT PRIMARY KEY,
    charger_id INTEGER REFERENCES chargers(id),
    date TEXT,
    hour INTEGER,
    employee_name TEXT,
    created_at TEXT,
    UNIQUE(charger_id, date, hour)
  );

  CREATE TABLE IF NOT EXISTS config (
    key TEXT PRIMARY KEY,
    value TEXT
  );
`);

// Seed if empty
const chargerCount = db.prepare('SELECT COUNT(*) as n FROM chargers').get().n;
if (chargerCount === 0) {
  const insertCharger = db.prepare('INSERT INTO chargers (name) VALUES (?)');
  for (let i = 1; i <= 4; i++) insertCharger.run(`Charger ${i}`);

  const insertEmployee = db.prepare('INSERT INTO employees (name) VALUES (?)');
  const names = ['Alice', 'Bob', 'Carol', 'Dave', 'Eve', 'Frank', 'Grace', 'Heidi'];
  for (const name of names) insertEmployee.run(name);

  const insertConfig = db.prepare('INSERT OR IGNORE INTO config (key, value) VALUES (?, ?)');
  insertConfig.run('working_hours_start', '7');
  insertConfig.run('working_hours_end', '18');
  insertConfig.run('working_days', '1-5');
  insertConfig.run('booking_horizon_weeks', '4');
}

// Ensure config defaults exist even if DB was previously created without them
const insertConfigIgnore = db.prepare('INSERT OR IGNORE INTO config (key, value) VALUES (?, ?)');
insertConfigIgnore.run('working_hours_start', '7');
insertConfigIgnore.run('working_hours_end', '18');
insertConfigIgnore.run('working_days', '1-5');
insertConfigIgnore.run('booking_horizon_weeks', '4');

module.exports = db;
