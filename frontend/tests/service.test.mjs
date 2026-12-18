import test from 'node:test'
import assert from 'node:assert/strict'
import { service, toSummary as summary } from '../../backend/service.mjs'
import { sample } from '../lib/schema.mjs'
import { runModel, toApplication } from '../../backend/adapters/model.mjs'
import { explainResult } from '../../backend/adapters/explanation.mjs'
function checkSafe(result){
  assert.equal(result.model,'catboost-v2')
  assert.ok(result.factors.length>0 && result.factors.length<=3)
  assert.deepEqual(Object.keys(result).sort(),['advice','decision','demo_only','factors','model','summary'])
  assert.ok(['template','gigachat'].includes(result.advice.source))
  assert.ok(result.advice.factor===null || result.factors.some(f=>f.key===result.advice.factor&&f.direction==='up'))
  for(const f of result.factors) assert.deepEqual(Object.keys(f).sort(),['direction','explanation','key','label'])
  assert.doesNotMatch(JSON.stringify(result),/internal_audit|shap_log_odds|raw_log_odds|score|contribution|probability/)
}

const api = 'http://localhost/api/reports'
const OWNER='a'.repeat(64), OTHER='b'.repeat(64)
function fixture(){
  const files = new Map(), writes=[]
  const store = {
    get:id=>files.get(id),
    put:entry=>{files.set(entry.id,entry);writes.push(entry.status)},
    list:()=>[...files.values()].map(summary)
  }
  const get=(q='',owner=OWNER)=>service(new Request(api+q),store,owner)
  const post=(body,owner=OWNER)=>service(new Request(api,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}),store,owner)
  return {files,writes,post,get}
}

test('first write contains answers, second contains actual model output',async()=>{
  const {post,files,writes}=fixture()
  const id=crypto.randomUUID()
  const sent=await post({id,answers:{...sample,other:'excluded'}})
  assert.equal(sent.status,200)
  const saved=await sent.json()
  assert.deepEqual(writes,['pending','ready'])
  assert.deepEqual(saved.answers,sample)
  checkSafe(saved.result)
  const {ownerHash,...stored}=files.get(id); assert.equal(ownerHash,OWNER); assert.deepEqual(saved,stored)
  assert.equal((await post({id,answers:sample})).status,200)
  assert.equal((await post({id,answers:{...sample,payment:9}})).status,409)
  assert.equal(writes.length,2)
})
test('unavailable ML preserves answers and retry completes one saved report',async()=>{
  const {post,files,get}=fixture()
  const id=crypto.randomUUID(), url=process.env.ML_SERVICE_URL
  let sent
  try{process.env.ML_SERVICE_URL='http://127.0.0.1:65534';sent=await post({id,answers:sample})}
  finally{process.env.ML_SERVICE_URL=url}
  const failed=await sent.json()
  assert.equal(sent.status,503)
  assert.equal(failed.error,'MODEL_UNAVAILABLE')
  assert.deepEqual(files.get(id).answers,sample)
  const answer=await (await post({id,retry:true})).json()
  assert.equal(failed.createdAt,answer.createdAt)
  assert.equal(answer.id,id)
  assert.equal(answer.status,'ready')
  assert.deepEqual(await (await get('?id='+id)).json(),answer)
  assert.equal((await get()).status,404)
})
test('required fields, category codes, amounts and boolean types',async()=>{
  const {post,files}=fixture()
  const required = ['income','tenure','name_contract_type','amount','payment','income_type','own_car','own_realty']
  for (const change of [...required.map(k=>({[k]:null})),{income:-1},{tenure:1.2},{tenure:-1},{amount:0},{payment:0},{payment:3.5},{name_contract_type:'other'},
    {income_type:'Unknown'},{occupation_type:'IT'},{organization_type:'Other '},{own_realty:'false'},{own_car:1},{goods_price:0},{goods_price:1.5}]){
    assert.equal((await post({id:crypto.randomUUID(),answers:{...sample,...change}})).status,422)
  }
  assert.equal(files.size,0)
})
test('revolving limit stored without legacy or extra fields',async()=>{
  const {post,get}=fixture()
  const answers={...sample,name_contract_type:'Revolving loans',tenure:0}
  const saved=await (await post({id:crypto.randomUUID(),answers:{...answers,term:24,loans:999}})).json()
  assert.equal(saved.schemaVersion,3)
  assert.deepEqual(saved.answers,{...answers,goods_price:null})
  checkSafe(saved.result)
  assert.equal((await get()).status,404)
})
test('free-purpose credit and absent employment preserve explicit nulls',async()=>{
  const {post}=fixture()
  const answers={...sample,income_type:'Unemployed',occupation_type:null,organization_type:null,goods_price:null}
  const saved=await (await post({id:crypto.randomUUID(),answers})).json()
  assert.deepEqual(saved.answers,answers)
})
test('older clients can send five fields, newer forms require the extra selections',async()=>{
  const {post}=fixture()
  const answers={income:80000,tenure:10,name_contract_type:'Cash loans',amount:200000,payment:20000}
  const saved=await (await post({id:crypto.randomUUID(),answers})).json()
  assert.equal(saved.schemaVersion,2)
  assert.deepEqual(saved.answers,answers)
  assert.equal((await post({id:crypto.randomUUID(),schemaVersion:3,answers})).status,422)
})
test('old saved reports still support retry',async()=>{
  const {files,post}=fixture()
  const id=crypto.randomUUID()
  const answers={amount:500000,term:24,tenure:5,loans:10,cards:0,income:90000,late:'no',days:null,expenses:2000}
  files.set(id,{id,ownerHash:OWNER,schemaVersion:1,answers,status:'unavailable'})
  const saved=await (await post({id,retry:true})).json()
  assert.equal(saved.result.model,null)
  assert.deepEqual(saved.answers,answers)
})
test('examples and listing disabled; another browser cannot read, retry or overwrite a report',async()=>{
  const {get,post,files}=fixture()
  assert.equal((await get('?demo=error')).status,404)
  assert.equal((await get('?demo=ready')).status,404)
  assert.equal((await service(new Request(api),null)).status,401)
  assert.equal((await get('?id=../foo')).status,400)
  assert.equal(files.size,0)
  const id=crypto.randomUUID()
  assert.equal((await post({id,answers:sample})).status,200)
  assert.equal((await get('?id='+id,OTHER)).status,404)
  assert.equal((await post({id,retry:true},OTHER)).status,404)
  assert.equal((await post({id,answers:sample},OTHER)).status,404)
  assert.equal((await get()).status,404)
  assert.equal((await get('?id='+id)).status,200)
})
test('conversion and missing values',async()=>{
  const mapped=toApplication({...sample,tenure:12})
  assert.equal(mapped.DAYS_EMPLOYED,-365)
  assert.equal(mapped.FLAG_OWN_CAR,'N')
  assert.equal(mapped.FLAG_OWN_REALTY,'Y')
  const {post}=fixture()
  const res=await (await post({id:crypto.randomUUID(),answers:{...sample, income:0}})).json()
  assert.equal(res.result.model,null)
  const missing=await (await post({id:crypto.randomUUID(),answers:{...sample,occupation_type:null,organization_type:null,goods_price:null}})).json()
  checkSafe(missing.result)
})
test('real model + public explanation respects directions and rejects arbitrary text',async()=>{
  const a=await runModel(sample)
  const b=await runModel({...sample,payment:17000})
  assert.notEqual(a.uncalibrated_risk_probability,b.uncalibrated_risk_probability)
  assert.equal(a.internal_audit.factors.length,15)
  let passed
  const exposed=await explainResult(sample,a,async safe=>{
    passed=safe
    return [{text:'untrusted'}]
  })
  assert.ok(passed.length)
  for(const item of passed)assert.deepEqual(Object.keys(item).sort(),['direction','key','label'])
  checkSafe(exposed)
  assert.doesNotMatch(JSON.stringify(exposed),/untrusted/)
  const publicKeys={AMT_INCOME_TOTAL:'income',AMT_ANNUITY:'payment',AMT_CREDIT:'amount',AMT_GOODS_PRICE:'goods_price',EMPLOYMENT_YEARS:'tenure',CREDIT_INCOME_RATIO:'amount_income',ANNUITY_INCOME_RATIO:'payment_income',ANNUITY_CREDIT_RATIO:'payment_amount',CREDIT_GOODS_RATIO:'amount_goods'}
  const expected=a.internal_audit.factors.filter(f=>publicKeys[f.feature]).slice(0,3)
  assert.deepEqual(exposed.factors.map(f=>[f.key,f.direction]),expected.map(f=>[publicKeys[f.feature],f.shap_log_odds>0?'up':'down']))
})
test('no fallback to synthetic scoring on failed ML auth + retry',async()=>{
  const {post,files}=fixture()
  const token=process.env.ML_INTERNAL_TOKEN,id=crypto.randomUUID()
  try {
    process.env.ML_INTERNAL_TOKEN='x'.repeat(64)
    const r=await post({id,answers:sample})
    assert.equal(r.status,503)
    assert.equal((await r.json()).error,'MODEL_UNAVAILABLE')
    assert.deepEqual(files.get(id).answers,sample)
    assert.equal(files.get(id).result,null)
  } finally {process.env.ML_INTERNAL_TOKEN=token}
  checkSafe((await (await post({id,retry:true})).json()).result)
})
test('HTTP server, persistence, no raw ML data in stored report',async()=>{
  const url='http://127.0.0.1:'+process.env.PORT+'/api/reports'
  const id=crypto.randomUUID()
  const response=await fetch(url,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({id,answers:sample,schemaVersion:3})})
  assert.equal(response.status,200)
  const body=await response.json()
  checkSafe(body.result)
  const cookie=response.headers.get('set-cookie').split(';')[0]
  assert.equal((await fetch(url+'?id='+id)).status,404)
  assert.equal((await fetch(url)).status,404)
  assert.deepEqual(await (await fetch(url+'?id='+id,{headers:{cookie}})).json(),body)
  const {readFile}=await import('node:fs/promises')
  const {join}=await import('node:path')
  const stored=JSON.parse(await readFile(join(process.env.NEYASNO_DATA_DIR,id+'.json'),'utf8'))
  const {ownerHash,...publicStored}=stored; assert.match(ownerHash,/^[a-f0-9]{64}$/); assert.deepEqual(publicStored,body)
  const ml=await fetch(process.env.ML_SERVICE_URL+'/v1/predict',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(toApplication(sample))})
  assert.equal(ml.status,401)
})
test('connection refused preserves answers and supports retry',async()=>{
  const {post,files}=fixture()
  const url=process.env.ML_SERVICE_URL,id=crypto.randomUUID()
  try{
    process.env.ML_SERVICE_URL='http://127.0.0.1:65534'
    const response=await post({id,answers:sample})
    assert.equal(response.status,503)
    assert.equal(files.get(id).status,'unavailable')
    assert.deepEqual(files.get(id).answers,sample)
  } finally {process.env.ML_SERVICE_URL=url}
  checkSafe((await (await post({id,retry:true})).json()).result)
})

test('health checks and internal rejection of extra attributes',async()=>{
  const web=await fetch('http://127.0.0.1:'+process.env.PORT+'/healthz')
  assert.equal(web.status,200)
  assert.equal(await web.text(),'ok')
  const health=await fetch(process.env.ML_SERVICE_URL+'/health')
  assert.equal(health.status,200)
  assert.deepEqual(await health.json(),{status:'ok'})
  const unauthorizedFields=await fetch(process.env.ML_SERVICE_URL+'/v1/predict',{
    method:'POST',headers:{'Content-Type':'application/json','X-Internal-Token':process.env.ML_INTERNAL_TOKEN},
    body:JSON.stringify({...toApplication(sample),CODE_GENDER:'X',CNT_CHILDREN:4,DAYS_BIRTH:-1000})
  })
  assert.equal(unauthorizedFields.status,422)
})