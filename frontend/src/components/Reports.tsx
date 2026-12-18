'use client'
import {useEffect, useState} from 'react'
import {Lightbulb, ArrowRight, CircleCheck, CloudOff, Download, History, LoaderCircle, Pencil, RefreshCw, FileText} from 'lucide-react'
import type {Answers,Entry,HistoryItem,LegacyAnswers,Screen} from '../../lib/types'
import {saveCsv, fmt, date, money, request, download, displayed, draftName, label, sections, visible, optionsFor} from '../../lib/client'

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
      <FileText size={23}/><div><strong>{item.term?money(item.amount)+' на '+item.term+' мес.':(item.name_contract_type==='Revolving loans'?'Лимит ':'Кредит ')+money(item.amount)}</strong><p>№ {item.number} · {date(item.createdAt!)}</p></div>
      <span className={item.status==='ready'?'good':'warn'}>{item.status==='ready'?<><CircleCheck size={18}/>Разбор готов</>:'Повторить запрос'}</span>
    </a>)}</div>}
  </main>
}

function edit(entry:Entry, section?:number) {
  const a=entry.answers
  const draft='term' in a ? {income:a.income,tenure:a.tenure,amount:a.amount} : a
  const values=Object.fromEntries(Object.entries(draft).map(([k,v])=>[k,String(v??'')]))
  try {
    sessionStorage.setItem(draftName,JSON.stringify({values,step:'income_type' in a ? (section ?? sections.length) : 0}))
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
      <div className="kicker">Анкета № {entry.number}</div>
      <h1>{entry.status==='pending'?'Разбор не завершён':'Ошибка связи'}</h1>
      <p>{example?'Повторите запрос, чтобы открыть разбор.':'Ответы сохранены. Повторите запрос, чтобы завершить разбор.'}</p>

      {error&&<p role="alert">Сервис пока недоступен. Попробуйте позже.</p>}
      <div className="actions">
        <button className="btn primary" onClick={retry} disabled={waiting}>{waiting?<LoaderCircle className="rotate" size={18}/>:<RefreshCw size={17}/>}Повторить запрос</button>
        {example?<a className="btn secondary" href="/kak-eto-rabotaet">Как это работает</a>:<a className="btn secondary" href="/moi-razbory">Мои разборы</a>}
      </div>
      {!example&&<button className="plain" onClick={()=>download(entry)}><Download size={17}/>Скачать анкету</button>}
    </div>
  </main>
}

function describe(key:string,a:Answers|LegacyAnswers) {
  if('name_contract_type' in a){
    if(key==='payment'){
      const share=a.income ? ' Это '+new Intl.NumberFormat('ru-RU',{style:'percent',maximumFractionDigits:1}).format(a.payment/a.income)+' от указанного дохода.' : ' В заявке указан нулевой доход.'
      return ['Ежемесячный платёж','По предварительному расчёту банка платёж составил бы '+money(a.payment)+' в месяц.'+share]
    }
    if(key==='amount'){
      const title=label(a,'amount')
      const comparison=a.income?' В расчёте эта сумма сравнивается с доходом за год ('+money(a.income*12)+').':''
      return [title,'В заявке вы указали '+(a.name_contract_type==='Revolving loans'?'лимит ':'сумму ')+money(a.amount)+'.'+comparison]
    }
    return ['Стаж на последнем месте работы','На дату подачи заявки ваш стаж составлял '+a.tenure+' мес. Чем меньше стаж, тем сильнее он влияет на оценку.']
  }
  const part=(n:number)=>a.income ? 'Это около '+fmt(n*100/a.income)+'% ежемесячного дохода.' : 'В анкете нет дохода, с которым можно сравнить эту сумму.'
  switch(key){
    case 'principal': return ['Сумма и срок кредита','Если разделить '+money(a.amount)+' на '+a.term+' мес., получится '+money(a.amount/a.term)+' в месяц без процентов. '+part(a.amount/a.term)]
    case 'loans': return ['Действующие кредиты','Вы платите по кредитам '+money(a.loans)+' в месяц. '+part(a.loans)+' Эти платежи учитываются вместе с новым кредитом.']
    case 'expenses': return ['Обязательные расходы','Вы указали '+money(a.expenses)+' в месяц. '+part(a.expenses)+' Чем больше эта доля, тем меньше остаётся на новый платёж.']
    case 'cards': return ['Долг по кредитным картам','Задолженность по картам составляет '+money(a.cards)+'. Она учитывается отдельно от регулярных платежей.']
    case 'late': return ['Просрочки по кредитам','Самая долгая просрочка за два года составила '+a.days+' дн. Чем дольше задержка платежа, тем сильнее она влияет на результат.']
    default:return ['Стаж на текущей работе','В анкете указан стаж '+a.tenure+' мес. При коротком стаже расчётная нагрузка выше.']
  }
}
function Ready({entry,example}:{entry:Entry,example:boolean}){
  const [unavailable,setUnavailable]=useState(false)
  const a=entry.answers
  const result=entry.result!
  const lead={
    high:'По вашим ответам нагрузка на бюджет высокая. Ниже перечислены основные факторы.',
    medium:'По вашим ответам нагрузка на бюджет умеренная. Посмотрите, из чего сложилась оценка.',
    low:'По вашим ответам нагрузка на бюджет низкая.'
  }
  const main=result.factors.filter(x=>x.contribution>0.005 || x.key==='payment' || x.key==='amount').slice(0,3)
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
        {'late' in a&&a.late==='unknown'&&<p className="unknown">Вы выбрали «Не знаю», поэтому просрочки не влияют на оценку.</p>}
        {entry.advice && <section className="advice" aria-labelledby="advice-title">
          <div className="advice-title">
            <Lightbulb aria-hidden="true" size={24}/>
            <h2 id="advice-title">Что можно сделать</h2>
          </div>
          <div className="advice-topic">{entry.advice.factor}{entry.advice.source==='gigachat' && ' · GigaChat'}</div>
          <p>{entry.advice.text}</p>
          <small>Решение по заявке принимает банк. Совет не гарантирует одобрения.</small>
          {'income_type' in a && <button className="text-link" onClick={()=>{
            const section=entry.advice!.field
            const step=sections.findIndex(s=>s.keys.includes(section))
            if(!edit(entry,step>=0?step:undefined))setUnavailable(true)
          }}>Проверить другой вариант <ArrowRight size={17} aria-hidden="true"/></button>}
          {unavailable&&<p role="alert">Включите хранение данных в браузере для переноса ответов.</p>}
        </section>}
        <p className="fine-print"><a className="text-link" href="/kak-eto-rabotaet">Как работает разбор</a></p>
      </div>
      <aside className="panel summary">
        <h3>Анкета № {entry.number}</h3>
        {entry.createdAt&&<p>{date(entry.createdAt)}</p>}
        {'term' in a?<dl>
          <div><dt>Сумма кредита</dt><dd>{money(a.amount)}</dd></div>
          <div><dt>Срок</dt><dd>{a.term} мес.</dd></div>
          <div><dt>Доход в месяц</dt><dd>{money(a.income)}</dd></div>
          <div><dt>Стаж</dt><dd>{a.tenure} мес.</dd></div>
          <div><dt>Расходы</dt><dd>{money(a.expenses)}</dd></div>
          <div><dt>Платежи по кредитам</dt><dd>{money(a.loans)}</dd></div>
          <div><dt>Долг по картам</dt><dd>{money(a.cards)}</dd></div>
          <div><dt>Просрочки</dt><dd>{a.late==='yes'?a.days+' дн.':a.late==='no'?'Нет':'Не знаю'}</dd></div>
        </dl>:<dl>{sections.flatMap(s=>s.keys).filter(k=>Object.hasOwn(a,k) && visible(a,k)).map(k=><div key={k} className={optionsFor(k) ? 'product-row' : undefined}><dt>{label(a,k)}</dt><dd>{displayed(a,k)}</dd></div>)}</dl>}
        <button className="btn primary" onClick={()=>{if(!edit(entry))setUnavailable(true)}}><Pencil size={17}/>Изменить ответы</button>
        {unavailable&&!entry.advice&&<p role="alert">Включите хранение данных в браузере для переноса ответов.</p>}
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
