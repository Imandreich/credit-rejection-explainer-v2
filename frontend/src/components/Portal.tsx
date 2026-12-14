'use client'
import {useEffect, useState} from 'react'
import {History, Menu, X, Clock3, Plus, FileText, CircleCheck, CloudOff} from 'lucide-react'
import type {Screen} from '../../lib/types'
import Questionnaire from './Questionnaire'
import {Reports, Report} from './Reports'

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
    <a className="archive-link" href="/moi-razbory" aria-current={screen==='history'?'page':undefined}><History size={19}/>Мои разборы</a>
    <button className="menu" type="button" aria-expanded={open} aria-label={open?'Закрыть меню':'Открыть меню'} aria-controls="navigation" onClick={()=>setOpen(!open)}>{open?<X/>:<Menu/>}</button>
  </div></header>
}

const steps = [
  ['Заполните анкету','Укажите сумму и срок кредита, доход, расходы и текущие долги.'],
  ['Оценим нагрузку','Сравним платежи с доходом, учтём стаж и просрочки.'],
  ['Получите разбор','Узнайте, какие факторы повлияли на результат сильнее всего.']
]

export function Spot({idx}:{idx:number}){return <span aria-hidden="true" className={'spot spot-'+idx}/>}
function Home(){
  return <main>
    <div className="wrap hero">
      <div className="intro">
        <h1>Почему отказали<br/><em>в кредите?</em></h1>
        <p>Ответьте на 8 вопросов и узнайте, что могло повлиять на решение банка.</p>
        <div className="actions">
          <a className="btn primary" href="/anketa">Заполнить анкету</a>
          <a className="btn secondary" href="/primer">Пример разбора</a>
        </div>
        <div className="meta"><span><Clock3/>2–3 минуты</span></div>
      </div>
      <div className="art"><img src="/apple-tree.jpg" alt="" width="1052" height="1401" fetchPriority="high"/></div>
    </div>
    <section className="wrap process">
      <div className="section-title"><h2>Как это работает</h2><a className="text-link" href="/kak-eto-rabotaet">Как устроен расчёт</a></div>
      <ol className="steps">{steps.map(([heading,text],i)=><li key={heading}><Spot idx={i}/><div><h3>{heading}</h3><p>{text}</p></div></li>)}</ol>
    </section>
    <section className="questions wrap"><h2>Частые вопросы</h2><div>
      <Faq title="Что понадобится для разбора?">Уточните сумму и срок кредита, доход после налогов, расходы и текущие долги. Вспомните, были ли просрочки за последние два года и сколько месяцев вы работаете на текущем месте.</Faq>
      <Faq title="Что я увижу в разборе?">Вы увидите оценку нагрузки на бюджет и до трёх факторов, которые сильнее всего на неё повлияли. Для каждого фактора есть пояснение с цифрами из анкеты.</Faq>
      <Faq title="Как сравнить разные варианты?">Откройте готовый разбор и нажмите «Изменить ответы». Измените один параметр, например сумму кредита, и отправьте анкету снова. Оба варианта останутся в разделе «Мои разборы».</Faq>
      <Faq title="Где хранятся ответы?">После отправки сервис сохраняет анкету и результат в файле JSON. Отдельный файл можно скачать на странице разбора, а все отправленные анкеты в формате CSV доступны в разделе «Мои разборы». Просмотр примера в историю не попадает.</Faq>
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
      <p className="lead">По вашим ответам сервис оценивает нагрузку на бюджет и показывает, какие обстоятельства могли повлиять на отказ.</p>
    </div>
    <div className="guide-layout">
      <article>
        <h2>Какие данные влияют на оценку</h2>
        <h3>Сумма и срок кредита</h3>
        <p>Для сравнения анкет делим сумму кредита на число месяцев. Например, для 600 000 ₽ на два года получается 25 000 ₽ в месяц без процентов. Комиссии и индивидуальный график платежей в расчёт не входят.</p>
        <h3>Доходы, расходы и долги</h3>
        <p>Расходы и платежи по действующим кредитам сравниваются с доходом после налогов. Задолженность по картам учитывается отдельно. Чтобы не посчитать одно и то же дважды, укажите обязательные расходы без кредитных платежей.</p>
        <h3>Просрочки и стаж</h3>
        <p>Для просрочек за последние 24 месяца важна длительность самой долгой из них. Ответ «Не знаю» не добавляет просрочку в расчёт. Стаж измеряется в месяцах на текущем месте работы.</p>
        <h2>Откуда берётся результат</h2>
        <p>У каждого фактора свой вес в расчёте. В начале разбора вы увидите общую оценку нагрузки на бюджет. Ниже перечислены факторы в порядке их влияния на результат.</p>
        <p>Чтобы проверить, как срок кредита влияет на оценку, нажмите «Изменить ответы» и поменяйте только срок. Оба разбора останутся в истории.</p>
        <h2>Что происходит с анкетой</h2>
        <p>Отправленная анкета получает номер и дату. Ответы сохраняются в файле JSON. В этот же файл сервис добавляет результат расчёта. Откройте «Мои разборы», чтобы выгрузить все ответы в CSV или выбрать одну анкету и скачать её в формате JSON.</p>
        <p>Если связь прервётся после сохранения, откройте анкету в истории и нажмите «Повторить запрос». Заполнять её заново не придётся.</p>
        <a className="btn primary" href="/anketa">Заполнить анкету</a>
      </article>
      <aside className="panel guide-aside">
        <Spot idx={1}/><h3>Разбор заявки</h3>
        <p>Откройте готовый разбор или узнайте, как повторить запрос при ошибке связи.</p>
        <a className="guide-link" href="/primer"><CircleCheck/>Готовый разбор</a>
        <a className="guide-link" href="/primer/sboy"><CloudOff/>Ошибка связи</a>
        <a className="guide-link" href="/anketa?scenario=offline"><FileText/>Анкета с повторной отправкой</a>
      </aside>
    </div>
  </main>
}
export default function Portal({screen}:{screen:Screen}){
  return <div className={'site '+screen}>
    <Header screen={screen}/>
    {screen==='home'?<Home/>:screen==='guide'?<Guide/>:screen==='form'?<Questionnaire/>:screen==='history'?<Reports/>:<Report screen={screen}/>}
    <footer><div className="wrap"><Brand/><a href="/kak-eto-rabotaet">О сервисе</a></div></footer>
  </div>
}
