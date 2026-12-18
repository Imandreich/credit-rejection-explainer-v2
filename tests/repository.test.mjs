import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {normalize, sample, validate} from '../backend/schema.mjs'
import {toApplication} from '../backend/adapters/model.mjs'
import {explainResult} from '../backend/adapters/explanation.mjs'
import {makeAdvice} from '../backend/adapters/advice.mjs'
import {service} from '../backend/service.mjs'

const hidden = {gender:'X', sex:'X', age:40, children:3, family_members:5, CODE_GENDER:'X', DAYS_BIRTH:-1000}
const noLLM = async () => null
const fixture = (...factors) => ({
  internal_audit: {base_log_odds:0, raw_log_odds:factors.reduce((a,f)=>a+f[1],0),
    factors:factors.map(([feature,shap_log_odds])=>({feature,shap_log_odds}))}
})
const owner = 'a'.repeat(64), other = 'b'.repeat(64)
const url = 'http://localhost/api/reports'
function storeFixture() {
  const entries = new Map()
  const store = {get:id=>entries.get(id),put:e=>entries.set(e.id,e)}
  const get=(id,session=owner)=>service(new Request(url+'?id='+id),store,session)
  const post=(body,session=owner)=>service(new Request(url,{method:'POST',
    headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}),store,session)
  return {entries,get,post}
}

test('01: анкета соответствует 11 полям',()=>{
  assert.equal(Object.keys(sample).length,11)
  assert.deepEqual(validate(sample),{})
  assert.deepEqual(normalize(sample),sample)
})
test('02: запрещённые и лишние поля исключены из анкеты и ML',()=>{
  const answers=normalize({...sample,...hidden})
  assert.deepEqual(answers,sample)
  const result=toApplication(answers)
  assert.equal(Object.keys(result).length,11)
  Object.keys(hidden).forEach(key=>assert.ok(!Object.hasOwn(result,key)))
})
test('03: некорректные числа и категории отклоняются',()=>{
  for (const [k,v] of [['income',-1],['payment',0],['tenure',1.5],['own_car','false'],['name_contract_type','unknown']])
    assert.ok(Object.hasOwn(validate({...sample,[k]:v}),k))
})
test('04: возобновляемый кредит не передаёт цену товара',()=>{
  const answers=normalize({...sample,name_contract_type:'Revolving loans'})
  assert.equal(answers.goods_price,null)
  assert.equal(toApplication(answers).AMT_GOODS_PRICE,null)
})
test('05: преобразование единиц и пропусков соответствует контракту',()=>{
  const a=toApplication({...sample,tenure:12,occupation_type:null,organization_type:null})
  assert.equal(a.DAYS_EMPLOYED,-365)
  assert.equal(a.AMT_INCOME_TOTAL,sample.income)
  assert.equal(a.FLAG_OWN_CAR,'N')
  assert.equal(a.FLAG_OWN_REALTY,'Y')
  assert.equal(a.OCCUPATION_TYPE,null)
})
test('06: артефакт модели совпадает с SHA-256 в метриках',async()=>{
  const model=await readFile(new URL('../credit_ml_v2/model.cbm',import.meta.url))
  const metrics=JSON.parse(await readFile(new URL('../credit_ml_v2/metrics.json',import.meta.url),'utf8'))
  assert.equal(createHash('sha256').update(model).digest('hex'),metrics.model_sha256)
  assert.equal(metrics.features.length,15)
})
test('07: отбор SHAP ограничен тремя разрешёнными факторами и сохраняет знак',async()=>{
  const m=fixture(['FLAG_OWN_CAR',8],['AMT_CREDIT',-0.8],['AMT_ANNUITY',0.7],['AMT_INCOME_TOTAL',0.6],['EMPLOYMENT_YEARS',0.1])
  const report=await explainResult(sample,m,noLLM)
  assert.deepEqual(report.factors.map(f=>[f.key,f.direction]),[['amount','down'],['payment','up'],['income','up']])
  assert.doesNotMatch(JSON.stringify(report),/FLAG_OWN_CAR|shap_log_odds|raw_log_odds|probability/)
})
test('08: отсутствие цены исключает оба ценовых фактора',async()=>{
  const m=fixture(['AMT_GOODS_PRICE',3],['CREDIT_GOODS_RATIO',2],['AMT_CREDIT',1])
  const r=await explainResult({...sample,goods_price:null},m,noLLM)
  assert.deepEqual(r.factors.map(f=>f.key),['amount'])
})
test('09: неизвестный фактор и неподтверждённое направление не попадают в карточку',async()=>{
  const m=fixture(['AMT_CREDIT',1])
  const r=await explainResult(sample,m,async()=>({
    summary:'Ваш возраст стал причиной отказа.',
    factors:[{key:'amount',direction:'down',explanation:'Возраст снизил риск.'}]
  }))
  assert.equal(r.factors[0].direction,'up')
  assert.doesNotMatch(JSON.stringify(r),/возраст|Возраст|причиной отказа/)
})
test('10: неверный индекс рекомендации приводит к локальному тексту',async()=>{
  const choices=[{key:'amount',direction:'down'},{key:'payment_income',direction:'up'}]
  const result=await makeAdvice(choices,async()=>999)
  assert.equal(result.source,'template')
  assert.equal(result.factor,'payment_income')
  assert.equal((await makeAdvice([{key:'amount',direction:'down'}])).factor,null)
})
test('11: чужая сессия не получает или не перезаписывает разбор',async()=>{
  const {post,get}=storeFixture()
  const id=crypto.randomUUID()
  assert.equal((await post({id,answers:{...sample,income:0}})).status,200)
  assert.equal((await get(id)).status,200)
  assert.equal((await get(id,other)).status,404)
  assert.equal((await post({id,retry:true},other)).status,404)
})
test('12: нулевой доход обрабатывается без ML, без бесконечности и решения банка',async()=>{
  const {post,entries}=storeFixture()
  const id=crypto.randomUUID()
  const r=await post({id,answers:{...sample,income:0}})
  assert.equal(r.status,200)
  const saved=await r.json()
  assert.equal(saved.status,'ready')
  assert.equal(saved.result.model,null)
  assert.equal(saved.result.decision,null)
  assert.deepEqual(saved.result.factors,[])
  assert.equal(entries.get(id).answers.income,0)
})
