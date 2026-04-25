import numpy as np
import pandas as pd
from scipy import stats


def compute_regression_fairness(
    y_true: np.ndarray,
    y_pred: np.ndarray,
    prot_series: pd.Series,
    priv_label,
) -> dict:
    """
    Compute regression-specific fairness metrics comparing privileged vs.
    unprivileged groups.

    Returns:
        {
            "privileged":   {mean_pred, mean_true, mae, mse, rmse},
            "unprivileged": {mean_pred, mean_true, mae, mse, rmse},
            "mean_prediction_difference": float,
            "mae_difference": float,
            "mse_difference": float,
            "ks_statistic_predictions": float,
            "ks_p_value": float,
        }
    """
    y_true = y_true.astype(float)
    y_pred = y_pred.astype(float)

    priv_mask = (prot_series.astype(str) == str(priv_label)).to_numpy()
    unpriv_mask = ~priv_mask

    def group_stats(mask: np.ndarray) -> dict:
        if mask.sum() == 0:
            return {"mean_pred": 0.0, "mean_true": 0.0, "mae": 0.0, "mse": 0.0, "rmse": 0.0}
        yt = y_true[mask]
        yp = y_pred[mask]
        residuals = yt - yp
        mae = float(np.mean(np.abs(residuals)))
        mse = float(np.mean(residuals ** 2))
        return {
            "mean_pred": round(float(np.mean(yp)), 4),
            "mean_true": round(float(np.mean(yt)), 4),
            "mae": round(mae, 4),
            "mse": round(mse, 4),
            "rmse": round(float(np.sqrt(mse)), 4),
        }

    priv = group_stats(priv_mask)
    unpriv = group_stats(unpriv_mask)

    # KS test on prediction distributions between groups
    try:
        ks_stat, ks_p = stats.ks_2samp(y_pred[priv_mask], y_pred[unpriv_mask])
    except Exception:
        ks_stat, ks_p = 0.0, 1.0

    return {
        "privileged": priv,
        "unprivileged": unpriv,
        "mean_prediction_difference": round(priv["mean_pred"] - unpriv["mean_pred"], 4),
        "mae_difference": round(abs(priv["mae"] - unpriv["mae"]), 4),
        "mse_difference": round(abs(priv["mse"] - unpriv["mse"]), 4),
        "ks_statistic_predictions": round(float(ks_stat), 4),
        "ks_p_value": round(float(ks_p), 4),
    }


def compute_regression_counterfactual_delta(
    wrapper,
    X: pd.DataFrame,
    sensitive_col: str,
    original_preds: np.ndarray,
    sample_size: int = 1000,
) -> float:
    """
    For regression models: mean absolute change in prediction when the
    sensitive attribute is flipped. Analogous to binary flip_rate.
    """
    if len(X) > sample_size:
        X_sample = X.sample(sample_size, random_state=42)
    else:
        X_sample = X.copy()

    orig_sample = original_preds[X_sample.index].astype(float)
    unique_vals = X_sample[sensitive_col].unique()

    if len(unique_vals) != 2:
        return 0.0

    val_a, val_b = unique_vals[0], unique_vals[1]
    X_flipped = X_sample.copy()
    X_flipped[sensitive_col] = X_sample[sensitive_col].map({val_a: val_b, val_b: val_a})

    try:
        flipped_preds = wrapper.predict(X_flipped).astype(float)
        return float(np.mean(np.abs(flipped_preds - orig_sample)))
    except Exception:
        return 0.0
