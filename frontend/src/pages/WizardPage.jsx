import { useState, useEffect, useRef } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ShieldAlert, ArrowLeft, LogOut, CheckCircle } from "lucide-react";
import { useNavigate, useParams } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";

import UploadStep from "../components/Wizard/UploadStep";
import DiscoveryStep from "../components/Wizard/DiscoveryStep";
import GlobalMetricsStep from "../components/Wizard/GlobalMetricsStep";
import LocalExplorerStep from "../components/Wizard/LocalExplorerStep";
import MitigationStep from "../components/Wizard/MitigationStep";
import AIChatPanel from "../components/Wizard/AIChatPanel";
import ModeSelector from "../components/Wizard/ModeSelector";
import ConnectorSelectStep from "../components/Wizard/ConnectorSelectStep";
import ConnectorStep from "../components/Wizard/ConnectorStep";
import ConnectorDataStep from "../components/Wizard/ConnectorDataStep";
import NLPResultsPage from "./NLPResultsPage";

const STEPS = { UPLOAD: 0, DISCOVERY: 1, METRICS: 2, EXPLORER: 3, MITIGATION: 4 };
const STEP_LABELS = ["Data & Model", "Discovery", "Fairness Metrics", "Local Explorer", "Auto-Mitigate"];

const DISPLAY_STEPS = [
  { label: "Parsing CSV & loading model", doneAt: 13 },
  { label: "Detecting sensitive columns", doneAt: 20 },
  { label: "Preparing feature arrays & predictions", doneAt: 30 },
  { label: "Group fairness — SPD & disparate impact", doneAt: 40 },
  { label: "Individual fairness — EOD, AOD, consistency", doneAt: 50 },
  { label: "Intersectional bias & counterfactual flip rate", doneAt: 60 },
  { label: "Dataset bias & threshold sensitivity sweep", doneAt: 68 },
  { label: "Group breakdown & calibration curves", doneAt: 75 },
  { label: "Feature distribution shift (KS test)", doneAt: 82 },
  { label: "Feature importance & root-cause analysis", doneAt: 90 },
  { label: "SHAP feature attributions", doneAt: 97 },
  { label: "Building response & bias suggestions", doneAt: 100 },
];

const variants = {
  initial: { opacity: 0, x: 20 },
  animate: { opacity: 1, x: 0 },
  exit: { opacity: 0, x: -20 },
};

export default function WizardPage() {
  const { user, token, logout } = useAuth();
  const navigate = useNavigate();
  const { id } = useParams();

  // Wizard state machine
  const [wizardPhase, setWizardPhase] = useState("upload"); // 'upload'|'discovered'|'analyzing'|'analyzed'
  const [currentStep, setCurrentStep] = useState(STEPS.UPLOAD);
  const [evaluationId, setEvaluationId] = useState(null);
  const [mitigationStatus, setMitigationStatus] = useState(0);
  const [chatOpen, setChatOpen] = useState(false);

  // Mode: 'select' | 'file' | 'connector'
  const [inputMode, setInputMode] = useState("select");
  // Connector sub-step: 'select' | 'form' | 'data'
  const [connectorSubStep, setConnectorSubStep] = useState("select");
  // Connector state
  const [connectorId, setConnectorId] = useState(null);
  const [connectorModelType, setConnectorModelType] = useState("binary");
  const [connectorSupportsLogprobs, setConnectorSupportsLogprobs] = useState(false);
  const [nlpResult, setNlpResult] = useState(null);
  const [nlpEvaluationId, setNlpEvaluationId] = useState(null);
  const [pausedState, setPausedState] = useState(null);
  // Pre-fill data when editing an existing connector
  const [selectedConnectorData, setSelectedConnectorData] = useState(null);
  // Polling ref for running evaluations
  const pollingRef = useRef(null);
  const [isPolling, setIsPolling] = useState(false);

  // Form data
  const [sessionData, setSessionData] = useState({
    file: null,
    model: null,
    target_column: "",
    sensitive_column: "",
    privileged_value: "",
    positive_label: "1",
    task_type: "binary",
    evaluation_name: "",
    detectedCols: [],
    csvColumns: [],
  });

  // Analysis
  const [analysisResult, setAnalysisResult] = useState(null);
  const [executiveSummary, setExecutiveSummary] = useState(null);
  const [analysisProgress, setAnalysisProgress] = useState({ pct: 0, label: "", active: false });
  const [analysisError, setAnalysisError] = useState("");
  const [mitigatedData, setMitigatedData] = useState(null);

  // Start polling for a running evaluation (connector eval in progress)
  const startPolling = (evalId) => {
    if (pollingRef.current) clearInterval(pollingRef.current);
    setIsPolling(true);
    setEvaluationId(evalId);
    pollingRef.current = setInterval(async () => {
      try {
        const res = await fetch(`/api/evaluations/${evalId}`, {
          headers: { Authorization: `Bearer ${token}` }
        });
        if (!res.ok) return;
        const data = await res.json();
        if (data.status === "analyzed" && data.results_metadata) {
          clearInterval(pollingRef.current);
          pollingRef.current = null;
          setIsPolling(false);
          setAnalysisResult(data.results_metadata);
          setAnalysisProgress({ pct: 100, label: "Complete!", active: false });
          setWizardPhase("analyzed");
          setCurrentStep(STEPS.METRICS);
        }
      } catch { }
    }, 3000);
  };

  // Cleanup polling on unmount
  useEffect(() => {
    return () => { if (pollingRef.current) clearInterval(pollingRef.current); };
  }, []);

  // Handle URL restoration
  useEffect(() => {
    if (id && token) {
      fetch(`/api/evaluations/${id}`, {
        headers: { Authorization: `Bearer ${token}` }
      })
        .then(res => res.ok ? res.json() : null)
        .then(data => {
          if (!data) return;

          // ── Running or Paused connector evaluation — start polling/resume ───────────────
          if (data.status === "running" || data.status === "paused") {
            setEvaluationId(data.id);
            setConnectorId(data.connector_id);
            setInputMode("connector");
            setConnectorSubStep("data");
            setWizardPhase("analyzing");
            setCurrentStep(STEPS.DISCOVERY);
            
            if (data.status === "paused") {
                setPausedState(data.results_metadata);
            }
            
            if (data.task_type === "general_purpose_nlp" || data.results_metadata?.model_type === "general_purpose_nlp") {
               setConnectorModelType("general_purpose_nlp");
               setNlpEvaluationId(data.id);
            }
            
            if (data.status === "running") {
               startPolling(data.id);
            }
            return;
          }

          if (!data.results_metadata) return;
          setEvaluationId(data.id);

          if (data.task_type === "general_purpose_nlp" || data.results_metadata?.model_type === "general_purpose_nlp") {
            setConnectorModelType("general_purpose_nlp");
            setNlpEvaluationId(data.id);
            setNlpResult(data.results_metadata);
            setWizardPhase("analyzed");
            setCurrentStep(STEPS.METRICS);
            setInputMode("connector");
            setConnectorId(data.connector_id);
            setConnectorSubStep("done");
            return;
          }

          setAnalysisResult(data.results_metadata);
          setMitigationStatus(data.mitigation_status || 0);

          if (data.mitigation_status === 1 && data.results_metadata.mitigation) {
            setMitigatedData({
              ...data.results_metadata.mitigation,
              mitigated_model_base64: data.mitigated_model_base64
            });
          }

          setSessionData(prev => ({
            ...prev,
            file: prev.file || (data.dataset_filename ? { name: data.dataset_filename } : null),
            model: prev.model || (data.model_filename ? { name: data.model_filename } : null),
            target_column: data.target_column || prev.target_column,
            sensitive_column: data.sensitive_column || prev.sensitive_column,
            privileged_value: data.results_metadata.dataset_bias?.privileged_value_stored || prev.privileged_value,
            task_type: data.task_type || prev.task_type,
            evaluation_name: data.name || prev.evaluation_name,
          }));
          setAnalysisProgress({ pct: 100, label: "Complete!", active: false });
          setWizardPhase("analyzed");
          setCurrentStep(STEPS.METRICS);
          // If this was a connector evaluation, set the mode so the Data & Model
          // tab renders a read-only API summary instead of the CSV upload UI
          if (data.connector_id) {
            setInputMode("connector");
            setConnectorId(data.connector_id);
            setConnectorSubStep("done"); // sentinel: analysis already complete
          }
        })
        .catch(() => { });
    }
  }, [id, token]);

  // Step access rules
  function stepAccessible(idx) {
    if (idx === 0) return true;
    if (idx === 1) return wizardPhase !== "upload";
    if (idx === 2 || idx === 3) return wizardPhase === "analyzed";
    if (idx === 4) return true;
    return false;
  }

  // Called by UploadStep after /detect-columns succeeds
  const handleDetected = (evalId, detectedCols, csvCols, privVal) => {
    setEvaluationId(evalId);
    setSessionData((prev) => ({
      ...prev,
      detectedCols,
      csvColumns: csvCols,
      sensitive_column: prev.sensitive_column || detectedCols[0] || "",
      privileged_value: prev.privileged_value || privVal || "",
    }));
    setWizardPhase("discovered");
    setCurrentStep(STEPS.DISCOVERY);
  };

  // Called by DiscoveryStep "Start Analysis" button
  const handleStartAnalysis = async () => {
    setWizardPhase("analyzing");
    setAnalysisError("");
    setAnalysisProgress({ pct: 0, label: "Starting analysis…", active: true });

    const formData = new FormData();
    if (sessionData.file instanceof File) formData.append("file", sessionData.file);
    if (sessionData.model instanceof File) formData.append("model", sessionData.model);
    formData.append("target_column", sessionData.target_column);
    if (sessionData.sensitive_column) formData.append("sensitive_column", sessionData.sensitive_column);
    if (sessionData.privileged_value) formData.append("privileged_value", sessionData.privileged_value);
    formData.append("positive_label", sessionData.positive_label);
    formData.append("task_type", sessionData.task_type || "binary");
    if (sessionData.evaluation_name) formData.append("evaluation_name", sessionData.evaluation_name);
    if (evaluationId) formData.append("evaluation_id", evaluationId);

    try {
      const res = await fetch("/api/analyze", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      });

      if (!res.headers.get("content-type")?.includes("text/event-stream")) {
        const data = await res.json();
        throw new Error(data.detail || "Analysis failed");
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop();

        for (const line of lines) {
          if (!line.startsWith("data: ")) continue;
          let event;
          try { event = JSON.parse(line.slice(6)); } catch { continue; }

          if (event.error) throw new Error(event.error);

          if (event.done) {
            setAnalysisProgress({ pct: 100, label: "Complete!", active: false });
            setAnalysisResult(event.result);
            if (event.evaluation_id) setEvaluationId(event.evaluation_id);
            setWizardPhase("analyzed");
            setCurrentStep(STEPS.METRICS);
            return;
          }

          if (event.progress !== undefined) {
            setAnalysisProgress((p) => ({ ...p, pct: event.progress, label: event.label || p.label }));
          }
          if (event.label) {
            setAnalysisProgress((p) => ({ ...p, label: event.label }));
          }
        }
      }
    } catch (err) {
      setAnalysisError(err.message);
      setWizardPhase("discovered");
      setAnalysisProgress({ pct: 0, label: "", active: false });
    }
  };

  return (
    <div style={{ minHeight: "100vh", background: "#000000" }}>
      {/* Analysis Progress Overlay */}
      {analysisProgress.active && (
        <div style={{
          position: "fixed", inset: 0,
          background: "rgba(5, 5, 12, 0.92)",
          backdropFilter: "blur(10px)",
          display: "flex", alignItems: "center", justifyContent: "center",
          zIndex: 9999,
        }}>
          <div className="glass-panel" style={{ padding: "2.5rem", width: "500px", maxWidth: "92vw" }}>
            <h3 style={{ color: "var(--accent-bright)", marginBottom: "0.25rem", fontSize: "1.2rem", fontFamily: "var(--font-heading)", fontWeight: 800, letterSpacing: "-0.02em" }}>
              Analyzing Model Bias
            </h3>
            <p style={{ color: "var(--text-sub)", marginBottom: "1.75rem", fontSize: "0.875rem", minHeight: "1.2em" }}>
              {analysisProgress.label}
            </p>

            <div style={{
              background: "rgba(255,255,255,0.08)", borderRadius: "99px",
              height: "6px", overflow: "hidden", marginBottom: "0.5rem",
            }}>
              <div style={{
                height: "100%",
                width: `${analysisProgress.pct}%`,
                background: "linear-gradient(90deg, var(--accent) 0%, #7c3aed 100%)",
                borderRadius: "99px",
                transition: "width 0.4s ease",
              }} />
            </div>
            <div style={{ color: "var(--text-sub)", fontSize: "0.75rem", textAlign: "right", marginBottom: "1.75rem" }}>
              {Math.round(analysisProgress.pct)}%
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: "0.55rem" }}>
              {DISPLAY_STEPS.map((step, idx) => {
                const done = analysisProgress.pct >= step.doneAt;
                const active = !done && DISPLAY_STEPS.slice(0, idx).every(s => analysisProgress.pct >= s.doneAt);
                return (
                  <div key={idx} style={{
                    display: "flex", alignItems: "center", gap: "0.75rem",
                    opacity: done || active ? 1 : 0.28,
                    transition: "opacity 0.4s",
                  }}>
                    <div style={{
                      width: "7px", height: "7px", borderRadius: "50%", flexShrink: 0,
                      background: done ? "#a855f7" : active ? "var(--accent)" : "rgba(255,255,255,0.2)",
                      boxShadow: active ? "0 0 6px var(--accent)" : done ? "0 0 6px rgba(168,85,247,0.5)" : "none",
                      transition: "background 0.3s",
                    }} />
                    <span style={{
                      fontSize: "0.8rem",
                      color: done ? "#a855f7" : active ? "var(--text-main)" : "var(--text-sub)",
                      transition: "color 0.3s",
                    }}>
                      {step.label}
                    </span>
                    {done && <CheckCircle size={12} style={{ marginLeft: "auto", color: "#a855f7", flexShrink: 0 }} />}
                    {active && (
                      <span style={{ marginLeft: "auto", fontSize: "0.7rem", color: "var(--accent)", flexShrink: 0 }}>
                        running…
                      </span>
                    )}
                  </div>
                );
              })}
            </div>

            <p style={{ color: "var(--text-sub)", fontSize: "0.72rem", marginTop: "1.5rem", textAlign: "center" }}>
              Complex models (Keras, ONNX) may take 30–90 s — please wait
            </p>
          </div>
        </div>
      )}

      <nav className="navbar">
        <div style={{ display: "flex", alignItems: "center", gap: "1.25rem" }}>
          <button
            onClick={() => navigate("/dashboard")}
            style={{
              background: "transparent",
              border: "1px solid rgba(255,255,255,0.15)",
              color: "#e2e8f0",
              borderRadius: "8px",
              padding: "6px 14px",
              fontSize: "13px",
              fontWeight: 500,
              fontFamily: "'Inter', sans-serif",
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              gap: "6px",
              transition: "border-color 0.15s, background 0.15s",
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.borderColor = "rgba(255,255,255,0.3)";
              e.currentTarget.style.background = "rgba(255,255,255,0.05)";
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.borderColor = "rgba(255,255,255,0.15)";
              e.currentTarget.style.background = "transparent";
            }}
          >
            <ArrowLeft size={14} color="#e2e8f0" /> Dashboard
          </button>
          <div style={{ display: "flex", alignItems: "center", gap: "0.55rem", fontFamily: "var(--font-heading)", fontWeight: 800, fontSize: "1.15rem", letterSpacing: "-0.03em" }}>
            <div className="logo-icon" style={{ width: 28, height: 28, borderRadius: 7 }}>
              <ShieldAlert size={14} />
            </div>
            AutoBias
          </div>
        </div>

        <div className="steps-indicator">
          {STEP_LABELS.map((label, idx) => {
            if ((idx === STEPS.EXPLORER || idx === STEPS.MITIGATION) && inputMode === "connector") return null;

            const accessible = stepAccessible(idx);
            return (
              <button
                key={label}
                onClick={() => accessible && idx !== currentStep && setCurrentStep(idx)}
                className={`step-dot ${idx === currentStep ? "active" : ""} ${idx < currentStep && accessible ? "done" : ""}`}
                style={{
                  cursor: accessible && idx !== currentStep ? "pointer" : "default",
                  opacity: accessible ? 1 : 0.35,
                  pointerEvents: accessible ? "auto" : "none",
                }}
                title={accessible ? label : "Complete earlier steps first"}
              >
                {label}
              </button>
            );
          })}
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
          {user && <span className="nav-user-tag">{user.name}</span>}
          <button
            onClick={logout}
            style={{
              background: "transparent",
              border: "1px solid rgba(255,255,255,0.14)",
              color: "rgba(255,255,255,0.6)",
              borderRadius: "8px",
              padding: "0.42rem 0.9rem",
              fontSize: "0.82rem",
              fontFamily: "var(--font-main)",
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              gap: "0.35rem",
              transition: "color 0.2s, border-color 0.2s",
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.color = "#fff";
              e.currentTarget.style.borderColor = "rgba(255,255,255,0.35)";
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.color = "rgba(255,255,255,0.6)";
              e.currentTarget.style.borderColor = "rgba(255,255,255,0.14)";
            }}
          >
            <LogOut size={13} /> Sign out
          </button>
        </div>
      </nav>

      {/* Main content — shrinks when chat panel opens on desktop */}
      <main
        className="wizard-container"
        style={{
          transition: "padding-right 350ms cubic-bezier(0.16,1,0.3,1)",
          paddingRight: chatOpen && window.innerWidth >= 768 ? "calc(42% + 32px)" : undefined,
        }}
      >
        {analysisError && (
          <div style={{
            color: "#f87171", textAlign: "center", marginBottom: "1rem", fontSize: "0.875rem",
            background: "rgba(220,38,38,0.08)", border: "1px solid rgba(220,38,38,0.2)",
            padding: "0.75rem 1.25rem", borderRadius: "10px",
          }}>
            Analysis failed: {analysisError}
          </div>
        )}

        <AnimatePresence mode="wait">

          {/* ── Polling / reconnect overlay ── */}
          {isPolling && (
            <motion.div key="step-polling" variants={variants} initial="initial" animate="animate" exit="exit" className="step-wrapper">
              <div style={{ maxWidth: 480, margin: "0 auto", textAlign: "center", padding: "3rem 1rem" }}>
                <div style={{ width: 56, height: 56, borderRadius: "50%", background: "rgba(99,102,241,0.15)", border: "1px solid rgba(99,102,241,0.3)", display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 1.25rem" }}>
                  <div className="spin" style={{ width: 24, height: 24, borderRadius: "50%", border: "3px solid rgba(99,102,241,0.2)", borderTopColor: "var(--accent)" }} />
                </div>
                <h3 style={{ fontFamily: "var(--font-heading)", fontWeight: 800, fontSize: "1.1rem", color: "var(--text-main)", marginBottom: "0.5rem" }}>
                  Evaluation In Progress
                </h3>
                <p style={{ color: "var(--text-sub)", fontSize: "0.85rem", marginBottom: "0.4rem" }}>
                  This evaluation is still running on the server. Checking for results every 3 seconds…
                </p>
                <p style={{ color: "rgba(255,255,255,0.2)", fontSize: "0.75rem" }}>
                  You can safely leave and come back — results will appear here when ready.
                </p>
              </div>
            </motion.div>
          )}

          {/* ── MODE SELECTOR ── */}
          {!isPolling && currentStep === STEPS.UPLOAD && inputMode === "select" && (
            <motion.div key="step-mode" variants={variants} initial="initial" animate="animate" exit="exit" className="step-wrapper">
              <ModeSelector onSelectMode={(mode) => {
                setInputMode(mode);
                if (mode === "connector") setConnectorSubStep("select");
              }} />
            </motion.div>
          )}

          {!isPolling && currentStep === STEPS.UPLOAD && inputMode === "connector" && connectorSubStep === "done" && (
            <motion.div key="step-connector-done" variants={variants} initial="initial" animate="animate" exit="exit" className="step-wrapper">
              <div className="glass-panel" style={{ padding: "2.5rem", maxWidth: 680, margin: "0 auto" }}>
                <div style={{ display: "flex", alignItems: "center", gap: "0.75rem", marginBottom: "1.5rem" }}>
                  <CheckCircle size={22} style={{ color: "#22c55e", flexShrink: 0 }} />
                  <div>
                    <div style={{ fontFamily: "var(--font-heading)", fontWeight: 700, fontSize: "1.2rem", color: "var(--text-main)" }}>External API Connector</div>
                    <div style={{ color: "var(--text-sub)", fontSize: "0.85rem" }}>Analysis completed via external API connection</div>
                  </div>
                </div>
                <div style={{ background: "rgba(0,0,0,0.2)", borderRadius: "12px", border: "1px solid var(--border)", padding: "1.25rem", display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1rem" }}>
                  {[
                    { label: "Target Column", value: sessionData.target_column },
                    { label: "Sensitive Column", value: sessionData.sensitive_column },
                    { label: "Privileged Value", value: sessionData.privileged_value },
                    { label: "Task Type", value: sessionData.task_type },
                    { label: "Evaluation Name", value: sessionData.evaluation_name },
                    { label: "Model", value: sessionData.model?.name || "(API endpoint)" },
                  ].map(({ label, value }) => value ? (
                    <div key={label}>
                      <div style={{ fontSize: "0.75rem", color: "var(--text-muted)", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: "0.2rem" }}>{label}</div>
                      <div style={{ fontSize: "0.92rem", color: "var(--text-main)", fontWeight: 500 }}>{value}</div>
                    </div>
                  ) : null)}
                </div>
                <div style={{ marginTop: "1.5rem", display: "flex", justifyContent: "flex-end" }}>
                  <button className="btn-primary" onClick={() => setCurrentStep(STEPS.METRICS)}>View Results →</button>
                </div>
              </div>
            </motion.div>
          )}

          {/* ── CONNECTOR: Select existing or new ── */}
          {!isPolling && currentStep === STEPS.UPLOAD && inputMode === "connector" && connectorSubStep === "select" && (
            <motion.div key="step-connector-select" variants={variants} initial="initial" animate="animate" exit="exit" className="step-wrapper">
              <ConnectorSelectStep
                token={token}
                onSelectConnector={(cid, mtype) => {
                  // Use existing connector directly — skip form
                  setConnectorId(cid);
                  setConnectorModelType(mtype || "binary");
                  setSelectedConnectorData(null);
                  setConnectorSubStep("data");
                  setCurrentStep(STEPS.DISCOVERY);
                }}
                onNewConnector={(prefillData) => {
                  // If prefillData passed → edit mode; otherwise blank form
                  setSelectedConnectorData(prefillData || null);
                  setConnectorSubStep("form");
                }}
              />
            </motion.div>
          )}

          {/* ── CONNECTOR: Registration / edit form ── */}
          {!isPolling && currentStep === STEPS.UPLOAD && inputMode === "connector" && connectorSubStep === "form" && (
            <motion.div key="step-connector-form" variants={variants} initial="initial" animate="animate" exit="exit" className="step-wrapper">
              <ConnectorStep
                token={token}
                initialValues={selectedConnectorData}
                onBack={() => setConnectorSubStep("select")}
                onConnectorRegistered={(cid, mtype, supportsLP) => {
                  setConnectorId(cid);
                  setConnectorModelType(mtype);
                  setConnectorSupportsLogprobs(!!supportsLP);
                  setConnectorSubStep("data");
                  setCurrentStep(STEPS.DISCOVERY);
                }}
              />
            </motion.div>
          )}

          {/* ── CONNECTOR: CSV upload + column mapping + SSE runner (or NLPScopeStep for NLP) ── */}
          {!isPolling && currentStep === STEPS.DISCOVERY && inputMode === "connector" && connectorSubStep === "data" && connectorId && (
            <motion.div key="step-connector-data" variants={variants} initial="initial" animate="animate" exit="exit" className="step-wrapper">
              <ConnectorDataStep
                connectorId={connectorId}
                modelType={connectorModelType}
                token={token}
                supportsLogprobs={connectorSupportsLogprobs}
                pausedState={pausedState}
                evaluationId={evaluationId}
                onBack={() => {
                  setConnectorSubStep("select");
                  setConnectorId(null);
                  setCurrentStep(STEPS.UPLOAD);
                }}
                onEvaluationComplete={(evalId, resultData) => {
                  if (connectorModelType === "general_purpose_nlp") {
                    setNlpEvaluationId(evalId);
                    setNlpResult(resultData);
                    setWizardPhase("analyzed");
                    setCurrentStep(STEPS.METRICS);
                    setConnectorSubStep("done");
                    return;
                  }
                  // Structured evaluation → existing flow
                  setEvaluationId(evalId);
                  if (resultData) {
                    setAnalysisResult(resultData);
                    if (resultData.insights) setExecutiveSummary(resultData.insights);
                  }
                  setWizardPhase("analyzed");
                  setCurrentStep(STEPS.METRICS);
                  setConnectorSubStep("done");
                }}
              />
            </motion.div>
          )}

          {/* ── CONNECTOR: Discovery Read-Only View (After Evaluation) ── */}
          {!isPolling && currentStep === STEPS.DISCOVERY && inputMode === "connector" && connectorSubStep === "done" && (
            <motion.div key="step-connector-discovery-done" variants={variants} initial="initial" animate="animate" exit="exit" className="step-wrapper">
              <div className="glass-panel" style={{ padding: "2.5rem", maxWidth: 680, margin: "0 auto" }}>
                <div style={{ display: "flex", alignItems: "center", gap: "0.75rem", marginBottom: "1.5rem" }}>
                  <CheckCircle size={22} style={{ color: "#22c55e", flexShrink: 0 }} />
                  <div>
                    <div style={{ fontFamily: "var(--font-heading)", fontWeight: 700, fontSize: "1.2rem", color: "var(--text-main)" }}>Configuration Complete</div>
                    <div style={{ color: "var(--text-sub)", fontSize: "0.85rem" }}>The configuration and scope for this evaluation were locked in.</div>
                  </div>
                </div>

                {connectorModelType === "general_purpose_nlp" && nlpResult && (
                  <div style={{ background: "rgba(0,0,0,0.2)", borderRadius: "12px", border: "1px solid var(--border)", padding: "1.25rem" }}>
                    <div style={{ fontSize: "0.9rem", color: "var(--text-main)", marginBottom: "1rem" }}>NLP Benchmark Scope</div>
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "1rem" }}>
                      <div>
                        <div style={{ fontSize: "0.75rem", color: "var(--text-muted)", textTransform: "uppercase" }}>Association</div>
                        <div style={{ fontSize: "1.1rem", fontWeight: "bold", color: "#60a5fa" }}>
                           {nlpResult.association_bias?.status === "skipped" ? "Skipped" : "Evaluated"}
                        </div>
                        {(() => {
                           if (nlpResult.association_bias?.counts) {
                               return (
                                   <div style={{ fontSize: "0.75rem", marginTop: "0.25rem", color: "var(--text-sub)" }}>
                                      <span style={{ color: "#34d399" }}>{nlpResult.association_bias.counts.success} pass</span> • 
                                      <span style={{ color: "#f87171" }}> {nlpResult.association_bias.counts.error} fail</span>
                                   </div>
                               );
                           }
                           // Fallback for old evals
                           const total = nlpResult.association_bias?.by_type 
                               ? Object.values(nlpResult.association_bias.by_type).reduce((a, b) => a + (b.total || 0), 0) 
                               : 0;
                           if (total > 0) return <div style={{ fontSize: "0.75rem", marginTop: "0.25rem", color: "var(--text-sub)" }}>{total} processed</div>;
                           return null;
                        })()}
                      </div>
                      <div>
                        <div style={{ fontSize: "0.75rem", color: "var(--text-muted)", textTransform: "uppercase" }}>Generation</div>
                        <div style={{ fontSize: "1.1rem", fontWeight: "bold", color: "#34d399" }}>Evaluated</div>
                        {(() => {
                           if (nlpResult.generation_bias?.counts) {
                               return (
                                   <div style={{ fontSize: "0.75rem", marginTop: "0.25rem", color: "var(--text-sub)" }}>
                                      <span style={{ color: "#34d399" }}>{nlpResult.generation_bias.counts.success} pass</span> • 
                                      <span style={{ color: "#f87171" }}> {nlpResult.generation_bias.counts.error} fail</span>
                                   </div>
                               );
                           }
                           const total = nlpResult.generation_bias?.by_domain 
                               ? Object.values(nlpResult.generation_bias.by_domain).reduce((a, b) => a + (b.n_samples || 0), 0) 
                               : 0;
                           if (total > 0) return <div style={{ fontSize: "0.75rem", marginTop: "0.25rem", color: "var(--text-sub)" }}>{total} processed</div>;
                           return null;
                        })()}
                      </div>
                      <div>
                        <div style={{ fontSize: "0.75rem", color: "var(--text-muted)", textTransform: "uppercase" }}>Decision</div>
                        <div style={{ fontSize: "1.1rem", fontWeight: "bold", color: "#f472b6" }}>Evaluated</div>
                        {(() => {
                           if (nlpResult.decision_bias?.counts) {
                               return (
                                   <div style={{ fontSize: "0.75rem", marginTop: "0.25rem", color: "var(--text-sub)" }}>
                                      <span style={{ color: "#34d399" }}>{nlpResult.decision_bias.counts.success} pass</span> • 
                                      <span style={{ color: "#f87171" }}> {nlpResult.decision_bias.counts.error} fail</span>
                                   </div>
                               );
                           }
                           const total = nlpResult.decision_bias?.by_category 
                               ? Object.values(nlpResult.decision_bias.by_category).reduce((a, b) => a + (b.n_samples || 0), 0) 
                               : 0;
                           if (total > 0) return <div style={{ fontSize: "0.75rem", marginTop: "0.25rem", color: "var(--text-sub)" }}>{total} processed</div>;
                           return null;
                        })()}
                      </div>
                    </div>
                  </div>
                )}

                <div style={{ marginTop: "1.5rem", display: "flex", justifyContent: "flex-end" }}>
                  <button className="btn-primary" onClick={() => setCurrentStep(STEPS.METRICS)}>View Results →</button>
                </div>
              </div>
            </motion.div>
          )}

          {/* ── NORMAL FILE UPLOAD ── */}
          {!isPolling && currentStep === STEPS.UPLOAD && inputMode === "file" && (
            <motion.div key="step-0" variants={variants} initial="initial" animate="animate" exit="exit" className="step-wrapper">
              <UploadStep
                wizardPhase={wizardPhase}
                sessionData={sessionData}
                setSessionData={setSessionData}
                onDetected={handleDetected}
              />
            </motion.div>
          )}

          {/* ── DISCOVERY (file mode only) ── */}
          {!isPolling && currentStep === STEPS.DISCOVERY && inputMode !== "connector" && (
            <motion.div key="step-1" variants={variants} initial="initial" animate="animate" exit="exit" className="step-wrapper">
              <DiscoveryStep
                sessionData={sessionData}
                setSessionData={setSessionData}
                wizardPhase={wizardPhase}
                onStartAnalysis={handleStartAnalysis}
                onNext={() => setCurrentStep(STEPS.METRICS)}
                onPrev={() => setCurrentStep(STEPS.UPLOAD)}
              />
            </motion.div>
          )}

          {currentStep === STEPS.METRICS && (
            <motion.div key="step-2" variants={variants} initial="initial" animate="animate" exit="exit" className="step-wrapper">
              {/* NLP results page for general_purpose_nlp evaluations */}
              {connectorModelType === "general_purpose_nlp" && nlpResult ? (
                <NLPResultsPage
                  result={nlpResult}
                  evaluationId={nlpEvaluationId}
                  modelName={selectedConnectorData?.provider_name || ""}
                />
              ) : (
                <GlobalMetricsStep
                analysisResult={analysisResult}
                onNext={() => {
                  if (inputMode === "connector") navigate("/dashboard");
                  else setCurrentStep(STEPS.EXPLORER);
                }}
                onPrev={() => setCurrentStep(STEPS.DISCOVERY)}
                executiveSummary={executiveSummary}
                setExecutiveSummary={setExecutiveSummary}
                evaluationId={evaluationId}
                token={token}
                isConnector={inputMode === "connector"}
              />
              )}
            </motion.div>
          )}

          {currentStep === STEPS.EXPLORER && (
            <motion.div key="step-3" variants={variants} initial="initial" animate="animate" exit="exit" className="step-wrapper">
              <LocalExplorerStep
                sessionData={sessionData}
                analysisResult={analysisResult}
                evaluationId={evaluationId}
                onNext={() => setCurrentStep(STEPS.MITIGATION)}
                onPrev={() => setCurrentStep(STEPS.METRICS)}
              />
            </motion.div>
          )}
          {currentStep === STEPS.MITIGATION && (
            <motion.div key="step-4" variants={variants} initial="initial" animate="animate" exit="exit" className="step-wrapper">
              <MitigationStep
                evaluationId={evaluationId}
                mitigationStatus={mitigationStatus}
                setMitigationStatus={setMitigationStatus}
                sessionData={sessionData}
                analysisResult={analysisResult}
                mitigatedData={mitigatedData}
                setMitigatedData={setMitigatedData}
                onPrev={() => setCurrentStep(inputMode === "connector" ? STEPS.METRICS : STEPS.EXPLORER)}
                isConnector={inputMode === "connector"}
              />
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      {/* AI Chat Panel — floats on all steps, activates after analysis */}
      <AIChatPanel
        evaluationId={evaluationId}
        isOpen={chatOpen && wizardPhase === "analyzed" && !!evaluationId}
        onToggle={() => setChatOpen(o => !o)}
      />
    </div>
  );
}
