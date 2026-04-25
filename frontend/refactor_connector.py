import os

file_path = r"c:\Users\Hemant Jagnani\OneDrive\Desktop\ML_Bias\frontend\src\components\Wizard\ConnectorStep.jsx"

with open(file_path, "r", encoding="utf-8") as f:
    content = f.read()

# We'll replace the UI rendering portion of the file starting from "return (" 
# inside the component to the end of the file.

# Find the start of the return statement
return_index = content.find("  return (\n    <div style={{ maxWidth: 680")

if return_index == -1:
    print("Could not find the start of the return statement.")
    exit(1)

pre_content = content[:return_index]

new_ui = """  return (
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
"""

with open(file_path, "w", encoding="utf-8") as f:
    f.write(pre_content + new_ui)

print("Updated ConnectorStep.jsx")
