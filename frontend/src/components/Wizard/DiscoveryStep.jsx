import { ArrowLeft, ArrowRight, ShieldCheck, CheckCircle2, Loader2 } from "lucide-react";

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

export default function DiscoveryStep({ sessionData, setSessionData, wizardPhase, onStartAnalysis, onNext, onPrev }) {
  const detectedCols = sessionData.detectedCols || [];
  const csvColumns = sessionData.csvColumns || [];
  const isAnalyzing = wizardPhase === "analyzing";
  const isAnalyzed = wizardPhase === "analyzed";

  // Unique values for privileged value dropdown (from detectedCols metadata if available)
  const sensitiveNonTarget = csvColumns.filter(c => c !== sessionData.target_column);

  return (
    <div className="glass-panel" style={{ padding: "2.5rem" }}>
      <h2 className="title">Auto-Discovery</h2>
      <p className="subtitle">
        Review the detected sensitive attributes and confirm before starting the full analysis.
      </p>

      <div style={{ marginTop: "2rem" }}>
        {/* Detected columns */}
        <h3 style={{ fontSize: "1rem", color: "var(--text-muted)", marginBottom: "0.75rem", textTransform: "uppercase", letterSpacing: "0.05em" }}>
          <ShieldCheck size={16} style={{ display: "inline", marginRight: "6px", color: "var(--accent)" }} />
          Detected Protected Classes
        </h3>
        <div style={{ background: "rgba(0,0,0,0.3)", padding: "1.25rem", borderRadius: "12px", border: "1px solid var(--border)", marginBottom: "1.5rem" }}>
          {detectedCols.length > 0 ? (
            <div style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem" }}>
              {detectedCols.map((col) => (
                <span key={col} style={{
                  background: "rgba(139,92,246,0.15)",
                  border: "1px solid rgba(139,92,246,0.3)",
                  color: "var(--accent)",
                  borderRadius: "99px",
                  padding: "0.3rem 0.75rem",
                  fontSize: "0.85rem",
                  fontWeight: 600,
                }}>
                  {col}
                </span>
              ))}
            </div>
          ) : (
            <div style={{ color: "var(--text-muted)", fontStyle: "italic", fontSize: "0.9rem" }}>
              No sensitive columns auto-detected. You can manually select one below.
            </div>
          )}
        </div>

        {/* Editable overrides — only shown when not yet analyzing/analyzed */}
        {!isAnalyzed && (
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1.5rem", marginBottom: "1.5rem" }}>
            <div className="form-group" style={{ margin: 0 }}>
              <label style={{ color: "var(--text-sub)", fontSize: "0.85rem" }}>Sensitive Column</label>
              {sensitiveNonTarget.length > 0 ? (
                <select
                  style={selectStyle}
                  value={sessionData.sensitive_column}
                  onChange={(e) => setSessionData((prev) => ({ ...prev, sensitive_column: e.target.value }))}
                  disabled={isAnalyzing}
                >
                  <option value="">-- Auto-detect --</option>
                  {sensitiveNonTarget.map((col) => (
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
                  disabled={isAnalyzing}
                />
              )}
            </div>

            <div className="form-group" style={{ margin: 0 }}>
              <label style={{ color: "var(--text-sub)", fontSize: "0.85rem" }}>Privileged Value</label>
              <input
                type="text"
                className="form-input"
                placeholder="e.g. 1 or Male"
                value={sessionData.privileged_value}
                onChange={(e) => setSessionData((prev) => ({ ...prev, privileged_value: e.target.value }))}
                disabled={isAnalyzing}
              />
            </div>
          </div>
        )}

        {/* Status — if already analyzed */}
        {isAnalyzed && (
          <div style={{
            display: "flex", alignItems: "center", gap: "0.75rem",
            background: "rgba(34,197,94,0.08)",
            border: "1px solid rgba(34,197,94,0.25)",
            borderRadius: "10px",
            padding: "1rem 1.25rem",
            marginBottom: "1.5rem",
          }}>
            <CheckCircle2 size={20} style={{ color: "#22c55e", flexShrink: 0 }} />
            <div>
              <div style={{ fontWeight: 600, color: "#22c55e", fontSize: "0.95rem" }}>Analysis Complete</div>
              <div style={{ color: "var(--text-sub)", fontSize: "0.82rem" }}>
                Sensitive: <strong style={{ color: "var(--text-main)" }}>{sessionData.sensitive_column || "auto"}</strong>
                {sessionData.privileged_value && (
                  <> &nbsp;·&nbsp; Privileged: <strong style={{ color: "var(--text-main)" }}>{sessionData.privileged_value}</strong></>
                )}
              </div>
            </div>
          </div>
        )}

        <div style={{ background: "rgba(139,92,246,0.07)", padding: "1.25rem", borderRadius: "12px", border: "1px solid rgba(139,92,246,0.2)" }}>
          <p style={{ margin: 0, color: "var(--text-muted)", fontSize: "0.9rem", lineHeight: "1.6" }}>
            {isAnalyzed
              ? "All fairness metrics are ready. Click any unlocked step in the top bar to explore results."
              : "Confirm the sensitive column above, then click Start Full Analysis. This will compute all fairness metrics, SHAP values, and generate an AI summary."
            }
          </p>
        </div>
      </div>

      <div className="nav-buttons">
        <button className="btn-secondary" onClick={onPrev} disabled={isAnalyzing}>
          <ArrowLeft size={18} /> Back
        </button>

        {isAnalyzed ? (
          <button className="btn-primary" onClick={onNext}>
            View Results <ArrowRight size={18} />
          </button>
        ) : (
          <button
            className="btn-primary"
            onClick={onStartAnalysis}
            disabled={isAnalyzing}
            style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}
          >
            {isAnalyzing ? (
              <>
                <Loader2 size={16} style={{ animation: "spin 0.8s linear infinite" }} />
                Analyzing…
                <style>{`@keyframes spin { 100% { transform: rotate(360deg); } }`}</style>
              </>
            ) : (
              <>Start Full Analysis <ArrowRight size={18} /></>
            )}
          </button>
        )}
      </div>
    </div>
  );
}
