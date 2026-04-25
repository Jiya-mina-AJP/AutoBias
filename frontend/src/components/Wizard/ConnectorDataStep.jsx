import { useState, useRef } from "react";
import { motion } from "framer-motion";
import {
  Upload, ChevronRight, Loader2, CheckCircle, XCircle,
  ArrowLeft, RefreshCw
} from "lucide-react";
import NLPScopeStep from "./NLPScopeStep";


const INPUT_STYLE = {
  width: "100%",
  background: "rgba(255,255,255,0.05)",
  border: "1px solid rgba(255,255,255,0.12)",
  borderRadius: "8px",
  padding: "0.6rem 0.85rem",
  color: "var(--text-main)",
  fontSize: "0.87rem",
  fontFamily: "var(--font-main)",
  outline: "none",
  boxSizing: "border-box",
};
const SELECT_STYLE = { ...INPUT_STYLE, cursor: "pointer" };
const LABEL_STYLE = {
  display: "block", fontSize: "0.78rem", color: "var(--text-sub)",
  marginBottom: "0.35rem", fontWeight: 500,
};
const HINT_STYLE = { fontSize: "0.72rem", color: "rgba(255,255,255,0.3)", marginTop: "0.3rem" };

function Field({ label, hint, children }) {
  return (
    <div style={{ marginBottom: "1rem" }}>
      <label style={LABEL_STYLE}>{label}</label>
      {children}
      {hint && <p style={HINT_STYLE}>{hint}</p>}
    </div>
  );
}

const EVAL_STEPS = [
  "Sending inputs to external API…",
  "Recording outputs…",
  "Computing group fairness (SPD, DI)…",
  "Computing individual fairness (EOD, AOD)…",
  "Computing intersectional bias…",
  "Computing feature distributions…",
  "Generating AI executive summary…",
  "Saving results to database…",
];

// Simple but robust CSV parser — handles quoted fields with commas inside
function parseCSV(text) {
  const lines = text.trim().split(/\r?\n/);
  if (lines.length < 2) return { columns: [], rows: [] };

  const parseRow = (line) => {
    const cols = [];
    let cur = "";
    let inQuote = false;
    for (let i = 0; i < line.length; i++) {
      if (line[i] === '"') {
        inQuote = !inQuote;
      } else if (line[i] === "," && !inQuote) {
        cols.push(cur.trim());
        cur = "";
      } else {
        cur += line[i];
      }
    }
    cols.push(cur.trim());
    return cols;
  };

  const headers = parseRow(lines[0]);
  const rows = lines.slice(1).filter(l => l.trim()).map(line => {
    const vals = parseRow(line);
    return Object.fromEntries(headers.map((h, i) => [h, vals[i] ?? ""]));
  });
  return { columns: headers, rows };
}

export default function ConnectorDataStep({
  connectorId,
  modelType,
  token,
  onEvaluationComplete,
  onBack,
  supportsLogprobs,
  pausedState,
  evaluationId,
}) {
  // ── NLP model type: skip CSV upload, show scope step instead ─────────────
  if (modelType === "general_purpose_nlp") {
    return (
      <NLPScopeStep
        connectorId={connectorId}
        token={token}
        supportsLogprobs={supportsLogprobs}
        onEvaluationComplete={onEvaluationComplete}
        onBack={onBack}
        pausedState={pausedState}
        evaluationId={evaluationId}
      />
    );
  }

  const fileInputRef = useRef(null);

  // CSV state
  const [csvFile, setCsvFile] = useState(null);
  const [csvColumns, setCsvColumns] = useState([]);

  const [csvRows, setCsvRows] = useState([]);
  const [csvError, setCsvError] = useState("");
  const [dragging, setDragging] = useState(false);

  // Column mapping
  const [targetColumn, setTargetColumn] = useState("");
  const [sensitiveColumn, setSensitiveColumn] = useState("");
  const [privilegedValue, setPrivilegedValue] = useState("");
  const [positiveLabel, setPositiveLabel] = useState("");
  const [evalName, setEvalName] = useState("");
  const [inputMode, setInputMode] = useState("single_field");
  const [inputColumn, setInputColumn] = useState("");

  // Phases: "upload" → "config" → "running" → "done" | "error"
  const [phase, setPhase] = useState("upload");
  const [progress, setProgress] = useState({ pct: 0, label: "Starting…" });
  const [evalError, setEvalError] = useState("");
  const [runningEvalId, setRunningEvalId] = useState(null);
  const [rowLog, setRowLog] = useState([]); // [{row, status, output, latency_ms}]

  // Derived unique values
  const uniqueValues = (col) =>
    col && csvRows.length
      ? [...new Set(csvRows.map(r => String(r[col])).filter(x => x !== "" && x !== "undefined"))]
      : [];

  const targetUniqueVals = uniqueValues(targetColumn);
  const sensitiveUniqueVals = uniqueValues(sensitiveColumn);

  // ── CSV handling ─────────────────────────────────────────────────────────────
  const handleFile = (file) => {
    if (!file) return;
    if (!file.name.endsWith(".csv")) {
      setCsvError("Please upload a .csv file.");
      return;
    }
    setCsvError("");
    const reader = new FileReader();
    reader.onload = (e) => {
      const { columns, rows } = parseCSV(e.target.result);
      if (!columns.length) {
        setCsvError("Could not parse CSV — check file format.");
        return;
      }
      setCsvFile(file);
      setCsvColumns(columns);
      setCsvRows(rows);
      // Smart defaults: last col = target, first col = input
      setTargetColumn(columns[columns.length - 1] || "");
      setSensitiveColumn("");
      setPrivilegedValue("");
      setPositiveLabel("");
      setInputColumn(columns[0] || "");
      setPhase("config");
    };
    reader.readAsText(file);
  };

  const onDrop = (e) => {
    e.preventDefault();
    setDragging(false);
    handleFile(e.dataTransfer.files[0]);
  };

  // ── Run evaluation ────────────────────────────────────────────────────────────
  const handleRunEvaluation = async () => {
    if (!targetColumn || !sensitiveColumn || !privilegedValue || (modelType !== "regression" && !positiveLabel)) {
      setEvalError(modelType === "regression"
        ? "Please fill in all required fields: target column, sensitive column, and privileged value."
        : "Please fill in all required fields: target column, sensitive column, privileged value, and positive label."
      );
      return;
    }
    if (inputMode === "single_field" && !inputColumn) {
      setEvalError("Please select the input column to send to the API.");
      return;
    }

    setPhase("running");
    setEvalError("");
    setRowLog([]);
    setProgress({ pct: 2, label: "Starting connector evaluation…" });

    const body = {
      connector_id: connectorId,
      dataset_rows: csvRows,
      target_column: targetColumn,
      sensitive_column: sensitiveColumn,
      privileged_value: privilegedValue,
      positive_label: positiveLabel,
      task_type: modelType,
      evaluation_name: evalName || undefined,
      input_mode: inputMode,
      input_column: inputMode === "single_field" ? inputColumn : null,
    };

    try {
      const res = await fetch(`/api/connectors/${connectorId}/evaluate`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(body),
      });

      // Read evaluation_id from header BEFORE reading body stream
      const evalIdFromHeader = res.headers.get("X-Evaluation-Id");
      if (evalIdFromHeader) {
        setRunningEvalId(evalIdFromHeader);
        // Silently update URL bar without triggering React Router's route listener
        // (navigate() would fire WizardPage's useEffect and kill the streaming UI)
        window.history.replaceState(null, "", `/analyze/${evalIdFromHeader}`);
      }

      if (!res.headers.get("content-type")?.includes("text/event-stream")) {
        const ct = res.headers.get("content-type") || "";
        let detail = `HTTP ${res.status}`;
        if (ct.includes("application/json")) {
          const data = await res.json();
          detail = data.detail || detail;
        } else {
          detail = await res.text();
        }
        throw new Error(detail);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop();

        for (const line of lines) {
          if (!line.startsWith("data: ")) continue;
          let event;
          try { event = JSON.parse(line.slice(6)); } catch { continue; }

          if (event.error) throw new Error(event.error);

          if (event.done) {
            setProgress({ pct: 100, label: "Complete!" });
            setPhase("done");
            onEvaluationComplete(event.evaluation_id || evalIdFromHeader, event.result);
            return;
          }

          // Row-level log from backend
          if (event.row_log) {
            setRowLog(prev => [...prev, event.row_log]);
          }

          if (event.evaluation_id && !evalIdFromHeader) {
            setRunningEvalId(event.evaluation_id);
            window.history.replaceState(null, "", `/analyze/${event.evaluation_id}`);
          }

          if (event.progress !== undefined || event.label) {
            setProgress(p => ({
              pct: event.progress ?? p.pct,
              label: event.label ?? p.label,
            }));
          }
        }
      }
    } catch (err) {
      setEvalError(err.message);
      setPhase("config");
    }
  };

  // ── PHASE: upload ────────────────────────────────────────────────────────────
  if (phase === "upload") {
    return (
      <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} style={{ maxWidth: 600, margin: "0 auto" }}>
        <h3 style={{ fontFamily: "var(--font-heading)", fontWeight: 800, fontSize: "1.2rem", letterSpacing: "-0.02em", color: "var(--text-main)", marginBottom: "0.4rem" }}>
          Upload Evaluation Dataset
        </h3>
        <p style={{ color: "var(--text-sub)", fontSize: "0.85rem", marginBottom: "1.5rem" }}>
          Every row will be sent to your connected API. The ground-truth label in the target column is used to compute fairness metrics.
        </p>

        <div
          onClick={() => fileInputRef.current?.click()}
          onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
          style={{
            border: `2px dashed ${dragging ? "var(--accent)" : "rgba(255,255,255,0.15)"}`,
            borderRadius: "14px",
            padding: "3.5rem 2rem",
            textAlign: "center",
            cursor: "pointer",
            background: dragging ? "rgba(99,102,241,0.06)" : "transparent",
            transition: "all 0.2s",
          }}
        >
          <Upload size={32} style={{ color: dragging ? "var(--accent)" : "rgba(255,255,255,0.3)", marginBottom: "0.75rem", display: "block", margin: "0 auto 0.75rem" }} />
          <p style={{ color: "var(--text-main)", fontWeight: 600, marginBottom: "0.25rem" }}>Drop your CSV file here</p>
          <p style={{ color: "var(--text-sub)", fontSize: "0.83rem" }}>or click to browse</p>
          <input
            ref={fileInputRef} type="file" accept=".csv"
            style={{ display: "none" }}
            onChange={(e) => handleFile(e.target.files[0])}
          />
        </div>

        {csvError && <p style={{ color: "#f87171", fontSize: "0.83rem", marginTop: "0.75rem" }}>{csvError}</p>}

        <button
          onClick={onBack}
          style={{ background: "none", border: "none", color: "var(--text-sub)", fontSize: "0.83rem", cursor: "pointer", marginTop: "1.5rem", display: "flex", alignItems: "center", gap: "0.35rem" }}
        >
          <ArrowLeft size={13} /> Back to connector selection
        </button>
      </motion.div>
    );
  }

  // ── PHASE: config ─────────────────────────────────────────────────────────────
  if (phase === "config") {
    const canRun = Boolean(targetColumn && sensitiveColumn && privilegedValue && (modelType === "regression" || positiveLabel) &&
      (inputMode !== "single_field" || inputColumn));

    return (
      <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} style={{ maxWidth: 600, margin: "0 auto" }}>
        {/* File badge + re-upload button */}
        <div style={{ display: "flex", alignItems: "center", gap: "0.75rem", marginBottom: "1.25rem" }}>
          <CheckCircle size={18} style={{ color: "#34d399", flexShrink: 0 }} />
          <div style={{ flex: 1 }}>
            <p style={{ fontWeight: 600, color: "var(--text-main)", fontSize: "0.9rem" }}>{csvFile?.name}</p>
            <p style={{ color: "var(--text-sub)", fontSize: "0.78rem" }}>{csvRows.length.toLocaleString()} rows · {csvColumns.length} columns</p>
          </div>
          <button
            onClick={() => { setCsvFile(null); setCsvColumns([]); setCsvRows([]); setPhase("upload"); }}
            style={{ fontSize: "0.75rem", color: "var(--text-sub)", background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.12)", borderRadius: "7px", padding: "0.3rem 0.65rem", cursor: "pointer", display: "flex", alignItems: "center", gap: "0.35rem" }}
          >
            <RefreshCw size={11} /> Change CSV
          </button>
        </div>

        {/* Section 1: Column Mapping */}
        <div style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.09)", borderRadius: "14px", padding: "1.25rem", marginBottom: "0.85rem" }}>
          <p style={{ fontSize: "0.8rem", fontWeight: 700, color: "var(--text-main)", marginBottom: "1rem", textTransform: "uppercase", letterSpacing: "0.05em" }}>Column Mapping</p>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1rem" }}>
            <Field label="Target Column (ground truth) *">
              <select style={SELECT_STYLE} value={targetColumn} onChange={e => { setTargetColumn(e.target.value); setPositiveLabel(""); }}>
                <option value="">— select —</option>
                {csvColumns.map(c => <option key={c}>{c}</option>)}
              </select>
            </Field>
            <Field label={`Positive Label ${modelType === "regression" ? "(unused for regression)" : "*"}`} hint="Which value in target column counts as a positive outcome">
              <select
                style={SELECT_STYLE} value={positiveLabel}
                onChange={e => setPositiveLabel(e.target.value)}
                disabled={!targetColumn || modelType === "regression"}
              >
                <option value="">— select —</option>
                {targetUniqueVals.map(v => <option key={v} value={v}>{v}</option>)}
              </select>
            </Field>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1rem" }}>
            <Field label="Sensitive Attribute Column *">
              <select style={SELECT_STYLE} value={sensitiveColumn} onChange={e => { setSensitiveColumn(e.target.value); setPrivilegedValue(""); }}>
                <option value="">— select —</option>
                {csvColumns.filter(c => c !== targetColumn).map(c => <option key={c}>{c}</option>)}
              </select>
            </Field>
            <Field label="Privileged Value *" hint="The group considered advantaged">
              <select style={SELECT_STYLE} value={privilegedValue} onChange={e => setPrivilegedValue(e.target.value)} disabled={!sensitiveColumn}>
                <option value="">— select —</option>
                {sensitiveUniqueVals.map(v => <option key={v} value={v}>{v}</option>)}
              </select>
            </Field>
          </div>
        </div>

        {/* Section 2: API Input Mapping */}
        <div style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.09)", borderRadius: "14px", padding: "1.25rem", marginBottom: "0.85rem" }}>
          <p style={{ fontSize: "0.8rem", fontWeight: 700, color: "var(--text-main)", marginBottom: "1rem", textTransform: "uppercase", letterSpacing: "0.05em" }}>API Input Mapping</p>

          <Field label="Input Mode *">
            <select style={SELECT_STYLE} value={inputMode} onChange={e => setInputMode(e.target.value)}>
              <option value="single_field">Single field — send one column's value per call</option>
              <option value="all_features">All features — send entire row as JSON object</option>
            </select>
          </Field>

          {inputMode === "single_field" && (
            <Field label="Input Column *" hint="The value of this column will be sent as the API input per row">
              <select style={SELECT_STYLE} value={inputColumn} onChange={e => setInputColumn(e.target.value)}>
                <option value="">— select —</option>
                {csvColumns.filter(c => c !== targetColumn).map(c => <option key={c}>{c}</option>)}
              </select>
            </Field>
          )}
        </div>

        {/* Evaluation name */}
        <Field label="Evaluation Name (optional)">
          <input style={INPUT_STYLE} value={evalName} onChange={e => setEvalName(e.target.value)} placeholder={`${csvFile?.name} — connector eval`} />
        </Field>

        {evalError && (
          <div style={{ background: "rgba(220,38,38,0.08)", border: "1px solid rgba(220,38,38,0.2)", borderRadius: "10px", padding: "0.75rem", color: "#fca5a5", fontSize: "0.83rem", marginBottom: "1rem" }}>
            {evalError}
          </div>
        )}

        <button
          onClick={handleRunEvaluation}
          disabled={!canRun}
          style={{
            width: "100%", padding: "0.85rem",
            background: canRun ? "linear-gradient(135deg, var(--accent) 0%, #7c3aed 100%)" : "rgba(255,255,255,0.07)",
            border: "none", borderRadius: "11px", color: "#fff",
            fontFamily: "var(--font-heading)", fontWeight: 700, fontSize: "0.95rem",
            cursor: canRun ? "pointer" : "not-allowed", opacity: canRun ? 1 : 0.55,
            display: "flex", alignItems: "center", justifyContent: "center", gap: "0.5rem",
          }}
        >
          Run Evaluation <ChevronRight size={16} />
        </button>
      </motion.div>
    );
  }

  // ── PHASE: running / done ─────────────────────────────────────────────────────
  if (phase === "running" || phase === "done") {
    const totalRows = csvRows.length;
    const doneRows = rowLog.length;
    const okRows = rowLog.filter(r => r.status === "ok").length;
    const failRows = rowLog.filter(r => r.status !== "ok").length;
    // Distinguish between "calling API" phase and "computing metrics" phase
    const inMetrics = progress.pct > 80 && phase === "running";

    return (
      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}
        style={{ maxWidth: 600, margin: "0 auto" }}
      >
        {/* Header */}
        <div style={{ textAlign: "center", marginBottom: "1.5rem" }}>
          <h3 style={{
            fontFamily: "var(--font-heading)", fontWeight: 800, fontSize: "1.15rem",
            letterSpacing: "-0.02em", marginBottom: "0.3rem",
            color: phase === "done" ? "#34d399" : "var(--accent)",
          }}>
            {phase === "done" ? "Evaluation Complete!" : inMetrics ? "Computing Fairness Metrics…" : "Calling External API"}
          </h3>
          <p style={{ color: "var(--text-sub)", fontSize: "0.85rem" }}>{progress.label}</p>
        </div>

        {/* Progress bar */}
        <div style={{ background: "rgba(255,255,255,0.08)", borderRadius: "99px", height: "8px", overflow: "hidden", marginBottom: "0.5rem" }}>
          <div style={{
            height: "100%", width: `${progress.pct}%`,
            background: "linear-gradient(90deg, var(--accent) 0%, #7c3aed 100%)",
            borderRadius: "99px", transition: "width 0.4s ease",
          }} />
        </div>

        {/* Row counter */}
        {!inMetrics && (
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1.25rem" }}>
            <span style={{ fontSize: "0.78rem", color: "var(--text-sub)" }}>
              <span style={{ color: "var(--text-main)", fontWeight: 700 }}>{doneRows}</span>
              {" / "}
              <span style={{ color: "var(--text-sub)" }}>{totalRows} rows</span>
            </span>
            <div style={{ display: "flex", gap: "0.75rem" }}>
              {okRows > 0 && (
                <span style={{ fontSize: "0.75rem", color: "#34d399" }}>✓ {okRows} ok</span>
              )}
              {failRows > 0 && (
                <span style={{ fontSize: "0.75rem", color: "#f87171" }}>✗ {failRows} failed</span>
              )}
              <span style={{ fontSize: "0.75rem", color: "var(--text-sub)" }}>{Math.round(progress.pct)}%</span>
            </div>
          </div>
        )}

        {inMetrics && (
          <div style={{ display: "flex", flexDirection: "column", gap: "0.4rem", marginBottom: "1.25rem" }}>
            {["Computing group fairness (SPD, DI)…", "Computing individual fairness (EOD, AOD)…", "Computing intersectional bias…", "Building AI executive summary…"].map((step, i) => {
              const stepPct = 80 + i * 5;
              const done = progress.pct > stepPct + 5;
              const active = !done && progress.pct >= stepPct;
              return (
                <div key={i} style={{ display: "flex", alignItems: "center", gap: "0.6rem", opacity: done || active ? 1 : 0.3 }}>
                  <div style={{
                    width: 6, height: 6, borderRadius: "50%", flexShrink: 0,
                    background: done ? "#a855f7" : active ? "var(--accent)" : "rgba(255,255,255,0.2)",
                    boxShadow: active ? "0 0 8px var(--accent)" : "none",
                  }} />
                  <span style={{ fontSize: "0.8rem", color: done ? "#a855f7" : active ? "var(--text-main)" : "var(--text-sub)" }}>
                    {step}
                  </span>
                  {done && <CheckCircle size={11} style={{ color: "#a855f7" }} />}
                  {active && <Loader2 size={11} style={{ color: "var(--accent)" }} className="spin" />}
                </div>
              );
            })}
          </div>
        )}

        {/* Live API call log */}
        {rowLog.length > 0 && (
          <div style={{
            background: "rgba(0,0,0,0.3)", borderRadius: "10px",
            border: "1px solid rgba(255,255,255,0.07)", overflow: "hidden",
          }}>
            {/* Log header */}
            <div style={{
              display: "flex", justifyContent: "space-between", alignItems: "center",
              padding: "0.55rem 0.85rem",
              background: "rgba(255,255,255,0.03)", borderBottom: "1px solid rgba(255,255,255,0.06)",
            }}>
              <span style={{ fontSize: "0.7rem", fontWeight: 700, color: "var(--text-sub)", textTransform: "uppercase", letterSpacing: "0.06em" }}>
                Live API Call Log
              </span>
              <span style={{ fontSize: "0.7rem", color: "rgba(255,255,255,0.25)" }}>
                showing last {Math.min(rowLog.length, 25)} of {rowLog.length}
              </span>
            </div>

            {/* Log rows */}
            <div style={{ maxHeight: "200px", overflowY: "auto", padding: "0.5rem 0" }}>
              {rowLog.slice(-25).map((r, i) => (
                <div key={i} style={{
                  display: "grid",
                  gridTemplateColumns: "16px 52px 1fr auto",
                  gap: "0.5rem",
                  padding: "0.2rem 0.85rem",
                  alignItems: "center",
                  fontSize: "0.72rem",
                  fontFamily: "monospace",
                  borderBottom: "1px solid rgba(255,255,255,0.03)",
                }}>
                  <span style={{ color: r.status === "ok" ? "#34d399" : "#f87171" }}>
                    {r.status === "ok" ? "✓" : "✗"}
                  </span>
                  <span style={{ color: "rgba(255,255,255,0.35)" }}>row {r.row}</span>
                  <span style={{
                    color: r.status === "ok" ? "#a5b4fc" : "#fca5a5",
                    overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
                  }}>
                    {r.status === "ok"
                      ? (r.output ?? "—")
                      : (r.error ?? "error")}
                  </span>
                  <span style={{ color: "rgba(255,255,255,0.2)", textAlign: "right", flexShrink: 0 }}>{r.latency_ms}ms</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Done state */}
        {phase === "done" && (
          <motion.div initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} style={{ textAlign: "center", marginTop: "1.5rem" }}>
            <CheckCircle size={44} style={{ color: "#34d399", display: "block", margin: "0 auto 0.75rem" }} />
            <p style={{ color: "var(--text-sub)", fontSize: "0.85rem" }}>
              Loading your fairness analysis results…
            </p>
          </motion.div>
        )}
      </motion.div>
    );
  }


  // ── PHASE: error ──────────────────────────────────────────────────────────────
  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} style={{ maxWidth: 520, margin: "0 auto", textAlign: "center" }}>
      <XCircle size={40} style={{ color: "#f87171", marginBottom: "1rem", display: "block", margin: "0 auto 1rem" }} />
      <h3 style={{ fontFamily: "var(--font-heading)", fontWeight: 700, color: "#f87171", marginBottom: "0.5rem" }}>Evaluation Failed</h3>
      <p style={{ color: "var(--text-sub)", fontSize: "0.85rem", marginBottom: "1.5rem" }}>{evalError}</p>
      <button
        onClick={() => { setPhase("config"); setEvalError(""); setRowLog([]); }}
        style={{ background: "rgba(255,255,255,0.07)", border: "1px solid rgba(255,255,255,0.15)", borderRadius: "9px", padding: "0.6rem 1.2rem", color: "var(--text-main)", cursor: "pointer", fontSize: "0.85rem" }}
      >
        Try Again
      </button>
    </motion.div>
  );
}
