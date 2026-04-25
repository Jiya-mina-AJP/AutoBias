import numpy as np
import pandas as pd
from sklearn.feature_selection import mutual_info_classif
from sklearn.inspection import permutation_importance

from model_wrapper import ModelWrapper


def compute_root_cause(
    wrapper: ModelWrapper,
    X: pd.DataFrame,
    y_true: np.ndarray,
    sensitive_col: str,
    top_k: int = 10,
) -> list[dict]:
    """
    Return top_k features ranked by model importance, each annotated with
    normalized mutual information against the sensitive column.
    """
    feature_names = [c for c in X.columns if c != sensitive_col]
    X_features = X[feature_names].copy()

    # Step 1: model-native importances
    importance_map = wrapper.feature_importances(feature_names)

    # Step 2: fallback to permutation importance
    if not importance_map:
        try:
            # Build a thin sklearn-compatible shim so permutation_importance works
            # with any model type (sklearn, ONNX, Keras, TorchScript, etc.)
            from sklearn.base import BaseEstimator
            from sklearn.metrics import accuracy_score

            wrapper_ref = wrapper  # capture for closure

            class _WrapperShim(BaseEstimator):
                def fit(self, X, y): return self
                def predict(self, X_np):
                    return wrapper_ref.predict(pd.DataFrame(X_np, columns=feature_names))
                def score(self, X_np, y):
                    return accuracy_score(y, self.predict(X_np))

            # Cap sample size — permutation importance calls predict() once per
            # feature × n_repeats.  On a slow model (Keras, ONNX) with a large
            # dataset this becomes catastrophically slow (e.g. 13 feat × 5 reps
            # × 6488 rows × 4 s each ≈ 20 min).  300 rows is enough for ranking.
            perm_X = X_features.to_numpy()
            perm_y = y_true
            MAX_PERM_ROWS = 300
            if len(perm_X) > MAX_PERM_ROWS:
                rng = np.random.default_rng(42)
                idx = rng.choice(len(perm_X), size=MAX_PERM_ROWS, replace=False)
                perm_X = perm_X[idx]
                perm_y = perm_y[idx]

            result = permutation_importance(
                _WrapperShim(),
                perm_X,
                perm_y,
                n_repeats=3,
                random_state=42,
                n_jobs=1,
            )
            raw = result.importances_mean
            raw = np.clip(raw, 0, None)
            total = raw.sum() or 1.0
            importance_map = dict(zip(feature_names, raw / total))
        except Exception:
            # Black-box model with no importances available — return uniform
            importance_map = {f: 1.0 / len(feature_names) for f in feature_names}

    # Step 3: mutual information between each feature and sensitive column
    prot_numeric = pd.Categorical(X[sensitive_col]).codes
    X_filled = X_features.fillna(0).to_numpy()
    mi_scores = mutual_info_classif(X_filled, prot_numeric, random_state=42)

    max_mi = mi_scores.max() if mi_scores.max() > 0 else 1.0
    mi_norm = dict(zip(feature_names, mi_scores / max_mi))

    # Step 4: rank by importance
    ranked = sorted(importance_map.items(), key=lambda x: x[1], reverse=True)
    return [
        {
            "feature": feat,
            "importance": round(float(imp), 4),
            "corr_with_sensitive": round(float(mi_norm.get(feat, 0.0)), 4),
        }
        for feat, imp in ranked[:top_k]
    ]


def compute_feature_distributions(
    X: pd.DataFrame,
    prot_attr_series: pd.Series,
    priv_label,
    top_k: int = 10,
) -> list[dict]:
    """
    For each numeric feature, compute the KS statistic and Wasserstein distance
    between the privileged and unprivileged groups.
    Returns the top_k features sorted by KS statistic descending.
    """
    from scipy.stats import ks_2samp, wasserstein_distance

    priv_mask = (prot_attr_series.astype(str) == str(priv_label)).to_numpy()
    unpriv_mask = ~priv_mask

    results = []
    for col in X.select_dtypes(include=[np.number]).columns:
        priv_vals = X.loc[priv_mask, col].dropna().to_numpy()
        unpriv_vals = X.loc[unpriv_mask, col].dropna().to_numpy()

        if len(priv_vals) < 2 or len(unpriv_vals) < 2:
            continue

        try:
            ks_stat, ks_p = ks_2samp(priv_vals, unpriv_vals)
            wd = float(wasserstein_distance(priv_vals, unpriv_vals))
            results.append({
                "feature": col,
                "ks_statistic": round(float(ks_stat), 4),
                "ks_p_value": round(float(ks_p), 4),
                "wasserstein_distance": round(wd, 4),
            })
        except Exception:
            continue

    results.sort(key=lambda r: r["ks_statistic"], reverse=True)
    return results[:top_k]
