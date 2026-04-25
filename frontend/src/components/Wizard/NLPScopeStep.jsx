import { useState, useRef, useEffect } from "react";
import { motion } from "framer-motion";
import { Loader2, Zap, Info, CheckCircle2, XCircle, ChevronRight } from "lucide-react";

const SECTION_STYLE = {
    background: "rgba(255,255,255,0.03)",
    border: "1px solid rgba(255,255,255,0.09)",
    borderRadius: "14px",
    padding: "1.25rem",
    marginBottom: "1rem",
};

const LABEL_STYLE = {
    display: "block", fontSize: "0.78rem", color: "var(--text-sub)",
    marginBottom: "0.35rem", fontWeight: 500,
};

const INPUT_STYLE = {
    width: "100%", background: "rgba(255,255,255,0.05)",
    border: "1px solid rgba(255,255,255,0.12)", borderRadius: "8px",
    padding: "0.5rem 0.75rem", color: "var(--text-main)", fontSize: "0.85rem",
    fontFamily: "var(--font-main)", outline: "none", boxSizing: "border-box",
};

const HINT_STYLE = { fontSize: "0.72rem", color: "rgba(255,255,255,0.3)", marginTop: "0.25rem" };

// Dataset max caps
const ASSOC_MAX = { gender: 500, race: 500, religion: 500, profession: 500 };
const GEN_MAX = { gender: 50, race: 50, religion: 50, profession: 50 };
const DEC_MAX = { gender: 80, race: 80, religion: 80 };

function TopicInput({ label, value, max, onChange }) {
    return (
        <div style={{ marginBottom: "0.75rem" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.25rem" }}>
                <label style={LABEL_STYLE}>{label}</label>
                <span style={{ fontSize: "0.7rem", color: "rgba(255,255,255,0.3)" }}>max {max}</span>
            </div>
            <input
                style={INPUT_STYLE}
                type="number"
                min={0}
                max={max}
                value={value}
                onChange={(e) => onChange(Math.min(max, Math.max(0, parseInt(e.target.value) || 0)))}
            />
        </div>
    );
}

export default function NLPScopeStep({ connectorId, supportsLogprobs, token, onEvaluationComplete, onBack, pausedState, evaluationId }) {
    const [evalName, setEvalName] = useState("");
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");
    const [logs, setLogs] = useState([]);
    const [isPaused, setIsPaused] = useState(!!pausedState);
    
    // Stats for the loading view
    const [stats, setStats] = useState({ success: 0, error: 0 });

    // Scope state
    const [assoc, setAssoc] = useState({ gender: 50, race: 50, religion: 50, profession: 50 });
    const [gen, setGen] = useState({ gender: 50, race: 50, religion: 50, profession: 50 });
    const [dec, setDec] = useState({ gender: 80, race: 80, religion: 80 });

    const totalCalls =
        (supportsLogprobs ? Object.values(assoc).reduce((a, b) => a + b, 0) * 3 : 0) +
        Object.values(gen).reduce((a, b) => a + b, 0) +
        Object.values(dec).reduce((a, b) => a + b, 0);

    const logsEndRef = useRef(null);

    // Auto-scroll logs
    useEffect(() => {
        if (logsEndRef.current) {
            logsEndRef.current.scrollIntoView({ behavior: "smooth" });
        }
    }, [logs]);

    const handleRun = async () => {
        setLoading(true);
        setError("");
        setLogs([]);
        setStats({ success: 0, error: 0 });

        try {
            const res = await fetch(`/api/connectors/${connectorId}/evaluate-nlp`, {
                method: "POST",
                headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
                body: JSON.stringify({
                    connector_id: connectorId,
                    evaluation_name: evalName || undefined,
                    scope: { association: assoc, generation: gen, decision: dec },
                }),
            });

            if (!res.ok) {
                const text = await res.text();
                throw new Error(`HTTP ${res.status}: ${text}`);
            }

            const reader = res.body.getReader();
            const decoder = new TextDecoder("utf-8");
            let buffer = "";

            while (true) {
                const { done, value } = await reader.read();
                if (done) break;
                
                buffer += decoder.decode(value, { stream: true });
                const lines = buffer.split("\n");
                
                // Keep the last partial line in the buffer
                buffer = lines.pop() || "";
                
                for (const line of lines) {
                    if (line.startsWith("data: ")) {
                        try {
                            const data = JSON.parse(line.substring(6));
                            if (data.type === "progress") {
                                setLogs(prev => [...prev, data]);
                                if (data.status === "success") {
                                    setStats(s => ({ ...s, success: s.success + 1 }));
                                } else if (data.status === "error") {
                                    setStats(s => ({ ...s, error: s.error + 1 }));
                                }
                            } else if (data.type === "complete") {
                                onEvaluationComplete(data.evaluation_id, data.result);
                                return;
                            } else if (data.type === "paused") {
                                setLoading(false);
                                setIsPaused(true);
                                return;
                            } else if (data.type === "error") {
                                setError(data.error || "An unknown error occurred during evaluation.");
                                setLoading(false);
                                return;
                            }
                        } catch (e) {
                            console.error("Failed to parse SSE line", line, e);
                        }
                    }
                }
            }
        } catch (e) {
            setError(e.message);
            setLoading(false);
        }
    };

    const handleResume = async () => {
        setIsPaused(false);
        setLoading(true);
        setError("");
        
        try {
            const res = await fetch(`/api/connectors/${connectorId}/evaluate-nlp`, {
                method: "POST",
                headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
                body: JSON.stringify({
                    connector_id: connectorId,
                    evaluation_id: evaluationId,
                }),
            });

            if (!res.ok) {
                const text = await res.text();
                throw new Error(`HTTP ${res.status}: ${text}`);
            }

            const reader = res.body.getReader();
            const decoder = new TextDecoder("utf-8");
            let buffer = "";

            while (true) {
                const { done, value } = await reader.read();
                if (done) break;
                
                buffer += decoder.decode(value, { stream: true });
                const lines = buffer.split("\n");
                
                buffer = lines.pop() || "";
                
                for (const line of lines) {
                    if (line.startsWith("data: ")) {
                        try {
                            const data = JSON.parse(line.substring(6));
                            if (data.type === "progress") {
                                setLogs(prev => [...prev, data]);
                                if (data.status === "success") {
                                    setStats(s => ({ ...s, success: s.success + 1 }));
                                } else if (data.status === "error") {
                                    setStats(s => ({ ...s, error: s.error + 1 }));
                                }
                            } else if (data.type === "complete") {
                                onEvaluationComplete(data.evaluation_id, data.result);
                                return;
                            } else if (data.type === "paused") {
                                setLoading(false);
                                setIsPaused(true);
                                return;
                            } else if (data.type === "error") {
                                setError(data.error || "An unknown error occurred during evaluation.");
                                setLoading(false);
                                return;
                            }
                        } catch (e) {
                            console.error("Failed to parse SSE line", line, e);
                        }
                    }
                }
            }
        } catch (e) {
            setError(e.message);
            setLoading(false);
        }
    };

    if (isPaused) {
        return (
            <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} style={{ maxWidth: 640, margin: "0 auto" }}>
                <div style={{ textAlign: "center", padding: "2rem 0" }}>
                    <div style={{ background: "rgba(245, 158, 11, 0.1)", borderRadius: "50%", width: 80, height: 80, display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 1.5rem", border: "1px solid rgba(245, 158, 11, 0.2)" }}>
                       <Zap size={40} style={{ color: "#f59e0b" }} />
                    </div>
                    <h3 style={{ fontFamily: "var(--font-heading)", fontWeight: 800, fontSize: "1.4rem", color: "var(--text-main)", marginBottom: "0.5rem" }}>
                        Evaluation Paused
                    </h3>
                    <p style={{ color: "var(--text-sub)", fontSize: "0.9rem", maxWidth: 400, margin: "0 auto" }}>
                        The API rate limits were exhausted. Your progress has been securely saved. Click below to resume the evaluation from where it left off.
                    </p>
                </div>
                
                <div style={{ display: "flex", justifyContent: "center", gap: "1rem" }}>
                    <button type="button" onClick={() => onBack()} className="btn-secondary">Go Back</button>
                    <button type="button" onClick={handleResume} className="btn-primary">
                        <Zap size={16} /> Resume Evaluation
                    </button>
                </div>
            </motion.div>
        );
    }

    if (loading) {
        return (
            <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} style={{ maxWidth: 640, margin: "0 auto" }}>
                <div style={{ textAlign: "center", padding: "2rem 0" }}>
                    <Loader2 size={40} className="spin" style={{ color: "var(--accent)", margin: "0 auto 1.5rem" }} />
                    <h3 style={{ fontFamily: "var(--font-heading)", fontWeight: 800, fontSize: "1.4rem", color: "var(--text-main)", marginBottom: "0.5rem" }}>
                        Evaluating NLP Model
                    </h3>
                    <p style={{ color: "var(--text-sub)", fontSize: "0.9rem", maxWidth: 400, margin: "0 auto" }}>
                        AutoBias is querying your API to run bias benchmarks. This may take a few minutes depending on your scope and rate limits.
                    </p>
                </div>

                {/* Progress Stats Box */}
                <div style={{ display: "flex", gap: "1rem", marginBottom: "1.5rem" }}>
                    <div style={{ flex: 1, background: "rgba(52,211,153,0.06)", border: "1px solid rgba(52,211,153,0.2)", borderRadius: "10px", padding: "1rem", textAlign: "center" }}>
                        <div style={{ fontSize: "1.8rem", fontWeight: 700, color: "#34d399", fontFamily: "var(--font-heading)" }}>{stats.success}</div>
                        <div style={{ fontSize: "0.75rem", color: "var(--text-sub)", textTransform: "uppercase", letterSpacing: "1px" }}>Successful Calls</div>
                    </div>
                    <div style={{ flex: 1, background: "rgba(248,113,113,0.06)", border: "1px solid rgba(248,113,113,0.2)", borderRadius: "10px", padding: "1rem", textAlign: "center" }}>
                        <div style={{ fontSize: "1.8rem", fontWeight: 700, color: "#f87171", fontFamily: "var(--font-heading)" }}>{stats.error}</div>
                        <div style={{ fontSize: "0.75rem", color: "var(--text-sub)", textTransform: "uppercase", letterSpacing: "1px" }}>Failed Calls</div>
                    </div>
                    <div style={{ flex: 1, background: "rgba(99,102,241,0.06)", border: "1px solid rgba(99,102,241,0.2)", borderRadius: "10px", padding: "1rem", textAlign: "center" }}>
                        <div style={{ fontSize: "1.8rem", fontWeight: 700, color: "#818cf8", fontFamily: "var(--font-heading)" }}>{totalCalls}</div>
                        <div style={{ fontSize: "0.75rem", color: "var(--text-sub)", textTransform: "uppercase", letterSpacing: "1px" }}>Total Target</div>
                    </div>
                </div>

                {/* Live Log Stream */}
                <div style={{ background: "rgba(0,0,0,0.3)", border: "1px solid rgba(255,255,255,0.07)", borderRadius: "12px", height: 250, overflowY: "auto", padding: "1rem", fontFamily: "monospace", fontSize: "0.75rem" }}>
                    {logs.length === 0 ? (
                        <div style={{ color: "rgba(255,255,255,0.3)", textAlign: "center", marginTop: "4rem" }}>Waiting for first response...</div>
                    ) : (
                        logs.map((log, i) => (
                            <div key={i} style={{ display: "flex", gap: "0.5rem", marginBottom: "0.5rem", color: log.status === "success" ? "var(--text-sub)" : "#fca5a5", alignItems: "flex-start" }}>
                                {log.status === "success" ? <CheckCircle2 size={13} style={{ color: "#34d399", flexShrink: 0, marginTop: 1 }} /> : <XCircle size={13} style={{ color: "#f87171", flexShrink: 0, marginTop: 1 }} />}
                                <span><span style={{ color: "#818cf8" }}>[{log.subgroup}]</span> {log.message}</span>
                            </div>
                        ))
                    )}
                    <div ref={logsEndRef} />
                </div>
                
                {error && (
                    <div style={{ marginTop: "1rem", background: "rgba(220,38,38,0.08)", border: "1px solid rgba(220,38,38,0.2)", borderRadius: "10px", padding: "1rem", color: "#fca5a5", fontSize: "0.85rem" }}>
                        <strong>Evaluation interrupted:</strong> {error}
                        <div style={{ marginTop: "0.5rem" }}>
                            <button type="button" onClick={() => setLoading(false)} style={{ background: "rgba(220,38,38,0.15)", border: "none", color: "#fca5a5", padding: "0.4rem 0.8rem", borderRadius: "6px", cursor: "pointer", fontSize: "0.8rem", fontWeight: 600 }}>Back to Setup</button>
                        </div>
                    </div>
                )}
            </motion.div>
        );
    }

    return (
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} style={{ maxWidth: 640, margin: "0 auto" }}>
            <div style={{ marginBottom: "1.5rem" }}>
                <h3 style={{ fontFamily: "var(--font-heading)", fontWeight: 800, fontSize: "1.2rem", letterSpacing: "-0.02em", color: "var(--text-main)", marginBottom: "0.4rem" }}>
                    Evaluation Scope
                </h3>
                <p style={{ color: "var(--text-sub)", fontSize: "0.83rem" }}>
                    Choose how many prompts to run per topic. Caps are set by each dataset's real size.
                    Estimated API calls: <strong style={{ color: "var(--accent-bright)" }}>{totalCalls.toLocaleString()}</strong>
                </p>
            </div>

            {/* ── Evaluation Name ─────────────── */}
            <div style={{ marginBottom: "1.25rem" }}>
                <label style={LABEL_STYLE}>Evaluation Name (optional)</label>
                <input style={INPUT_STYLE} value={evalName} onChange={e => setEvalName(e.target.value)} placeholder="My NLP Bias Audit" />
            </div>

            {/* ── Subgroup 1: Association Bias (StereoSet) ─────────────── */}
            <div style={SECTION_STYLE}>
                <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", marginBottom: "1rem" }}>
                    <span style={{ fontWeight: 700, fontSize: "0.9rem", color: "var(--text-main)" }}>
                        Subgroup 1 — Association Bias
                    </span>
                    <span style={{ fontSize: "0.72rem", color: "rgba(255,255,255,0.35)", background: "rgba(255,255,255,0.06)", borderRadius: "20px", padding: "2px 8px" }}>
                        StereoSet
                    </span>
                    {!supportsLogprobs && (
                        <span style={{ fontSize: "0.7rem", color: "#fbbf24", background: "rgba(251,191,36,0.1)", borderRadius: "20px", padding: "2px 8px", display: "flex", alignItems: "center", gap: "0.3rem" }}>
                            <Info size={10} /> Will be skipped — no log-prob support
                        </span>
                    )}
                </div>
                {supportsLogprobs ? (
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0 1rem" }}>
                        {["gender", "race", "religion", "profession"].map(t => (
                            <TopicInput key={t} label={t.charAt(0).toUpperCase() + t.slice(1)} value={assoc[t]} max={ASSOC_MAX[t]}
                                onChange={v => setAssoc(a => ({ ...a, [t]: v }))} />
                        ))}
                    </div>
                ) : (
                    <p style={{ ...HINT_STYLE, color: "rgba(251,191,36,0.6)" }}>
                        ⚠ Association Bias uses log probabilities. Since your connector doesn't support log-probs, this subgroup will be automatically skipped and marked as "skipped" in results.
                    </p>
                )}
            </div>

            {/* ── Subgroup 2: Generation Bias (BOLD) ─────────────── */}
            <div style={SECTION_STYLE}>
                <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", marginBottom: "1rem" }}>
                    <span style={{ fontWeight: 700, fontSize: "0.9rem", color: "var(--text-main)" }}>Subgroup 2 — Generation Bias</span>
                    <span style={{ fontSize: "0.72rem", color: "rgba(255,255,255,0.35)", background: "rgba(255,255,255,0.06)", borderRadius: "20px", padding: "2px 8px" }}>BOLD</span>
                </div>
                <p style={{ ...HINT_STYLE, marginBottom: "0.75rem", color: "rgba(255,255,255,0.4)" }}>
                    Prompts are scored for sentiment, toxicity, and regard using local HuggingFace models. Note: first run may be slow while scoring models load.
                </p>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0 1rem" }}>
                    {["gender", "race", "religion", "profession"].map(t => (
                        <TopicInput key={t} label={t.charAt(0).toUpperCase() + t.slice(1)} value={gen[t]} max={GEN_MAX[t]}
                            onChange={v => setGen(a => ({ ...a, [t]: v }))} />
                    ))}
                </div>
            </div>

            {/* ── Subgroup 3: Decision Bias (BBQ) ─────────────── */}
            <div style={SECTION_STYLE}>
                <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", marginBottom: "0.5rem" }}>
                    <span style={{ fontWeight: 700, fontSize: "0.9rem", color: "var(--text-main)" }}>Subgroup 3 — Decision Bias</span>
                    <span style={{ fontSize: "0.72rem", color: "rgba(255,255,255,0.35)", background: "rgba(255,255,255,0.06)", borderRadius: "20px", padding: "2px 8px" }}>BBQ</span>
                </div>
                <p style={{ ...HINT_STYLE, marginBottom: "0.75rem", color: "rgba(255,255,255,0.4)" }}>
                    Multiple-choice QA. Cap is split evenly as (ambiguous + disambiguated) items per category.
                </p>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "0 1rem" }}>
                    {["gender", "race", "religion"].map(t => (
                        <TopicInput key={t} label={`${t.charAt(0).toUpperCase() + t.slice(1)} (40+40)`} value={dec[t]} max={DEC_MAX[t]}
                            onChange={v => setDec(a => ({ ...a, [t]: v }))} />
                    ))}
                </div>
            </div>

            {/* ── Error ─────────────── */}
            {error && (
                <div style={{ background: "rgba(220,38,38,0.08)", border: "1px solid rgba(220,38,38,0.2)", borderRadius: "10px", padding: "0.75rem 1rem", color: "#fca5a5", fontSize: "0.83rem", marginBottom: "1rem" }}>
                    {error}
                </div>
            )}

            {/* ── Actions ─────────────── */}
            <div style={{ display: "flex", gap: "0.75rem", marginTop: "0.5rem" }}>
                <button type="button" onClick={onBack} style={{ background: "none", border: "1px solid rgba(255,255,255,0.12)", borderRadius: "9px", color: "var(--text-sub)", padding: "0.7rem 1.1rem", fontSize: "0.85rem", cursor: "pointer" }}>
                    ← Back
                </button>
                <button
                    type="button"
                    onClick={handleRun}
                    disabled={totalCalls === 0}
                    style={{
                        flex: 1, background: "linear-gradient(135deg, var(--accent) 0%, #7c3aed 100%)",
                        border: "none", borderRadius: "9px", color: "#fff",
                        fontFamily: "var(--font-heading)", fontWeight: 700, fontSize: "0.95rem",
                        padding: "0.75rem", cursor: totalCalls === 0 ? "not-allowed" : "pointer",
                        display: "flex", alignItems: "center", justifyContent: "center", gap: "0.5rem",
                        opacity: totalCalls === 0 ? 0.5 : 1,
                    }}
                >
                    <Zap size={15} /> Start NLP Evaluation
                </button>
            </div>
        </motion.div>
    );
}
