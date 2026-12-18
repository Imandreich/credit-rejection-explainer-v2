import params from '../ml/weights.mjs'
import {createGigaChat} from './gigachat.mjs'

const generate=createGigaChat()

// Exact interventional SHAP in log-odds space for the additive linear model.
// The reference is the mean of each transformed training feature, not a bank cutoff.
export function positiveFactors(result) {
  const audit=result.internal_audit?.factors
  if (Array.isArray(audit)) {
    const keys=new Map([
      ['ANNUITY_INCOME_RATIO','payment'],['CREDIT_INCOME_RATIO','amount'],
      ['EMPLOYMENT_YEARS','tenure']
    ])
    return audit.filter(f=>keys.has(f.feature) && f.direction==='increases_risk'
      && Number.isFinite(f.shap_log_odds) && f.shap_log_odds>0)
      .map(f=>({key:keys.get(f.feature),value:f.shap_log_odds}))
      .sort((a,b)=>b.value-a.value)
  }
  if (result.model!==params.version || !result.features) return []
  return Object.keys(params.weights).map(key=>({
    key, value:params.weights[key]*(result.features[key]-params.means[key])
  })).filter(f=>Number.isFinite(f.value) && f.value>0).sort((a,b)=>b.value-a.value)
}

const topics={
  payment:{
    factor:'Платёж относительно дохода',
    actions:['Попробуйте уменьшить сумму кредита.', 'Сравните ежемесячные платежи для двух разных сумм кредита.'],
    reasons:['При той же ставке и сроке меньшая сумма снизит ежемесячный платёж.', 'Если ставка и срок останутся прежними, на платёж будет уходить меньшая часть дохода.']
  },
  amount:{
    factor:'Сумма кредита относительно дохода',
    actions:['Проверьте, можно ли обойтись меньшей суммой кредита.', 'Пересчитайте сумму кредита с учётом только необходимых расходов.'],
    reasons:['Так вы сможете оценить, сколько нужно занять для вашей цели.', 'При той же ставке и сроке уменьшение суммы кредита снизит платёж.']
  },
  limit:{
    factor:'Кредитный лимит относительно дохода',
    actions:['Подумайте, хватит ли вам меньшего кредитного лимита.', 'Сравните запрошенный лимит с суммой, которая вам действительно нужна.'],
    reasons:['Ориентируйтесь на сумму, которую сможете вернуть без ущерба для обязательных расходов.', 'Уточните у банка, как размер задолженности влияет на минимальный платёж.']
  },
  cardPayment:{
    factor:'Платёж по карте относительно дохода',
    actions:['Проверьте, как банк рассчитывает минимальный платёж по карте.', 'Уточните размер платежа при меньшей сумме покупок в кредит.'],
    reasons:['Сравните его с суммой, которая остаётся после обязательных расходов.', 'Так будет проще оценить, какую часть дохода придётся выделить на погашение долга.']
  },
  tenure:{
    factor:'Стаж на текущем месте работы',
    actions:['Проверьте стаж в анкете по дате начала работы.', 'Сверьте указанный стаж с трудовым договором.'],
    reasons:['Учитывайте полные месяцы на последнем месте работы на дату заявки.', 'Если вы указали общий стаж, пересчитайте срок работы у текущего работодателя.']
  }
}

function template(factor,text,field='income') {
  return {source:'template',factor,text,field}
}

export async function makeAdvice({answers,result}, compose=generate) {
  if (answers.income===0) return template('Доход в анкете',
    'Проверьте указанный доход. При нулевом доходе нельзя рассчитать, какую его долю составит платёж.')
  const card=answers.name_contract_type==='Revolving loans'
  const top=positiveFactors(result).find(({key})=>key!=='tenure' ||
    ['Working','Commercial associate','State servant','Businessman'].includes(answers.income_type))
  if (!top || result.level==='low') return template('Проверка бюджета',
    'Вычтите из дохода обязательные расходы и платежи по другим кредитам. Проверьте, хватит ли остатка на новый платёж и непредвиденные траты.')
  const key=card ? ({payment:'cardPayment',amount:'limit'}[top.key] ?? top.key) : top.key
  const topic=topics[key]
  try {
    const suggestion=await compose?.(topic)
    if (topic.actions.includes(suggestion?.action) && topic.reasons.includes(suggestion?.reason)) {
      return {source:'gigachat',field:top.key,factor:topic.factor,text:suggestion.action+' '+suggestion.reason}
    }
  } catch {
    // An unavailable or malformed response must never fail the report.
  }
  return template(topic.factor,topic.actions[0]+' '+topic.reasons[0],top.key)
}
