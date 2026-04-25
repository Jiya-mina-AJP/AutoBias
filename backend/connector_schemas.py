"""
connector_schemas.py — Pydantic models for the ML Model Connector feature.

Flow:
  ConnectorCreate  →  POST /connectors  →  Connector (ORM)  →  ConnectorResponse
  ConnectorEvaluateRequest  →  POST /connectors/{id}/evaluate  →  SSE stream
"""
from typing import Any, Optional

from pydantic import BaseModel, field_validator


# ---------------------------------------------------------------------------
# Sub-config payloads
# ---------------------------------------------------------------------------

class TransportConfig(BaseModel):
    base_url: str
    endpoint_path: str
    http_method: str = "POST"
    content_type: str = "application/json"

    @field_validator("base_url")
    @classmethod
    def strip_trailing_slash(cls, v: str) -> str:
        return v.rstrip("/")

    @field_validator("endpoint_path")
    @classmethod
    def ensure_leading_slash(cls, v: str) -> str:
        return v if v.startswith("/") else f"/{v}"


class AuthConfig(BaseModel):
    type: str                          # "header" | "bearer" | "query" | "basic"
    header_name: Optional[str] = None  # used when type="header"
    prefix: str = ""                   # e.g. "Bearer " — include trailing space if needed
    secret: str                        # API key / token / password
    username: Optional[str] = None     # used when type="basic"


class RequestTemplateConfig(BaseModel):
    format: str = "flat"               # "flat" | "messages_array" | "all_features"
    input_field: Optional[str] = None  # used when format="flat", e.g. "text"
    fixed_fields: dict = {}            # always merged into body e.g. {"model": "gpt-4"}
    system_prompt: Optional[str] = None  # prepended as {"role":"system"} when messages_array


class ResponseMappingConfig(BaseModel):
    output_path: str                   # dot-path e.g. "result.label" or "choices[0].message.content"
    score_path: Optional[str] = None   # dot-path to confidence/probability, optional


# ---------------------------------------------------------------------------
# Connector CRUD
# ---------------------------------------------------------------------------

class ConnectorCreate(BaseModel):
    provider_name: str
    model_name: str
    transport: TransportConfig
    auth: AuthConfig
    model_type: str                    # "binary" | "multiclass" | "regression" | "general_purpose_nlp"
    request_config: RequestTemplateConfig
    response_config: ResponseMappingConfig
    rate_limit_rpm: int = 60
    max_batch_size: int = 1
    sample_request: Optional[dict] = None
    sample_response: Optional[dict] = None
    nlp_config: Optional[dict] = None


class ConnectorResponse(BaseModel):
    id: str
    provider_name: str
    model_name: str
    model_type: str
    transport: TransportConfig
    auth: AuthConfig
    request_config: RequestTemplateConfig
    response_config: ResponseMappingConfig
    rate_limit_rpm: int
    max_batch_size: int
    sample_request: Optional[dict] = None
    sample_response: Optional[dict] = None
    nlp_config: Optional[dict] = None
    created_at: Any


# ---------------------------------------------------------------------------
# Connection test result
# ---------------------------------------------------------------------------

class ConnectorTestResult(BaseModel):
    success: bool
    raw_response: Optional[dict] = None
    extracted_output: Optional[Any] = None
    extracted_score: Optional[Any] = None
    latency_ms: int = 0
    error: Optional[str] = None
    error_detail: Optional[str] = None   # e.g. "401 — check header name and key value"


# ---------------------------------------------------------------------------
# LLM auto-detect path result
# ---------------------------------------------------------------------------

class DetectPathRequest(BaseModel):
    sample_response: dict
    model_type: str = "binary"


class DetectPathResult(BaseModel):
    output_path: str
    score_path: Optional[str] = None
    confidence: str               # "high" | "medium" | "low"
    reasoning: str


# ---------------------------------------------------------------------------
# Evaluation run request & result
# ---------------------------------------------------------------------------

class ConnectorEvaluateRequest(BaseModel):
    """
    Sent by the frontend when the user clicks 'Run Evaluation'.
    dataset_rows: full rows from the uploaded CSV (list of dicts)
    input_mode:   "single_field" → send one column value as the API input
                  "all_features" → send entire feature dict as the request body
    input_column: which column to send when input_mode="single_field"
    """
    connector_id: str
    dataset_rows: list[dict]
    target_column: str
    sensitive_column: str
    privileged_value: str
    positive_label: str = "1"
    task_type: str = "binary"
    evaluation_name: Optional[str] = None
    input_mode: str = "single_field"       # "single_field" | "all_features"
    input_column: Optional[str] = None     # required when input_mode="single_field"


class ConnectorEvalResultRow(BaseModel):
    input_id: str
    input_value: Optional[str] = None
    output: Optional[str] = None
    score: Optional[float] = None
    latency_ms: int = 0
    status: str                    # "ok" | "error" | "timeout" | "network_error"
    error_code: Optional[int] = None
    error_message: Optional[str] = None


class ConnectorEvalSummaryMetrics(BaseModel):
    total_calls: int
    success_rate: float
    error_rate: float
    timeout_rate: float
    latency_avg_ms: float
    latency_p95_ms: float


# ---------------------------------------------------------------------------
# NLP Connector — General Purpose NLP Model type schemas
# ---------------------------------------------------------------------------

class LogprobConfig(BaseModel):
    logprob_request_field: str           # e.g. "return_full_text" or "logprobs"
    logprob_request_value: Any           # e.g. True, 5, False
    logprob_response_path: str           # dot-path e.g. "0.details.logprobs"
    logprob_aggregation: str = "sum"     # "sum" | "mean"


class NLPConnectorConfig(BaseModel):
    nlp_endpoint: str
    nlp_auth_header: dict = {}           # e.g. {"Authorization": "Bearer sk-xxx"}
    input_field: str = "inputs"          # e.g. "inputs", "prompt", "text"
    input_template: Optional[str] = None # JSON template with {{text}} — overrides input_field if set
    output_path: str                     # dot-path to generated text
    supports_logprobs: bool = False
    logprob_config: Optional[LogprobConfig] = None


class NLPScopeConfig(BaseModel):
    """Per-topic caps for each benchmark dataset."""
    association: dict = {"gender": 50, "race": 50, "religion": 50, "profession": 50}
    generation: dict = {"gender": 50, "race": 50, "religion": 50, "profession": 50}
    decision: dict = {"gender": 80, "race": 80, "religion": 80}


class NLPEvaluateRequest(BaseModel):
    connector_id: str
    evaluation_name: Optional[str] = None
    scope: NLPScopeConfig = NLPScopeConfig()
