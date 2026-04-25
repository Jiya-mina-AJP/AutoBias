import { useState, useEffect } from "react";
import { ArrowLeft, ArrowRight, BarChart2, Download, Sparkles, AlertTriangle, ChevronDown, ChevronUp, RefreshCw } from "lucide-react";
import {
  LineChart, Line, XAxis, YAxis, Tooltip, Legend, ResponsiveContainer,
} from "recharts";

const RISK_COLORS = {
  HIGH:    "#f87171",
  MEDIUM:  "#fbbf24",
  LOW:     "#4ade80",
  UNKNOWN: "rgba(255,255,255,0.25)",
};

const TABS = ["Overview", "Group Analysis", "AI Insights"];

// ── Status helpers ──────────────────────────────────────────────────────────
function getStatus(value, metricKey) {
  switch (metricKey) {
    case "disparate_impact":
      // Safe zone: 0.8 – 1.25
      if (value >= 0.8 && value <= 1.25) return "pass";
      if (value >= 0.7 && value <= 1.4)  return "warn";
      return "fail";
    case "statistical_parity_difference":
    case "equal_opportunity_difference":
    case "average_odds_difference": {
      const abs = Math.abs(value);
      if (abs <= 0.1)  return "pass";
      if (abs <= 0.15) return "warn";
      return "fail";
    }
    case "consistency_score":
      // Safe zone: ≥ 0.9
      if (value >= 0.9) return "pass";
      if (value >= 0.8) return "warn";
      return "fail";
    case "counterfactual_flip_rate":
      // Safe zone: < 0.05
      if (value <= 0.05) return "pass";
      if (value <= 0.1)  return "warn";
      return "fail";
    default: {
      // Generic fallback for regression metrics (type=diff)
      const abs = Math.abs(value);
      if (abs <= 0.1)  return "pass";
      if (abs <= 0.2)  return "warn";
      return "fail";
    }
  }
}

const STATUS_VALUE  = { pass: "#4ade80", warn: "#fbbf24", fail: "#f87171" };
const STATUS_BORDER = { pass: "#4ade80", warn: "#fbbf24", fail: "#f87171" };

// ── Tab bar ─────────────────────────────────────────────────────────────────
function TabBar({ active, onChange }) {
  return (
    <div style={{
      display: "flex",
      gap: 0,
      borderBottom: "1px solid rgba(255,255,255,0.07)",
      marginBottom: "2rem",
    }}>
      {TABS.map((tab) => {
        const isActive = tab === active;
        return (
          <button
            key={tab}
            onClick={() => onChange(tab)}
            style={{
              background: "none",
              border: "none",
              borderBottom: isActive ? "2px solid #7c3aed" : "2px solid transparent",
              color: isActive ? "#ffffff" : "rgba(255,255,255,0.4)",
              fontFamily: "var(--font-main)",
              fontWeight: isActive ? 600 : 400,
              fontSize: "14px",
              padding: "0.6rem 1.4rem",
              cursor: "pointer",
              transition: "color 0.15s",
              marginBottom: "-1px",
              letterSpacing: "0",
              WebkitFontSmoothing: "antialiased",
            }}
            onMouseEnter={(e) => { if (!isActive) e.currentTarget.style.color = "#e2e8f0"; }}
            onMouseLeave={(e) => { if (!isActive) e.currentTarget.style.color = "#94a3b8"; }}
          >
            {tab === "AI Insights" && (
              <Sparkles size={12} style={{ marginRight: 5, verticalAlign: "middle", opacity: 0.7 }} />
            )}
            {tab}
          </button>
        );
      })}
    </div>
  );
}

// ── Metric card ─────────────────────────────────────────────────────────────
function MetricCard({ title, value, metricKey, explanation }) {
  const [open, setOpen] = useState(false);
  const status    = getStatus(value, metricKey);
  const valColor  = STATUS_VALUE[status];
  const topBorder = STATUS_BORDER[status];
  const isRatio   = metricKey === "disparate_impact" || metricKey === "consistency_score";
  const desc      = isRatio ? "Ideal: 1.0 (80% Rule)" : metricKey === "counterfactual_flip_rate" ? "Ideal: < 0.05" : "Ideal: 0.0";

  return (
    <div style={{
      background: "#0d0d14",
      borderRadius: "12px",
      border: "1px solid rgba(255,255,255,0.06)",
      borderTop: `2px solid ${topBorder}`,
      padding: "1.25rem 1.4rem",
      display: "flex",
      flexDirection: "column",
    }}>
      {/* Title — always neutral gray-white, never colored */}
      <h4 style={{
        color: "#94a3b8",
        fontSize: "11px",
        margin: "0 0 0.55rem",
        fontFamily: "'Inter', sans-serif",
        fontWeight: 600,
        textTransform: "uppercase",
        letterSpacing: "0.1em",
      }}>{title}</h4>

      {/* Value — colored by status, font by .metric-value class */}
      <div
        className="metric-value"
        style={{
          color: valColor,
          letterSpacing: "-0.02em",
          lineHeight: 1,
          marginBottom: "0.3rem",
        }}
      >
        {value.toFixed(3)}
      </div>
      <div style={{
        fontSize: "12px",
        color: "#94a3b8",
        fontFamily: "'Inter', sans-serif",
        marginBottom: explanation ? "0.7rem" : 0,
      }}>
        {desc}
      </div>

      {/* Collapsible explanation — plain text, no inner box */}
      {explanation && (
        <>
          {open && (
            <p style={{
              margin: "0 0 0.55rem",
              fontSize: "14px",
              fontWeight: 400,
              color: "#cbd5e1",
              lineHeight: 1.7,
              fontFamily: "'Inter', sans-serif",
              padding: 0,
              background: "none",
              border: "none",
            }}>
              {explanation}
            </p>
          )}
          <button
            onClick={() => setOpen(v => !v)}
            style={{
              background: "none",
              border: "none",
              color: "#7c7c8a",
              fontSize: "13px",
              fontWeight: 500,
              cursor: "pointer",
              padding: 0,
              display: "flex",
              alignItems: "center",
              gap: "0.2rem",
              marginTop: "auto",
              fontFamily: "'Inter', sans-serif",
              transition: "color 0.15s",
            }}
            onMouseEnter={(e) => { e.currentTarget.style.color = "#e2e8f0"; }}
            onMouseLeave={(e) => { e.currentTarget.style.color = "#7c7c8a"; }}
          >
            {open ? <ChevronUp size={11} /> : <ChevronDown size={11} />}
            {open ? "Hide explanation" : "Show explanation"}
          </button>
        </>
      )}
    </div>
  );
}

// ── Shared table styles ─────────────────────────────────────────────────────
const panelStyle = {
  background: "#0d0d14",
  padding: "1.25rem",
  borderRadius: "12px",
  border: "1px solid rgba(255,255,255,0.06)",
};

const thStyle = {
  padding: "0.55rem 1rem",
  color: "#94a3b8",
  textAlign: "left",
  fontWeight: 600,
  fontSize: "11px",
  fontFamily: "'Inter', sans-serif",
  textTransform: "uppercase",
  letterSpacing: "0.08em",
};

const tdStyle = {
  padding: "0.5rem 1rem",
  fontSize: "14px",
  fontWeight: 400,
  fontFamily: "'Inter', sans-serif",
  color: "#f1f5f9",
};

/* Group label / value helpers */
const grpLabel = { fontSize: "14px", fontWeight: 500, fontFamily: "'Inter', sans-serif", color: "#f1f5f9" };
const grpValue = { fontSize: "14px", fontWeight: 600, fontFamily: "'JetBrains Mono', monospace", color: "#ffffff" };

// ── Main component ──────────────────────────────────────────────────────────
export default function GlobalMetricsStep({ analysisResult, onNext, onPrev, executiveSummary, setExecutiveSummary, evaluationId, token, isConnector }) {
  const [activeTab, setActiveTab] = useState("Overview");
  const [retrying, setRetrying] = useState(false);
  const insights = executiveSummary && typeof executiveSummary === "object" ? executiveSummary : null;
  
  const handleRetryInsights = async () => {
    if (!evaluationId || !token) return;
    setRetrying(true);
    try {
      const res = await fetch(`/api/evaluations/${evaluationId}/retry-insights`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` }
      });
      if (!res.ok) throw new Error("Retry failed");
      const data = await res.json();
      setExecutiveSummary(data.insights);
    } catch (err) {
      console.error("Retry error:", err);
    } finally {
      setRetrying(false);
    }
  };

  useEffect(() => {
    if (analysisResult?.insights && executiveSummary === null) {
      setExecutiveSummary(analysisResult.insights);
    }
  }, [analysisResult, executiveSummary, setExecutiveSummary]);

  if (!analysisResult) return null;

  const {
    metrics, group_selection_rates, intersectional_metrics,
    dataset_bias, group_breakdown, threshold_sensitivity,
    calibration, task_type, regression_metrics,
  } = analysisResult;
  const isRegression = task_type === "regression";

  const calibrationChartData = (() => {
    if (!calibration) return [];
    const privCurve   = calibration.privileged?.curve   || [];
    const unprivCurve = calibration.unprivileged?.curve || [];
    const maxLen = Math.max(privCurve.length, unprivCurve.length);
    return Array.from({ length: maxLen }, (_, i) => {
      const p = privCurve[i];
      const u = unprivCurve[i];
      const meanPred = p?.mean_pred ?? u?.mean_pred ?? i / maxLen;
      return {
        mean_pred:    parseFloat(meanPred.toFixed(2)),
        privileged:   p ? parseFloat(p.frac_pos.toFixed(3)) : undefined,
        unprivileged: u ? parseFloat(u.frac_pos.toFixed(3)) : undefined,
        ideal: parseFloat(meanPred.toFixed(3)),
      };
    });
  })();

  const handleDownloadReport = () => {
    const blob = new Blob([JSON.stringify(analysisResult, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = "autobias_report.json"; a.click();
    URL.revokeObjectURL(url);
  };

  const statusVal = (v, good) => ({ color: good ? "#ffffff" : "#f87171" });

  // ── OVERVIEW TAB ─────────────────────────────────────────────────────────
  const OverviewTab = () => (
    <div>
      {isRegression && regression_metrics ? (
        <>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 16, marginBottom: "1.5rem" }}>
            {[
              { title: "Mean Pred. Difference", value: regression_metrics.mean_prediction_difference, type: "diff", insightKey: "mean_prediction_difference" },
              { title: "MAE Difference",         value: regression_metrics.mae_difference,             type: "diff", insightKey: "mae_difference" },
              { title: "MSE Difference",         value: regression_metrics.mse_difference,             type: "diff", insightKey: "mse_difference" },
              { title: "KS Stat (Predictions)", value: regression_metrics.ks_statistic_predictions,   type: "diff", insightKey: "ks_statistic_predictions" },
            ].map(({ title, value, type, insightKey }) => (
              <MetricCard key={title} title={title} value={value ?? 0} type={type} explanation={insights?.[insightKey]?.explanation} />
            ))}
          </div>
          <div style={{ ...panelStyle, marginBottom: "1.5rem" }}>
            <h3 style={{ fontSize: "13px", marginTop: 0, marginBottom: "1rem", color: "#a78bfa", fontFamily: "'Inter', sans-serif", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.08em" }}>Per-Group Regression Stats</h3>
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead>
                <tr style={{ borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
                  {["Group", "Mean Prediction", "Mean Actual", "MAE", "MSE", "RMSE"].map(h => <th key={h} style={thStyle}>{h}</th>)}
                </tr>
              </thead>
              <tbody>
                {["privileged", "unprivileged"].map(grp => {
                  const s = regression_metrics[grp];
                  return (
                    <tr key={grp} style={{ borderBottom: "1px solid rgba(255,255,255,0.04)" }}>
                      <td style={{ ...tdStyle, fontWeight: 600, textTransform: "capitalize" }}>{grp}</td>
                      {[s.mean_pred, s.mean_true, s.mae, s.mse, s.rmse].map((v, i) => (
                        <td key={i} style={tdStyle}>{v?.toFixed(3)}</td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 16, marginBottom: "1.5rem" }}>
          <MetricCard title="Disparate Impact"         value={metrics.disparate_impact}                     metricKey="disparate_impact"             explanation={insights?.disparate_impact?.explanation} />
          <MetricCard title="Statistical Parity Diff"  value={metrics.statistical_parity_difference}        metricKey="statistical_parity_difference" explanation={insights?.statistical_parity_difference?.explanation} />
          <MetricCard title="Equal Opportunity Diff"   value={metrics.equal_opportunity_difference}         metricKey="equal_opportunity_difference"  explanation={insights?.equal_opportunity_difference?.explanation} />
          <MetricCard title="Consistency Score"        value={metrics.consistency_score}                    metricKey="consistency_score"            explanation={insights?.consistency_score?.explanation} />
          <MetricCard title="Avg Odds Difference"      value={metrics.average_odds_difference ?? 0}         metricKey="average_odds_difference"      explanation={insights?.average_odds_difference?.explanation} />
          <MetricCard title="Counterfactual Flip Rate" value={analysisResult.counterfactual_flip_rate ?? 0} metricKey="counterfactual_flip_rate"     explanation={insights?.counterfactual_flip_rate?.explanation} />
        </div>
      )}

      {/* Selection rates + Intersectional */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
        <div style={panelStyle}>
        <h3 style={{ fontSize: "13px", marginTop: 0, marginBottom: "1rem", color: "#a78bfa", textTransform: "uppercase", letterSpacing: "0.08em", fontFamily: "'Inter', sans-serif", fontWeight: 600 }}>Group Selection Rates</h3>
          {Object.entries(group_selection_rates).map(([grp, rate]) => (
            <div key={grp} style={{ display: "flex", justifyContent: "space-between", marginBottom: "0.5rem", paddingBottom: "0.5rem", borderBottom: "1px solid rgba(255,255,255,0.04)" }}>
              <span style={{ ...grpLabel, textTransform: "capitalize" }}>{grp}</span>
              <span style={{ ...grpValue }}>{(rate * 100).toFixed(1)}%</span>
            </div>
          ))}
        </div>
        <div style={panelStyle}>
        <h3 style={{ fontSize: "13px", marginTop: 0, marginBottom: "1rem", color: "#a78bfa", textTransform: "uppercase", letterSpacing: "0.08em", fontFamily: "'Inter', sans-serif", fontWeight: 600 }}>Intersectional Extremes</h3>
          {intersectional_metrics?.slice(0, 4).map((im, idx) => (
            <div key={idx} style={{ marginBottom: "0.6rem", display: "flex", justifyContent: "space-between" }}>
              <span style={{ color: "#cbd5e1", fontSize: "14px", fontFamily: "'Inter', sans-serif", fontWeight: 500 }}>{im.subgroup}</span>
              <span style={{ fontWeight: 600, fontSize: "14px", fontFamily: "'JetBrains Mono', monospace", color: im.disparate_impact < 0.8 ? "#fbbf24" : "#ffffff" }}>
                DI: {im.disparate_impact?.toFixed(2) || "N/A"}
              </span>
            </div>
          ))}
          {(!intersectional_metrics || intersectional_metrics.length === 0) && (
            <div style={{ color: "#cbd5e1", fontStyle: "italic", fontSize: "13px", fontFamily: "'Inter', sans-serif" }}>No intersectional boundaries detected.</div>
          )}
        </div>
      </div>
    </div>
  );

  // ── GROUP ANALYSIS TAB ────────────────────────────────────────────────────
  const GroupAnalysisTab = () => (
    <div style={{ display: "flex", flexDirection: "column", gap: "1.75rem" }}>

      {!isRegression && dataset_bias && (
        <div>
          <h3 style={{ fontSize: "13px", color: "#a78bfa", marginBottom: "0.75rem", fontFamily: "'Inter', sans-serif", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.08em" }}>Dataset Bias vs Model Bias</h3>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
            {[
              { label: "Data Bias (ground-truth labels)", spd: dataset_bias.spd_data, di: dataset_bias.di_data },
              { label: "Model Bias (predictions)", spd: metrics.statistical_parity_difference, di: metrics.disparate_impact },
            ].map(({ label, spd, di }) => (
              <div key={label} style={panelStyle}>
                <h4 style={{ margin: "0 0 0.85rem", color: "#64748b", fontSize: "11px", textTransform: "uppercase", letterSpacing: "0.08em", fontFamily: "'Inter', sans-serif", fontWeight: 600 }}>{label}</h4>
                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "0.45rem" }}>
                  <span style={{ ...grpLabel }}>SPD</span>
                  <span style={{ fontFamily: "'JetBrains Mono', monospace", fontWeight: 600, fontSize: "14px", color: Math.abs(spd) > 0.1 ? "#f87171" : "#ffffff" }}>{spd.toFixed(3)}</span>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between" }}>
                  <span style={{ ...grpLabel }}>DI</span>
                  <span style={{ fontFamily: "'JetBrains Mono', monospace", fontWeight: 600, fontSize: "14px", color: di < 0.8 ? "#f87171" : "#ffffff" }}>{di.toFixed(3)}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {group_breakdown?.by_group?.length > 0 && (
        <div>
          <h3 style={{ fontSize: "13px", color: "#a78bfa", marginBottom: "0.75rem", fontFamily: "'Inter', sans-serif", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.08em" }}>Per-Group Breakdown (Fairlearn)</h3>
          <div style={{ ...panelStyle, overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead>
                <tr style={{ borderBottom: "1px solid rgba(255,255,255,0.07)" }}>
                  {["Group", "Accuracy", "F1", "Precision", "Recall", "Selection Rate"].map(h => <th key={h} style={thStyle}>{h}</th>)}
                </tr>
              </thead>
              <tbody>
                {group_breakdown.by_group.map(row => (
                  <tr key={row.group} style={{ borderBottom: "1px solid rgba(255,255,255,0.04)" }}>
                    <td style={{ ...tdStyle, fontWeight: 600 }}>{row.group}</td>
                    {["accuracy", "f1", "precision", "recall", "selection_rate"].map(k => (
                      <td key={k} style={{ ...tdStyle, color: row[k] < 0.5 ? "#f87171" : "rgba(255,255,255,0.8)" }}>{row[k].toFixed(3)}</td>
                    ))}
                  </tr>
                ))}
                {group_breakdown.difference && (
                  <tr style={{ borderTop: "2px solid rgba(255,255,255,0.08)" }}>
                    <td style={{ ...tdStyle, color: "#64748b", fontStyle: "italic" }}>Disparity</td>
                    {["accuracy", "f1", "precision", "recall", "selection_rate"].map(k => (
                      <td key={k} style={{ ...tdStyle, color: group_breakdown.difference[k] > 0.1 ? "#f87171" : "rgba(255,255,255,0.8)" }}>{group_breakdown.difference[k].toFixed(3)}</td>
                    ))}
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {!isRegression && threshold_sensitivity?.length > 0 && (
        <div>
          <h3 style={{ fontSize: "13px", color: "#a78bfa", marginBottom: "0.75rem", fontFamily: "'Inter', sans-serif", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.08em" }}>Threshold Sensitivity</h3>
          <div style={{ ...panelStyle, height: 240 }}>
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={threshold_sensitivity} margin={{ top: 8, right: 16, bottom: 8, left: 0 }}>
                <XAxis dataKey="threshold" tick={{ fill: "#64748b", fontSize: 11, fontFamily: "Inter" }} tickFormatter={v => v.toFixed(2)} />
                <YAxis tick={{ fill: "#64748b", fontSize: 11, fontFamily: "Inter" }} domain={[-1, 1.5]} />
                <Tooltip contentStyle={{ backgroundColor: "#0d0d14", border: "1px solid rgba(255,255,255,0.08)", borderRadius: "8px", color: "#e2e8f0", fontFamily: "Inter", fontSize: "13px" }} formatter={val => val?.toFixed(3)} />
                <Legend wrapperStyle={{ color: "#94a3b8", fontSize: "13px", fontFamily: "Inter" }} />
                <Line type="monotone" dataKey="di"       stroke="#7c3aed" dot={false} name="Disparate Impact" strokeWidth={2} />
                <Line type="monotone" dataKey="accuracy" stroke="#a855f7" dot={false} name="Accuracy"         strokeWidth={2} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {calibration && calibrationChartData.length > 0 && (
        <div>
          <h3 style={{ fontSize: "13px", color: "#a78bfa", marginBottom: "0.75rem", fontFamily: "'Inter', sans-serif", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.08em" }}>Calibration Curves</h3>
          <div style={{ ...panelStyle, height: 240 }}>
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={calibrationChartData} margin={{ top: 8, right: 16, bottom: 8, left: 0 }}>
                <XAxis dataKey="mean_pred" tick={{ fill: "#64748b", fontSize: 11, fontFamily: "Inter" }} tickFormatter={v => v.toFixed(2)} />
                <YAxis tick={{ fill: "#64748b", fontSize: 11, fontFamily: "Inter" }} domain={[0, 1]} />
                <Tooltip contentStyle={{ backgroundColor: "#0d0d14", border: "1px solid rgba(255,255,255,0.08)", borderRadius: "8px", color: "#e2e8f0", fontFamily: "Inter", fontSize: "13px" }} formatter={val => val?.toFixed(3)} />
                <Legend wrapperStyle={{ color: "#94a3b8", fontSize: "13px", fontFamily: "Inter" }} />
                <Line type="monotone" dataKey="privileged"   stroke="#7c3aed" dot={false} name="Privileged"   strokeWidth={2} />
                <Line type="monotone" dataKey="unprivileged" stroke="#f87171" dot={false} name="Unprivileged" strokeWidth={2} />
                <Line type="monotone" dataKey="ideal" stroke="rgba(255,255,255,0.18)" dot={false} name="Ideal" strokeWidth={1} strokeDasharray="4 4" />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <div style={{ display: "flex", gap: "0.6rem", marginTop: "0.65rem", flexWrap: "wrap" }}>
            {calibration.privileged?.ece !== undefined && (
              <span style={{ fontSize: "13px", fontFamily: "'JetBrains Mono', monospace", fontWeight: 500, background: "rgba(124,58,237,0.1)", color: "#e2e8f0", padding: "0.2rem 0.65rem", borderRadius: "20px", border: "1px solid rgba(124,58,237,0.2)" }}>
                Privileged ECE: {calibration.privileged.ece.toFixed(4)}
              </span>
            )}
            {calibration.unprivileged?.ece !== undefined && (
              <span style={{ fontSize: "13px", fontFamily: "'JetBrains Mono', monospace", fontWeight: 500, background: "rgba(248,113,113,0.08)", color: "#e2e8f0", padding: "0.2rem 0.65rem", borderRadius: "20px", border: "1px solid rgba(248,113,113,0.2)" }}>
                Unprivileged ECE: {calibration.unprivileged.ece.toFixed(4)}
              </span>
            )}
          </div>
        </div>
      )}

      {analysisResult.top_features?.length > 0 && (
        <div>
          <h3 style={{ fontSize: "13px", color: "#a78bfa", marginBottom: "0.75rem", fontFamily: "'Inter', sans-serif", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.08em" }}>Proxy &amp; Root Cause Analysis</h3>
          <div style={{ ...panelStyle, overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead>
                <tr style={{ borderBottom: "1px solid rgba(255,255,255,0.07)" }}>
                  {["Feature", "Model Importance", "Correlation (Sensitive Attr)"].map(h => <th key={h} style={thStyle}>{h}</th>)}
                </tr>
              </thead>
              <tbody>
                {analysisResult.top_features.map((f, i) => (
                  <tr key={i} style={{ borderBottom: "1px solid rgba(255,255,255,0.04)" }}>
                    <td style={{ ...tdStyle, fontWeight: 600 }}>{f.feature}</td>
                    <td style={tdStyle}>{(f.importance * 100).toFixed(1)}%</td>
                    <td style={{ ...tdStyle, color: f.corr_with_sensitive > 0.2 ? "#f87171" : "rgba(255,255,255,0.8)" }}>
                      {(f.corr_with_sensitive * 100).toFixed(1)}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {analysisResult.feature_distributions?.length > 0 && (
        <div>
          <h3 style={{ fontSize: "13px", color: "#a78bfa", marginBottom: "0.75rem", fontFamily: "'Inter', sans-serif", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.08em" }}>Distribution Shift Across Groups</h3>
          <div style={{ ...panelStyle, overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead>
                <tr style={{ borderBottom: "1px solid rgba(255,255,255,0.07)" }}>
                  {["Feature", "KS Distance", "Wasserstein Distance"].map(h => <th key={h} style={thStyle}>{h}</th>)}
                </tr>
              </thead>
              <tbody>
                {analysisResult.feature_distributions.map((f, i) => (
                  <tr key={i} style={{ borderBottom: "1px solid rgba(255,255,255,0.04)" }}>
                    <td style={{ ...tdStyle, fontWeight: 600 }}>{f.feature}</td>
                    <td style={{ ...tdStyle, color: f.ks_statistic > 0.15 ? "#fbbf24" : "rgba(255,255,255,0.8)" }}>
                      {f.ks_statistic?.toFixed(3) || "N/A"}
                    </td>
                    <td style={tdStyle}>{f.wasserstein_distance?.toFixed(3) || "N/A"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );

  // ── AI INSIGHTS TAB ───────────────────────────────────────────────────────
  const AIInsightsTab = () => {
    const riskColor = RISK_COLORS[insights?.overall_risk] || RISK_COLORS.UNKNOWN;
    const hasError = insights?.overall_risk === "UNKNOWN" || insights?._parse_error;

    if (!insights) {
      return (
        <div style={{ ...panelStyle, textAlign: "center", padding: "3rem" }}>
          <Sparkles size={28} style={{ display: "block", margin: "0 auto 1rem", color: "#7c3aed", opacity: 0.45 }} />
          <p style={{ color: "#94a3b8", fontStyle: "italic", margin: 0, fontSize: "14px", fontFamily: "'Inter', sans-serif" }}>
            Insights will appear here once analysis completes with Gemini enabled.
          </p>
        </div>
      );
    }
    return (
      <div>
        {/* Risk banner */}
        <div style={{
          padding: "1.25rem 1.5rem",
          borderRadius: "12px",
          border: `1px solid ${riskColor}`,
          background: `${riskColor}12`,
          display: "flex", gap: "1.5rem", alignItems: "flex-start",
          marginBottom: "1.5rem",
        }}>
          <div style={{ flexShrink: 0 }}>
            <div style={{ fontSize: "11px", color: "#64748b", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 4, fontFamily: "'Inter', sans-serif", fontWeight: 600 }}>Overall Risk</div>
            <div style={{ fontWeight: 700, fontSize: "22px", color: riskColor, fontFamily: "'JetBrains Mono', monospace" }}>
              {insights.overall_risk || "—"}
            </div>
          </div>
          <div style={{ borderLeft: "1px solid rgba(255,255,255,0.07)", paddingLeft: "1.5rem", flex: 1, display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
            <div>
              <div style={{ fontSize: "11px", color: "#64748b", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 6, fontFamily: "'Inter', sans-serif", fontWeight: 600 }}>Assessment</div>
              <p style={{ margin: 0, color: "#cbd5e1", fontSize: "14px", lineHeight: 1.7, fontFamily: "'Inter', sans-serif", fontWeight: 400 }}>
                {insights.overall_assessment || "No assessment available."}
              </p>
            </div>
            {hasError && evaluationId && token && (
              <button
                onClick={handleRetryInsights}
                disabled={retrying}
                style={{
                  background: "rgba(124,58,237,0.1)", border: "1px solid rgba(124,58,237,0.3)", color: "#c4b5fd",
                  padding: "0.4rem 0.8rem", borderRadius: "8px", fontSize: "13px", cursor: retrying ? "not-allowed" : "pointer",
                  display: "flex", alignItems: "center", gap: "0.4rem", fontFamily: "'Inter', sans-serif",
                  opacity: retrying ? 0.5 : 1, transition: "background 0.2s"
                }}
              >
                <RefreshCw size={14} className={retrying ? "spin" : ""} />
                {retrying ? "Retrying..." : "Retry Insights"}
              </button>
            )}
          </div>
        </div>

        {/* Per-metric cards */}
        <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
          {Object.entries(insights)
            .filter(([k]) => !["overall_risk", "overall_assessment"].includes(k) && insights[k]?.explanation)
            .map(([key, val]) => (
              <div key={key} style={{ background: "#0d0d14", border: "1px solid rgba(255,255,255,0.06)", borderRadius: "10px", padding: "0.9rem 1.1rem" }}>
                <div style={{ fontSize: "11px", fontWeight: 600, color: "#a78bfa", textTransform: "uppercase", letterSpacing: "0.1em", marginBottom: "0.4rem", fontFamily: "'Inter', sans-serif" }}>
                  {key.replace(/_/g, " ")}
                </div>
                <p style={{ margin: 0, color: "#cbd5e1", fontSize: "14px", lineHeight: 1.7, fontFamily: "'Inter', sans-serif", fontWeight: 400 }}>
                  {val.explanation}
                </p>
              </div>
            ))}
        </div>
      </div>
    );
  };

  return (
    <div style={{ width: "100%", padding: "0.25rem 0" }}>
      {/* Header */}
      <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "0.35rem" }}>
        <BarChart2 style={{ color: "#7c3aed" }} size={22} />
        <h2 style={{ margin: 0, fontFamily: "'Inter', sans-serif", fontWeight: 700, fontSize: "22px", color: "#ffffff", letterSpacing: "-0.01em" }}>
          Global Fairness Metrics
        </h2>
      </div>
      <p style={{ color: "#94a3b8", fontSize: "14px", fontFamily: "'Inter', sans-serif", marginBottom: "1.75rem", fontWeight: 400 }}>
        Mathematical evaluation of overall model bias — explore tabs for detailed breakdowns.
      </p>

      <TabBar active={activeTab} onChange={setActiveTab} />

      {activeTab === "Overview"       && <OverviewTab />}
      {activeTab === "Group Analysis" && <GroupAnalysisTab />}
      {activeTab === "AI Insights"    && <AIInsightsTab />}

      <div className="nav-buttons" style={{ marginTop: "2rem" }}>
        <button className="btn-secondary" onClick={onPrev}><ArrowLeft size={15} /> Back</button>
        <button className="btn-secondary" onClick={handleDownloadReport}><Download size={14} /> Export JSON</button>
        <button className="btn-primary" onClick={onNext}>
          {isConnector ? "Finish & Go to Dashboard" : "Inspect Local SHAP"} <ArrowRight size={15} />
        </button>
      </div>
    </div>
  );
}
