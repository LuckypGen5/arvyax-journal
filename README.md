# ArvyaX — AI-Assisted Nature Journal System

A full-stack journaling app for nature immersion sessions. Users write entries after forest, ocean, or mountain sessions. The system uses Claude (Anthropic) to analyze emotions, surface insights, and stream results in real time.

---

## Features

- **Journal Entry API** — Create and retrieve entries per user
- **LLM Emotion Analysis** — Real Claude API call returning emotion, keywords, summary
- **Insights API** — Aggregated stats: top emotion, favourite ambience, keyword trends
- **Streaming Analysis** — Server-Sent Events streaming for real-time LLM output
- **Analysis Caching** — SHA-256 hash cache in SQLite to avoid duplicate LLM calls
- **Rate Limiting** — Per-IP limits on all routes; stricter limit on `/analyze`
- **Docker** — Full docker-compose setup for one-command deployment

---

## Tech Stack

| Layer    | Technology                        |
|----------|-----------------------------------|
| Backend  | Node.js + Express                 |
| LLM      | Anthropic Claude (`claude-sonnet-4-20250514`) |
| Database | SQLite (via `better-sqlite3`)     |
| Frontend | React + Vite                      |
| Docker   | docker-compose with nginx reverse proxy |

---

## Quick Start

### 1. Clone & configure

```bash
git clone <repo-url>
cd arvyax-journal
cp .env.example .env
# Edit .env and add your ANTHROPIC_API_KEY
```

### 2. Run with Docker (recommended)

```bash
docker-compose up --build
```

- Frontend: http://localhost:5173
- Backend API: http://localhost:3001

### 3. Run locally (without Docker)

**Backend:**
```bash
cd backend
cp .env.example .env
# Add your ANTHROPIC_API_KEY to .env
npm install
npm run dev
```

**Frontend:**
```bash
cd frontend
npm install
npm run dev
```

---

## API Reference

### POST `/api/journal`
Create a new journal entry.

**Request:**
```json
{
  "userId": "user_abc123",
  "ambience": "forest",
  "text": "I felt calm today after listening to the rain."
}
```
**Response:** `201 Created` — the saved entry object.

---

### GET `/api/journal/:userId`
Fetch all entries for a user.

**Query params:** `limit` (default 50), `offset` (default 0)

**Response:**
```json
{
  "entries": [...],
  "total": 12,
  "limit": 50,
  "offset": 0
}
```

---

### POST `/api/journal/analyze`
Analyze any text using the LLM.

**Request:**
```json
{ "text": "I felt calm today after listening to the rain." }
```

**Response:**
```json
{
  "emotion": "calm",
  "keywords": ["rain", "nature", "peace"],
  "summary": "User experienced relaxation during the forest session",
  "cached": false
}
```

Add `"stream": true` to receive a Server-Sent Events stream.

---

### POST `/api/journal/:id/analyze`
Analyze a specific entry and persist results to the database.

---

### GET `/api/journal/insights/:userId`
Return aggregated insights for a user.

**Response:**
```json
{
  "totalEntries": 8,
  "topEmotion": "calm",
  "mostUsedAmbience": "forest",
  "recentKeywords": ["focus", "nature", "rain"],
  "emotionTrend": [...]
}
```

---

## Environment Variables

| Variable         | Description                          | Required |
|------------------|--------------------------------------|----------|
| `ANTHROPIC_API_KEY` | Your Anthropic API key            | ✅ Yes   |
| `PORT`           | Backend port (default: `3001`)       | No       |
| `FRONTEND_URL`   | Allowed CORS origin                  | No       |

---

## Project Structure

```
arvyax-journal/
├── backend/
│   ├── server.js        # Express app + rate limiting
│   ├── routes.js        # All /api/journal endpoints
│   ├── db.js            # SQLite schema + connection
│   ├── llm.js           # Claude API + streaming + cache
│   ├── Dockerfile
│   └── package.json
├── frontend/
│   ├── src/
│   │   ├── App.jsx      # Main UI (Write / Entries / Insights / Analyze)
│   │   ├── App.css      # Nature dark theme
│   │   └── api.js       # Fetch wrappers + stream reader
│   ├── Dockerfile
│   ├── nginx.conf
│   └── package.json
├── docker-compose.yml
├── README.md
└── ARCHITECTURE.md
```
