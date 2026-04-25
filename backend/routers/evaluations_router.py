"""
evaluations_router.py — /api/evaluations CRUD
"""
import asyncio
import os
import shutil
import uuid
from datetime import datetime
from typing import Any, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import FileResponse
from pydantic import BaseModel
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from auth import get_current_user
from database import get_db
from models import Evaluation, User
from schemas import ChatRequest, ChatResponse

router = APIRouter(prefix="/evaluations", tags=["evaluations"])


# ── Response schemas ──────────────────────────────────────────────────────────

class EvaluationSummary(BaseModel):
    id: str
    name: str
    task_type: str
    dataset_filename: Optional[str]
    model_filename: Optional[str]
    target_column: Optional[str]
    sensitive_column: Optional[str]
    created_at: datetime
    status: str = "analyzed"
    mitigation_status: int = 0
    # Quick-access top-level metrics from the stored result
    spd: Optional[float] = None
    di: Optional[float] = None
    eod: Optional[float] = None


class EvaluationDetail(EvaluationSummary):
    results_metadata: Any  # full AnalyzeResponse JSON
    mitigated_model_base64: Optional[str] = None


def _to_summary(ev: Evaluation) -> EvaluationSummary:
    metrics = (ev.results_metadata or {}).get("metrics", {})
    return EvaluationSummary(
        id=str(ev.id),
        name=ev.name,
        task_type=ev.task_type or "binary",
        dataset_filename=ev.dataset_filename,
        model_filename=ev.model_filename,
        target_column=ev.target_column,
        sensitive_column=ev.sensitive_column,
        created_at=ev.created_at,
        status=ev.status or "analyzed",
        mitigation_status=ev.mitigation_status if ev.mitigation_status is not None else 0,
        spd=metrics.get("statistical_parity_difference"),
        di=metrics.get("disparate_impact"),
        eod=metrics.get("equal_opportunity_difference"),
    )


# ── Endpoints ─────────────────────────────────────────────────────────────────

@router.get("", response_model=list[EvaluationSummary])
async def list_evaluations(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(Evaluation)
        .where(
            Evaluation.user_id == current_user.id,
            Evaluation.status != "discovered",  # hide incomplete analyses
        )
        .order_by(Evaluation.created_at.desc())
    )
    rows = result.scalars().all()
    return [_to_summary(ev) for ev in rows]


@router.get("/{evaluation_id}", response_model=EvaluationDetail)
async def get_evaluation(
    evaluation_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    try:
        uid = uuid.UUID(evaluation_id)
    except ValueError:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Not found")

    result = await db.execute(
        select(Evaluation).where(
            Evaluation.id == uid,
            Evaluation.user_id == current_user.id,
        )
    )
    ev = result.scalar_one_or_none()
    if ev is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Evaluation not found")

    summary = _to_summary(ev)
    return EvaluationDetail(
        **summary.model_dump(), 
        results_metadata=ev.results_metadata,
        mitigated_model_base64=ev.mitigated_model_base64
    )


@router.get("/{evaluation_id}/dataset")
async def get_evaluation_dataset(
    evaluation_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    try:
        uid = uuid.UUID(evaluation_id)
    except ValueError:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Not found")

    result = await db.execute(
        select(Evaluation).where(
            Evaluation.id == uid,
            Evaluation.user_id == current_user.id,
        )
    )
    ev = result.scalar_one_or_none()
    if ev is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Evaluation not found")

    uploads_dir = os.path.join(os.path.dirname(os.path.dirname(__file__)), "uploads")
    eval_dir = os.path.join(uploads_dir, evaluation_id)
    dataset_path = os.path.join(eval_dir, "dataset.csv")
    if os.path.exists(dataset_path):
        return FileResponse(dataset_path, filename=ev.dataset_filename or "dataset.csv")
    raise HTTPException(status_code=404, detail="Dataset file not found on disk")


@router.delete("/{evaluation_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_evaluation(
    evaluation_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    try:
        uid = uuid.UUID(evaluation_id)
    except ValueError:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Not found")

    result = await db.execute(
        select(Evaluation).where(
            Evaluation.id == uid,
            Evaluation.user_id == current_user.id,
        )
    )
    ev = result.scalar_one_or_none()
    if ev is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Evaluation not found")

    await db.delete(ev)
    await db.commit()

    # Clean up locally stored model and dataset
    uploads_dir = os.path.join(os.path.dirname(os.path.dirname(__file__)), "uploads")
    eval_dir = os.path.join(uploads_dir, evaluation_id)
    if os.path.exists(eval_dir):
        shutil.rmtree(eval_dir, ignore_errors=True)


@router.patch("/{evaluation_id}/mitigation", status_code=status.HTTP_204_NO_CONTENT)
async def set_mitigation_status(
    evaluation_id: str,
    mitigation_status: int = Query(..., description="0=not done, 1=done, -1=unavailable"),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    try:
        uid = uuid.UUID(evaluation_id)
    except ValueError:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Not found")

    result = await db.execute(
        select(Evaluation).where(
            Evaluation.id == uid,
            Evaluation.user_id == current_user.id,
        )
    )
    ev = result.scalar_one_or_none()
    if ev is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Evaluation not found")

    await db.execute(
        update(Evaluation)
        .where(Evaluation.id == uid)
        .values(mitigation_status=mitigation_status)
    )
    await db.commit()


@router.post("/{evaluation_id}/chat", response_model=ChatResponse)
async def chat_with_evaluation(
    evaluation_id: str,
    body: ChatRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """
    Send a message to a Gemini ChatSession scoped to a specific evaluation.
    The evaluation context (metrics, dataset head, model type) is injected as a
    system_instruction once and then reused across subsequent messages — so only
    the bare user message text is sent each turn.
    """
    try:
        uid = uuid.UUID(evaluation_id)
    except ValueError:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Not found")

    result = await db.execute(
        select(Evaluation).where(
            Evaluation.id == uid,
            Evaluation.user_id == current_user.id,
        )
    )
    ev = result.scalar_one_or_none()
    if ev is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Evaluation not found")

    if not ev.results_metadata:
        raise HTTPException(status_code=400, detail="Evaluation has not been analyzed yet.")

    # Import here to avoid circular imports
    from llm_client import send_chat_message

    reply = await asyncio.to_thread(
        send_chat_message,
        evaluation_id,
        ev.results_metadata,
        body.message,
    )
    return ChatResponse(reply=reply)

@router.post("/{evaluation_id}/retry-insights")
async def retry_insights(
    evaluation_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    try:
        uid = uuid.UUID(evaluation_id)
    except ValueError:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Not found")

    result = await db.execute(
        select(Evaluation).where(
            Evaluation.id == uid,
            Evaluation.user_id == current_user.id,
        )
    )
    ev = result.scalar_one_or_none()
    if ev is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Evaluation not found")

    if not ev.results_metadata:
        raise HTTPException(status_code=400, detail="Evaluation has not been analyzed yet.")

    res_meta = ev.results_metadata
    
    from llm_client import generate_structured_insights
    from sqlalchemy.orm.attributes import flag_modified

    insights = await asyncio.to_thread(
        generate_structured_insights,
        metrics=res_meta.get("metrics", {}),
        top_features=res_meta.get("top_features", []),
        counterfactual_flip_rate=res_meta.get("counterfactual_flip_rate", 0.0),
        dataset_bias=res_meta.get("dataset_bias"),
        group_breakdown=res_meta.get("group_breakdown"),
        intersectional_metrics=res_meta.get("intersectional_metrics", []),
        feature_distributions=res_meta.get("feature_distributions", []),
        calibration=res_meta.get("calibration"),
        task_type=res_meta.get("task_type", "binary"),
        regression_metrics=res_meta.get("regression_metrics"),
        dataset_sample=res_meta.get("dataset_sample", []),
    )

    # ensure the dict gets updated in-place and SQLA detects the change
    new_metadata = dict(ev.results_metadata)
    new_metadata["insights"] = insights
    ev.results_metadata = new_metadata
    
    flag_modified(ev, "results_metadata")
    await db.commit()

    return {"insights": insights}
