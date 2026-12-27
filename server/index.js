import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import path from "path";
import { createHash, timingSafeEqual } from "crypto";
import { fileURLToPath } from "url";
import OpenAI from "openai";
import Anthropic from "@anthropic-ai/sdk";
import { runTheo, TheoError, THEO_IDENTITY } from "./theo-core.js";

const dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(dirname, "../.env") });

const PORT = process.env.PORT || 3001;
const HOST = process.env.HOST || "0.0.0.0";
const TOKEN = process.env.THEO_ACCESS_TOKEN || "";

// Never expose paid API keys to a network without a password.
if (!TOKEN && !["127.0.0.1", "localhost", "::1"].includes(HOST)) {
  console.error("Set THEO_ACCESS_TOKEN before using a public HOST.");
  process.exit(1);
}

const clientOptions = { timeout: 180000, maxRetries: 1 };
const openai = process.env.OPENAI_API_KEY
  ? new OpenAI({ apiKey: process.env.OPENAI_API_KEY, ...clientOptions })
  : null;
const anthropic = process.env.ANTHROPIC_API_KEY
  ? new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY, ...clientOptions })
  : null;

const app = express();
app.disable("x-powered-by");
if (process.env.TRUST_PROXY === "1") app.set("trust proxy", 1);

app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("Content-Security-Policy",
    "default-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
  next();
});

if (process.env.CORS_ORIGIN) app.use(cors({ origin: process.env.CORS_ORIGIN }));
app.use(express.static(path.join(dirname, "../public")));

// Simple in-memory limit: 20 chat requests per minute per address.
const hits = new Map();
setInterval(() => hits.clear(), 60000).unref();

function rateLimit(req, res, next) {
  const count = (hits.get(req.ip) || 0) + 1;
  hits.set(req.ip, count);
  if (count > 20) {
    return res.status(429).json({ error: "Too many requests. Wait a minute." });
  }
  next();
}

const digest = value => createHash("sha256").update(value).digest();

function requireToken(req, res, next) {
  if (!TOKEN) return next();
  const given = req.get("x-theo-token") || "";
  if (timingSafeEqual(digest(given), digest(TOKEN))) return next();
  res.status(401).json({ error: "Enter the correct access token in Settings." });
}

app.get("/api/health", (req, res) => {
  res.json({
    name: "THEO AI",
    status: "online",
    version: THEO_IDENTITY.version,
    authRequired: Boolean(TOKEN),
    providers: {
        openai: Boolean(openai && process.env.OPENAI_MODEL),
        anthropic: Boolean(anthropic && process.env.ANTHROPIC_MODEL)
      }
  });
});

app.post("/api/chat", rateLimit, requireToken,
  express.json({ limit: "1mb" }),
  async (req, res) => {
    const controller = new AbortController();
    res.on("close", () => {
      if (!res.writableEnded) controller.abort();
    });

    try {
      const { message, provider = "openai", history, mode } = req.body || {};
      const reply = await runTheo({
        message, provider, history, mode,
        openai, anthropic, signal: controller.signal
      });
      res.json({ assistant: THEO_IDENTITY.name, provider, reply });
    } catch (error) {
      if (controller.signal.aborted) return;
      console.error("THEO error:", error.status || "", error.message);

      if (error instanceof TheoError) {
        return res.status(error.status).json({ error: error.message });
      }
      const known = {
        401: "The AI provider rejected the API key.",
        404: "The configured model was not found.",
        429: "The AI provider's rate or credit limit was reached."
      };
      res.status(502).json({
        error: known[error.status] || "The AI provider request failed. Check the server log."
      });
    }
  });

app.use("/api", (req, res) => res.status(404).json({ error: "Unknown API route." }));

// Always answer in JSON, so the browser can read the error.
app.use((error, req, res, next) => {
  const status = error.status || 500;
  res.status(status).json({
    error: status < 500 ? "Invalid request." : "THEO encountered a server error."
  });
});

app.listen(PORT, HOST, () => {
  console.log(`THEO AI running at http://${HOST}:${PORT}`);
});
