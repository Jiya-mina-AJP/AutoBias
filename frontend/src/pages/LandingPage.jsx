import { useEffect, useLayoutEffect, useState } from "react";
import {
  ShieldAlert, ArrowRight, Sun, Moon,
  BarChart2, Brain, Zap, Scale, Search, Layers,
} from "lucide-react";
import { useNavigate } from "react-router-dom";

// ── Theme hook ────────────────────────────────────────────────────
function useTheme() {
  const [isDark, setIsDark] = useState(() => {
    try { return localStorage.getItem("ab-theme") !== "light"; }
    catch { return true; }
  });

  useLayoutEffect(() => {
    document.documentElement.setAttribute("data-theme", isDark ? "dark" : "light");
    try { localStorage.setItem("ab-theme", isDark ? "dark" : "light"); } catch {}
  }, [isDark]);

  return { isDark, toggle: () => setIsDark((d) => !d) };
}

// ── Static Hero Shape Image ───────────────────────────────────────
// The image has a white background. We use invert(1) + hue-rotate(180deg)
// to flip white → black (becomes invisible on dark bg via screen blend mode)
// while rotating purple/lavender hues back to blue-violet (still on-brand).
function HeroImage({ isDark }) {
  return (
    <img
      src="/hero-shape.png"
      alt=""
      aria-hidden="true"
      className="hero-shape-img"
      style={{
        position: "absolute",
        top: -60,
        right: -80,
        width: "65%",
        height: "auto",
        pointerEvents: "none",
        zIndex: 0,
        mixBlendMode: "screen",
        filter: isDark
          ? "invert(1) hue-rotate(180deg) brightness(0.88) saturate(1.4) drop-shadow(0 0 80px rgba(124,58,237,0.45))"
          : "brightness(0.92) saturate(1.3) drop-shadow(0 0 60px rgba(124,58,237,0.35))",
        transform: "rotate(-35deg) scale(1.3)",
        transformOrigin: "center center",
        // Single elliptical mask: softens left edge, bottom, and all outer edges
        maskImage: "radial-gradient(ellipse 75% 85% at 75% 40%, black 30%, transparent 75%)",
        WebkitMaskImage: "radial-gradient(ellipse 75% 85% at 75% 40%, black 30%, transparent 75%)",
        userSelect: "none",
        objectFit: "contain",
      }}
    />
  );
}


// ── Feature card ───────────────────────────────────────────────
function FeatureCard({ feature, featured = false }) {
  const [hovered, setHovered] = useState(false);
  return (
    <div
      style={{
        background: "#0d0d14",
        border: `1px solid ${hovered ? "rgba(124,58,237,0.4)" : "rgba(124,58,237,0.12)"}`,
        borderRadius: "14px",
        padding: featured ? "2.25rem 2.5rem" : "1.75rem",
        gridColumn: featured ? "1 / -1" : undefined,
        display: featured ? "flex" : "block",
        alignItems: featured ? "center" : undefined,
        gap: featured ? "2rem" : undefined,
        boxShadow: hovered
          ? "0 0 30px rgba(124,58,237,0.08)"
          : "0 2px 12px rgba(0,0,0,0.3)",
        transition: "border-color 0.25s ease, box-shadow 0.25s ease",
        cursor: "default",
      }}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      {/* Icon box */}
      <div style={{
        width: 52, height: 52, flexShrink: 0,
        background: hovered ? "#1e1040" : "#1a1a2e",
        border: "1px solid rgba(255,255,255,0.08)",
        borderRadius: "10px",
        display: "flex", alignItems: "center", justifyContent: "center",
        color: "#fff",
        marginBottom: featured ? 0 : "1.1rem",
        transition: "background 0.25s ease",
      }}>
        {feature.icon}
      </div>
      <div>
        <h3 style={{
          fontFamily: "var(--font-heading)",
          fontWeight: 700,
          fontSize: featured ? "1.3rem" : "1.05rem",
          letterSpacing: "-0.01em",
          color: "var(--text-main)",
          margin: "0 0 0.5rem",
        }}>{feature.title}</h3>
        <p style={{
          color: "var(--text-sub)",
          fontSize: "0.875rem",
          lineHeight: 1.6,
          margin: 0,
          maxWidth: featured ? 560 : undefined,
        }}>{feature.desc}</p>
      </div>
    </div>
  );
}

// ── Feature data ──────────────────────────────────────────────────
const FEATURES = [
  { icon: <Search size={22} />, title: "Auto-Discovery", desc: "Detects sensitive attributes — race, age, sex — from dataset headers without manual labeling." },
  { icon: <BarChart2 size={22} />, title: "Global Fairness Metrics", desc: "Compute Disparate Impact, Statistical Parity Difference, and Equal Opportunity Difference across demographics." },
  { icon: <Brain size={22} />, title: "SHAP Explainability", desc: "Unpack black-box models with SHapley Additive Explanations to identify exact feature contributions per prediction." },
  { icon: <Layers size={22} />, title: "Counterfactual Lab", desc: "Flip demographic attributes in-browser and observe live changes to model predictions in real time." },
  { icon: <Zap size={22} />, title: "Auto-Mitigation", desc: "Apply AIF360 Reweighing to offset historical bias and re-train models automatically — no code required." },
  { icon: <Scale size={22} />, title: "AI Narrative Reports", desc: "Google Gemini 2.5 synthesizes raw statistics into concise executive summaries ready for compliance teams." },
];

// ── Landing Page ──────────────────────────────────────────────────
export default function LandingPage() {
  const navigate = useNavigate();
  const { isDark, toggle } = useTheme();
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 80);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const navBg = scrolled
    ? "rgba(5,5,10,0.72)"
    : isDark ? "transparent" : "rgba(248,247,255,0.0)";

  return (
    <div style={{ background: "var(--bg)", minHeight: "100vh" }}>

      {/* ── Navbar: solid black, logo + CTA only ── */}
      <header style={{
        position: "fixed", top: 0, left: 0, right: 0, zIndex: 1000,
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        padding: "0 2.5rem",
        height: "68px",
        background: "#000000",
        backdropFilter: "blur(12px)",
        WebkitBackdropFilter: "blur(12px)",
        borderBottom: "1px solid rgba(255,255,255,0.06)",
      }}>
        {/* Logo */}
        <div style={{ display: "flex", alignItems: "center", gap: "0.65rem" }}>
          <div style={{
            width: 34, height: 34,
            background: "#7c3aed",
            borderRadius: "8px",
            display: "flex", alignItems: "center", justifyContent: "center",
            flexShrink: 0,
          }}>
            <ShieldAlert size={16} color="#fff" />
          </div>
          <span style={{
            fontFamily: "var(--font-heading)",
            fontWeight: 800,
            fontSize: "18px",
            letterSpacing: "-0.02em",
            color: "#fff",
          }}>AutoBias</span>
        </div>

        {/* Right: Theme toggle + CTA */}
        <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
          {/* Sun/Moon toggle */}
          <button
            onClick={toggle}
            title={isDark ? "Switch to light mode" : "Switch to dark mode"}
            style={{
              width: 36, height: 36,
              background: "transparent",
              border: "1px solid rgba(255,255,255,0.12)",
              borderRadius: "50%",
              display: "flex", alignItems: "center", justifyContent: "center",
              color: "rgba(255,255,255,0.6)",
              cursor: "pointer",
              transition: "border-color 0.2s, color 0.2s",
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.borderColor = "#7c3aed";
              e.currentTarget.style.color = "#a855f7";
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.borderColor = "rgba(255,255,255,0.12)";
              e.currentTarget.style.color = "rgba(255,255,255,0.6)";
            }}
          >
            {isDark ? <Sun size={15} /> : <Moon size={15} />}
          </button>

          {/* Get Started — solid purple glowing button */}
          <button
            onClick={() => navigate("/login")}
            style={{
              background: "#7c3aed",
              color: "#fff",
              border: "none",
              borderRadius: "8px",
              padding: "10px 20px",
              fontFamily: "var(--font-main)",
              fontWeight: 600,
              fontSize: "0.875rem",
              cursor: "pointer",
              display: "inline-flex",
              alignItems: "center",
              gap: "0.4rem",
              boxShadow: "0 0 20px rgba(124,58,237,0.4)",
              transition: "background 0.2s, box-shadow 0.2s",
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.background = "#8b5cf6";
              e.currentTarget.style.boxShadow = "0 0 28px rgba(124,58,237,0.6)";
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.background = "#7c3aed";
              e.currentTarget.style.boxShadow = "0 0 20px rgba(124,58,237,0.4)";
            }}
          >
            Get Started <ArrowRight size={14} />
          </button>
        </div>
      </header>

      {/* ── Hero: asymmetric — text bottom-left, shape top-right ── */}
      <section style={{
        height: "100vh",
        position: "relative",
        overflow: "hidden",
        background: isDark ? "#05050a" : "#f0eeff",
      }}>
        {/* Static hero shape image — top-right, bleeds off edges */}
        <HeroImage isDark={isDark} />

        {/* Mobile hide and desktop show via style tag */}
        <style>{`
          @media (max-width: 768px) { .hero-shape-img { display: none !important; } }
          @keyframes bounce { 0%,100%{transform:translateY(0)} 50%{transform:translateY(6px)} }
        `}</style>

        {/* Subtle dot-grid on hero — very faint, left side clean */}
        <div style={{
          position: "absolute", inset: 0, zIndex: 0, pointerEvents: "none",
          backgroundImage: `radial-gradient(${isDark ? "rgba(255,255,255,0.025)" : "rgba(124,58,237,0.04)"} 1px, transparent 1px)`,
          backgroundSize: "28px 28px",
        }} />

        {/* Gradient vignette: darkens right→left so text stays readable */}
        <div style={{
          position: "absolute", inset: 0, zIndex: 2, pointerEvents: "none",
          background: isDark
            ? "linear-gradient(to right, #05050a 30%, transparent 65%)"
            : "linear-gradient(to right, #f0eeff 28%, transparent 62%)",
        }} />

        {/* Text block — bottom-left */}
        <div style={{
          position: "absolute",
          bottom: "12%",
          left: "5%",
          maxWidth: 560,
          zIndex: 3,
        }}>
          <h1 style={{
            fontFamily: "var(--font-heading)",
            fontSize: "4rem",
            fontWeight: 900,
            letterSpacing: "-0.03em",
            lineHeight: 1.05,
            color: "var(--text-main)",
            margin: "0 0 1.25rem",
          }}>
            Your Model Is Biased.<br />
            We Can Prove It.
          </h1>

          <p style={{
            color: "var(--text-sub)",
            fontSize: "1.05rem",
            lineHeight: 1.65,
            maxWidth: 440,
            margin: "0 0 2rem",
          }}>
            AutoBias audits your ML models for algorithmic bias and explains predictions with SHAP — built for data scientists and compliance teams.
          </p>

          <button
            onClick={() => navigate("/login")}
            style={{
              display: "inline-flex", alignItems: "center", gap: "0.6rem",
              background: "transparent",
              border: "1px solid rgba(255,255,255,0.35)",
              color: isDark ? "#fff" : "var(--text-main)",
              padding: "0.85rem 2rem",
              borderRadius: "99px",
              fontFamily: "var(--font-main)",
              fontWeight: 700,
              fontSize: "0.95rem",
              cursor: "pointer",
              transition: "background 0.2s, border-color 0.2s",
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.background = "rgba(124,58,237,0.15)";
              e.currentTarget.style.borderColor = "rgba(124,58,237,0.7)";
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.background = "transparent";
              e.currentTarget.style.borderColor = "rgba(255,255,255,0.35)";
            }}
          >
            Start Auditing <ArrowRight size={16} />
          </button>
        </div>

        {/* Scroll indicator — bottom right */}
        <div style={{
          position: "absolute", bottom: "6%", right: "4%", zIndex: 3,
          width: 40, height: 40, borderRadius: "50%",
          border: "1px solid rgba(255,255,255,0.2)",
          display: "flex", alignItems: "center", justifyContent: "center",
          color: "rgba(255,255,255,0.5)",
          fontSize: "1.1rem",
          animation: "bounce 2s ease-in-out infinite",
        }}>↓</div>
      </section>

      {/* ── Feature cards section ── */}
      <section id="features" className="features-section" style={{ position: "relative", overflow: "hidden" }}>
        {/* Top-center radial glow */}
        <div style={{
          position: "absolute", top: 0, left: 0, right: 0, pointerEvents: "none",
          height: 300,
          background: "radial-gradient(ellipse 60% 40% at 50% 0%, rgba(124,58,237,0.08) 0%, transparent 70%)",
        }} />
        <div style={{
          position: "absolute", bottom: 0, left: 0, pointerEvents: "none",
          width: 600, height: 400,
          background: "radial-gradient(ellipse at 0% 100%, rgba(124,58,237,0.07) 0%, transparent 60%)",
        }} />

        <div className="features-header" style={{ position: "relative", zIndex: 1 }}>
          <div className="hero-eyebrow" style={{
            margin: "0 auto 1.25rem",
            border: "1px solid rgba(167,139,250,0.3)",
            boxShadow: "0 0 10px rgba(124,58,237,0.2)",
          }}>
            Capabilities
          </div>
          <h2>Built for serious ML teams</h2>
          <p>End-to-end fairness tooling from raw upload to remediated model download — no notebooks required.</p>
        </div>

        {/* Card grid: featured first card spans full width, rest in 3-col below */}
        <div style={{
          position: "relative", zIndex: 1,
          maxWidth: "1100px",
          margin: "0 auto",
          padding: "0 1.5rem",
          display: "grid",
          gridTemplateColumns: "repeat(3, 1fr)",
          gap: "1.1rem",
        }}>
          <FeatureCard feature={FEATURES[0]} featured />
          {FEATURES.slice(1).map((f) => <FeatureCard key={f.title} feature={f} />)}
        </div>
      </section>

      {/* ── CTA section ── */}
      <section style={{
        padding: "6rem 2rem",
        textAlign: "center",
        borderTop: "1px solid var(--border-subtle)",
        position: "relative",
        overflow: "hidden",
      }}>
        <div style={{
          position: "absolute", top: 0, right: 0, pointerEvents: "none",
          width: 500, height: 400,
          background: "radial-gradient(ellipse at 100% 0%, rgba(124,58,237,0.12) 0%, transparent 60%)",
        }} />
        <div style={{
          position: "absolute", bottom: 0, left: 0, pointerEvents: "none",
          width: 350, height: 280,
          background: "radial-gradient(ellipse at 0% 100%, rgba(76,29,149,0.07) 0%, transparent 60%)",
        }} />

        <div style={{ maxWidth: "640px", margin: "0 auto", position: "relative", zIndex: 1 }}>
          <h2 style={{
            fontFamily: "var(--font-heading)", fontSize: "clamp(2rem,4vw,3rem)",
            fontWeight: 800, letterSpacing: "-0.03em", marginBottom: "1.25rem",
          }}>
            Ready to audit<br />your models?
          </h2>
          <p style={{ color: "var(--text-sub)", fontSize: "1.05rem", marginBottom: "2.5rem" }}>
            Upload a dataset and model in seconds. AutoBias does the rest.
          </p>
          <button className="btn-hero-primary" onClick={() => navigate("/login")}>
            Get Started Free <ArrowRight size={16} />
          </button>
        </div>
      </section>

      {/* ── Footer ── */}
      <footer style={{
        borderTop: "1px solid var(--border-subtle)",
        padding: "2rem 2.5rem",
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        flexWrap: "wrap",
        gap: "1rem",
      }}>
        <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
          <div className="logo-icon" style={{ width: 24, height: 24, borderRadius: 6 }}>
            <ShieldAlert size={12} />
          </div>
          <span style={{ fontFamily: "var(--font-heading)", fontWeight: 700, fontSize: "0.95rem" }}>AutoBias</span>
        </div>
        <span style={{ color: "var(--text-muted)", fontSize: "0.8rem" }}>
          © 2026 AutoBias. ML Fairness Platform.
        </span>
      </footer>

      <style>{`
        @keyframes bounce {
          0%, 100% { transform: translateY(0); }
          50% { transform: translateY(6px); }
        }
      `}</style>
    </div>
  );
}
