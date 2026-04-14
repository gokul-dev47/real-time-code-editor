import React, { useState, useEffect, createContext, useContext } from "react";
import { BrowserRouter, Routes, Route, useNavigate, Navigate } from "react-router-dom";
import axios from "axios";
import EditorPage from "./Editor";

const API = "http://localhost:5000";
export const AuthContext = createContext(null);

export function useAuth() { return useContext(AuthContext); }

function AuthScreen() {
  const [mode, setMode] = useState("login");
  const [form, setForm] = useState({ username: "", password: "" });
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const { login } = useAuth();
  const navigate = useNavigate();

  const submit = async () => {
    setError(""); setLoading(true);
    try {
      const { data } = await axios.post(`${API}/auth/${mode}`, form);
      login(data.token, data.username);
      navigate("/dashboard");
    } catch (e) {
      setError(e.response?.data?.error || "Something went wrong");
    } finally { setLoading(false); }
  };

  return (
    <div style={s.page}>
      <div style={s.card}>
        <div style={s.logo}>⟨/⟩</div>
        <h1 style={s.title}>CodeSync</h1>
        <p style={s.sub}>Real-time collaborative coding</p>
        <div style={s.tabs}>
          {["login","register"].map(m => (
            <button key={m} onClick={() => setMode(m)} style={{...s.tab, ...(mode===m ? s.tabActive : {})}}>
              {m.charAt(0).toUpperCase()+m.slice(1)}
            </button>
          ))}
        </div>
        {error && <div style={s.error}>{error}</div>}
        <input style={s.input} placeholder="Username" value={form.username}
          onChange={e => setForm(f=>({...f, username: e.target.value}))}
          onKeyDown={e => e.key==="Enter" && submit()} />
        <input style={s.input} type="password" placeholder="Password" value={form.password}
          onChange={e => setForm(f=>({...f, password: e.target.value}))}
          onKeyDown={e => e.key==="Enter" && submit()} />
        <button style={{...s.btn, opacity: loading ? 0.6 : 1}} onClick={submit} disabled={loading}>
          {loading ? "..." : mode === "login" ? "Sign In" : "Create Account"}
        </button>
      </div>
    </div>
  );
}

function Dashboard() {
  const { username, token, logout } = useAuth();
  const [roomName, setRoomName] = useState("");
  const [joinCode, setJoinCode] = useState("");
  const [created, setCreated] = useState("");
  const [error, setError] = useState("");
  const navigate = useNavigate();

  const createRoom = async () => {
    setError(""); setCreated("");
    if (!roomName.trim()) return setError("Enter a room name");
    try {
      const { data } = await axios.post(`${API}/rooms/create`, { name: roomName },
        { headers: { Authorization: `Bearer ${token}` } });
      setCreated(data.code);
      setRoomName("");
    } catch (e) { setError(e.response?.data?.error || "Error creating room"); }
  };

  const joinRoom = async () => {
    setError("");
    const code = joinCode.trim().toUpperCase();
    if (code.length !== 6) return setError("Enter a valid 6-char room code");
    try {
      await axios.get(`${API}/rooms/${code}`, { headers: { Authorization: `Bearer ${token}` } });
      navigate(`/editor/${code}`);
    } catch (e) { setError(e.response?.data?.error || "Room not found"); }
  };

  return (
    <div style={s.page}>
      <div style={s.dashHeader}>
        <span style={s.logo}>⟨/⟩ <span style={{fontSize:18}}>CodeSync</span></span>
        <span style={s.userBadge}>👤 {username} <button style={s.logoutBtn} onClick={logout}>Sign out</button></span>
      </div>
      <div style={s.dashGrid}>
        <div style={s.card}>
          <h2 style={s.cardTitle}>🆕 New Room</h2>
          <p style={s.cardDesc}>Create a collaborative coding session</p>
          {created && <div style={s.success}>Room created! Code: <strong style={{letterSpacing:3}}>{created}</strong>
            <button style={s.goBtn} onClick={() => navigate(`/editor/${created}`)}>Enter →</button>
          </div>}
          <input style={s.input} placeholder="Room name e.g. 'Interview Prep'" value={roomName}
            onChange={e => setRoomName(e.target.value)} onKeyDown={e => e.key==="Enter" && createRoom()} />
          <button style={s.btn} onClick={createRoom}>Create Room</button>
        </div>
        <div style={s.card}>
          <h2 style={s.cardTitle}>🔗 Join Room</h2>
          <p style={s.cardDesc}>Enter a 6-character room code</p>
          {error && <div style={s.error}>{error}</div>}
          <input style={{...s.input, textTransform:"uppercase", letterSpacing:4, fontSize:18}}
            placeholder="ABC123" maxLength={6} value={joinCode}
            onChange={e => setJoinCode(e.target.value)} onKeyDown={e => e.key==="Enter" && joinRoom()} />
          <button style={s.btn} onClick={joinRoom}>Join Room</button>
        </div>
      </div>
    </div>
  );
}

export default function App() {
  const [auth, setAuth] = useState(() => {
    const token = localStorage.getItem("token");
    const username = localStorage.getItem("username");
    return token ? { token, username } : null;
  });

  const login = (token, username) => {
    localStorage.setItem("token", token);
    localStorage.setItem("username", username);
    setAuth({ token, username });
  };
  const logout = () => {
    localStorage.clear();
    setAuth(null);
  };

  return (
    <AuthContext.Provider value={{ ...auth, login, logout }}>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={auth ? <Navigate to="/dashboard"/> : <AuthScreen/>}/>
          <Route path="/dashboard" element={auth ? <Dashboard/> : <Navigate to="/"/>}/>
          <Route path="/editor/:roomCode" element={auth ? <EditorPage/> : <Navigate to="/"/>}/>
        </Routes>
      </BrowserRouter>
    </AuthContext.Provider>
  );
}

const s = {
  page: { minHeight:"100vh", background:"#0D0D0D", display:"flex", flexDirection:"column", alignItems:"center", justifyContent:"center", fontFamily:"'JetBrains Mono', monospace", color:"#E0E0E0" },
  card: { background:"#161616", border:"1px solid #2A2A2A", borderRadius:12, padding:"40px 48px", width:"100%", maxWidth:420, display:"flex", flexDirection:"column", gap:14 },
  logo: { fontSize:36, textAlign:"center", color:"#00FF94" },
  title: { margin:0, fontSize:28, textAlign:"center", color:"#FFFFFF", fontWeight:700 },
  sub: { margin:0, textAlign:"center", color:"#666", fontSize:13 },
  tabs: { display:"flex", gap:4, background:"#0D0D0D", borderRadius:8, padding:4 },
  tab: { flex:1, padding:"8px 0", border:"none", borderRadius:6, background:"transparent", color:"#666", cursor:"pointer", fontFamily:"inherit", fontSize:14 },
  tabActive: { background:"#1A1A1A", color:"#00FF94" },
  input: { background:"#0D0D0D", border:"1px solid #2A2A2A", borderRadius:8, padding:"12px 16px", color:"#E0E0E0", fontFamily:"inherit", fontSize:14, outline:"none", width:"100%", boxSizing:"border-box" },
  btn: { background:"#00FF94", color:"#000", border:"none", borderRadius:8, padding:"13px", fontFamily:"inherit", fontWeight:700, fontSize:15, cursor:"pointer", width:"100%" },
  error: { background:"#2A1010", border:"1px solid #FF4444", borderRadius:8, padding:"10px 14px", color:"#FF6666", fontSize:13 },
  success: { background:"#102A1A", border:"1px solid #00FF94", borderRadius:8, padding:"10px 14px", color:"#00FF94", fontSize:13, display:"flex", alignItems:"center", gap:10, flexWrap:"wrap" },
  dashHeader: { position:"fixed", top:0, left:0, right:0, background:"#0D0D0D", borderBottom:"1px solid #1A1A1A", padding:"16px 32px", display:"flex", justifyContent:"space-between", alignItems:"center", zIndex:10 },
  dashGrid: { display:"grid", gridTemplateColumns:"1fr 1fr", gap:24, marginTop:100, width:"100%", maxWidth:900, padding:"0 24px", boxSizing:"border-box" },
  cardTitle: { margin:0, fontSize:18, color:"#FFF" },
  cardDesc: { margin:0, fontSize:13, color:"#666" },
  userBadge: { color:"#888", fontSize:14, display:"flex", alignItems:"center", gap:12 },
  logoutBtn: { background:"none", border:"1px solid #333", borderRadius:6, color:"#888", cursor:"pointer", fontFamily:"inherit", padding:"4px 10px", fontSize:12 },
  goBtn: { background:"#00FF94", color:"#000", border:"none", borderRadius:6, padding:"4px 12px", cursor:"pointer", fontWeight:700, fontFamily:"inherit", fontSize:13 },
};
