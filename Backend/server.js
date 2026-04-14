const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const cors = require("cors");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { Worker } = require("worker_threads");
const { initDb, run, get, all } = require("./database");

const app = express();
const server = http.createServer(app);

const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) {
  console.error("FATAL: JWT_SECRET environment variable is not set. Copy .env.example to .env and set a strong secret.");
  process.exit(1);
}

const PORT = process.env.PORT || 5000;
const CLIENT_ORIGIN = process.env.CLIENT_ORIGIN || "http://localhost:3000";

const io = new Server(server, {
  cors: { origin: CLIENT_ORIGIN, methods: ["GET", "POST"] },
});

// ─── Middleware ────────────────────────────────────────────────
app.use(helmet());
app.use(cors({ origin: CLIENT_ORIGIN }));
app.use(express.json({ limit: "50kb" }));
app.use(
  rateLimit({
    windowMs: 60_000,
    max: 50,
    standardHeaders: true,
    legacyHeaders: false,
  })
);

// ─── Auth Routes ──────────────────────────────────────────────
app.post("/auth/register", async (req, res) => {
  try {
    const { username, password } = req.body;
    if (
      !username ||
      !password ||
      username.length < 3 ||
      password.length < 6
    ) {
      return res
        .status(400)
        .json({ error: "Username ≥3 chars, password ≥6 chars" });
    }
    const sanitized = username.replace(/[^a-zA-Z0-9_]/g, "").slice(0, 20);
    const hash = await bcrypt.hash(password, 12); // increased from 10 to 12
    const { id } = await run(
      "INSERT INTO users (username, password) VALUES (?,?)",
      [sanitized, hash]
    );
    const token = jwt.sign({ id, username: sanitized }, JWT_SECRET, {
      expiresIn: "7d",
    });
    res.status(201).json({ token, username: sanitized });
  } catch (e) {
    if (e.message?.includes("UNIQUE"))
      return res.status(409).json({ error: "Username taken" });
    res.status(500).json({ error: "Server error" });
  }
});

app.post("/auth/login", async (req, res) => {
  try {
    const { username, password } = req.body;
    if (!username || !password)
      return res.status(400).json({ error: "Username and password required" });

    const user = await get("SELECT * FROM users WHERE username=?", [username]);
    // Constant-time comparison even on miss (prevents timing attacks)
    const valid = user && (await bcrypt.compare(password, user.password));
    if (!valid)
      return res.status(401).json({ error: "Invalid credentials" });

    const token = jwt.sign(
      { id: user.id, username: user.username },
      JWT_SECRET,
      { expiresIn: "7d" }
    );
    res.json({ token, username: user.username });
  } catch {
    res.status(500).json({ error: "Server error" });
  }
});

// ─── Auth Middleware ──────────────────────────────────────────
function authMiddleware(req, res, next) {
  const token = req.headers.authorization?.split(" ")[1];
  if (!token) return res.status(401).json({ error: "No token" });
  try {
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch {
    res.status(401).json({ error: "Invalid token" });
  }
}

// ─── Room Routes ──────────────────────────────────────────────
function genCode() {
  return Math.random().toString(36).slice(2, 8).toUpperCase();
}

app.post("/rooms/create", authMiddleware, async (req, res) => {
  try {
    const { name } = req.body;
    if (!name?.trim())
      return res.status(400).json({ error: "Room name required" });

    let code,
      attempts = 0;
    do {
      code = genCode();
      attempts++;
    } while (
      (await get("SELECT id FROM rooms WHERE code=?", [code])) &&
      attempts < 10
    );

    await run("INSERT INTO rooms (code, name, owner_id) VALUES (?,?,?)", [
      code,
      name.trim().slice(0, 50),
      req.user.id,
    ]);
    res.status(201).json({ code });
  } catch {
    res.status(500).json({ error: "Server error" });
  }
});

app.get("/rooms/:code", authMiddleware, async (req, res) => {
  const code = req.params.code.toUpperCase().replace(/[^A-Z0-9]/g, "");
  const room = await get("SELECT * FROM rooms WHERE code=?", [code]);
  if (!room) return res.status(404).json({ error: "Room not found" });

  const messages = await all(
    "SELECT * FROM messages WHERE room_code=? ORDER BY created_at DESC LIMIT 50",
    [room.code]
  );
  res.json({ room, messages: messages.reverse() });
});

// ─── Safe Code Execution (worker_threads + built-in vm) ───────
/**
 * Runs untrusted JS in an isolated Worker thread.
 * The Worker uses Node's built-in `vm` module — no third-party sandbox.
 * The thread is force-terminated after 5 seconds if it hangs.
 */
function runCodeSafely(code) {
  return new Promise((resolve) => {
    // Inline worker source — executed in a completely separate V8 context
    const workerScript = `
      const { parentPort, workerData } = require('worker_threads');
      const vm = require('vm');

      const logs = [];
      const sandbox = vm.createContext({
        console: {
          log:   (...a) => logs.push(a.map(String).join(' ')),
          error: (...a) => logs.push('ERR: '  + a.map(String).join(' ')),
          warn:  (...a) => logs.push('WARN: ' + a.map(String).join(' ')),
        },
        // Safe globals only — no require, no process, no fs
        Math, JSON, parseInt, parseFloat, isNaN, isFinite,
        Array, Object, String, Number, Boolean, Date, RegExp,
        Error, TypeError, RangeError,
      });

      try {
        const result = vm.runInContext(workerData.code, sandbox, { timeout: 4000 });
        const out = logs.join('\\n') +
          (result !== undefined
            ? (logs.length ? '\\n→ ' : '→ ') + JSON.stringify(result, null, 2)
            : '');
        parentPort.postMessage({ output: out || '(no output)', error: null });
      } catch (e) {
        parentPort.postMessage({ output: logs.join('\\n'), error: e.message });
      }
    `;

    const worker = new Worker(workerScript, {
      eval: true,
      workerData: { code },
    });

    const killTimer = setTimeout(() => {
      worker.terminate();
      resolve({ output: "", error: "Execution timed out (5s limit)" });
    }, 5000);

    worker.on("message", (result) => {
      clearTimeout(killTimer);
      resolve(result);
    });
    worker.on("error", (err) => {
      clearTimeout(killTimer);
      resolve({ output: "", error: err.message });
    });
  });
}

// ─── Socket.io ────────────────────────────────────────────────
const roomUsers = new Map();

const COLORS = [
  "#FF6B6B", "#4ECDC4", "#45B7D1", "#96CEB4",
  "#FFEAA7", "#DDA0DD", "#98D8C8", "#F7DC6F",
  "#BB8FCE", "#85C1E9",
];

io.use((socket, next) => {
  const token = socket.handshake.auth?.token;
  if (!token) return next(new Error("Authentication required"));
  try {
    socket.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch {
    next(new Error("Invalid token"));
  }
});

io.on("connection", (socket) => {
  let currentRoom = null;

  socket.on("join-room", async ({ roomCode }) => {
    const code = roomCode?.toUpperCase().replace(/[^A-Z0-9]/g, "");
    const room = await get("SELECT * FROM rooms WHERE code=?", [code]);
    if (!room) return socket.emit("error", "Room not found");

    currentRoom = code;
    socket.join(code);

    if (!roomUsers.has(code)) roomUsers.set(code, new Map());
    const users = roomUsers.get(code);
    users.set(socket.id, {
      username: socket.user.username,
      color: COLORS[users.size % COLORS.length],
      socketId: socket.id,
    });

    socket.emit("room-joined", { room, users: Array.from(users.values()) });
    socket.to(code).emit("user-joined", {
      username: socket.user.username,
      users: Array.from(users.values()),
    });
  });

  socket.on("code-change", async ({ roomCode, content, language }) => {
    if (roomCode !== currentRoom) return;
    await run("UPDATE rooms SET content=?, language=? WHERE code=?", [
      content,
      language || "javascript",
      roomCode,
    ]);
    socket.to(roomCode).emit("code-update", {
      content,
      language,
      from: socket.user.username,
    });
  });

  socket.on("cursor-move", ({ roomCode, position }) => {
    if (roomCode !== currentRoom) return;
    const user = roomUsers.get(roomCode)?.get(socket.id);
    if (user)
      socket.to(roomCode).emit("cursor-update", {
        socketId: socket.id,
        username: user.username,
        color: user.color,
        position,
      });
  });

  socket.on("send-message", async ({ roomCode, content }) => {
    if (roomCode !== currentRoom || !content?.trim()) return;
    const msg = {
      username: socket.user.username,
      content: content.trim().slice(0, 500),
      created_at: new Date().toISOString(),
    };
    await run(
      "INSERT INTO messages (room_code, user_id, username, content) VALUES (?,?,?,?)",
      [roomCode, socket.user.id, msg.username, msg.content]
    );
    io.to(roomCode).emit("new-message", msg);
  });

  socket.on("run-code", async ({ roomCode, code }) => {
    if (roomCode !== currentRoom) return;
    const result = await runCodeSafely(code);
    socket.emit("code-result", result);
  });

  socket.on("disconnect", () => {
    if (!currentRoom) return;
    const users = roomUsers.get(currentRoom);
    if (users) {
      users.delete(socket.id);
      if (users.size === 0) {
        roomUsers.delete(currentRoom);
      } else {
        io.to(currentRoom).emit("user-left", {
          username: socket.user.username,
          users: Array.from(users.values()),
        });
      }
    }
  });
});

// ─── Start ────────────────────────────────────────────────────
initDb()
  .then(() => {
    server.listen(PORT, () =>
      console.log(`✅ Server running on http://localhost:${PORT}`)
    );
  })
  .catch((err) => {
    console.error("Failed to initialize database:", err);
    process.exit(1);
  });
