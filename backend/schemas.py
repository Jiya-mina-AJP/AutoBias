from typing import Any, Optional

from pydantic import BaseModel


class FairnessMetrics(BaseModel):
    statistical_parity_difference: float
    disparate_impact: float
    equal_opportunity_difference: float
    consistency_score: float
    generalized_entropy_error: float
    average_odds_difference: float = 0.0


class FeatureInfo(BaseModel):
    feature: str
    importance: float
    corr_with_sensitive: float


class IntersectionalMetric(BaseModel):
    subgroup: str
    selection_rate: float
    complement_rate: float
    disparate_impact: Optional[float]
    statistical_parity_difference: float
    size: int


class AnalyzeResponse(BaseModel):
    metrics: FairnessMetrics
    counterfactual_flip_rate: float
    top_features: list[FeatureInfo]
    suggestions: list[str]
    group_selection_rates: dict[str, float]
    # ----- Phase 1 additions -----
    detected_sensitive_cols: list[str]
    intersectional_metrics: list[IntersectionalMetric]
    shap_values: list[dict]          # [{feature: shap_float}, …] – one dict per row
    shap_truncated: bool             # True when dataset was sampled for SHAP speed
    # ----- Phase 2 additions -----
    dataset_bias: Optional[dict] = None
    threshold_sensitivity: list[dict] = []
    group_breakdown: Optional[dict] = None
    feature_distributions: list[dict] = []
    calibration: Optional[dict] = None
    # ----- Model support expansion -----
    task_type: str = "binary"
    model_type: str = "classic"
    regression_metrics: Optional[dict] = None
    # ----- Dataset context -----
    dataset_sample: list[dict] = []  # first 5 rows for Gemini context
    insights: Optional[dict] = None


class MitigateResponse(BaseModel):
    before_metrics: FairnessMetrics
    after_metrics: FairnessMetrics
    mitigated_model_base64: str


class SummaryRequest(BaseModel):
    metrics: FairnessMetrics
    top_features: list[FeatureInfo]
    counterfactual_flip_rate: float = 0.0
    dataset_bias: Optional[dict] = None
    group_breakdown: Optional[dict] = None
    intersectional_metrics: list = []
    feature_distributions: list = []
    calibration: Optional[dict] = None
    task_type: str = "binary"
    regression_metrics: Optional[dict] = None
    dataset_sample: list[dict] = []  # first 5 rows for context


class SummaryResponse(BaseModel):
    insights: dict  # structured per-metric explanations


class ChatRequest(BaseModel):
    message: str


class ChatResponse(BaseModel):
    reply: str
