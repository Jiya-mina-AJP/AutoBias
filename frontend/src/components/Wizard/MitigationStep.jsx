import { useState } from "react";
import { CheckCircle2, Download, AlertTriangle, Zap } from "lucide-react";
import { useAuth } from "../../contexts/AuthContext";

function MetricComparison({ title, before, after, type }) {
  const isImproved = type === "ratio"
    ? Math.abs(1 - after) < Math.abs(1 - before)
    : Math.abs(after) < Math.abs(before);

  return (
    <div style={{ display: "flex", justifyContent: "space-between", padding: "1rem", borderBottom: "1px solid rgba(255,255,255,0.05)" }}>
      <span style={{ color: "var(--text-muted)", flex: 1 }}>{title}</span>
      <span style={{ width: "80px", textAlign: "right", color: "var(--danger)" }}>{before.toFixed(3)}</span>
      <span style={{ width: "80px", textAlign: "right", color: isImproved ? "var(--success)" : "var(--text-main)", fontWeight: isImproved ? 700 : 400 }}>
        {after.toFixed(3)}
      </span>
    </div>
  );
}

export default function MitigationStep({ evaluationId, mitigationStatus, setMitigationStatus, sessionData, analysisResult, mitigatedData, setMitigatedData, onPrev, isConnector }) {
  const { token } = useAuth();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const handleMitigate = async () => {
    setLoading(true);
    setError("");

    try {
      const sensitiveCol = sessionData.sensitive_column || analysisResult?.detected_sensitive_cols?.[0];
      const privVal = sessionData.privileged_value || "1";

      const formData = new FormData();
      if (sessionData.file instanceof File) formData.append("file", sessionData.file);
      if (sessionData.model instanceof File) formData.append("model", sessionData.model);
      formData.append("target_column", sessionData.target_column);
      formData.append("sensitive_column", sensitiveCol);
      formData.append("privileged_value", privVal);
      formData.append("positive_label", sessionData.positive_label);
      formData.append("mitigation_method", "reweighing");
      if (evaluationId) formData.append("evaluation_id", evaluationId);

      const res = await fetch("/api/mitigate", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Mitigation failed");

      setMitigatedData(data);
      setMitigationStatus(1);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  const handleDownload = () => {
    const b64 = mitigatedData?.mitigated_model_base64;
    if (!b64) return;
    const byteChars = atob(b64);
    const bytes = new Uint8Array(byteChars.length);
    for (let i = 0; i < byteChars.length; i++) bytes[i] = byteChars.charCodeAt(i);
    const blob = new Blob([bytes], { type: "application/octet-stream" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = "mitigated_model.pkl";
    link.click();
  };

  // ── State 1: done — show results ──────────────────────────────────────────
  if (mitigationStatus === 1 && mitigatedData) {
    return (
      <div className="glass-panel" style={{ padding: "2.5rem" }}>
        <h2 className="title" style={{ display: "flex", alignItems: "center", gap: "12px" }}>
          <CheckCircle2 className="icon-accent" size={28} /> Remediation Dashboard
        </h2>
        <p className="subtitle">
          Model successfully mitigated to reduce disparate impact and improve fairness margins.
        </p>

        <div style={{ display: "flex", gap: "2rem", marginTop: "2rem" }}>
          <div style={{ flex: 1, background: "rgba(0,0,0,0.3)", borderRadius: "12px", border: "1px solid var(--border)", overflow: "hidden" }}>
            <div style={{ display: "flex", justifyContent: "space-between", padding: "1rem", background: "rgba(255,255,255,0.05)", fontWeight: 600 }}>
              <span style={{ flex: 1 }}>Metric</span>
              <span style={{ width: "80px", textAlign: "right" }}>Before</span>
              <span style={{ width: "80px", textAlign: "right" }}>After</span>
            </div>
            <MetricComparison title="Disparate Impact" before={mitigatedData.before_metrics.disparate_impact} after={mitigatedData.after_metrics.disparate_impact} type="ratio" />
            <MetricComparison title="Statistical Parity" before={mitigatedData.before_metrics.statistical_parity_difference} after={mitigatedData.after_metrics.statistical_parity_difference} type="diff" />
            <MetricComparison title="Equal Opportunity" before={mitigatedData.before_metrics.equal_opportunity_difference} after={mitigatedData.after_metrics.equal_opportunity_difference} type="diff" />
          </div>

          <div style={{
            flex: 1, display: "flex", flexDirection: "column", gap: "1rem",
            justifyContent: "center", alignItems: "center", padding: "2rem",
            background: "linear-gradient(135deg, rgba(139,92,246,0.1), rgba(16,185,129,0.05))",
            borderRadius: "12px", border: "1px solid var(--accent-light)", textAlign: "center",
          }}>
            <div style={{ width: "56px", height: "56px", background: "var(--success)", borderRadius: "50%", display: "flex", alignItems: "center", justifyContent: "center", boxShadow: "0 4px 20px rgba(16,185,129,0.4)" }}>
              <CheckCircle2 color="white" size={28} />
            </div>
            <h3 style={{ margin: 0, fontSize: "1.4rem", color: "var(--text-main)" }}>Fair Model Ready</h3>
            <p style={{ color: "var(--text-muted)", fontSize: "0.9rem", lineHeight: 1.5 }}>
              The mitigated model is ready for download. It preserves your original architecture with reduced bias.
            </p>
            <button className="btn-primary" style={{ width: "100%", justifyContent: "center" }} onClick={handleDownload}>
              <Download size={18} /> Download Mitigated Model
            </button>
          </div>
        </div>

        <div className="nav-buttons">
          <button className="btn-secondary" onClick={onPrev}><span>&#8592;</span> {isConnector ? "Back to Metrics" : "Back to Explorer"}</button>
        </div>
      </div>
    );
  }

  // ── State 0: not done — show button ──────────────────────────────────────
  const hasSensitive = !!(sessionData.sensitive_column || analysisResult?.detected_sensitive_cols?.[0]);
  // Files are always available: either in-memory browser File objects, or on the server disk (evaluationId)
  const hasFiles = !!(sessionData.file instanceof File && sessionData.model instanceof File) || !!evaluationId;
  
  const modelName = sessionData.model?.name || sessionData.evaluation_name || ""; // Evaluation might have model_filename, but we stored fallback in sessionData.model.name during URL restore
  const ext = modelName.split('.').pop()?.toLowerCase();
  const isSupportedModel = ext === "pkl" || ext === "joblib";
  const isBinaryTask = sessionData.task_type === "binary" || analysisResult?.task_type === "binary";

  const canMitigate = hasSensitive && hasFiles && isSupportedModel && isBinaryTask;

  return (
    <div className="glass-panel" style={{ padding: "2.5rem" }}>
      <h2 className="title">Auto-Mitigate</h2>
      <p className="subtitle">
        Apply AIF360 Reweighing strategies to reduce bias in your model predictions.
      </p>

      {error && (
        <div style={{ padding: "1rem", background: "rgba(239,68,68,0.1)", border: "1px solid var(--danger)", borderRadius: "8px", color: "var(--text-main)", marginBottom: "1.5rem", display: "flex", gap: "0.75rem", alignItems: "flex-start" }}>
          <AlertTriangle size={18} style={{ color: "var(--danger)", flexShrink: 0, marginTop: "2px" }} />
          <span>{error}</span>
        </div>
      )}

      <div style={{
        marginTop: "1.5rem",
        padding: "2rem",
        background: "rgba(139,92,246,0.06)",
        border: "1px solid rgba(139,92,246,0.2)",
        borderRadius: "12px",
        display: "flex", flexDirection: "column", alignItems: "center", gap: "1.25rem", textAlign: "center",
      }}>
        <Zap size={36} style={{ color: "var(--accent)" }} />
        <div>
          <h3 style={{ margin: "0 0 0.5rem", fontSize: "1.1rem" }}>Ready to Mitigate</h3>
          <p style={{ color: "var(--text-sub)", margin: 0, fontSize: "0.9rem", maxWidth: "420px", lineHeight: 1.6 }}>
            Sensitive attribute: <strong style={{ color: "var(--text-main)" }}>
              {sessionData.sensitive_column || analysisResult?.detected_sensitive_cols?.[0] || "—"}
            </strong>
            {sessionData.privileged_value && (
              <> &nbsp;·&nbsp; Privileged value: <strong style={{ color: "var(--text-main)" }}>{sessionData.privileged_value}</strong></>
            )}
          </p>
        </div>

        <div style={{ display: "flex", gap: "1rem", marginTop: "1rem", width: "100%", justifyContent: "center" }}>
          <div style={{ padding: "12px 18px", borderRadius: "8px", border: "2px solid var(--accent)", background: "rgba(139,92,246,0.15)", color: "var(--accent-light)" }}>
            <strong>AIF360 Reweighing</strong>
            <div style={{ fontSize: "0.8rem", marginTop: "4px" }}>Classic ML (.pkl)</div>
          </div>
        </div>

        <button
          className="btn-primary"
          onClick={handleMitigate}
          disabled={loading || !canMitigate}
          style={{ minWidth: "220px", justifyContent: "center" }}
        >
          {loading ? (
            <>
              <div style={{ width: "16px", height: "16px", borderRadius: "50%", border: "2px solid rgba(255,255,255,0.3)", borderTopColor: "white", animation: "spin 0.8s linear infinite" }} />
              Mitigating…
              <style>{`@keyframes spin { 100% { transform: rotate(360deg); } }`}</style>
            </>
          ) : (
            <><Zap size={16} /> Mitigate Model</>
          )}
        </button>

        {!canMitigate && !loading && (
          <div style={{ marginTop: "1rem", color: "var(--text-muted)", fontSize: "0.85rem", maxWidth: "80%" }}>
            {!hasSensitive ? "No sensitive column detected." : 
             !hasFiles ? "Could not locate files to run mitigation." :
             (!isSupportedModel || !isBinaryTask) ? (
               <span style={{ color: "var(--warning)" }}>
                 Mitigation is currently only available for <strong>Binary Classification</strong> tasks utilizing standard Scikit-Learn models (<strong>.pkl</strong> or <strong>.joblib</strong>).
               </span>
             ) : ""}
          </div>
        )}
      </div>

      <div className="nav-buttons">
        <button className="btn-secondary" onClick={onPrev}><span>&#8592;</span> {isConnector ? "Back to Metrics" : "Back to Explorer"}</button>
      </div>
    </div>
  );
}
