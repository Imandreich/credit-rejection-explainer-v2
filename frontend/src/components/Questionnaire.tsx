'use client'
import {useEffect, useRef, useState} from 'react'
import {Check, ChevronDown, FilePenLine, LoaderCircle, Pencil} from 'lucide-react'
import {choices, sample, validate} from '../../lib/schema.mjs'
import {displayed, draftName, fields, label, request, sections} from '../../lib/client'
import type {Answers, Entry} from '../../lib/types'

type Key = keyof Answers
type Draft = Partial<Record<Key,string>>
type Errors = Partial<Record<Key,string>>
const questions = {
  income:'Какой ежемесячный доход вы указали в заявке на кредит?',
  tenure:'Какой стаж у вас был на последнем месте работы на момент подачи заявки?',
  name_contract_type:'На какой тип кредита вы подали заявку?',
  amount:'Какую сумму кредита вы запрашивали?',
  payment:'Какой ежемесячный платёж банк предварительно рассчитал по этой заявке?'
}
const samples={income:'100 000',tenure:'18',amount:'500 000',payment:'20 000'}
const reviewStep = sections.length
function toDraft(a:Answers):Draft{
  return Object.fromEntries(Object.entries(a).map(([k,v])=>[k,String(v??'')]))
}
function toAnswers(d:Draft):Answers{
  return Object.fromEntries(Object.keys(sample).map(k=>{
    const v=d[k as Key]
    return [k,k==='name_contract_type'?v:!v?null:Number(v)]
  })) as Answers
}
function asInput(value?:string) {
  return (value||'').replace(/\B(?=(\d{3})+(?!\d))/g,' ')
}

export default function Questionnaire(){
  const [values,setValues]=useState<Draft>({})
  const [step,setStep]=useState(0)
  const [errors,setErrors]=useState<Errors>({})
  const [failure,setFailure]=useState(false)
  const [ready,setReady]=useState(false)
  const [sending,setSending]=useState(false)
  const [issue,setIssue]=useState('')
  const [editing,setEditing]=useState(false)
  const id=useRef('')
  const title=useRef<HTMLHeadingElement>(null)
  useEffect(()=>{
    const q=new URLSearchParams(location.search)
    setFailure(q.get('scenario')==='offline')
    try{
      const data=JSON.parse(sessionStorage.getItem(draftName)||'null')
      if(data && data.values && Number.isInteger(data.step) && data.step>=0 && data.step<=reviewStep){
        setValues(data.values); setStep(data.step); id.current=data.id||''
      }
    }catch{}
    setReady(true)
  },[])
  useEffect(()=>{
    if(ready) try{sessionStorage.setItem(draftName,JSON.stringify({values,step,id:id.current}))}catch{}
  },[values,step,ready])
  const part=sections[step]
  const last=step===reviewStep
  const answers=toAnswers(values)
  const revolving=answers.name_contract_type==='Revolving loans'
  const go=(index:number)=>{
    setIssue('');setErrors({});setStep(index)
    window.scrollTo({top:0,behavior:'instant'})
    requestAnimationFrame(()=>title.current?.focus({preventScroll:true}))
  }
  const update=(k:Key,v:string)=>{
    id.current=''
    setValues(prev=>({...prev,[k]:v}))
    setErrors(e=>({...e,[k]:undefined}))
  }
  function changeNumber(key:Key,raw:string){
    const digits=raw.replace(/[\s\u00a0\u202f]/g,'')
    if(!/^\d*$/.test(digits)) {
      setErrors(e=>({...e,[key]:'Используйте только целые неотрицательные числа'}))
      return
    }
    update(key,digits.replace(/^0+(?=\d)/,''))
  }
  const fill=()=>{
    id.current='';setEditing(false);setValues(toDraft(sample as Answers));go(reviewStep)
  }
  async function submit(e:React.FormEvent){
    e.preventDefault()
    if(sending || !ready) return
    const invalid:Errors=validate(answers)
    const first=(last?Object.keys(fields) as Key[]:part.keys).find(k=>invalid[k]||errors[k])
    if(first){
      const index=sections.findIndex(s=>s.keys.includes(first))
      if(index!==step)go(index)
      setErrors({...errors,...Object.fromEntries(sections[index].keys.map(k=>[k,invalid[k]||errors[k]]))})
      requestAnimationFrame(()=>document.getElementById('field-'+first)?.focus())
      return
    }
    if(!last){go(editing?reviewStep:step+1);setEditing(false);return}
    setSending(true);setIssue('')
    try{
      if(!id.current)id.current=crypto.randomUUID()
      try{sessionStorage.setItem(draftName,JSON.stringify({values,step,id:id.current}))}catch{}
      const result=await request<Entry>('',{id:id.current,answers,simulateFailure:failure})
      try{sessionStorage.removeItem(draftName)}catch{}
      location.assign('/razbor?id='+encodeURIComponent(result.id))
    }catch(err){
      setSending(false)
      setIssue(err instanceof Error && err.message==='AUTH'?'Обновите страницу, чтобы восстановить доступ. Ответы остались в этой вкладке.':'Не удалось подтвердить отправку. Ответы остались в форме. Проверьте соединение и повторите запрос.')
    }
  }
  return <main className="wrap content questionnaire">
    <aside className="progress">
      <h1>Анкета</h1>
      <ol>{sections.map((s,i)=><li key={s.name} className={i===step?'current':i<step?'done':''}>
        <button type="button" disabled={sending||i>=step} aria-current={i===step?'step':undefined} onClick={()=>{setEditing(false);go(i)}}><span>{i<step?<Check size={17}/>:i+1}</span>{s.name}</button>
      </li>)}<li className={last?'current':''}>
        <button type="button" disabled aria-current={last?'step':undefined}><span><Check size={17}/></span>Проверка ответов</button>
      </li></ol>
    </aside>
    <div>
      {failure&&<div className="notice">После первого запроса ответы сохранятся. Чтобы получить разбор, нажмите «Повторить запрос».</div>}
      <form className="panel form-panel" onSubmit={submit} noValidate>
        {!last&&<div className="step-marker">Раздел {step+1} из {sections.length}</div>}
        {!last&&<div className="bar"><span style={{width:((step+1)/sections.length)*100+'%'}}/></div>}
        <h2 tabIndex={-1} ref={title}>{last?'Проверка ответов':part.name}</h2>
        {last&&<p>Проверьте данные перед отправкой. Чтобы изменить ответ, нажмите на карандаш.</p>}
        {!last&&part.keys.map(k=>{
          const question=k==='amount'&&revolving?'Какой кредитный лимит вы запрашивали?':questions[k]
          return <div key={k} className="field">
            <label htmlFor={'field-'+k} aria-live={k==='amount'?'polite':undefined}>{question}</label>
            <div className={'input-box '+(errors[k]?'invalid ':'')+(k==='name_contract_type'?'contract-select':'')}>
              {k==='name_contract_type'?<>
                <select id={'field-'+k} name={k} required value={values[k]||''} onChange={e=>update(k,e.target.value)} aria-invalid={Boolean(errors[k])} aria-describedby={'hint-'+k}>
                  <option value="" disabled>Выберите тип кредита</option>
                  {Object.entries(choices).map(([v,text])=><option key={v} value={v}>{text}</option>)}
                </select>
                <span aria-hidden="true" className={values[k]?'selected':''}>{choices[answers.name_contract_type]||'Выберите тип кредита'}</span>
                <ChevronDown size={20} aria-hidden="true"/>
              </>:<>
                <input id={'field-'+k} type="text" name={k} required inputMode="numeric" autoComplete="off" maxLength={14} placeholder={samples[k]} value={asInput(values[k])} onChange={e=>changeNumber(k,e.target.value)} aria-invalid={Boolean(errors[k])} aria-describedby={'hint-'+k}/>
                <span>{k==='tenure'?'мес.':'₽'}</span>
              </>}
            </div>
            <div id={'hint-'+k}>{errors[k]?<small role="alert">{errors[k]}</small>:k==='tenure'?<small>Укажите полные месяцы. Если стажа не было, введите 0.</small>:null}</div>
          </div>
        })}
        {last&&<div className="review">{sections.map((s,i)=><section key={s.name}>
          <div className="row"><h3>{s.name}</h3><button type="button" className="icon-btn" disabled={sending} onClick={()=>{setEditing(true);go(i)}} aria-label={'Изменить раздел «'+s.name+'»'}><Pencil size={17}/></button></div>
          <dl>{s.keys.map(k=><div key={k} className={k==='name_contract_type'?'product-row':undefined}><dt>{label(answers,k)}</dt><dd>{displayed(answers,k)}</dd></div>)}</dl>
        </section>)}</div>}
        {last&&<p className="form-note">Анкета сохранится в «Моих разборах».</p>}
        {issue&&<p role="alert" className="notice">{issue}</p>}
        <div className="row bottom-actions">
          {step>0?<button type="button" className="btn secondary" disabled={sending} onClick={()=>{go(step-1);setEditing(false)}}>Назад</button>:editing?<span/>:<button className="plain" type="button" onClick={fill}><FilePenLine size={17}/>Заполнить примером</button>}
          <button type="submit" className="btn primary" disabled={!ready||sending}>{sending?<><LoaderCircle className="rotate" size={18}/>Отправляем</>:last?(issue?'Повторить запрос':'Получить разбор'):editing||step===reviewStep-1?'Проверить ответы':'Далее'}</button>
        </div>
      </form>
      {Object.values(values).some(Boolean)&&!sending&&<button className="clear" onClick={()=>{setValues({});id.current='';setEditing(false);go(0)}}>Очистить анкету</button>}
    </div>
  </main>
}

