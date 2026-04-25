import { useState } from "react";
import { ShieldAlert, ArrowLeft, Eye, EyeOff } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { motion } from "framer-motion";

export default function AuthPage() {
  const [tab, setTab] = useState("login"); // "login" | "register"
  const [form, setForm] = useState({ email: "", password: "", name: "" });
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const { login } = useAuth();
  const navigate = useNavigate();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    const url = tab === "login" ? "/auth/login" : "/auth/register";
    const body =
      tab === "login"
        ? { email: form.email, password: form.password }
        : { email: form.email, password: form.password, name: form.name };

    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Authentication failed");
      login(data.access_token);
      navigate("/home");
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const inputStyle = {
    width: "100%",
    background: "#111118",
    border: "1px solid rgba(255,255,255,0.08)",
    borderRadius: "8px",
    color: "#e2e8f0",
    fontSize: "14px",
    fontFamily: "'Inter', sans-serif",
    height: "44px",
    padding: "0 14px",
    outline: "none",
    transition: "all 0.2s ease",
  };

  const inputErrorStyle = {
    ...inputStyle,
    borderColor: "#f87171",
  };

  const inputFocusStyle = (e) => {
    e.target.style.borderColor = "rgba(124,58,237,0.5)";
    e.target.style.boxShadow = "0 0 0 3px rgba(124,58,237,0.1)";
  };

  const inputBlurStyle = (e) => {
    // Keep error border if there is an error? Just revert to standard
    e.target.style.borderColor = "rgba(255,255,255,0.08)";
    e.target.style.boxShadow = "none";
  };

  const labelStyle = {
    color: "#94a3b8",
    fontSize: "13px",
    fontWeight: 500,
    fontFamily: "'Inter', sans-serif",
    marginBottom: "8px",
    display: "block",
  };

  return (
    <div style={{
      minHeight: "100vh",
      display: "flex",
      flexDirection: "column",
      alignItems: "center",
      justifyContent: "center",
      padding: "1rem",
      background: "#000000",
      position: "relative",
      overflow: "hidden",
    }}>
      <style>{`
        .auth-card-input::placeholder {
          color: #475569;
        }
        @keyframes pulse {
          0% { transform: scale(1) translate(0, 0); opacity: 0.8; }
          50% { transform: scale(1.1) translate(20px, -20px); opacity: 1; }
          100% { transform: scale(0.9) translate(-20px, 20px); opacity: 0.8; }
        }
        .pulse-orb {
          animation: pulse 8s ease-in-out infinite alternate;
        }
      `}</style>
      
      {/* Background Orbs */}
      <div className="pulse-orb" style={{
        position: "absolute",
        top: "20%",
        left: "30%",
        width: "300px",
        height: "300px",
        background: "rgba(124,58,237,0.08)",
        filter: "blur(128px)",
        borderRadius: "50%",
        zIndex: 0,
      }} />
      <div className="pulse-orb" style={{
        position: "absolute",
        bottom: "10%",
        right: "20%",
        width: "400px",
        height: "400px",
        background: "rgba(124,58,237,0.08)",
        filter: "blur(128px)",
        borderRadius: "50%",
        zIndex: 0,
      }} />
      <div className="pulse-orb" style={{
        position: "absolute",
        top: "50%",
        left: "50%",
        transform: "translate(-50%, -50%)",
        width: "400px",
        height: "400px",
        background: "rgba(124,58,237,0.08)",
        filter: "blur(128px)",
        borderRadius: "50%",
        zIndex: 0,
      }} />

      {/* Back Button */}
      <button
        onClick={() => navigate("/")}
        onMouseEnter={(e) => { e.currentTarget.style.color = "#ffffff"; }}
        onMouseLeave={(e) => { e.currentTarget.style.color = "#64748b"; }}
        style={{
          position: "fixed",
          top: "2rem",
          left: "2rem",
          display: "flex",
          alignItems: "center",
          gap: "8px",
          background: "transparent",
          border: "none",
          color: "#64748b",
          fontSize: "14px",
          fontFamily: "'Inter', sans-serif",
          cursor: "pointer",
          transition: "color 0.2s",
          zIndex: 10,
        }}
      >
        <ArrowLeft size={16} /> Back to website
      </button>

      {/* Logo */}
      <div style={{
        display: "flex",
        alignItems: "center",
        gap: "10px",
        marginBottom: "2rem",
        zIndex: 1,
      }}>
        <div style={{
          background: "#7c3aed",
          padding: "6px",
          borderRadius: "8px",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}>
          <ShieldAlert size={20} color="#ffffff" />
        </div>
        <span style={{
          fontFamily: "'Cabinet Grotesk', sans-serif",
          fontSize: "22px",
          fontWeight: 800,
          color: "#ffffff",
          letterSpacing: "-0.02em",
        }}>
          AutoBias
        </span>
      </div>

      <motion.div
        initial={{ opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, ease: "easeOut" }}
        style={{
          background: "#0d0d14",
          border: "1px solid rgba(124,58,237,0.2)",
          borderRadius: "16px",
          boxShadow: "0 0 60px rgba(124,58,237,0.1)",
          width: "100%",
          maxWidth: "400px",
          padding: "2rem",
          position: "relative",
          zIndex: 1,
        }}
      >
        {/* Subtle gradient inside card */}
        <div style={{
          position: "absolute",
          top: 0, left: 0, right: 0, bottom: 0,
          background: "linear-gradient(135deg, rgba(124,58,237,0.04) 0%, transparent 60%)",
          borderRadius: "16px",
          pointerEvents: "none",
        }} />

        <div style={{ position: "relative", zIndex: 2 }}>
          <h1 style={{
            fontFamily: "'Cabinet Grotesk', sans-serif",
            fontSize: "28px",
            fontWeight: 700,
            color: "#ffffff",
            letterSpacing: "-0.02em",
            marginBottom: "8px",
            textAlign: "center",
          }}>
            {tab === "login" ? "Welcome back" : "Create account"}
          </h1>
          <p style={{
            fontFamily: "'Inter', sans-serif",
            color: "#64748b",
            fontSize: "14px",
            textAlign: "center",
            marginBottom: "2rem",
          }}>
            {tab === "login" ? "Sign in to your account" : "Start your free evaluation journey"}
          </p>

          <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
            {tab === "register" && (
              <div>
                <label style={labelStyle}>Full Name</label>
                <input
                  type="text"
                  className="auth-card-input"
                  placeholder="Jane Smith"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  style={inputStyle}
                  onFocus={inputFocusStyle}
                  onBlur={inputBlurStyle}
                  required
                />
              </div>
            )}

            <div>
              <label style={labelStyle}>Email</label>
              <input
                type="email"
                className="auth-card-input"
                placeholder="you@example.com"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                style={inputStyle}
                onFocus={inputFocusStyle}
                onBlur={inputBlurStyle}
                required
              />
            </div>

            <div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <label style={labelStyle}>Password</label>
                {tab === "login" && (
                  <button
                    type="button"
                    style={{
                      background: "none",
                      border: "none",
                      color: "#7c3aed",
                      fontSize: "13px",
                      cursor: "pointer",
                      padding: 0,
                      marginBottom: "8px",
                      fontFamily: "'Inter', sans-serif",
                    }}
                    onMouseEnter={(e) => e.target.style.color = "#a78bfa"}
                    onMouseLeave={(e) => e.target.style.color = "#7c3aed"}
                  >
                    Forgot password?
                  </button>
                )}
              </div>
              <div style={{ position: "relative" }}>
                <input
                  type={showPassword ? "text" : "password"}
                  className="auth-card-input"
                  placeholder="••••••••"
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                  style={{ ...inputStyle, paddingRight: "40px" }}
                  onFocus={inputFocusStyle}
                  onBlur={inputBlurStyle}
                  required
                  minLength={6}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  style={{
                    position: "absolute",
                    right: "12px",
                    top: "50%",
                    transform: "translateY(-50%)",
                    background: "none",
                    border: "none",
                    cursor: "pointer",
                    padding: 0,
                    display: "flex",
                    alignItems: "center",
                    color: "#475569",
                  }}
                  onMouseEnter={(e) => e.currentTarget.style.color = "#94a3b8"}
                  onMouseLeave={(e) => e.currentTarget.style.color = "#475569"}
                >
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </div>

            {tab === "register" && (
              <div style={{ display: "flex", alignItems: "center", gap: "8px", marginTop: "4px" }}>
                <div
                  onClick={() => setAgreed(!agreed)}
                  style={{
                    width: "16px",
                    height: "16px",
                    borderRadius: "4px",
                    border: "1px solid rgba(124,58,237,0.4)",
                    background: agreed ? "#7c3aed" : "transparent",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    cursor: "pointer",
                  }}
                >
                  {agreed && (
                    <svg viewBox="0 0 24 24" style={{ width: "12px", height: "12px", fill: "none", stroke: "white", strokeWidth: 3 }}>
                      <polyline points="20 6 9 17 4 12" />
                    </svg>
                  )}
                </div>
                <span style={{ fontSize: "13px", color: "#94a3b8", fontFamily: "'Inter', sans-serif", userSelect: "none" }}>
                  I agree to the Terms of Service
                </span>
              </div>
            )}

            {error && (
              <div style={{
                background: "rgba(248,113,113,0.08)",
                border: "1px solid rgba(248,113,113,0.2)",
                borderRadius: "8px",
                padding: "12px 16px",
                color: "#f87171",
                fontSize: "13px",
                fontFamily: "'Inter', sans-serif",
                marginTop: "4px",
              }}>
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading || (tab === "register" && !agreed)}
              style={{
                background: loading || (tab === "register" && !agreed) ? "#4c1d95" : "#7c3aed",
                color: loading || (tab === "register" && !agreed) ? "rgba(255,255,255,0.4)" : "#ffffff",
                borderRadius: "8px",
                height: "44px",
                fontWeight: 600,
                fontSize: "14px",
                fontFamily: "'Inter', sans-serif",
                border: "none",
                cursor: loading || (tab === "register" && !agreed) ? "not-allowed" : "pointer",
                marginTop: "8px",
                transition: "all 0.2s ease",
                boxShadow: loading || (tab === "register" && !agreed) ? "none" : "0 0 0 rgba(124,58,237,0)",
              }}
              onMouseEnter={(e) => {
                if (!loading && !(tab === "register" && !agreed)) {
                  e.target.style.background = "#8b5cf6";
                  e.target.style.boxShadow = "0 0 20px rgba(124,58,237,0.4)";
                }
              }}
              onMouseLeave={(e) => {
                if (!loading && !(tab === "register" && !agreed)) {
                  e.target.style.background = "#7c3aed";
                  e.target.style.boxShadow = "none";
                }
              }}
            >
              {loading ? "Please wait..." : tab === "login" ? "Sign in" : "Create account"}
            </button>
          </form>

          {/* Separator */}
          <div style={{
            display: "flex",
            alignItems: "center",
            margin: "1.5rem 0",
          }}>
            <div style={{ flex: 1, height: "1px", background: "rgba(255,255,255,0.06)" }} />
            <span style={{
              padding: "0 12px",
              color: "#475569",
              fontSize: "11px",
              letterSpacing: "0.08em",
              fontFamily: "'Inter', sans-serif",
            }}>
              OR CONTINUE WITH
            </span>
            <div style={{ flex: 1, height: "1px", background: "rgba(255,255,255,0.06)" }} />
          </div>

          {/* Google Button */}
          <button
            type="button"
            style={{
              width: "100%",
              background: "#111118",
              border: "1px solid rgba(255,255,255,0.08)",
              color: "#e2e8f0",
              borderRadius: "8px",
              height: "44px",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: "8px",
              fontSize: "14px",
              fontFamily: "'Inter', sans-serif",
              cursor: "pointer",
              transition: "all 0.2s ease",
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.background = "#1a1a24";
              e.currentTarget.style.borderColor = "rgba(255,255,255,0.2)";
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.background = "#111118";
              e.currentTarget.style.borderColor = "rgba(255,255,255,0.08)";
            }}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" style={{ fill: "currentColor" }}>
              <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4" />
              <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853" />
              <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05" />
              <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335" />
            </svg>
            Google
          </button>

          {/* Toggle Tab */}
          <div style={{ textAlign: "center", marginTop: "1.5rem" }}>
            <span style={{ color: "#64748b", fontSize: "14px", fontFamily: "'Inter', sans-serif" }}>
              {tab === "login" ? "No account? " : "Have an account? "}
            </span>
            <button
              type="button"
              onClick={() => { setTab(tab === "login" ? "register" : "login"); setError(""); }}
              style={{
                background: "none",
                border: "none",
                color: "#a78bfa",
                fontSize: "14px",
                fontFamily: "'Inter', sans-serif",
                cursor: "pointer",
                padding: 0,
              }}
              onMouseEnter={(e) => e.target.style.color = "#ffffff"}
              onMouseLeave={(e) => e.target.style.color = "#a78bfa"}
            >
              {tab === "login" ? "Create one" : "Sign in"}
            </button>
          </div>
        </div>
      </motion.div>
    </div>
  );
}
