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
  assert.equal((await post({id,answers:{...sample,term:9}})).status,409)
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
test('required fields, units, unknown and conditional arrears',async()=>{
  const {post,files}=fixture()
  for (const change of [{days:null},{days:750},{term:0},{expenses:-100},{income:null},{loans:2.1},{cards:''},{tenure:-1},{amount:0},{late:'maybe'}]){
    assert.equal((await post({id:crypto.randomUUID(),answers:{...sample,...change}})).status,422)
  }
  assert.equal(files.size,0)
  for(const late of ['no','unknown']){
    const entry=await (await post({id:crypto.randomUUID(),answers:{...sample,late,loans:0,cards:0}})).json()
    assert.equal(entry.answers.days,null)
    assert.equal(entry.result.features.late,0)
  }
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
  const low = predict({...sample,amount:50000,term:48,income:170000,late:'no',cards:0,loans:0,tenure:120})
  assert.equal(low.level,'low')
  assert.equal(predict(sample).level,'high')
})
