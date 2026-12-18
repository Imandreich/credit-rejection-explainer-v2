'use client'
import {useEffect, useState} from 'react'
import {CircleCheck, CloudOff, Download, LoaderCircle, RefreshCw} from 'lucide-react'
import type {Entry} from '../../lib/types'
import {date, money, request, download, displayed, label, sections, visible, optionsFor} from '../../lib/client'

function Loading(){return <main className="wrap content center" role="status"><LoaderCircle className="rotate"/>Загружаем данные…</main>}
function Unreachable({missing}:{missing?:boolean}){
  return <main className="wrap content center"><CloudOff size={45}/>
    <h1>{missing?'Разбор не найден':'Нет связи с сервисом'}</h1>
    <p>{missing?'Откройте разбор в том же браузере, где отправили анкету, или заполните новую.':'Не удалось получить данные. Проверьте соединение и попробуйте ещё раз.'}</p>
    {missing?<a className="btn primary" href="/anketa">Заполнить анкету</a>:<button className="btn primary" onClick={()=>location.reload()}>Повторить запрос</button>}
  </main>
}

function Offline({entry,onSuccess}:{entry:Entry,onSuccess:(entry:Entry)=>void}){
  const [waiting,setWaiting]=useState(false)
  const [error,setError]=useState(false)
  async function retry(){
    setWaiting(true);setError(false)
    try{
      const data=await request<Entry>('',{id:entry.id,retry:true})
      if(data.status!=='ready')throw new Error()
      onSuccess(data)
    }catch{setWaiting(false);setError(true)}
  }
  return <main className="wrap content error-page">
    <div className="panel center">
      <CloudOff size={54} strokeWidth={1.5}/>
      <div className="kicker">Анкета № {entry.number}</div>
      <h1>{entry.status==='pending'?'Разбор не завершён':'Ошибка связи'}</h1>
      <p>Ответы сохранены. Повторите запрос, чтобы завершить разбор.</p>

      {error&&<p role="alert">Сервис пока недоступен. Попробуйте позже.</p>}
      <div className="actions">
        <button className="btn primary" onClick={retry} disabled={waiting}>{waiting?<LoaderCircle className="rotate" size={18}/>:<RefreshCw size={17}/>}Повторить запрос</button>
        <a className="btn secondary" href="/anketa">Заполнить анкету</a>
      </div>
      <button className="plain" onClick={()=>download(entry)}><Download size={17}/>Скачать анкету</button>
    </div>
  </main>
}

function Ready({entry}:{entry:Entry}){
  const a=entry.answers
  const result=entry.result!
  return <main className="wrap content result-page">
    <div className="good"><CircleCheck size={20}/>Анкета сохранена</div>
    <h1>{result.model?'Разбор готов':'Недостаточно данных'}</h1>
    <p className="lead">{result.summary || 'Недостаточно данных. Проверьте ответы анкеты.'}</p>
    <div className="result-layout">
      <div className="factor-list">
        {result.factors.map(f=><section key={f.key}>
          <div className={f.direction==='up'?'warn':'good'}>{f.direction==='up'?'↑ Повышает риск':'↓ Снижает риск'}</div>
          <h2>{f.label}</h2><p>{f.explanation}</p>
        </section>)}
        {result.advice&&<div className="advice-panel">
          <h2>Что можно сделать</h2>
          {result.advice.factor&&<p className="advice-topic">По фактору: {result.factors.find(f=>f.key===result.advice?.factor)?.label}</p>}
          <p>{result.advice.text}</p>
          <small>{result.advice.source==='gigachat'?'Подобрано GigaChat':'Проверенная рекомендация'} · Не гарантирует одобрение кредита.</small>
        </div>}
        <p className="fine-print">Точная причина отказа неизвестна. Разбор отражает возможные факторы риска. <a className="text-link" href="/kak-eto-rabotaet">Как работает разбор</a></p>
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
        <button className="plain" onClick={()=>download(entry)}><Download size={17}/>Скачать JSON</button>
      </aside>
    </div>
  </main>
}
export function Report() {
  const [entry,setEntry]=useState<Entry|null>(null)
  const [error,setError]=useState('')
  useEffect(()=>{
    const id = new URLSearchParams(location.search).get('id')
    if(!id){setError('NOT_FOUND');return}
    const q='?id='+encodeURIComponent(id||'')
    request<Entry>(q).then(setEntry).catch(e=>setError(e.message||'CONNECTION'))
  },[])
  if(error)return <Unreachable missing={['NOT_FOUND','INVALID_ID'].includes(error)}/>
  if(!entry)return <Loading/>
  return entry.status==='ready'?<Ready entry={entry}/>:<Offline entry={entry} onSuccess={setEntry}/>
}
