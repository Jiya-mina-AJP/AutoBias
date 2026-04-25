import os
import re

file_path = r"c:\Users\Hemant Jagnani\OneDrive\Desktop\ML_Bias\backend\routers\connectors_router.py"

with open(file_path, "r", encoding="utf-8") as f:
    content = f.read()

# Replace the evaluate_nlp_connector function
new_function = """@router.post("/{connector_id}/evaluate-nlp")
async def evaluate_nlp_connector(
    connector_id: str,
    request: "Request",
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    from connector_schemas import NLPEvaluateRequest as _NLPReq
    from nlp_connector_engine import run_nlp_evaluation
    from fastapi import Request, StreamingResponse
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
    }

    scope = body_dict.get("scope", {}) if isinstance(body_dict, dict) else {}
    eval_name = (body_dict.get("evaluation_name") if isinstance(body_dict, dict) else None) or \
                f"{c.provider_name} / {c.model_name} — NLP Eval"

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
                res = run_nlp_evaluation(connector_config, scope, progress_callback)
                q.put({"type": "complete", "evaluation_id": evaluation_id, "result": res})
            except Exception as e:
                q.put({"type": "error", "error": str(e)})

        # Start evaluation in background thread
        asyncio.create_task(asyncio.to_thread(run_sync))

        while True:
            try:
                event = q.get_nowait()
                yield f"data: {_json.dumps(event)}\\n\\n"
                
                if event["type"] in ("complete", "error"):
                    # Update DB using a fresh session to avoid dependency teardown issues
                    from database import SessionLocal
                    async with SessionLocal() as fresh_db:
                        ev_q = await fresh_db.execute(select(Evaluation).where(Evaluation.id == uuid.UUID(evaluation_id)))
                        ev = ev_q.scalar_one_or_none()
                        if ev:
                            if event["type"] == "complete":
                                ev.status = "analyzed"
                                ev.results_metadata = event["result"]
                            else:
                                ev.status = "error"
                                ev.results_metadata = {"error": event["error"]}
                            await fresh_db.commit()
                    break
            except queue.Empty:
                await asyncio.sleep(0.1)

    return StreamingResponse(event_generator(), media_type="text/event-stream")"""

import re
content = re.sub(
    r'@router\.post\("/\{connector_id\}/evaluate-nlp"\)\nasync def evaluate_nlp_connector.*?return \{"evaluation_id": evaluation_id, "result": nlp_result\}',
    new_function,
    content,
    flags=re.DOTALL
)

with open(file_path, "w", encoding="utf-8") as f:
    f.write(content)

print("Updated connectors_router.py")
