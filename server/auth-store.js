import { DatabaseSync } from "node:sqlite";
import { createHash, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import path from "node:path";
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const dbPath = process.env.THEO_DB_PATH || path.join(here, "../data/theo.sqlite");
mkdirSync(path.dirname(dbPath), { recursive: true });
const db = new DatabaseSync(dbPath);
db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL,
    salt TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'user', disabled INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS usage (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    day TEXT NOT NULL, requests INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY(user_id, day)
  );
  CREATE TABLE IF NOT EXISTS rate_limits (
    bucket TEXT PRIMARY KEY, window_start INTEGER NOT NULL, hits INTEGER NOT NULL
  );
`);

const sha = value => createHash("sha256").update(value).digest("hex");
const now = () => Date.now();
const DAY = 24 * 60 * 60 * 1000;
const SESSION_TTL = 7 * DAY;

export function createUser(email, password, role = "user") {
  const normalized = String(email || "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized) || normalized.length > 254) {
    const error = new Error("Enter a valid email address."); error.status = 400; throw error;
  }
  if (typeof password !== "string" || password.length < 12 || password.length > 200) {
    const error = new Error("Password must be between 12 and 200 characters."); error.status = 400; throw error;
  }
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(password, salt, 64).toString("hex");
  const id = randomBytes(16).toString("hex");
  try {
    db.prepare("INSERT INTO users(id,email,password_hash,salt,role,created_at) VALUES(?,?,?,?,?,?)")
      .run(id, normalized, hash, salt, role, now());
  } catch (e) {
    if (String(e.message).includes("UNIQUE")) { const error = new Error("An account with that email already exists."); error.status = 409; throw error; }
    throw e;
  }
  return publicUser(db.prepare("SELECT * FROM users WHERE id=?").get(id));
}

export function verifyPassword(email, password) {
  // Bound password input before running the deliberately expensive scrypt operation.
  if (typeof password !== "string" || password.length > 200) return null;
  const normalized = typeof email === "string" ? email.trim().toLowerCase() : "";
  if (!normalized || normalized.length > 254) return null;
  const user = db.prepare("SELECT * FROM users WHERE email=?").get(normalized);
  if (!user || user.disabled) return null;
  const candidate = scryptSync(password, user.salt, 64);
  const expected = Buffer.from(user.password_hash, "hex");
  return candidate.length === expected.length && timingSafeEqual(candidate, expected) ? publicUser(user) : null;
}

export function createSession(userId) {
  const token = randomBytes(32).toString("base64url");
  db.prepare("INSERT INTO sessions(token_hash,user_id,expires_at) VALUES(?,?,?)")
    .run(sha(token), userId, now() + SESSION_TTL);
  return token;
}
export function getSession(token) {
  if (!token) return null;
  const row = db.prepare(`SELECT users.* FROM sessions JOIN users ON users.id=sessions.user_id
    WHERE sessions.token_hash=? AND sessions.expires_at>? AND users.disabled=0`).get(sha(token), now());
  return row ? publicUser(row) : null;
}
export function deleteSession(token) {
  if (token) db.prepare("DELETE FROM sessions WHERE token_hash=?").run(sha(token));
}
export function publicUser(row) {
  return { id: row.id, email: row.email, role: row.role, createdAt: row.created_at };
}
export function listUsers() {
  return db.prepare("SELECT id,email,role,disabled,created_at FROM users ORDER BY created_at DESC")
    .all().map(u => ({ id: u.id, email: u.email, role: u.role, disabled: Boolean(u.disabled), createdAt: u.created_at }));
}
export function setUserDisabled(id, disabled) {
  db.prepare("UPDATE users SET disabled=? WHERE id=? AND role!='admin'").run(disabled ? 1 : 0, id);
  if (disabled) db.prepare("DELETE FROM sessions WHERE user_id=?").run(id);
}
export function consumeDailyQuota(userId, limit) {
  const day = new Date().toISOString().slice(0, 10);
  // Keep the quota check and increment in one SQLite statement so two app
  // processes sharing the same database cannot both pass the final slot.
  const result = db.prepare(`INSERT INTO usage(user_id,day,requests) VALUES(?,?,1)
    ON CONFLICT(user_id,day) DO UPDATE SET requests=requests+1
    WHERE usage.requests < ? RETURNING requests`).get(userId, day, limit);
  return Boolean(result);
}
export function takeRateLimit(bucket, limit, windowMs) {
  const t = now();
  const row = db.prepare("SELECT window_start,hits FROM rate_limits WHERE bucket=?").get(bucket);
  if (!row || t - row.window_start >= windowMs) {
    db.prepare(`INSERT INTO rate_limits(bucket,window_start,hits) VALUES(?,?,1)
      ON CONFLICT(bucket) DO UPDATE SET window_start=excluded.window_start,hits=1`).run(bucket, t);
    return true;
  }
  if (row.hits >= limit) return false;
  db.prepare("UPDATE rate_limits SET hits=hits+1 WHERE bucket=?").run(bucket);
  return true;
}
export function bootstrapAdmin(email, password) {
  const existingAdmin = db.prepare("SELECT id FROM users WHERE role='admin' LIMIT 1").get();
  if (existingAdmin) return { created: false, reason: "admin-exists" };
  if (!email || !password) {
    throw new Error("No administrator exists. Set ADMIN_EMAIL and ADMIN_PASSWORD to create the first administrator.");
  }
  const normalized = String(email).trim().toLowerCase();
  const existing = db.prepare("SELECT id,role FROM users WHERE email=?").get(normalized);
  if (existing) {
    throw new Error("ADMIN_EMAIL already belongs to a regular account. Choose a new unused ADMIN_EMAIL; existing accounts are never promoted automatically.");
  }
  createUser(normalized, password, "admin");
  return { created: true, reason: "first-admin-created" };
}
export function cleanupStore() {
  const t = now();
  db.prepare("DELETE FROM sessions WHERE expires_at<?").run(t);
  db.prepare("DELETE FROM rate_limits WHERE window_start<?").run(t - DAY);
}
