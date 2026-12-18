import argparse,json,math
from pathlib import Path
import numpy as np
import pandas as pd
from catboost import CatBoostClassifier,Pool
from features import RAW,CATS,FEATURES,make_features
HERE=Path(__file__).resolve().parent

def predict(application,model=None):
    missing=set(RAW)-set(application)
    if missing: raise ValueError(f'Missing fields: {sorted(missing)}; use null for unknown optional values')
    if model is None:
        model=CatBoostClassifier();model.load_model(str(HERE/'model.cbm'))
    x=make_features(pd.DataFrame([application]))
    pool=Pool(x,cat_features=CATS)
    p=float(model.predict_proba(pool)[0,1])
    raw=float(model.predict(pool,prediction_type='RawFormulaVal')[0])
    shap=model.get_feature_importance(pool,type='ShapValues')[0]
    if not np.isclose(shap.sum(),raw,atol=1e-6): raise RuntimeError('SHAP additivity failed')
    factors=[dict(feature=c,shap_log_odds=float(v),direction='increases_risk' if v>0 else 'decreases_risk' if v<0 else 'neutral') for c,v in zip(FEATURES,shap[:-1])]
    return dict(demo_only=True,uncalibrated_risk_probability=p,decision=None,internal_audit=dict(base_log_odds=float(shap[-1]),raw_log_odds=raw,factors=sorted(factors,key=lambda f:abs(f['shap_log_odds']),reverse=True)))
if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('json_file');args=parser.parse_args()
    print(json.dumps(predict(json.loads(Path(args.json_file).read_text(encoding='utf-8'))),ensure_ascii=False,indent=2))
