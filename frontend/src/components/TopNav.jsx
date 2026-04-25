import { ShieldAlert, LogOut, BarChart2, Home } from "lucide-react";
import { Link, useLocation } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";

export default function TopNav() {
  const { user, logout } = useAuth();
  const location = useLocation();

  const isActive = (path) =>
    location.pathname === path || location.pathname.startsWith(path + "/");

  return (
    <nav className="navbar">
      {/* Logo + nav links */}
      <div style={{ display: "flex", alignItems: "center", gap: "1.75rem" }}>
        <Link to="/home" className="logo">
          <div className="logo-icon">
            <ShieldAlert size={16} />
          </div>
          AutoBias
        </Link>

        <div className="nav-links">
          <Link
            to="/home"
            className={`nav-link${isActive("/home") ? " active" : ""}`}
          >
            <Home size={14} />
            Home
          </Link>
          <Link
            to="/dashboard"
            className={`nav-link${isActive("/dashboard") ? " active" : ""}`}
          >
            <BarChart2 size={14} />
            Dashboard
          </Link>
        </div>
      </div>

      {/* Right side */}
      <div className="nav-actions">
        {user && (
          <span className="nav-user-tag">{user.name || user.email}</span>
        )}
        <button
          onClick={logout}
          style={{
                      background: "transparent",
            border: "1px solid rgba(255,255,255,0.12)",
            color: "#64748b",
            borderRadius: "8px",
            padding: "0.42rem 0.9rem",
            fontSize: "14px",
            fontWeight: 500,
            fontFamily: "'Inter', sans-serif",
            WebkitFontSmoothing: "antialiased",
            cursor: "pointer",
            display: "flex",
            alignItems: "center",
            gap: "0.35rem",
            transition: "color 0.2s, border-color 0.2s",
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.color = "#e2e8f0";
            e.currentTarget.style.borderColor = "rgba(255,255,255,0.3)";
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.color = "#64748b";
            e.currentTarget.style.borderColor = "rgba(255,255,255,0.12)";
          }}
        >
          <LogOut size={13} />
          Sign out
        </button>
      </div>
    </nav>
  );
}
