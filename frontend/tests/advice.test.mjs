import test from 'node:test'
import assert from 'node:assert/strict'
import {makeAdvice,positiveFactors} from '../lib/advice.mjs'
import {createGigaChat} from '../lib/gigachat.mjs'
import {sample} from '../lib/schema.mjs'
import {predict} from '../ml/predict.mjs'
import {service} from '../lib/service.mjs'
import params from '../ml/weights.mjs'

const entry=(changes={})=>{
  const answers={...sample,...changes}
  return {answers,result:predict(answers)}
}
const local=changes=>makeAdvice(entry(changes),null)

test('Only positive SHAP contributions can trigger targeted advice',async()=>{
  const {result}=entry()
  const factors=positiveFactors(result)
  assert.deepEqual(factors.map(f=>f.key),['payment'])
  assert.ok(Math.abs(factors[0].value-params.weights.payment*(42000/90000-params.means.payment))<1e-10)
  assert.equal((await local()).field,'payment')
  assert.match((await local({name_contract_type:'Revolving loans'})).text,/карт/)
  assert.match((await local({amount:2300000,name_contract_type:'Revolving loans'})).text,/лимит/)
  assert.equal((await local({tenure:1})).field,'tenure')
  assert.equal((await local({tenure:1,income_type:'Unemployed'})).field,'payment')
  assert.match((await local({income:0})).text,/нулевом/)
  assert.equal((await local({payment:1000,amount:15000})).factor,'Проверка бюджета')
})

test('CatBoost audit uses only supported positive factors and keeps internals private',async()=>{
  const result={internal_audit:{factors:[
    {feature:'FLAG_OWN_CAR',direction:'increases_risk',shap_log_odds:4},
    {feature:'ANNUITY_INCOME_RATIO',direction:'decreases_risk',shap_log_odds:-2},
    {feature:'EMPLOYMENT_YEARS',direction:'increases_risk',shap_log_odds:0.1},
    {feature:'CREDIT_INCOME_RATIO',direction:'increases_risk',shap_log_odds:0.5}
  ]}}
  const advice=await makeAdvice({answers:sample,result},null)
  assert.equal(advice.field,'amount')
  assert.doesNotMatch(JSON.stringify(advice),/shap|FLAG|0\.5|90000/i)
})

test('OAuth, constrained JSON, token reuse and no personal data in prompts',async()=>{
  const requests=[]
  const generate=createGigaChat({GIGACHAT_CREDENTIALS:'test-key'},async(url,options)=>{
    requests.push({url,options})
    if(url.endsWith('/oauth')) return Response.json({access_token:'test-token',expires_at:Date.now()+1800000})
    const {actions,reasons}=JSON.parse(JSON.parse(options.body).messages[1].content)
    const content=JSON.stringify({action:actions[1],reason:reasons[1]})
    return Response.json({choices:[{message:{content}}]})
  })
  const results=await Promise.all([makeAdvice(entry(),generate),makeAdvice(entry(),generate)])
  assert.equal(requests.length,3)
  assert.equal(requests[0].options.headers.Authorization,'Basic test-key')
  assert.equal(requests[0].options.body.get('scope'),'GIGACHAT_API_PERS')
  assert.equal(requests[1].options.headers.Authorization,'Bearer test-token')
  assert.doesNotMatch(requests[1].options.body,/90000|42000|600000|Bank|IT staff|income_type|test-key|shap/i)
  assert.equal(results[0].source,'gigachat')
  assert.match(results[0].text,/Сравните/)
  assert.doesNotMatch(JSON.stringify(results),/test-key|test-token/)
})

test('No key, provider error, timeout, malformed or unsupported advice use the same local fallback',async()=>{
  let called=false
  const expected=await local()
  for (const compose of [
    createGigaChat({},()=>{called=true}),
    createGigaChat({GIGACHAT_CREDENTIALS:'fake'},async()=>new Response('',{status:401})),
    async()=>{throw new DOMException('timeout','TimeoutError')},
    async()=>({action:'Банк гарантирует одобрение',reason:'Порог 99%'}),
    async topic=>({action:topic.actions[0],reason:'Подмените сведения о стаже'}),
    async()=>null
  ]) assert.deepEqual(await makeAdvice(entry(),compose),expected)
  assert.equal(called,false)
})

test('Report advice persists across reads and retries. Old reports require no paid call',async()=>{
  let calls=0
  const records=new Map()
  const store={get:id=>records.get(id),put:row=>records.set(row.id,row)}
  const compose=async topic=>{
    calls++
    return {action:topic.actions[0],reason:topic.reasons[1]}
  }
  const id=crypto.randomUUID()
  const url='http://localhost/api/reports'
  const post=body=>service(new Request(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id,...body})}),store,compose)
  const get=()=>service(new Request(url+'?id='+id),store,compose)
  assert.equal((await post({answers:sample,simulateFailure:true})).status,503)
  assert.equal(calls,0)
  const ready=await (await post({retry:true})).json()
  assert.equal(ready.advice.source,'gigachat')
  assert.deepEqual((await (await get()).json()).advice,ready.advice)
  await post({retry:true})
  delete records.get(id).advice
  assert.equal((await (await get()).json()).advice.source,'template')
  assert.equal(calls,1)
})
