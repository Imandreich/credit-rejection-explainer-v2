"""Private, demo-only CatBoost HTTP service. Never expose to the browser."""
import json
import os
import secrets
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Annotated, Literal

from catboost import CatBoostClassifier
from fastapi import Depends, FastAPI, Header, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field, field_validator

from features import FEATURES
from predict import predict

HERE = Path(__file__).resolve().parent
CATEGORIES = json.loads((HERE / 'categories.json').read_text(encoding='utf-8'))
MODEL_VERSION = 'catboost-v2'
Money = Annotated[float, Field(gt=0, le=999_999_999, allow_inf_nan=False)]

class Application(BaseModel):
    model_config = ConfigDict(extra='forbid', strict=True)
    AMT_INCOME_TOTAL: Money
    DAYS_EMPLOYED: Annotated[int, Field(ge=-36525, le=0)]
    NAME_CONTRACT_TYPE: Literal['Cash loans', 'Revolving loans']
    AMT_CREDIT: Money
    AMT_ANNUITY: Money
    NAME_INCOME_TYPE: str
    AMT_GOODS_PRICE: Money | None
    OCCUPATION_TYPE: str | None
    ORGANIZATION_TYPE: str | None
    FLAG_OWN_CAR: Literal['Y', 'N']
    FLAG_OWN_REALTY: Literal['Y', 'N']

    @field_validator('NAME_INCOME_TYPE', 'OCCUPATION_TYPE', 'ORGANIZATION_TYPE')
    @classmethod
    def known_category(cls, value, info):
        if value is not None and value not in CATEGORIES[info.field_name]:
            raise ValueError('unknown category; see categories.json')
        return value

@asynccontextmanager
async def lifespan(app: FastAPI):
    token = os.environ.get('ML_INTERNAL_TOKEN', '')
    if len(token) < 32 or not token.isascii():
        raise RuntimeError('Set ML_INTERNAL_TOKEN to an ASCII secret of at least 32 characters')
    raw_threshold = os.environ.get('ML_DEMO_THRESHOLD')
    threshold = None if raw_threshold is None else float(raw_threshold)
    if threshold is not None and not 0 < threshold < 1:
        raise RuntimeError('ML_DEMO_THRESHOLD must be strictly between 0 and 1')
    model = CatBoostClassifier()
    model.load_model(str(HERE / 'model.cbm'))
    if list(model.feature_names_) != FEATURES or list(model.classes_) != [0, 1]:
        raise RuntimeError('Unexpected model feature order or class mapping')
    app.state.model = model
    app.state.token = token
    app.state.threshold = threshold
    yield

app = FastAPI(title='Neyasno private ML service', version='2.0.0', lifespan=lifespan,
              docs_url=None, redoc_url=None, openapi_url=None)

async def authenticate(request: Request, x_internal_token: Annotated[str | None, Header()] = None):
    if not secrets.compare_digest((x_internal_token or '').encode(), request.app.state.token.encode()):
        raise HTTPException(status_code=401, detail='Unauthorized')

@app.exception_handler(RequestValidationError)
async def validation_error(request: Request, exc: RequestValidationError):
    # Avoid echoing raw financial inputs or internal exception context.
    return JSONResponse(status_code=422, content={'error': 'VALIDATION_ERROR', 'fields': [
        {'field': '.'.join(map(str, e['loc'])), 'message': e['msg']} for e in exc.errors()
    ]})

@app.get('/health')
def health():
    return {'status': 'ok'}

@app.post('/v1/predict', dependencies=[Depends(authenticate)])
def score(application: Application, request: Request):
    try:
        result = predict(application.model_dump(), model=request.app.state.model)
    except Exception:
        # Do not send model details or submitted values in server errors.
        raise HTTPException(status_code=500, detail='MODEL_ERROR') from None
    probability = result['uncalibrated_risk_probability']
    threshold = request.app.state.threshold
    result['model_version'] = MODEL_VERSION
    result['decision'] = None if threshold is None else ('approved' if probability < threshold else 'rejected')
    result['decision_policy'] = 'not_configured' if threshold is None else 'experimental_demo_threshold'
    return result
