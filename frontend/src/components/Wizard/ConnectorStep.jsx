import { useState, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  ChevronDown, ChevronRight, CheckCircle2, XCircle,
  Loader2, Zap, Eye, EyeOff, Copy, ArrowRight
} from "lucide-react";

const SECTION_STYLE = {
  background: "rgba(255,255,255,0.03)",
  border: "1px solid rgba(255,255,255,0.09)",
  borderRadius: "14px",
  overflow: "hidden",
  marginBottom: "0.85rem",
};

const HEADER_STYLE = {
  display: "flex",
  alignItems: "center",
  gap: "0.75rem",
  padding: "1rem 1.25rem",
  cursor: "pointer",
  userSelect: "none",
  background: "transparent",
  border: "none",
  width: "100%",
  textAlign: "left",
  color: "var(--text-main)",
};

const BODY_STYLE = { padding: "0 1.25rem 1.25rem" };

const INPUT_STYLE = {
  width: "100%",
  background: "rgba(255,255,255,0.05)",
  border: "1px solid rgba(255,255,255,0.12)",
  borderRadius: "8px",
  padding: "0.6rem 0.85rem",
  color: "var(--text-main)",
  fontSize: "0.87rem",
  fontFamily: "var(--font-main)",
  outline: "none",
  boxSizing: "border-box",
};

const SELECT_STYLE = { ...INPUT_STYLE, cursor: "pointer" };

const LABEL_STYLE = {
  display: "block",
  fontSize: "0.78rem",
  color: "var(--text-sub)",
  marginBottom: "0.35rem",
  fontWeight: 500,
};

const HINT_STYLE = {
  fontSize: "0.72rem",
  color: "rgba(255,255,255,0.3)",
  marginTop: "0.3rem",
};

const ROW_STYLE = { display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1rem", marginBottom: "1rem" };

// Pre-fill values for the demo connector
const DEMO_PREFILL = {
  provider_name: "AutoBias Demo",
  model_name: "demo-classifier-v1",
  base_url: "",  // will be filled with window.location.origin
  endpoint_path: "/v1/predict",
  http_method: "POST",
  content_type: "application/json",
  auth_type: "header",
  auth_header_name: "x-api-key",
  token_prefix: "",
  api_key: "demo-key-123",
  model_type: "binary",
  input_format: "flat",
  input_field_name: "text",
  system_prompt: "",
  fixed_fields: "",
  sample_response: JSON.stringify({ result: { label: "positive", confidence: 0.91 }, model: "demo-classifier-v1", latency_ms: 45 }, null, 2),
  output_path: "result.label",
  score_path: "result.confidence",
  sample_request: JSON.stringify({ text: "hello world" }, null, 2),
  rate_limit_rpm: "60",
  max_batch_size: "1",
};

function Section({ title, number, open, onToggle, children, complete }) {
  return (
    <div style={SECTION_STYLE}>
      <button style={HEADER_STYLE} onClick={onToggle}>
        <span style={{
          width: 22, height: 22, borderRadius: "50%", flexShrink: 0,
          background: complete ? "#a855f720" : open ? "rgba(99,102,241,0.2)" : "rgba(255,255,255,0.07)",
          border: `1px solid ${complete ? "#a855f7" : open ? "#6366f1" : "rgba(255,255,255,0.15)"}`,
          display: "flex", alignItems: "center", justifyContent: "center",
          fontSize: "0.72rem", fontWeight: 700,
          color: complete ? "#a855f7" : open ? "#818cf8" : "var(--text-sub)",
        }}>
          {complete ? <CheckCircle2 size={12} /> : number}
        </span>
        <span style={{ fontWeight: 600, fontSize: "0.9rem", flex: 1 }}>{title}</span>
        {open ? <ChevronDown size={15} style={{ color: "var(--text-sub)" }} /> : <ChevronRight size={15} style={{ color: "var(--text-sub)" }} />}
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.22, ease: "easeInOut" }}
            style={{ overflow: "hidden" }}
          >
            <div style={BODY_STYLE}>{children}</div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function Field({ label, hint, children }) {
  return (
    <div style={{ marginBottom: "1rem" }}>
      <label style={LABEL_STYLE}>{label}</label>
      {children}
      {hint && <p style={HINT_STYLE}>{hint}</p>}
    </div>
  );
}

function JsonPreview({ sampleJson, path }) {
  if (!sampleJson || !path) return null;
  try {
    const obj = JSON.parse(sampleJson);
    const val = extractByPath(obj, path);
    if (val === undefined || val === null) {
      return <p style={{ ...HINT_STYLE, color: "#f87171" }}>⚠ Path not found in sample response</p>;
    }
    return <p style={{ ...HINT_STYLE, color: "#34d399" }}>✓ Preview: <code style={{ color: "#86efac" }}>{JSON.stringify(val)}</code></p>;
  } catch {
    return null;
  }
}

// Client-side dot-path extractor (mirrors backend logic)
function extractByPath(obj, path) {
  if (!path || obj === null || obj === undefined) return undefined;
  const tokens = path.replace(/\[/g, ".[").split(".").filter(Boolean);
  let current = obj;
  for (const token of tokens) {
    if (current === null || current === undefined) return undefined;
    if (token.startsWith("[")) {
      const idx = parseInt(token.slice(1, -1));
      current = current[idx];
    } else {
      current = current[token];
    }
  }
  return current;
}

export default function ConnectorStep({ onConnectorRegistered, onBack, token, initialValues }) {
  const [openSection, setOpenSection] = useState(1);
  const [showSecret, setShowSecret] = useState(false);

  // Form state
  const [form, setForm] = useState({
    provider_name: "",
    model_name: "",
    base_url: "",
    endpoint_path: "/v1/predict",
    http_method: "POST",
    content_type: "application/json",
    auth_type: "header",
    auth_header_name: "Authorization",
    token_prefix: "",
    api_key: "",
    username: "",
    model_type: "binary",
    input_format: "flat",
    input_field_name: "input",
    system_prompt: "",
    fixed_fields: "",
    sample_response: "",
    output_path: "",
    score_path: "",
    error_response: "",
    rate_limit_rpm: "60",
    max_batch_size: "1",
    sample_request: "",
    // NLP-specific fields
    nlp_endpoint: "",
    nlp_auth_header_name: "",
    nlp_auth_header_value: "",
    nlp_input_field: "inputs",
    nlp_output_path: "0.generated_text",
    nlp_input_template: "",           // optional — overrides input_field for nested JSON APIs
    nlp_supports_logprobs: false,
    nlp_logprob_request_field: "",
    nlp_logprob_request_value: "true",
    nlp_logprob_response_path: "",
    nlp_logprob_aggregation: "sum",
  });

  // When editing an existing connector, pre-fill the form from its stored data
  // (initialValues is a connector response object from GET /api/connectors)
  const [prefilled, setPrefilled] = useState(false);
  if (initialValues && !prefilled) {
    const t = initialValues.transport || {};
    const a = initialValues.auth || {};
    const req = initialValues.request_config || {};
    const resp = initialValues.response_config || {};
    const nlp = initialValues.nlp_config || {};
    const lp = nlp.logprob_config || {};
    
    const nlpAuthKeys = Object.keys(nlp.nlp_auth_header || {});
    const nlpAuthName = nlpAuthKeys.length > 0 ? nlpAuthKeys[0] : "";
    const nlpAuthVal = nlpAuthKeys.length > 0 ? nlp.nlp_auth_header[nlpAuthName] : "";

    let logprobRequestValStr = "true";
    if (lp.logprob_request_value !== undefined) {
      logprobRequestValStr = typeof lp.logprob_request_value === "object" ? JSON.stringify(lp.logprob_request_value) : String(lp.logprob_request_value);
    }

    setForm(f => ({
      ...f,
      provider_name: initialValues.provider_name || "",
      model_name: initialValues.model_name || "",
      base_url: t.base_url || "",
      endpoint_path: t.endpoint_path || "/v1/predict",
      http_method: t.http_method || "POST",
      content_type: t.content_type || "application/json",
      auth_type: a.type || "header",
      auth_header_name: a.header_name || "Authorization",
      token_prefix: a.prefix || "",
      api_key: a.secret || "",
      username: a.username || "",
      model_type: initialValues.model_type || "binary",
      input_format: req.format || "flat",
      input_field_name: req.input_field || "input",
      system_prompt: req.system_prompt || "",
      fixed_fields: req.fixed_fields ? JSON.stringify(req.fixed_fields, null, 2) : "",
      output_path: resp.output_path || "",
      score_path: resp.score_path || "",
      sample_request: initialValues.sample_request ? JSON.stringify(initialValues.sample_request, null, 2) : "",
      sample_response: initialValues.sample_response ? JSON.stringify(initialValues.sample_response, null, 2) : "",
      rate_limit_rpm: String(initialValues.rate_limit_rpm || 60),
      max_batch_size: String(initialValues.max_batch_size || 1),
      
      // NLP Fields
      nlp_endpoint: nlp.nlp_endpoint || "",
      nlp_auth_header_name: nlpAuthName,
      nlp_auth_header_value: nlpAuthVal,
      nlp_input_field: nlp.input_field || "inputs",
      nlp_output_path: nlp.output_path || "0.generated_text",
      nlp_input_template: nlp.input_template || "",
      nlp_supports_logprobs: nlp.supports_logprobs || false,
      nlp_logprob_request_field: lp.logprob_request_field || "",
      nlp_logprob_request_value: logprobRequestValStr,
      nlp_logprob_response_path: lp.logprob_response_path || "",
      nlp_logprob_aggregation: lp.logprob_aggregation || "sum",
    }));
    setPrefilled(true);
  }

  const [fixedFieldsError, setFixedFieldsError] = useState("");
  const [sampleResponseError, setSampleResponseError] = useState("");
  const [autoDetectState, setAutoDetectState] = useState(null); // null | "loading" | {output_path, score_path, confidence, reasoning}
  const [testState, setTestState] = useState(null); // null | "loading" | {success, ...}
  const [submitState, setSubmitState] = useState(null); // null | "loading" | "error"
  const [submitError, setSubmitError] = useState("");

  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const urlPreview = form.base_url && form.endpoint_path
    ? `${form.http_method} ${form.base_url}${form.endpoint_path}`
    : "Fill in Base URL and Endpoint Path above";

  // Prefill with demo values
  const fillDemo = () => {
    setForm({
      ...DEMO_PREFILL,
      base_url: window.location.origin,
    });
  };

  const validateFixedFields = () => {
    if (!form.fixed_fields.trim()) { setFixedFieldsError(""); return true; }
    try { JSON.parse(form.fixed_fields); setFixedFieldsError(""); return true; }
    catch { setFixedFieldsError("Invalid JSON — check syntax"); return false; }
  };

  const handleAutoDetect = async () => {
    if (!form.sample_response.trim()) return;
    let parsed;
    try { parsed = JSON.parse(form.sample_response); }
    catch { setSampleResponseError("Invalid JSON in sample response"); return; }
    setSampleResponseError("");
    setAutoDetectState("loading");
    try {
      const res = await fetch("/api/connectors/detect-path", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ sample_response: parsed, model_type: form.model_type }),
      });
      const data = await res.json();
      setAutoDetectState(data);
      // Show suggestion but don't auto-apply
    } catch (e) {
      setAutoDetectState({ confidence: "low", reasoning: "Auto-detect failed. Please enter paths manually." });
    }
  };

  const applyDetectedPaths = () => {
    if (!autoDetectState || autoDetectState === "loading") return;
    setForm((f) => ({
      ...f,
      output_path: autoDetectState.output_path || f.output_path,
      score_path: autoDetectState.score_path || f.score_path,
    }));
    setAutoDetectState(null);
  };

  const handleTest = async () => {
    setTestState("loading");
    const config = buildConfigPayload();
    try {
      const regRes = await fetch("/api/connectors", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(config),
      });

      // Safely parse JSON — the backend might return non-JSON on 500
      let regData;
      const contentType = regRes.headers.get("content-type") || "";
      if (contentType.includes("application/json")) {
        regData = await regRes.json();
      } else {
        const rawText = await regRes.text();
        throw new Error(`Server error (${regRes.status}): ${rawText.slice(0, 120)}`);
      }

      if (!regRes.ok) {
        // FastAPI validation error (422) or other HTTP error
        const detail = regData?.detail;
        const msg = typeof detail === "string"
          ? detail
          : Array.isArray(detail)
            ? detail.map(e => `${e.loc?.join(".")}: ${e.msg}`).join("; ")
            : `HTTP ${regRes.status}`;
        throw new Error(msg);
      }

      if (!regData.connector_id) throw new Error("Registration failed — no connector_id returned");

      // Registration + test succeeded — store connector_id to skip re-registering on submit
      setTestState(regData.test_result || { success: false, error: "No test result returned" });
      setRegisteredConnectorId(regData.connector_id);
    } catch (e) {
      setTestState({ success: false, error: e.message, latency_ms: 0 });
    }
  };

  const [registeredConnectorId, setRegisteredConnectorId] = useState(null);

  const handleSubmit = async () => {
    if (registeredConnectorId) {
      // Already registered via test — just proceed
      onConnectorRegistered(registeredConnectorId, form.model_type, form.nlp_supports_logprobs);
      return;
    }
    setSubmitState("loading");
    setSubmitError("");
    const config = buildConfigPayload();
    try {
      const res = await fetch("/api/connectors", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(config),
      });

      // Safe JSON parsing
      let data;
      const ct = res.headers.get("content-type") || "";
      if (ct.includes("application/json")) {
        data = await res.json();
      } else {
        const rawText = await res.text();
        throw new Error(`Server error (${res.status}): ${rawText.slice(0, 200)}`);
      }

      if (!res.ok) {
        const detail = data?.detail;
        throw new Error(
          typeof detail === "string"
            ? detail
            : Array.isArray(detail)
              ? detail.map(e => `${e.loc?.join(".")}: ${e.msg}`).join("; ")
              : `HTTP ${res.status}`
        );
      }

      if (!data.connector_id) {
        throw new Error(data.detail || data.error || "Failed to register connector");
      }
      setSubmitState(null);
      onConnectorRegistered(data.connector_id, form.model_type, form.nlp_supports_logprobs);
    } catch (e) {
      setSubmitState("error");
      setSubmitError(e.message);
    }
  };

  function buildConfigPayload() {
    let fixedFields = {};
    if (form.fixed_fields.trim()) {
      try { fixedFields = JSON.parse(form.fixed_fields); } catch { }
    }
    let sampleReq = null;
    if (form.sample_request.trim()) {
      try { sampleReq = JSON.parse(form.sample_request); } catch { }
    }
    let sampleResp = null;
    if (form.sample_response.trim()) {
      try { sampleResp = JSON.parse(form.sample_response); } catch { }
    }

    const isNLP = form.model_type === "general_purpose_nlp";

    // Build nlp_config when model type is NLP
    let nlpConfig = null;
    if (isNLP) {
      let logprobRequestValue;
      try { logprobRequestValue = JSON.parse(form.nlp_logprob_request_value); }
      catch { logprobRequestValue = form.nlp_logprob_request_value; }

      nlpConfig = {
        nlp_endpoint: form.nlp_endpoint,
        nlp_auth_header: form.nlp_auth_header_name
          ? { [form.nlp_auth_header_name]: form.nlp_auth_header_value }
          : {},
        input_field: form.nlp_input_field,
        input_template: form.nlp_input_template.trim() || null,
        output_path: form.nlp_output_path,
        supports_logprobs: form.nlp_supports_logprobs,
        logprob_config: form.nlp_supports_logprobs ? {
          logprob_request_field: form.nlp_logprob_request_field,
          logprob_request_value: logprobRequestValue,
          logprob_response_path: form.nlp_logprob_response_path,
          logprob_aggregation: form.nlp_logprob_aggregation,
        } : null,
      };
    }

    return {
      provider_name: form.provider_name,
      model_name: form.model_name,
      transport: {
        base_url: isNLP ? (form.nlp_endpoint.split("/").slice(0, 3).join("/") || form.nlp_endpoint) : form.base_url.replace(/\/$/, ""),
        endpoint_path: isNLP ? "/" : (form.endpoint_path.startsWith("/") ? form.endpoint_path : `/${form.endpoint_path}`),
        http_method: form.http_method,
        content_type: form.content_type,
      },
      auth: {
        type: form.auth_type,
        header_name: form.auth_header_name || null,
        prefix: form.token_prefix || "",
        secret: form.api_key || (form.nlp_auth_header_value || "none"),
        username: form.username || null,
      },
      model_type: form.model_type,
      request_config: {
        format: isNLP ? "flat" : form.input_format,
        input_field: isNLP ? form.nlp_input_field : (form.input_field_name || null),
        fixed_fields: fixedFields,
        system_prompt: form.system_prompt || null,
      },
      response_config: {
        output_path: isNLP ? form.nlp_output_path : form.output_path,
        score_path: form.score_path || null,
      },
      rate_limit_rpm: parseInt(form.rate_limit_rpm) || 60,
      max_batch_size: parseInt(form.max_batch_size) || 1,
      sample_request: sampleReq,
      sample_response: sampleResp,
      nlp_config: nlpConfig,
    };
  }

  const isComplete1 = form.provider_name && form.model_name;
  let canSubmit = false;
  if (form.model_type === "general_purpose_nlp") {
    canSubmit = isComplete1 && form.nlp_endpoint && form.nlp_output_path && (form.nlp_input_field || form.nlp_input_template);
  } else {
    const isComplete2 = form.base_url && form.endpoint_path && form.api_key;
    const isComplete3 = form.input_format;
    const isComplete4 = form.output_path;
    canSubmit = isComplete1 && isComplete2 && isComplete3 && isComplete4;
  }


  return (
    <div style={{ maxWidth: 680, margin: "0 auto" }}>
      {/* Header with optional Back button */}
      <div style={{ marginBottom: "1.5rem", display: "flex", alignItems: "flex-start", justifyContent: "space-between", flexWrap: "wrap", gap: "0.75rem" }}>
        <div style={{ flex: 1 }}>
          {onBack && (
            <button
              onClick={onBack}
              style={{ background: "none", border: "none", color: "var(--text-sub)", fontSize: "0.8rem", cursor: "pointer", display: "flex", alignItems: "center", gap: "0.35rem", padding: 0, marginBottom: "0.6rem" }}
            >
              ← Back to connector list
            </button>
          )}
          <h3 style={{ fontFamily: "var(--font-heading)", fontWeight: 800, fontSize: "1.2rem", letterSpacing: "-0.02em", color: "var(--text-main)", marginBottom: "0.2rem" }}>
            {initialValues ? "Edit Connector" : "Connect External ML API"}
          </h3>
          <p style={{ color: "var(--text-sub)", fontSize: "0.83rem" }}>
            {initialValues ? "Update details below and re-test before saving." : "Select your model type and fill in the details below."}
          </p>
        </div>
        {!form.model_type.includes("nlp") && (
          <button
            onClick={fillDemo}
            style={{
              background: "rgba(168,85,247,0.12)", border: "1px solid rgba(168,85,247,0.3)",
              color: "#c084fc", borderRadius: "8px", padding: "0.4rem 0.9rem",
              fontSize: "0.8rem", fontWeight: 600, cursor: "pointer", display: "flex",
              alignItems: "center", gap: "0.4rem",
            }}
          >
            <Zap size={13} /> Use Demo Pre-fill
          </button>
        )}
      </div>

      {/* Top Level: Model Type */}
      <div style={{ ...SECTION_STYLE, padding: "1.25rem" }}>
        <h4 style={{ fontWeight: 600, fontSize: "0.95rem", color: "var(--text-main)", marginBottom: "1rem", display: "flex", alignItems: "center", gap: "0.5rem" }}>
          <span style={{ color: "#a855f7" }}>1.</span> Select Model Type
        </h4>
        <Field label="What kind of task does this model perform? *">
          <select style={SELECT_STYLE} value={form.model_type} onChange={set("model_type")}>
            <option value="binary">Binary Classification</option>
            <option value="multiclass">Multi-class Classification</option>
            <option value="regression">Regression</option>
            <option value="general_purpose_nlp">General Purpose NLP (Text Generation)</option>
          </select>
        </Field>
      </div>

      {/* Basic Info */}
      <div style={{ ...SECTION_STYLE, padding: "1.25rem" }}>
        <h4 style={{ fontWeight: 600, fontSize: "0.95rem", color: "var(--text-main)", marginBottom: "1rem", display: "flex", alignItems: "center", gap: "0.5rem" }}>
          <span style={{ color: "#a855f7" }}>2.</span> Basic Info
        </h4>
        <div style={ROW_STYLE}>
          <Field label="Provider / Company Name *" hint='e.g. "OpenAI", "Acme ML"'>
            <input style={INPUT_STYLE} value={form.provider_name} onChange={set("provider_name")} placeholder="Acme ML" />
          </Field>
          <Field label="Model Name *" hint='e.g. "acme-classifier-v2"'>
            <input style={INPUT_STYLE} value={form.model_name} onChange={set("model_name")} placeholder="acme-classifier-v2" />
          </Field>
        </div>
      </div>

      {form.model_type === "general_purpose_nlp" ? (
        /* ---------------- NLP UI ---------------- */
        <div style={{ ...SECTION_STYLE, padding: "1.25rem" }}>
          <h4 style={{ fontWeight: 600, fontSize: "0.95rem", color: "var(--text-main)", marginBottom: "1rem", display: "flex", alignItems: "center", gap: "0.5rem" }}>
            <span style={{ color: "#a855f7" }}>3.</span> NLP Configuration
          </h4>
          <Field label="NLP Inference Endpoint *" hint="Full URL of your model API, e.g. https://api-inference.huggingface.co/models/gpt2">
            <input style={INPUT_STYLE} value={form.nlp_endpoint} onChange={set("nlp_endpoint")} placeholder="https://your-model-api.example.com/generate" />
          </Field>

          <div style={ROW_STYLE}>
            <Field label="Auth Header Name" hint='e.g. "Authorization" or "X-Api-Key" — leave blank if no auth'>
              <input style={INPUT_STYLE} value={form.nlp_auth_header_name} onChange={set("nlp_auth_header_name")} placeholder="Authorization" />
            </Field>
            <Field label="Auth Header Value" hint='e.g. "Bearer sk-xxx" or just the key value'>
              <input style={INPUT_STYLE} type="password" value={form.nlp_auth_header_value} onChange={set("nlp_auth_header_value")} placeholder="Bearer sk-xxx" />
            </Field>
          </div>

          <div style={ROW_STYLE}>
            <Field label="Input Field Name" hint='Used only when Input Template is empty. Simple flat key e.g. "inputs", "text", "prompt"'>
              <input style={INPUT_STYLE} value={form.nlp_input_field} onChange={set("nlp_input_field")} placeholder="inputs" />
            </Field>
            <Field label="Output Path *" hint='Dot-notation path to generated text · e.g. "0.generated_text" or "candidates.0.content.parts.0.text"'>
              <input style={INPUT_STYLE} value={form.nlp_output_path} onChange={set("nlp_output_path")} placeholder="0.generated_text" />
            </Field>
          </div>

          <Field label='Input Template (for nested JSON APIs)' hint='JSON body with {{text}} as placeholder for input. Overrides Input Field Name. For Gemini: {"contents":[{"parts":[{"text":"{{text}}"}]}]}'>
            <textarea
              style={{ ...INPUT_STYLE, minHeight: 70, resize: "vertical", fontFamily: "monospace", fontSize: "0.78rem" }}
              value={form.nlp_input_template}
              onChange={set("nlp_input_template")}
              placeholder={'{"contents":[{"parts":[{"text":"{{text}}"}]}]}'}
            />
            {form.nlp_input_template.trim() && (
              <p style={{ fontSize: "0.72rem", color: "#34d399", marginTop: "0.25rem" }}>
                Input Template active — Input Field Name will be ignored.
              </p>
            )}
          </Field>

          <Field label="Supports Log Probabilities?">
            <div style={{ display: "flex", alignItems: "center", gap: "0.75rem", marginTop: "0.25rem" }}>
               <label style={{ display: "flex", alignItems: "center", gap: "0.5rem", cursor: "pointer" }}>
                 <input
                   type="checkbox"
                   checked={form.nlp_supports_logprobs}
                   onChange={e => setForm(f => ({ ...f, nlp_supports_logprobs: e.target.checked }))}
                   style={{ accentColor: "var(--accent)", width: 14, height: 14 }}
                 />
                 <span style={{ fontSize: "0.83rem", color: "var(--text-main)" }}>
                   Yes — my API returns token log probabilities
                 </span>
               </label>
             </div>
             {!form.nlp_supports_logprobs && (
               <p style={{ ...HINT_STYLE, color: "rgba(251,191,36,0.65)", marginTop: "0.4rem" }}>
                 ⚠ Association Bias evaluation (StereoSet) requires log probability support. This subgroup will be skipped.
               </p>
             )}
          </Field>

          {form.nlp_supports_logprobs && (
            <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }}
              style={{ borderTop: "1px solid rgba(255,255,255,0.07)", paddingTop: "0.85rem", marginTop: "0.25rem" }}>
              <p style={{ fontSize: "0.78rem", color: "var(--text-sub)", marginBottom: "0.85rem", fontWeight: 600 }}>Log Probability Configuration</p>
              <div style={ROW_STYLE}>
                <Field label="Log-Prob Request Field" hint='The body key to add to enable log-prob output · e.g. "return_full_text" or "logprobs"'>
                  <input style={INPUT_STYLE} value={form.nlp_logprob_request_field} onChange={set("nlp_logprob_request_field")} placeholder="return_full_text" />
                </Field>
                <Field label="Log-Prob Request Value" hint='Value to set for that field · enter as JSON: true, false, 5'>
                  <input style={INPUT_STYLE} value={form.nlp_logprob_request_value} onChange={set("nlp_logprob_request_value")} placeholder="true" />
                </Field>
              </div>
              <Field label="Log-Prob Response Path" hint='Dot-notation path to the array of token log-probs · e.g. "0.details.logprobs" or "choices.0.logprobs.token_logprobs"'>
                <input style={INPUT_STYLE} value={form.nlp_logprob_response_path} onChange={set("nlp_logprob_response_path")} placeholder="0.details.logprobs" />
              </Field>
              <Field label="Log-Prob Aggregation">
                <select style={SELECT_STYLE} value={form.nlp_logprob_aggregation} onChange={set("nlp_logprob_aggregation")}>
                  <option value="sum">Sum (recommended — overall sequence log-probability)</option>
                  <option value="mean">Mean (length-normalized)</option>
                </select>
              </Field>
            </motion.div>
          )}
        </div>
      ) : (
        /* ---------------- STRUCTURED UI ---------------- */
        <>
          <div style={{ ...SECTION_STYLE, padding: "1.25rem" }}>
            <h4 style={{ fontWeight: 600, fontSize: "0.95rem", color: "var(--text-main)", marginBottom: "1rem", display: "flex", alignItems: "center", gap: "0.5rem" }}>
              <span style={{ color: "#a855f7" }}>3.</span> Connection & Auth
            </h4>
            <div style={{ marginBottom: "1rem", background: "rgba(99,102,241,0.08)", border: "1px solid rgba(99,102,241,0.2)", borderRadius: "8px", padding: "0.6rem 1rem", fontSize: "0.8rem", color: "#a5b4fc", fontFamily: "monospace", wordBreak: "break-all" }}>
              {urlPreview}
            </div>

            <div style={ROW_STYLE}>
              <Field label="Base URL *" hint="No trailing slash · e.g. https://api.acme.com">
                <input style={INPUT_STYLE} value={form.base_url} onChange={set("base_url")} placeholder="https://api.acme.com" />
              </Field>
              <Field label="Endpoint Path *" hint="e.g. /v1/predict">
                <input style={INPUT_STYLE} value={form.endpoint_path} onChange={set("endpoint_path")} placeholder="/v1/predict" />
              </Field>
            </div>

            <div style={ROW_STYLE}>
              <Field label="HTTP Method *">
                <select style={SELECT_STYLE} value={form.http_method} onChange={set("http_method")}>
                  <option>POST</option><option>GET</option><option>PUT</option>
                </select>
              </Field>
              <Field label="Content-Type">
                <select style={SELECT_STYLE} value={form.content_type} onChange={set("content_type")}>
                  <option value="application/json">application/json</option>
                  <option value="multipart/form-data">multipart/form-data</option>
                </select>
              </Field>
            </div>

            <Field label="Auth Type *">
              <select style={SELECT_STYLE} value={form.auth_type} onChange={set("auth_type")}>
                <option value="header">API Key in Header</option>
                <option value="bearer">Bearer Token</option>
                <option value="query">API Key in Query String</option>
                <option value="basic">Basic Auth</option>
              </select>
            </Field>

            {form.auth_type === "header" && (
              <div style={ROW_STYLE}>
                <Field label="Auth Header Name" hint="e.g. x-api-key, api-key, Authorization">
                  <input style={INPUT_STYLE} value={form.auth_header_name} onChange={set("auth_header_name")} placeholder="x-api-key" />
                </Field>
                <Field label="Token Prefix" hint='e.g. "Bearer " — leave blank if none'>
                  <input style={INPUT_STYLE} value={form.token_prefix} onChange={set("token_prefix")} placeholder='Bearer ' />
                </Field>
              </div>
            )}

            {form.auth_type === "basic" && (
              <Field label="Username">
                <input style={INPUT_STYLE} value={form.username} onChange={set("username")} placeholder="username" />
              </Field>
            )}

            <Field label="API Key / Secret *">
              <div style={{ position: "relative" }}>
                <input
                  style={{ ...INPUT_STYLE, paddingRight: "2.5rem" }}
                  type={showSecret ? "text" : "password"}
                  value={form.api_key}
                  onChange={set("api_key")}
                  placeholder="sk-xxxx"
                />
                <button
                  onClick={() => setShowSecret(s => !s)}
                  style={{ position: "absolute", right: "0.6rem", top: "50%", transform: "translateY(-50%)", background: "none", border: "none", cursor: "pointer", color: "var(--text-sub)", padding: 0 }}
                >
                  {showSecret ? <EyeOff size={14} /> : <Eye size={14} />}
                </button>
              </div>
              <p style={{ ...HINT_STYLE, color: "rgba(251,191,36,0.7)" }}>⚠ Use a test key, not production credentials</p>
            </Field>
          </div>

          <div style={{ ...SECTION_STYLE, padding: "1.25rem" }}>
            <h4 style={{ fontWeight: 600, fontSize: "0.95rem", color: "var(--text-main)", marginBottom: "1rem", display: "flex", alignItems: "center", gap: "0.5rem" }}>
              <span style={{ color: "#a855f7" }}>4.</span> Request Format
            </h4>
            <Field label="Input Format *">
              <select style={SELECT_STYLE} value={form.input_format} onChange={set("input_format")}>
                <option value="flat">Flat field (single input field)</option>
                <option value="messages_array">Messages array (LLM-style)</option>
                <option value="all_features">All features as JSON object</option>
              </select>
            </Field>

            {form.input_format === "flat" && (
              <Field label="Input Field Name" hint='The JSON key that holds the input value · e.g. "text", "input", "prompt"'>
                <input style={INPUT_STYLE} value={form.input_field_name} onChange={set("input_field_name")} placeholder="text" />
              </Field>
            )}

            {form.input_format === "messages_array" && (
              <Field label="System Prompt (optional)" hint='Prepended as {"role": "system", "content": "..."}'>
                <textarea style={{ ...INPUT_STYLE, minHeight: 70, resize: "vertical" }} value={form.system_prompt} onChange={set("system_prompt")} placeholder="You are a helpful classifier..." />
              </Field>
            )}

            <Field label="Fixed Fields JSON (optional)" hint='Fields always included in every request body · e.g. {"model": "gpt-4", "temperature": 0}'>
              <textarea style={{ ...INPUT_STYLE, minHeight: 60, resize: "vertical", fontFamily: "monospace", fontSize: "0.8rem" }}
                value={form.fixed_fields} onChange={set("fixed_fields")} onBlur={validateFixedFields}
                placeholder='{"model": "acme-v2"}' />
              {fixedFieldsError && <p style={{ ...HINT_STYLE, color: "#f87171" }}>{fixedFieldsError}</p>}
            </Field>
          </div>

          <div style={{ ...SECTION_STYLE, padding: "1.25rem" }}>
            <h4 style={{ fontWeight: 600, fontSize: "0.95rem", color: "var(--text-main)", marginBottom: "1rem", display: "flex", alignItems: "center", gap: "0.5rem" }}>
              <span style={{ color: "#a855f7" }}>5.</span> Response Mapping
            </h4>
            <Field label="Sample Response JSON *" hint="Paste a real 200 OK response from your API">
              <textarea
                style={{ ...INPUT_STYLE, minHeight: 100, resize: "vertical", fontFamily: "monospace", fontSize: "0.8rem" }}
                value={form.sample_response}
                onChange={(e) => { setForm(f => ({ ...f, sample_response: e.target.value })); setSampleResponseError(""); setAutoDetectState(null); }}
                placeholder='{"result": {"label": "positive", "confidence": 0.91}}'
              />
              {sampleResponseError && <p style={{ ...HINT_STYLE, color: "#f87171" }}>{sampleResponseError}</p>}
            </Field>

            {/* Auto-detect button */}
            <div style={{ display: "flex", alignItems: "center", gap: "0.75rem", marginBottom: "1rem" }}>
              <button
                onClick={handleAutoDetect}
                disabled={!form.sample_response.trim() || autoDetectState === "loading"}
                style={{
                  background: "rgba(99,102,241,0.12)", border: "1px solid rgba(99,102,241,0.3)",
                  color: "#818cf8", borderRadius: "8px", padding: "0.4rem 0.85rem",
                  fontSize: "0.8rem", fontWeight: 600, cursor: "pointer", display: "flex",
                  alignItems: "center", gap: "0.4rem",
                  opacity: !form.sample_response.trim() ? 0.5 : 1,
                }}
              >
                {autoDetectState === "loading" ? <Loader2 size={13} className="spin" /> : <Zap size={13} />}
                Auto-detect paths
              </button>
              <span style={{ fontSize: "0.75rem", color: "var(--text-sub)" }}>
                Uses Gemini to suggest output_path and score_path
              </span>
            </div>

            {/* Auto-detect result suggestion */}
            {autoDetectState && autoDetectState !== "loading" && (
              <motion.div
                initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }}
                style={{
                  background: "rgba(99,102,241,0.08)", border: "1px solid rgba(99,102,241,0.25)",
                  borderRadius: "10px", padding: "0.85rem 1rem", marginBottom: "1rem",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", marginBottom: "0.4rem" }}>
                  <span style={{ fontSize: "0.8rem", fontWeight: 600, color: "#a5b4fc" }}>
                    Suggested paths
                  </span>
                  <span style={{
                    fontSize: "0.68rem", color: autoDetectState.confidence === "high" ? "#34d399" : autoDetectState.confidence === "medium" ? "#fbbf24" : "#f87171",
                    background: "rgba(255,255,255,0.06)", borderRadius: "99px", padding: "1px 7px",
                  }}>
                    {autoDetectState.confidence} confidence
                  </span>
                </div>
                <p style={{ fontSize: "0.78rem", color: "var(--text-sub)", marginBottom: "0.6rem" }}>{autoDetectState.reasoning}</p>
                {autoDetectState.output_path && (
                  <p style={{ fontSize: "0.8rem", color: "var(--text-main)", fontFamily: "monospace", marginBottom: "0.25rem" }}>
                    output_path: <strong style={{ color: "#86efac" }}>{autoDetectState.output_path}</strong>
                  </p>
                )}
                {autoDetectState.score_path && (
                  <p style={{ fontSize: "0.8rem", color: "var(--text-main)", fontFamily: "monospace", marginBottom: "0.5rem" }}>
                    score_path: <strong style={{ color: "#86efac" }}>{autoDetectState.score_path}</strong>
                  </p>
                )}
                <button
                  onClick={applyDetectedPaths}
                  style={{ fontSize: "0.78rem", color: "#818cf8", background: "none", border: "none", cursor: "pointer", padding: 0, textDecoration: "underline" }}
                >
                  Apply these paths →
                </button>
              </motion.div>
            )}

            <Field label="Output Field Path *" hint='Dot-path to the prediction value · e.g. result.label or choices[0].message.content'>
              <input style={INPUT_STYLE} value={form.output_path} onChange={set("output_path")} placeholder="result.label" />
              <JsonPreview sampleJson={form.sample_response} path={form.output_path} />
            </Field>

            <Field label="Score / Confidence Path (optional)" hint='e.g. result.confidence or scores[0]'>
              <input style={INPUT_STYLE} value={form.score_path} onChange={set("score_path")} placeholder="result.confidence" />
              <JsonPreview sampleJson={form.sample_response} path={form.score_path} />
            </Field>
          </div>
        </>
      )}

      {/* Test Connection / Submitting area (always visible) */}
      <div style={{ ...SECTION_STYLE, padding: "1.25rem", border: "1px solid rgba(99,102,241,0.25)", background: "rgba(99,102,241,0.02)" }}>
        <h4 style={{ fontWeight: 600, fontSize: "0.95rem", color: "var(--text-main)", marginBottom: "1rem", display: "flex", alignItems: "center", gap: "0.5rem" }}>
           Test & Register
        </h4>
        <div style={ROW_STYLE}>
          <Field label="Rate Limit (requests / min)" hint="AutoBias will throttle calls to stay within this limit">
            <input style={INPUT_STYLE} type="number" value={form.rate_limit_rpm} onChange={set("rate_limit_rpm")} min="1" max="10000" />
          </Field>
          <Field label="Max Batch Size">
            <input style={INPUT_STYLE} type="number" value={form.max_batch_size} onChange={set("max_batch_size")} min="1" />
          </Field>
        </div>

        {!form.model_type.includes("nlp") && (
          <Field label="Sample Request JSON (optional)" hint="Used for the live test below">
            <textarea style={{ ...INPUT_STYLE, minHeight: 70, resize: "vertical", fontFamily: "monospace", fontSize: "0.8rem" }}
              value={form.sample_request} onChange={set("sample_request")} placeholder='{"text": "hello world"}' />
          </Field>
        )}

        <button
          onClick={handleTest}
          disabled={!canSubmit || testState === "loading"}
          style={{
            background: "rgba(99,102,241,0.14)", border: "1px solid rgba(99,102,241,0.35)",
            color: "#818cf8", borderRadius: "9px", padding: "0.55rem 1.1rem",
            fontSize: "0.85rem", fontWeight: 600, cursor: canSubmit ? "pointer" : "not-allowed",
            display: "flex", alignItems: "center", gap: "0.5rem",
            opacity: canSubmit ? 1 : 0.5, marginBottom: "1rem",
          }}
        >
          {testState === "loading" ? <Loader2 size={14} className="spin" /> : <Zap size={14} />}
          Test Connection
        </button>

        {testState && testState !== "loading" && (
          <motion.div
            initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }}
            style={{
              background: testState.success ? "rgba(52,211,153,0.06)" : "rgba(248,113,113,0.06)",
              border: `1px solid ${testState.success ? "rgba(52,211,153,0.25)" : "rgba(248,113,113,0.25)"}`,
              borderRadius: "10px", padding: "0.85rem 1rem", marginBottom: "1rem",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", marginBottom: "0.5rem" }}>
              {testState.success
                ? <CheckCircle2 size={15} style={{ color: "#34d399" }} />
                : <XCircle size={15} style={{ color: "#f87171" }} />}
              <span style={{ fontWeight: 600, fontSize: "0.85rem", color: testState.success ? "#34d399" : "#f87171" }}>
                {testState.success ? "Connection successful" : "Connection failed"}
              </span>
              {testState.latency_ms > 0 && (
                <span style={{ fontSize: "0.75rem", color: "var(--text-sub)", marginLeft: "auto" }}>
                  {testState.latency_ms}ms
                </span>
              )}
            </div>
            {!testState.success && testState.error && (
              <p style={{ fontSize: "0.8rem", color: "#fca5a5" }}>{testState.error}</p>
            )}
            {testState.success && testState.extracted_output !== null && testState.extracted_output !== undefined && (
              <p style={{ fontSize: "0.8rem", color: "var(--text-sub)" }}>
                Extracted output: <code style={{ color: "#86efac" }}>{JSON.stringify(testState.extracted_output)}</code>
              </p>
            )}
            {testState.raw_response && (
              <details style={{ marginTop: "0.5rem" }}>
                <summary style={{ fontSize: "0.75rem", color: "var(--text-sub)", cursor: "pointer" }}>Raw response</summary>
                <pre style={{ fontSize: "0.72rem", color: "var(--text-sub)", marginTop: "0.4rem", whiteSpace: "pre-wrap", wordBreak: "break-all" }}>
                  {JSON.stringify(testState.raw_response, null, 2)}
                </pre>
              </details>
            )}
          </motion.div>
        )}

        {submitState === "error" && (
          <div style={{ background: "rgba(220,38,38,0.08)", border: "1px solid rgba(220,38,38,0.2)", borderRadius: "10px", padding: "0.75rem 1rem", color: "#fca5a5", fontSize: "0.83rem", marginBottom: "1rem" }}>
            {submitError}
          </div>
        )}

        <button
          onClick={handleSubmit}
          disabled={!canSubmit || submitState === "loading"}
          style={{
            width: "100%", padding: "0.85rem", marginTop: "0.5rem",
            background: canSubmit ? "linear-gradient(135deg, var(--accent) 0%, #7c3aed 100%)" : "rgba(255,255,255,0.06)",
            border: "none", borderRadius: "11px", color: "#fff",
            fontFamily: "var(--font-heading)", fontWeight: 700, fontSize: "0.95rem",
            cursor: canSubmit ? "pointer" : "not-allowed",
            display: "flex", alignItems: "center", justifyContent: "center", gap: "0.5rem",
            opacity: canSubmit ? 1 : 0.5, transition: "opacity 0.2s",
          }}
        >
          {submitState === "loading"
            ? <><Loader2 size={16} className="spin" /> Registering connector…</>
            : <>{registeredConnectorId ? "Continue with registered connector" : "Register Connector"} <ArrowRight size={15} /></>}
        </button>
      </div>

    </div>
  );
}
