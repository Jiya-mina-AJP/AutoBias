import { useState } from "react";
import { UploadCloud, FileText, Cpu } from "lucide-react";
import Papa from "papaparse";
import { useAuth } from "../../contexts/AuthContext";

const taskTypeOptions = [
  { value: "binary", label: "Binary Classification" },
  { value: "multiclass", label: "Multiclass Classification" },
  { value: "regression", label: "Regression" },
];

const selectStyle = {
  background: "rgba(0,0,0,0.2)",
  border: "1px solid var(--border)",
  color: "var(--text-main)",
  padding: "0.75rem 1rem",
  borderRadius: "8px",
  fontFamily: "var(--font-main)",
  fontSize: "1rem",
  width: "100%",
};

export default function UploadStep({ wizardPhase, sessionData, setSessionData, onDetected }) {
  const { token } = useAuth();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [csvColumns, setCsvColumns] = useState([]);
  const [sensitiveValues, setSensitiveValues] = useState([]);

  const handleFileChange = (e, field) => {
    const file = e.target.files[0];
    setSessionData((prev) => ({ ...prev, [field]: file }));

    if (field === "file" && file) {
      Papa.parse(file, {
        preview: 1,
        header: true,
        skipEmptyLines: true,
        complete: (results) => {
          const cols = results.meta.fields || [];
          setCsvColumns(cols);
          setSensitiveValues([]);
        },
      });
    }
  };

  const handleSensitiveColumnChange = (col) => {
    setSessionData((prev) => ({ ...prev, sensitive_column: col, privileged_value: "" }));
    setSensitiveValues([]);
    if (!col || !sessionData.file) return;
    Papa.parse(sessionData.file, {
      header: true,
      skipEmptyLines: true,
      complete: (results) => {
        const unique = [...new Set(results.data.map((row) => row[col]).filter((v) => v !== undefined && v !== ""))];
        setSensitiveValues(unique.slice(0, 50));
      },
    });
  };

  const handleDetectColumns = async () => {
    setLoading(true);
    setError("");

    const formData = new FormData();
    formData.append("file", sessionData.file);
    formData.append("model", sessionData.model);
    formData.append("target_column", sessionData.target_column);
    formData.append("task_type", sessionData.task_type || "binary");
    formData.append("positive_label", sessionData.positive_label);
    if (sessionData.sensitive_column) formData.append("sensitive_column", sessionData.sensitive_column);
    if (sessionData.evaluation_name) formData.append("evaluation_name", sessionData.evaluation_name);

    try {
      const res = await fetch("/api/detect-columns", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Column detection failed");

      onDetected(
        data.evaluation_id,
        data.detected_sensitive_cols,
        data.csv_columns,
        data.privileged_value,
      );
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const isFormValid =
    sessionData.file &&
    sessionData.model &&
    sessionData.target_column &&
    sessionData.evaluation_name;

  // ── Mode B: read-only summary after upload phase ─────────────────────────
  if (wizardPhase !== "upload") {
    return (
      <div className="glass-panel" style={{ padding: "2rem" }}>
        <h2 className="title" style={{ fontSize: "1.4rem" }}>Data & Model</h2>
        <p className="subtitle">Configuration locked — analysis is in progress or complete.</p>

        <div style={{
          marginTop: "1.5rem",
          background: "rgba(0,0,0,0.3)",
          borderRadius: "12px",
          border: "1px solid var(--border)",
          padding: "1.5rem",
          display: "grid",
          gridTemplateColumns: "1fr 1fr",
          gap: "1rem 2rem",
          fontSize: "0.9rem",
        }}>
          <div>
            <span style={{ color: "var(--text-sub)" }}>Evaluation</span>
            <div style={{ color: "var(--text-main)", fontWeight: 600, marginTop: "2px" }}>
              {sessionData.evaluation_name || "—"}
            </div>
          </div>
          <div>
            <span style={{ color: "var(--text-sub)" }}>Task Type</span>
            <div style={{ color: "var(--text-main)", fontWeight: 600, marginTop: "2px" }}>
              {taskTypeOptions.find(o => o.value === sessionData.task_type)?.label || sessionData.task_type}
            </div>
          </div>
          <div>
            <span style={{ color: "var(--text-sub)" }}>Dataset</span>
            <div style={{ color: "var(--text-main)", fontWeight: 600, marginTop: "2px", display: "flex", alignItems: "center", gap: "6px" }}>
              <FileText size={14} style={{ color: "var(--accent)" }} />
              {sessionData.file?.name || "—"}
            </div>
          </div>
          <div>
            <span style={{ color: "var(--text-sub)" }}>Model</span>
            <div style={{ color: "var(--text-main)", fontWeight: 600, marginTop: "2px", display: "flex", alignItems: "center", gap: "6px" }}>
              <Cpu size={14} style={{ color: "var(--accent)" }} />
              {sessionData.model?.name || "—"}
            </div>
          </div>
          <div>
            <span style={{ color: "var(--text-sub)" }}>Target Column</span>
            <div style={{ color: "var(--text-main)", fontWeight: 600, marginTop: "2px" }}>{sessionData.target_column || "—"}</div>
          </div>
          <div>
            <span style={{ color: "var(--text-sub)" }}>Positive Label</span>
            <div style={{ color: "var(--text-main)", fontWeight: 600, marginTop: "2px" }}>{sessionData.positive_label || "—"}</div>
          </div>
        </div>
      </div>
    );
  }

  // ── Mode A: upload form ───────────────────────────────────────────────────
  return (
    <div className="glass-panel" style={{ padding: "2rem" }}>
      <h2 className="title">Data & Model Upload</h2>
      <p className="subtitle">Provide your dataset and trained model to begin bias discovery.</p>

      {error && <div style={{ color: "var(--danger)", marginBottom: "1rem" }}>{error}</div>}

      <div className="form-group">
        <label>Evaluation Name <span style={{ color: "var(--danger)" }}>*</span></label>
        <input
          type="text"
          className="form-input"
          placeholder="e.g. Income Prediction — Logistic Regression v2"
          value={sessionData.evaluation_name}
          onChange={(e) => setSessionData((prev) => ({ ...prev, evaluation_name: e.target.value }))}
        />
      </div>

      <div style={{ display: "flex", gap: "2rem" }}>
        <div style={{ flex: 1 }}>
          <div className="form-group">
            <label>Dataset (CSV)</label>
            <input type="file" accept=".csv" onChange={(e) => handleFileChange(e, "file")} className="form-input" />
          </div>
          <div className="form-group">
            <label>Model File (.pkl, .joblib, .onnx, .json, .txt, .h5, .pt)</label>
            <input type="file" accept=".pkl,.joblib,.onnx,.json,.txt,.h5,.keras,.pt" onChange={(e) => handleFileChange(e, "model")} className="form-input" />
          </div>
        </div>

        <div style={{ flex: 1 }}>
          <div className="form-group">
            <label>Task Type</label>
            <select
              style={selectStyle}
              value={sessionData.task_type || "binary"}
              onChange={(e) => setSessionData((prev) => ({ ...prev, task_type: e.target.value }))}
            >
              {taskTypeOptions.map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </select>
          </div>

          <div className="form-group">
            <label>Target Column</label>
            {csvColumns.length > 0 ? (
              <select
                style={selectStyle}
                value={sessionData.target_column}
                onChange={(e) => setSessionData((prev) => ({ ...prev, target_column: e.target.value }))}
              >
                <option value="">-- Select column --</option>
                {csvColumns.map((col) => (
                  <option key={col} value={col}>{col}</option>
                ))}
              </select>
            ) : (
              <input
                type="text"
                className="form-input"
                placeholder="e.g. income"
                value={sessionData.target_column}
                onChange={(e) => setSessionData((prev) => ({ ...prev, target_column: e.target.value }))}
              />
            )}
          </div>

          <div className="form-group">
            <label>Positive Label {sessionData.task_type === "regression" ? "(unused for regression)" : ""}</label>
            <input
              type="text"
              className="form-input"
              placeholder="e.g. 1 or Yes"
              value={sessionData.positive_label}
              onChange={(e) => setSessionData((prev) => ({ ...prev, positive_label: e.target.value }))}
            />
          </div>

          <div className="form-group">
            <label>Sensitive Column (Optional — Auto-Detected)</label>
            {csvColumns.length > 0 ? (
              <select
                style={selectStyle}
                value={sessionData.sensitive_column}
                onChange={(e) => handleSensitiveColumnChange(e.target.value)}
              >
                <option value="">-- Auto-detect --</option>
                {csvColumns
                  .filter((col) => col !== sessionData.target_column)
                  .map((col) => (
                    <option key={col} value={col}>{col}</option>
                  ))}
              </select>
            ) : (
              <input
                type="text"
                className="form-input"
                placeholder="e.g. sex"
                value={sessionData.sensitive_column}
                onChange={(e) => setSessionData((prev) => ({ ...prev, sensitive_column: e.target.value }))}
              />
            )}
          </div>

          <div className="form-group">
            <label>Privileged Value (Optional — Auto-Detected)</label>
            {sensitiveValues.length > 0 ? (
              <select
                style={selectStyle}
                value={sessionData.privileged_value}
                onChange={(e) => setSessionData((prev) => ({ ...prev, privileged_value: e.target.value }))}
              >
                <option value="">-- Auto-detect --</option>
                {sensitiveValues.map((val) => (
                  <option key={val} value={val}>{val}</option>
                ))}
              </select>
            ) : (
              <input
                type="text"
                className="form-input"
                placeholder="e.g. 1"
                value={sessionData.privileged_value}
                onChange={(e) => setSessionData((prev) => ({ ...prev, privileged_value: e.target.value }))}
              />
            )}
          </div>
        </div>
      </div>

      <div className="nav-buttons">
        <button
          className="btn-primary"
          onClick={handleDetectColumns}
          disabled={!isFormValid || loading}
          style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}
        >
          {loading ? (
            <>
              <div style={{ width: "16px", height: "16px", borderRadius: "50%", border: "2px solid rgba(255,255,255,0.3)", borderTopColor: "white", animation: "spin 0.8s linear infinite" }} />
              Detecting Columns…
              <style>{`@keyframes spin { 100% { transform: rotate(360deg); } }`}</style>
            </>
          ) : (
            <>Next: Discover Columns <UploadCloud size={18} /></>
          )}
        </button>
      </div>
    </div>
  );
}
