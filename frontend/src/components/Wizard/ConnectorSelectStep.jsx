import { useState, useEffect } from "react";
import { motion } from "framer-motion";
import {
  Link2, CheckCircle2, Clock, Trash2, Plus, ChevronRight, Loader2
} from "lucide-react";

const CARD_STYLE = {
  background: "rgba(255,255,255,0.03)",
  border: "1px solid rgba(255,255,255,0.09)",
  borderRadius: "14px",
  padding: "1.1rem 1.25rem",
  display: "flex",
  alignItems: "center",
  gap: "1rem",
  transition: "border-color 0.2s, background 0.2s",
};

const TYPE_COLORS = { binary: "#6366f1", multiclass: "#f59e0b", regression: "#10b981" };

function ConnectorCard({ connector, onUse, onEditAndUse, onDelete }) {
  const [hovered, setHovered] = useState(false);
  const col = TYPE_COLORS[connector.model_type] || "#6366f1";
  return (
    <div
      style={{ ...CARD_STYLE, borderColor: hovered ? col : "rgba(255,255,255,0.09)", background: hovered ? "rgba(255,255,255,0.055)" : "rgba(255,255,255,0.03)", cursor: "default" }}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      {/* Icon */}
      <div style={{ width: 38, height: 38, borderRadius: "10px", background: `${col}18`, border: `1px solid ${col}30`, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
        <Link2 size={16} style={{ color: col }} />
      </div>

      {/* Info */}
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", marginBottom: "0.2rem" }}>
          <span style={{ fontWeight: 700, fontSize: "0.9rem", color: "var(--text-main)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
            {connector.provider_name}
          </span>
          <span style={{ fontSize: "0.68rem", fontWeight: 700, color: col, background: `${col}15`, border: `1px solid ${col}35`, padding: "1px 7px", borderRadius: "99px", textTransform: "uppercase", flexShrink: 0 }}>
            {connector.model_type}
          </span>
        </div>
        <div style={{ fontSize: "0.8rem", color: "var(--text-sub)", marginBottom: "0.15rem", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
          {connector.model_name}
        </div>
        <div style={{ fontSize: "0.72rem", color: "rgba(255,255,255,0.25)", fontFamily: "monospace", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
          {connector.transport?.base_url}{connector.transport?.endpoint_path}
        </div>
      </div>

      {/* Actions */}
      <div style={{ display: "flex", gap: "0.5rem", flexShrink: 0, alignItems: "center" }}>
        <button
          onClick={onDelete}
          title="Delete Connector"
          style={{
            background: "rgba(239,68,68,0.08)", border: "1px solid rgba(239,68,68,0.22)", color: "#f87171",
            borderRadius: "7px", padding: "0.38rem", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center",
            transition: "background 0.2s"
          }}
          onMouseEnter={(e) => e.currentTarget.style.background = "rgba(239,68,68,0.15)"}
          onMouseLeave={(e) => e.currentTarget.style.background = "rgba(239,68,68,0.08)"}
        >
          <Trash2 size={13} />
        </button>
        <button
          onClick={onEditAndUse}
          style={{ fontSize: "0.78rem", color: "var(--text-sub)", background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.12)", borderRadius: "7px", padding: "0.35rem 0.75rem", cursor: "pointer" }}
        >
          Edit
        </button>
        <button
          onClick={onUse}
          style={{ fontSize: "0.78rem", color: "#fff", background: `linear-gradient(135deg, ${col} 0%, #7c3aed 100%)`, border: "none", borderRadius: "7px", padding: "0.35rem 0.75rem", cursor: "pointer", display: "flex", alignItems: "center", gap: "0.3rem" }}
        >
          Use <ChevronRight size={12} />
        </button>
      </div>
    </div>
  );
}

export default function ConnectorSelectStep({ token, onSelectConnector, onNewConnector }) {
  const [connectors, setConnectors] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    setLoading(true);
    fetch("/api/connectors", { headers: { Authorization: `Bearer ${token}` } })
      .then(r => r.ok ? r.json() : [])
      .then(data => { setConnectors(Array.isArray(data) ? data : []); setLoading(false); })
      .catch(() => { setError("Could not load saved connectors."); setLoading(false); });
  }, [token]);

  const handleDelete = async (e, id) => {
    e.stopPropagation();
    if (!window.confirm("Are you sure you want to delete this connector?")) return;
    try {
      const res = await fetch(`/api/connectors/${id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        setConnectors(prev => prev.filter(c => c.id !== id));
      } else {
        alert("Failed to delete connector");
      }
    } catch (err) {
      console.error(err);
      alert("Error deleting connector");
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, ease: "easeOut" }}
      style={{ maxWidth: 680, margin: "0 auto" }}
    >
      {/* Header */}
      <div style={{ marginBottom: "1.75rem" }}>
        <h2 style={{ fontFamily: "var(--font-heading)", fontWeight: 800, fontSize: "1.35rem", letterSpacing: "-0.03em", color: "var(--text-main)", marginBottom: "0.4rem" }}>
          Connect External ML API
        </h2>
        <p style={{ color: "var(--text-sub)", fontSize: "0.88rem" }}>
          Use a saved connector or register a new one. Your API key is stored on your account.
        </p>
      </div>

      {/* New Connector button */}
      <motion.button
        whileHover={{ scale: 1.01 }}
        whileTap={{ scale: 0.98 }}
        onClick={onNewConnector}
        style={{
          width: "100%", display: "flex", alignItems: "center", gap: "0.9rem",
          background: "rgba(99,102,241,0.08)", border: "1px dashed rgba(99,102,241,0.4)",
          borderRadius: "14px", padding: "1rem 1.25rem", cursor: "pointer",
          marginBottom: "1.25rem", textAlign: "left",
        }}
      >
        <div style={{ width: 38, height: 38, borderRadius: "10px", background: "rgba(99,102,241,0.15)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
          <Plus size={18} style={{ color: "#818cf8" }} />
        </div>
        <div>
          <div style={{ fontWeight: 700, fontSize: "0.92rem", color: "#818cf8" }}>Register New Connector</div>
          <div style={{ fontSize: "0.8rem", color: "var(--text-sub)" }}>Fill in your API details, endpoint, and auth</div>
        </div>
        <ChevronRight size={16} style={{ color: "#818cf8", marginLeft: "auto", flexShrink: 0 }} />
      </motion.button>

      {/* Saved connectors */}
      {loading && (
        <div style={{ textAlign: "center", padding: "2rem", color: "var(--text-sub)", display: "flex", alignItems: "center", justifyContent: "center", gap: "0.5rem" }}>
          <Loader2 size={16} className="spin" /> Loading saved connectors…
        </div>
      )}

      {!loading && error && (
        <p style={{ color: "#f87171", fontSize: "0.83rem", textAlign: "center", padding: "1rem" }}>{error}</p>
      )}

      {!loading && !error && connectors.length === 0 && (
        <div style={{ textAlign: "center", padding: "2rem", color: "var(--text-sub)", background: "rgba(255,255,255,0.02)", borderRadius: "12px", border: "1px solid rgba(255,255,255,0.07)" }}>
          <Link2 size={24} style={{ marginBottom: "0.75rem", opacity: 0.35 }} />
          <p style={{ fontSize: "0.85rem" }}>No saved connectors yet.</p>
          <p style={{ fontSize: "0.78rem", marginTop: "0.3rem", opacity: 0.6 }}>Register your first connector above.</p>
        </div>
      )}

      {!loading && connectors.length > 0 && (
        <div>
          <p style={{ fontSize: "0.78rem", color: "var(--text-sub)", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: "0.7rem" }}>
            Saved Connectors ({connectors.length})
          </p>
          <div style={{ display: "flex", flexDirection: "column", gap: "0.6rem" }}>
            {connectors.map(c => (
              <ConnectorCard
                key={c.id}
                connector={c}
                onUse={() => onSelectConnector(c.id, c.model_type)}
                onEditAndUse={() => onNewConnector(c)}
                onDelete={(e) => handleDelete(e, c.id)}
              />
            ))}
          </div>
        </div>
      )}
    </motion.div>
  );
}
