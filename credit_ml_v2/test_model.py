"""Offline smoke tests using only the supplied fictional example."""
import json
import math
import unittest
from pathlib import Path
import numpy as np
import pandas as pd
from catboost import CatBoostClassifier
from features import FEATURES, RAW, make_features
from predict import predict

HERE = Path(__file__).resolve().parent
SAMPLE = json.loads((HERE / "example.json").read_text(encoding="utf-8"))

class ModelTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.model = CatBoostClassifier().load_model(str(HERE / "model.cbm"))

    def test_feature_contract(self):
        self.assertEqual(list(self.model.feature_names_), FEATURES)
        self.assertEqual(list(self.model.classes_), [0, 1])
        self.assertEqual(set(SAMPLE), set(RAW))

    def test_preprocessing(self):
        x = make_features(pd.DataFrame([SAMPLE]))
        self.assertEqual(list(x.columns), FEATURES)
        self.assertAlmostEqual(x.iloc[0]["EMPLOYMENT_YEARS"], -SAMPLE["DAYS_EMPLOYED"]/365.25)
        self.assertAlmostEqual(x.iloc[0]["ANNUITY_CREDIT_RATIO"], SAMPLE["AMT_ANNUITY"]/SAMPLE["AMT_CREDIT"])
        missing = make_features(pd.DataFrame([{**SAMPLE, "DAYS_EMPLOYED": 365243, "AMT_GOODS_PRICE": None, "OCCUPATION_TYPE": None}]))
        self.assertTrue(np.isnan(missing.iloc[0]["EMPLOYMENT_YEARS"]))
        self.assertTrue(np.isnan(missing.iloc[0]["CREDIT_GOODS_RATIO"]))
        self.assertEqual(missing.iloc[0]["OCCUPATION_TYPE"], "__MISSING__")

    def test_shap(self):
        result = predict(SAMPLE, model=self.model)
        self.assertTrue(result["demo_only"])
        self.assertIsNone(result["decision"])
        audit = result["internal_audit"]
        self.assertEqual(set(f["feature"] for f in audit["factors"]), set(FEATURES))
        raw = audit["raw_log_odds"]
        self.assertAlmostEqual(audit["base_log_odds"]+sum(f["shap_log_odds"] for f in audit["factors"]), raw, places=6)
        self.assertAlmostEqual(1/(1+math.exp(-raw)), result["uncalibrated_risk_probability"], places=8)

    def test_explicit_missing(self):
        result = predict({**SAMPLE, "AMT_GOODS_PRICE": None, "OCCUPATION_TYPE": None}, model=self.model)
        self.assertTrue(0 <= result["uncalibrated_risk_probability"] <= 1)
        self.assertIsNone(result["decision"])

    def test_missing_key(self):
        incomplete = dict(SAMPLE)
        incomplete.pop("AMT_CREDIT")
        with self.assertRaises(ValueError):
            predict(incomplete, model=self.model)

if __name__ == "__main__":
    unittest.main(verbosity=2)
