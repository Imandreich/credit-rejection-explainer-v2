import {gigachatEnabled, generateExplanation} from './adapters/gigachat.mjs'
import {requestExplanation} from './adapters/explanation.mjs'

const examples = [
  ['above', [['payment_income','Платёж относительно дохода','up']]],
  ['below', [['payment_amount','Платёж относительно суммы кредита','down'],['payment_income','Платёж относительно дохода','up'],['amount_income','Сумма относительно дохода','down']]],
  ['above', [['income','Доход','down'],['amount','Запрошенная сумма','up'],['payment','Размер платежа','up']]],
  ['below', [['tenure','Стаж на последнем месте работы','down'],['goods_price','Стоимость товара','up'],['amount_goods','Сумма кредита относительно цены товара','down']]]
]

// Only these synthetic fixtures may be previewed. No rejected user data in server logs.
function diagnostic(attempt, rule, rejected) {
  console.error('Попытка',attempt,'—',rule)
  if (!process.argv.includes('--debug')) return
  const preview = value => typeof value === 'string'
    ? value.replace(/[^а-яА-ЯёЁ .,:—–-]/gu, '·').slice(0,350) : 'нет текста'
  if (rejected?.summary !== undefined) console.error('summary →', preview(rejected.summary))
  for (const card of rejected?.factors ?? [])
    if (card.explanation !== undefined) console.error(card.key,'→',preview(card.explanation))
}

if (!gigachatEnabled) {
  console.error('Укажите GIGACHAT_MODE=real и GIGACHAT_AUTH_KEY в .env')
  process.exitCode = 1
} else {
  const cases = process.argv.includes('--all') ? examples : examples.slice(0,1)
  let complete = 0
  for (const [comparison,rows] of cases) {
    const factors = rows.map(([key,label,direction])=>({key,label,direction}))
    console.log('Проверка',comparison,rows.map(row=>row[0]).join(', '))
    const answer = await requestExplanation(factors,comparison,generateExplanation,10000,diagnostic)
    if (answer?.summary && answer.factors.every(f=>f.explanation)) {
      complete++
      console.log('GigaChat OK')
    } else {
      console.error(answer ? 'Часть полей требует локального пояснения.' : 'Проверенного текста от GigaChat нет.')
      process.exitCode = 1
    }
    console.log('Итог →',answer?.summary ?? '[локальный вывод]')
    for (const [i,factor] of factors.entries())
      console.log(factor.key,'→',answer?.factors[i].explanation ?? '[локальное пояснение]')
  }
  console.log('Полностью принятые ответы:',complete,'из',cases.length)
}
