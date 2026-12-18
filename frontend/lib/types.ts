export type Screen = 'home' | 'form' | 'guide' | 'report'
import type {incomeTypes, occupations, organizations} from './options.mjs'
export type Answers = {
  income_type: keyof typeof incomeTypes
  occupation_type: keyof typeof occupations | null
  organization_type: keyof typeof organizations | null
  own_car: boolean
  own_realty: boolean
  goods_price: number | null
  income:number, tenure:number, name_contract_type:'Cash loans'|'Revolving loans', amount:number, payment:number
}
export type LegacyAnswers = {
  amount:number, term:number, income:number, expenses:number, loans:number,
  cards:number, late:'yes'|'no'|'unknown', days:number|null, tenure:number
}
export type Entry = {
  id:string,number:string,createdAt:string|null,
  status:'pending'|'ready'|'unavailable',
  answers:Answers | LegacyAnswers,
  result:{
    demo_only:true, model:string|null, decision:'approved'|'rejected'|null, summary:string,
    advice?:{source:'gigachat'|'template',factor:string|null,text:string}
    factors:{key:string,label:string,direction:'up'|'down',explanation:string}[]
  } | null
}
