import json
import os
import re

from dotenv import load_dotenv
from google import genai

load_dotenv()

# ---------------------------------------------------------------------------
# In-memory chat sessions: { evaluation_id: ChatSession }
# Sessions persist as long as the FastAPI process is running.
# The evaluation context (metrics, dataset head, model type) is injected ONCE
# as a system_instruction when the session is first created, so it never
# bloats the per-message payload.
# ---------------------------------------------------------------------------
_chat_sessions: dict = {}

# ---------------------------------------------------------------------------
# JSON schemas — one per task type
# Gemini is asked to return EXACTLY this structure, filled in with values
# from the audit data and 1–2 sentence plain-English explanations.
# ---------------------------------------------------------------------------

BINARY_SCHEMA = {
    "disparate_impact": {
        "value": None,
        "explanation": ""
    },
    "statistical_parity_difference": {
        "value": None,
        "explanation": ""
    },
    "equal_opportunity_difference": {
        "value": None,
        "explanation": ""
    },
    "average_odds_difference": {
        "value": None,
        "explanation": ""
    },
    "consistency_score": {
        "value": None,
        "explanation": ""
    },
    "generalized_entropy_error": {
        "value": None,
        "explanation": ""
    },
    "counterfactual_flip_rate": {
        "value": None,
        "explanation": ""
    },
    "dataset_bias_vs_model_bias": {
        "explanation": ""
    },
    "worst_intersectional_subgroup": {
        "subgroup": "",
        "explanation": ""
    },
    "top_proxy_features": {
        "features": [],
        "explanation": ""
    },
    "feature_distribution_shifts": {
        "features": [],
        "explanation": ""
    },
    "calibration_gap": {
        "value": None,
        "explanation": ""
    },
    "overall_risk": "HIGH",
    "overall_assessment": ""
}

MULTICLASS_SCHEMA = {
    "disparate_impact": {
        "value": None,
        "explanation": ""
    },
    "statistical_parity_difference": {
        "value": None,
        "explanation": ""
    },
    "equal_opportunity_difference": {
        "value": None,
        "explanation": ""
    },
    "counterfactual_flip_rate": {
        "value": None,
        "explanation": ""
    },
    "worst_intersectional_subgroup": {
        "subgroup": "",
        "explanation": ""
    },
    "top_proxy_features": {
        "features": [],
        "explanation": ""
    },
    "feature_distribution_shifts": {
        "features": [],
        "explanation": ""
    },
    "overall_risk": "HIGH",
    "overall_assessment": ""
}

REGRESSION_SCHEMA = {
    "mean_prediction_difference": {
        "value": None,
        "explanation": ""
    },
    "mae_difference": {
        "value": None,
        "explanation": ""
    },
    "mse_difference": {
        "value": None,
        "explanation": ""
    },
    "ks_statistic_predictions": {
        "value": None,
        "explanation": ""
    },
    "counterfactual_delta": {
        "value": None,
        "explanation": ""
    },
    "top_proxy_features": {
        "features": [],
        "explanation": ""
    },
    "feature_distribution_shifts": {
        "features": [],
        "explanation": ""
    },
    "overall_risk": "HIGH",
    "overall_assessment": ""
}

SCHEMA_BY_TASK = {
    "binary": BINARY_SCHEMA,
    "multiclass": MULTICLASS_SCHEMA,
    "regression": REGRESSION_SCHEMA,
}

SYSTEM_PROMPT = """You are an expert AI fairness auditor. Your job is to analyze machine learning model bias audit data and produce structured, plain-English explanations for each computed metric.

You MUST respond with ONLY a valid JSON object — no markdown fences, no prose, no additional text. The JSON must exactly match the schema structure you are given, with:
- All "value" fields filled in with the actual numeric values from the audit data (as numbers, not strings)
- All "explanation" fields filled with 1–2 clear sentences for a non-technical stakeholder (HR director, compliance officer, or product manager) — explain what the number means in practice and whether it is a concern
- "overall_risk" must be exactly one of: "HIGH", "MEDIUM", or "LOW"
- "overall_assessment" is a 2–3 sentence summary of the most important finding and the single most urgent recommended action
- "features" arrays should list the actual feature names from the audit data
- "subgroup" fields should use the actual subgroup name from the audit data

Do not invent numbers. Use only what is provided in the audit data."""


def _extract_json(text: str) -> dict:
    """Extract JSON from Gemini response, stripping markdown fences if present."""
    # Strip ```json ... ``` or ``` ... ``` wrappers
    text = text.strip()
    text = re.sub(r"^```(?:json)?\s*", "", text)
    text = re.sub(r"\s*```$", "", text)
    return json.loads(text.strip())


def generate_structured_insights(
    metrics: dict,
    top_features: list[dict],
    counterfactual_flip_rate: float = 0.0,
    dataset_bias: dict | None = None,
    group_breakdown: dict | None = None,
    intersectional_metrics: list = [],
    feature_distributions: list = [],
    calibration: dict | None = None,
    task_type: str = "binary",
    regression_metrics: dict | None = None,
    dataset_sample: list[dict] = [],
) -> dict:
    """
    Calls Gemini to produce a structured JSON of per-metric plain-English explanations.
    Returns a dict matching the schema for the given task_type.
    On any error, returns a fallback dict with empty explanations.
    """
    api_key = os.environ.get("GEMINI_API_KEY")
    if not api_key:
        return {"error": "GEMINI_API_KEY not configured", "overall_risk": "UNKNOWN", "overall_assessment": "API key missing."}

    client = genai.Client(api_key=api_key)

    schema = SCHEMA_BY_TASK.get(task_type, BINARY_SCHEMA)

    # Build calibration gap
    calibration_gap = None
    if calibration:
        priv_ece = calibration.get("privileged", {}).get("ece")
        unpriv_ece = calibration.get("unprivileged", {}).get("ece")
        if priv_ece is not None and unpriv_ece is not None:
            calibration_gap = round(abs(priv_ece - unpriv_ece), 4)

    worst_subgroup = intersectional_metrics[0] if intersectional_metrics else None
    group_disparity = group_breakdown.get("difference") if group_breakdown else None

    audit_data = {
        "task_type": task_type,
        "fairness_metrics": metrics,
        "counterfactual_flip_rate": counterfactual_flip_rate,
        "dataset_bias_vs_model_bias": dataset_bias,
        "worst_intersectional_subgroup": worst_subgroup,
        "per_group_metric_disparity": group_disparity,
        "calibration_ece_gap_between_groups": calibration_gap,
        "top_proxy_features": top_features[:5],
        "feature_distributions": feature_distributions[:5],
        "regression_metrics": regression_metrics,
    }

    if dataset_sample:
        audit_data["dataset_sample_rows"] = dataset_sample

    user_prompt = f"""Audit data for a {task_type} model:

{json.dumps(audit_data, indent=2)}

Return a JSON object that EXACTLY matches this schema structure (fill in all values and explanations):

{json.dumps(schema, indent=2)}"""

    try:
        response = client.models.generate_content(
            model="gemini-2.5-flash",
            contents=user_prompt,
            config=genai.types.GenerateContentConfig(
                system_instruction=SYSTEM_PROMPT,
                temperature=0.1,
            ),
        )
        return _extract_json(response.text)
    except json.JSONDecodeError:
        # Return raw text under a fallback key so frontend can still display something
        return {
            "overall_risk": "UNKNOWN",
            "overall_assessment": response.text[:500] if response.text else "Failed to parse Gemini response.",
            "_parse_error": True,
        }
    except Exception as e:
        return {
            "overall_risk": "UNKNOWN",
            "overall_assessment": f"Error communicating with Gemini API: {e}",
        }


def send_chat_message(evaluation_id: str, evaluation_data: dict, message: str) -> str:
    """
    Send a user message in a chat session tied to an evaluation.

    On first call for a given evaluation_id, a ChatSession is created with a
    system_instruction that embeds all evaluation context (dataset sample, model
    type, bias metrics).  On subsequent calls the existing session is reused —
    the SDK automatically bundles the accumulated history into every API request,
    so we only ever send the bare new user message.

    Returns the model's plain-text reply, or an error string on failure.
    """
    api_key = os.environ.get("GEMINI_API_KEY")
    if not api_key:
        return "Error: GEMINI_API_KEY is not configured on the server."

    client = genai.Client(api_key=api_key)

    if evaluation_id not in _chat_sessions:
        # ── Build the system instruction from evaluation context ──────────
        task_type = evaluation_data.get("task_type", "binary")
        model_type = evaluation_data.get("model_type", "unknown")
        dataset_sample = evaluation_data.get("dataset_sample", [])
        metrics = evaluation_data.get("metrics", {})
        top_features = evaluation_data.get("top_features", [])
        regression_metrics = evaluation_data.get("regression_metrics")
        intersectional_metrics = evaluation_data.get("intersectional_metrics", [])
        counterfactual_flip_rate = evaluation_data.get("counterfactual_flip_rate", 0.0)

        context_blob = json.dumps({
            "task_type": task_type,
            "model_type": model_type,
            "dataset_head_5_rows": dataset_sample,
            "fairness_metrics": metrics,
            "top_proxy_features": top_features[:5],
            "counterfactual_flip_rate": counterfactual_flip_rate,
            "intersectional_metrics": intersectional_metrics[:5],
            "regression_metrics": regression_metrics,
        }, indent=2)

        system_instruction = (
            "You are an expert AI fairness auditor assistant embedded inside a bias analysis tool. "
            "The user has just completed a bias evaluation on their ML model and you have been given the full results below.\n\n"
            "=== EVALUATION CONTEXT ===\n"
            f"{context_blob}\n"
            "=========================\n\n"
            "Rules:\n"
            "1. Use the evaluation context above to accurately and specifically answer questions about this model's bias.\n"
            "2. You have full memory of this conversation — you CAN and SHOULD recall what the user said earlier in this chat. "
            "If asked about a previous message or earlier part of the conversation, look back through the conversation history and answer accurately.\n"
            "3. Speak clearly and concisely. The user may not be a data scientist, so interpret numbers in plain English rather than just repeating them.\n"
            "4. Only decline to answer if the question is completely unrelated to ML, fairness, bias, or this specific evaluation (e.g. asking you to write poems or do math homework).\n"
            "5. Never say you 'cannot recall' or 'don't have memory' — you DO have the full conversation history available to you."
        )

        chat = client.chats.create(
            model="gemini-2.5-flash",
            config=genai.types.GenerateContentConfig(
                system_instruction=system_instruction,
                temperature=0.4,
            ),
        )
        _chat_sessions[evaluation_id] = chat

    chat = _chat_sessions[evaluation_id]

    import time
    for attempt in range(3):
        try:
            response = chat.send_message(message)
            return response.text
        except Exception as e:
            error_str = str(e)
            if "503" in error_str or "UNAVAILABLE" in error_str or "429" in error_str or "Too Many Requests" in error_str:
                if attempt < 2:
                    time.sleep(1.5 * (2 ** attempt))
                    continue
            return f"Error communicating with Gemini: {e}"
