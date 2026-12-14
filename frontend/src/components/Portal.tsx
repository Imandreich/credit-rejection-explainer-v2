'use client'
import {useEffect, useState} from 'react'
import {History, Menu, X, Clock3, ShieldCheck, Plus, FileText, CircleCheck, CloudOff} from 'lucide-react'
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
  ['Модель изучит ответы','Она сопоставит платежи с доходом и учтёт стаж и просрочки.'],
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
        <div className="meta"><span><Clock3/>2–3 минуты</span><i/><span><ShieldCheck/>Без личных данных</span></div>
      </div>
      <div className="art"><img src="/orchard.webp" alt="" width="1536" height="1024" fetchPriority="high"/></div>
    </div>
    <section className="wrap process">
      <div className="section-title"><h2>Как это работает</h2><a className="text-link" href="/kak-eto-rabotaet">Подробнее о модели</a></div>
      <ol className="steps">{steps.map(([heading,text],i)=><li key={heading}><Spot idx={i}/><div><h3>{heading}</h3><p>{text}</p></div></li>)}</ol>
    </section>
    <section className="questions wrap"><h2>Частые вопросы</h2><div>
      <Faq title="Это настоящая заявка на кредит?">Нет. Сервис работает как учебный пример и не направляет заявки в банк. Используйте вымышленные суммы. ФИО, паспортные данные и номера карт не нужны.</Faq>
      <Faq title="Можно ли узнать точную причину отказа?">Только банк знает, как он рассматривал конкретную заявку. Здесь вы увидите, как ваши ответы влияют на вывод учебной модели.</Faq>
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
      <p className="lead">Учебная модель разбирает ваши ответы и показывает возможные причины отказа. Точную причину решения может сообщить только банк.</p>
    </div>
    <div className="guide-layout">
      <article>
        <h2>Что учитывает модель</h2>
        <h3>Сумму и срок кредита</h3>
        <p>Модель делит сумму на число месяцев. Например, для 600 000 ₽ на два года получается 25 000 ₽ в месяц без процентов. Это ориентир для сравнения анкет. Ставку, комиссии и график банка мы не знаем.</p>
        <h3>Доходы, расходы и долги</h3>
        <p>Расходы и платежи по действующим кредитам сравниваются с доходом после налогов. Задолженность по картам учитывается отдельно. Чтобы не посчитать одно и то же дважды, укажите обязательные расходы без кредитных платежей.</p>
        <h3>Просрочки и стаж</h3>
        <p>Для просрочек за последние 24 месяца важна длительность самой долгой из них. Ответ «Не знаю» не добавляет просрочку в расчёт. Стаж измеряется в месяцах на текущем месте работы.</p>
        <h2>Откуда берётся результат</h2>
        <p>Мы обучили логистическую регрессию на 16 000 вымышленных анкет. Для каждого ответа модель рассчитывает его вклад в общую оценку нагрузки. В разборе факторы расположены от самого значимого к менее значимым.</p>
        <p>Модель не использует банковский скоринг и не предсказывает вероятность одобрения. Сервис не запрашивает кредитную историю и не отправляет данные в Сбер.</p>
        <h2>Что происходит с анкетой</h2>
        <p>Отправленная анкета получает номер и дату. Ответы сохраняются в файле JSON. В него же записываются признаки модели и её выводы. Откройте «Мои разборы», чтобы выгрузить все ответы в CSV или выбрать одну анкету и скачать её в формате JSON.</p>
        <p>Если связь прервётся после сохранения, откройте анкету в истории и нажмите «Повторить запрос». Заполнять её заново не придётся.</p>
        <a className="btn primary" href="/anketa">Заполнить анкету</a>
      </article>
      <aside className="panel guide-aside">
        <Spot idx={1}/><h3>Пример заявки</h3>
        <p>Посмотрите на одну и ту же анкету при успешном разборе и при имитации сбоя API Сбера.</p>
        <a className="guide-link" href="/primer"><CircleCheck/>Готовый разбор</a>
        <a className="guide-link" href="/primer/sboy"><CloudOff/>Ошибка связи</a>
        <a className="guide-link" href="/anketa?scenario=offline"><FileText/>Проверить сбой на анкете</a>
      </aside>
    </div>
  </main>
}
export default function Portal({screen}:{screen:Screen}){
  return <div className={'site '+screen}>
    <Header screen={screen}/>
    {screen==='home'?<Home/>:screen==='guide'?<Guide/>:screen==='form'?<Questionnaire/>:screen==='history'?<Reports/>:<Report screen={screen}/>}
    <footer><div className="wrap"><Brand/><p>Учебный проект. Сервис не выдаёт кредиты и не связан с банками.</p><a href="/kak-eto-rabotaet">О сервисе</a></div></footer>
  </div>
}
