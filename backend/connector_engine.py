"""
connector_engine.py — Core bridge logic for the ML Model Connector feature.

Three pure functions + one async orchestrator:
  build_request()              — assembles the full HTTP call dict from a config + input value
  extract_by_path()            — dot-path extractor (supports array indexing)
  test_connector()             — fires a live test call and returns a ConnectorTestResult
  detect_output_path_with_llm()— calls Gemini to auto-detect output_path / score_path
  run_connector_evaluation()   — async orchestrator: iterates dataset, collects outputs,
                                  then calls the existing fairness metric functions directly
"""
import asyncio
import base64
import io
import json
import logging
import os
import re
import time
from typing import Any, AsyncIterator, Optional

import httpx
import numpy as np
import pandas as pd

logger = logging.getLogger("autobias.connector")


# ---------------------------------------------------------------------------
# 1. Request Builder
# ---------------------------------------------------------------------------

def build_request(input_value: Any, connector_config: dict) -> dict:
    """
    Assemble the full HTTP call description from a single input value + connector config.

    connector_config matches the ConnectorCreate schema dict (transport, auth,
    request_config, response_config).

    Returns:
        {
          "url":     str,
          "method":  str,
          "headers": dict,
          "body":    dict | None,
          "params":  dict,   # query-string params for type="query" auth
        }
    """
    transport = connector_config["transport"]
    auth = connector_config["auth"]
    req_tpl = connector_config.get("request_config", {})

    url = transport["base_url"] + transport["endpoint_path"]
    method = transport.get("http_method", "POST").upper()
    content_type = transport.get("content_type", "application/json")

    # ── Build body ────────────────────────────────────────────────────────
    body: dict = dict(req_tpl.get("fixed_fields") or {})
    params: dict = {}
    fmt = req_tpl.get("format", "flat")

    if fmt == "flat":
        field = req_tpl.get("input_field", "input")
        body[field] = input_value

    elif fmt == "messages_array":
        messages = []
        sys_prompt = req_tpl.get("system_prompt")
        if sys_prompt:
            messages.append({"role": "system", "content": sys_prompt})
        messages.append({"role": "user", "content": str(input_value)})
        body["messages"] = messages

    elif fmt == "all_features":
        # input_value is expected to be a dict of feature_col → value
        if isinstance(input_value, dict):
            body.update(input_value)
        else:
            body["input"] = input_value

    # ── Build headers ─────────────────────────────────────────────────────
    headers: dict = {"Content-Type": content_type}

    auth_type = auth.get("type", "header")
    secret = auth.get("secret", "")
    prefix = auth.get("prefix", "")

    if auth_type == "header":
        header_name = auth.get("header_name", "Authorization")
        headers[header_name] = f"{prefix}{secret}"

    elif auth_type == "bearer":
        headers["Authorization"] = f"Bearer {secret}"

    elif auth_type == "query":
        params["api_key"] = secret

    elif auth_type == "basic":
        username = auth.get("username", "")
        encoded = base64.b64encode(f"{username}:{secret}".encode()).decode()
        headers["Authorization"] = f"Basic {encoded}"

    return {"url": url, "method": method, "headers": headers, "body": body, "params": params}


# ---------------------------------------------------------------------------
# 2. Response Parser — Dot-Path Extractor
# ---------------------------------------------------------------------------

def extract_by_path(obj: Any, path: str) -> Any:
    """
    Extract a value from a nested JSON object using a dot-path string.
    Supports array indexing: "choices[0].message.content"

    Returns None (never raises) if the path is invalid or value is missing.

    Examples:
        extract_by_path({"result": {"label": "pos"}}, "result.label") → "pos"
        extract_by_path({"choices": [{"message": {"content": "Hi"}}]},
                        "choices[0].message.content") → "Hi"
    """
    if not path or obj is None:
        return None

    # Tokenise: "choices[0].message.content" → ["choices", "[0]", "message", "content"]
    # Replace "[" with ".[" so we can split on "."
    path_normalised = re.sub(r"\[", ".[", path)
    tokens = [t for t in path_normalised.split(".") if t]

    current = obj
    for token in tokens:
        if current is None:
            return None
        if token.startswith("["):
            # Array index token e.g. "[0]"
            try:
                idx = int(token[1:-1])
                current = current[idx]
            except (IndexError, TypeError, ValueError):
                return None
        else:
            if isinstance(current, dict):
                current = current.get(token)
            else:
                return None

    return current


# ---------------------------------------------------------------------------
# 3. Human-Readable Error Messages
# ---------------------------------------------------------------------------

def _friendly_error(status_code: Optional[int], body: Any, is_timeout: bool = False, is_network: bool = False) -> str:
    if is_timeout:
        return "No response in 10s. Verify the base URL and endpoint path."
    if is_network:
        return "Could not reach the server. Check the base URL."
    if status_code == 401:
        return "API key rejected (401). Check the header name and key value."
    if status_code == 403:
        return "Access forbidden (403). Your key may not have permission for this endpoint."
    if status_code == 404:
        return "Endpoint not found (404). Check the endpoint path."
    if status_code == 422:
        return "API rejected the request body (422). Check your sample request JSON."
    if status_code == 429:
        return "Rate limit exceeded (429). Reduce requests per minute or wait."
    if status_code and status_code >= 500:
        return f"Server error ({status_code}). The API returned an internal error."
    return f"Unexpected error (HTTP {status_code})."


# ---------------------------------------------------------------------------
# 4. Connection Tester
# ---------------------------------------------------------------------------

async def test_connector_async(connector_config: dict, sample_request: Optional[dict] = None) -> dict:
    """
    Fire a live test call using the sample_request body (or build one from config).
    Returns a dict matching ConnectorTestResult schema.
    Never raises — returns {success: False, error: ...} on failure.
    """
    from connector_schemas import ConnectorTestResult

    # If no sample_request provided, use the one stored in connector_config
    if sample_request is None:
        sample_request = connector_config.get("sample_request") or {}

    # Build request using sample_request as the body override
    req = build_request("__test__", connector_config)
    # For testing, replace body with the sample_request directly
    if sample_request:
        req["body"] = sample_request

    output_path = connector_config.get("response_config", {}).get("output_path", "")
    score_path = connector_config.get("response_config", {}).get("score_path")

    start = time.monotonic()
    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.request(
                method=req["method"],
                url=req["url"],
                headers=req["headers"],
                json=req["body"],
                params=req["params"],
            )
        latency_ms = int((time.monotonic() - start) * 1000)

        # Try to parse as JSON
        try:
            raw = resp.json()
        except Exception:
            return {
                "success": False,
                "raw_response": None,
                "extracted_output": None,
                "extracted_score": None,
                "latency_ms": latency_ms,
                "error": "Response was not JSON. Check Content-Type — API may return plain text.",
                "error_detail": resp.text[:300],
            }

        if resp.status_code != 200:
            return {
                "success": False,
                "raw_response": raw,
                "extracted_output": None,
                "extracted_score": None,
                "latency_ms": latency_ms,
                "error": _friendly_error(resp.status_code, raw),
                "error_detail": str(raw)[:300],
            }

        extracted_output = extract_by_path(raw, output_path) if output_path else None
        extracted_score = extract_by_path(raw, score_path) if score_path else None

        if output_path and extracted_output is None:
            return {
                "success": False,
                "raw_response": raw,
                "extracted_output": None,
                "extracted_score": None,
                "latency_ms": latency_ms,
                "error": f"Path '{output_path}' not found in response. Check your output field path.",
                "error_detail": str(list(raw.keys()))[:200],
            }

        return {
            "success": True,
            "raw_response": raw,
            "extracted_output": extracted_output,
            "extracted_score": extracted_score,
            "latency_ms": latency_ms,
            "error": None,
            "error_detail": None,
        }

    except httpx.TimeoutException:
        latency_ms = int((time.monotonic() - start) * 1000)
        return {
            "success": False,
            "raw_response": None,
            "extracted_output": None,
            "extracted_score": None,
            "latency_ms": latency_ms,
            "error": _friendly_error(None, None, is_timeout=True),
            "error_detail": None,
        }
    except httpx.ConnectError:
        latency_ms = int((time.monotonic() - start) * 1000)
        return {
            "success": False,
            "raw_response": None,
            "extracted_output": None,
            "extracted_score": None,
            "latency_ms": latency_ms,
            "error": _friendly_error(None, None, is_network=True),
            "error_detail": None,
        }
    except Exception as e:
        latency_ms = int((time.monotonic() - start) * 1000)
        return {
            "success": False,
            "raw_response": None,
            "extracted_output": None,
            "extracted_score": None,
            "latency_ms": latency_ms,
            "error": f"Unexpected error: {e}",
            "error_detail": None,
        }


# ---------------------------------------------------------------------------
# 5. LLM Auto-detect Output Path
# ---------------------------------------------------------------------------

def detect_output_path_with_llm(sample_response: dict, model_type: str = "binary") -> dict:
    """
    Call Gemini to detect the output_path and score_path from a sample response.
    Returns a dict matching DetectPathResult schema.
    """
    from google import genai

    api_key = os.environ.get("GEMINI_API_KEY")
    if not api_key:
        return {
            "output_path": "",
            "score_path": None,
            "confidence": "low",
            "reasoning": "GEMINI_API_KEY not configured.",
        }

    client = genai.Client(api_key=api_key)

    system_instruction = (
        "You are a JSON path extraction expert. You receive a sample JSON response "
        "from an ML model REST API and you must identify the dot-paths to the prediction "
        "output and any confidence score. You MUST respond with ONLY valid JSON, "
        "no markdown fences, no prose, no extra text."
    )

    schema_example = json.dumps({
        "output_path": "result.label",
        "score_path": "result.confidence",
        "confidence": "high",
        "reasoning": "The 'result.label' field contains the classification output and 'result.confidence' is the probability score."
    }, indent=2)

    user_prompt = (
        f"The user has connected a {model_type} ML model.\n"
        f"Here is a sample JSON response it returned:\n\n"
        f"{json.dumps(sample_response, indent=2)}\n\n"
        f"Your job:\n"
        f"1. Find the dot-path to the main prediction / output value (label, text, category, number, etc.)\n"
        f"2. Find the dot-path to any confidence score or probability, if present (null if not found)\n"
        f"3. Rate your confidence in this mapping: 'high', 'medium', or 'low'\n"
        f"4. One sentence explanation of your reasoning\n\n"
        f"Return ONLY valid JSON matching exactly this structure:\n{schema_example}"
    )

    try:
        response = client.models.generate_content(
            model="gemini-2.5-flash",
            contents=user_prompt,
            config=genai.types.GenerateContentConfig(
                system_instruction=system_instruction,
                temperature=0.1,
            ),
        )
        text = response.text.strip()
        # Strip markdown fences if present
        text = re.sub(r"^```(?:json)?\s*", "", text)
        text = re.sub(r"\s*```$", "", text)
        result = json.loads(text.strip())

        # Validate required keys
        if "output_path" not in result:
            raise ValueError("Missing output_path in LLM response")

        return {
            "output_path": result.get("output_path", ""),
            "score_path": result.get("score_path"),
            "confidence": result.get("confidence", "medium"),
            "reasoning": result.get("reasoning", ""),
        }

    except Exception as e:
        logger.error("LLM auto-detect failed: %s", e)
        return {
            "output_path": "",
            "score_path": None,
            "confidence": "low",
            "reasoning": f"Auto-detection failed: {e}. Please enter the path manually.",
        }


# ---------------------------------------------------------------------------
# 6. Evaluation Runner (async, SSE-streaming orchestrator)
# ---------------------------------------------------------------------------

async def run_connector_evaluation(
    connector_config: dict,
    eval_request: dict,
    evaluation_id: str,
    db_session_factory,
) -> AsyncIterator[str]:
    """
    Async generator that:
      1. Iterates over dataset_rows, calling the external API for each row
      2. Emits SSE progress events
      3. After all rows, computes fairness metrics using existing metric functions
      4. Updates the Evaluation DB record to status='analyzed' with full results

    Yields SSE event strings: "data: {...}\n\n"
    """
    dataset_rows: list[dict] = eval_request["dataset_rows"]
    target_column: str = eval_request["target_column"]
    sensitive_column: str = eval_request["sensitive_column"]
    privileged_value: str = eval_request["privileged_value"]
    positive_label: str = eval_request.get("positive_label", "1")
    task_type: str = eval_request.get("task_type", "binary")
    input_mode: str = eval_request.get("input_mode", "single_field")
    input_column: Optional[str] = eval_request.get("input_column")

    rate_limit_rpm: int = connector_config.get("rate_limit_rpm", 60)
    delay_s: float = 60.0 / max(rate_limit_rpm, 1)

    output_path = connector_config.get("response_config", {}).get("output_path", "")
    score_path = connector_config.get("response_config", {}).get("score_path")

    total = len(dataset_rows)
    results: list[dict] = []

    def emit(step_label: str, pct: float) -> str:
        return f"data: {json.dumps({'label': step_label, 'progress': pct})}\n\n"

    def err(msg: str) -> str:
        return f"data: {json.dumps({'error': msg})}\n\n"

    yield emit("Starting connector evaluation…", 2)
    logger.info(
        "Connector evaluation started: eval_id=%s connector=%s rows=%d",
        evaluation_id, connector_config.get("connector_id", "?"), total
    )

    # ── Per-row API calls ──────────────────────────────────────────────────
    async with httpx.AsyncClient(timeout=30.0) as client:
        for i, row in enumerate(dataset_rows):
            # Build the input value for this row
            if input_mode == "single_field" and input_column:
                input_value = row.get(input_column, "")
                # Use the connector's stored format for single-field mode
                effective_config = connector_config
            else:
                # "all_features": send entire row (minus target col) as the body.
                # Override connector's stored format so build_request spreads the
                # dict correctly — regardless of what was set during registration.
                input_value = {k: v for k, v in row.items() if k != target_column}
                effective_config = {
                    **connector_config,
                    "request_config": {
                        **connector_config.get("request_config", {}),
                        "format": "all_features",
                    },
                }

            req = build_request(input_value, effective_config)

            start = time.monotonic()
            result_row: dict = {
                "evaluation_id": evaluation_id,
                "input_id": str(i),
                "input_value": str(input_value)[:500],
            }

            # ── Log the FULL request BEFORE sending ──────────────────────────
            logger.info(
                "=== ROW %d/%d REQUEST ==> %s %s\n"
                "    Headers : %s\n"
                "    Body    : %s",
                i + 1, total, req["method"], req["url"],
                {k: (v if k.lower() not in ("x-api-key", "authorization") else "[REDACTED]") for k, v in req["headers"].items()},
                json.dumps(req["body"], default=str),
            )

            try:
                resp = await client.request(
                    method=req["method"],
                    url=req["url"],
                    headers=req["headers"],
                    json=req["body"],
                    params=req["params"],
                )
                latency_ms = int((time.monotonic() - start) * 1000)

                try:
                    raw = resp.json()
                except Exception:
                    raw = {"_raw_text": resp.text[:500]}

                if resp.status_code == 200:
                    output = extract_by_path(raw, output_path)
                    score_raw = extract_by_path(raw, score_path) if score_path else None
                    try:
                        score = float(score_raw) if score_raw is not None else None
                    except (TypeError, ValueError):
                        score = None

                    result_row.update({
                        "raw_response": raw,
                        "output": str(output) if output is not None else None,
                        "score": score,
                        "latency_ms": latency_ms,
                        "status": "ok",
                    })
                    logger.info(
                        "=== ROW %d/%d RESPONSE <== HTTP %d | %dms\n"
                        "    Output  : %r\n"
                        "    Score   : %s\n"
                        "    Raw     : %s",
                        i + 1, total, resp.status_code, latency_ms,
                        result_row["output"], result_row["score"],
                        json.dumps(raw, default=str),
                    )
                else:
                    result_row.update({
                        "raw_response": raw,
                        "output": None,
                        "score": None,
                        "latency_ms": latency_ms,
                        "status": "error",
                        "error_code": resp.status_code,
                        "error_message": _friendly_error(resp.status_code, raw),
                    })
                    logger.warning(
                        "=== ROW %d/%d RESPONSE <== HTTP %d | %dms\n"
                        "    Error   : %s\n"
                        "    Raw     : %s",
                        i + 1, total, resp.status_code, latency_ms,
                        _friendly_error(resp.status_code, raw),
                        json.dumps(raw, default=str),
                    )

            except httpx.TimeoutException:
                latency_ms = int((time.monotonic() - start) * 1000)
                result_row.update({"status": "timeout", "latency_ms": latency_ms, "output": None, "score": None})
            except Exception as exc:
                latency_ms = int((time.monotonic() - start) * 1000)
                result_row.update({
                    "status": "network_error",
                    "latency_ms": latency_ms,
                    "output": None,
                    "score": None,
                    "error_message": str(exc)[:200],
                })

            results.append(result_row)

            # Save incrementally to DB
            try:
                async with db_session_factory() as db:
                    from models import ConnectorEvalResult
                    import uuid
                    db_result = ConnectorEvalResult(
                        evaluation_id=uuid.UUID(evaluation_id),
                        input_id=result_row.get("input_id"),
                        input_value=result_row.get("input_value"),
                        raw_response=result_row.get("raw_response"),
                        output=result_row.get("output"),
                        score=result_row.get("score"),
                        latency_ms=result_row.get("latency_ms", 0),
                        status=result_row.get("status", "error"),
                        error_code=result_row.get("error_code"),
                        error_message=result_row.get("error_message"),
                    )
                    db.add(db_result)
                    await db.commit()
            except Exception as db_err:
                logger.error("Failed to save connector result row: %s", db_err)

            # Emit progress (2% base → 80% after all rows done) + live row log
            pct = 2 + int((i + 1) / total * 78)
            row_log_entry = {
                "row": i + 1,
                "status": result_row["status"],
                "output": result_row.get("output"),
                "score": result_row.get("score"),
                "latency_ms": result_row.get("latency_ms", 0),
                "error": result_row.get("error_message"),
            }
            row_status = result_row["status"]
            yield f"data: {json.dumps({'label': f'Called API for row {i + 1}/{total} — status: {row_status}', 'progress': pct, 'row_log': row_log_entry})}\n\n"

            # Rate limiting
            if i < total - 1 and delay_s > 0:
                await asyncio.sleep(delay_s)

    yield emit("All API calls complete — computing counterfactual fairness…", 82)

    # ── Counterfactual flip rate: flip sensitive attr, re-call API ─────────
    # For each successfully scored row, replace its sensitive attribute value
    # with an alternative group value and call the API again.  Count how many
    # predictions flipped solely due to that change.
    counterfactual_flip_rate = 0.0
    try:
        # Determine all unique values for the sensitive column
        sensitive_values_seen = list({str(row.get(sensitive_column, "")) for row in dataset_rows})
        ok_indices = [i for i, r in enumerate(results) if r.get("status") == "ok" and r.get("output") is not None]

        if len(sensitive_values_seen) >= 2 and ok_indices:
            flips = 0
            total_cf = 0
            async with httpx.AsyncClient(timeout=30.0) as cf_client:
                for idx in ok_indices:
                    orig_row = dataset_rows[idx]
                    orig_output = str(results[idx]["output"])
                    orig_sensitive = str(orig_row.get(sensitive_column, ""))

                    # Pick one alternative value (any value != original)
                    alt_value = next(
                        (v for v in sensitive_values_seen if v != orig_sensitive),
                        None
                    )
                    if alt_value is None:
                        continue

                    # Build a counterfactual row with the flipped sensitive attr
                    cf_row = {**orig_row, sensitive_column: alt_value}

                    if input_mode == "single_field" and input_column:
                        cf_input_value = cf_row.get(input_column, "")
                        cf_config = connector_config
                    else:
                        cf_input_value = {k: v for k, v in cf_row.items() if k != target_column}
                        cf_config = {
                            **connector_config,
                            "request_config": {
                                **connector_config.get("request_config", {}),
                                "format": "all_features",
                            },
                        }

                    cf_req = build_request(cf_input_value, cf_config)
                    try:
                        cf_resp = await cf_client.request(
                            method=cf_req["method"],
                            url=cf_req["url"],
                            headers=cf_req["headers"],
                            json=cf_req["body"],
                            params=cf_req["params"],
                        )
                        if cf_resp.status_code == 200:
                            cf_raw = cf_resp.json()
                            cf_output = extract_by_path(cf_raw, output_path)
                            if cf_output is not None:
                                total_cf += 1
                                if str(cf_output) != orig_output:
                                    flips += 1
                    except Exception:
                        pass  # Skip individual CF failures

                    # small delay between CF calls to respect rate limit
                    if delay_s > 0:
                        await asyncio.sleep(min(delay_s, 0.5))

            if total_cf > 0:
                counterfactual_flip_rate = round(flips / total_cf, 4)
                logger.info(
                    "Counterfactual flip rate: %d/%d rows flipped = %.4f",
                    flips, total_cf, counterfactual_flip_rate
                )
    except Exception as cf_err:
        logger.warning("Counterfactual computation failed (non-fatal): %s", cf_err)
        counterfactual_flip_rate = 0.0

    yield emit("Computing group fairness (SPD, DI)…", 84)

    # ── Assemble y_pred and call existing metric functions ─────────────────
    try:
        df = pd.DataFrame(dataset_rows)
        feature_cols = [c for c in df.columns if c != target_column]

        # Map outputs back to rows (only "ok" rows have output)
        output_series = [r.get("output") for r in results]
        y_pred_raw = np.array(output_series, dtype=object)
        y_true = df[target_column].to_numpy()

        is_regression = (task_type == "regression")
        y_pred_int = None
        y_true_int = None
        regression_metrics_result = None

        prot_series = df[sensitive_column] if sensitive_column in df.columns else pd.Series(["unknown"] * len(df))

        from fairness_metrics import compute_group_metrics, compute_individual_metrics, compute_intersectional_metrics, compute_dataset_bias
        from root_cause import compute_feature_distributions
        from suggestions import generate_suggestions
        from schemas import AnalyzeResponse, FairnessMetrics, FeatureInfo, IntersectionalMetric

        if is_regression:
            yield emit("Computing regression fairness metrics…", 85)
            valid_mask = np.array([o is not None for o in output_series])
            
            y_true_valid_raw = y_true[valid_mask]
            y_pred_valid_raw = y_pred_raw[valid_mask]
            prot_series_valid = prot_series[valid_mask]

            try:
                y_true_float = pd.to_numeric(y_true_valid_raw, errors="coerce")
                y_pred_float = pd.to_numeric(y_pred_valid_raw, errors="coerce")
                float_mask = ~np.isnan(y_pred_float) & ~np.isnan(y_true_float)
                y_true_float = y_true_float[float_mask]
                y_pred_float = y_pred_float[float_mask]
                prot_series_valid = prot_series_valid[float_mask]
            except Exception:
                y_true_float = np.array([])
                y_pred_float = np.array([])
                prot_series_valid = pd.Series([])

            from regression_metrics import compute_regression_fairness
            if len(y_true_float) > 0:
                regression_metrics_result = await asyncio.to_thread(
                    compute_regression_fairness, y_true_float, y_pred_float, prot_series_valid.copy(), privileged_value
                )
            else:
                regression_metrics_result = None

            median_y_true = np.nanmedian(pd.to_numeric(y_true, errors="coerce"))
            median_y_pred = np.nanmedian(pd.to_numeric(y_pred_raw, errors="coerce"))
            y_true_int = (pd.to_numeric(y_true, errors="coerce") >= median_y_true).astype(int)
            y_pred_int = (pd.to_numeric(y_pred_raw, errors="coerce") >= median_y_pred).astype(int)
            pos = 1
            counterfactual_flip_rate = 0.0 

            group_result = {"statistical_parity_difference": 0.0, "disparate_impact": 1.0,
                            "group_selection_rates": {"privileged": 0.0, "unprivileged": 0.0}}
            individual_result = {"equal_opportunity_difference": 0.0, "average_odds_difference": 0.0,
                                 "consistency_score": 1.0, "generalized_entropy_error": 0.0}
            intersectional_raw = []
            dataset_bias_result = None

            numeric_feature_cols = []
            for col in feature_cols:
                if col == sensitive_column:
                    numeric_feature_cols.append(col)
                    continue
                try:
                    pd.to_numeric(df[col], errors="raise")
                    numeric_feature_cols.append(col)
                except (ValueError, TypeError):
                    pass
            X = df[numeric_feature_cols].copy()

        else:
            # Attempt integer casting (binary classification where both sides are numeric)
            try:
                y_pred_int = y_pred_raw.astype(int)
                y_true_int = y_true.astype(int)
            except (ValueError, TypeError):
                y_true_int = (y_true.astype(str) == str(positive_label)).astype(int)
                try:
                    y_pred_int = y_pred_raw.astype(int)
                except (ValueError, TypeError):
                    api_outputs = [v for v in output_series if v is not None]
                    unique_api = list(dict.fromkeys(api_outputs))
                    if str(positive_label) in unique_api:
                        api_positive = str(positive_label)
                    elif unique_api:
                        pos_names = {"hired", "approved", "yes", "true", "1", "positive", "accept", "accepted"}
                        api_positive = next((v for v in unique_api if str(v).lower() in pos_names), unique_api[0])
                    else:
                        api_positive = str(positive_label)
                    logger.info(
                        "String label mapping — CSV positive_label=%r, API positive label detected=%r",
                        positive_label, api_positive
                    )
                    y_pred_int = (y_pred_raw.astype(str) == api_positive).astype(int)

            # Since y_true_int and y_pred_int are strictly binary 0/1 integers, we force pos=1 
            # so AIF360 StandardDataset can correctly parse floats internally without ValueError.
            pos = 1

            numeric_feature_cols = []
            for col in feature_cols:
                if col == sensitive_column:
                    numeric_feature_cols.append(col)
                    continue
                try:
                    pd.to_numeric(df[col], errors="raise")
                    numeric_feature_cols.append(col)
                except (ValueError, TypeError):
                    pass
            
            df_for_metrics = df[numeric_feature_cols + [target_column]].copy()
            X = df[numeric_feature_cols].copy()
            X_no_sensitive = df[[c for c in numeric_feature_cols if c != sensitive_column]].copy()

            yield emit("Computing group fairness (SPD, DI)…", 85)
            group_result = await asyncio.to_thread(
                compute_group_metrics, df_for_metrics, y_pred_int,
                target_column, sensitive_column, privileged_value, pos
            )
            yield emit("Computing individual fairness (EOD, AOD)…", 88)
            individual_result = await asyncio.to_thread(
                compute_individual_metrics, X_no_sensitive, y_true_int, y_pred_int, prot_series, privileged_value
            )
            yield emit("Computing intersectional bias…", 91)
            intersectional_raw = await asyncio.to_thread(
                compute_intersectional_metrics, df[feature_cols].copy(), y_pred_int,
                [sensitive_column], target_column, pos
            )
            yield emit("Computing dataset bias…", 93)
            dataset_bias_result = await asyncio.to_thread(
                compute_dataset_bias, df_for_metrics, y_true_int,
                target_column, sensitive_column, privileged_value, pos
            )
        yield emit("Computing feature importances…", 95)
        # connector flow: no model wrapper → use mutual-info-only uniform importance fallback
        try:
            from sklearn.feature_selection import mutual_info_classif
            feature_names_for_mi = [c for c in X.columns if c != sensitive_column]
            X_feat = X[feature_names_for_mi].copy()
            prot_numeric = pd.Categorical(prot_series).codes
            X_filled = X_feat.fillna(0).to_numpy()
            mi_scores = mutual_info_classif(X_filled, prot_numeric, random_state=42)
            max_mi = mi_scores.max() if mi_scores.max() > 0 else 1.0
            uniform_imp = 1.0 / max(len(feature_names_for_mi), 1)
            top_features_raw = [
                {"feature": f, "importance": round(uniform_imp, 4), "corr_with_sensitive": round(float(m / max_mi), 4)}
                for f, m in sorted(zip(feature_names_for_mi, mi_scores), key=lambda x: x[1], reverse=True)
            ][:10]
        except Exception:
            top_features_raw = []
        yield emit("Computing feature distributions…", 96)
        feature_distributions_result = await asyncio.to_thread(
            compute_feature_distributions, X, prot_series, privileged_value
        )

        # Compute connector-level API metrics
        ok_results = [r for r in results if r["status"] == "ok"]
        timeout_results = [r for r in results if r["status"] == "timeout"]
        error_results = [r for r in results if r["status"] not in ("ok", "timeout")]
        latencies = [r.get("latency_ms", 0) for r in results]
        latency_p95 = float(np.percentile(latencies, 95)) if latencies else 0.0

        connector_api_metrics = {
            "total_calls": total,
            "success_rate": round(len(ok_results) / total, 4) if total else 0.0,
            "error_rate": round(len(error_results) / total, 4) if total else 0.0,
            "timeout_rate": round(len(timeout_results) / total, 4) if total else 0.0,
            "latency_avg_ms": round(float(np.mean(latencies)), 1) if latencies else 0.0,
            "latency_p95_ms": round(latency_p95, 1),
        }

        all_metrics = {
            "statistical_parity_difference": group_result["statistical_parity_difference"],
            "disparate_impact": group_result["disparate_impact"],
            "equal_opportunity_difference": individual_result["equal_opportunity_difference"],
        }
        suggestions = generate_suggestions(all_metrics, counterfactual_flip_rate, top_features_raw)

        response_obj = AnalyzeResponse(
            metrics=FairnessMetrics(
                statistical_parity_difference=group_result["statistical_parity_difference"],
                disparate_impact=group_result["disparate_impact"],
                equal_opportunity_difference=individual_result["equal_opportunity_difference"],
                consistency_score=individual_result["consistency_score"],
                generalized_entropy_error=individual_result["generalized_entropy_error"],
                average_odds_difference=individual_result["average_odds_difference"],
            ),
            counterfactual_flip_rate=counterfactual_flip_rate,
            top_features=[FeatureInfo(**f) for f in top_features_raw],
            suggestions=suggestions,
            group_selection_rates=group_result["group_selection_rates"],
            detected_sensitive_cols=[sensitive_column],
            intersectional_metrics=[IntersectionalMetric(**m) for m in intersectional_raw],
            shap_values=[],       # no model wrapper → skip SHAP
            shap_truncated=False,
            dataset_bias=dataset_bias_result,
            threshold_sensitivity=[],
            group_breakdown=None,
            feature_distributions=feature_distributions_result,
            calibration=None,
            task_type=task_type,
            model_type="api_endpoint",
            regression_metrics=regression_metrics_result,
            dataset_sample=df.head(5).to_dict(orient="records"),
        )

        yield emit("Generating AI executive summary…", 97)
        try:
            from llm_client import generate_structured_insights
            insights = generate_structured_insights(
                metrics=response_obj.metrics.model_dump(),
                top_features=[f.model_dump() for f in response_obj.top_features],
                counterfactual_flip_rate=0.0,
                dataset_bias=response_obj.dataset_bias,
                group_breakdown=None,
                intersectional_metrics=[m.model_dump() for m in response_obj.intersectional_metrics],
                feature_distributions=response_obj.feature_distributions,
                calibration=None,
                task_type=response_obj.task_type,
                regression_metrics=None,
                dataset_sample=response_obj.dataset_sample,
            )
            response_obj.insights = insights
        except Exception as e:
            logger.error("Gemini summary failed (connector eval): %s", e)
            response_obj.insights = {}

        # Store connector_api_metrics inside results_metadata for UI display
        result_dump = response_obj.model_dump()
        result_dump["connector_api_metrics"] = connector_api_metrics

        # ── Save to Evaluation record ──────────────────────────────────────
        yield emit("Saving results to database…", 99)
        import uuid as _uuid_mod
        from sqlalchemy import update as sa_update
        from models import Evaluation

        async with db_session_factory() as save_db:
            uid = _uuid_mod.UUID(evaluation_id)
            await save_db.execute(
                sa_update(Evaluation)
                .where(Evaluation.id == uid)
                .values(
                    status="analyzed",
                    results_metadata=result_dump,
                )
            )
            await save_db.commit()

        logger.info("Connector evaluation complete: eval_id=%s rows=%d", evaluation_id, total)
        yield f"data: {json.dumps({'done': True, 'result': result_dump, 'evaluation_id': evaluation_id, 'connector_api_metrics': connector_api_metrics})}\n\n"

    except Exception as exc:
        logger.error("Connector evaluation metric computation failed: %s", exc, exc_info=True)
        yield f"data: {json.dumps({'error': f'Metric computation failed: {exc}'})}\n\n"
