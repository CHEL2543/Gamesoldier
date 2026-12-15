import express from "express";
import mineflayer from "mineflayer";
import net from "node:net";

const app = express();
app.disable("x-powered-by");
app.use(express.json({ limit: "16kb" }));

const PORT = Number(process.env.PORT || 10000);
const CONTROL_TOKEN = process.env.CONTROL_TOKEN || "";
const sessions = new Map();

app.get("/healthz", (_req, res) => res.json({ ok: true, service: "bestix-afk-controller", version: "2.0.0" }));

app.use("/v1", (req, res, next) => {
  if (!CONTROL_TOKEN) return res.status(503).json({ ok: false, error: "CONTROL_TOKEN is not configured" });
  const supplied = String(req.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (supplied.length !== CONTROL_TOKEN.length || !timingSafeEqual(supplied, CONTROL_TOKEN)) {
    return res.status(401).json({ ok: false, error: "Unauthorized" });
  }
  next();
});

function timingSafeEqual(a, b) {
  let diff = 0;
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    diff |= (a.charCodeAt(i % (a.length || 1)) || 0) ^ (b.charCodeAt(i % (b.length || 1)) || 0);
  }
  return diff === 0;
}

function parseServer(input) {
  const raw = String(input || "").trim();
  if (!raw || raw.length > 253 || /\s/.test(raw)) throw new Error("Укажи корректный адрес сервера.");
  let host = raw;
  let port = 25565;
  if (raw.startsWith("[") && raw.includes("]")) {
    const end = raw.indexOf("]");
    host = raw.slice(1, end);
    if (raw.length > end + 1) {
      if (raw[end + 1] !== ":") throw new Error("Неверный формат IPv6-адреса.");
      port = Number(raw.slice(end + 2));
    }
  } else if ((raw.match(/:/g) || []).length === 1) {
    const i = raw.lastIndexOf(":");
    host = raw.slice(0, i);
    port = Number(raw.slice(i + 1));
  }
  if (!host || net.isIP(host) === 0 && !/^(?=.{1,253}$)([a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)(\.([a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?))*$/.test(host)) {
    throw new Error("Неверный адрес сервера.");
  }
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Порт должен быть от 1 до 65535.");
  return { host, port };
}

function validateUsername(value) {
  const username = String(value || "").trim();
  if (!/^[A-Za-z0-9_]{3,16}$/.test(username)) throw new Error("Ник Minecraft должен содержать 3–16 символов: латиницу, цифры или _.");
  return username;
}

function publicState(s) {
  return {
    id: s.id,
    username: s.username,
    host: s.host,
    port: s.port,
    version: s.version,
    state: s.state,
    connected: s.state === "connected",
    startedAt: s.startedAt,
    elapsedSeconds: s.startedAt ? Math.max(0, Math.floor((Date.now() - s.startedAt) / 1000)) : 0,
    lastError: s.lastError,
    disconnectReason: s.disconnectReason
  };
}

app.get("/v1/status", (_req, res) => {
  res.json({ ok: true, sessions: [...sessions.values()].map(publicState) });
});

app.post("/v1/connect", (req, res) => {
  try {
    const username = validateUsername(req.body?.username);
    const { host, port } = parseServer(req.body?.server || req.body?.host || "");
    const version = req.body?.version ? String(req.body.version) : false;
    const id = String(req.body?.id || username).slice(0, 40);
    if (sessions.has(id) && ["connecting", "connected"].includes(sessions.get(id).state)) {
      return res.status(409).json({ ok: false, error: "Этот аккаунт уже подключается или подключён." });
    }
    const session = {
      id, username, host, port, version, state: "connecting",
      bot: null, startedAt: null, lastError: null, disconnectReason: null
    };
    sessions.set(id, session);
    const bot = mineflayer.createBot({
      host, port, username, auth: "offline",
      ...(version ? { version } : {})
    });
    session.bot = bot;
    bot.once("login", () => {
      session.state = "connected";
      session.startedAt = Date.now();
      session.lastError = null;
    });
    bot.once("error", err => {
      session.lastError = String(err?.message || err).slice(0, 500);
      if (session.state !== "disconnected") session.state = "error";
    });
    bot.once("kicked", reason => {
      session.disconnectReason = typeof reason === "string" ? reason : JSON.stringify(reason);
    });
    bot.once("end", reason => {
      session.state = "disconnected";
      session.disconnectReason = String(reason || session.disconnectReason || "Connection ended").slice(0, 500);
      session.bot = null;
    });
    return res.status(202).json({ ok: true, session: publicState(session) });
  } catch (err) {
    return res.status(400).json({ ok: false, error: err.message || "Bad request" });
  }
});

app.post("/v1/disconnect/:id", (req, res) => {
  const session = sessions.get(String(req.params.id));
  if (!session) return res.status(404).json({ ok: false, error: "Аккаунт не найден." });
  if (session.bot) {
    try { session.bot.quit("AFK session stopped by owner"); }
    catch { try { session.bot.end(); } catch {} }
  }
  session.state = "disconnected";
  session.bot = null;
  return res.json({ ok: true, session: publicState(session) });
});

app.delete("/v1/sessions/:id", (req, res) => {
  const session = sessions.get(String(req.params.id));
  if (!session) return res.status(404).json({ ok: false, error: "Сессия не найдена." });
  if (session.bot) {
    try { session.bot.quit("Session removed"); } catch { try { session.bot.end(); } catch {} }
  }
  sessions.delete(session.id);
  return res.json({ ok: true });
});

app.listen(PORT, "0.0.0.0", () => {
  console.log(`BestixAFK controller listening on :${PORT}`);
});
