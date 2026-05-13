# PIP Tracker — Deployment Guide

## Quick Start (Local)

```bash
npm install
cp .env.example .env
# Edit .env and set your passwords
node server.js
# Open http://localhost:3000
```

## Passwords

Two passwords exist — share them only with the right people:

| Password | Who gets it | Access |
|---|---|---|
| `EDITOR_PASSWORD` | BPO managers | Add, edit, delete PIPs + update headcount |
| `VIEWER_PASSWORD` | Senior leadership | Read-only view of all PIPs and stats |

Change both passwords in your `.env` file before deploying.

## Deploy to Render (free tier)

1. Push this repo to GitHub
2. Go to [render.com](https://render.com) → New → Web Service
3. Connect your repo
4. Set **Build Command**: `npm install`
5. Set **Start Command**: `node server.js`
6. Add Environment Variables:
   - `EDITOR_PASSWORD` — your chosen editor password
   - `VIEWER_PASSWORD` — your chosen viewer password
   - `SESSION_SECRET` — a long random string
7. Add a **Disk** (mount path `/app/data`, 1 GB) so the SQLite database persists

## Deploy to Railway

1. Push repo to GitHub
2. New project → Deploy from GitHub repo
3. Add the same environment variables above
4. Railway auto-detects Node.js — no extra config needed
5. Add a volume mounted at `/app/data` for database persistence

## Environment Variables

| Variable | Description | Default |
|---|---|---|
| `EDITOR_PASSWORD` | Password for BPO editors | `PIPeditor2024!` |
| `VIEWER_PASSWORD` | Password for leadership viewers | `PIPview2024!` |
| `SESSION_SECRET` | Session signing secret | insecure default |
| `PORT` | Server port | `3000` |

**Change all three before deploying to production.**
