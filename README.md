# CodeSync — Real-time Collaborative Code Editor

A full-stack web application that lets multiple developers write and run code together in real time — similar to Google Docs, but for code.

Built with **React**, **Node.js**, **Socket.io**, and **Monaco Editor** (the same editor that powers VS Code).

---

## Features

- **Real-time collaboration** — Code changes sync instantly across all connected users via WebSockets
- **Live cursor tracking** — See every collaborator's cursor position with a unique color and name label
- **Room system** — Create a room and share a 6-character code for others to join
- **In-room chat** — Persistent per-room messaging, stored in SQLite
- **Code execution** — Run JavaScript safely in an isolated Worker thread (no third-party sandbox)
- **Multi-language editor** — Syntax highlighting for JS, TypeScript, Python, Java, C++, HTML, CSS and more
- **JWT authentication** — Register/login with hashed passwords and signed tokens
- **Security hardened** — Helmet headers, CORS, rate limiting, input sanitization

---

## Tech Stack

| Layer | Technology |
|---|---|
| Frontend | React 18, React Router v6, Monaco Editor, Socket.io-client, Axios |
| Backend | Node.js, Express, Socket.io |
| Database | SQLite (via sqlite3) |
| Auth | JWT (jsonwebtoken), bcryptjs |
| Security | Helmet, express-rate-limit, Node worker_threads |

---

## Project Structure

```
codesync/
├── Backend/
│   ├── server.js        # Express app, Socket.io events, code execution
│   ├── database.js      # SQLite helpers (users, rooms, messages)
│   ├── package.json
│   └── .env.example     # Copy to .env before running
├── Frontend/
│   ├── public/
│   │   └── index.html
│   ├── src/
│   │   ├── App.js       # Auth screens, Dashboard, routing
│   │   ├── Editor.js    # Monaco editor, socket logic, cursor overlays
│   │   ├── Chat.js      # Real-time chat sidebar
│   │   └── index.js
│   └── package.json
├── .gitignore
└── README.md
```

---

## Getting Started

### Prerequisites

- Node.js v18 or higher
- npm

### 1. Clone the repo

```bash
git clone https://github.com/YOUR_USERNAME/codesync.git
cd codesync
```

### 2. Set up the Backend

```bash
cd Backend

# Install dependencies
npm install

# Create your environment file
cp .env.example .env

# Edit .env — generate a strong JWT secret:
# node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"
```

Open `.env` and set `JWT_SECRET` to the generated value.

```bash
# Start the server
npm run dev       # with auto-reload (nodemon)
# or
npm start         # production
```

Server runs at `http://localhost:5000`

### 3. Set up the Frontend

Open a new terminal:

```bash
cd Frontend
npm install
npm start
```

Frontend runs at `http://localhost:3000`

### 4. Test collaboration

Open `http://localhost:3000` in **two separate browser windows**, register two accounts, create a room in one window, and join with the code in the other.

---

## How It Works

### Real-time sync

```
User A types code
  → debounced 100ms
  → socket.emit("code-change")
  → server broadcasts to all others in room
  → User B's editor updates silently (cursor position preserved)
```

### Safe code execution

Code runs in a **Node.js Worker thread** using the built-in `vm` module with a restricted context (no `require`, no `process`, no `fs`). The thread is force-terminated after 5 seconds. This replaced the abandoned `vm2` package which had critical sandbox-escape vulnerabilities.

### Authentication flow

```
Register/Login → bcrypt password hash → JWT signed with secret
  → token stored in localStorage
  → sent as Authorization: Bearer <token> on every request
  → Socket.io handshake also verified via JWT
```

---

## Security Notes

- Passwords hashed with bcrypt (cost factor 12)
- JWT secret **must** be set via environment variable — server refuses to start without it
- Rate limited to 50 requests/minute per IP
- All user input sanitized and length-capped
- Helmet sets secure HTTP headers
- CORS restricted to the frontend origin
- Code sandbox uses OS-level Worker thread isolation (no untrusted third-party packages)

---

## Environment Variables

| Variable | Required | Default | Description |
|---|---|---|---|
| `JWT_SECRET` | ✅ Yes | — | Secret key for signing JWTs. Must be long and random. |
| `PORT` | No | `5000` | Port the backend listens on |
| `CLIENT_ORIGIN` | No | `http://localhost:3000` | Allowed CORS origin |

---

## License

MIT
