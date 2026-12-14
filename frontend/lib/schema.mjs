export const sample = {
  amount: 600000, term: 24, income: 90000, expenses: 36000, loans: 24000,
  cards: 80000, late:'yes', days: 16, tenure: 28
}

export const bounds = {
  amount: [1, 999999999], term: [1, 600], income: [0, 999999999],
  expenses: [0, 999999999], loans:[0,999999999], cards:[0,999999999],
  days:[1,731], tenure:[0,1200]
}
export const choices = {yes:'Да', no:'Нет', unknown:'Не знаю'}
export function validate(data) {
  const errors = {}
  if (!data || typeof data !== 'object') return {amount:'Заполните анкету'}
  for (const [k,[min,max]] of Object.entries(bounds)) {
    if(k === 'days' && data.late !== 'yes') continue
    const n = data[k]
    if (n === null || n === undefined || n === '') errors[k] = 'Заполните поле'
    else if (!Number.isSafeInteger(n) || n < min || n > max) {
      errors[k] = 'Укажите целое число от '+min+' до '+max.toLocaleString('ru-RU')
    }
  }
  if (typeof data.late !== 'string' || !Object.hasOwn(choices,data.late)) errors.late = 'Выберите один из ответов'
  return errors
}

export function normalize(data) {
  return Object.fromEntries(Object.keys(sample).map(k=>[k,k==='days' && data.late!=='yes' ? null : data[k]]))
}
