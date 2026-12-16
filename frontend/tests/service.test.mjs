import test from 'node:test'
import assert from 'node:assert/strict'
import { service, summary } from '../lib/service.mjs'
import { sample } from '../lib/schema.mjs'
import { predict } from '../ml/predict.mjs'

const api = 'http://localhost/api/reports'
function fixture(){
  const files = new Map(), writes=[]
  const store = {
    get:id=>files.get(id),
    put:entry=>{files.set(entry.id,entry);writes.push(entry.status)},
    list:()=>[...files.values()].map(summary)
  }
  const get=(q='')=>service(new Request(api+q),store)
  const post=body=>service(new Request(api,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}),store)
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
  assert.deepEqual(saved.result,predict(sample))
  assert.deepEqual(saved,files.get(id))
  assert.equal((await post({id,answers:sample})).status,200)
  assert.equal((await post({id,answers:{...sample,payment:9}})).status,409)
  assert.equal(writes.length,2)
})
test('unavailable API returns 503, retry completes one saved report',async()=>{
  const {post,files,get}=fixture()
  const id=crypto.randomUUID()
  const sent=await post({id,answers:sample,simulateFailure:true})
  const failed=await sent.json()
  assert.equal(sent.status,503)
  assert.equal(failed.error,'BANK_UNAVAILABLE')
  assert.deepEqual(files.get(id).answers,sample)
  const answer=await (await post({id,retry:true})).json()
  assert.equal(failed.createdAt,answer.createdAt)
  assert.equal(answer.id,id)
  assert.equal(answer.status,'ready')
  assert.deepEqual(await (await get('?id='+id)).json(),answer)
  assert.equal((await (await get()).json()).length,1)
})
test('five required fields and strict type validation',async()=>{
  const {post,files}=fixture()
  for (const change of [...Object.keys(sample).map(k=>({[k]:null})),{income:-1},{tenure:1.2},{tenure:-1},{amount:0},{payment:0},{payment:3.5},{name_contract_type:'other'}]){
    assert.equal((await post({id:crypto.randomUUID(),answers:{...sample,...change}})).status,422)
  }
  assert.equal(files.size,0)
})
test('revolving limit stored without legacy or extra fields',async()=>{
  const {post,get}=fixture()
  const answers={...sample,name_contract_type:'Revolving loans',tenure:0}
  const saved=await (await post({id:crypto.randomUUID(),answers:{...answers,term:24,loans:999}})).json()
  assert.equal(saved.schemaVersion,2)
  assert.deepEqual(saved.answers,answers)
  assert.deepEqual(saved.result,predict(answers))
  const [item]=await (await get()).json()
  assert.equal(item.name_contract_type,answers.name_contract_type)
  assert.equal(item.amount,answers.amount)
  assert.ok(!('term' in item))
})
test('old saved reports still support retry',async()=>{
  const {files,post}=fixture()
  const id=crypto.randomUUID()
  const answers={amount:500000,term:24,tenure:5,loans:10,cards:0,income:90000,late:'no',days:null,expenses:2000}
  files.set(id,{id,schemaVersion:1,answers,status:'unavailable'})
  const saved=await (await post({id,retry:true})).json()
  assert.equal(saved.result.model,'budget-logit-1')
  assert.deepEqual(saved.answers,answers)
})
test('examples never write, owner scope required for personal reports',async()=>{
  const {get,files}=fixture()
  assert.equal((await get('?demo=error')).status,503)
  assert.equal((await get('?demo=ready')).status,200)
  assert.equal((await service(new Request(api),null)).status,401)
  assert.equal((await get('?id=../foo')).status,400)
  assert.equal(files.size,0)
})
test('model produces different results for different answers',()=>{
  const low = predict({...sample,amount:50000,payment:4000,income:170000,tenure:120})
  assert.equal(low.level,'low')
  assert.equal(predict(sample).level,'high')
  for(const field of ['income','amount','payment','tenure']){
    assert.notEqual(predict({...sample,[field]:1}).score,predict(sample).score)
  }
  assert.deepEqual(predict({...sample,name_contract_type:'Revolving loans'}),predict(sample))
})
