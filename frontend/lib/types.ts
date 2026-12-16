export type Screen = 'home' | 'form' | 'guide' | 'history' | 'report' | 'sample' | 'failure'
export type Answers = {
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
    level:'high'|'medium'|'low',
    factors:{key:string,contribution:number}[]
  } | null
}
export type HistoryItem = Pick<Entry,'id'|'number'|'status'|'createdAt'> & {amount:number, term?:number, name_contract_type?:Answers['name_contract_type']}
