import numpy as np
import pandas as pd
BASE = ['AMT_INCOME_TOTAL','DAYS_EMPLOYED','NAME_CONTRACT_TYPE','AMT_CREDIT','AMT_ANNUITY']
EXTRA = ['NAME_INCOME_TYPE','AMT_GOODS_PRICE','OCCUPATION_TYPE','ORGANIZATION_TYPE','FLAG_OWN_CAR','FLAG_OWN_REALTY']
RAW = BASE + EXTRA
CATS = ['NAME_CONTRACT_TYPE','NAME_INCOME_TYPE','OCCUPATION_TYPE','ORGANIZATION_TYPE','FLAG_OWN_CAR','FLAG_OWN_REALTY']
RATIOS = ['CREDIT_INCOME_RATIO','ANNUITY_INCOME_RATIO','ANNUITY_CREDIT_RATIO','CREDIT_GOODS_RATIO']
FEATURES = ['EMPLOYMENT_YEARS' if c=='DAYS_EMPLOYED' else c for c in RAW] + RATIOS

def make_features(raw):
    x=raw[RAW].copy()
    days=pd.to_numeric(x.pop('DAYS_EMPLOYED'),errors='raise')
    x['EMPLOYMENT_YEARS']=-days.where(days<=0)/365.25
    for col in CATS:
        x[col]=x[col].fillna('__MISSING__').astype(str)
    for col in ['AMT_INCOME_TOTAL','AMT_CREDIT','AMT_ANNUITY','AMT_GOODS_PRICE']:
        x[col]=pd.to_numeric(x[col],errors='raise')
    def ratio(a,b): return x[a]/x[b].where(x[b]>0)
    x['CREDIT_INCOME_RATIO']=ratio('AMT_CREDIT','AMT_INCOME_TOTAL')
    x['ANNUITY_INCOME_RATIO']=ratio('AMT_ANNUITY','AMT_INCOME_TOTAL')
    x['ANNUITY_CREDIT_RATIO']=ratio('AMT_ANNUITY','AMT_CREDIT')
    x['CREDIT_GOODS_RATIO']=ratio('AMT_CREDIT','AMT_GOODS_PRICE')
    return x[FEATURES].replace([np.inf,-np.inf],np.nan)
