'use client'
import {useEffect, useState} from 'react'
import {CircleCheck, CloudOff, Download, History, LoaderCircle, Pencil, RefreshCw, FileText, Plus} from 'lucide-react'
import type {Answers,Entry,HistoryItem,Screen} from '../../lib/types'
import {saveCsv, fmt, date, money, request, download, displayed, fields} from '../../lib/client'

function Loading(){return <main className="wrap content center" role="status"><LoaderCircle className="rotate"/>Загружаем данные…</main>}
function Unreachable({missing}:{missing?:boolean}){
  return <main className="wrap content center"><CloudOff size={45}/>
    <h1>{missing?'Разбор не найден':'Нет связи с сервисом'}</h1>
    <p>{missing?'Проверьте ссылку или выберите анкету из истории.':'Не удалось получить данные. Проверьте соединение и попробуйте ещё раз.'}</p>
    {missing?<a className="btn primary" href="/moi-razbory">Мои разборы</a>:<button className="btn primary" onClick={()=>location.reload()}>Повторить запрос</button>}
  </main>
}

export function Reports(){
  const [list,setList]=useState<HistoryItem[]|null>(null)
  const [issue,setIssue]=useState(false)
  const [exporting,setExporting]=useState(false)
  const [exportError,setExportError]=useState(false)
  async function exportList(){
    if(!list||exporting)return
    setExportError(false);setExporting(true)
    try{
      const data:Entry[]=[]
      for(let i=0;i<list.length;i+=6) {
        const batch=await Promise.all(list.slice(i,i+6).map(item=>request<Entry>('?id='+encodeURIComponent(item.id))))
        data.push(...batch)
      }
      saveCsv(data)
    }catch{setExportError(true)}finally{setExporting(false)}
  }
  useEffect(()=>{request<HistoryItem[]>().then(setList).catch(()=>setIssue(true))},[])
  if(issue)return <Unreachable/>
  if(!list)return <Loading/>
  return <main className="wrap content archive">
    <div className="section-title"><h1>Мои разборы</h1>{list.length>0&&<div className="actions"><button type="button" className="plain" disabled={exporting} onClick={exportList}>{exporting?<LoaderCircle className="rotate" size={18}/>:<Download size={18}/>}Скачать CSV</button><a href="/anketa" className="btn primary">Новая анкета</a></div>}</div>
    {exportError&&<p role="alert" className="notice">Не удалось загрузить все анкеты. Повторите выгрузку позже.</p>}
    {!list.length?<div className="panel center">
      <History size={44}/><h2>Здесь появятся ваши разборы</h2>
      <p>После отправки анкеты вы сможете вернуться к результату и скачать ответы в файле JSON.</p>
      <a className="btn primary" href="/anketa">Заполнить анкету</a>
    </div>:<div className="panel records">{list.map(item=><a href={'/razbor?id='+encodeURIComponent(item.id)} key={item.id}>
      <FileText size={23}/><div><strong>{money(item.amount)} на {item.term} мес.</strong><p>№ {item.number} · {date(item.createdAt!)}</p></div>
      <span className={item.status==='ready'?'good':'warn'}>{item.status==='ready'?<><CircleCheck size={18}/>Разбор готов</>:'Повторить запрос'}</span>
    </a>)}</div>}
  </main>
}

function edit(entry:Entry) {
  const values=Object.fromEntries(Object.entries(entry.answers).map(([k,v])=>[k,String(v??'')]))
  try {
    sessionStorage.setItem('neyasno.draft.1',JSON.stringify({values,step:4}))
  } catch { return false }
  location.assign('/anketa')
  return true
}

function Offline({entry,example,onSuccess}:{entry:Entry,example:boolean,onSuccess:(entry:Entry)=>void}){
  const [waiting,setWaiting]=useState(false)
  const [error,setError]=useState(false)
  async function retry(){
    setWaiting(true);setError(false)
    try{
      const data=await (example ? request<Entry>('?demo=ready') : request<Entry>('',{id:entry.id,retry:true}))
      if(data.status!=='ready')throw new Error()
      if(example) location.replace('/primer')
      else onSuccess(data)
    }catch{setWaiting(false);setError(true)}
  }
  return <main className="wrap content error-page">
    <div className="panel center">
      <CloudOff size={54} strokeWidth={1.5}/>
      <div className="kicker">{example?'Пример заявки':'Заявка'} № {entry.number}</div>
      <h1>{entry.status==='pending'?'Разбор не завершён':'Нет связи с банком'}</h1>
      <p>{entry.status==='pending'?'Ответы сохранены. Повторите запрос, чтобы завершить разбор.':example?'В этом примере API Сбера временно недоступен. Ответы остались в анкете. Повторите запрос, чтобы увидеть готовый разбор.':'API Сбера временно недоступен. Анкета сохранена, заполнять её заново не нужно.'}</p>
      {entry.status==='unavailable'&&<small>Учебная имитация сбоя. Данные в банк не отправлялись.</small>}
      {error&&<p role="alert">Сервис пока недоступен. Попробуйте позже.</p>}
      <div className="actions">
        <button className="btn primary" onClick={retry} disabled={waiting}>{waiting?<LoaderCircle className="rotate" size={18}/>:<RefreshCw size={17}/>}Повторить запрос</button>
        {example?<a className="btn secondary" href="/kak-eto-rabotaet">Как это работает</a>:<a className="btn secondary" href="/moi-razbory">Мои разборы</a>}
      </div>
      {!example&&<button className="plain" onClick={()=>download(entry)}><Download size={17}/>Скачать анкету</button>}
    </div>
  </main>
}

function describe(key:string,a:Answers) {
  const part=(n:number)=>a.income ? 'Это около '+fmt(n*100/a.income)+'% ежемесячного дохода.' : 'В анкете нет дохода, с которым можно сравнить эту сумму.'
  switch(key){
    case 'principal': return ['Сумма и срок кредита','Если разделить '+money(a.amount)+' на '+a.term+' мес., получится '+money(a.amount/a.term)+' в месяц без процентов. '+part(a.amount/a.term)]
    case 'loans': return ['Действующие кредиты','Вы платите по кредитам '+money(a.loans)+' в месяц. '+part(a.loans)+' Модель учитывает их вместе с новым кредитом.']
    case 'expenses': return ['Обязательные расходы','Вы указали '+money(a.expenses)+' в месяц. '+part(a.expenses)+' Чем больше эта доля, тем меньше остаётся на новый платёж.']
    case 'cards': return ['Долг по кредитным картам','Задолженность по картам составляет '+money(a.cards)+'. Модель учитывает её отдельно от регулярных платежей.']
    case 'late': return ['Просрочки по кредитам','Самая долгая просрочка за два года составила '+a.days+' дн. Чем дольше задержка платежа, тем сильнее её влияние на оценку модели.']
    default:return ['Стаж на текущей работе','В анкете указан стаж '+a.tenure+' мес. В этой модели небольшой стаж повышает оценку нагрузки.']
  }
}
function Ready({entry,example}:{entry:Entry,example:boolean}){
  const [unavailable,setUnavailable]=useState(false)
  const a=entry.answers
  const result=entry.result!
  const lead={
    high:'По оценке модели, нагрузка на бюджет высокая. Вот что повлияло на результат.',
    medium:'Модель оценила нагрузку как умеренную. Посмотрите, из чего сложилась оценка.',
    low:'Модель оценила нагрузку как низкую. Выраженных причин для отказа по этим данным она не нашла.'
  }
  const main=result.factors.filter(x=>x.contribution>0.005).slice(0,3)
  return <main className="wrap content result-page">
    <div className="good"><CircleCheck size={20}/>{example?'Пример разбора':'Анкета сохранена'}</div>
    <h1>Разбор готов</h1>
    <p className="lead">{lead[result.level]}</p>
    <div className="result-layout">
      <div className="factor-list">
        {main.map(({key})=>{
          const [name,desc]=describe(key,a)
          return <section key={key}><h2>{name}</h2><p>{desc}</p></section>
        })}
        {a.late==='unknown'&&<p className="unknown">Вы не уверены, были ли просрочки. Модель не учитывала их при расчёте.</p>}
        <p className="fine-print">Это вывод учебной модели. Только банк может объяснить своё решение. <a className="text-link" href="/kak-eto-rabotaet">Как работает разбор</a></p>
      </div>
      <aside className="panel summary">
        <h3>Анкета № {entry.number}</h3>
        <p>{entry.createdAt?date(entry.createdAt):'Вымышленные данные'}</p>
        <dl>
          <div><dt>Сумма кредита</dt><dd>{money(a.amount)}</dd></div>
          <div><dt>Срок</dt><dd>{a.term} мес.</dd></div>
          <div><dt>Доход в месяц</dt><dd>{money(a.income)}</dd></div>
        </dl>
        <details><summary>Остальные ответы<Plus size={18}/></summary><dl>
          {(['expenses','loans','cards','late','days','tenure'] as const).filter(k=>k!=='days'||a.late==='yes').map(k=><div key={k}><dt>{fields[k]}</dt><dd>{displayed(a,k)}</dd></div>)}
        </dl></details>
        <button className="btn primary" onClick={()=>{if(!edit(entry))setUnavailable(true)}}><Pencil size={17}/>Изменить ответы</button>
        {unavailable&&<p role="alert">Включите хранение данных в браузере для переноса ответов.</p>}
        <button className="plain" onClick={()=>download(entry)}><Download size={17}/>Скачать JSON</button>
      </aside>
    </div>
    {example&&<div className="actions"><a className="btn secondary" href="/anketa">Заполнить анкету</a><a href="/primer/sboy" className="text-link">Пример ошибки связи</a></div>}
  </main>
}
export function Report({screen}:{screen:Screen}) {
  const [entry,setEntry]=useState<Entry|null>(null)
  const [error,setError]=useState('')
  const example=screen!=='report'
  useEffect(()=>{
    const id = new URLSearchParams(location.search).get('id')
    if(!example&&!id){setError('NOT_FOUND');return}
    const q=example?'?demo='+(screen==='failure'?'error':'ready'):'?id='+encodeURIComponent(id||'')
    request<Entry>(q).then(setEntry).catch(e=>setError(e.message||'CONNECTION'))
  },[example,screen])
  if(error)return <Unreachable missing={['NOT_FOUND','INVALID_ID'].includes(error)}/>
  if(!entry)return <Loading/>
  return entry.status==='ready'?<Ready entry={entry} example={example}/>:<Offline entry={entry} example={example} onSuccess={setEntry}/>
}
