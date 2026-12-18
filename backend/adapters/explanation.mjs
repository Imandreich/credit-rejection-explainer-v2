import {makeAdvice} from './advice.mjs'
import {generateExplanation, gigachatEnabled} from './gigachat.mjs'
import {expectedLevel, inspectAnswer} from './explanation-policy.mjs'

const allowed = new Map([
  ['AMT_INCOME_TOTAL',['income','Доход']],
  ['EMPLOYMENT_YEARS',['tenure','Стаж на последнем месте работы']],
  ['AMT_CREDIT',['amount','Запрошенная сумма']],
  ['AMT_ANNUITY',['payment','Размер платежа']],
  ['AMT_GOODS_PRICE',['goods_price','Стоимость товара']],
  ['CREDIT_INCOME_RATIO',['amount_income','Сумма относительно дохода']],
  ['ANNUITY_INCOME_RATIO',['payment_income','Платёж относительно дохода']],
  ['ANNUITY_CREDIT_RATIO',['payment_amount','Платёж относительно суммы кредита']],
  ['CREDIT_GOODS_RATIO',['amount_goods','Сумма кредита относительно цены товара']]
])
function localExplanation(key,a) {
  const num=n=>new Intl.NumberFormat('ru-RU',{maximumFractionDigits:2}).format(n)
  const money=n=>num(n)+' ₽'
  const percent=(n,d)=>num(100*n/d)+'%'
  const sum=a.name_contract_type==='Revolving loans'?'Лимит':'Сумма кредита'
  return {
    income:()=> 'В анкете указан доход '+money(a.income)+' в месяц.',
    tenure:()=> 'Стаж на последнем месте работы составил '+num(a.tenure)+' мес.',
    amount:()=> sum+' по заявке составляет '+money(a.amount)+'.',
    payment:()=> 'Предварительный ежемесячный платёж составляет '+money(a.payment)+'.',
    goods_price:()=> 'В анкете указана стоимость покупки '+money(a.goods_price)+'.',
    amount_income:()=> sum+' составляет '+num(a.amount/a.income)+' месячных доходов по анкете.',
    payment_income:()=> 'Платёж '+money(a.payment)+' составляет '+percent(a.payment,a.income)+' указанного дохода за месяц.',
    payment_amount:()=> 'Платёж '+money(a.payment)+' составляет '+percent(a.payment,a.amount)+' от суммы '+money(a.amount)+'. Показатель описывает долю платежа в запрошенной сумме.',
    amount_goods:()=> sum+' составляет '+percent(a.amount,a.goods_price)+' от указанной цены товара.'
  }[key]()
}

export async function requestExplanation(safe, comparison, generate, timeoutMs = 10000, onRejected, maxAttempts = 2) {
  if (timeoutMs <= 0 || !safe.length || (generate === generateExplanation && !gigachatEnabled)) return null
  const controller = new AbortController()
  let timer
  const timeout = new Promise(resolve => {
    timer = setTimeout(() => { controller.abort(); resolve(null) }, timeoutMs)
  })
  // Hold on to each verified string even if a later request fails or times out.
  const accepted = new Map()
  const missing = new Set(['summary',...safe.map(f=>f.key)])
  let reason = 'empty response'
  let correction
  try {
    for (let attempt = 0; attempt < maxAttempts && missing.size; attempt++) {
      const answer = await Promise.race([
        generate(structuredClone(safe), {signal:controller.signal, comparison, correction, missing:new Set(missing)}),
        timeout
      ])
      if (controller.signal.aborted) { reason = 'timeout'; break }
      if (!answer) break
      const {error,issues} = inspectAnswer(answer,safe,comparison)
      if (error) {
        correction = error
        reason = 'invalid JSON structure'
      } else {
        for (const key of missing) {
          if (issues.has(key)) continue
          const text = key === 'summary' ? answer.summary : answer.factors.find(f=>f.key===key).explanation
          accepted.set(key,text)
          missing.delete(key)
        }
        if (!missing.size) break
        correction = [...missing].map(key=>key+' — '+issues.get(key)).join(' ')
        reason = 'unverified text'
      }
      onRejected?.(attempt + 1,correction,answer)
    }
  } catch (error) {
    reason = controller.signal.aborted ? 'timeout' : error?.status || error?.code || error?.name || 'error'
  } finally {
    clearTimeout(timer)
  }
  if (generate === generateExplanation) {
    if (!missing.size) console.info('[GigaChat] validated')
    else if (accepted.size) console.warn('[GigaChat] partial. Local fields:',[...missing].join(', '),'—',reason)
    else console.warn('[GigaChat] fallback:',reason)
  }
  if (!accepted.size) return null
  return {
    summary:accepted.get('summary'),
    factors:safe.map(({key,direction})=>({key,direction,explanation:accepted.get(key)}))
  }
}

export async function explainResult(answers, model, generate=generateExplanation, budgetMs) {
  const audit=model.internal_audit
  const safe=audit.factors
    .filter(f=>allowed.has(f.feature) && Math.abs(f.shap_log_odds)>1e-8 &&
      (answers.goods_price!=null || !['CREDIT_GOODS_RATIO','AMT_GOODS_PRICE'].includes(f.feature)))
    .sort((a,b)=>Math.abs(b.shap_log_odds)-Math.abs(a.shap_log_odds))
    .slice(0,3).map(f=>{
      const [key,label]=allowed.get(f.feature)
      return {key,label,direction:f.shap_log_odds>0?'up':'down'}
    })
  const delta=audit.raw_log_odds-audit.base_log_odds
  const comparison=Math.abs(delta)<1e-8?'same':delta>0?'above':'below'
  const started = performance.now()
  const budget = budgetMs ?? 10000
  const generated = await requestExplanation(safe, comparison, generate, Math.max(0,budget-(generate===generateExplanation && gigachatEnabled ? 2000 : 0)))
  const factors = safe.map((factor, i) => ({
    ...factor,
    explanation: generated?.factors[i].explanation ?? localExplanation(factor.key, answers)
  }))
  return {
    demo_only:true,
    model:'catboost-v2',
    decision:['approved','rejected'].includes(model.decision)?model.decision:null,
    summary:generated?.summary ?? 'Оценочная модель определила риск трудностей с выплатами '+expectedLevel[comparison]+'.',
    factors,
    advice:await makeAdvice(safe, generate===generateExplanation && gigachatEnabled ? generate.selectAdvice : undefined, Math.min(2000,Math.max(0,budget-(performance.now()-started))))
  }
}

export function incomplete() {
  return {demo_only:true,model:null,decision:null,factors:[],
    summary:'Данных для расчёта недостаточно. Для этого примера нужны положительный доход и полная анкета версии 3.'}
}
