import https from 'node:https'
import {randomUUID} from 'node:crypto'
import {readFileSync, existsSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {resolve} from 'node:path'
import {parseEnv} from 'node:util'
import {expectedLevel} from './explanation-policy.mjs'

const root = fileURLToPath(new URL('../../', import.meta.url))
const envPath = resolve(root, '.env')
const env = {...(existsSync(envPath) ? parseEnv(readFileSync(envPath, 'utf8')) : {}), ...process.env}
const key = (env.GIGACHAT_AUTH_KEY || env.GIGACHAT_CREDENTIALS || '').trim()
const mode = env.GIGACHAT_MODE || (key ? 'real' : 'mock')
const oauth = 'https://ngw.devices.sberbank.ru:9443/api/v2/oauth'
const chat = 'https://api.giga.chat/v1/chat/completions'
// Definitions are public meanings, independent of the model's training or thresholds.
const definitions = {
  income:'Доход, указанный в анкете, за месяц.',
  tenure:'Продолжительность работы на последнем месте работы.',
  amount:'Запрошенная сумма кредита.',
  payment:'Размер ежемесячного платежа.',
  goods_price:'Стоимость товара, указанная в анкете.',
  amount_income:'Соотношение запрошенной суммы и месячного дохода.',
  payment_income:'Доля ежемесячного платежа в месячном доходе.',
  payment_amount:'Соотношение ежемесячного платежа и запрошенной суммы.',
  amount_goods:'Соотношение запрошенной суммы и стоимости товара.'
}
const instruction = [
  'Ты редактор русского текста. Перефразируй готовые утверждения пользователя своими словами, чтобы они звучали естественно и понятно.',
  'Все утверждения описывают только одну рассчитанную заявку. Сохрани их смысл. Не анализируй причины и не дополняй утверждения.',
  'В summary сохрани одно предложение об оценочной модели и общем риске относительно базового уровня. Не переноси туда причины из explanations.',
  'Каждое пояснение должно назвать свой показатель и его фактический вклад в риск этой заявки.',
  'В пояснении можно менять порядок слов и использовать одно или два предложения. Риск — то, что повышается или снижается; сведений об изменении самого показателя нет.',
  'Никаких общих закономерностей, советов, предположений о значениях показателей, дополнительных причин или чисел.',
  'Верни только JSON той же структуры, что и исходный текст, с теми же ключами. Меняй лишь текстовые значения.'
].join('\n')
const repairInstruction = [
  'Аккуратно отредактируй русский текст в JSON. Сохрани все ключи.',
  'Каждую строку перефразируй отдельно, меняя только порядок слов и нейтральные синонимы. Если не уверен в формулировке, сохрани исходное утверждение без изменений.',
  'Не добавляй выводы, причины, предположения о росте или снижении показателей.',
  'Верни только те поля, которые есть во входном JSON. Если есть summary, сохрани слова «оценочная модель» и сравнение с базовым уровнем.',
  'В каждом explanation сохрани название показателя и глагол повышения или снижения именно риска этой заявки.',
  'Ответь только JSON.'
].join('\n')

function factsFor(factors, comparison) {
  return {
    summary:'Оценочная модель определила риск трудностей с выплатами ' + expectedLevel[comparison] + '.',
    explanations:Object.fromEntries(factors.map(({key,label,direction})=>{
      const impact = 'В этой заявке данный показатель ' + (direction === 'up' ? 'повысил' : 'снизил') + ' оценку риска.'
      return [key, (definitions[key] || label + '.') + ' ' + impact]
    }))
  }
}

// The v1 endpoint expects schema and strict directly under response_format.
function responseFormat(input) {
  function objectShape(value) {
    const properties = Object.fromEntries(Object.entries(value).map(([name,field]) =>
      [name, typeof field === 'string' ? {type:'string'} : objectShape(field)]))
    return {type:'object',properties,required:Object.keys(properties),additionalProperties:false}
  }
  return {type:'json_schema',schema:objectShape(input),strict:true}
}

function parseExplanation(content, factors) {
  const keys = factors.map(f=>f.key)
  const object = value => value && typeof value === 'object' && !Array.isArray(value)
  let answer
  try {
    answer = JSON.parse(content)
    if (typeof answer === 'string') answer = JSON.parse(answer)
  } catch { return {} }
  if (!object(answer)) return {}
  // Accept unambiguous flat responses from deployments without strict JSON support.
  if (!Object.hasOwn(answer,'explanations') && Object.keys(answer).every(k=>k==='summary'||keys.includes(k))) {
    const {summary,...explanations} = answer
    answer = {summary,explanations}
  }
  if (Object.keys(answer).some(k=>k!=='summary' && k!=='explanations')) return {}
  const cards = object(answer.explanations) ? answer.explanations : {}
  if (Object.keys(cards).some(key=>!keys.includes(key))) return {}
  return {
    summary:answer.summary,
    factors:factors.map(({key,direction}) => ({key,direction,explanation:cards[key]}))
  }
}

function post(url, headers, body, signal) {
  const ca = env.GIGACHAT_CA_BUNDLE_FILE
    ? readFileSync(resolve(root, env.GIGACHAT_CA_BUNDLE_FILE)) : undefined
  return new Promise((accept, reject) => {
    const req = https.request(url, {method:'POST', headers, signal, ca, rejectUnauthorized:true}, res => {
      res.on('error', reject)
      if (res.statusCode !== 200) {
        res.resume()
        reject(Object.assign(new Error('HTTP error'), {status:res.statusCode}))
        return
      }
      let data = ''
      res.setEncoding('utf8')
      res.on('data', chunk => {
        data += chunk
        if (data.length > 65536) res.destroy(new Error('Oversized response'))
      })
      res.on('end', () => {
        try { accept(JSON.parse(data)) } catch (error) { reject(error) }
      })
    })
    req.on('error', reject)
    req.end(body)
  })
}

export function createGenerator(send, credentials) {
  let cached
  let structured = true
  let pending
  async function getToken() {
    if (cached && Date.now() < cached.expires - 30000) return cached.token
    if (!pending) {
      const basic = credentials.includes(':') ? Buffer.from(credentials).toString('base64') : credentials
      pending = send(oauth, {
        Authorization:'Basic ' + basic, RqUID:randomUUID(),
        'Content-Type':'application/x-www-form-urlencoded'
      }, new URLSearchParams({scope:env.GIGACHAT_SCOPE || 'GIGACHAT_API_PERS'}).toString(),
      AbortSignal.timeout(4000)).then(data => {
        const token = data.access_token
        let expires = Number(data.expires_at)
        if (expires < 1e11) expires *= 1000
        if (typeof token !== 'string' || !token.trim() || !Number.isFinite(expires) || expires <= Date.now())
          throw new Error('Invalid OAuth response')
        cached = {token, expires}
        return token
      }).finally(() => { pending = undefined })
    }
    return pending
  }

  async function generate(factors, {signal, comparison, correction, missing}) {
    if (!credentials || !factors.length) return null
    const input = factsFor(factors, comparison)
    if (missing) {
      if (!missing.has('summary')) delete input.summary
      for (const key of Object.keys(input.explanations)) {
        if (!missing.has(key)) delete input.explanations[key]
      }
      if (!Object.keys(input.explanations).length) delete input.explanations
    }
    const messages = [{role:'system',content:correction ? repairInstruction + '\nИсправь ошибки: ' + correction : instruction}]
    messages.push({role:'user',content:JSON.stringify(input)})
    const payload = {
      model:env.GIGACHAT_MODEL || 'GigaChat-2',
      messages,
      temperature:correction ? 0.1 : 0.4, max_tokens:600
    }
    let refreshed = false
    let useSchema = structured
    while (true) {
      const body = JSON.stringify(useSchema ? {...payload,response_format:responseFormat(input)} : payload)
      const token = await getToken()
      signal.throwIfAborted()
      try {
        const data = await send(chat, {
          Authorization:'Bearer ' + token, 'Content-Type':'application/json'
        }, body, signal)
        if (!useSchema) structured = false
        const choice = data.choices?.[0]
        if (choice?.finish_reason !== 'stop' || typeof choice.message?.content !== 'string') return null
        const content = choice.message.content.trim().replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/i, '$1')
        return parseExplanation(content, factors)
      } catch (error) {
        if (useSchema && [400,422].includes(error.status)) {
          // A legacy deployment can reject response_format. Retry the same facts once.
          useSchema = false
          continue
        }
        if (error.status !== 401 || refreshed) throw error
        refreshed = true
        if (cached?.token === token) cached = undefined
      }
    }
  }
  generate.selectAdvice = async (factor, options, {signal}) => {
    if (!credentials) return null
    const token = await getToken()
    signal.throwIfAborted()
    const result = await send(chat, {
      Authorization:'Bearer ' + token, 'Content-Type':'application/json'
    }, JSON.stringify({
      model:env.GIGACHAT_MODEL || 'GigaChat-2', temperature:0, max_tokens:20,
      messages:[
        {role:'system',content:'Выбери наиболее уместный безопасный совет для указанного фактора. Верни только JSON {"index":0} или {"index":1}. Не сочиняй совет.'},
        {role:'user',content:JSON.stringify({factor:factor.label, options})}
      ]
    }), signal)
    const choice=result.choices?.[0]
    if(choice?.finish_reason!=='stop')return null
    const value=JSON.parse(choice.message.content)
    return Object.keys(value).length===1 && Number.isInteger(value.index) ? value.index : null
  }
  return generate

}

export const generateExplanation = createGenerator(post, mode === 'real' ? key : '')
export const gigachatEnabled = mode === 'real' && Boolean(key)
