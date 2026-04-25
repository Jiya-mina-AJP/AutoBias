"""
model_loader.py — unified model loading factory.

Detects the model format from the file extension and returns an object
that exposes the same interface as ModelWrapper:
    .predict(X: pd.DataFrame) -> np.ndarray
    .predict_proba(X: pd.DataFrame) -> np.ndarray | None
    .feature_importances(feature_names: list[str]) -> dict[str, float]
    .feature_names: list[str]  (filled in by main.py after loading)

Supported formats:
    .pkl / .joblib  — sklearn-compatible models (via joblib)
    .onnx           — ONNX Runtime
    .json           — XGBoost native format
    .txt            — LightGBM native format
    .h5 / .keras    — TensorFlow/Keras (optional — TF must be installed)
    .pt             — TorchScript (optional — torch must be installed)
"""

import io
import tempfile
from pathlib import Path

import joblib
import numpy as np
import pandas as pd

from model_wrapper import ModelWrapper


# ---------------------------------------------------------------------------
# ONNX
# ---------------------------------------------------------------------------

class ONNXWrapper:
    def __init__(self, model_bytes: bytes):
        try:
            import onnxruntime as ort
        except ImportError:
            raise ValueError(
                "onnxruntime is not installed. Run: pip install onnxruntime"
            )
        self.sess = ort.InferenceSession(model_bytes)
        self.input_name = self.sess.get_inputs()[0].name
        self.output_names = [o.name for o in self.sess.get_outputs()]
        self.feature_names: list[str] = []
        self.model_type = "neural_network"

    def predict(self, X: pd.DataFrame) -> np.ndarray:
        out = self.sess.run(
            self.output_names,
            {self.input_name: X.to_numpy().astype(np.float32)},
        )
        return np.array(out[0])

    def predict_proba(self, X: pd.DataFrame) -> np.ndarray | None:
        if len(self.output_names) < 2:
            return None
        out = self.sess.run(
            self.output_names,
            {self.input_name: X.to_numpy().astype(np.float32)},
        )
        raw = out[1]
        # ONNX classifiers return a list of dicts or a 2-D array
        if raw and isinstance(raw[0], dict):
            return np.array([[r[k] for k in sorted(r)] for r in raw])
        return np.array(raw)

    def feature_importances(self, feature_names: list[str]) -> dict[str, float]:
        return {}


# ---------------------------------------------------------------------------
# XGBoost native (.json)
# ---------------------------------------------------------------------------

class XGBoostWrapper:
    def __init__(self, model_bytes: bytes):
        try:
            import xgboost as xgb
        except ImportError:
            raise ValueError(
                "xgboost is not installed. Run: pip install xgboost"
            )
        with tempfile.NamedTemporaryFile(suffix=".json", delete=False) as f:
            f.write(model_bytes)
            tmp = f.name
        try:
            self.model = xgb.XGBClassifier()
            self.model.load_model(tmp)
        finally:
            try:
                Path(tmp).unlink()
            except Exception:
                pass  # Windows may keep file locked; OS will clean up temp dir
        self.feature_names: list[str] = []
        self.model_type = "classic"

    def predict(self, X: pd.DataFrame) -> np.ndarray:
        return self.model.predict(X.to_numpy())

    def predict_proba(self, X: pd.DataFrame) -> np.ndarray | None:
        return self.model.predict_proba(X.to_numpy())

    def feature_importances(self, feature_names: list[str]) -> dict[str, float]:
        imps = np.array(self.model.feature_importances_, dtype=float)
        total = imps.sum() or 1.0
        return dict(zip(feature_names, imps / total))


# ---------------------------------------------------------------------------
# LightGBM native (.txt)
# ---------------------------------------------------------------------------

class LightGBMWrapper:
    def __init__(self, model_bytes: bytes):
        try:
            import lightgbm as lgb
        except ImportError:
            raise ValueError(
                "lightgbm is not installed. Run: pip install lightgbm"
            )
        with tempfile.NamedTemporaryFile(suffix=".txt", delete=False) as f:
            f.write(model_bytes)
            tmp = f.name
        try:
            self.booster = lgb.Booster(model_file=tmp)
        finally:
            try:
                Path(tmp).unlink()
            except Exception:
                pass  # Windows may keep file locked; OS will clean up temp dir
        self.feature_names: list[str] = []
        self.model_type = "classic"

    def predict(self, X: pd.DataFrame) -> np.ndarray:
        raw = self.booster.predict(X.to_numpy())
        # Binary: raw is (n,) probabilities; Multiclass: (n, n_classes)
        if raw.ndim == 2:
            return raw.argmax(axis=1)
        return (raw >= 0.5).astype(int)

    def predict_proba(self, X: pd.DataFrame) -> np.ndarray | None:
        raw = self.booster.predict(X.to_numpy())
        if raw.ndim == 1:
            return np.column_stack([1 - raw, raw])
        return raw  # already (n, n_classes)

    def feature_importances(self, feature_names: list[str]) -> dict[str, float]:
        imps = self.booster.feature_importance(importance_type="gain").astype(float)
        total = imps.sum() or 1.0
        return dict(zip(feature_names, imps / total))


# ---------------------------------------------------------------------------
# TensorFlow / Keras (.h5, .keras)
# ---------------------------------------------------------------------------

class KerasWrapper:
    def __init__(self, model_bytes: bytes, suffix: str):
        try:
            import tensorflow as tf
        except ImportError:
            raise ValueError(
                "TensorFlow is not installed. Run: pip install tensorflow"
            )
        with tempfile.NamedTemporaryFile(suffix=suffix, delete=False) as f:
            f.write(model_bytes)
            tmp = f.name
        try:
            try:
                self.model = tf.keras.models.load_model(tmp, compile=False)
            except TypeError as e:
                if "quantization_config" in str(e):
                    class SafeDense(tf.keras.layers.Dense):
                        @classmethod
                        def from_config(cls, config):
                            config.pop("quantization_config", None)
                            return super().from_config(config)
                    class SafeDropout(tf.keras.layers.Dropout):
                        @classmethod
                        def from_config(cls, config):
                            config.pop("quantization_config", None)
                            return super().from_config(config)
                    self.model = tf.keras.models.load_model(
                        tmp, 
                        compile=False, 
                        custom_objects={"Dense": SafeDense, "Dropout": SafeDropout}
                    )
                else:
                    raise
        finally:
            try:
                Path(tmp).unlink()
            except Exception:
                pass  # Windows may keep file locked; OS will clean up temp dir
        self.feature_names: list[str] = []
        self.model_type = "neural_network"

    def predict(self, X: pd.DataFrame) -> np.ndarray:
        # batch_size=2048 avoids the default 32-sample batching that makes large
        # datasets extremely slow (e.g. 6488 rows × 32 = 203 batches at 4 s each)
        raw = self.model.predict(X.to_numpy(), verbose=0, batch_size=2048)
        # (n, 1) sigmoid → binary labels
        if raw.ndim == 2 and raw.shape[1] == 1:
            return (raw[:, 0] >= 0.5).astype(int)
        # (n, n_classes) softmax → argmax
        if raw.ndim == 2:
            return raw.argmax(axis=1)
        return (raw >= 0.5).astype(int)

    def predict_proba(self, X: pd.DataFrame) -> np.ndarray | None:
        raw = self.model.predict(X.to_numpy(), verbose=0, batch_size=2048)
        if raw.ndim == 2 and raw.shape[1] == 1:
            p = raw[:, 0]
            return np.column_stack([1 - p, p])
        if raw.ndim == 2:
            return raw  # (n, n_classes) already
        p = raw.squeeze()
        return np.column_stack([1 - p, p])

    def feature_importances(self, feature_names: list[str]) -> dict[str, float]:
        return {}


# ---------------------------------------------------------------------------
# PyTorch TorchScript (.pt)
# ---------------------------------------------------------------------------

class TorchScriptWrapper:
    def __init__(self, model_bytes: bytes):
        try:
            import torch
        except ImportError:
            raise ValueError(
                "PyTorch is not installed. Run: pip install torch"
            )
        with tempfile.NamedTemporaryFile(suffix=".pt", delete=False) as f:
            f.write(model_bytes)
            tmp = f.name
        try:
            self.model = torch.jit.load(tmp, map_location="cpu")
            self.model.eval()
        except Exception as e:
            raise ValueError(
                f"Could not load as TorchScript model: {e}. "
                "Only torch.jit.script() / torch.jit.trace() exports are supported."
            )
        finally:
            try:
                Path(tmp).unlink()
            except Exception:
                pass  # Windows may keep file locked; OS will clean up temp dir
        self.feature_names: list[str] = []
        self.model_type = "neural_network"

    def predict(self, X: pd.DataFrame) -> np.ndarray:
        import torch
        t = torch.tensor(X.to_numpy(), dtype=torch.float32)
        with torch.no_grad():
            out = self.model(t).numpy()
        if out.ndim == 2 and out.shape[1] > 1:
            return out.argmax(axis=1)
        return (out.squeeze() >= 0.5).astype(int)

    def predict_proba(self, X: pd.DataFrame) -> np.ndarray | None:
        import torch
        t = torch.tensor(X.to_numpy(), dtype=torch.float32)
        with torch.no_grad():
            out = self.model(t).numpy()
        if out.ndim == 2 and out.shape[1] > 1:
            return out
        p = out.squeeze()
        return np.column_stack([1 - p, p])

    def feature_importances(self, feature_names: list[str]) -> dict[str, float]:
        return {}


# ---------------------------------------------------------------------------
# Factory
# ---------------------------------------------------------------------------

def load_model(file_bytes: bytes, filename: str):
    """
    Detect model format from filename extension and return a wrapper object.
    Falls back to joblib for .pkl and .joblib.
    Raises ValueError with a helpful message for unsupported extensions.
    """
    ext = Path(filename).suffix.lower()

    if ext in (".pkl", ".joblib"):
        model = joblib.load(io.BytesIO(file_bytes))
        return ModelWrapper(model, [], model_type="classic")  # feature_names set later by main.py

    if ext == ".onnx":
        return ONNXWrapper(file_bytes)

    if ext == ".json":
        return XGBoostWrapper(file_bytes)

    if ext == ".txt":
        return LightGBMWrapper(file_bytes)

    if ext in (".h5", ".keras"):
        return KerasWrapper(file_bytes, suffix=ext)

    if ext == ".pt":
        return TorchScriptWrapper(file_bytes)

    raise ValueError(
        f"Unsupported model format: '{ext}'. "
        "Supported extensions: .pkl, .joblib, .onnx, .json (XGBoost), "
        ".txt (LightGBM), .h5/.keras (Keras), .pt (TorchScript)"
    )
