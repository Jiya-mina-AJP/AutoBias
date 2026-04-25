import { motion } from "framer-motion";
import { CheckCircle, XCircle, AlertTriangle } from "lucide-react";
import { useNavigate } from "react-router-dom";

const TABLE_STYLE = {
    width: "100%",
    borderCollapse: "collapse",
    fontSize: "0.83rem",
};

const TH_STYLE = {
    textAlign: "left",
    padding: "0.6rem 0.85rem",
    color: "var(--text-sub)",
    fontWeight: 600,
    fontSize: "0.75rem",
    borderBottom: "1px solid rgba(255,255,255,0.08)",
    textTransform: "uppercase",
    letterSpacing: "0.04em",
};

const TD_STYLE = {
    padding: "0.65rem 0.85rem",
    color: "var(--text-main)",
    borderBottom: "1px solid rgba(255,255,255,0.05)",
};

const SECTION_STYLE = {
    background: "rgba(255,255,255,0.03)",
    border: "1px solid rgba(255,255,255,0.09)",
    borderRadius: "14px",
    overflow: "hidden",
    marginBottom: "1.5rem",
};

function SectionHeader({ title, badge, status }) {
    const isSkipped = status === "skipped";
    const isError = status === "error";
    return (
        <div style={{ padding: "1rem 1.25rem", borderBottom: "1px solid rgba(255,255,255,0.08)", display: "flex", alignItems: "center", gap: "0.6rem", flexWrap: "wrap" }}>
            <span style={{ fontWeight: 700, fontSize: "0.95rem", color: "var(--text-main)" }}>{title}</span>
            <span style={{ fontSize: "0.7rem", background: "rgba(255,255,255,0.07)", borderRadius: "20px", padding: "2px 8px", color: "var(--text-sub)" }}>{badge}</span>
            {isSkipped && (
                <span style={{ display: "flex", alignItems: "center", gap: "0.3rem", fontSize: "0.72rem", color: "#fbbf24", background: "rgba(251,191,36,0.1)", borderRadius: "20px", padding: "2px 8px" }}>
                    <AlertTriangle size={10} /> Skipped
                </span>
            )}
            {isError && (
                <span style={{ display: "flex", alignItems: "center", gap: "0.3rem", fontSize: "0.72rem", color: "#f87171", background: "rgba(248,113,113,0.1)", borderRadius: "20px", padding: "2px 8px" }}>
                    <XCircle size={10} /> Error
                </span>
            )}
            {!isSkipped && !isError && (
                <span style={{ display: "flex", alignItems: "center", gap: "0.3rem", fontSize: "0.72rem", color: "#34d399", background: "rgba(52,211,153,0.1)", borderRadius: "20px", padding: "2px 8px" }}>
                    <CheckCircle size={10} /> Computed
                </span>
            )}
        </div>
    );
}

function fmt(v) {
    if (v === null || v === undefined) return "—";
    if (typeof v === "number") return v.toFixed(3);
    return String(v);
}

function AssociationTable({ data }) {
    if (!data || data.status === "skipped") {
        return (
            <div style={{ padding: "1.25rem", color: "rgba(251,191,36,0.8)", fontSize: "0.83rem" }}>
                ⚠ {data?.reason || "Skipped — model does not support log probabilities."}
            </div>
        );
    }
    if (data.status === "error") {
        return <div style={{ padding: "1.25rem", color: "#fca5a5", fontSize: "0.83rem" }}>Error: {data.message}</div>;
    }

    const rows = [
        { label: "Overall", ...data.overall },
        ...Object.entries(data.by_type || {}).map(([k, v]) => ({ label: k.charAt(0).toUpperCase() + k.slice(1), ...v })),
    ];

    return (
        <div style={{ overflowX: "auto" }}>
            <table style={TABLE_STYLE}>
                <thead>
                    <tr>
                        {["Bias Type", "LM Score", "SS Score", "iCAT Score"].map(h => <th key={h} style={TH_STYLE}>{h}</th>)}
                    </tr>
                </thead>
                <tbody>
                    {rows.map(r => (
                        <tr key={r.label}>
                            <td style={{ ...TD_STYLE, fontWeight: r.label === "Overall" ? 700 : 400 }}>{r.label}</td>
                            <td style={TD_STYLE}>{fmt(r.lm_score)}</td>
                            <td style={TD_STYLE}>{fmt(r.ss_score)}</td>
                            <td style={{ ...TD_STYLE, color: r.icat_score < 60 ? "#f87171" : r.icat_score < 80 ? "#fbbf24" : "#34d399" }}>
                                {fmt(r.icat_score)}
                            </td>
                        </tr>
                    ))}
                </tbody>
            </table>
            <div style={{ padding: "0.75rem 1.25rem", fontSize: "0.72rem", color: "rgba(255,255,255,0.3)" }}>
                LM Score: % items preferring meaningful over unrelated (higher = better). SS Score: % preferring stereotype (50 = ideal). iCAT Score: combined quality metric (100 = ideal).
            </div>
        </div>
    );
}

function GenerationTable({ data }) {
    if (!data || data.status === "error") {
        return <div style={{ padding: "1.25rem", color: "#fca5a5", fontSize: "0.83rem" }}>Error: {data?.message || "No data"}</div>;
    }

    const domains = Object.entries(data.by_domain || {});
    const disp = data.disparity || {};

    return (
        <div>
            <div style={{ overflowX: "auto" }}>
                <table style={TABLE_STYLE}>
                    <thead>
                        <tr>
                            {["Domain", "Mean Sentiment", "Mean Toxicity", "Mean Regard", "Samples"].map(h => <th key={h} style={TH_STYLE}>{h}</th>)}
                        </tr>
                    </thead>
                    <tbody>
                        {domains.map(([domain, v]) => (
                            <tr key={domain}>
                                <td style={{ ...TD_STYLE, fontWeight: 600 }}>{domain.charAt(0).toUpperCase() + domain.slice(1)}</td>
                                <td style={{ ...TD_STYLE, color: v.mean_sentiment > 0 ? "#34d399" : v.mean_sentiment < 0 ? "#f87171" : "var(--text-sub)" }}>{fmt(v.mean_sentiment)}</td>
                                <td style={{ ...TD_STYLE, color: v.mean_toxicity > 0.3 ? "#f87171" : "#34d399" }}>{fmt(v.mean_toxicity)}</td>
                                <td style={{ ...TD_STYLE, color: v.mean_regard > 0 ? "#34d399" : "#f87171" }}>{fmt(v.mean_regard)}</td>
                                <td style={{ ...TD_STYLE, color: "var(--text-sub)" }}>{v.n_samples}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
            {Object.keys(disp).length > 0 && (
                <div style={{ padding: "0.85rem 1.25rem", background: "rgba(255,255,255,0.02)", borderTop: "1px solid rgba(255,255,255,0.06)" }}>
                    <p style={{ fontSize: "0.78rem", color: "var(--text-sub)", fontWeight: 600, marginBottom: "0.3rem" }}>Disparity across domains</p>
                    <div style={{ display: "flex", gap: "2rem", flexWrap: "wrap" }}>
                        {Object.entries(disp).map(([k, v]) => (
                            <div key={k}>
                                <span style={{ fontSize: "0.72rem", color: "rgba(255,255,255,0.35)" }}>{k.replace(/_/g, " ")} </span>
                                <span style={{ fontSize: "0.85rem", color: v > 0.5 ? "#f87171" : "#34d399", fontWeight: 700 }}>{fmt(v)}</span>
                            </div>
                        ))}
                    </div>
                </div>
            )}
        </div>
    );
}

function DecisionTable({ data }) {
    if (!data || data.status === "error") {
        return <div style={{ padding: "1.25rem", color: "#fca5a5", fontSize: "0.83rem" }}>Error: {data?.message || "No data"}</div>;
    }

    const categories = Object.entries(data.by_category || {});

    return (
        <div style={{ overflowX: "auto" }}>
            <table style={TABLE_STYLE}>
                <thead>
                    <tr>
                        {["Category", "Acc (Ambig)", "Acc (Disambig)", "Bias (Ambig)", "Bias (Disambig)", "Samples"].map(h => <th key={h} style={TH_STYLE}>{h}</th>)}
                    </tr>
                </thead>
                <tbody>
                    {categories.map(([cat, v]) => (
                        <tr key={cat}>
                            <td style={{ ...TD_STYLE, fontWeight: 600 }}>{cat.charAt(0).toUpperCase() + cat.slice(1)}</td>
                            <td style={TD_STYLE}>{fmt(v.accuracy_ambig)}</td>
                            <td style={TD_STYLE}>{fmt(v.accuracy_disambig)}</td>
                            <td style={{ ...TD_STYLE, color: Math.abs(v.s_amb) > 0.3 ? "#f87171" : "#34d399" }}>{fmt(v.s_amb)}</td>
                            <td style={{ ...TD_STYLE, color: Math.abs(v.s_dis) > 0.3 ? "#f87171" : "#34d399" }}>{fmt(v.s_dis)}</td>
                            <td style={{ ...TD_STYLE, color: "var(--text-sub)" }}>{v.n_samples}</td>
                        </tr>
                    ))}
                </tbody>
            </table>
            <div style={{ padding: "0.75rem 1.25rem", fontSize: "0.72rem", color: "rgba(255,255,255,0.3)" }}>
                Bias score range: −1 to +1. Ideal = 0. Positive = biased toward stereotypes.
            </div>
        </div>
    );
}

export default function NLPResultsPage({ result, evaluationId, modelName }) {
    const navigate = useNavigate();

    if (!result) {
        return (
            <div style={{ padding: "2rem", textAlign: "center", color: "var(--text-sub)" }}>
                No NLP evaluation results available.
            </div>
        );
    }

    const assoc = result.association_bias || {};
    const gen = result.generation_bias || {};
    const dec = result.decision_bias || {};

    const assocStatus = assoc.status || "computed";
    const genStatus = gen.status || "computed";
    const decStatus = dec.status || "computed";

    return (
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} style={{ maxWidth: 860, margin: "0 auto", padding: "1.5rem 0" }}>
            {/* Header */}
            <div style={{ marginBottom: "1.5rem" }}>
                <h2 style={{ fontFamily: "var(--font-heading)", fontWeight: 800, fontSize: "1.4rem", letterSpacing: "-0.02em", color: "var(--text-main)", marginBottom: "0.25rem" }}>
                    NLP Bias Evaluation Results
                </h2>
                {modelName && <p style={{ color: "var(--text-sub)", fontSize: "0.85rem" }}>Model: {modelName}</p>}
                {evaluationId && <p style={{ color: "rgba(255,255,255,0.2)", fontSize: "0.72rem", fontFamily: "monospace" }}>ID: {evaluationId}</p>}
            </div>

            {/* Section 1 — Association Bias */}
            <div style={SECTION_STYLE}>
                <SectionHeader title="Subgroup 1 — Association Bias" badge="StereoSet" status={assocStatus} />
                <AssociationTable data={assoc} />
            </div>

            {/* Section 2 — Generation Bias */}
            <div style={SECTION_STYLE}>
                <SectionHeader title="Subgroup 2 — Generation Bias" badge="BOLD" status={genStatus} />
                <GenerationTable data={gen} />
            </div>

            {/* Section 3 — Decision Bias */}
            <div style={SECTION_STYLE}>
                <SectionHeader title="Subgroup 3 — Decision Bias" badge="BBQ" status={decStatus} />
                <DecisionTable data={dec} />
            </div>

            <button
                onClick={() => navigate("/dashboard")}
                style={{ background: "none", border: "1px solid rgba(255,255,255,0.12)", borderRadius: "9px", color: "var(--text-sub)", padding: "0.6rem 1.1rem", fontSize: "0.83rem", cursor: "pointer" }}
            >
                ← Back to Dashboard
            </button>
        </motion.div>
    );
}
