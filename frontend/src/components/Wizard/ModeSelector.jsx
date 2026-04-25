import { motion } from "framer-motion";
import { Upload, Link2 } from "lucide-react";

/**
 * ModeSelector — shown as the very first step of the WizardPage.
 * The user picks between uploading a model file or connecting an external ML API.
 */
export default function ModeSelector({ onSelectMode }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, ease: "easeOut" }}
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: "2.5rem",
        padding: "3rem 1rem",
      }}
    >
      <div style={{ textAlign: "center" }}>
        <h2
          style={{
            fontFamily: "var(--font-heading)",
            fontWeight: 800,
            fontSize: "1.75rem",
            letterSpacing: "-0.03em",
            color: "var(--text-main)",
            marginBottom: "0.5rem",
          }}
        >
          How will you provide the model?
        </h2>
        <p style={{ color: "var(--text-sub)", fontSize: "0.93rem" }}>
          Choose how AutoBias will access your ML model for fairness analysis
        </p>
      </div>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "1fr 1fr",
          gap: "1.5rem",
          width: "100%",
          maxWidth: "680px",
        }}
      >
        {/* File Upload Card */}
        <ModeCard
          icon={<Upload size={28} />}
          title="Import Model File"
          description="Upload a local model file. Supported formats: .pkl, .joblib, .onnx, .h5, .pt, .json, .txt"
          badge="Recommended"
          accentColor="var(--accent)"
          onClick={() => onSelectMode("file")}
        />

        {/* External API Card */}
        <ModeCard
          icon={<Link2 size={28} />}
          title="Connect External API"
          description="Connect any REST ML API endpoint. Your model stays on your server — we call it and record outputs."
          badge="New"
          accentColor="#a855f7"
          onClick={() => onSelectMode("connector")}
        />
      </div>

      <p style={{ color: "var(--text-sub)", fontSize: "0.78rem", textAlign: "center", maxWidth: "480px" }}>
        Both options produce the same fairness analysis — SPD, DI, EOD, SHAP attributions, AI summary, and more.
      </p>
    </motion.div>
  );
}

function ModeCard({ icon, title, description, badge, accentColor, onClick }) {
  return (
    <motion.button
      whileHover={{ scale: 1.02, y: -2 }}
      whileTap={{ scale: 0.98 }}
      onClick={onClick}
      style={{
        background: "rgba(255,255,255,0.03)",
        border: `1px solid rgba(255,255,255,0.1)`,
        borderRadius: "16px",
        padding: "2rem 1.5rem",
        cursor: "pointer",
        textAlign: "left",
        display: "flex",
        flexDirection: "column",
        gap: "1rem",
        transition: "border-color 0.2s, background 0.2s",
        position: "relative",
        overflow: "hidden",
      }}
      onMouseEnter={(e) => {
        e.currentTarget.style.borderColor = accentColor;
        e.currentTarget.style.background = "rgba(255,255,255,0.06)";
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.borderColor = "rgba(255,255,255,0.1)";
        e.currentTarget.style.background = "rgba(255,255,255,0.03)";
      }}
    >
      {/* Glow effect */}
      <div
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          height: "2px",
          background: `linear-gradient(90deg, transparent, ${accentColor}, transparent)`,
          opacity: 0.6,
        }}
      />

      {/* Badge */}
      {badge && (
        <span
          style={{
            position: "absolute",
            top: "0.75rem",
            right: "0.75rem",
            fontSize: "0.68rem",
            fontWeight: 700,
            letterSpacing: "0.04em",
            color: accentColor,
            background: `${accentColor}18`,
            border: `1px solid ${accentColor}40`,
            borderRadius: "99px",
            padding: "2px 8px",
            textTransform: "uppercase",
          }}
        >
          {badge}
        </span>
      )}

      {/* Icon */}
      <div style={{ color: accentColor }}>{icon}</div>

      {/* Text */}
      <div>
        <div
          style={{
            fontFamily: "var(--font-heading)",
            fontWeight: 700,
            fontSize: "1.05rem",
            color: "var(--text-main)",
            marginBottom: "0.45rem",
            letterSpacing: "-0.02em",
          }}
        >
          {title}
        </div>
        <div
          style={{
            fontSize: "0.82rem",
            color: "var(--text-sub)",
            lineHeight: 1.5,
          }}
        >
          {description}
        </div>
      </div>
    </motion.button>
  );
}
