require('dotenv').config();
const express = require('express');
const session = require('express-session');
const SQLiteStore = require('connect-sqlite3')(session);
const Database = require('better-sqlite3');
const bcrypt = require('bcryptjs');
const path = require('path');
const fs = require('fs');

const app = express();
const PORT = process.env.PORT || 3000;

// Ensure data directory exists
const dataDir = path.join(__dirname, 'data');
if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir);

// Database setup
const db = new Database(path.join(dataDir, 'pips.db'));

db.exec(`
  CREATE TABLE IF NOT EXISTS pips (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    bpo TEXT NOT NULL,
    start_date TEXT NOT NULL,
    end_date TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'Active',
    expected_outcome TEXT NOT NULL,
    reason TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS headcount (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    bpo TEXT NOT NULL UNIQUE,
    total INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  INSERT OR IGNORE INTO headcount (bpo, total) VALUES ('BPO 1', 0);
  INSERT OR IGNORE INTO headcount (bpo, total) VALUES ('BPO 2', 0);
`);

// Hash passwords once at startup
const EDITOR_HASH = bcrypt.hashSync(process.env.EDITOR_PASSWORD || 'PIPeditor2024!', 10);
const VIEWER_HASH = bcrypt.hashSync(process.env.VIEWER_PASSWORD || 'PIPview2024!', 10);

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));

app.use(session({
  store: new SQLiteStore({ db: 'sessions.db', dir: dataDir }),
  secret: process.env.SESSION_SECRET || 'fallback-secret',
  resave: false,
  saveUninitialized: false,
  cookie: { maxAge: 8 * 60 * 60 * 1000 } // 8 hours
}));

// Auth middleware
function requireAuth(req, res, next) {
  if (req.session && req.session.role) return next();
  res.status(401).json({ error: 'Not authenticated' });
}

function requireEditor(req, res, next) {
  if (req.session && req.session.role === 'editor') return next();
  res.status(403).json({ error: 'Editor access required' });
}

// ── Auth routes ──────────────────────────────────────────────────────────────

app.post('/api/login', (req, res) => {
  const { password } = req.body;
  if (!password) return res.status(400).json({ error: 'Password required' });

  if (bcrypt.compareSync(password, EDITOR_HASH)) {
    req.session.role = 'editor';
    return res.json({ role: 'editor' });
  }
  if (bcrypt.compareSync(password, VIEWER_HASH)) {
    req.session.role = 'viewer';
    return res.json({ role: 'viewer' });
  }
  res.status(401).json({ error: 'Incorrect password' });
});

app.post('/api/logout', (req, res) => {
  req.session.destroy(() => res.json({ ok: true }));
});

app.get('/api/session', (req, res) => {
  res.json({ role: req.session.role || null });
});

// ── PIP routes ───────────────────────────────────────────────────────────────

app.get('/api/pips', requireAuth, (req, res) => {
  const pips = db.prepare('SELECT * FROM pips ORDER BY start_date DESC').all();
  res.json(pips);
});

app.post('/api/pips', requireEditor, (req, res) => {
  const { name, bpo, start_date, end_date, status, expected_outcome, reason } = req.body;
  if (!name || !bpo || !start_date || !end_date || !status || !expected_outcome || !reason) {
    return res.status(400).json({ error: 'All fields are required' });
  }
  const stmt = db.prepare(`
    INSERT INTO pips (name, bpo, start_date, end_date, status, expected_outcome, reason)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  const result = stmt.run(name, bpo, start_date, end_date, status, expected_outcome, reason);
  const pip = db.prepare('SELECT * FROM pips WHERE id = ?').get(result.lastInsertRowid);
  res.status(201).json(pip);
});

app.put('/api/pips/:id', requireEditor, (req, res) => {
  const { name, bpo, start_date, end_date, status, expected_outcome, reason } = req.body;
  if (!name || !bpo || !start_date || !end_date || !status || !expected_outcome || !reason) {
    return res.status(400).json({ error: 'All fields are required' });
  }
  db.prepare(`
    UPDATE pips SET name=?, bpo=?, start_date=?, end_date=?, status=?, expected_outcome=?, reason=?,
    updated_at=datetime('now') WHERE id=?
  `).run(name, bpo, start_date, end_date, status, expected_outcome, reason, req.params.id);
  const pip = db.prepare('SELECT * FROM pips WHERE id = ?').get(req.params.id);
  if (!pip) return res.status(404).json({ error: 'PIP not found' });
  res.json(pip);
});

app.delete('/api/pips/:id', requireEditor, (req, res) => {
  const result = db.prepare('DELETE FROM pips WHERE id = ?').run(req.params.id);
  if (result.changes === 0) return res.status(404).json({ error: 'PIP not found' });
  res.json({ ok: true });
});

// ── Headcount routes ─────────────────────────────────────────────────────────

app.get('/api/headcount', requireAuth, (req, res) => {
  const rows = db.prepare('SELECT * FROM headcount ORDER BY bpo').all();
  res.json(rows);
});

app.put('/api/headcount/:bpo', requireEditor, (req, res) => {
  const { total } = req.body;
  if (total == null || isNaN(total) || total < 0) {
    return res.status(400).json({ error: 'Valid total required' });
  }
  db.prepare(`
    UPDATE headcount SET total=?, updated_at=datetime('now') WHERE bpo=?
  `).run(Math.floor(total), req.params.bpo);
  res.json({ ok: true });
});

// ── Stats route ──────────────────────────────────────────────────────────────

app.get('/api/stats', requireAuth, (req, res) => {
  const headcount = db.prepare('SELECT * FROM headcount ORDER BY bpo').all();
  const totalHeadcount = headcount.reduce((s, r) => s + r.total, 0);

  const statusCounts = db.prepare(`
    SELECT status, COUNT(*) as count FROM pips GROUP BY status
  `).all();

  const bpoCounts = db.prepare(`
    SELECT bpo, COUNT(*) as count FROM pips WHERE status='Active' GROUP BY bpo
  `).all();

  const activePips = db.prepare(`
    SELECT COUNT(*) as count FROM pips WHERE status='Active'
  `).get().count;

  res.json({ headcount, totalHeadcount, statusCounts, bpoCounts, activePips });
});

app.listen(PORT, () => {
  console.log(`PIP Tracker running on http://localhost:${PORT}`);
  console.log(`Editor password: set in .env as EDITOR_PASSWORD`);
  console.log(`Viewer password: set in .env as VIEWER_PASSWORD`);
});
