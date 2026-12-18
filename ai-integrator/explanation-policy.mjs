// Check the words the user will actually see, independently of JSON metadata.
// Topic-specific stems prevent mentioning another factor in the same card.
const topics = {
  income: /^(доход|заработ)/,
  tenure: /^(стаж|работ|занятост|трудов|длительност|продолжительност|срок|период|мест|последн|текущ|нынешн)/,
  amount: /^(сумм|кредит|запрош|запраш|лимит|займ|заем|заемн)/,
  payment: /^(платеж|взнос)/,
  goods: /^(товар|цен[аыеуой]|стоимост|покупк|приобретаем)/
}
const required = {
  income:['income'], tenure:['tenure'], amount:['amount'], payment:['payment'],
  goods_price:['goods'], amount_income:['amount','income'], payment_income:['payment','income'],
  payment_amount:['payment','amount'], amount_goods:['amount','goods']
}
const common = new Set((
  'а и но в во при из по к ко на от с со у для за об о относительно как между наравне ' +
  'то что это этот эта эти данного данный данная этого этой этом тот здесь так также именно какую какая какой ' +
  'который которая которое которые которую ваша ваш ваше ваши вашей вашего вашем вы вами ' +
  'его ее их он она они оно тем том того тех то есть чем был была было были ' +
  'когда сколько каждый одного один раз стороны итоге целом учетом том числе прямо непосредственно ' +
  'ее лишь поэтому результате рамках согласно исходя во внимание основании анализе анализ ' +
  'вас вам вашему своим такой такая такое среди собой них заемщик заемщика заемщику заявитель заявителя заявителю случае клиент клиента клиенту'
).split(' '))
// Allow common inflections without fixing a sentence template. Unknown words fail closed.
const general = [
  /^(?:уровень|уровня|уровню|уровнем|уровне)$/,
  /^(относительн|соотнес|сопоставля|отмеча|вычислен|рассматриваем|невыплат|платежам$|составляющ|относящ|представля|данному|заявител|исходн|которых|которой|которого|повлек|привел|способствова|приводит|обусловил|учтено|определен|приходящ)/,
  /^(возникновени|возможн|затруднени|проблем|погашать|погасить|выплачива|возвращать|обслуживани|проанализирова|показыва|расцени|заключил|отметил|указал|свидетельству|видит|выявля|прогнозир|прогноз|определя|сообщил|полагает|сочла)/,
  /^(оцен|модел|риск|трудност|сложност|выплат|погашени|возврат|вероятност|заявк|анкет|данн|указан)/,
  /^(учитыва|учел|учла|учли|учтен|расчет|результат|итог|общ|фактор|показател|влияни|повлия|вклад|внес|внос)/,
  /^(сыгра|роль|значени|отрази|получи|оказал|определ|состав|рассмотр|рассчит|показ|отнес|связан|счита|сторон)/,
  /^(соотношени|отношени|соотнос|сопостав|сравн|дол[яиею]|част[ьи]|размер|величин|объем|равн|ежемесячн|месячн|месяц)/,
  /^(приходится|приходящ|занима|идет|уходит|направля|тратится|отводится|отража|описыва|означа|характеризу)/,
  /^(соответству|сколько|средств|денег|действу|указа|использ|стал|был|наличи|выявил|зафиксирова|установил|пришел|пришла|вывод|находится)/
]
const neutral = word => common.has(word) || general.some(pattern => pattern.test(word))
const up = /^(повысил|повышал|повыша[ею]т|увеличил|увеличива[ею]т|возрос|вырос|повышени|увеличени)/
const down = /^(снизил|снижал|снижа[ею]т|уменьшил|уменьша[ею]т|понизил|снижени|уменьшени)/
const normalized = text => text.toLowerCase().replaceAll('ё','е')
const words = text => normalized(text).match(/[а-я]+/g) || []
const exact = (obj, keys) => obj && typeof obj === 'object' && !Array.isArray(obj) &&
  Object.keys(obj).length === keys.length && keys.every(k => Object.hasOwn(obj,k))

// Only normalise typography for checking. Never rewrite the returned text.
function clean(text) {
  return typeof text === 'string' ? text.replace(/[\s\u00a0\u202f]+/gu,' ').trim() : ''
}
function prose(text, sentences) {
  return text.length >= 20 && text.length <= 350 &&
    /^[А-ЯЁ][а-яёА-ЯЁ ,:«»„“”"—–-]*(?:\. [А-ЯЁ][а-яёА-ЯЁ ,:«»„“”"—–-]*)?\.?$/u.test(text) &&
    text.split('. ').length <= sentences
}
const comparisons = {
  above: /(?:^| )выше (?:базового (?:уровня|значения)|чем (?:на базовом уровне|базовый уровень))(?= |$)/,
  below: /(?:^| )ниже (?:базового (?:уровня|значения)|чем (?:на базовом уровне|базовый уровень))(?= |$)/,
  same: /(?:^| )(?:на базовом уровне|соответствует базовому уровню|равен базовому уровню)(?= |$)/
}
export const expectedLevel = {above:'выше базового уровня',below:'ниже базового уровня',same:'на базовом уровне'}
function summaryError(raw, comparison) {
  const text = clean(raw)
  if (!prose(text,1)) return 'В summary нужно одно короткое предложение на русском без чисел и разметки.'
  let line = words(text).join(' ')
    .replace(/(?:^| )модель оценки(?= |$)/,' оценочная модель')
    .replace(/(?:^| )модели оценки(?= |$)/,' оценочной модели')
    .trim()
  // Check a separate normalized copy. Only a matching adjective attached
  // to risk can supply the sign of a relative comparison.
  const adjective = {
    above: /(?:^| )повышенный (уровень риска|риск)(?= |$)/,
    below: /(?:^| )(?:пониженный|сниженный) (уровень риска|риск)(?= |$)/
  }[comparison]
  line = line.replace(/(?:^| )(выше|ниже) базового$/, ' $1 базового уровня')
  if (adjective?.test(line)) {
    const reference = /(?:^| )(?:относительно базового уровня|по сравнению с базовым уровнем)(?= |$)/
    if (reference.test(line) || comparisons[comparison].test(line)) {
      line = line.replace(adjective,' $1').replace(reference,' '+expectedLevel[comparison]).trim()
    }
  }
  if (!/(?:^| )(?:оценочная модель|оценочной модели|оценочной моделью|оценочную модель)(?: |$)/.test(line))
    return 'В summary укажи, что результат дала оценочная модель.'
  if (!/(?:^| )риск(?:а|е|ом|у)?(?: |$)/.test(line))
    return 'Назови в summary риск трудностей с выплатами.'
  if (!comparisons[comparison]?.test(line))
    return 'В summary нужно сравнение «' + expectedLevel[comparison] + '».'
  // Strip just one matching comparison. An extra comparison or negation is disallowed.
  const rest = line.replace(comparisons[comparison], ' ')
    .replace(/(?:^| )кредитной заявке(?= |$)/g,' заявке ')
    .replace(/(?:^| )по (?:кредиту|займу)(?= |$)/g,' ')
    .replace(/(?:^| )(погашени[а-я]*|возврат[а-я]*) (?:кредита|займа)(?= |$)/g,' $1 ')
    .trim().split(/ +/)
  const summaryWord = /^(невыплат|неплатеж|затруднен|платежам|оплат|платежей$|своевременн|признал|зафиксиров|установлен|характеризу|сообща|отмеча|показыв|продемонстрирова|обнаружил|выявлен|отмети|предполага|полага|согласно|рассматриваем|анализируем|предоставленн|представленн|наше[йм]|определен|является|оказался|находитс|расположен|прогнозируем)/
  if (!rest.every(w=>neutral(w) || summaryWord.test(w)))
    return 'Лишние или незнакомые слова в summary. Укажи только модель, риск трудностей с выплатами и сравнение «' + expectedLevel[comparison] + '».'
  return null
}
function cardError(raw, {key,direction}) {
  const text = clean(raw)
  const groups = required[key]
  if (!groups || !prose(text,2)) return 'Нужны одно-два коротких предложения на русском без чисел и разметки.'
  // These expressions refer to repayment risk, not to an additional factor.
  const checked = normalized(text)
    .replace(/(?:^| )кредитного риска(?= |[.,]|$)/g,' риска')
    .replace(/(?:^| )вероятность (?:возникновения )?(?:проблем|трудностей|сложностей) с выплатами(?= |[.,]|$)/g,' риск')
  const tokens = words(checked)
  if (tokens.some(w=> /^(?:увеличил|уменьшил|снизил|повысил|изменил)(?:ся|ась|ось|ись)$|^(?:вырос|возрос)/.test(w)) ||
      tokens.includes('если') || /(?:его|ее|их) (?:увеличение|снижение|рост|уменьшение)/.test(normalized(text)) || /чем (?:выше|ниже|больше|меньше)|тем (?:выше|ниже|больше|меньше)/.test(normalized(text)))
    return 'Опиши вклад в риск данной заявки. Значение показателя и его изменение неизвестны; не утверждай общую зависимость.'
  const expected = direction === 'up' ? up : down
  const opposite = direction === 'up' ? down : up
  if (tokens.some(w => opposite.test(w) || w === 'не') || tokens.filter(w => expected.test(w)).length !== 1)
    return direction === 'up' ? 'Явно укажи повышение риска без отрицания.' : 'Явно укажи снижение риска без отрицания.'
  if (key === 'payment' && /сумм[а-я]* кредит/.test(normalized(text)))
    return 'Опиши только размер платежа.'
  if (!groups.every(g => tokens.some(w => topics[g].test(w))) ||
      (key === 'tenure' && !tokens.some(w => /^(стаж|длительност|продолжительност|срок|период)/.test(w))) ||
      (groups.includes('amount') && !tokens.some(w => /^(сумм|лимит|размер|объем)/.test(w))) ||
      (groups.includes('goods') && !tokens.some(w => /^(цен|стоимост)/.test(w))))
    return 'Назови показатель из исходного пояснения.'
  if (tokens.some(w => /^(выплатил|выплачен|возвратил|внесите|укажите|рассчитайте|измените|сравните)/.test(w)) ||
      !tokens.every(w => neutral(w) || expected.test(w) ||
        (key === 'payment' && /^(?:сумм|предстоящ)/.test(w)) ||
        (groups.includes('payment') && /^(кредит|кредиту|кредита|кредитом)$/.test(w)) ||
        groups.some(g => topics[g].test(w))))
    return 'Лишние или незнакомые слова. Опиши только показатель из исходного пояснения и его вклад в риск.'
  if (!checked.split('.').some(sentence => {
    const parts = words(sentence)
    return parts.some(w => expected.test(w)) && parts.some(w => /^риск/.test(w))
  })) return 'Свяжи направление влияния и слово «риск» в одном предложении.'
  return null
}
export function inspectAnswer(answer, factors, comparison) {
  if (!exact(answer,['summary','factors']) || !Array.isArray(answer.factors) ||
      answer.factors.length !== factors.length)
    return {error:'Нужен JSON с теми же полями и ключами, что во входном сообщении.'}
  const issues = new Map()
  const summaryIssue = summaryError(answer.summary, comparison)
  if (summaryIssue) issues.set('summary',summaryIssue)
  for (const [i,factor] of factors.entries()) {
    const card = answer.factors[i]
    if (!exact(card,['key','direction','explanation']) || card.key !== factor.key || card.direction !== factor.direction)
      return {error:'Сохрани названия и направления факторов из входных данных.'}
    const issue = cardError(card.explanation, factor)
    if (issue) issues.set(factor.key,issue)
  }
  return {issues}
}

export function validationError(answer, factors, comparison) {
  const {error,issues} = inspectAnswer(answer,factors,comparison)
  return error || [...issues.values()].join(' ') || null
}
