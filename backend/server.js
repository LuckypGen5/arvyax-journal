require("dotenv").config();
const express = require("express");
const cors = require("cors");
const rateLimit = require("express-rate-limit");
const journalRoutes = require("./routes");

const app = express();
const PORT = process.env.PORT || 3001;

// Middleware
app.use(cors({ origin: process.env.FRONTEND_URL || "http://localhost:5173" }));
app.use(express.json({ limit: "10kb" }));

// Rate limiting
const generalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 min
  max: 100,
  message: { error: "Too many requests, please try again later" },
});

const llmLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 min
  max: 10,
  message: { error: "LLM analysis rate limit exceeded, please wait a minute" },
});

app.use("/api/journal", generalLimiter);
app.use("/api/journal/analyze", llmLimiter);

// Routes
app.use("/api/journal", journalRoutes);

// Health check
app.get("/", (req, res) => res.send("ArvyaX Backend API is running. Please access the frontend at http://localhost:5173 to use the app."));
app.get("/health", (req, res) => res.json({ status: "ok", timestamp: new Date().toISOString() }));

// Error handler
app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(500).json({ error: "Internal server error" });
});

app.listen(PORT, () => {
  console.log(`ArvyaX Journal API running on http://localhost:${PORT}`);
});

module.exports = app;
