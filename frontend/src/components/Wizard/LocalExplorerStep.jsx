import { useState, useEffect, useMemo } from "react";
import { ArrowLeft, ArrowRight, MousePointerClick, Download } from "lucide-react";
import {
  ScatterChart,
  Scatter,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  Cell,
  BarChart,
  Bar,
  Legend,
} from "recharts";
import Papa from "papaparse";
import SidePanel from "./SidePanel";
import { useAuth } from "../../contexts/AuthContext";

export default function LocalExplorerStep({ sessionData, analysisResult, evaluationId, onNext, onPrev }) {
  const { token } = useAuth();
  const [dataset, setDataset] = useState([]);
  const [selectedPoint, setSelectedPoint] = useState(null);

  const { shap_values } = analysisResult;

  // Load the original CSV into memory for counterfactual injection
  useEffect(() => {
    if (!shap_values?.length) return;

    const parseComplete = (results) => {
      const cappedData = results.data.slice(0, shap_values.length);
      setDataset(cappedData);
    };

    if (sessionData.file instanceof File) {
      Papa.parse(sessionData.file, {
        header: true,
        skipEmptyLines: true,
        complete: parseComplete,
      });
    } else if (evaluationId) {
      fetch(`/api/evaluations/${evaluationId}/dataset`, {
        headers: { Authorization: `Bearer ${token}` },
      })
        .then((res) => res.text())
        .then((csvText) => {
          Papa.parse(csvText, {
            header: true,
            skipEmptyLines: true,
            complete: parseComplete,
          });
        })
        .catch((err) => console.error("Could not fetch dataset for local explorer:", err));
    }
  }, [sessionData.file, shap_values, evaluationId, token]);

  // Sub-sample for Recharts scatter to avoid DOM crashing (max 400 dots)
  const chartData = useMemo(() => {
    if (!shap_values) return [];

    return shap_values.slice(0, 400).map((shapMap, idx) => {
      const topFeature = Object.keys(shapMap)[0];
      return {
        id: idx,
        x: Math.random() * 100,
        y: shapMap[topFeature] || 0,
        index: idx,
        isPositive: (shapMap[topFeature] || 0) > 0,
      };
    });
  }, [shap_values]);

  // SHAP group comparison: mean |SHAP| per feature split by sensitive group
  const groupShapData = useMemo(() => {
    if (!shap_values?.length || !dataset.length) return [];

    const sensitiveCol =
      sessionData.sensitive_column ||
      analysisResult.detected_sensitive_cols?.[0];

    if (!sensitiveCol) return [];

    const privLabel = String(
      sessionData.privileged_value ||
      analysisResult.detected_sensitive_cols?.[0] ||
      ""
    );

    // Collect per-feature abs SHAP sums for each group
    const privSums = {};
    const unprivSums = {};
    const privCounts = {};
    const unprivCounts = {};

    shap_values.forEach((shapMap, idx) => {
      const row = dataset[idx];
      if (!row) return;
      const isPriv = String(row[sensitiveCol]) === privLabel;

      Object.entries(shapMap).forEach(([feat, val]) => {
        const absVal = Math.abs(val);
        if (isPriv) {
          privSums[feat] = (privSums[feat] || 0) + absVal;
          privCounts[feat] = (privCounts[feat] || 0) + 1;
        } else {
          unprivSums[feat] = (unprivSums[feat] || 0) + absVal;
          unprivCounts[feat] = (unprivCounts[feat] || 0) + 1;
        }
      });
    });

    const features = Object.keys(privSums).length
      ? Object.keys(privSums)
      : Object.keys(unprivSums);

    const data = features.map((feat) => ({
      feature: feat,
      privileged: privCounts[feat]
        ? parseFloat((privSums[feat] / privCounts[feat]).toFixed(4))
        : 0,
      unprivileged: unprivCounts[feat]
        ? parseFloat((unprivSums[feat] / unprivCounts[feat]).toFixed(4))
        : 0,
    }));

    // Sort by combined mean importance, take top 5
    data.sort((a, b) => b.privileged + b.unprivileged - (a.privileged + a.unprivileged));
    return data.slice(0, 5);
  }, [shap_values, dataset, sessionData, analysisResult]);

  const handlePointClick = (data) => {
    if (!dataset[data.index]) return;
    setSelectedPoint({ row: dataset[data.index], shap: shap_values[data.index] });
  };

  const handleDownloadReport = () => {
    const blob = new Blob([JSON.stringify(analysisResult, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "autobias_report.json";
    a.click();
    URL.revokeObjectURL(url);
  };

  const hasShap = shap_values?.length > 0;

  return (
    <div className="glass-panel" style={{ padding: "2.5rem", position: "relative" }}>
      <h2 className="title">Local Interpretability Explorer</h2>
      {hasShap ? (
        <p className="subtitle">
          Visualizing {chartData.length} records. Click any{" "}
          <span style={{ color: "var(--accent)" }}>data point</span> to inspect SHAP
          attributions and execute live counterfactuals.
        </p>
      ) : (
        <p className="subtitle">
          SHAP attributions are computed for locally uploaded model files. For external API connectors, individual-level SHAP values are not available as the model is remote.
        </p>
      )}

      {hasShap ? (
        <div style={{ display: "flex", gap: "2rem", height: "450px" }}>
          {/* Scatter Plot */}
          <div
            style={{
              flex: selectedPoint ? 2 : 1,
              transition: "all 0.3s ease",
              background: "rgba(0,0,0,0.2)",
              borderRadius: "12px",
              border: "1px solid var(--border)",
              display: "flex",
              flexDirection: "column",
            }}
          >
            {!selectedPoint && (
              <div
                style={{
                  padding: "1rem",
                  textAlign: "center",
                  color: "var(--text-muted)",
                  fontSize: "0.9rem",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: "8px",
                }}
              >
                <MousePointerClick size={16} /> Select a point to inspect
              </div>
            )}

            <div style={{ flex: 1, width: "100%", padding: "10px" }}>
              <ResponsiveContainer width="100%" height="100%">
                <ScatterChart margin={{ top: 20, right: 20, bottom: 20, left: 20 }}>
                  <XAxis type="number" dataKey="x" hide />
                  <YAxis
                    type="number"
                    dataKey="y"
                    tick={{ fill: "var(--text-muted)" }}
                    domain={["auto", "auto"]}
                  />
                  <Tooltip
                    cursor={{ strokeDasharray: "3 3" }}
                    contentStyle={{
                      backgroundColor: "var(--bg-panel)",
                      border: "1px solid var(--border)",
                      borderRadius: "8px",
                      backdropFilter: "blur(8px)",
                    }}
                  />
                  <Scatter
                    name="SHAP distribution"
                    data={chartData}
                    onClick={handlePointClick}
                    style={{ cursor: "pointer" }}
                  >
                    {chartData.map((entry, index) => (
                      <Cell
                        key={`cell-${index}`}
                        fill={
                          entry.id === selectedPoint?.index
                            ? "#ffffff"
                            : entry.isPositive
                            ? "var(--success)"
                            : "var(--danger)"
                        }
                        fillOpacity={entry.id === selectedPoint?.index ? 1 : 0.6}
                        r={entry.id === selectedPoint?.index ? 6 : 4}
                      />
                    ))}
                  </Scatter>
                </ScatterChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Dynamic Side Panel */}
          {selectedPoint && (
            <div style={{ flex: 1, overflowY: "auto", paddingRight: "5px" }}>
              <SidePanel
                sessionData={sessionData}
                analysisResult={analysisResult}
                selectedData={selectedPoint}
                onClose={() => setSelectedPoint(null)}
              />
            </div>
          )}
        </div>
      ) : (
        <div style={{
          display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center",
          padding: "3rem", gap: "1rem",
          background: "rgba(0,0,0,0.2)", borderRadius: "12px", border: "1px solid var(--border)",
          marginTop: "1.5rem",
        }}>
          <div style={{ fontSize: "2.5rem", opacity: 0.3 }}>📊</div>
          <div style={{ fontWeight: 600, color: "var(--text-muted)", fontSize: "1rem" }}>SHAP Not Available</div>
          <div style={{ color: "var(--text-sub)", fontSize: "0.85rem", textAlign: "center", maxWidth: 420 }}>
            SHAP attributions require direct access to the model internals. Since this evaluation used an external API connector, the model runs on a remote server and feature-level explanations cannot be computed.
          </div>
          <div style={{ color: "var(--text-sub)", fontSize: "0.82rem", textAlign: "center", maxWidth: 380, opacity: 0.75 }}>
            You can still explore group-level metrics, counterfactual flip rate, and intersectional bias in the Fairness Metrics tab.
          </div>
        </div>
      )}

      {/* SHAP Group Comparison */}
      {groupShapData.length > 0 && (
        <div style={{ marginTop: "2rem" }}>
          <h3 style={{ fontSize: "1.2rem", color: "var(--accent)", marginBottom: "1rem" }}>
            SHAP Feature Importance by Group
          </h3>
          <div
            style={{
              background: "rgba(0,0,0,0.2)",
              padding: "1.5rem",
              borderRadius: "12px",
              border: "1px solid var(--border)",
              height: groupShapData.length * 55 + 60,
            }}
          >
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                layout="vertical"
                data={groupShapData}
                margin={{ top: 5, right: 30, bottom: 5, left: 80 }}
              >
                <XAxis
                  type="number"
                  tick={{ fill: "var(--text-muted)", fontSize: 11 }}
                  tickFormatter={(v) => v.toFixed(3)}
                />
                <YAxis
                  type="category"
                  dataKey="feature"
                  tick={{ fill: "var(--text-muted)", fontSize: 12 }}
                  width={75}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "var(--bg-panel)",
                    border: "1px solid var(--border)",
                    borderRadius: "8px",
                  }}
                  formatter={(val) => val.toFixed(4)}
                />
                <Legend wrapperStyle={{ color: "var(--text-muted)", fontSize: "0.85rem" }} />
                <Bar dataKey="privileged" fill="var(--accent)" name="Privileged" />
                <Bar dataKey="unprivileged" fill="var(--danger)" name="Unprivileged" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      <div className="nav-buttons">
        <button className="btn-secondary" onClick={onPrev}><ArrowLeft size={18} /> Back</button>
        <button className="btn-secondary" onClick={handleDownloadReport}><Download size={16} /> Export JSON</button>
        <button className="btn-primary" onClick={onNext}>Initiate Mitigation <ArrowRight size={18} /></button>
      </div>
    </div>
  );
}
