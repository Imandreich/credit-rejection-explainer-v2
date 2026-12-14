// Run with Node.js. Deterministic synthetic examples, never customer data.
// Labels represent pressure in a fictional budget scenario, NOT actual loan decisions.
import { writeFileSync } from 'node:fs'
import { features } from '../lib/features.mjs'
let seed = 93731
function random() {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
  return seed / 2**32
}
const logistic = n => 1 / (1 + Math.exp(-n))
const rows = []
for (let i=0; i<16000; i++) {
  const income = 20000 + Math.round(random() * 200000)
  const late = random() < .25 ? 'yes' : 'no'
  const f = features({
    income, amount: 10000 + Math.round(income * 14 * random()), term: 6 + Math.round(54*random()),
    expenses: Math.round(income * .85 * random()),
    loans: random() < .25 ? 0 : Math.round(income * .58 * random()),
    cards: random() < .45 ? 0 : Math.round(income * 2.8 * random()),
    late, days: late === 'yes' ? 1 + Math.round(random()*100) : null,
    tenure: Math.round(84 * random()**2)
  })
  const load = f.loans + f.principal + f.cards * .05
  const label = random() < logistic(-3.85 + load * 4.1 + f.expenses * 2.8 + f.late * 2 + f.tenure * .92 + f.cards * .24)
  rows.push({x: [1, ...Object.values(f)], y: Number(label), keys: Object.keys(f)})
}
const w = new Array(rows[0].x.length).fill(0)
for (let epoch=0; epoch<100; epoch++) {
  for (const {x,y} of rows) {
    const err = logistic(x.reduce((s,n,i)=>s+n*w[i],0))-y
    for (let j=0; j<w.length; j++) w[j] -= .04 / (1 + epoch*.35) * err * x[j]
  }
}
const params = {
  version: 'budget-logit-1', training:'synthetic', rows:rows.length,
  intercept: +w[0].toFixed(7),
  weights:Object.fromEntries(rows[0].keys.map((k,i)=>[k,+w[i+1].toFixed(7)]))
}
writeFileSync(new URL('./weights.mjs', import.meta.url), 'export default '+JSON.stringify(params,null,2)+'\n')
console.log(params)
