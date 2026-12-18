// Only public, positively contributing factors may trigger advice. No numerical thresholds,
// predictions about changing one feature, or promises of approval.
const choices = {
  income: ['Сверьте указанный доход с документами и фактическими поступлениями.', 'Проверьте, что в анкете указан регулярный месячный доход, а не разовые поступления.'],
  tenure: ['Сверьте стаж в анкете с датой начала работы у текущего работодателя.', 'Проверьте, что стаж указан в полных месяцах на последнем месте работы.'],
  amount: ['Пересмотрите запрашиваемую сумму: отделите необходимые расходы от необязательных.', 'Проверьте, соответствует ли сумма кредита вашей фактической потребности.'],
  payment: ['Сопоставьте будущий месячный платёж с остатком бюджета после обязательных расходов.', 'Уточните у кредитора полный размер ежемесячного платежа и оцените его доступность.'],
  goods_price: ['Сверьте стоимость товара в анкете с актуальной ценой покупки.', 'Проверьте, включены ли в цену товара только необходимые для покупки позиции.'],
  amount_income: ['Пересмотрите необходимую сумму кредита с учётом регулярного дохода и расходов.', 'Сравните запрашиваемую сумму с бюджетом и определите, какая часть покупки действительно необходима.'],
  payment_income: ['Вычтите обязательные расходы и действующие платежи из дохода, затем сравните остаток с новым платежом.', 'Проверьте, остаётся ли после нового платежа достаточно средств на обязательные расходы и непредвиденные траты.'],
  payment_amount: ['Уточните у кредитора график платежей и полную стоимость кредита.', 'Сверьте ежемесячный платёж с условиями кредита и оцените общую стоимость выплат.'],
  amount_goods: ['Сверьте запрашиваемую сумму с ценой покупки и уточните состав финансируемых расходов.', 'Проверьте, какие расходы входят в сумму кредита помимо стоимости товара.']
}
const general = 'Проверьте точность анкеты и сопоставьте будущий платёж с бюджетом после обязательных расходов.'
export async function makeAdvice(factors, compose, timeoutMs=1500) {
  const factor = factors.find(f=>f.direction==='up' && Object.hasOwn(choices,f.key))
  if (!factor) return {source:'template',factor:null,text:general}
  const options = choices[factor.key]
  if (compose && timeoutMs > 0) {
    const controller = new AbortController()
    let timer
    try {
      const selected=await Promise.race([compose(factor,options,{signal:controller.signal}),new Promise(resolve=>{timer=setTimeout(()=>{controller.abort();resolve(null)},timeoutMs)})])
      if (Number.isInteger(selected) && selected>=0 && selected<options.length)
        return {source:'gigachat',factor:factor.key,text:options[selected]}
    } catch {} finally {clearTimeout(timer)}
  }
  return {source:'template',factor:factor.key,text:options[0]}
}
export function displayAdvice(advice,factors) {
  if (!advice || !['template','gigachat'].includes(advice.source)) return undefined
  if (advice.factor===null && advice.text===general && advice.source==='template') return {source:advice.source,factor:null,text:general}
  if (!factors.some(f=>f.key===advice.factor && f.direction==='up') || !choices[advice.factor]?.includes(advice.text)) return undefined
  return {source:advice.source,factor:advice.factor,text:advice.text}
}
