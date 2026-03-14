const Anthropic = require("@anthropic-ai/sdk");
const crypto = require("crypto");
const { getDb } = require("./db");

const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

function hashText(text) {
  return crypto.createHash("sha256").update(text.trim().toLowerCase()).digest("hex");
}

function getCachedAnalysis(textHash) {
  const db = getDb();
  const row = db.prepare("SELECT * FROM analysis_cache WHERE text_hash = ?").get(textHash);
  if (!row) return null;
  return {
    emotion: row.emotion,
    keywords: JSON.parse(row.keywords),
    summary: row.summary,
    cached: true,
  };
}

function setCachedAnalysis(textHash, result) {
  const db = getDb();
  db.prepare(`
    INSERT OR REPLACE INTO analysis_cache (text_hash, emotion, keywords, summary)
    VALUES (?, ?, ?, ?)
  `).run(textHash, result.emotion, JSON.stringify(result.keywords), result.summary);
}

async function analyzeEmotion(text) {
  const textHash = hashText(text);

  // Check cache first
  const cached = getCachedAnalysis(textHash);
  if (cached) return cached;

  const prompt = `You are an emotional analysis assistant for a nature wellness app. Analyze the following journal entry and respond ONLY with a valid JSON object — no markdown, no explanation.

Journal entry: "${text}"

Respond with exactly this structure:
{
  "emotion": "<single primary emotion word, e.g. calm, anxious, joyful, peaceful, melancholic>",
  "keywords": ["<keyword1>", "<keyword2>", "<keyword3>"],
  "summary": "<one sentence summarizing the user's mental/emotional state>"
}`;

  const response = await client.messages.create({
    model: "claude-3-5-sonnet-20241022",
    max_tokens: 300,
    messages: [{ role: "user", content: prompt }],
  });

  const raw = response.content[0].text.trim();
  let result;
  try {
    // Strip any accidental markdown fences
    const clean = raw.replace(/```json|```/g, "").trim();
    result = JSON.parse(clean);
  } catch {
    throw new Error("LLM returned invalid JSON: " + raw);
  }

  // Validate shape
  if (!result.emotion || !Array.isArray(result.keywords) || !result.summary) {
    throw new Error("LLM response missing required fields");
  }

  result.cached = false;

  // Store in cache
  setCachedAnalysis(textHash, result);

  return result;
}

async function* analyzeEmotionStream(text) {
  const textHash = hashText(text);

  // Check cache first
  const cached = getCachedAnalysis(textHash);
  if (cached) {
    yield JSON.stringify(cached);
    return;
  }

  const prompt = `You are an emotional analysis assistant for a nature wellness app. Analyze the following journal entry and respond ONLY with a valid JSON object — no markdown, no explanation.

Journal entry: "${text}"

Respond with exactly this structure:
{
  "emotion": "<single primary emotion word>",
  "keywords": ["<keyword1>", "<keyword2>", "<keyword3>"],
  "summary": "<one sentence summarizing the user's mental/emotional state>"
}`;

  let fullText = "";

  const stream = await client.messages.stream({
    model: "claude-3-5-sonnet-20241022",
    max_tokens: 300,
    messages: [{ role: "user", content: prompt }],
  });

  for await (const chunk of stream) {
    if (chunk.type === "content_block_delta" && chunk.delta?.type === "text_delta") {
      const token = chunk.delta.text;
      fullText += token;
      yield JSON.stringify({ token });
    }
  }

  // Parse and cache completed result
  try {
    const clean = fullText.replace(/```json|```/g, "").trim();
    const result = JSON.parse(clean);
    if (result.emotion && Array.isArray(result.keywords) && result.summary) {
      setCachedAnalysis(textHash, result);
    }
    yield JSON.stringify({ done: true, result });
  } catch {
    yield JSON.stringify({ done: true, error: "Failed to parse LLM response" });
  }
}

module.exports = { analyzeEmotion, analyzeEmotionStream };
