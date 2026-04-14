import React, { useState, useEffect, useRef } from "react";

export default function Chat({ messages, roomCode, socket, username }) {
  const [input, setInput] = useState("");
  const bottomRef = useRef(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const send = () => {
    if (!input.trim() || !socket) return;
    socket.emit("send-message", { roomCode, content: input.trim() });
    setInput("");
  };

  const formatTime = (iso) => {
    const d = new Date(iso);
    return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  };

  return (
    <div style={s.root}>
      <div style={s.header}>💬 Chat</div>
      <div style={s.messages}>
        {messages.length === 0 && (
          <div style={s.empty}>No messages yet. Say hi!</div>
        )}
        {messages.map((m, i) => {
          const isMe = m.username === username;
          return (
            <div key={i} style={{...s.msg, ...(isMe ? s.msgMe : {})}}>
              {!isMe && <div style={s.msgUser}>{m.username}</div>}
              <div style={{...s.msgBubble, ...(isMe ? s.bubbleMe : s.bubbleThem)}}>
                {m.content}
              </div>
              <div style={s.msgTime}>{formatTime(m.created_at)}</div>
            </div>
          );
        })}
        <div ref={bottomRef} />
      </div>
      <div style={s.inputRow}>
        <input
          style={s.input}
          placeholder="Type a message..."
          value={input}
          onChange={e => setInput(e.target.value)}
          onKeyDown={e => e.key === "Enter" && send()}
          maxLength={500}
        />
        <button style={s.sendBtn} onClick={send}>↑</button>
      </div>
    </div>
  );
}

const s = {
  root: { flex:1, display:"flex", flexDirection:"column", overflow:"hidden", background:"#0F0F0F" },
  header: { padding:"12px 16px", borderBottom:"1px solid #1A1A1A", fontSize:12, fontWeight:700, color:"#888", letterSpacing:1, textTransform:"uppercase" },
  messages: { flex:1, overflowY:"auto", padding:"12px", display:"flex", flexDirection:"column", gap:8 },
  empty: { color:"#444", fontSize:12, textAlign:"center", marginTop:20 },
  msg: { display:"flex", flexDirection:"column", gap:2, maxWidth:"90%" },
  msgMe: { alignSelf:"flex-end", alignItems:"flex-end" },
  msgUser: { fontSize:10, color:"#666", paddingLeft:2 },
  msgBubble: { padding:"7px 12px", borderRadius:10, fontSize:13, lineHeight:1.4, wordBreak:"break-word" },
  bubbleThem: { background:"#1A1A1A", color:"#DDD", borderRadius:"4px 10px 10px 10px" },
  bubbleMe: { background:"#00331A", color:"#A0FFB0", border:"1px solid #004D26", borderRadius:"10px 4px 10px 10px" },
  msgTime: { fontSize:10, color:"#444", paddingRight:2 },
  inputRow: { display:"flex", gap:8, padding:"10px 12px", borderTop:"1px solid #1A1A1A" },
  input: { flex:1, background:"#1A1A1A", border:"1px solid #2A2A2A", borderRadius:8, padding:"8px 12px", color:"#E0E0E0", fontFamily:"inherit", fontSize:13, outline:"none" },
  sendBtn: { background:"#00FF94", color:"#000", border:"none", borderRadius:8, width:36, height:36, cursor:"pointer", fontWeight:700, fontSize:16, display:"flex", alignItems:"center", justifyContent:"center" },
};
