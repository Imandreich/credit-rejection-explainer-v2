// The demo passes amounts in dataset units, with no undocumented currency conversion.
export function toApplication(a) {
  return {
    AMT_INCOME_TOTAL: a.income,
    DAYS_EMPLOYED: -Math.round(a.tenure * 365.25 / 12),
    NAME_CONTRACT_TYPE: a.name_contract_type,
    AMT_CREDIT: a.amount,
    AMT_ANNUITY: a.payment,
    NAME_INCOME_TYPE: a.income_type,
    AMT_GOODS_PRICE: a.goods_price,
    OCCUPATION_TYPE: a.occupation_type,
    ORGANIZATION_TYPE: a.organization_type,
    FLAG_OWN_CAR: a.own_car ? 'Y' : 'N',
    FLAG_OWN_REALTY: a.own_realty ? 'Y' : 'N'
  }
}

export async function runModel(answers) {
  const token = process.env.ML_INTERNAL_TOKEN
  if (!token || token.length < 32) throw new Error('Missing internal token')
  const url = new URL('/v1/predict', process.env.ML_SERVICE_URL || 'http://127.0.0.1:8001')
  if (url.hostname !== '127.0.0.1' || url.protocol !== 'http:') throw new Error('Local ML only')
  const response = await fetch(url, {
    method:'POST', redirect:'error', signal:AbortSignal.timeout(10000),
    headers:{'Content-Type':'application/json','X-Internal-Token':token},
    body:JSON.stringify(toApplication(answers))
  })
  if (!response.ok) throw new Error('ML unavailable: ' + response.status)
  const data = await response.json()
  const audit = data.internal_audit
  if (data.model_version !== 'catboost-v2' || data.demo_only !== true ||
      !Number.isFinite(audit?.raw_log_odds) || !Number.isFinite(audit?.base_log_odds) ||
      !Array.isArray(audit.factors) || audit.factors.length !== 15 ||
      new Set(audit.factors.map(f => f.feature)).size !== 15 ||
      audit.factors.some(f => !Number.isFinite(f.shap_log_odds)) ||
      Math.abs(audit.factors.reduce((s,f)=>s+f.shap_log_odds,audit.base_log_odds)-audit.raw_log_odds)>1e-5)
    throw new Error('Invalid internal model result')
  return data
}
