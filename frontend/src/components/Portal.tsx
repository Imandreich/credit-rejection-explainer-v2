'use client'
import {useEffect, useState} from 'react'
import {Menu, X, Clock3, Plus} from 'lucide-react'
import type {Screen} from '../../lib/types'
import Questionnaire from './Questionnaire'
import {Report} from './Reports'

function Brand(){
  return <a className="brand" href="/" aria-label="неясно, главная"><img src="/favicon.svg" alt="" width="40" height="41"/>неясно</a>
}

function Header({screen}:{screen:Screen}) {
  const [open,setOpen]=useState(false)
  useEffect(()=>{
    const dismiss=(e:KeyboardEvent)=>{if(e.key==='Escape')setOpen(false)}
    window.addEventListener('keydown',dismiss)
    return ()=>window.removeEventListener('keydown',dismiss)
  },[])
  return <header className="top"><div className="wrap header-inner">
    <Brand/>
    <nav id="navigation" aria-label="Основное меню" className={open?'open':''}>
      <a href="/" aria-current={screen==='home'?'page':undefined}>Главная</a>
      <a href="/anketa" aria-current={screen==='form'?'page':undefined}>Анкета</a>
      <a href="/kak-eto-rabotaet" aria-current={screen==='guide'?'page':undefined}>Как это работает</a>
    </nav>
    <button className="menu" type="button" aria-expanded={open} aria-label={open?'Закрыть меню':'Открыть меню'} aria-controls="navigation" onClick={()=>setOpen(!open)}>{open?<X/>:<Menu/>}</button>
  </div></header>
}

const steps = [
  ['Заполните анкету','Расскажите о доходе, работе, имуществе и отклонённой заявке.'],
  ['Оценим риск','Проанализируем данные заявки и выделим факторы риска.'],
  ['Получите разбор','Получите понятное объяснение и персональную рекомендацию.']
]

export function Spot({idx}:{idx:number}){return <span aria-hidden="true" className={'spot spot-'+idx}/>}
function Home(){
  return <main>
    <div className="wrap hero">
      <div className="intro">
        <h1>Что влияет<br/><em>на оценку риска?</em></h1>
        <p>Разберите заявку на кредитование и узнайте, какие факторы могли повлиять на отказ.</p>
        <div className="actions">
          <a className="btn primary" href="/anketa">Заполнить анкету</a>
        </div>
        <div className="meta"><span><Clock3/>1–2 минуты</span></div>
      </div>
      <div className="art"><img src="/apple-tree.jpg" alt="" width="1052" height="1401" fetchPriority="high"/></div>
    </div>
    <section className="wrap process">
      <div className="section-title"><h2>Как это работает</h2><a className="text-link" href="/kak-eto-rabotaet">Подробнее</a></div>
      <ol className="steps">{steps.map(([heading,text],i)=><li key={heading}><Spot idx={i}/><div><h3>{heading}</h3><p>{text}</p></div></li>)}</ol>
    </section>
    <section className="questions wrap"><h2>Частые вопросы</h2><div>
      <Faq title="Что понадобится для разбора?">Укажите доход, сведения о работе и имуществе на момент подачи заявки. Вспомните сумму кредита или лимит и предварительный платёж. Если брали кредит на конкретный товар, укажите его полную цену.</Faq>
      <Faq title="Что я увижу в разборе?">Вы узнаете, какие факторы могли повлиять на отказ, и получите рекомендацию, что можно улучшить.</Faq>
      <Faq title="Знает ли сервис точную причину отказа?">Нет. Сервис не имеет доступа к решениям банка и помогает понять возможные причины отказа. Рекомендации не гарантируют одобрение кредита.</Faq>
      <Faq title="Кто увидит мои ответы?">Разбор доступен в браузере, из которого вы отправили анкету. Не указывайте персональные идентификаторы и используйте обезличенные сведения.</Faq>
    </div></section>
  </main>
}
function Faq({title,children}:{title:string,children:React.ReactNode}){
  return <details><summary>{title}<Plus size={22}/></summary><p>{children}</p></details>
}
function Guide(){
  return <main className="wrap guide content">
    <div className="guide-head">
      <h1>Как это работает</h1>
      <p className="lead">«Неясно» помогает разобраться, какие факторы могли повлиять на отказ в кредите, и понять, что можно улучшить.</p>
    </div>
    <div className="guide-layout">
      <article>
        <h2>Заполните анкету</h2>
        <p>Укажите сведения о доходе, работе и параметрах кредитной заявки. Это поможет оценить вашу ситуацию.</p>
        <h2>Мы проанализируем ответы</h2>
        <p>Сервис изучит данные заявки и определит основные факторы, которые могли повысить или снизить риск.</p>
        <h2>Получите понятное объяснение</h2>
        <p>Вы увидите, какие обстоятельства могли повлиять на отказ, и почему они имеют значение.</p>
        <h2>Узнайте, что можно улучшить</h2>
        <p>На основе анализа сервис подберёт персональную рекомендацию, которая поможет лучше подготовиться к следующей заявке.</p>
        <a className="btn primary" href="/anketa">Заполнить анкету</a>
      </article>
      <aside className="panel guide-aside">
        <Spot idx={1}/><h3>Важно знать</h3>
        <p>Сервис не является банком, не принимает кредитных решений и не знает точную причину отказа. Разбор носит ориентировочный характер и не гарантирует одобрение кредита.</p>
        <p>Используйте обезличенные сведения. Не вводите ФИО, паспортные данные и банковские реквизиты.</p>
      </aside>
    </div>
  </main>
}
export default function Portal({screen}:{screen:Screen}){
  return <div className={'site '+screen}>
    <Header screen={screen}/>
    {screen==='home'?<Home/>:screen==='guide'?<Guide/>:screen==='form'?<Questionnaire/>:<Report/>}
    <footer><div className="wrap"><Brand/><a href="/kak-eto-rabotaet">О сервисе</a></div></footer>
  </div>
}
