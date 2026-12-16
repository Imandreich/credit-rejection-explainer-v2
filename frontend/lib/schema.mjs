export const choices = {
  'Cash loans': 'Кредит с фиксированной суммой',
  'Revolving loans': 'Кредитная карта или кредит с возобновляемым лимитом'
}
export const sample = {
  income: 90000, tenure: 28, name_contract_type: 'Cash loans', amount: 600000, payment: 42000
}
export const bounds = {
  income: [0, 999999999], tenure: [0, 1200], amount: [1, 999999999], payment: [1, 999999999]
}
export function validate(data) {
  const errors = {}
  if (!data || typeof data !== 'object') return {income:'Заполните анкету'}
  for (const [k,[min,max]] of Object.entries(bounds)) {
    const n = data[k]
    if (n === null || n === undefined || n === '') errors[k] = 'Заполните поле'
    else if (!Number.isSafeInteger(n) || n < min || n > max) {
      errors[k] = 'Укажите целое число от '+min+' до '+max.toLocaleString('ru-RU')
    }
  }
  if (typeof data.name_contract_type !== 'string' || !Object.hasOwn(choices,data.name_contract_type)) {
    errors.name_contract_type = 'Выберите тип кредита'
  }
  return errors
}
export function normalize(data) {
  return Object.fromEntries(Object.keys(sample).map(k=>[k,data[k]]))
}
