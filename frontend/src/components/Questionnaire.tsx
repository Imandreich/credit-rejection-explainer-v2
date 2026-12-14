'use client'
import {useEffect, useRef, useState} from 'react'
import {Check, FilePenLine, LoaderCircle, Pencil, ShieldCheck} from 'lucide-react'
import {choices, sample, validate} from '../../lib/schema.mjs'
import {displayed, fields, request} from '../../lib/client'
import type {Answers, Entry} from '../../lib/types'

type Key = keyof Answers
type Draft = Partial<Record<Key,string>>
type Errors = Partial<Record<Key,string>>
const sections:{name:string,keys:Key[],intro:string}[] = [
  {name:'Параметры кредита',keys:['amount','term'],intro:'Укажите сумму и срок из заявки на потребительский кредит.'},
  {name:'Доходы и расходы',keys:['income','expenses'],intro:'Укажите суммы за один месяц в рублях.'},
  {name:'Текущие обязательства',keys:['loans','cards'],intro:'Если у вас нет кредитов или задолженности по картам, укажите 0 в соответствующем поле.'},
  {name:'Кредитная история и стаж',keys:['late','days','tenure'],intro:'Вспомните последние два года и укажите стаж в полных месяцах.'},
  {name:'Проверка ответов',keys:[],intro:'Проверьте анкету перед отправкой. Номер и дату мы добавим автоматически.'}
]
const hints:Partial<Record<Key,string>>={
  income:'Зарплата и другие регулярные поступления за месяц.',
  expenses:'Например, аренда, питание и транспорт. Без платежей по кредитам.',
  cards:'Общий долг по всем картам на сегодня.',
  loans:'Сумма ежемесячных платежей по всем кредитам.',
  days:'Укажите длительность в днях.',
  tenure:'Если вы сейчас не работаете, укажите 0.'
}
const samples={amount:'500 000',term:'36',income:'100 000',expenses:'30 000',loans:'0',cards:'0',days:'10',tenure:'18'}
const draftName='neyasno.draft.1'
function toDraft(a:Answers):Draft{
  return Object.fromEntries(Object.entries(a).map(([k,v])=>[k,String(v??'')]))
}
function toAnswers(d:Draft):Answers{
  return Object.fromEntries(Object.keys(sample).map(k=>{
    const v=d[k as Key]
    return [k,k==='late'?v:!v || (k==='days' && d.late!=='yes')?null:Number(v)]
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
      if(data && data.values && data.step>=0 && data.step<sections.length){
        setValues(data.values); setStep(data.step); id.current=data.id||''
      }
    }catch{}
    setReady(true)
  },[])
  useEffect(()=>{
    if(ready) try{sessionStorage.setItem(draftName,JSON.stringify({values,step,id:id.current}))}catch{}
  },[values,step,ready])
  const part=sections[step]
  const last=step===sections.length-1
  const answers=toAnswers(values)
  const go=(index:number)=>{
    setIssue('');setErrors({});setStep(index)
    window.scrollTo({top:0,behavior:'instant'})
    requestAnimationFrame(()=>title.current?.focus({preventScroll:true}))
  }
  const update=(k:Key,v:string)=>{
    id.current=''
    setValues(prev=>({...prev,[k]:v,...(k==='late'&&v!=='yes'?{days:''}:{})}))
    setErrors(e=>({...e,[k]:undefined,...(k==='late' ? {days:undefined} : {})}))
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
    id.current='';setEditing(false);setValues(toDraft(sample as Answers));go(4)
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
    if(!last){go(editing?4:step+1);setEditing(false);return}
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
      </li>)}</ol>
      <p className="safe"><ShieldCheck size={21}/>Используйте вымышленные суммы. Личные данные не нужны.</p>
    </aside>
    <div>
      {failure&&<div className="notice">После сохранения анкеты сервис покажет, что происходит при сбое связи с банком.</div>}
      <form className="panel form-panel" onSubmit={submit} noValidate>
        <div className="step-marker">Шаг {step+1} из 5</div>
        <div className="bar"><span style={{width:(step+1)*20+'%'}}/></div>
        <h2 tabIndex={-1} ref={title}>{part.name}</h2>
        <p>{part.intro}{step===0&&<span className="mobile-hint"> Используйте вымышленные суммы.</span>}</p>
        {part.keys.map(k=>{
          if(k==='days' && values.late!=='yes')return null
          if(k==='late')return <fieldset key={k} className="field">
            <legend>Были ли просрочки по кредитам за последние 24 месяца?</legend>
            <div className="radios">{Object.entries(choices).map(([value,label],i)=><label key={value}><input id={i===0?'field-late':undefined} type="radio" name="late" value={value} onChange={()=>update('late',value)} checked={values.late===value}/><span>{label}</span></label>)}</div>
            {errors.late&&<small role="alert">{errors.late}</small>}
          </fieldset>
          return <div key={k} className="field">
            <label htmlFor={'field-'+k}>{fields[k]}{(k==='income'||k==='expenses')?' в месяц':''}</label>
            <div className={'input-box '+(errors[k]?'invalid':'')}>
              <input id={'field-'+k} type="text" name={k} inputMode="numeric" autoComplete="off" maxLength={14} placeholder={samples[k]} value={asInput(values[k])} onChange={e=>changeNumber(k,e.target.value)} aria-invalid={Boolean(errors[k])} aria-describedby={'hint-'+k}/>
              <span>{k==='term'||k==='tenure'?'мес.':k==='days'?'дн.':'₽'}</span>
            </div>
            <div id={'hint-'+k}>{errors[k]?<small role="alert">{errors[k]}</small>:hints[k]?<small>{hints[k]}</small>:null}</div>
          </div>
        })}
        {last&&<div className="review">{sections.slice(0,4).map((s,i)=><section key={s.name}>
          <div className="row"><h3>{s.name}</h3><button type="button" className="icon-btn" disabled={sending} onClick={()=>{setEditing(true);go(i)}} aria-label={'Изменить раздел «'+s.name+'»'}><Pencil size={17}/></button></div>
          <dl>{s.keys.filter(k=>k!=='days'||answers.late==='yes').map(k=><div key={k}><dt>{fields[k]}</dt><dd>{displayed(answers,k)}</dd></div>)}</dl>
        </section>)}</div>}
        {last&&<p className="form-note">Анкета сохранится в «Моих разборах». Мы передадим ответы учебной модели. В банк они не поступят.</p>}
        {issue&&<p role="alert" className="notice">{issue}</p>}
        <div className="row bottom-actions">
          {step>0?<button type="button" className="btn secondary" disabled={sending} onClick={()=>{go(editing?4:step-1);setEditing(false)}}>Назад</button>:<button className="plain" type="button" onClick={fill}><FilePenLine size={17}/>Заполнить примером</button>}
          <button type="submit" className="btn primary" disabled={!ready||sending}>{sending?<><LoaderCircle className="rotate" size={18}/>Отправляем</>:last?(issue?'Повторить запрос':'Получить разбор'):editing?'К проверке':'Далее'}</button>
        </div>
      </form>
      {Object.values(values).some(Boolean)&&!sending&&<button className="clear" onClick={()=>{setValues({});id.current='';setEditing(false);go(0)}}>Очистить анкету</button>}
    </div>
  </main>
}

