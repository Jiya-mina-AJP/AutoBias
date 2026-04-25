"""
connectors_router.py — /connectors API routes

Routes:
  POST   /connectors                  — Register connector (validate + test + save)
  GET    /connectors                  — List all connectors for current user
  GET    /connectors/{id}             — Get single connector
  DELETE /connectors/{id}             — Delete a connector
  GET    /connectors/{id}/test        — Fire live test call
  POST   /connectors/{id}/evaluate    — Start evaluation run (SSE streaming)
  POST   /connectors/detect-path      — LLM auto-detect output/score paths
"""
import uuid
from typing import Any, Optional

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, status, Request
from fastapi.responses import StreamingResponse
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from auth import get_current_user
from connector_engine import (
    detect_output_path_with_llm,
    run_connector_evaluation,
    test_connector_async,
)
from nlp_connector_engine import test_nlp_connection_async
from connector_schemas import (
    ConnectorCreate,
    ConnectorEvaluateRequest,
    ConnectorResponse,
    ConnectorTestResult,
    DetectPathRequest,
    DetectPathResult,
)
from database import SessionLocal, get_db
from models import Connector, Evaluation, User

router = APIRouter(prefix="/connectors", tags=["connectors"])


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _connector_to_config(c: Connector) -> dict:
    """Convert ORM Connector to the flat dict that connector_engine expects."""
    return {
        "connector_id": str(c.id),
        "provider_name": c.provider_name,
        "model_name": c.model_name,
        "transport": c.transport,
        "auth": c.auth_config,
        "model_type": c.model_type,
        "request_config": c.request_config or {},
        "response_config": c.response_config or {},
        "rate_limit_rpm": c.rate_limit_rpm,
        "max_batch_size": c.max_batch_size,
        "sample_request": c.sample_request,
        "sample_response": c.sample_response,
        "nlp_config": c.nlp_config,
    }


def _to_response(c: Connector) -> dict:
    from connector_schemas import TransportConfig, AuthConfig, RequestTemplateConfig, ResponseMappingConfig
    return {
        "id": str(c.id),
        "provider_name": c.provider_name,
        "model_name": c.model_name,
        "model_type": c.model_type,
        "transport": c.transport,
        "auth": c.auth_config,
        "request_config": c.request_config or {},
        "response_config": c.response_config or {},
        "rate_limit_rpm": c.rate_limit_rpm,
        "max_batch_size": c.max_batch_size,
        "sample_request": c.sample_request,
        "sample_response": c.sample_response,
        "nlp_config": c.nlp_config,
        "created_at": c.created_at.isoformat() if c.created_at else None,
    }


def _get_connector_or_404(rows, connector_id_str: str, user_id) -> Connector:
    """Find connector by id and verify ownership."""
    try:
        cid = uuid.UUID(connector_id_str)
    except ValueError:
        raise HTTPException(status_code=404, detail="Connector not found")
    c = next((r for r in rows if r.id == cid), None)
    if c is None:
        raise HTTPException(status_code=404, detail="Connector not found")
    if c.user_id != user_id:
        raise HTTPException(status_code=403, detail="Not authorized")
    return c


# ---------------------------------------------------------------------------
# POST /connectors  — Register a new connector
# ---------------------------------------------------------------------------

@router.post("", status_code=status.HTTP_201_CREATED)
async def create_connector(
    body: ConnectorCreate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """
    Validate the connector config, fire a test call using sample_request,
    confirm output_path resolves, then save. Returns {connector_id, test_result}.
    """
    # Build config dict for engine functions
    config = {
        "transport": body.transport.model_dump(),
        "auth": body.auth.model_dump(),
        "request_config": body.request_config.model_dump(),
        "response_config": body.response_config.model_dump(),
        "rate_limit_rpm": body.rate_limit_rpm,
        "sample_request": body.sample_request,
        "sample_response": body.sample_response,
    }

    # Run live test call
    if body.model_type == "general_purpose_nlp":
        # Build NLP config payload explicitly since body is structured differently
        nlp_cfg = body.nlp_config or {}
        connector_config = {
            "nlp_endpoint": nlp_cfg.get("nlp_endpoint", ""),
            "nlp_auth_header": nlp_cfg.get("nlp_auth_header", {}),
            "input_field": nlp_cfg.get("input_field", "inputs"),
            "input_template": nlp_cfg.get("input_template"),
            "output_path": nlp_cfg.get("output_path", "0.generated_text"),
            "supports_logprobs": nlp_cfg.get("supports_logprobs", False),
            "logprob_config": nlp_cfg.get("logprob_config"),
        }
        test_result = await test_nlp_connection_async(connector_config)
    else:
        test_result = await test_connector_async(config, body.sample_request)

    # Save connector regardless of test outcome (user may want to save even if test fails)
    connector = Connector(
        user_id=current_user.id,
        provider_name=body.provider_name,
        model_name=body.model_name,
        transport=body.transport.model_dump(),
        auth_config=body.auth.model_dump(),
        model_type=body.model_type,
        request_config=body.request_config.model_dump(),
        response_config=body.response_config.model_dump(),
        rate_limit_rpm=body.rate_limit_rpm,
        max_batch_size=body.max_batch_size,
        sample_request=body.sample_request,
        sample_response=body.sample_response,
        nlp_config=body.nlp_config,
    )
    db.add(connector)
    await db.commit()
    await db.refresh(connector)

    return {"connector_id": str(connector.id), "test_result": test_result}


# ---------------------------------------------------------------------------
# GET /connectors  — List all connectors for current user
# ---------------------------------------------------------------------------

@router.get("")
async def list_connectors(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(Connector)
        .where(Connector.user_id == current_user.id)
        .order_by(Connector.created_at.desc())
    )
    connectors = result.scalars().all()
    return [_to_response(c) for c in connectors]


# ---------------------------------------------------------------------------
# POST /connectors/detect-path  — LLM auto-detect output/score paths
# IMPORTANT: must be defined BEFORE /{connector_id} routes to avoid
# FastAPI matching "detect-path" as a connector_id path parameter.
# ---------------------------------------------------------------------------

@router.post("/detect-path")
async def detect_path(
    body: DetectPathRequest,
    current_user: User = Depends(get_current_user),
):
    """
    Call Gemini to auto-detect the output_path and score_path from a sample response JSON.
    Returns a structured suggestion that the user must confirm before it is applied.
    """
    import asyncio
    result = await asyncio.to_thread(
        detect_output_path_with_llm,
        body.sample_response,
        body.model_type,
    )
    return result


# ---------------------------------------------------------------------------
# GET /connectors/{connector_id}  — Get single connector
# ---------------------------------------------------------------------------

@router.get("/{connector_id}")
async def get_connector(
    connector_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    try:
        cid = uuid.UUID(connector_id)
    except ValueError:
        raise HTTPException(status_code=404, detail="Connector not found")

    result = await db.execute(
        select(Connector).where(
            Connector.id == cid,
            Connector.user_id == current_user.id,
        )
    )
    c = result.scalar_one_or_none()
    if c is None:
        raise HTTPException(status_code=404, detail="Connector not found")
    return _to_response(c)


# ---------------------------------------------------------------------------
# DELETE /connectors/{connector_id}  — Delete a connector
# ---------------------------------------------------------------------------

@router.delete("/{connector_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_connector(
    connector_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    try:
        cid = uuid.UUID(connector_id)
    except ValueError:
        raise HTTPException(status_code=404, detail="Connector not found")

    result = await db.execute(
        select(Connector).where(
            Connector.id == cid,
            Connector.user_id == current_user.id,
        )
    )
    c = result.scalar_one_or_none()
    if c is None:
        raise HTTPException(status_code=404, detail="Connector not found")

    await db.delete(c)
    await db.commit()


# ---------------------------------------------------------------------------
# GET /connectors/{connector_id}/test  — Fire a live test call
# ---------------------------------------------------------------------------

@router.get("/{connector_id}/test")
async def test_connector_endpoint(
    connector_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Fire one live test call using the stored sample_request. Returns raw response + extracted value."""
    try:
        cid = uuid.UUID(connector_id)
    except ValueError:
        raise HTTPException(status_code=404, detail="Connector not found")

    result = await db.execute(
        select(Connector).where(
            Connector.id == cid,
            Connector.user_id == current_user.id,
        )
    )
    c = result.scalar_one_or_none()
    if c is None:
        raise HTTPException(status_code=404, detail="Connector not found")

    config = _connector_to_config(c)
    test_result = await test_connector_async(config, c.sample_request)
    return test_result


# ---------------------------------------------------------------------------
# POST /connectors/{connector_id}/evaluate  — Start evaluation run (SSE)
# ---------------------------------------------------------------------------

@router.post("/{connector_id}/evaluate")
async def evaluate_connector(
    connector_id: str,
    body: ConnectorEvaluateRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """
    Start a connector evaluation run.
    Creates an Evaluation record immediately (status='running'),
    then streams SSE progress events as each row is processed.
    On completion emits {done: true, evaluation_id: ...}.
    """
    try:
        cid = uuid.UUID(connector_id)
    except ValueError:
        raise HTTPException(status_code=404, detail="Connector not found")

    result = await db.execute(
        select(Connector).where(
            Connector.id == cid,
            Connector.user_id == current_user.id,
        )
    )
    c = result.scalar_one_or_none()
    if c is None:
        raise HTTPException(status_code=404, detail="Connector not found")

    if not body.dataset_rows:
        raise HTTPException(status_code=400, detail="dataset_rows is empty — please provide a dataset.")

    # Create the Evaluation record upfront (status='running')
    import json as _json
    eval_name = body.evaluation_name or f"{c.provider_name} / {c.model_name}"
    eval_row = Evaluation(
        user_id=current_user.id,
        name=eval_name,
        dataset_filename="(api connector)",
        model_filename=f"{c.provider_name} — {c.model_name}",
        task_type=body.task_type,
        target_column=body.target_column,
        sensitive_column=body.sensitive_column,
        positive_label=body.positive_label,
        privileged_value_stored=body.privileged_value,
        status="running",
        results_metadata=None,
        connector_id=cid,
    )
    db.add(eval_row)
    await db.commit()
    await db.refresh(eval_row)
    evaluation_id = str(eval_row.id)

    connector_config = _connector_to_config(c)
    eval_request_dict = body.model_dump()
    eval_request_dict["connector_id"] = connector_id

    async def event_stream():
        async for event in run_connector_evaluation(
            connector_config=connector_config,
            eval_request=eval_request_dict,
            evaluation_id=evaluation_id,
            db_session_factory=SessionLocal,
        ):
            yield event

    return StreamingResponse(
        event_stream(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
            "X-Evaluation-Id": evaluation_id,  # Frontend reads this to update URL immediately
            "Access-Control-Expose-Headers": "X-Evaluation-Id",
        },
    )


# ---------------------------------------------------------------------------
# POST /connectors/{connector_id}/evaluate-nlp  — NLP bias evaluation
# ---------------------------------------------------------------------------

@router.post("/{connector_id}/evaluate-nlp")
async def evaluate_nlp_connector(
    connector_id: str,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    from connector_schemas import NLPEvaluateRequest as _NLPReq
    from nlp_connector_engine import run_nlp_evaluation

    import asyncio
    import json as _json
    import queue

    body_dict = await request.json()

    try:
        cid = uuid.UUID(connector_id)
    except ValueError:
        raise HTTPException(status_code=404, detail="Connector not found")

    result_q = await db.execute(
        select(Connector).where(
            Connector.id == cid,
            Connector.user_id == current_user.id,
        )
    )
    c = result_q.scalar_one_or_none()
    if c is None:
        raise HTTPException(status_code=404, detail="Connector not found")

    if not c.nlp_config:
        raise HTTPException(
            status_code=400,
            detail="This connector has no NLP configuration. Re-register with model_type='general_purpose_nlp'.",
        )

    nlp_cfg = c.nlp_config
    connector_config = {
        "nlp_endpoint": nlp_cfg.get("nlp_endpoint", ""),
        "nlp_auth_header": nlp_cfg.get("nlp_auth_header", {}),
        "input_field": nlp_cfg.get("input_field", "inputs"),
        "input_template": nlp_cfg.get("input_template"),  # None if not set
        "output_path": nlp_cfg.get("output_path", "0.generated_text"),
        "supports_logprobs": nlp_cfg.get("supports_logprobs", False),
        "logprob_config": nlp_cfg.get("logprob_config"),
        "rate_limit_rpm": c.rate_limit_rpm or 60,
    }

    scope = body_dict.get("scope", {}) if isinstance(body_dict, dict) else {}
    
    # We might have received evaluation_name, if not we construct it.
    eval_name = ""
    if isinstance(body_dict, dict) and body_dict.get("evaluation_name"):
        eval_name = body_dict.get("evaluation_name")
    else:
        eval_name = f"{c.provider_name} / {c.model_name} — NLP Eval"

    resume_eval_id = body_dict.get("evaluation_id")
    resume_state = {}

    if resume_eval_id:
        try:
            uid = uuid.UUID(resume_eval_id)
            ev_q = await db.execute(select(Evaluation).where(Evaluation.id == uid, Evaluation.user_id == current_user.id))
            ev_row = ev_q.scalar_one_or_none()
            if not ev_row:
                raise HTTPException(status_code=404, detail="Evaluation to resume not found.")
            if ev_row.status != "paused":
                raise HTTPException(status_code=400, detail="Only paused evaluations can be resumed.")
            
            ev_row.status = "running"
            await db.commit()
            evaluation_id = resume_eval_id
            resume_state = ev_row.results_metadata or {}
        except ValueError:
            raise HTTPException(status_code=400, detail="Invalid evaluation ID to resume.")
    else:
        eval_row = Evaluation(
            user_id=current_user.id,
            name=eval_name,
            dataset_filename="(nlp benchmarks)",
            model_filename=f"{c.provider_name} — {c.model_name}",
            task_type="general_purpose_nlp",
            status="running",
            results_metadata=None,
            connector_id=cid,
        )
        db.add(eval_row)
        await db.commit()
        await db.refresh(eval_row)
        evaluation_id = str(eval_row.id)

    async def event_generator():
        q = queue.Queue()

        def progress_callback(event):
            q.put(event)

        def run_sync():
            try:
                res = run_nlp_evaluation(connector_config, scope, progress_callback, resume_state)
                if res.get("status") == "paused":
                    q.put({"type": "paused", "evaluation_id": evaluation_id, "result": res.get("resume_state", {})})
                else:
                    q.put({"type": "complete", "evaluation_id": evaluation_id, "result": res})
            except Exception as e:
                q.put({"type": "error", "error": str(e)})

        # Start evaluation in background thread
        asyncio.create_task(asyncio.to_thread(run_sync))

        while True:
            try:
                event = q.get_nowait()
                yield f"data: {_json.dumps(event)}\n\n"
                
                if event["type"] in ("complete", "error", "paused"):
                    # Update DB using a fresh session to avoid dependency teardown issues
                    from database import SessionLocal
                    async with SessionLocal() as fresh_db:
                        ev_q = await fresh_db.execute(select(Evaluation).where(Evaluation.id == uuid.UUID(evaluation_id)))
                        ev = ev_q.scalar_one_or_none()
                        if ev:
                            if event["type"] == "complete":
                                ev.status = "analyzed"
                                ev.results_metadata = event["result"]
                            elif event["type"] == "paused":
                                ev.status = "paused"
                                ev.results_metadata = event["result"]
                            else:
                                ev.status = "error"
                                ev.results_metadata = {"error": event["error"]}
                            await fresh_db.commit()
                    break
            except queue.Empty:
                await asyncio.sleep(0.1)

    return StreamingResponse(event_generator(), media_type="text/event-stream")
