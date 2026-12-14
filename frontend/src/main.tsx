import {createRoot} from 'react-dom/client'
import Portal from './components/Portal'
import type {Screen} from '../lib/types'
const routes:Record<string,[Screen,string]>={
  "/": [
    "home",
    "неясно — разбор кредитной заявки"
  ],
  "/anketa": [
    "form",
    "Анкета — неясно"
  ],
  "/kak-eto-rabotaet": [
    "guide",
    "Как это работает — неясно"
  ],
  "/moi-razbory": [
    "history",
    "Мои разборы — неясно"
  ],
  "/razbor": [
    "report",
    "Результат разбора — неясно"
  ],
  "/primer": [
    "sample",
    "Пример разбора — неясно"
  ],
  "/primer/sboy": [
    "failure",
    "Ошибка связи с банком — неясно"
  ]
}
const [screen,title]=routes[location.pathname.replace(/\/$/,'')||'/']||routes['/']
document.title=title
createRoot(document.getElementById('root')!).render(<Portal screen={screen}/>)
