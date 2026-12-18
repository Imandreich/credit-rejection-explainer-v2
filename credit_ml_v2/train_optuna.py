"""Offline historic-dataset experiment, not a real-lending decision system."""
import argparse
import hashlib
import json
from pathlib import Path

import catboost
import numpy as np
import optuna
import pandas as pd
import sklearn
from catboost import CatBoostClassifier, Pool
from sklearn.metrics import average_precision_score, brier_score_loss, roc_auc_score
from sklearn.model_selection import train_test_split

from features import CATS, FEATURES, RAW, make_features

HERE = Path(__file__).resolve().parent
SEED = 42


def metrics(y, p):
    return {
        "roc_auc": float(roc_auc_score(y, p)),
        "average_precision": float(average_precision_score(y, p)),
        "brier_score": float(brier_score_loss(y, p)),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("csv", type=Path)
    parser.add_argument("--baseline", type=Path, required=True)
    parser.add_argument("--trials", type=int, default=6)
    parser.add_argument("--threads", type=int, default=6)
    parser.add_argument("--max-iterations", type=int, default=800)
    args = parser.parse_args()
    df = pd.read_csv(args.csv, usecols=["SK_ID_CURR", "TARGET", *RAW])
    if not df.SK_ID_CURR.is_unique or set(df.TARGET.unique()) != {0, 1}:
        raise ValueError("Unexpected dataset identity or target")
    tr, rest = train_test_split(df.index, test_size=.30, random_state=SEED, stratify=df.TARGET)
    va, te = train_test_split(rest, test_size=.50, random_state=SEED, stratify=df.loc[rest, "TARGET"])
    xtr = make_features(df.loc[tr])
    xva = make_features(df.loc[va])
    ytr, yva = df.loc[tr, "TARGET"], df.loc[va, "TARGET"]
    train = Pool(xtr, ytr, cat_features=CATS)
    val = Pool(xva, yva, cat_features=CATS)
    baseline = CatBoostClassifier().load_model(str(args.baseline))
    if list(baseline.feature_names_) != FEATURES:
        raise ValueError("Baseline feature contract mismatch")
    v1_val = metrics(yva, baseline.predict_proba(val)[:, 1])
    print("V1 validation:", v1_val, flush=True)
    best = None
    best_path = HERE / "model.cbm"
    records = []
    fixed = dict(iterations=args.max_iterations, loss_function="Logloss", eval_metric="AUC",
                 random_seed=SEED, thread_count=args.threads, verbose=False, allow_writing_files=False)
    study = optuna.create_study(direction="maximize", sampler=optuna.samplers.TPESampler(seed=SEED, n_startup_trials=2))
    study.enqueue_trial(dict(depth=6, learning_rate=.06, l2_leaf_reg=3.0, random_strength=1.0, border_count=254))
    study.enqueue_trial(dict(depth=7, learning_rate=.08, l2_leaf_reg=5.0, random_strength=.5, border_count=128))
    def objective(trial):
        nonlocal best
        sampled = dict(
            depth=trial.suggest_int("depth", 5, 7),
            learning_rate=trial.suggest_float("learning_rate", .04, .12, log=True),
            l2_leaf_reg=trial.suggest_float("l2_leaf_reg", 1.0, 15.0, log=True),
            random_strength=trial.suggest_float("random_strength", .1, 2.0),
            border_count=trial.suggest_categorical("border_count", [128, 254]),
        )
        model = CatBoostClassifier(**fixed, **sampled)
        model.fit(train, eval_set=val, use_best_model=True, early_stopping_rounds=60)
        result = metrics(yva, model.predict_proba(val)[:, 1])
        result.update(trial=trial.number, trees=int(model.tree_count_), **sampled)
        records.append(result)
        pd.DataFrame(records).to_csv(HERE / "optuna_trials.csv", index=False)
        trial.set_user_attr("trees", int(model.tree_count_))
        if best is None or result["roc_auc"] > best["roc_auc"]:
            best = result.copy()
            model.save_model(str(best_path))
        print("Trial:", json.dumps(result), flush=True)
        return result["roc_auc"]
    study.optimize(objective, n_trials=args.trials, n_jobs=1)
    if best is None:
        raise RuntimeError("No completed trial")
    v2 = CatBoostClassifier().load_model(str(best_path))
    # Evaluate both models only after selection; test is a reused historical
    # holdout (previous iterations examined this dataset), not external validation.
    xt = make_features(df.loc[te])
    yt = df.loc[te, "TARGET"]
    test = Pool(xt, yt, cat_features=CATS)
    v1_test = metrics(yt, baseline.predict_proba(test)[:, 1])
    v2_test = metrics(yt, v2.predict_proba(test)[:, 1])
    report = {
        "scope": "offline educational benchmark; not suitable for real credit decisions",
        "target": "Home Credit TARGET=1; not actual rejection label",
        "seed": SEED,
        "split": {"train": len(tr), "validation": len(va), "test": len(te), "test_positive_rate": float(yt.mean())},
        "test_note": "Historical holdout on a dataset used in earlier experiments; not independent external validation.",
        "selection_metric": "validation ROC-AUC",
        "trial_count": len(records),
        "features": FEATURES,
        "best_trial": best,
        "fixed_parameters": fixed,
        "v1": {"validation": v1_val, "test": v1_test},
        "v2": {"validation": metrics(yva, v2.predict_proba(val)[:, 1]), "test": v2_test},
        "calibrated": False,
        "versions": {"catboost": catboost.__version__, "optuna": optuna.__version__, "sklearn": sklearn.__version__, "pandas": pd.__version__, "numpy": np.__version__},
        "dataset_sha256": hashlib.file_digest(args.csv.open("rb"), "sha256").hexdigest(),
        "baseline_sha256": hashlib.file_digest(args.baseline.open("rb"), "sha256").hexdigest(),
        "model_sha256": hashlib.file_digest(best_path.open("rb"), "sha256").hexdigest(),
    }
    (HERE / "metrics.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    pd.DataFrame({"feature": FEATURES, "importance": v2.feature_importances_}).sort_values("importance", ascending=False).to_csv(HERE / "importance.csv", index=False)
    print("FINAL:", json.dumps(report, indent=2), flush=True)


if __name__ == "__main__":
    main()
