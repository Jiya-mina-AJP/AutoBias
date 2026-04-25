import { useEffect, useState } from "react";
import { PlusCircle, ShieldAlert, BarChart2 } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import EvaluationCard from "../components/EvaluationCard";
import TopNav from "../components/TopNav";

export default function DashboardPage() {
  const { token } = useAuth();
  const navigate = useNavigate();
  const [evaluations, setEvaluations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch("/api/evaluations", {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((r) => {
        if (!r.ok) throw new Error("Failed to load evaluations");
        return r.json();
      })
      .then(setEvaluations)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [token]);

  const handleDeleted = (id) => {
    setEvaluations((prev) => prev.filter((e) => e.id !== id));
  };

  return (
    <div style={{ minHeight: "100vh" }}>
      <TopNav />

      <main style={{
        maxWidth: "1100px",
        margin: "0 auto",
        padding: "5.5rem 1.5rem 4rem",
      }}>
        {/* Page header */}
        <div className="page-header">
          <div>
            <h1 style={{ fontSize: "2rem" }}>Projects</h1>
            <p>All past bias analysis runs</p>
          </div>
          <button
            className="btn-primary"
            onClick={() => navigate("/analyze")}
          >
            <PlusCircle size={16} />
            New Analysis
          </button>
        </div>

        {/* States */}
        {loading && (
          <div style={{ display: "flex", justifyContent: "center", paddingTop: "4rem" }}>
            <span style={{
              width: 36, height: 36,
              border: "3px solid var(--border)",
              borderTopColor: "var(--accent)",
              borderRadius: "50%",
              animation: "spin 0.8s linear infinite",
            }} />
          </div>
        )}

        {error && (
          <p style={{ color: "var(--danger)", textAlign: "center", marginTop: "2rem" }}>{error}</p>
        )}

        {!loading && !error && evaluations.length === 0 && (
          <div className="empty-state">
            <div className="empty-icon-wrap">
              <ShieldAlert size={28} style={{ color: "var(--accent-bright)" }} />
            </div>
            <h3 style={{ fontFamily: "var(--font-heading)", fontWeight: 700, fontSize: "1.2rem" }}>
              No analyses yet
            </h3>
            <p style={{ color: "var(--text-sub)", maxWidth: 360 }}>
              Click <strong style={{ color: "var(--accent-bright)" }}>New Analysis</strong> to upload a model and dataset and start your first bias audit.
            </p>
          </div>
        )}

        {!loading && !error && evaluations.length > 0 && (
          <div style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(320px, 1fr))",
            gap: "1.25rem",
          }}>
            {evaluations.map((ev) => (
              <EvaluationCard key={ev.id} evaluation={ev} onDeleted={handleDeleted} />
            ))}
          </div>
        )}
      </main>

      <style>{`
        @keyframes spin { to { transform: rotate(360deg); } }
      `}</style>
    </div>
  );
}
