# EV Charger Scheduler

A lightweight self-service web app for scheduling hourly EV charging slots across multiple chargers for a small team. No admin role required — everything including configuration is fully self-service.

## Features

- **Weekly schedule grid** — view all chargers side by side, navigate weeks with prev/next arrows
- **Drag to book** — click and drag across multiple hour slots to book a range in one action
- **Resize bookings** — drag the top or bottom grip handle on your booking to shrink or extend it
- **Self-service config** — add/remove chargers and employees, adjust working hours and booking horizon, all from the `/config` page
- **Conflict protection** — unique constraint on the database level returns a friendly message if two people try to grab the same slot simultaneously
- **No login required** — identity is picked on first visit from the employee list and stored in `localStorage`

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Frontend | Vanilla JS + [Alpine.js](https://alpinejs.dev/) (no build step) |
| Styling | [Tailwind CSS](https://tailwindcss.com/) via CDN |
| Backend | [Node.js](https://nodejs.org/) + [Express](https://expressjs.com/) |
| Database | SQLite via [better-sqlite3](https://github.com/WiseLibs/better-sqlite3) |

## Getting Started

### Prerequisites

- Node.js 18 or later

### Install and run

```bash
git clone <repo-url>
cd ev-charger
npm install
npm start
```

The app will be available at **http://localhost:3000**.

For development with auto-restart on file changes:

```bash
npm run dev
```

### First run

On first start the database is seeded automatically with:

- 4 chargers: Charger 1 – Charger 4
- 8 employees: Alice, Bob, Carol, Dave, Eve, Frank, Grace, Heidi
- Default config: working hours 7am–6pm, Mon–Fri, 4-week booking horizon

All of this can be changed at any time from the `/config` page.

## Project Structure

```
ev-charger/
├── server/
│   ├── index.js          # Express entry point
│   ├── db.js             # SQLite setup, schema, and seed data
│   └── routes/
│       ├── bookings.js   # Booking CRUD
│       ├── chargers.js   # Charger CRUD
│       ├── employees.js  # Employee CRUD
│       └── config.js     # Schedule configuration
├── public/
│   ├── index.html        # Weekly schedule grid
│   ├── config.html       # Config management page
│   └── app.js            # Alpine.js frontend logic
├── data/
│   └── db.sqlite         # Auto-created on first run
└── package.json
```

## Usage

### Booking a slot

1. Open the app and select your name when prompted (saved to `localStorage`)
2. Navigate to the desired week using the arrows or **Today** button
3. Click a single empty slot to book it, or **click and drag** across multiple slots to book a range
4. Confirm in the modal — the slot(s) are yours

### Resizing a booking

Hover over one of your existing bookings to reveal the grip handles at the top and bottom edges. Drag either handle to extend or shrink the booking to the desired hours. Conflicting slots will be rejected.

### Cancelling a booking

Click the body of any of your existing bookings and confirm cancellation in the modal. Multi-hour bookings are cancelled as a whole block.

### Configuration (`/config`)

| Setting | Description |
|---------|-------------|
| Working hours start/end | The range of hours shown in the grid (24h, e.g. 7 = 7am) |
| Working days | Day range as `1-5` (Mon–Fri), `1-6` (Mon–Sat), etc. |
| Booking horizon | How many weeks ahead bookings are allowed |
| Chargers | Add, rename, or remove chargers |
| Employees | Add, rename, or remove employees from the name picker |

Deleting a charger or employee is a soft-delete — existing bookings are retained.

## API Reference

### Bookings

| Method | Route | Description |
|--------|-------|-------------|
| `GET` | `/api/bookings?week=YYYY-WW` | All bookings for an ISO week |
| `POST` | `/api/bookings` | Create a booking |
| `DELETE` | `/api/bookings/:id` | Cancel a booking |

**POST `/api/bookings` body:**
```json
{
  "charger_id": 1,
  "date": "2026-03-25",
  "hour": 9,
  "employee_name": "Alice"
}
```

Returns `409` with `"Slot just taken — please choose another."` on a race condition conflict.

### Chargers

| Method | Route | Description |
|--------|-------|-------------|
| `GET` | `/api/chargers` | List active chargers |
| `POST` | `/api/chargers` | Add a charger |
| `PUT` | `/api/chargers/:id` | Update a charger |
| `DELETE` | `/api/chargers/:id` | Soft-delete a charger |

### Employees

| Method | Route | Description |
|--------|-------|-------------|
| `GET` | `/api/employees` | List active employees |
| `POST` | `/api/employees` | Add an employee |
| `PUT` | `/api/employees/:id` | Update an employee |
| `DELETE` | `/api/employees/:id` | Soft-delete an employee |

### Config

| Method | Route | Description |
|--------|-------|-------------|
| `GET` | `/api/config` | Get all config values |
| `PUT` | `/api/config` | Update config values |

## Database Schema

```sql
CREATE TABLE chargers (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  name        TEXT NOT NULL,
  description TEXT,
  active      INTEGER DEFAULT 1
);

CREATE TABLE employees (
  id     INTEGER PRIMARY KEY AUTOINCREMENT,
  name   TEXT NOT NULL,
  active INTEGER DEFAULT 1
);

CREATE TABLE bookings (
  id            TEXT PRIMARY KEY,       -- UUID
  charger_id    INTEGER REFERENCES chargers(id),
  date          TEXT,                   -- YYYY-MM-DD
  hour          INTEGER,                -- 0–23
  employee_name TEXT,                   -- snapshot, not a FK
  created_at    TEXT,
  UNIQUE(charger_id, date, hour)
);

CREATE TABLE config (
  key   TEXT PRIMARY KEY,
  value TEXT
);
```

## Deployment

The app requires no environment secrets and uses a single SQLite file, making it straightforward to self-host.

### With PM2 on a Linux VPS

```bash
npm install -g pm2
pm2 start server/index.js --name ev-charger
pm2 save
pm2 startup
```

To run on a different port:

```bash
PORT=8080 pm2 start server/index.js --name ev-charger
```

### Nginx reverse proxy (HTTPS via Let's Encrypt)

```nginx
server {
    listen 443 ssl;
    server_name your-domain.com;

    ssl_certificate     /etc/letsencrypt/live/your-domain.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/your-domain.com/privkey.pem;

    location / {
        proxy_pass http://localhost:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
    }
}
```

### Data persistence

The SQLite database is stored at `./data/db.sqlite`. Back this file up regularly — it contains all bookings, charger definitions, and employee names.

## Notes

- **No authentication** — this app is designed for a trusted internal network. Do not expose it publicly without adding auth.
- **Past slots** are greyed out client-side and blocked server-side; no cleanup job is needed.
- **Concurrent booking conflicts** are handled at the database level via a `UNIQUE` constraint, so the last writer gets a friendly error rather than a silent duplicate.
