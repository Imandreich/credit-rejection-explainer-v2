export type Screen = 'home' | 'form' | 'guide' | 'history' | 'report' | 'sample' | 'failure'
export type Answers = {
  amount:number, term:number, income:number, expenses:number, loans:number,
  cards:number, late:'yes'|'no'|'unknown', days:number|null, tenure:number
}
export type Entry = {
  id:string,number:string,createdAt:string|null,
  status:'pending'|'ready'|'unavailable',
  answers:Answers,
  result:{
    level:'high'|'medium'|'low',
    factors:{key:string,contribution:number}[]
  } | null
}
export type HistoryItem = Pick<Entry,'id'|'number'|'status'|'createdAt'> & Pick<Answers,'amount'|'term'>
