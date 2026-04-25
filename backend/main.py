import asyncio
import io
import json
import logging
import os
import warnings
from typing import Optional

from dotenv import load_dotenv
load_dotenv()  # load .env before any os.getenv() calls

import joblib
import numpy as np
import pandas as pd
from fastapi import Depends, FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from sqlalchemy import select, text, update

from auto_discovery import detect_sensitive_columns
from auth import get_current_user
from counterfactual import compute_counterfactual_flip_rate
from database import engine, SessionLocal
from models import Base, Evaluation, User, Connector, ConnectorEvalResult
from regression_metrics import compute_regression_counterfactual_delta, compute_regression_fairness
from fairlearn_metrics import compute_group_breakdown
from fairness_metrics import (
    compute_calibration,
    compute_dataset_bias,
    compute_group_metrics,
    compute_individual_metrics,
    compute_intersectional_metrics,
)
from model_loader import load_model, ONNXWrapper, KerasWrapper, TorchScriptWrapper
from model_wrapper import ModelWrapper
from root_cause import compute_feature_distributions, compute_root_cause
from routers import auth_router, evaluations_router, connectors_router, demo_router
from threshold_analysis import compute_threshold_sensitivity
from schemas import (
    AnalyzeResponse,
    FeatureInfo,
    FairnessMetrics,
    IntersectionalMetric,
    MitigateResponse,
    SummaryRequest,
    SummaryResponse,
)
from mitigation import apply_reweighing_and_retrain
from suggestions import generate_suggestions

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s  %(levelname)-8s  %(message)s",
    datefmt="%H:%M:%S",
)
logger = logging.getLogger("autobias")

# Suppress noisy sklearn cross-version pickle warnings
warnings.filterwarnings("ignore", category=UserWarning, module="sklearn")

app = FastAPI(title="AutoBias API", version="0.2.0")

UPLOADS_DIR = os.path.join(os.path.dirname(__file__), "uploads")
os.makedirs(UPLOADS_DIR, exist_ok=True)

FRONTEND_URL = os.getenv("FRONTEND_URL", "http://localhost:5173")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[FRONTEND_URL, "http://localhost:5173"],
    allow_methods=["POST", "GET", "DELETE", "PATCH", "OPTIONS"],
    allow_headers=["*"],
)

app.include_router(auth_router.router)
app.include_router(evaluations_router.router)
app.include_router(connectors_router.router)
app.include_router(demo_router.router)


@app.on_event("startup")
async def startup():
    # Create all new tables (idempotent — skips tables that already exist)
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    logger.info("Database tables ensured via create_all.")

    # Run each migration statement in its own transaction so one failure
    # (e.g. RENAME on a column that was already renamed) doesn't block later ones.
    migration_stmts = [
        "ALTER TABLE evaluations ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'analyzed'",
        "ALTER TABLE evaluations ADD COLUMN IF NOT EXISTS mitigation_status INTEGER DEFAULT 0",
        "ALTER TABLE evaluations ADD COLUMN IF NOT EXISTS mitigated_model_base64 TEXT",
        "ALTER TABLE evaluations ADD COLUMN IF NOT EXISTS positive_label VARCHAR(255)",
        "ALTER TABLE evaluations RENAME COLUMN analysis_result TO results_metadata",
        "ALTER TABLE evaluations ALTER COLUMN results_metadata TYPE JSONB USING results_metadata::jsonb",
        "ALTER TABLE evaluations ALTER COLUMN results_metadata DROP NOT NULL",
        # Connector feature — must run AFTER create_all so connectors table exists
        "ALTER TABLE evaluations ADD COLUMN IF NOT EXISTS connector_id UUID REFERENCES connectors(id) ON DELETE SET NULL",
    ]
    for stmt in migration_stmts:
        try:
            async with engine.begin() as conn:
                await conn.execute(text(stmt))
        except Exception as mig_err:
            # Swallow expected errors (column already exists, rename on non-existent col, etc.)
            logger.debug("Migration skipped (%s): %s", stmt[:60], mig_err)
    logger.info("Database migrations complete.")


# ---------------------------------------------------------------------------
# SHAP helper
# ---------------------------------------------------------------------------

def _compute_shap_values(
    wrapper,
    X: pd.DataFrame,
    max_rows: int = 2000,
    kernel_background: int = 50,
    pos_class_idx: int = 1,
) -> tuple[list[dict], bool]:
    """
    Compute per-row SHAP values for the positive class (index 1).

    Strategy order (fastest → slowest):
      1. TreeExplainer   – tree-based models (RF, GB, XGB, LGBM …)
      2. LinearExplainer – linear models (LogisticRegression, SVC with linear kernel …)
      3. KernelExplainer – universal fallback (slow; sampled to max_rows)

    Returns:
        (shap_dicts, truncated)
        shap_dicts  – list of {feature: float} dicts, one per row in X
        truncated   – True when the dataset was down-sampled for performance
    """
    try:
        import shap  # local import so server starts without shap installed
    except ImportError:
        logger.warning("shap not installed – returning empty SHAP values")
        return [], False

    feature_names: list[str] = list(X.columns)
    X_np = X.to_numpy()

    truncated = len(X) > max_rows
    if truncated:
        rng = np.random.default_rng(42)
        idx = rng.choice(len(X), size=max_rows, replace=False)
        X_sample = X.iloc[idx].reset_index(drop=True)
        X_np_sample = X_sample.to_numpy()
    else:
        X_sample = X.copy()
        X_np_sample = X_np

    # .model exists on ModelWrapper, KerasWrapper, XGBoostWrapper, TorchScriptWrapper
    # .booster exists on LightGBMWrapper; ONNXWrapper has neither
    raw_model = getattr(wrapper, "model", None) or getattr(wrapper, "booster", None)
    shap_vals = None

    # 1. TreeExplainer
    if raw_model is not None:
        try:
            explainer = shap.TreeExplainer(raw_model)
            sv = explainer.shap_values(X_np_sample)
            # sv may be list-of-arrays (one per class) or a single array
            if isinstance(sv, list):
                shap_vals = sv[pos_class_idx] if pos_class_idx < len(sv) else sv[-1]
            else:
                shap_vals = sv
            logger.info("SHAP: used TreeExplainer")
        except Exception:
            pass

    # 2. LinearExplainer
    if shap_vals is None and raw_model is not None:
        try:
            explainer = shap.LinearExplainer(raw_model, X_np_sample)
            sv = explainer.shap_values(X_np_sample)
            if isinstance(sv, list):
                shap_vals = sv[pos_class_idx] if pos_class_idx < len(sv) else sv[-1]
            else:
                shap_vals = sv
            logger.info("SHAP: used LinearExplainer")
        except Exception:
            pass

    # 3. KernelExplainer (universal fallback — slow, use wrapper.predict_proba
    #    so that batch_size optimisations in KerasWrapper etc. apply)
    if shap_vals is None:
        try:
            # Prefer wrapper.predict_proba (benefits from batch_size=2048 on Keras)
            proba_fn = None
            if wrapper.predict_proba(X_sample.iloc[:1]) is not None:
                proba_fn = lambda x: wrapper.predict_proba(
                    pd.DataFrame(x, columns=feature_names)
                )[:, 1]
            if proba_fn is None:
                proba_fn = lambda x: wrapper.predict(
                    pd.DataFrame(x, columns=feature_names)
                ).astype(float)

            bg_size = min(kernel_background, len(X_np_sample))
            background = shap.kmeans(X_np_sample, bg_size)
            explainer = shap.KernelExplainer(proba_fn, background)
            shap_vals = explainer.shap_values(X_np_sample, silent=True)
            logger.info("SHAP: used KernelExplainer (background=%d, rows=%d)", bg_size, len(X_np_sample))
        except Exception as exc:
            logger.error("SHAP KernelExplainer failed: %s", exc)
            return [], truncated

    # Build list of per-row dicts
    if shap_vals is None or len(shap_vals) == 0:
        return [], truncated

    # Ensure shap_vals is exactly 2D: (n_samples, n_features)
    shap_vals = np.array(shap_vals)
    if len(shap_vals.shape) == 3:
        # typical binary classification tree output array: (samples, features, classes)
        # we take class index 1
        shap_vals = shap_vals[:, :, -1]

    result: list[dict] = []
    for row in shap_vals:
        result.append({f: round(float(v), 6) for f, v in zip(feature_names, row)})

    return result, truncated


# ---------------------------------------------------------------------------
# Endpoints
# ---------------------------------------------------------------------------

@app.get("/status")
async def status():
    return {"status": "ok", "version": "0.2.0"}


# ---------------------------------------------------------------------------
# Detect columns (fast, non-streaming — runs before full analysis)
# ---------------------------------------------------------------------------

@app.post("/detect-columns")
async def detect_columns_endpoint(
    file: UploadFile = File(...),
    model: UploadFile = File(...),
    target_column: Optional[str] = Form(None),
    task_type: str = Form("binary"),
    positive_label: Optional[str] = Form("1"),
    sensitive_column: Optional[str] = Form(None),
    evaluation_name: Optional[str] = Form(None),
    current_user: User = Depends(get_current_user),
):
    file_bytes = await file.read()
    model_bytes = await model.read()

    try:
        df_sample = await asyncio.to_thread(
            lambda: pd.read_csv(io.BytesIO(file_bytes), nrows=500)
        )
    except Exception as e:
        raise HTTPException(400, f"Could not parse CSV: {e}")

    if not target_column:
        raise HTTPException(400, "target_column is required for supervised tasks")
    if target_column not in df_sample.columns:
        raise HTTPException(400, f"target_column '{target_column}' not found")

    csv_columns = [c for c in df_sample.columns]

    try:
        wrapper = await asyncio.to_thread(load_model, model_bytes, model.filename or "model.pkl")
    except Exception as e:
        raise HTTPException(400, f"Could not load model: {e}")

    if sensitive_column and sensitive_column in df_sample.columns:
        detected = [sensitive_column]
    else:
        detected = await asyncio.to_thread(detect_sensitive_columns, df_sample, target_column)
        if target_column:
            detected = [c for c in detected if c != target_column]

    # Auto-detect privileged value from most common value
    priv_val = None
    if detected:
        sc = detected[0]
        if sc in df_sample.columns:
            priv_val = str(df_sample[sc].value_counts().idxmax())

    eval_name = evaluation_name or f"{file.filename} / {model.filename}"
    async with SessionLocal() as db:
        eval_row = Evaluation(
            user_id=current_user.id,
            name=eval_name,
            dataset_filename=file.filename,
            model_filename=model.filename,
            task_type=task_type,
            target_column=target_column,
            sensitive_column=detected[0] if detected else sensitive_column,
            positive_label=positive_label,
            privileged_value_stored=priv_val,
            status="discovered",
            results_metadata=None,
        )
        db.add(eval_row)
        await db.commit()
        await db.refresh(eval_row)
        evaluation_id = str(eval_row.id)

    eval_dir = os.path.join(UPLOADS_DIR, evaluation_id)
    os.makedirs(eval_dir, exist_ok=True)
    with open(os.path.join(eval_dir, "dataset.csv"), "wb") as f:
        f.write(file_bytes)
    with open(os.path.join(eval_dir, "model.pkl"), "wb") as f:
        f.write(model_bytes)

    logger.info("detect-columns: eval_id=%s detected=%s priv=%s", evaluation_id, detected, priv_val)
    return {
        "evaluation_id": evaluation_id,
        "detected_sensitive_cols": detected,
        "csv_columns": csv_columns,
        "privileged_value": priv_val,
    }


@app.post("/analyze")
async def analyze(
    file: Optional[UploadFile] = File(None, description="Dataset CSV"),
    model: Optional[UploadFile] = File(None, description="Model file"),
    target_column: Optional[str] = Form(None),
    sensitive_column: Optional[str] = Form(None),
    privileged_value: Optional[str] = Form(None),
    positive_label: Optional[str] = Form("1"),
    task_type: str = Form("binary"),    # binary | multiclass | regression
    evaluation_name: Optional[str] = Form(None),
    evaluation_id: Optional[str] = Form(None),
    current_user: User = Depends(get_current_user),
):
    # Read uploads upfront — cannot await inside the async generator
    if evaluation_id:
        eval_dir = os.path.join(UPLOADS_DIR, evaluation_id)
        if not file:
            try:
                with open(os.path.join(eval_dir, "dataset.csv"), "rb") as f:
                    file_bytes = f.read()
            except FileNotFoundError:
                raise HTTPException(400, "Dataset file not provided and not found on disk.")
        else:
            file_bytes = await file.read()

        if not model:
            try:
                with open(os.path.join(eval_dir, "model.pkl"), "rb") as f:
                    model_bytes = f.read()
            except FileNotFoundError:
                raise HTTPException(400, "Model file not provided and not found on disk.")
            model_filename = "model.pkl"
        else:
            model_bytes = await model.read()
            model_filename = model.filename or "model.pkl"
    else:
        if not file or not model:
            raise HTTPException(400, "Both file and model must be provided if evaluation_id is missing.")
        file_bytes = await file.read()
        model_bytes = await model.read()
        model_filename = model.filename or "model.pkl"

    async def event_stream():
        # privileged_value may be reassigned inside this generator (auto-detect path).
        # Declare nonlocal so Python doesn't treat it as an uninitialized local.
        nonlocal privileged_value

        def emit(step: int, label: str, pct: float) -> str:
            """Emit an SSE progress event and log it to the terminal."""
            logger.info("[%d/12] %s  (%.0f%%)", step + 1, label, pct)
            return f"data: {json.dumps({'step': step, 'label': label, 'progress': pct})}\n\n"

        def err(msg: str) -> str:
            logger.error("Analysis error: %s", msg)
            return f"data: {json.dumps({'error': msg})}\n\n"

        try:
            # ── 1. Parse CSV & load model ────────────────────────────────
            yield emit(0, "Parsing CSV & loading model", 5)
            try:
                df = await asyncio.to_thread(lambda: pd.read_csv(io.BytesIO(file_bytes)))
            except Exception as e:
                yield err(f"Could not parse CSV: {e}")
                return

            if not target_column:
                yield err("target_column is required for supervised tasks")
                return
            if target_column not in df.columns:
                yield err(f"target_column '{target_column}' not found. Available: {list(df.columns)}")
                return
            logger.info("   CSV: %d rows × %d cols", len(df), len(df.columns))

            try:
                wrapper = await asyncio.to_thread(load_model, model_bytes, model_filename)
            except (ValueError, Exception) as e:
                yield err(f"Could not load model: {e}")
                return
            logger.info("   Model type: %s", type(wrapper).__name__)

            # ── 2. Detect sensitive columns ──────────────────────────────
            yield emit(1, "Detecting sensitive columns & privileged value", 13)
            if sensitive_column:
                if sensitive_column == target_column:
                    yield err(f"sensitive_column cannot equal target_column ('{target_column}')")
                    return
                if sensitive_column not in df.columns:
                    yield err(f"Column '{sensitive_column}' not found in CSV")
                    return
                detected_sensitive_cols: list[str] = [sensitive_column]
            else:
                detected_sensitive_cols = await asyncio.to_thread(detect_sensitive_columns, df, target_column)
                detected_sensitive_cols = [c for c in detected_sensitive_cols if c != target_column]
                if not detected_sensitive_cols:
                    yield err("Could not auto-detect any sensitive attribute. Please provide 'sensitive_column' explicitly.")
                    return
            logger.info("   Sensitive cols: %s", detected_sensitive_cols)

            primary_sensitive_col = detected_sensitive_cols[0]
            if privileged_value is None:
                privileged_value = str(df[primary_sensitive_col].value_counts().idxmax())
            logger.info("   Privileged value: '%s'", privileged_value)

            # ── 3. Prepare feature arrays & initial prediction ───────────
            yield emit(2, "Preparing feature arrays & running initial predictions", 20)
            feature_cols = [c for c in df.columns if c != target_column]
            if not feature_cols:
                yield err("No feature columns found after removing the target.")
                return

            X = df[feature_cols].copy()
            y_true = df[target_column].to_numpy()

            # ── Auto-align X to model input shape ───────────────────────
            # Models trained without the sensitive column (or with fewer features)
            # will fail if extra columns are passed in. Detect the expected input
            # size and drop columns that cause size mismatches.
            expected_n_features = None
            raw_model = getattr(wrapper, "model", None)

            # Keras: use model.input_shape
            if expected_n_features is None:
                try:
                    in_shape = wrapper.model.input_shape  # (None, n_features)
                    if isinstance(in_shape, (list, tuple)) and len(in_shape) >= 2:
                        expected_n_features = in_shape[-1]
                except Exception:
                    pass

            # ONNX: use session input dims
            if expected_n_features is None:
                try:
                    inp = wrapper.session.get_inputs()[0]
                    dims = inp.shape
                    if dims and len(dims) >= 2 and dims[-1] is not None:
                        expected_n_features = dims[-1]
                except Exception:
                    pass

            # sklearn: use n_features_in_
            if expected_n_features is None and raw_model is not None:
                try:
                    expected_n_features = raw_model.n_features_in_
                except AttributeError:
                    pass

            # If the expected count is known and smaller than current X, drop
            # the sensitive column first (most common cause). Then drop any
            # remaining non-numeric cols until counts match.
            if expected_n_features is not None and len(X.columns) != expected_n_features:
                logger.info(
                    "   Feature count mismatch: model expects %d, dataset has %d — auto-aligning",
                    expected_n_features, len(X.columns),
                )
                # Drop sensitive col if it's in X and that reduces us to expected
                candidate = [c for c in feature_cols if c != primary_sensitive_col]
                if len(candidate) == expected_n_features:
                    feature_cols = candidate
                    X = df[feature_cols].copy()
                    logger.info("   Dropped sensitive column '%s' from X (model was trained without it)", primary_sensitive_col)
                else:
                    # Generic trim: keep only the first expected_n_features columns
                    feature_cols = feature_cols[:expected_n_features]
                    X = df[feature_cols].copy()
                    logger.warning("   Generic trim to first %d feature columns", expected_n_features)

            if isinstance(wrapper, ModelWrapper):
                wrapper.feature_names = feature_cols
                try:
                    wrapper._validate()
                except ValueError as e:
                    yield err(str(e))
                    return
            else:
                wrapper.feature_names = feature_cols

            try:
                y_pred = await asyncio.to_thread(wrapper.predict, X)
            except Exception as e:
                yield err(f"Model prediction failed: {e}")
                return
            logger.info("   Predictions done, unique values: %s", np.unique(y_pred).tolist())

            unique_preds = np.unique(y_pred)

            try:
                pos = int(positive_label)
            except (ValueError, TypeError):
                pos = positive_label

            prot_series = df[primary_sensitive_col]
            X_no_sensitive = df[[c for c in feature_cols if c != primary_sensitive_col]].copy()

            is_regression = (task_type == "regression")
            is_multiclass = (not is_regression) and len(unique_preds) > 2

            y_pred_int = None
            y_true_int = None
            pos_class_idx = 1
            regression_metrics_result = None
            flip_rate = 0.0

            if is_regression:
                # ── REGRESSION PATH ──────────────────────────────────────
                yield emit(3, "Computing regression fairness metrics", 32)
                y_true_float = y_true.astype(float)
                y_pred_float = y_pred.astype(float)

                regression_metrics_result = await asyncio.to_thread(
                    compute_regression_fairness, y_true_float, y_pred_float, prot_series, privileged_value
                )
                logger.info("   Regression metrics done")

                yield emit(4, "Computing regression counterfactual delta", 45)
                flip_rate = await asyncio.to_thread(
                    compute_regression_counterfactual_delta, wrapper, X, primary_sensitive_col, y_pred_float
                )
                logger.info("   Counterfactual delta=%.4f", flip_rate)

                y_true_int = (y_true_float >= np.median(y_true_float)).astype(int)
                y_pred_int = (y_pred_float >= np.median(y_pred_float)).astype(int)
                group_result = {"statistical_parity_difference": 0.0, "disparate_impact": 1.0,
                                "group_selection_rates": {"privileged": 0.0, "unprivileged": 0.0}}
                individual_result = {"equal_opportunity_difference": 0.0, "average_odds_difference": 0.0,
                                     "consistency_score": 1.0, "generalized_entropy_error": 0.0}
                intersectional_raw = []
                dataset_bias_result = None
                threshold_sensitivity_result = []
                group_breakdown_result = None
                calibration_result = None
                df_for_metrics = df[feature_cols + [target_column]].copy()

            else:
                # ── CLASSIFICATION PATH ──────────────────────────────────
                if is_multiclass:
                    logger.info("   Multiclass (%d classes), one-vs-rest for '%s'", len(unique_preds), positive_label)
                    y_pred_int = (y_pred.astype(str) == str(positive_label)).astype(int)
                    y_true_int = (y_true.astype(str) == str(positive_label)).astype(int)
                    pos = 1
                else:
                    try:
                        y_true_int = y_true.astype(int)
                        y_pred_int = y_pred.astype(int)
                    except (ValueError, TypeError):
                        y_true_int = (y_true.astype(str) == str(positive_label)).astype(int)
                        y_pred_int = (y_pred.astype(str) == str(positive_label)).astype(int)
                        pos = 1

                if is_multiclass and hasattr(wrapper, "model") and hasattr(wrapper.model, "classes_"):
                    classes = list(wrapper.model.classes_)
                    try:
                        pos_class_idx = classes.index(pos) if pos in classes else classes.index(str(pos))
                    except ValueError:
                        pos_class_idx = 1

                df_for_metrics = df[feature_cols + [target_column]].copy()

                # ── 4. Group fairness (SPD, DI) ──────────────────────────
                yield emit(3, "Group fairness metrics — SPD & disparate impact", 30)
                group_result = await asyncio.to_thread(
                    compute_group_metrics, df_for_metrics, y_pred_int,
                    target_column, primary_sensitive_col, privileged_value, pos
                )
                logger.info("   SPD=%.4f  DI=%.4f",
                            group_result["statistical_parity_difference"], group_result["disparate_impact"])

                # ── 5. Individual metrics (EOD, AOD, consistency) ────────
                yield emit(4, "Individual fairness metrics — EOD, AOD, consistency", 40)
                individual_result = await asyncio.to_thread(
                    compute_individual_metrics, X_no_sensitive, y_true_int, y_pred_int, prot_series, privileged_value
                )
                logger.info("   EOD=%.4f  AOD=%.4f",
                            individual_result["equal_opportunity_difference"],
                            individual_result["average_odds_difference"])

                # ── 6. Intersectional + counterfactual ───────────────────
                yield emit(5, "Intersectional subgroup bias & counterfactual flip rate", 50)
                intersectional_sensitive_cols = [c for c in detected_sensitive_cols if c in feature_cols]
                intersectional_raw = await asyncio.to_thread(
                    compute_intersectional_metrics, df[feature_cols].copy(), y_pred_int,
                    intersectional_sensitive_cols, target_column, pos
                )
                logger.info("   Intersectional subgroups: %d", len(intersectional_raw))

                flip_rate = await asyncio.to_thread(
                    compute_counterfactual_flip_rate, wrapper, X, primary_sensitive_col, y_pred_int
                )
                logger.info("   Counterfactual flip rate=%.4f", flip_rate)

                # ── 7. Dataset bias & threshold sweep ───────────────────
                yield emit(6, "Dataset bias & threshold sensitivity sweep (0.05→0.95)", 60)
                dataset_bias_result = await asyncio.to_thread(
                    compute_dataset_bias, df_for_metrics, y_true_int,
                    target_column, primary_sensitive_col, privileged_value, pos
                )
                threshold_sensitivity_result = await asyncio.to_thread(
                    compute_threshold_sensitivity, wrapper, X, y_true_int, prot_series, privileged_value
                )
                logger.info("   Threshold sweep: %d points", len(threshold_sensitivity_result))

                # ── 8. Group breakdown (Fairlearn) & calibration ────────
                yield emit(7, "Group breakdown (Fairlearn) & calibration curves", 68)
                group_breakdown_result = await asyncio.to_thread(
                    compute_group_breakdown, y_true_int, y_pred_int, prot_series
                )
                calibration_result = await asyncio.to_thread(
                    compute_calibration, wrapper, X, y_true_int, prot_series, privileged_value
                )
                logger.info("   Calibration done (priv ECE=%.4f, unpriv ECE=%.4f)",
                            calibration_result["privileged"]["ece"] if calibration_result else 0,
                            calibration_result["unprivileged"]["ece"] if calibration_result else 0)

            # ── 9. Feature distributions (KS test) ──────────────────────
            yield emit(8, "Feature distribution shift (KS test, Wasserstein)", 75)
            feature_distributions_result = await asyncio.to_thread(
                compute_feature_distributions, X, prot_series, privileged_value
            )
            logger.info("   Feature distributions: %d numeric features tested", len(feature_distributions_result))

            # ── 10. Root-cause / feature importance ─────────────────────
            yield emit(9, "Feature importance & root-cause analysis", 82)
            top_features_raw = await asyncio.to_thread(
                compute_root_cause, wrapper, X, y_true_int, primary_sensitive_col
            )
            logger.info("   Top feature: %s (%.4f)",
                        top_features_raw[0]["feature"] if top_features_raw else "n/a",
                        top_features_raw[0]["importance"] if top_features_raw else 0)

            # ── 11. SHAP values ──────────────────────────────────────────
            yield emit(10, "Computing SHAP feature attributions", 90)
            shap_max_rows = 80 if isinstance(wrapper, (ONNXWrapper, KerasWrapper, TorchScriptWrapper)) else 2000
            shap_dicts, shap_truncated = await asyncio.to_thread(
                _compute_shap_values, wrapper, X, shap_max_rows, 50, pos_class_idx
            )
            logger.info("   SHAP: %d rows computed, truncated=%s", len(shap_dicts), shap_truncated)

            # ── 12. Suggestions & final response ────────────────────────
            yield emit(11, "Generating bias suggestions & building response", 97)
            all_metrics = {
                "statistical_parity_difference": group_result["statistical_parity_difference"],
                "disparate_impact": group_result["disparate_impact"],
                "equal_opportunity_difference": individual_result["equal_opportunity_difference"],
            }
            suggestions = generate_suggestions(all_metrics, flip_rate, top_features_raw)

            response_obj = AnalyzeResponse(
                metrics=FairnessMetrics(
                    statistical_parity_difference=group_result["statistical_parity_difference"],
                    disparate_impact=group_result["disparate_impact"],
                    equal_opportunity_difference=individual_result["equal_opportunity_difference"],
                    consistency_score=individual_result["consistency_score"],
                    generalized_entropy_error=individual_result["generalized_entropy_error"],
                    average_odds_difference=individual_result["average_odds_difference"],
                ),
                counterfactual_flip_rate=flip_rate,
                top_features=[FeatureInfo(**f) for f in top_features_raw],
                suggestions=suggestions,
                group_selection_rates=group_result["group_selection_rates"],
                detected_sensitive_cols=detected_sensitive_cols,
                intersectional_metrics=[IntersectionalMetric(**m) for m in intersectional_raw],
                shap_values=shap_dicts,
                shap_truncated=shap_truncated,
                dataset_bias=dataset_bias_result,
                threshold_sensitivity=threshold_sensitivity_result,
                group_breakdown=group_breakdown_result,
                feature_distributions=feature_distributions_result,
                calibration=calibration_result,
                task_type=task_type,
                model_type=getattr(wrapper, "model_type", "classic"),
                regression_metrics=regression_metrics_result,
                dataset_sample=df.head(5).to_dict(orient="records"),
            )

            # ── 12. Build response & bias suggestions ────────────────────────
            yield emit(11, "Generating AI executive summary via Gemini", 95)
            try:
                from llm_client import generate_structured_insights
                insights = generate_structured_insights(
                    metrics=response_obj.metrics.model_dump(),
                    top_features=[f.model_dump() for f in response_obj.top_features],
                    counterfactual_flip_rate=response_obj.counterfactual_flip_rate,
                    dataset_bias=response_obj.dataset_bias,
                    group_breakdown=response_obj.group_breakdown,
                    intersectional_metrics=[m.model_dump() for m in response_obj.intersectional_metrics],
                    feature_distributions=response_obj.feature_distributions,
                    calibration=response_obj.calibration,
                    task_type=response_obj.task_type,
                    regression_metrics=response_obj.regression_metrics,
                    dataset_sample=response_obj.dataset_sample,
                )
                response_obj.insights = insights
            except Exception as e:
                logger.error("Gemini summary failed: %s", e)
                response_obj.insights = {}

            # ── Save / update evaluation in database ─────────────────────
            file_title = file.filename if file else "dataset.csv"
            eval_name = evaluation_name or f"{file_title} / {model_filename}"
            saved_eval_id = evaluation_id  # may already exist from detect-columns step
            try:
                import uuid as _uuid_mod
                async with SessionLocal() as save_db:
                    if saved_eval_id:
                        # Update existing record created by detect-columns
                        try:
                            uid = _uuid_mod.UUID(saved_eval_id)
                            await save_db.execute(
                                update(Evaluation)
                                .where(Evaluation.id == uid)
                                .values(
                                    status="analyzed",
                                    sensitive_column=sensitive_column or primary_sensitive_col,
                                    privileged_value_stored=privileged_value,
                                    results_metadata=response_obj.model_dump(),
                                )
                            )
                            await save_db.commit()
                        except Exception:
                            saved_eval_id = None  # fall through to create
                    if not saved_eval_id:
                        # Create new record (backward compat or detect-columns skipped)
                        eval_row = Evaluation(
                            user_id=current_user.id,
                            name=eval_name,
                            dataset_filename=file.filename if file else "dataset.csv",
                            model_filename=model_filename,
                            task_type=task_type,
                            target_column=target_column,
                            sensitive_column=sensitive_column or primary_sensitive_col,
                            positive_label=positive_label,
                            privileged_value_stored=privileged_value,
                            status="analyzed",
                            results_metadata=response_obj.model_dump(),
                        )
                        save_db.add(eval_row)
                        await save_db.commit()
                        await save_db.refresh(eval_row)
                        saved_eval_id = str(eval_row.id)
                logger.info("Evaluation saved: id=%s name=%s", saved_eval_id, eval_name)
            except Exception as db_err:
                logger.error("Failed to save evaluation: %s", db_err)

            logger.info("Analysis complete — sending final result")
            yield f"data: {json.dumps({'done': True, 'result': response_obj.model_dump(), 'evaluation_id': saved_eval_id})}\n\n"

        except Exception as e:
            logger.error("Unexpected error in analysis: %s", e, exc_info=True)
            yield f"data: {json.dumps({'error': str(e)})}\n\n"

    return StreamingResponse(
        event_stream(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@app.post("/mitigate", response_model=MitigateResponse)
async def mitigate(
    file: Optional[UploadFile] = File(None, description="Dataset CSV"),
    model: Optional[UploadFile] = File(None, description="Pickled sklearn model"),
    target_column: str = Form(...),
    sensitive_column: str = Form(...),
    privileged_value: str = Form(...),
    positive_label: str = Form("1"),
    mitigation_method: str = Form("reweighing"),
    evaluation_id: Optional[str] = Form(None),
    current_user: User = Depends(get_current_user),
):
    # ------------------------------------------------------------------ #
    # 1. Load CSV and Model
    # ------------------------------------------------------------------ #
    if evaluation_id:
        eval_dir = os.path.join(UPLOADS_DIR, evaluation_id)
        if not file:
            try:
                with open(os.path.join(eval_dir, "dataset.csv"), "rb") as f:
                    file_bytes = f.read()
            except FileNotFoundError:
                raise HTTPException(400, "Dataset file not provided and not found on disk.")
        else:
            file_bytes = await file.read()

        if not model:
            try:
                with open(os.path.join(eval_dir, "model.pkl"), "rb") as f:
                    model_bytes = f.read()
            except FileNotFoundError:
                raise HTTPException(400, "Model file not provided and not found on disk.")
            model_filename = "model.pkl"
        else:
            model_bytes = await model.read()
            model_filename = model.filename or "model.pkl"
    else:
        if not file or not model:
            raise HTTPException(400, "Both file and model must be provided if evaluation_id is missing.")
        file_bytes = await file.read()
        model_bytes = await model.read()
        model_filename = model.filename or "model.pkl"

    try:
        df = pd.read_csv(io.BytesIO(file_bytes))
    except Exception as e:
        raise HTTPException(400, f"Could not parse CSV: {e}")
    try:
        wrapper_before = load_model(model_bytes, model_filename)
    except ValueError as e:
        raise HTTPException(400, str(e))
    except Exception as e:
        raise HTTPException(400, f"Could not load model file: {e}")

    # ------------------------------------------------------------------ #
    # 2. Extract features and evaluate unmitigated predictions
    # ------------------------------------------------------------------ #
    feature_cols = [c for c in df.columns if c != target_column]
    if not feature_cols:
        raise HTTPException(400, "No feature columns found.")

    X = df[feature_cols].copy()
    y_true = df[target_column].to_numpy()

    if isinstance(wrapper_before, ModelWrapper):
        wrapper_before.feature_names = feature_cols
        try:
            wrapper_before._validate()
        except ValueError as e:
            raise HTTPException(400, str(e))
    else:
        wrapper_before.feature_names = feature_cols

    y_pred_before = wrapper_before.predict(X)

    unique_preds = np.unique(y_pred_before)
    if len(unique_preds) > 2:
        # One-vs-rest for mitigate endpoint too
        logger.info("Multiclass detected in mitigate — using one-vs-rest for class '%s'", positive_label)

    try:
        pos = int(positive_label)
    except (ValueError, TypeError):
        pos = positive_label

    y_pred_int_before = y_pred_before.astype(int)
    try:
        y_true_int = y_true.astype(int)
    except (ValueError, TypeError):
        y_true_int = (y_true.astype(str) == str(positive_label)).astype(int)
        y_pred_int_before = (y_pred_before.astype(str) == str(positive_label)).astype(int)
        pos = 1

    # Before metrics
    df_for_metrics = df[feature_cols + [target_column]].copy()
    group_result_before = compute_group_metrics(
        df=df_for_metrics,
        y_pred=y_pred_int_before,
        target_col=target_column,
        sensitive_col=sensitive_column,
        privileged_value=privileged_value,
        positive_label=pos,
    )
    
    X_no_sensitive = df[[c for c in feature_cols if c != sensitive_column]].copy()
    prot_series = df[sensitive_column]
    indiv_result_before = compute_individual_metrics(
        X=X_no_sensitive,
        y_true=y_true_int,
        y_pred=y_pred_int_before,
        prot_attr_series=prot_series,
        priv_label=privileged_value,
    )

    # ------------------------------------------------------------------ #
    # 3. Apply Mitigation
    # ------------------------------------------------------------------ #
    if mitigation_method == "reweighing":
        # Extract the underlying sklearn model for reweighing (needs clone/fit)
        raw_model_for_mitigation = (
            wrapper_before.model if isinstance(wrapper_before, ModelWrapper) else None
        )
        if raw_model_for_mitigation is None:
            raise HTTPException(400, "Mitigation (Reweighing) is only supported for sklearn-compatible models (.pkl/.joblib).")

        try:
            new_model, model_b64 = apply_reweighing_and_retrain(
                df=df,
                target_col=target_column,
                sensitive_col=sensitive_column,
                privileged_value=privileged_value,
                positive_label=positive_label,
                raw_model=raw_model_for_mitigation,
                feature_cols=feature_cols,
            )
            wrapper_after = ModelWrapper(new_model, feature_cols)
        except ValueError as ve:
            raise HTTPException(400, str(ve))
        except Exception as e:
            logger.error("Mitigation error: %s", e)
            raise HTTPException(500, "Error during mitigation retraining.")
            
    else:
        raise HTTPException(400, f"Unknown mitigation_method: {mitigation_method}")

    # ------------------------------------------------------------------ #
    # 4. Evaluate mitigated predictions
    # ------------------------------------------------------------------ #
    y_pred_after = wrapper_after.predict(X)

    y_pred_int_after = y_pred_after.astype(int)
    if len(np.unique(y_pred_int_after)) <= 2:
        try:
            # Re-apply the same parsing as above
            if not isinstance(y_true[0], (int, np.integer, float, np.floating)):
                y_pred_int_after = (y_pred_after.astype(str) == str(positive_label)).astype(int)
        except Exception:
            pass

    group_result_after = compute_group_metrics(
        df=df_for_metrics,
        y_pred=y_pred_int_after,
        target_col=target_column,
        sensitive_col=sensitive_column,
        privileged_value=privileged_value,
        positive_label=pos,
    )
    
    indiv_result_after = compute_individual_metrics(
        X=X_no_sensitive,
        y_true=y_true_int,
        y_pred=y_pred_int_after,
        prot_attr_series=prot_series,
        priv_label=privileged_value,
    )

    response = MitigateResponse(
        before_metrics=FairnessMetrics(
            statistical_parity_difference=group_result_before["statistical_parity_difference"],
            disparate_impact=group_result_before["disparate_impact"],
            equal_opportunity_difference=indiv_result_before["equal_opportunity_difference"],
            consistency_score=indiv_result_before["consistency_score"],
            generalized_entropy_error=indiv_result_before["generalized_entropy_error"],
            average_odds_difference=indiv_result_before["average_odds_difference"],
        ),
        after_metrics=FairnessMetrics(
            statistical_parity_difference=group_result_after["statistical_parity_difference"],
            disparate_impact=group_result_after["disparate_impact"],
            equal_opportunity_difference=indiv_result_after["equal_opportunity_difference"],
            consistency_score=indiv_result_after["consistency_score"],
            generalized_entropy_error=indiv_result_after["generalized_entropy_error"],
            average_odds_difference=indiv_result_after["average_odds_difference"],
        ),
        mitigated_model_base64=model_b64,
    )

    # ------------------------------------------------------------------ #
    # 5. Persist mitigation result to DB (if evaluation_id provided)
    # ------------------------------------------------------------------ #
    if evaluation_id:
        try:
            import uuid as _uuid_mod
            uid = _uuid_mod.UUID(evaluation_id)
            async with SessionLocal() as save_db:
                eval_row = (await save_db.execute(select(Evaluation).where(Evaluation.id == uid))).scalar_one()
                meta = eval_row.results_metadata or {}
                
                stored_response = response.model_dump()
                stored_response.pop("mitigated_model_base64", None)
                meta["mitigation"] = stored_response
                
                await save_db.execute(
                    update(Evaluation)
                    .where(Evaluation.id == uid)
                    .values(mitigation_status=1, mitigated_model_base64=model_b64, results_metadata=meta)
                )
                await save_db.commit()
            logger.info("Mitigation saved to DB for evaluation_id=%s", evaluation_id)
        except Exception as db_err:
            logger.error("Failed to save mitigation to DB: %s", db_err)

    return response


# ---------------------------------------------------------------------------
# Phase 3: Automated Data Storytelling Endpoint
# ---------------------------------------------------------------------------

@app.post("/generate-summary", response_model=SummaryResponse)
async def generate_summary(req: SummaryRequest, current_user: User = Depends(get_current_user)):
    try:
        from llm_client import generate_structured_insights

        insights = generate_structured_insights(
            metrics=req.metrics.model_dump(),
            top_features=[f.model_dump() for f in req.top_features],
            counterfactual_flip_rate=req.counterfactual_flip_rate,
            dataset_bias=req.dataset_bias,
            group_breakdown=req.group_breakdown,
            intersectional_metrics=req.intersectional_metrics,
            feature_distributions=req.feature_distributions,
            calibration=req.calibration,
            task_type=req.task_type,
            regression_metrics=req.regression_metrics,
            dataset_sample=req.dataset_sample,
        )
        return SummaryResponse(insights=insights)
    except Exception as e:
        logger.error("LLM Generation error: %s", e)
        raise HTTPException(500, f"Error generating summary: {e}")


# ---------------------------------------------------------------------------
# Phase 4: Live Counterfactual Prediction
# ---------------------------------------------------------------------------

@app.post("/predict-counterfactual")
async def predict_counterfactual(
    model: UploadFile = File(..., description="Pickled sklearn model"),
    row_data: str = Form(..., description="JSON string of the single row"),
    feature_cols: str = Form(..., description="JSON string of feature columns array"),
    current_user: User = Depends(get_current_user),
):
    try:
        raw_model = joblib.load(io.BytesIO(await model.read()))
    except Exception as e:
        raise HTTPException(400, f"Could not load model file: {e}")

    try:
        row_dict = json.loads(row_data)
        features_list = json.loads(feature_cols)
    except Exception as e:
        raise HTTPException(400, f"Could not parse JSON forms: {e}")

    df_row = pd.DataFrame([row_dict])
    
    # Handle missing features just in case
    for f in features_list:
        if f not in df_row.columns:
            df_row[f] = 0

    X = df_row[features_list].copy()

    try:
        wrapper = ModelWrapper(raw_model, features_list)
        pred = wrapper.predict(X)[0]
    except Exception as e:
        raise HTTPException(400, f"Prediction error: {e}")

    try:
        pred_val = int(pred)
    except (ValueError, TypeError):
        pred_val = str(pred)

    prob_val = None
    if hasattr(raw_model, "predict_proba"):
        try:
            probs = raw_model.predict_proba(X)
            # Try to grab the positive class probability
            # Assuming typical binary classification shape (1, 2)
            if probs.shape == (1, 2):
                prob_val = float(probs[0][1])
            else:
                prob_val = float(probs[0][-1])
        except Exception:
            pass

    return {
        "prediction": pred_val,
        "probability": prob_val
    }



