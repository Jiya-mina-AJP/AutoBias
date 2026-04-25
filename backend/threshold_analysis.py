import numpy as np
import pandas as pd


def compute_threshold_sensitivity(
    wrapper,
    X: pd.DataFrame,
    y_true: np.ndarray,
    prot_series: pd.Series,
    priv_label,
    n_steps: int = 20,
) -> list[dict]:
    """
    Sweep decision thresholds from 0.05 to 0.95 and record SPD, DI, and
    accuracy at each threshold.  Returns [] if predict_proba is unavailable.
    """
    proba = wrapper.predict_proba(X)
    if proba is None:
        return []

    try:
        y_prob = proba[:, 1]
        priv_mask = (prot_series.astype(str) == str(priv_label)).to_numpy()
        unpriv_mask = ~priv_mask
        y_true_int = y_true.astype(int)

        results = []
        for t in np.linspace(0.05, 0.95, n_steps):
            y_pred_t = (y_prob >= t).astype(int)

            priv_rate = float(y_pred_t[priv_mask].mean()) if priv_mask.any() else 0.0
            unpriv_rate = float(y_pred_t[unpriv_mask].mean()) if unpriv_mask.any() else 0.0

            spd = unpriv_rate - priv_rate
            di = (unpriv_rate / priv_rate) if priv_rate > 0 else float("nan")
            accuracy = float((y_pred_t == y_true_int).mean())

            results.append({
                "threshold": round(float(t), 3),
                "spd": round(spd, 4),
                "di": round(di, 4) if not np.isnan(di) else None,
                "accuracy": round(accuracy, 4),
            })

        return results
    except Exception:
        return []
