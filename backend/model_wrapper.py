import numpy as np
import pandas as pd


class ModelWrapper:
    def __init__(self, model, feature_names: list[str], model_type: str = "classic"):
        self.model = model
        self.feature_names = feature_names
        self.model_type = model_type
        self._validate()

    def _validate(self):
        if not hasattr(self.model, "predict"):
            raise ValueError("Loaded object is not a valid estimator — no predict() method found.")
        # For sklearn Pipelines, feature_names_in_ lives on the final estimator
        base = self.model.steps[-1][1] if hasattr(self.model, "steps") else self.model
        if hasattr(base, "feature_names_in_") and self.feature_names:
            missing = set(base.feature_names_in_) - set(self.feature_names)
            if missing:
                raise ValueError(f"CSV is missing model features: {missing}")

    def predict(self, X: pd.DataFrame) -> np.ndarray:
        return self.model.predict(X.to_numpy())

    def predict_proba(self, X: pd.DataFrame) -> np.ndarray | None:
        if hasattr(self.model, "predict_proba"):
            return self.model.predict_proba(X.to_numpy())
        return None

    def feature_importances(self, feature_names: list[str]) -> dict[str, float]:
        """Return {feature: importance} normalized to sum=1. Supports Pipelines and multiclass."""
        # For sklearn Pipelines, look at the final step
        base = self.model.steps[-1][1] if hasattr(self.model, "steps") else self.model

        if hasattr(base, "feature_importances_"):
            imps = np.array(base.feature_importances_, dtype=float)
            total = imps.sum() or 1.0
            return dict(zip(feature_names, imps / total))

        if hasattr(base, "coef_"):
            # coef_ shape: (1, n_features) for binary or (n_classes, n_features) for multiclass
            coef = base.coef_
            if coef.ndim == 2:
                # Average absolute coefficients across classes
                coefs = np.abs(coef).mean(axis=0)
            else:
                coefs = np.abs(coef)
            total = coefs.sum() or 1.0
            return dict(zip(feature_names, coefs / total))

        return {}
