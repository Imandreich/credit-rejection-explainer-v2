import {planExplanation} from './gigachat.mjs'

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
function describe(key,a,variant) {
  const num=n=>new Intl.NumberFormat('ru-RU',{maximumFractionDigits:2}).format(n)
  const money=n=>num(n)+' ₽'
  const percent=(n,d)=>num(100*n/d)+'%'
  const sum=a.name_contract_type==='Revolving loans'?'Лимит':'Сумма кредита'
  const statement={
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
  return variant==='b'?statement+' Расчёт основан на данных анкеты.':statement
}

export async function explainResult(answers, model, planner=planExplanation) {
  const audit=model.internal_audit
  const safe=audit.factors
    .filter(f=>allowed.has(f.feature) && Math.abs(f.shap_log_odds)>1e-8 &&
      (answers.goods_price!=null || !['CREDIT_GOODS_RATIO','AMT_GOODS_PRICE'].includes(f.feature)))
    .sort((a,b)=>Math.abs(b.shap_log_odds)-Math.abs(a.shap_log_odds))
    .slice(0,3).map(f=>{
      const [key,label]=allowed.get(f.feature)
      return {key,label,direction:f.shap_log_odds>0?'up':'down'}
    })
  let plan=null
  const ctrl=new AbortController()
  let timer
  try {
    const fallback=new Promise(resolve=>{
      timer=setTimeout(()=>{ctrl.abort();resolve(null)},1800)
    })
    const answer=await Promise.race([planner(structuredClone(safe),{signal:ctrl.signal}),fallback])
    if(Array.isArray(answer) && answer.length===safe.length && safe.every((f,i)=>
      answer[i]?.key===f.key && answer[i].direction===f.direction && ['a','b'].includes(answer[i].phrase)))
      plan=answer
  } catch {} finally {clearTimeout(timer)}
  const factors=safe.map((f,i)=>({...f,explanation:describe(f.key,answers,plan?.[i].phrase)}))
  const delta=audit.raw_log_odds-audit.base_log_odds
  const comparison=Math.abs(delta)<1e-8?'на базовом уровне':delta>0?'выше базового уровня':'ниже базового уровня'
  return {
    demo_only:true,
    model:'catboost-v2',
    decision:['approved','rejected'].includes(model.decision)?model.decision:null,
    summary:'Оценка риска трудностей с выплатами '+comparison+' модели.',
    factors
  }
}

export function incomplete() {
  return {demo_only:true,model:null,decision:null,factors:[],
    summary:'Данных для расчёта недостаточно. Для этого примера нужны положительный доход и полная анкета версии 3.'}
}
