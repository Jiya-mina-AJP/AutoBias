import numpy as np
import pandas as pd


def compute_group_breakdown(
    y_true: np.ndarray,
    y_pred: np.ndarray,
    prot_attr_series: pd.Series,
) -> dict | None:
    """
    Compute per-group accuracy, F1, precision, recall, and selection rate using
    Fairlearn's MetricFrame.  Returns None if fairlearn is not installed or fails.
    """
    try:
        from fairlearn.metrics import MetricFrame, selection_rate
        from sklearn.metrics import (
            accuracy_score,
            f1_score,
            precision_score,
            recall_score,
        )

        y_true_int = y_true.astype(int)
        y_pred_int = y_pred.astype(int)

        mf = MetricFrame(
            metrics={
                "accuracy": accuracy_score,
                "f1": lambda yt, yp: f1_score(yt, yp, zero_division=0),
                "precision": lambda yt, yp: precision_score(yt, yp, zero_division=0),
                "recall": lambda yt, yp: recall_score(yt, yp, zero_division=0),
                "selection_rate": selection_rate,
            },
            y_true=y_true_int,
            y_pred=y_pred_int,
            sensitive_features=prot_attr_series,
        )

        by_group = []
        for group_val, row in mf.by_group.iterrows():
            by_group.append({
                "group": str(group_val),
                "accuracy": round(float(row["accuracy"]), 4),
                "f1": round(float(row["f1"]), 4),
                "precision": round(float(row["precision"]), 4),
                "recall": round(float(row["recall"]), 4),
                "selection_rate": round(float(row["selection_rate"]), 4),
            })

        diff = mf.difference()
        difference = {
            "accuracy": round(float(diff["accuracy"]), 4),
            "f1": round(float(diff["f1"]), 4),
            "precision": round(float(diff["precision"]), 4),
            "recall": round(float(diff["recall"]), 4),
            "selection_rate": round(float(diff["selection_rate"]), 4),
        }

        return {"by_group": by_group, "difference": difference}
    except Exception:
        return None
