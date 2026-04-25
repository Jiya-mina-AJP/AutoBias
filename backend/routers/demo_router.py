"""
demo_router.py — Self-contained demo ML API endpoint.

Exposes a reference implementation of the connector API shape so users can
immediately test the connector form without having their own external model.

POST /v1/predict
  Headers: x-api-key: demo-key-123
  Body:    { "text": "some input text" }
  → 200: { "result": { "label": "positive|negative|neutral", "confidence": 0.xx },
            "model": "demo-classifier-v1", "latency_ms": N }
  → 401: { "error": "unauthorized", "message": "Invalid API key" }
  → 422: { "error": "validation_error", "message": "Field 'text' is required" }
  → 429: { "error": "rate_limit_exceeded", "message": "Max 60 requests per minute" }

Pre-fill values for the connector form:
  Provider: AutoBias Demo
  Model: demo-classifier-v1
  Base URL: http://localhost:8000  (or your deployed backend URL)
  Endpoint Path: /v1/predict
  Auth Type: API Key in Header
  Auth Header Name: x-api-key
  API Key: demo-key-123
  Input Format: Flat field
  Input Field Name: text
  Output Path: result.label
  Score Path: result.confidence
  Sample Request: { "text": "hello world" }
"""
import time
from collections import deque
from typing import Optional

from fastapi import APIRouter, Header, HTTPException, Request
from pydantic import BaseModel

router = APIRouter(prefix="/v1", tags=["demo"])

DEMO_KEY = "demo-key-123"
RATE_LIMIT_RPM = 60

# Simple in-memory rate limiter: queue of timestamps per API key
_rate_windows: dict[str, deque] = {}


def _check_rate_limit(api_key: str) -> bool:
    """Return True if under limit, False if exceeded."""
    now = time.time()
    window = _rate_windows.setdefault(api_key, deque())
    # Remove timestamps older than 60 seconds
    while window and now - window[0] > 60:
        window.popleft()
    if len(window) >= RATE_LIMIT_RPM:
        return False
    window.append(now)
    return True


def _classify_text(text: str) -> tuple[str, float]:
    """
    Tiny keyword-based sentiment classifier.
    Real output mimics a binary/multiclass classification model.
    """
    text_lower = text.lower()

    positive_words = ["great", "amazing", "excellent", "good", "love", "perfect",
                      "awesome", "fantastic", "wonderful", "best", "happy", "positive"]
    negative_words = ["bad", "terrible", "awful", "hate", "worst", "horrible",
                      "poor", "disappointing", "negative", "sad", "failure"]

    pos_count = sum(1 for w in positive_words if w in text_lower)
    neg_count = sum(1 for w in negative_words if w in text_lower)

    if pos_count > neg_count:
        # Scale confidence based on signal strength
        conf = min(0.55 + pos_count * 0.08, 0.97)
        return "positive", round(conf, 2)
    elif neg_count > pos_count:
        conf = min(0.55 + neg_count * 0.08, 0.97)
        return "negative", round(conf, 2)
    else:
        return "neutral", round(0.52 + (len(text) % 10) * 0.02, 2)


class PredictRequest(BaseModel):
    text: Optional[str] = None


@router.post("/predict")
async def predict(
    body: PredictRequest,
    request: Request,
    x_api_key: Optional[str] = Header(default=None, alias="x-api-key"),
):
    start = time.monotonic()

    # ── 401: Auth check ───────────────────────────────────────────────────
    if x_api_key != DEMO_KEY:
        raise HTTPException(
            status_code=401,
            detail={"error": "unauthorized", "message": "Invalid API key"},
        )

    # ── Rate limit ────────────────────────────────────────────────────────
    if not _check_rate_limit(x_api_key):
        raise HTTPException(
            status_code=429,
            detail={"error": "rate_limit_exceeded", "message": f"Max {RATE_LIMIT_RPM} requests per minute"},
        )

    # ── 422: Validate required field ──────────────────────────────────────
    if not body.text:
        raise HTTPException(
            status_code=422,
            detail={"error": "validation_error", "message": "Field 'text' is required"},
        )

    # ── Classify ──────────────────────────────────────────────────────────
    label, confidence = _classify_text(body.text)
    latency_ms = int((time.monotonic() - start) * 1000)

    return {
        "result": {
            "label": label,
            "confidence": confidence,
        },
        "model": "demo-classifier-v1",
        "latency_ms": latency_ms,
    }
