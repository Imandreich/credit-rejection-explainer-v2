import { options } from './options.mjs'
export { choices } from './options.mjs'

export const sample = {
  income: 90000, tenure: 28, name_contract_type: 'Cash loans', amount: 600000, payment: 42000,
  income_type: 'Working', occupation_type: 'IT staff', organization_type: 'Bank',
  own_car: false, own_realty: true, goods_price: 750000
}
export const bounds = {
  income: [0, 999999999], tenure: [0, 1200], amount: [1, 999999999],
  payment: [1, 999999999], goods_price: [1, 999999999]
}
const oldKeys = ['income', 'tenure', 'name_contract_type', 'amount', 'payment']
const keys = Object.keys(sample)

// Older clients submit just the five original fields.
export function versionOf(data) {
  return keys.some(key => !oldKeys.includes(key) && Object.hasOwn(data, key)) ? 3 : 2
}

export function validate(data, version = 3) {
  const errors = {}
  if (!data || typeof data !== 'object' || Array.isArray(data)) return {income:'Заполните анкету'}
  for (const [key, [min, max]] of Object.entries(bounds)) {
    const value = data[key]
    if (key === 'goods_price' && value == null) continue
    if (value == null || value === '') errors[key] = 'Заполните поле'
    else if (!Number.isSafeInteger(value) || value < min || value > max) {
      errors[key] = 'Укажите целое число от ' + min + ' до ' + max.toLocaleString('ru-RU')
    }
  }
  for (const [key, list] of Object.entries(options)) {
    if (version === 2 && key !== 'name_contract_type') continue
    const value = data[key]
    if ((key === 'occupation_type' || key === 'organization_type') && value === null) continue
    const expected = key === 'own_car' || key === 'own_realty' ? 'boolean' : 'string'
    if (typeof value !== expected || !Object.hasOwn(list, value)) {
      errors[key] = 'Выберите вариант из списка'
    }
  }
  return errors
}

export function normalize(data) {
  const fields = versionOf(data) === 2 ? oldKeys : keys
  const answers = Object.fromEntries(fields.map(key => [key, data[key] ?? null]))
  if ('goods_price' in answers && answers.name_contract_type === 'Revolving loans') {
    answers.goods_price = null
  }
  return answers
}
