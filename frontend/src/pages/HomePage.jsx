import { useNavigate } from "react-router-dom";
import TopNav from "../components/TopNav";
import { ArrowRight, BarChart2, Brain, Zap } from "lucide-react";

const QUICK_ACTIONS = [
  { icon: <BarChart2 size={20} />, label: "New Analysis", desc: "Audit a model for bias", to: "/analyze" },
  { icon: <Brain size={20} />, label: "View Projects", desc: "Browse past evaluations", to: "/dashboard" },
  { icon: <Zap size={20} />, label: "Mitigate Bias", desc: "Apply AIF360 reweighing", to: "/analyze" },
];

export default function HomePage() {
  const navigate = useNavigate();

  return (
    <div style={{ minHeight: "100vh" }}>
      <TopNav />

      <main style={{
        maxWidth: "1100px",
        margin: "0 auto",
        padding: "5.5rem 1.5rem 4rem",
      }}>
        {/* Hero-style welcome block */}
        <div style={{
          background: "var(--bg-card)",
          border: "1px solid var(--border)",
          borderRadius: "20px",
          padding: "3.5rem 3rem",
          marginBottom: "2rem",
          position: "relative",
          overflow: "hidden",
        }}>
          {/* Ambient glow */}
          <div style={{
            position: "absolute", top: 0, right: 0,
            width: 400, height: 300,
            background: "radial-gradient(ellipse at top right, rgba(124,58,237,0.12) 0%, transparent 70%)",
            pointerEvents: "none",
          }} />

          <div style={{ position: "relative", zIndex: 1 }}>
            <div className="hero-eyebrow" style={{ marginBottom: "1.5rem", display: "inline-flex" }}>
              ML Fairness Platform
            </div>
            <h1 style={{
              fontFamily: "var(--font-heading)",
              fontSize: "clamp(1.75rem, 3vw, 2.75rem)",
              fontWeight: 800,
              letterSpacing: "-0.03em",
              marginBottom: "0.75rem",
            }}>
              Welcome to AutoBias
            </h1>
            <p style={{ color: "var(--text-sub)", fontSize: "1.05rem", maxWidth: 520, marginBottom: "2rem" }}>
              Upload a trained model and dataset to automatically detect fairness issues,
              generate SHAP explanations, and apply one-click mitigation strategies.
            </p>
            <button className="btn-primary" onClick={() => navigate("/analyze")}>
              Start New Analysis <ArrowRight size={15} />
            </button>
          </div>
        </div>

        {/* Quick actions grid */}
        <div style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
          gap: "1rem",
        }}>
          {QUICK_ACTIONS.map((action) => (
            <div
              key={action.label}
              onClick={() => navigate(action.to)}
              className="feature-card"
              style={{ cursor: "pointer" }}
            >
              <div className="feature-icon-box">{action.icon}</div>
              <h3 style={{
                fontFamily: "var(--font-heading)", fontWeight: 700,
                fontSize: "1.05rem", marginBottom: "0.4rem",
              }}>{action.label}</h3>
              <p style={{ color: "var(--text-sub)", fontSize: "0.875rem" }}>{action.desc}</p>
            </div>
          ))}
        </div>
      </main>
    </div>
  );
}
