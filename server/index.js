import express from "express";
import dotenv from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";
import OpenAI from "openai";
import Anthropic from "@anthropic-ai/sdk";
import { runTheo, TheoError, THEO_IDENTITY } from "./theo-core.js";

const dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(dirname, "../.env") });
const { createUser, verifyPassword, createSession, getSession, deleteSession, listUsers, setUserDisabled, consumeDailyQuota, takeRateLimit, bootstrapAdmin, cleanupStore } = await import("./auth-store.js");
const PORT = Number(process.env.PORT || 3001);
const HOST = process.env.HOST || "0.0.0.0";
const COOKIE = "theo_session";
const IS_PROD = process.env.NODE_ENV === "production";
const DAILY_LIMIT = Math.max(1, Number(process.env.THEO_DAILY_REQUEST_LIMIT || 100));

if (IS_PROD && process.env.TRUST_PROXY === "1") {
  // Trust exactly one reverse proxy only when the hosting topology requires it.
}
if (IS_PROD && !process.env.THEO_DB_PATH) {
  console.warn("THEO_DB_PATH is not set. Ensure the host provides persistent disk storage for ./data/theo.sqlite.");
}
if (!["127.0.0.1", "localhost", "::1"].includes(HOST) && (!process.env.ADMIN_EMAIL || !process.env.ADMIN_PASSWORD)) {
  console.error("Set ADMIN_EMAIL and ADMIN_PASSWORD before exposing THEO publicly.");
  process.exit(1);
}

const clientOptions = { timeout: 180000, maxRetries: 1 };
const openai = process.env.OPENAI_API_KEY ? new OpenAI({ apiKey: process.env.OPENAI_API_KEY, ...clientOptions }) : null;
const anthropic = process.env.ANTHROPIC_API_KEY ? new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY, ...clientOptions }) : null;
// Groq accepts the same requests as OpenAI, at a different address.
const groq = process.env.GROQ_API_KEY ? new OpenAI({ apiKey: process.env.GROQ_API_KEY, baseURL: "https://api.groq.com/openai/v1", ...clientOptions }) : null;
try {
  if (process.env.ADMIN_PASSWORD === "replace-with-a-unique-password-at-least-16-characters") {
    throw new Error("ADMIN_PASSWORD is still the public sample value. Choose your own.");
  }
  if (process.env.ADMIN_PASSWORD && process.env.ADMIN_PASSWORD.length < 16) {
    throw new Error("ADMIN_PASSWORD must be at least 16 characters for a public deployment.");
  }
  bootstrapAdmin(process.env.ADMIN_EMAIL, process.env.ADMIN_PASSWORD);
} catch (error) {
  console.error(`Administrator setup failed: ${error.message}`);
  process.exit(1);
}

if (IS_PROD && !process.env.GROQ_API_KEY && !(process.env.OPENAI_API_KEY && process.env.OPENAI_MODEL) && !(process.env.ANTHROPIC_API_KEY && process.env.ANTHROPIC_MODEL)) {
  console.error("Configure at least one AI provider key and model before production launch.");
  process.exit(1);
}

const app = express();
app.disable("x-powered-by");
if (process.env.TRUST_PROXY === "1") app.set("trust proxy", 1);
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  res.setHeader("Content-Security-Policy", "default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; font-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'; object-src 'none'");
  if (IS_PROD) res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  if (req.path.startsWith("/api/")) res.setHeader("Cache-Control", "no-store");
  next();
});
app.use(express.json({ limit: "256kb", strict: true }));

function cookieOptions(maxAge) {
  return [`${COOKIE}=`, `Path=/`, `HttpOnly`, `SameSite=Lax`, ...(IS_PROD ? ["Secure"] : []), ...(maxAge ? [`Max-Age=${Math.floor(maxAge / 1000)}`] : ["Max-Age=0"]), "Priority=High"].join("; ");
}
function issueCookie(res, token) {
  res.setHeader("Set-Cookie", cookieOptions(7 * 24 * 60 * 60 * 1000).replace(`${COOKIE}=`, `${COOKIE}=${token}`));
}
function clearCookie(res) { res.setHeader("Set-Cookie", cookieOptions(0)); }
function auth(req, res, next) {
  const token = (req.headers.cookie || "").split(";").map(x => x.trim()).find(x => x.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);
  req.user = getSession(token);
  req.sessionToken = token;
  if (!req.user) return res.status(401).json({ error: "Please sign in to continue." });
  next();
}
function admin(req, res, next) {
  if (req.user?.role !== "admin") return res.status(403).json({ error: "Administrator access required." });
  next();
}
function sameOrigin(req, res, next) {
  const origin = req.get("origin");
  const fetchSite = req.get("sec-fetch-site");
  if (fetchSite === "cross-site") return res.status(403).json({ error: "Cross-origin request blocked." });
  if (origin) {
    let parsed;
    try { parsed = new URL(origin); } catch { return res.status(403).json({ error: "Invalid request origin." }); }
    if (parsed.origin !== `${req.protocol}://${req.get("host")}`) return res.status(403).json({ error: "Cross-origin request blocked." });
  }
  next();
}
app.use("/api", sameOrigin);

app.post("/api/auth/register", (req, res) => {
  if (!takeRateLimit(`register:${req.ip}`, 5, 60 * 60 * 1000)) return res.status(429).json({ error: "Too many registration attempts. Try again later." });
  try {
    const user = createUser(req.body?.email, req.body?.password);
    const token = createSession(user.id); issueCookie(res, token);
    res.status(201).json({ user });
  } catch (e) { res.status(e.status || 500).json({ error: e.status ? e.message : "Could not create account." }); }
});
app.post("/api/auth/login", (req, res) => {
  if (!takeRateLimit(`login:${req.ip}`, 10, 15 * 60 * 1000)) return res.status(429).json({ error: "Too many sign-in attempts. Try again later." });
  const user = verifyPassword(req.body?.email, req.body?.password);
  if (!user) return res.status(401).json({ error: "Email or password is incorrect." });
  const token = createSession(user.id); issueCookie(res, token);
  res.json({ user });
});
app.post("/api/auth/logout", auth, (req, res) => { deleteSession(req.sessionToken); clearCookie(res); res.json({ ok: true }); });
app.get("/api/auth/me", auth, (req, res) => res.json({ user: req.user, dailyLimit: DAILY_LIMIT }));

app.get("/api/admin/users", auth, admin, (req, res) => res.json({ users: listUsers() }));
app.patch("/api/admin/users/:id", auth, admin, (req, res) => {
  if (typeof req.body?.disabled !== "boolean") return res.status(400).json({ error: "Provide disabled as true or false." });
  if (req.params.id === req.user.id) return res.status(400).json({ error: "You cannot disable your own account." });
  setUserDisabled(req.params.id, req.body.disabled);
  res.json({ users: listUsers() });
});

app.get("/api/health", (req, res) => res.json({ name: "THEO AI", status: "online", version: THEO_IDENTITY.version, authRequired: true, providers: { groq: Boolean(groq), openai: Boolean(openai && process.env.OPENAI_MODEL), anthropic: Boolean(anthropic && process.env.ANTHROPIC_MODEL) } }));

const activeRequests = new Map();
app.post("/api/chat", auth, async (req, res) => {
  const userId = req.user.id;
  if (!takeRateLimit(`chat-user:${userId}`, 20, 60 * 1000) || !takeRateLimit(`chat-ip:${req.ip}`, 60, 60 * 1000)) {
    return res.status(429).json({ error: "Request limit reached. Please wait a minute." });
  }
  const { message, provider = "openai", history, mode } = req.body || {};
  if (typeof message !== "string" || !message.trim()) return res.status(400).json({ error: "Enter a message." });
  if (message.length > 12000) return res.status(400).json({ error: "Message is too long." });
  const active = activeRequests.get(userId) || 0;
  if (active >= 2) return res.status(429).json({ error: "You already have two requests running. Wait for one to finish." });
  if (!consumeDailyQuota(userId, DAILY_LIMIT)) return res.status(429).json({ error: "You've reached today's request limit. Try again tomorrow." });
  activeRequests.set(userId, active + 1);
  const controller = new AbortController();
  res.on("close", () => { if (!res.writableEnded) controller.abort(); });
  try {
    const reply = await runTheo({ message, provider, history, mode, openai, anthropic, groq, signal: controller.signal });
    res.json({ assistant: THEO_IDENTITY.name, provider, reply });
  } catch (error) {
    if (controller.signal.aborted) return;
    console.error("THEO error:", error.status || "", error.message);
    if (error instanceof TheoError) return res.status(error.status).json({ error: error.message });
    const known = { 401: "The AI provider rejected the API key.", 404: "The configured model was not found.", 413: "That is too long for the free plan. Send less text or start a new chat.", 429: "The AI provider's rate or credit limit was reached." };
    res.status(502).json({ error: known[error.status] || "The AI provider request failed. Check the server log." });
  } finally {
    const left = (activeRequests.get(userId) || 1) - 1;
    if (left) activeRequests.set(userId, left); else activeRequests.delete(userId);
  }
});

app.use("/api", (req, res) => res.status(404).json({ error: "Unknown API route." }));
app.use(express.static(path.join(dirname, "../public")));
app.use((error, req, res, next) => res.status(error.status || 500).json({ error: (error.status || 500) < 500 ? "Invalid request." : "THEO encountered a server error." }));
setInterval(cleanupStore, 60 * 60 * 1000).unref();
const server = app.listen(PORT, HOST, () => console.log(`THEO AI listening on ${HOST}:${PORT}`));
server.requestTimeout = 190000;
server.headersTimeout = 195000;
server.keepAliveTimeout = 5000;
for (const signal of ["SIGTERM", "SIGINT"]) {
  process.on(signal, () => server.close(() => process.exit(0)));
}
