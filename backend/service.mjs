import {displayAdvice} from './adapters/advice.mjs'
import { normalize, validate, sample, versionOf } from './schema.mjs';
import { runModel } from './adapters/model.mjs';
import { explainResult, incomplete } from './adapters/explanation.mjs';
import { toSummary } from './storage/summary.mjs';

const validId = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const json = (body, status = 200) => Response.json(body, {
  status,
  headers: { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' }
});

async function analyze(entry, simulateFailure) {
  // A controlled failure switch is used only by the demo and automated tests.
  if (simulateFailure) {
    return { ...entry, status: 'unavailable', error: 'BANK_UNAVAILABLE', result: null };
  }

  let result
  if (entry.schemaVersion !== 3 || entry.answers.income === 0) {
    result = incomplete()
  } else {
    // Reserve a second for storage and transport within the client's 15s timeout.
    const started = performance.now()
    const model = await runModel(entry.answers)
    const remaining = 14000 - (performance.now() - started)
    result = await explainResult(entry.answers, model, undefined, Math.min(10000, remaining))
  }
  return {
    ...entry,
    status: 'ready',
    error: null,
    result
  };
}

// Older reports may contain raw scores. Never forward their old result object.
function forDisplay(entry) {
  if(entry.status!=='ready') return {...entry,result:null}
  const r=entry.result
  if (!r?.demo_only || !Array.isArray(r.factors)) return {...entry,result:incomplete()}
  const {demo_only,model,decision,summary}=r
  const factors=r.factors.map(({key,label,direction,explanation})=>({key,label,direction,explanation}))
  return {...entry,result:{demo_only,model,decision,summary,factors,advice:displayAdvice(r.advice,factors)}}
}
function respond(entry) {
  if (entry.status === 'unavailable') {
    return json({
      ...entry,
      error: 'BANK_UNAVAILABLE',
      message: 'Сервис временно недоступен. Ответы сохранены, запрос можно повторить.'
    }, 503);
  }
  return json(entry);
}

export async function service(req, store) {
  try {
    const query = new URL(req.url).searchParams;

    if (req.method === 'GET') {
      if (query.has('demo')) {
        const entry = {
          id: 'sample',
          number: '004213',
          createdAt: null,
          answers: sample,
          schemaVersion: 3
        };
        try { return respond(await analyze(entry, query.get('demo') === 'error')); }
        catch {return json({...entry, status:'unavailable',error:'MODEL_UNAVAILABLE',result:null},503)}
      }

      if (!store) return json({ error: 'AUTH' }, 401);
      if (!query.has('id')) {
        const items = await store.list();
        return json(items.sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
      }

      const id = query.get('id');
      if (!validId.test(id)) return json({ error: 'INVALID_ID' }, 400);
      const found = await store.get(id);
      return found ? json(forDisplay(found)) : json({ error: 'NOT_FOUND' }, 404);
    }

    if (!store) return json({ error: 'AUTH' }, 401);
    if (req.method !== 'POST') return json({ error: 'METHOD' }, 405);
    if (req.headers.get('sec-fetch-site') === 'cross-site') return json({ error: 'ORIGIN' }, 403);
    if (req.headers.get('content-type')?.split(';')[0] !== 'application/json') {
      return json({ error: 'TYPE' }, 415);
    }
    if (Number(req.headers.get('content-length')) > 8192) return json({ error: 'SIZE' }, 413);

    const raw = await req.text();
    if (raw.length > 8192) return json({ error: 'SIZE' }, 413);

    let data;
    try {
      data = JSON.parse(raw);
    } catch {
      return json({ error: 'JSON' }, 400);
    }

    const id = data?.id;
    if (typeof id !== 'string' || !validId.test(id)) return json({ error: 'INVALID_ID' }, 400);

    let entry = await store.get(id);
    if (data.retry === true) {
      if (!entry) return json({ error: 'NOT_FOUND' }, 404);
    } else {
      const version = versionOf(data.answers ?? {});
      const fields = validate(data.answers, data.schemaVersion === 3 ? 3 : version);
      if (Object.keys(fields).length) return json({
        error: 'VALIDATION_ERROR',
        message: 'Проверьте заполнение анкеты.',
        fields
      }, 422);

      const answers = normalize(data.answers);
      if (entry && JSON.stringify(answers) !== JSON.stringify(entry.answers)) {
        return json({ error: 'CONFLICT' }, 409);
      }

      if (!entry) {
        entry = {
          schemaVersion: version,
          id,
          number: id.slice(0, 8).toUpperCase(),
          createdAt: new Date().toISOString(),
          answers,
          status: 'pending',
          result: null,
          error: null
        };
        // First persist the user's answers. A later model failure must not lose them.
        await store.put(entry);
      }
    }

    if (entry.status === 'ready') return json(forDisplay(entry));

    try {
      const report = await analyze(entry, data.retry !== true && data.simulateFailure === true);
      await store.put(report);
      return respond(report);
    } catch (error) {
      const unavailable = {
        ...entry,
        status: 'unavailable',
        error: 'MODEL_UNAVAILABLE',
        result: null
      };
      await store.put(unavailable);
      return json({
        ...unavailable,
        error: 'MODEL_UNAVAILABLE',
        message: 'Не удалось получить результат модели. Ответы сохранены, запрос можно повторить.'
      }, 503);
    }
  } catch {
    return json({ error: 'SERVICE_UNAVAILABLE' }, 503);
  }
}

export { toSummary };
