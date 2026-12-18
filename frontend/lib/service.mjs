import { normalize, validate, sample, versionOf } from './schema.mjs'
import { makeAdvice } from './advice.mjs'
import { predict } from '../ml/predict.mjs'

const validId = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/
const json = (body,status=200) => Response.json(body,{status,headers:{
  'Cache-Control':'private, no-store', 'X-Content-Type-Options':'nosniff'
}})
export const summary = ({id,number,createdAt,status,answers}) => ({
  id,number,createdAt,status,amount:answers.amount,
  ...('term' in answers ? {term:answers.term} : {name_contract_type:answers.name_contract_type})
})

// Only a simulated connection. The adapter has no access to the application.
async function bankStub(unavailable) {
  return new Response(null,{status:unavailable ? 503 : 204})
}

async function withAdvice(entry,compose) {
  if (entry.status!=='ready' || entry.advice) return entry
  const advice=await makeAdvice(entry,compose)
  return {...entry,advice}
}

async function analyze(entry, offline, compose) {
  const bank = await bankStub(offline)
  if (!bank.ok) return {...entry,status:'unavailable',error:'BANK_UNAVAILABLE',result:null}
  const result = predict(entry.answers)
  return withAdvice({...entry,status:'ready',error:null,result},compose)
}
const respond = entry => json(entry, entry.status === 'unavailable' ? 503 : 200)

export async function service(req, store, compose) {
  try {
    const query = new URL(req.url).searchParams
    if(req.method === 'GET') {
      if(query.has('demo')) {
        const entry = {id:'sample',number:'004213',createdAt:null,answers:sample}
        return respond(await analyze(entry,query.get('demo')==='error',compose))
      }
      if (!store) return json({error:'AUTH'},401)
      if(!query.has('id')) {
        const items = await store.list()
        return json(items.sort((a,b)=>b.createdAt.localeCompare(a.createdAt)))
      }
      const id = query.get('id')
      if (!validId.test(id)) return json({error:'INVALID_ID'},400)
      const found = await store.get(id)
      return found ? json(await withAdvice(found,null)) : json({error:'NOT_FOUND'},404)
    }
    if (!store) return json({error:'AUTH'},401)
    if (req.method !== 'POST') return json({error:'METHOD'},405)
    if (req.headers.get('sec-fetch-site')==='cross-site') return json({error:'ORIGIN'},403)
    if (req.headers.get('content-type')?.split(';')[0] !== 'application/json') return json({error:'TYPE'},415)
    if (Number(req.headers.get('content-length'))>8192) return json({error:'SIZE'},413)
    const raw = await req.text()
    if(raw.length>8192) return json({error:'SIZE'},413)
    let data
    try { data = JSON.parse(raw) } catch { return json({error:'JSON'},400) }
    const id = data?.id
    if(typeof id!=='string' || !validId.test(id)) return json({error:'INVALID_ID'},400)
    let entry = await store.get(id)
    if (data.retry === true) {
      if (!entry) return json({error:'NOT_FOUND'},404)
    } else {
      const schemaVersion = versionOf(data.answers ?? {})
      const fields = validate(data.answers, data.schemaVersion === 3 ? 3 : schemaVersion)
      if(Object.keys(fields).length) return json({error:'INVALID',fields},422)
      const answers = normalize(data.answers)
      if(entry && JSON.stringify(answers)!==JSON.stringify(entry.answers)) return json({error:'CONFLICT'},409)
      if(!entry) {
        entry = {
          schemaVersion,id,number:id.slice(0,8).toUpperCase(),createdAt:new Date().toISOString(),
          answers, status:'pending', result:null, error:null
        }
        // Persist first. A calculation failure can be retried from the stored answers.
        await store.put(entry)
      }
    }
    if(entry.status==='ready') return json(await withAdvice(entry,null))
    const report = await analyze(entry, !data.retry && data.simulateFailure===true, compose)
    await store.put(report)
    return respond(report)
  } catch {
    return json({error:'SERVICE_UNAVAILABLE'},503)
  }
}
