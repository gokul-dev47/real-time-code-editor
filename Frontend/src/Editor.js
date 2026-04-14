import React, { useEffect, useRef, useState, useCallback } from "react";
import { useParams, useNavigate } from "react-router-dom";
import MonacoEditor from "@monaco-editor/react";
import { io } from "socket.io-client";
import axios from "axios";
import { useAuth } from "./App";
import Chat from "./Chat";

const API = "http://localhost:5000";
const LANGS = ["javascript","typescript","python","java","cpp","html","css","json","markdown"];

export default function EditorPage() {
  const { roomCode } = useParams();
  const { token, username } = useAuth();
  const navigate = useNavigate();

  const [room, setRoom] = useState(null);
  const [users, setUsers] = useState([]);
  const [messages, setMessages] = useState([]);
  const [language, setLanguage] = useState("javascript");
  const [output, setOutput] = useState(null);
  const [running, setRunning] = useState(false);
  const [connected, setConnected] = useState(false);

  const socketRef = useRef(null);
  const editorRef = useRef(null);
  const monacoRef = useRef(null);
  const suppressRef = useRef(false);
  const debounceRef = useRef(null);
  const decorationsRef = useRef([]);

  // Load room data
  useEffect(() => {
    axios.get(`${API}/rooms/${roomCode}`, { headers: { Authorization: `Bearer ${token}` } })
      .then(({ data }) => {
        setRoom(data.room);
        setLanguage(data.room.language || "javascript");
        setMessages(data.messages || []);
      })
      .catch(() => navigate("/dashboard"));
  }, [roomCode, token, navigate]);

  // Socket setup
  useEffect(() => {
    const socket = io("http://localhost:5000", { auth: { token } });
    socketRef.current = socket;

    socket.on("connect", () => {
      setConnected(true);
      socket.emit("join-room", { roomCode });
    });
    socket.on("disconnect", () => setConnected(false));

    socket.on("room-joined", ({ room, users }) => {
      setUsers(users);
      if (room.content && editorRef.current) {
        suppressRef.current = true;
        editorRef.current.setValue(room.content);
        suppressRef.current = false;
      }
    });

    socket.on("user-joined", ({ users }) => setUsers(users));
    socket.on("user-left", ({ users }) => setUsers(users));

    socket.on("code-update", ({ content, language: lang }) => {
      suppressRef.current = true;
      if (editorRef.current) {
        const pos = editorRef.current.getPosition();
        editorRef.current.setValue(content);
        if (pos) editorRef.current.setPosition(pos);
      }
      setLanguage(lang);
      suppressRef.current = false;
    });

    socket.on("cursor-update", ({ socketId, username: uname, color, position }) => {
      if (!editorRef.current || !monacoRef.current) return;
      const existing = decorationsRef.current.find(d => d.socketId === socketId);
      const newDecorations = [{
        range: new monacoRef.current.Range(position.lineNumber, position.column, position.lineNumber, position.column + 1),
        options: {
          className: `cursor-${socketId.slice(0,6)}`,
          beforeContentClassName: `cursor-label-${socketId.slice(0,6)}`,
          stickiness: 1,
          zIndex: 100,
        }
      }];

      // Inject CSS for this cursor color
      const styleId = `cursor-style-${socketId.slice(0,6)}`;
      if (!document.getElementById(styleId)) {
        const style = document.createElement("style");
        style.id = styleId;
        style.textContent = `
          .cursor-${socketId.slice(0,6)} { border-left: 2px solid ${color}; }
          .cursor-label-${socketId.slice(0,6)}::before { content: "${uname}"; background: ${color}; color: #000; font-size: 10px; padding: 1px 4px; border-radius: 3px 3px 3px 0; position: absolute; top: -16px; white-space: nowrap; font-weight: bold; }
        `;
        document.head.appendChild(style);
      }

      const ids = editorRef.current.deltaDecorations(
        existing ? existing.ids : [],
        newDecorations
      );
      if (existing) { existing.ids = ids; }
      else { decorationsRef.current.push({ socketId, ids }); }
    });

    socket.on("new-message", msg => setMessages(prev => [...prev, msg]));
    socket.on("code-result", ({ output, error }) => {
      setOutput({ text: output, isError: !!error, errorMsg: error });
      setRunning(false);
    });
    socket.on("error", msg => { console.error("Socket error:", msg); navigate("/dashboard"); });

    return () => { socket.disconnect(); };
  }, [roomCode, token, navigate]);

  const handleEditorMount = (editor, monaco) => {
    editorRef.current = editor;
    monacoRef.current = monaco;

    editor.onDidChangeModelContent(() => {
      if (suppressRef.current) return;
      clearTimeout(debounceRef.current);
      debounceRef.current = setTimeout(() => {
        const content = editor.getValue();
        socketRef.current?.emit("code-change", { roomCode, content, language });
      }, 100);
    });

    editor.onDidChangeCursorPosition(({ position }) => {
      socketRef.current?.emit("cursor-move", { roomCode, position });
    });
  };

  const runCode = useCallback(() => {
    if (!editorRef.current || running) return;
    setRunning(true);
    setOutput(null);
    socketRef.current?.emit("run-code", { roomCode, code: editorRef.current.getValue() });
  }, [roomCode, running]);

  const changeLanguage = (lang) => {
    setLanguage(lang);
    if (editorRef.current) {
      const content = editorRef.current.getValue();
      socketRef.current?.emit("code-change", { roomCode, content, language: lang });
    }
  };

  if (!room) return <div style={{background:"#0D0D0D",height:"100vh",display:"flex",alignItems:"center",justifyContent:"center",color:"#00FF94",fontFamily:"monospace"}}>Connecting...</div>;

  return (
    <div style={s.root}>
      {/* Header */}
      <div style={s.header}>
        <div style={s.headerLeft}>
          <button style={s.backBtn} onClick={() => navigate("/dashboard")}>← Dashboard</button>
          <span style={s.roomName}>{room.name}</span>
          <code style={s.roomCode}>{roomCode}</code>
          <span style={{...s.dot, background: connected ? "#00FF94" : "#FF4444"}}/>
        </div>
        <div style={s.headerRight}>
          <div style={s.userList}>
            {users.map((u, i) => (
              <span key={i} style={{...s.userPill, borderColor: u.color, color: u.color}}>
                {u.username === username ? `${u.username} (you)` : u.username}
              </span>
            ))}
          </div>
          <select style={s.langSelect} value={language} onChange={e => changeLanguage(e.target.value)}>
            {LANGS.map(l => <option key={l} value={l}>{l}</option>)}
          </select>
          <button style={{...s.runBtn, opacity: running ? 0.6 : 1}} onClick={runCode} disabled={running || language !== "javascript"} title={language !== "javascript" ? "Only JS execution supported" : "Run"}>
            {running ? "⏳ Running..." : "▶ Run"}
          </button>
        </div>
      </div>

      {/* Main */}
      <div style={s.main}>
        <div style={s.editorWrap}>
          <MonacoEditor
            height="100%"
            language={language}
            theme="vs-dark"
            onMount={handleEditorMount}
            options={{
              fontSize: 14,
              fontFamily: "'JetBrains Mono', 'Fira Code', monospace",
              minimap: { enabled: false },
              scrollBeyondLastLine: false,
              wordWrap: "on",
              tabSize: 2,
              cursorBlinking: "smooth",
              renderLineHighlight: "gutter",
              lineNumbersMinChars: 3,
            }}
          />
        </div>

        <div style={s.sidebar}>
          <Chat messages={messages} roomCode={roomCode} socket={socketRef.current} username={username} />
          {output !== null && (
            <div style={s.outputPanel}>
              <div style={s.outputHeader}>
                <span>Output</span>
                <button style={s.closeBtn} onClick={() => setOutput(null)}>✕</button>
              </div>
              {output.isError && <div style={s.outputError}>⚠ {output.errorMsg}</div>}
              <pre style={s.outputText}>{output.text || "(no output)"}</pre>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

const s = {
  root: { height:"100vh", display:"flex", flexDirection:"column", background:"#0D0D0D", fontFamily:"'JetBrains Mono', monospace", color:"#E0E0E0", overflow:"hidden" },
  header: { display:"flex", justifyContent:"space-between", alignItems:"center", padding:"10px 20px", background:"#111", borderBottom:"1px solid #222", flexShrink:0, gap:12, flexWrap:"wrap" },
  headerLeft: { display:"flex", alignItems:"center", gap:12 },
  headerRight: { display:"flex", alignItems:"center", gap:10 },
  backBtn: { background:"none", border:"1px solid #333", borderRadius:6, color:"#888", cursor:"pointer", fontFamily:"inherit", padding:"5px 12px", fontSize:12 },
  roomName: { fontWeight:700, fontSize:15, color:"#FFF" },
  roomCode: { background:"#1A1A1A", border:"1px solid #333", borderRadius:6, padding:"3px 10px", color:"#00FF94", fontSize:13, letterSpacing:2 },
  dot: { width:8, height:8, borderRadius:"50%", display:"inline-block" },
  userList: { display:"flex", gap:6, flexWrap:"wrap" },
  userPill: { border:"1px solid", borderRadius:20, padding:"2px 10px", fontSize:11 },
  langSelect: { background:"#1A1A1A", border:"1px solid #333", borderRadius:6, color:"#E0E0E0", fontFamily:"inherit", padding:"5px 10px", fontSize:13, cursor:"pointer" },
  runBtn: { background:"#00FF94", color:"#000", border:"none", borderRadius:6, padding:"6px 18px", fontFamily:"inherit", fontWeight:700, fontSize:13, cursor:"pointer" },
  main: { flex:1, display:"flex", overflow:"hidden" },
  editorWrap: { flex:1, overflow:"hidden" },
  sidebar: { width:300, display:"flex", flexDirection:"column", borderLeft:"1px solid #1A1A1A", overflow:"hidden" },
  outputPanel: { borderTop:"1px solid #1A1A1A", background:"#0A1A0A", maxHeight:200, display:"flex", flexDirection:"column" },
  outputHeader: { display:"flex", justifyContent:"space-between", alignItems:"center", padding:"8px 12px", borderBottom:"1px solid #1A3A1A", color:"#00FF94", fontSize:12, fontWeight:700 },
  closeBtn: { background:"none", border:"none", color:"#666", cursor:"pointer", fontSize:14 },
  outputError: { padding:"6px 12px", color:"#FF6666", fontSize:12, borderBottom:"1px solid #2A1A1A" },
  outputText: { margin:0, padding:"8px 12px", fontSize:12, color:"#A0FFA0", overflow:"auto", flex:1 },
};
