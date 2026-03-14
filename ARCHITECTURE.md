# Architecture — ArvyaX Journal System

## System Overview

```
┌─────────────────────────────────────────────────────────────┐
│                        Client (React)                        │
│  Write Entry │ View Entries │ Insights Dashboard │ Analyze  │
└──────────────────────────┬──────────────────────────────────┘
                           │ HTTP / SSE
┌──────────────────────────▼──────────────────────────────────┐
│                   Express API (Node.js)                      │
│  Rate Limiter → Routes → Validation → DB → LLM Service      │
└──────────────┬───────────────────────┬──────────────────────┘
               │                       │
    ┌──────────▼──────┐     ┌──────────▼──────────┐
    │  SQLite (local) │     │  Anthropic Claude    │
    │  journal_entries│     │  claude-sonnet-4     │
    │  analysis_cache │     │  (LLM emotion model) │
    └─────────────────┘     └─────────────────────┘
```

---

## 1. How would you scale this to 100,000 users?

### Database
Replace SQLite with **PostgreSQL** (managed — AWS RDS, Supabase, or Neon).

- Add indexes on `user_id`, `created_at`, and `emotion` for fast queries.
- Partition the `journal_entries` table by `user_id` range or hash as data grows.
- For read-heavy insight queries, add a **read replica**.

### API Layer
- **Horizontally scale** the Express service behind a load balancer (AWS ALB or nginx upstream).
- Run multiple Node.js instances — the app is stateless, so no changes needed.
- Containerize with Docker + deploy to **ECS Fargate** or **Kubernetes** (EKS/GKE) for auto-scaling.

### LLM Calls
- Move analysis to an **async job queue** (BullMQ + Redis). The POST `/analyze` endpoint enqueues a job and returns a job ID. The client polls or uses WebSocket to receive results.
- This prevents HTTP timeouts on slow LLM responses and decouples throughput from request concurrency.

### Caching
- Move the analysis cache from SQLite to **Redis** (ElastiCache or Upstash) for shared, low-latency access across all API instances.

### CDN & Frontend
- Deploy the React build to **S3 + CloudFront** or **Vercel** for global edge delivery.

### Estimated architecture at 100k users:

```
CloudFront (static) → S3 (React build)
           ↓ API requests
      AWS ALB (load balancer)
       ↙          ↘
  Express Pod   Express Pod    (auto-scaled, ECS Fargate)
       ↓               ↓
    Redis Cache    Redis Cache  (shared, ElastiCache)
       ↓               ↓
  PostgreSQL (RDS Primary + Read Replica)
       ↓
  BullMQ Workers → Anthropic API
```

---

## 2. How would you reduce LLM cost?

### a) Cache aggressively (already implemented)
Every analysis request is hashed (SHA-256) before hitting the LLM. Identical or repeated texts return instantly from cache, costing $0.

### b) Batch analysis
Instead of analyzing each entry on save, batch multiple entries together in a single LLM call using structured output:
```json
{ "entries": ["text1", "text2", "text3"] }
```
One API call for N entries instead of N calls.

### c) Use a smaller model for simple entries
Route short, simple entries (< 50 words) to `claude-haiku` which is ~10x cheaper than Sonnet. Reserve Sonnet for longer or more nuanced entries.

### d) Truncate input
Cap entry text at ~500 tokens before sending to the LLM. Most emotion signals appear in the first 300–400 tokens; the marginal gain from longer input is minimal.

### e) Lazy analysis
Don't analyze on write — only analyze when the user explicitly requests it (already implemented via the "Analyze" button). This avoids paying for entries users never care about analyzing.

### f) Rate-limit per user
Enforce a daily analysis quota per user (e.g., 20 analyses/day). This prevents abuse without degrading normal usage.

---

## 3. How would you cache repeated analysis?

### Current implementation (SQLite cache)
- On every `/analyze` call, compute `SHA-256(text.trim().toLowerCase())`
- Query `analysis_cache` table for that hash
- On hit: return cached result immediately, `cached: true`
- On miss: call LLM, store result, return with `cached: false`

### Production upgrade: Redis

```js
// Pseudo-code
const key = `analysis:${sha256(text)}`
const cached = await redis.get(key)
if (cached) return { ...JSON.parse(cached), cached: true }

const result = await callLLM(text)
await redis.setex(key, 60 * 60 * 24 * 30, JSON.stringify(result)) // 30 day TTL
return { ...result, cached: false }
```

### Semantic caching (advanced)
For near-duplicate texts that hash differently, use **embedding similarity**:
1. Embed the input text using a cheap embedding model
2. Query a vector store (pgvector or Pinecone) for entries with cosine similarity > 0.95
3. If found, return that cached analysis instead of calling the LLM

This catches paraphrased duplicates that byte-level hashing misses.

### CDN-level caching
For the `/insights/:userId` endpoint, cache responses at the CDN edge with a short TTL (60 seconds). Insights don't need to be real-time.

---

## 4. How would you protect sensitive journal data?

Journal entries are personal and often emotionally sensitive. A multi-layer approach is needed:

### a) Encryption at rest
- Enable **transparent database encryption** (TDE) in PostgreSQL (pgcrypto) or use AWS RDS with encryption enabled.
- Encrypt the `text`, `summary`, and `keywords` columns at the application layer using AES-256 before storing — so even a DB admin can't read entries.

```js
// Application-layer encryption
const encrypted = aes256.encrypt(SECRET_KEY, entry.text)
db.insert({ ...entry, text: encrypted })
```

### b) Encryption in transit
- Enforce HTTPS/TLS 1.3 everywhere — API, frontend, and between services.
- Use HSTS headers on the frontend to prevent downgrade attacks.

### c) Authentication & Authorization
- Implement JWT-based auth (or use a provider like Auth0 / Clerk).
- Every API route must validate the JWT and confirm `userId` in the token matches the `userId` in the request — preventing user A from reading user B's entries.
- The current `userId` field is a string — in production this must be derived from a verified token, never trusted from the client.

### d) Data minimization
- Don't log entry text in server logs. Log only entry IDs and metadata.
- Set a data retention policy — automatically delete entries older than N months unless the user opts in to long-term storage.

### e) LLM data handling
- Anthropic does not train on API data by default, but add a note in the privacy policy about what's sent.
- Consider anonymizing or pseudonymizing text before sending to the LLM if the product handles medical or therapy-adjacent content.

### f) Rate limiting & abuse prevention
- Already implemented: general 100 req/15min + strict 10 req/min on `/analyze`
- Add account-level rate limiting (not just IP) once auth is in place
- Monitor for scraping patterns — flag users fetching > 1000 entries/hour

### g) GDPR / right to erasure
- Implement `DELETE /api/journal/user/:userId` to purge all entries + cache entries for a user
- Log deletion events for compliance audit trail

---

## Data Model

```sql
-- Core entries table
journal_entries (
  id           INTEGER PRIMARY KEY,
  user_id      TEXT NOT NULL,          -- FK to users table in production
  ambience     TEXT CHECK(IN('forest','ocean','mountain')),
  text         TEXT NOT NULL,          -- encrypted at rest in production
  emotion      TEXT,                   -- populated after LLM analysis
  keywords     TEXT,                   -- JSON array, populated after analysis
  summary      TEXT,                   -- populated after analysis
  analyzed_at  DATETIME,
  created_at   DATETIME DEFAULT NOW()
)

-- Deduplication cache
analysis_cache (
  text_hash    TEXT PRIMARY KEY,       -- SHA-256 of normalized input
  emotion      TEXT NOT NULL,
  keywords     TEXT NOT NULL,          -- JSON array
  summary      TEXT NOT NULL,
  created_at   DATETIME DEFAULT NOW()
)
```

Indexes: `idx_user_id`, `idx_created_at`, `idx_emotion` for insight aggregation queries.
