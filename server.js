require("dotenv").config();
const express = require("express");
const session = require("express-session");
const SQLiteStore = require("connect-sqlite3")(session);
const Database = require("better-sqlite3");
const bcrypt = require("bcryptjs");
const helmet = require("helmet");
const OpenAI = require("openai");
const path = require("path");
const fs = require("fs");

const app = express();
const PORT = process.env.PORT || 3000;
const isProduction = process.env.NODE_ENV === "production";
if (isProduction && (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 32)) {
  throw new Error("SESSION_SECRET must be set to a random value of at least 32 characters in production.");
}
app.set("trust proxy", 1);
const dataDir = path.join(__dirname, "data");
if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir);
const db = new Database(path.join(dataDir, "muse-lite.sqlite"));
db.pragma("journal_mode = WAL");
db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS tasks (
  id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL,
  title TEXT NOT NULL, due_at TEXT, status TEXT DEFAULT 'open',
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS goals (
  id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL,
  title TEXT NOT NULL, details TEXT, status TEXT DEFAULT 'active',
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS activity (
  id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL,
  kind TEXT NOT NULL, description TEXT NOT NULL,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
`);

app.use(helmet({ contentSecurityPolicy: false }));
app.get("/health", (req, res) => res.status(200).json({ ok: true, service: "muse-lite" }));
app.use(express.json({ limit: "1mb" }));
app.use(session({
  store: new SQLiteStore({ db: "sessions.sqlite", dir: dataDir }),
  secret: process.env.SESSION_SECRET || "development-only-change-this-secret",
  resave: false, saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: "lax", secure: isProduction, maxAge: 7 * 86400000 }
}));
app.use(express.static(path.join(__dirname, "public")));

const getUser = (req) => req.session.user || null;
function requireAuth(req, res, next) {
  if (!getUser(req)) return res.status(401).json({ error: "Please sign in first." });
  next();
}
function logActivity(userId, kind, description) {
  db.prepare("INSERT INTO activity (user_id, kind, description) VALUES (?, ?, ?)").run(userId, kind, description);
}

const authAttempts = new Map();
function authRateLimit(req, res, next) {
  const key = req.ip;
  const now = Date.now();
  const current = authAttempts.get(key) || { count: 0, resetAt: now + 15 * 60 * 1000 };
  if (now > current.resetAt) { current.count = 0; current.resetAt = now + 15 * 60 * 1000; }
  current.count += 1;
  authAttempts.set(key, current);
  if (current.count > 30) return res.status(429).json({ error: "Too many sign-in attempts. Please try again in 15 minutes." });
  next();
}
app.post("/api/auth/signup", authRateLimit, async (req, res) => {
  const { name, email, password } = req.body || {};
  if (!name || !email || !password || password.length < 8 || password.length > 128 || String(name).trim().length > 80 || String(email).length > 254)
    return res.status(400).json({ error: "Name, email and a password of at least 8 characters are required." });
  try {
    const hash = await bcrypt.hash(password, 12);
    const result = db.prepare("INSERT INTO users (name,email,password_hash) VALUES (?,?,?)").run(name.trim(), email.toLowerCase().trim(), hash);
    req.session.user = { id: result.lastInsertRowid, name: name.trim(), email: email.toLowerCase().trim() };
    logActivity(result.lastInsertRowid, "account", "Created your MUSE LITE account");
    res.json({ user: req.session.user });
  } catch (e) {
    res.status(409).json({ error: "This email may already be registered." });
  }
});
app.post("/api/auth/login", authRateLimit, async (req, res) => {
  const { email, password } = req.body || {};
  const user = db.prepare("SELECT * FROM users WHERE email = ?").get(String(email || "").toLowerCase().trim());
  if (!user || !(await bcrypt.compare(password || "", user.password_hash)))
    return res.status(401).json({ error: "Incorrect email or password." });
  req.session.user = { id: user.id, name: user.name, email: user.email };
  logActivity(user.id, "account", "Signed in");
  res.json({ user: req.session.user });
});
app.post("/api/auth/logout", (req, res) => req.session.destroy(() => res.json({ ok: true })));
app.get("/api/me", (req, res) => res.json({ user: getUser(req) }));

app.get("/api/dashboard", requireAuth, (req, res) => {
  const id = getUser(req).id;
  res.json({
    tasks: db.prepare("SELECT * FROM tasks WHERE user_id=? ORDER BY id DESC").all(id),
    goals: db.prepare("SELECT * FROM goals WHERE user_id=? ORDER BY id DESC").all(id),
    activity: db.prepare("SELECT * FROM activity WHERE user_id=? ORDER BY id DESC LIMIT 12").all(id)
  });
});
app.post("/api/tasks", requireAuth, (req, res) => {
  const title = String(req.body.title || "").trim();
  if (!title) return res.status(400).json({ error: "Task title is required." });
  const r = db.prepare("INSERT INTO tasks (user_id,title,due_at) VALUES (?,?,?)").run(getUser(req).id, title, req.body.due_at || null);
  logActivity(getUser(req).id, "task", `Added task: ${title}`);
  res.json(db.prepare("SELECT * FROM tasks WHERE id=?").get(r.lastInsertRowid));
});
app.patch("/api/tasks/:id", requireAuth, (req, res) => {
  const id = getUser(req).id;
  const task = db.prepare("SELECT * FROM tasks WHERE id=? AND user_id=?").get(req.params.id, id);
  if (!task) return res.status(404).json({ error: "Task not found." });
  const status = req.body.status === "done" ? "done" : "open";
  db.prepare("UPDATE tasks SET status=? WHERE id=? AND user_id=?").run(status, task.id, id);
  logActivity(id, "task", `${status === "done" ? "Completed" : "Reopened"} task: ${task.title}`);
  res.json({ ok: true });
});
app.delete("/api/tasks/:id", requireAuth, (req, res) => {
  db.prepare("DELETE FROM tasks WHERE id=? AND user_id=?").run(req.params.id, getUser(req).id);
  res.json({ ok: true });
});
app.post("/api/goals", requireAuth, (req, res) => {
  const title = String(req.body.title || "").trim();
  if (!title) return res.status(400).json({ error: "Goal title is required." });
  const r = db.prepare("INSERT INTO goals (user_id,title,details) VALUES (?,?,?)").run(getUser(req).id, title, String(req.body.details || ""));
  logActivity(getUser(req).id, "goal", `Created goal: ${title}`);
  res.json(db.prepare("SELECT * FROM goals WHERE id=?").get(r.lastInsertRowid));
});
app.patch("/api/goals/:id", requireAuth, (req, res) => {
  db.prepare("UPDATE goals SET status=? WHERE id=? AND user_id=?").run(req.body.status === "completed" ? "completed" : "active", req.params.id, getUser(req).id);
  res.json({ ok: true });
});

/* The API key stays on the server. Never put it in browser code. */
app.post("/api/chat", requireAuth, async (req, res) => {
  if (!process.env.OPENAI_API_KEY) return res.status(503).json({ error: "AI is not connected yet. Add OPENAI_API_KEY to your .env file and restart the server." });
  const messages = Array.isArray(req.body.messages) ? req.body.messages.slice(-20) : [];
  if (!messages.length) return res.status(400).json({ error: "A message is required." });
  try {
    const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
    const completion = await client.chat.completions.create({
      model: process.env.OPENAI_MODEL || "gpt-4o-mini",
      messages: [
        { role: "system", content: "You are MUSE LITE, a capable, friendly personal AI assistant. Help users plan and complete work. Be clear about what you can and cannot actually do. Never claim to have sent emails, made purchases, booked appointments, or changed external accounts unless a connected tool actually confirms it. Ask for approval before any consequential external action. Reply in the user's language." },
        ...messages.filter(m => ["user","assistant"].includes(m.role)).map(m => ({ role: m.role, content: String(m.content || "").slice(0, 12000) }))
      ],
      temperature: 0.7
    });
    const reply = completion.choices?.[0]?.message?.content || "I couldn't create a reply.";
    logActivity(getUser(req).id, "chat", "Had a conversation with MUSE LITE");
    res.json({ reply });
  } catch (e) {
    console.error(e.message);
    res.status(500).json({ error: "The AI request failed. Check your API key, model access and server logs." });
  }
});

app.get("*", (req, res) => res.sendFile(path.join(__dirname, "public", "index.html")));
app.listen(PORT, "0.0.0.0", () => console.log(`MUSE LITE listening on port ${PORT}`));
