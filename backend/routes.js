const express = require("express");
const router = express.Router();
const { getDb } = require("./db");
const { analyzeEmotion, analyzeEmotionStream } = require("./llm");

// POST /api/journal — Create a journal entry
router.post("/", (req, res) => {
  const { userId, ambience, text } = req.body;

  if (!userId || !ambience || !text) {
    return res.status(400).json({ error: "userId, ambience, and text are required" });
  }
  if (!["forest", "ocean", "mountain"].includes(ambience)) {
    return res.status(400).json({ error: "ambience must be forest, ocean, or mountain" });
  }
  if (typeof text !== "string" || text.trim().length < 5) {
    return res.status(400).json({ error: "text must be at least 5 characters" });
  }

  const db = getDb();
  const stmt = db.prepare(`
    INSERT INTO journal_entries (user_id, ambience, text)
    VALUES (?, ?, ?)
  `);
  const result = stmt.run(userId, ambience, text.trim());

  const entry = db.prepare("SELECT * FROM journal_entries WHERE id = ?").get(result.lastInsertRowid);
  return res.status(201).json(formatEntry(entry));
});

// GET /api/journal/:userId — Get all entries for a user
router.get("/:userId", (req, res) => {
  const { userId } = req.params;
  const { limit = 50, offset = 0 } = req.query;

  const db = getDb();
  const entries = db.prepare(`
    SELECT * FROM journal_entries
    WHERE user_id = ?
    ORDER BY created_at DESC
    LIMIT ? OFFSET ?
  `).all(userId, parseInt(limit), parseInt(offset));

  const total = db.prepare("SELECT COUNT(*) as count FROM journal_entries WHERE user_id = ?").get(userId).count;

  return res.json({
    entries: entries.map(formatEntry),
    total,
    limit: parseInt(limit),
    offset: parseInt(offset),
  });
});

// POST /api/journal/analyze — Analyze text emotion
router.post("/analyze", async (req, res) => {
  const { text, stream: useStream } = req.body;

  if (!text || typeof text !== "string" || text.trim().length < 5) {
    return res.status(400).json({ error: "text is required and must be at least 5 characters" });
  }

  // Streaming mode
  if (useStream) {
    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");

    try {
      for await (const chunk of analyzeEmotionStream(text.trim())) {
        res.write(`data: ${chunk}\n\n`);
      }
      res.end();
    } catch (err) {
      res.write(`data: ${JSON.stringify({ done: true, error: err.message })}\n\n`);
      res.end();
    }
    return;
  }

  // Regular mode
  try {
    const result = await analyzeEmotion(text.trim());
    return res.json(result);
  } catch (err) {
    console.error("LLM analysis error:", err.message);
    return res.status(500).json({ error: "Failed to analyze text", details: err.message });
  }
});

// GET /api/journal/insights/:userId — Get insights for a user
router.get("/insights/:userId", (req, res) => {
  const { userId } = req.params;
  const db = getDb();

  const totalEntries = db.prepare(
    "SELECT COUNT(*) as count FROM journal_entries WHERE user_id = ?"
  ).get(userId).count;

  if (totalEntries === 0) {
    return res.json({
      totalEntries: 0,
      topEmotion: null,
      mostUsedAmbience: null,
      recentKeywords: [],
    });
  }

  // Top emotion from analyzed entries
  const topEmotionRow = db.prepare(`
    SELECT emotion, COUNT(*) as count
    FROM journal_entries
    WHERE user_id = ? AND emotion IS NOT NULL
    GROUP BY emotion
    ORDER BY count DESC
    LIMIT 1
  `).get(userId);

  // Most used ambience
  const ambienceRow = db.prepare(`
    SELECT ambience, COUNT(*) as count
    FROM journal_entries
    WHERE user_id = ?
    GROUP BY ambience
    ORDER BY count DESC
    LIMIT 1
  `).get(userId);

  // Recent keywords from last 10 analyzed entries
  const recentEntries = db.prepare(`
    SELECT keywords FROM journal_entries
    WHERE user_id = ? AND keywords IS NOT NULL
    ORDER BY created_at DESC
    LIMIT 10
  `).all(userId);

  const keywordFreq = {};
  for (const entry of recentEntries) {
    try {
      const kws = JSON.parse(entry.keywords);
      for (const kw of kws) {
        keywordFreq[kw] = (keywordFreq[kw] || 0) + 1;
      }
    } catch {}
  }
  const recentKeywords = Object.entries(keywordFreq)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([kw]) => kw);

  // Emotion trend (last 7 entries)
  const emotionTrend = db.prepare(`
    SELECT emotion, created_at FROM journal_entries
    WHERE user_id = ? AND emotion IS NOT NULL
    ORDER BY created_at DESC
    LIMIT 7
  `).all(userId).reverse();

  return res.json({
    totalEntries,
    topEmotion: topEmotionRow?.emotion || null,
    mostUsedAmbience: ambienceRow?.ambience || null,
    recentKeywords,
    emotionTrend,
  });
});

// POST /api/journal/:id/analyze — Analyze and save analysis to a specific entry
router.post("/:id/analyze", async (req, res) => {
  const { id } = req.params;
  const db = getDb();

  const entry = db.prepare("SELECT * FROM journal_entries WHERE id = ?").get(id);
  if (!entry) return res.status(404).json({ error: "Entry not found" });

  try {
    const result = await analyzeEmotion(entry.text);

    db.prepare(`
      UPDATE journal_entries
      SET emotion = ?, keywords = ?, summary = ?, analyzed_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(result.emotion, JSON.stringify(result.keywords), result.summary, id);

    const updated = db.prepare("SELECT * FROM journal_entries WHERE id = ?").get(id);
    return res.json(formatEntry(updated));
  } catch (err) {
    return res.status(500).json({ error: "Analysis failed", details: err.message });
  }
});

function formatEntry(entry) {
  return {
    id: entry.id,
    userId: entry.user_id,
    ambience: entry.ambience,
    text: entry.text,
    emotion: entry.emotion || null,
    keywords: entry.keywords ? JSON.parse(entry.keywords) : null,
    summary: entry.summary || null,
    analyzedAt: entry.analyzed_at || null,
    createdAt: entry.created_at,
  };
}

module.exports = router;
