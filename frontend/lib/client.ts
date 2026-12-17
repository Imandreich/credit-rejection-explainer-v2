import {options} from './options.mjs'
import type {Answers,Entry} from './types'
export const fmt = (n:number) => new Intl.NumberFormat('ru-RU',{maximumFractionDigits:0}).format(n)
export const money = (n:number) => fmt(n)+' ₽'
export const date = (d:string) => new Date(d).toLocaleDateString('ru-RU',{day:'numeric', month:'long',year:'numeric'})
export const draftName = 'neyasno.draft.3'
type Key = keyof Answers
export const sections:{name:string,keys:Key[]}[] = [
  {name:'Финансовое положение', keys:['income','income_type']},
  {name:'Работа и стаж', keys:['tenure','occupation_type','organization_type']},
  {name:'Имущество', keys:['own_car','own_realty']},
  {name:'Параметры кредита', keys:['name_contract_type','amount','payment','goods_price']}
]
export const fields = {
  income:'Доход в месяц', income_type:'Источник дохода', tenure:'Стаж на последнем месте работы',
  occupation_type:'Профессия', organization_type:'Тип организации',
  own_car:'Автомобиль', own_realty:'Недвижимость', name_contract_type:'Тип кредита',
  amount:'Сумма кредита', payment:'Ежемесячный платёж', goods_price:'Стоимость товара'
}
export function optionsFor(key:Key):Record<string,string> | undefined {
  return Object.hasOwn(options,key) ? options[key as keyof typeof options] : undefined
}
export function visible(a:Answers,key:Key) {
  return key !== 'goods_price' || a.name_contract_type === 'Cash loans'
}
export function label(a:Answers,k:Key){
  return k==='amount' && a.name_contract_type==='Revolving loans'?'Кредитный лимит':fields[k]
}
export function displayed(a:Answers,k:Key){
  const value = a[k]
  if (value === null && (k === 'occupation_type' || k === 'organization_type')) return 'Не применимо'
  if (value == null) return 'Не указано'
  const list = optionsFor(k)
  if (list) return list[String(value)] ?? 'Не указано'
  if (k === 'tenure') return fmt(a[k]) + ' мес.'
  return money(Number(value))
}
export async function request<T>(suffix='',body?:unknown):Promise<T>{
  const response = await fetch('/api/reports'+suffix,{
    signal: AbortSignal.timeout(15000), cache:'no-store',
    ...(body ? {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)} : {})
  })
  const data = await response.json() as T & {error?:string,answers?:Answers}
  if(!response.ok && !(response.status===503 && data.error==='BANK_UNAVAILABLE' && data.answers)) {
    throw new Error(data.error||'CONNECTION')
  }
  return data
}

export function download(entry:Entry) {
  const file = new Blob([JSON.stringify(entry,null,2)],{type:'application/json'})
  saveFile(file,'neyasno-'+entry.number+'.json')
}

export function saveCsv(entries:Entry[]) {
  // All fields originate from the server's closed, validated schema.
  const keys=Object.keys(fields)
  if(entries.some(e=>'term' in e.answers)) keys.push('term','expenses','loans','cards','late','days')
  const header=['id','number','created_at',...keys,'status','level','score','model']
  const rows=entries.map(e=>{
    const r=e.result as (Entry['result'] & {score:number;model:string})|null
    return [e.id,e.number,e.createdAt,...keys.map(k=>Reflect.get(e.answers,k)),e.status,r?.level,r?.score,r?.model]
  })
  const csv=[header,...rows].map(row=>row.map(v=>'"'+String(v??'').replaceAll('"','""')+'"').join(';')).join('\r\n')
  saveFile(new Blob(['\uFEFF',csv],{type:'text/csv;charset=utf-8'}),'neyasno.csv')
}

function saveFile(file:Blob,name:string){
  const url = URL.createObjectURL(file)
  const link = document.createElement('a')
  link.download = name
  link.href = url
  link.click()
  setTimeout(()=>URL.revokeObjectURL(url),2000)
}

