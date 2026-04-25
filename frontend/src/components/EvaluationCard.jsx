import { useState } from "react";
import { BarChart2, Trash2, ArrowRight } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";

function MetricBadge({ label, value }) {
  if (value === null || value === undefined) return null;
  const isGood = label === "DI" ? value >= 0.8 : Math.abs(value) < 0.1;
  return (
    <span style={{
      fontSize: "0.7rem",
      padding: "0.2rem 0.55rem",
      borderRadius: "99px",
      // Good → purple, Bad → muted red
      background: isGood ? "rgba(124,58,237,0.15)" : "rgba(220,38,38,0.1)",
      color: isGood ? "#a855f7" : "#f87171",
      border: `1px solid ${isGood ? "rgba(124,58,237,0.3)" : "rgba(220,38,38,0.2)"}`,
      fontWeight: 600,
      letterSpacing: "0.02em",
      fontFamily: "var(--font-main)",
    }}>
      {label}: {typeof value === "number" ? value.toFixed(3) : value}
    </span>
  );
}

export default function EvaluationCard({ evaluation, onDeleted }) {
  const navigate = useNavigate();
  const { token } = useAuth();
  const [deleting, setDeleting] = useState(false);
  const [hovered, setHovered] = useState(false);

  const handleDelete = async (e) => {
    e.stopPropagation();
    if (!window.confirm(`Delete "${evaluation.name}"?`)) return;
    setDeleting(true);
    try {
      await fetch(`/api/evaluations/${evaluation.id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      onDeleted(evaluation.id);
    } catch {
      setDeleting(false);
    }
  };

  const date = new Date(evaluation.created_at).toLocaleDateString("en-US", {
    month: "short", day: "numeric", year: "numeric",
  });

  const taskLabel = {
    binary: "Binary Classification",
    multiclass: "Multiclass Classification",
    regression: "Regression",
  }[evaluation.task_type] || evaluation.task_type;

  const mitigationBadge = {
    1:  { cls: "badge badge-purple",  label: "Mitigated" },
    0:  { cls: "badge badge-warning", label: "Mitigation Available" },
    "-1": { cls: "badge badge-neutral", label: "Mitigation N/A" },
  }[String(evaluation.mitigation_status)];

  return (
    <div
      style={{
        background: "#0d0d14",
        border: `1px solid ${hovered ? "rgba(124,58,237,0.4)" : "rgba(124,58,237,0.12)"}`,
        borderRadius: "14px",
        padding: "1.5rem",
        cursor: "pointer",
        transition: "border-color 0.25s ease, transform 0.18s, box-shadow 0.25s ease",
        transform: hovered ? "translateY(-3px)" : "translateY(0)",
        boxShadow: hovered ? "0 0 30px rgba(124,58,237,0.1)" : "0 2px 12px rgba(0,0,0,0.35)",
      }}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onClick={() => navigate(`/analyze/${evaluation.id}`)}
    >
      {/* Header row */}
      <div style={{ display: "flex", alignItems: "flex-start", gap: "0.75rem", marginBottom: "0.9rem" }}>
        <div style={{
          width: 38, height: 38, flexShrink: 0,
          background: "#1a1a2e",
          border: "1px solid rgba(255,255,255,0.07)",
          borderRadius: "10px",
          display: "flex", alignItems: "center", justifyContent: "center",
          marginTop: "1px",
        }}>
          <BarChart2 size={17} style={{ color: "var(--accent-bright)" }} />
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{
            fontFamily: "var(--font-heading)",
            fontWeight: 700,
            fontSize: "1rem",
            letterSpacing: "-0.01em",
            color: "var(--text-main)",
            whiteSpace: "nowrap",
            overflow: "hidden",
            textOverflow: "ellipsis",
          }}>
            {evaluation.name}
          </div>
          <div style={{ color: "var(--text-muted)", fontSize: "0.775rem", marginTop: "3px" }}>
            {evaluation.dataset_filename && evaluation.model_filename
              ? `${evaluation.dataset_filename} / ${evaluation.model_filename}`
              : evaluation.dataset_filename || evaluation.model_filename || "—"}
          </div>
        </div>
      </div>

      {/* Task type line */}
      <div style={{ fontSize: "0.78rem", color: "var(--text-sub)", marginBottom: "0.75rem", lineHeight: 1.5 }}>
        <span style={{ color: "var(--text-muted)" }}>{taskLabel}</span>
        {evaluation.sensitive_column && (
          <> &nbsp;·&nbsp; Sensitive: <strong style={{ color: "var(--text-main)" }}>{evaluation.sensitive_column}</strong></>
        )}
        {evaluation.target_column && (
          <> &nbsp;·&nbsp; Target: <strong style={{ color: "var(--text-main)" }}>{evaluation.target_column}</strong></>
        )}
      </div>

      {/* Metric badges */}
      <div style={{ display: "flex", gap: "0.35rem", flexWrap: "wrap", marginBottom: "0.75rem" }}>
        <MetricBadge label="SPD" value={evaluation.spd} />
        <MetricBadge label="DI" value={evaluation.di} />
        <MetricBadge label="EOD" value={evaluation.eod} />
      </div>

      {/* Mitigation badge */}
      {mitigationBadge && (
        <div style={{ marginBottom: "1rem" }}>
          <span className={mitigationBadge.cls}>{mitigationBadge.label}</span>
        </div>
      )}

      {/* Footer */}
      <div style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        paddingTop: "0.9rem",
        borderTop: "1px solid var(--border-subtle)",
      }}>
        <span style={{ fontSize: "0.74rem", color: "var(--text-muted)" }}>{date}</span>
        <div style={{ display: "flex", gap: "0.5rem" }}>
          <button
            className="btn-primary"
            style={{ padding: "0.35rem 0.9rem", fontSize: "0.78rem", gap: "0.3rem" }}
            onClick={(e) => { e.stopPropagation(); navigate(`/analyze/${evaluation.id}`); }}
          >
            View <ArrowRight size={12} />
          </button>
          <button
            onClick={handleDelete}
            disabled={deleting}
            style={{
              background: "rgba(239,68,68,0.08)",
              border: "1px solid rgba(239,68,68,0.22)",
              color: "#f87171",
              borderRadius: "8px",
              padding: "0.35rem 0.6rem",
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              transition: "background 0.2s",
            }}
          >
            <Trash2 size={13} />
          </button>
        </div>
      </div>
    </div>
  );
}
