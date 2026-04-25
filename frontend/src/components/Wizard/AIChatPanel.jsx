import { useState, useRef, useEffect, useCallback } from "react";
import { MessageCircle, X, Send, Paperclip, ArrowUp } from "lucide-react";
import { useAuth } from "../../contexts/AuthContext";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

/* ─── Injected global styles ─────────────────────────────────────────────── */
const STYLES = `
  @keyframes orbPulse {
    0%, 100% { opacity: 0.6; transform: scale(1); }
    50%       { opacity: 1;   transform: scale(1.08); }
  }
  @keyframes lineGrow {
    from { width: 0; }
    to   { width: 100%; }
  }
  @keyframes dotBounce {
    0%, 80%, 100% { transform: translateY(0)  scale(0.85); opacity: 0.3; }
    40%            { transform: translateY(-6px) scale(1.1);  opacity: 0.9; }
  }
  @keyframes aiAvatarPulse {
    0%, 100% { box-shadow: 0 0 0 0 rgba(124,58,237,0.6); }
    50%       { box-shadow: 0 0 0 4px rgba(124,58,237,0);  }
  }
  @keyframes fabPulse {
    0%, 100% { box-shadow: 0 0 24px rgba(124,58,237,0.5); }
    50%       { box-shadow: 0 0 36px rgba(124,58,237,0.8); }
  }
  .ai-chat-scroll::-webkit-scrollbar        { width: 3px; }
  .ai-chat-scroll::-webkit-scrollbar-track  { background: transparent; }
  .ai-chat-scroll::-webkit-scrollbar-thumb  { background: rgba(124,58,237,0.3); border-radius: 2px; }
  .ai-chat-scroll                           { scrollbar-width: thin; scrollbar-color: rgba(124,58,237,0.3) transparent; }
  .ai-textarea::placeholder { color: rgba(255,255,255,0.2); }
  .ai-textarea:focus        { outline: none; }
  .ai-textarea               { scrollbar-width: none; }
  .ai-textarea::-webkit-scrollbar { display: none; }
  .ai-input-box              { transition: border-color 0.2s, box-shadow 0.2s; }
  .ai-input-box:focus-within {
    border-color: rgba(124,58,237,0.3) !important;
    box-shadow: 0 0 0 3px rgba(124,58,237,0.1) !important;
  }
  .attach-btn-ai:hover { color: rgba(255,255,255,0.9) !important; background: rgba(255,255,255,0.05) !important; }
  .fab-ai:hover { transform: scale(1.05) !important; }
  .send-btn-ai { transition: background 0.2s, color 0.2s, box-shadow 0.2s; }

  /* Markdown styles */
  .ai-message {
    font-family: 'Inter', sans-serif;
    font-size: 13px;
    line-height: 1.65;
    word-break: break-word;
  }
  .ai-message p { margin: 0 0 0.75rem 0; }
  .ai-message p:last-child { margin-bottom: 0; }
  .ai-message strong { color: #ffffff; font-weight: 600; }
  .ai-message em { font-style: italic; opacity: 0.9; }
  .ai-message ul, .ai-message ol { margin: 0.5rem 0 0.75rem; padding-left: 1.5rem; }
  .ai-message li { margin-bottom: 0.25rem; }
  .ai-message h1, .ai-message h2, .ai-message h3, .ai-message h4 {
    color: #ffffff;
    margin: 1.25rem 0 0.5rem 0;
    font-weight: 600;
  }
  .ai-message h1 { font-size: 1.2em; }
  .ai-message h2 { font-size: 1.1em; }
  .ai-message h3 { font-size: 1.05em; }
  .ai-message a { color: #a78bfa; text-decoration: none; }
  .ai-message a:hover { text-decoration: underline; }
  .ai-message code {
    background: rgba(0,0,0,0.3);
    padding: 0.15rem 0.3rem;
    border-radius: 4px;
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.9em;
    color: #cbd5e1;
  }
  .ai-message pre {
    background: rgba(0,0,0,0.4);
    padding: 0.75rem;
    border-radius: 8px;
    overflow-x: auto;
    margin: 0.75rem 0;
    border: 1px solid rgba(255,255,255,0.05);
  }
  .ai-message pre code {
    background: none;
    padding: 0;
    border-radius: 0;
  }
  .ai-message table {
    width: 100%;
    border-collapse: collapse;
    margin: 1rem 0;
    font-size: 0.95em;
  }
  .ai-message th, .ai-message td {
    padding: 0.5rem 0.75rem;
    border: 1px solid rgba(255,255,255,0.1);
    text-align: left;
  }
  .ai-message th {
    background: rgba(255,255,255,0.05);
    font-weight: 600;
    color: #ffffff;
  }
`;

/* ─── Typing indicator ───────────────────────────────────────────────────── */
function TypingDots() {
  return (
    <div style={{ display:"flex", alignItems:"center", gap:8, padding:"4px 0" }}>
      <span style={{
        width:8, height:8, borderRadius:"50%", background:"#7c3aed", flexShrink:0,
        animation:"aiAvatarPulse 2s ease-in-out infinite",
      }} />
      <div style={{
        background:"#0d0d14", border:"1px solid rgba(124,58,237,0.15)",
        borderRadius:"12px 12px 12px 2px", padding:"12px 16px",
        display:"flex", alignItems:"center", gap:6,
      }}>
        {[0, 0.15, 0.30].map((d, i) => (
          <span key={i} style={{
            width:6, height:6, borderRadius:"50%",
            background:"rgba(255,255,255,0.9)", display:"inline-block",
            animation:`dotBounce 1.2s ease-in-out ${d}s infinite`,
          }} />
        ))}
        <span style={{ color:"rgba(255,255,255,0.5)", fontSize:12, fontFamily:"'Inter',sans-serif", marginLeft:6 }}>
          Thinking
        </span>
      </div>
    </div>
  );
}

/* ─── Background orbs ────────────────────────────────────────────────────── */
function Orbs() {
  return (
    <div style={{ position:"absolute", inset:0, overflow:"hidden", pointerEvents:"none", zIndex:0 }}>
      {[
        { top:0,   left:"25%", size:384, bg:"rgba(124,58,237,0.10)", blur:128, delay:"0s"      },
        { bottom:0,right:"25%",size:384, bg:"rgba(99,102,241,0.10)", blur:128, delay:"0.7s"    },
        { top:"25%",right:"33%",size:256, bg:"rgba(192,38,211,0.10)", blur:96,  delay:"1.0s"    },
      ].map((o, i) => (
        <div key={i} style={{
          position:"absolute",
          top:    o.top    ?? "auto",
          bottom: o.bottom ?? "auto",
          left:   o.left   ?? "auto",
          right:  o.right  ?? "auto",
          width:  o.size,
          height: o.size,
          borderRadius:"50%",
          background: o.bg,
          filter:    `blur(${o.blur}px)`,
          animation: `orbPulse 4s ease-in-out ${o.delay} infinite`,
        }} />
      ))}
    </div>
  );
}

/* ─── Empty state ────────────────────────────────────────────────────────── */
function EmptyState() {
  return (
    <div style={{
      flex:1, display:"flex", flexDirection:"column",
      alignItems:"center", justifyContent:"center",
      padding:"0 32px", textAlign:"center", position:"relative", zIndex:1,
    }}>
      <h2 style={{
        margin:"0 0 12px",
        fontSize:24, fontWeight:500, letterSpacing:"-0.02em",
        fontFamily:"'Inter',sans-serif",
        background:"linear-gradient(to right, rgba(255,255,255,0.9), rgba(255,255,255,0.4))",
        WebkitBackgroundClip:"text",
        WebkitTextFillColor:"transparent",
        backgroundClip:"text",
      }}>
        How can I help?
      </h2>
      <p style={{
        margin:0, color:"rgba(255,255,255,0.4)", fontSize:13,
        fontFamily:"'Inter',sans-serif", letterSpacing:0,
      }}>
        Ask about your bias results
      </p>
      {/* Animated gradient line */}
      <div style={{ marginTop:20, width:"100%", maxWidth:220, height:1, position:"relative", overflow:"hidden" }}>
        <div style={{
          height:1,
          background:"linear-gradient(to right, transparent, rgba(255,255,255,0.2), transparent)",
          animation:"lineGrow 0.8s ease-out forwards",
        }} />
      </div>
    </div>
  );
}

/* ─── File chip ──────────────────────────────────────────────────────────── */
function FileChip({ name, onRemove }) {
  return (
    <div style={{
      display:"inline-flex", alignItems:"center", gap:6,
      background:"rgba(124,58,237,0.12)",
      border:"1px solid rgba(124,58,237,0.25)",
      borderRadius:8, padding:"4px 10px",
      fontSize:12, color:"#a78bfa", fontFamily:"'Inter',sans-serif",
    }}>
      <Paperclip size={11} />
      <span style={{ maxWidth:160, overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" }}>{name}</span>
      <button onClick={onRemove} style={{ background:"none", border:"none", color:"#a78bfa", cursor:"pointer", padding:0, display:"flex" }}>
        <X size={11} />
      </button>
    </div>
  );
}

/* ─── Main component ─────────────────────────────────────────────────────── */
export default function AIChatPanel({ evaluationId, isOpen, onToggle }) {
  const { token } = useAuth();
  const [messages, setMessages] = useState([]);
  const [input, setInput]       = useState("");
  const [loading, setLoading]   = useState(false);
  const [files, setFiles]       = useState([]);
  const [inputFocused, ]        = useState(false);
  const [isMobile, setIsMobile] = useState(window.innerWidth < 768);

  const bottomRef   = useRef(null);
  const textareaRef = useRef(null);
  const fileInputRef= useRef(null);

  const isLoaded = useRef(false);
  const prevEvalId = useRef(evaluationId);

  /* Robust single-effect Persist / Load */
  useEffect(() => {
    if (evaluationId !== prevEvalId.current) {
      isLoaded.current = false;
      prevEvalId.current = evaluationId;
    }

    if (!evaluationId) return;

    const key = `chat_history_${evaluationId}`;

    if (!isLoaded.current) {
      // LOAD phase
      try {
        const saved = localStorage.getItem(key);
        if (saved) {
          setMessages(JSON.parse(saved));
        } else {
          setMessages([]);
        }
      } catch {
        setMessages([]);
      }
      isLoaded.current = true;
    } else {
      // SAVE phase
      try {
        localStorage.setItem(key, JSON.stringify(messages));
      } catch {}
    }
  }, [messages, evaluationId]);

  /* Mobile detect */
  useEffect(() => {
    const h = () => setIsMobile(window.innerWidth < 768);
    window.addEventListener("resize", h);
    return () => window.removeEventListener("resize", h);
  }, []);

  /* Scroll */
  useEffect(() => {
    if (isOpen) setTimeout(() => bottomRef.current?.scrollIntoView({ behavior:"smooth" }), 50);
  }, [messages, isOpen]);

  /* Auto-resize textarea */
  const autoResize = useCallback(() => {
    const ta = textareaRef.current;
    if (!ta) return;
    ta.style.height = "auto";
    ta.style.height = Math.min(ta.scrollHeight, 200) + "px";
  }, []);
  useEffect(() => { autoResize(); }, [input, autoResize]);

  const sendMessage = async () => {
    const trimmed = input.trim();
    if (!trimmed || loading) return;
    setMessages(p => [...p, { role:"user", text:trimmed }]);
    setInput(""); setFiles([]);
    setLoading(true);
    try {
      const res = await fetch(`/api/evaluations/${evaluationId}/chat`, {
        method:"POST",
        headers:{ "Content-Type":"application/json", Authorization:`Bearer ${token}` },
        body:JSON.stringify({ message:trimmed }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Chat failed");
      setMessages(p => [...p, { role:"model", text:data.reply }]);
    } catch (err) {
      setMessages(p => [...p, { role:"model", text:`⚠️ ${err.message}` }]);
    } finally { setLoading(false); }
  };

  const handleKeyDown = (e) => {
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendMessage(); }
  };

  const handleFile = (e) => {
    const picked = Array.from(e.target.files || []);
    setFiles(prev => [...prev, ...picked].slice(0, 5));
    e.target.value = "";
  };

  const canSend = input.trim().length > 0 && !loading;

  /* ── Panel geometry ── */
  const panelStyle = isMobile
    ? {
        position:"fixed", bottom:0, left:0, right:0, zIndex:1200,
        height:"90vh",
        transform: isOpen ? "translateY(0)" : "translateY(100%)",
        transition:"transform 350ms cubic-bezier(0.16,1,0.3,1)",
        borderRadius:"20px 20px 0 0",
        background:"#05050a",
        border:"1px solid rgba(124,58,237,0.2)",
        display:"flex", flexDirection:"column", overflow:"hidden",
        boxShadow:"0 -8px 40px rgba(0,0,0,0.6)",
      }
    : {
        position:"fixed", top:0, right:0, bottom:0, zIndex:1100,
        width: isOpen ? "42%" : "0%",
        minWidth: isOpen ? "340px" : 0,
        maxWidth:"620px",
        overflow:"hidden",
        transition:"width 350ms cubic-bezier(0.16,1,0.3,1), min-width 350ms cubic-bezier(0.16,1,0.3,1)",
        borderLeft:"1px solid rgba(124,58,237,0.2)",
        background:"#05050a",
        display:"flex", flexDirection:"column",
      };

  const showEmpty = messages.length === 0 && !loading;

  return (
    <>
      <style>{STYLES}</style>

      {/* ── FAB ── */}
      <button
        className="fab-ai"
        onClick={onToggle}
        title="AI Assistant"
        style={{
          position:"fixed",
          bottom:"1.5rem",
          right: isOpen && !isMobile ? "calc(42% + 1.5rem)" : "1.5rem",
          zIndex:1300,
          width:52, height:52, borderRadius:"50%",
          background: isOpen ? "#0d0d14" : "#7c3aed",
          border: isOpen ? "1px solid rgba(124,58,237,0.4)" : "none",
          cursor:"pointer",
          display:"flex", alignItems:"center", justifyContent:"center",
          animation: isOpen ? "none" : "fabPulse 2.5s ease-in-out infinite",
          transition:"all 350ms cubic-bezier(0.16,1,0.3,1)",
        }}
      >
        {isOpen ? <X size={20} color="#a78bfa" /> : <MessageCircle size={22} color="#fff" />}
      </button>

      {/* ── Panel ── */}
      <div style={panelStyle}>
        <Orbs />

        {/* Header */}
        <div style={{
          padding:"16px 20px 14px",
          borderBottom:"1px solid rgba(255,255,255,0.05)",
          flexShrink:0, zIndex:1, position:"relative",
          display:"flex", alignItems:"center", justifyContent:"space-between",
        }}>
          <div>
            <div style={{ color:"#ffffff", fontFamily:"'Inter',sans-serif", fontSize:14, fontWeight:600, WebkitFontSmoothing:"antialiased" }}>
              AI Assistant
            </div>
            <div style={{ color:"#64748b", fontFamily:"'Inter',sans-serif", fontSize:12, marginTop:2 }}>
              Ask about your bias results
            </div>
          </div>
          <button onClick={onToggle} style={{ background:"none", border:"none", color:"#475569", cursor:"pointer", padding:4, display:"flex", transition:"color 0.15s" }}
            onMouseEnter={e => e.currentTarget.style.color="#ffffff"}
            onMouseLeave={e => e.currentTarget.style.color="#475569"}>
            <X size={16} />
          </button>
        </div>

        {/* Messages / empty state */}
        <div className="ai-chat-scroll" style={{
          flex:1, overflowY:"auto", position:"relative",
          display:"flex", flexDirection:"column",
        }}>
          {showEmpty
            ? <EmptyState />
            : (
              <div style={{ padding:"16px 20px", display:"flex", flexDirection:"column", gap:12, zIndex:1, position:"relative" }}>
                {messages.map((msg, i) => (
                  <div key={i} style={{
                    display:"flex",
                    flexDirection: msg.role === "user" ? "row-reverse" : "row",
                    alignItems:"flex-start", gap:8,
                  }}>
                    {msg.role === "model" && (
                      <span style={{
                        width:8, height:8, borderRadius:"50%", background:"#7c3aed",
                        flexShrink:0, marginTop:6,
                        animation:"aiAvatarPulse 2s ease-in-out infinite",
                      }} />
                    )}
                    <div className="ai-message" style={{
                      maxWidth: msg.role === "user" ? "75%" : "85%",
                      background: msg.role === "user" ? "#7c3aed" : "#0d0d14",
                      border: msg.role === "user" ? "none" : "1px solid rgba(124,58,237,0.15)",
                      borderRadius: msg.role === "user" ? "12px 12px 2px 12px" : "12px 12px 12px 2px",
                      padding:"10px 14px",
                      color: msg.role === "user" ? "#ffffff" : "#e2e8f0",
                      WebkitFontSmoothing:"antialiased",
                    }}>
                      {msg.role === "model" ? (
                        <ReactMarkdown remarkPlugins={[remarkGfm]}>
                          {msg.text}
                        </ReactMarkdown>
                      ) : (
                        <div style={{ whiteSpace: "pre-wrap" }}>{msg.text}</div>
                      )}
                    </div>
                  </div>
                ))}
                {loading && <TypingDots />}
                <div ref={bottomRef} />
              </div>
            )
          }
        </div>

        {/* Input area */}
        <div style={{ padding:"12px 16px 16px", flexShrink:0, zIndex:1, position:"relative" }}>
          {/* File chips */}
          {files.length > 0 && (
            <div style={{ display:"flex", flexWrap:"wrap", gap:6, marginBottom:8 }}>
              {files.map((f, i) => (
                <FileChip key={i} name={f.name} onRemove={() => setFiles(prev => prev.filter((_, j) => j !== i))} />
              ))}
            </div>
          )}

          {/* Glass input box */}
          <div
            className="ai-input-box"
            style={{
              backdropFilter:"blur(20px)",
              WebkitBackdropFilter:"blur(20px)",
              background:"rgba(255,255,255,0.02)",
              border:"1px solid rgba(255,255,255,0.05)",
              borderRadius:16,
              boxShadow:"0 25px 50px rgba(0,0,0,0.5)",
              overflow:"hidden",
            }}
          >
            {/* Textarea */}
            <div style={{ padding:"14px 16px 8px" }}>
              <textarea
                ref={textareaRef}
                className="ai-textarea"
                value={input}
                onChange={e => { setInput(e.target.value); autoResize(); }}
                onKeyDown={handleKeyDown}
                placeholder="Ask about your model's bias..."
                rows={1}
                disabled={loading}
                style={{
                  width:"100%", boxSizing:"border-box",
                  background:"transparent", border:"none",
                  color:"rgba(255,255,255,0.9)",
                  fontFamily:"'Inter',sans-serif", fontSize:13, lineHeight:1.6,
                  resize:"none", minHeight:60, maxHeight:200,
                  WebkitFontSmoothing:"antialiased",
                  display:"block",
                }}
              />
            </div>

            {/* Bottom bar */}
            <div style={{
              borderTop:"1px solid rgba(255,255,255,0.05)",
              padding:"10px 12px",
              display:"flex", alignItems:"center", justifyContent:"space-between",
            }}>
              {/* Left: attachment */}
              <div style={{ display:"flex", gap:4 }}>
                <input ref={fileInputRef} type="file" multiple style={{ display:"none" }} onChange={handleFile} />
                <button
                  className="attach-btn-ai"
                  onClick={() => fileInputRef.current?.click()}
                  title="Attach file"
                  style={{
                    background:"none", border:"none",
                    color:"rgba(255,255,255,0.4)",
                    cursor:"pointer", padding:8, borderRadius:8,
                    display:"flex", alignItems:"center",
                    transition:"color 0.15s, background 0.15s",
                  }}
                >
                  <Paperclip size={15} />
                </button>
              </div>

              {/* Right: send */}
              <button
                className="send-btn-ai"
                onClick={sendMessage}
                disabled={!canSend}
                style={{
                  display:"flex", alignItems:"center", gap:6,
                  padding:"7px 14px", borderRadius:8, border:"none",
                  background: canSend ? "#ffffff" : "rgba(255,255,255,0.05)",
                  color:      canSend ? "#0a0a0b" : "rgba(255,255,255,0.4)",
                  boxShadow:  canSend ? "0 0 20px rgba(255,255,255,0.1)" : "none",
                  fontFamily:"'Inter',sans-serif", fontSize:13, fontWeight:500,
                  cursor: canSend ? "pointer" : "not-allowed",
                  WebkitFontSmoothing:"antialiased",
                }}
              >
                <Send size={13} />
                Send
              </button>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
