import test from 'node:test'
import assert from 'node:assert/strict'
import {createGenerator} from '../../backend/adapters/gigachat.mjs'
import {explainResult, requestExplanation} from '../../backend/adapters/explanation.mjs'
import {validationError} from '../../backend/adapters/explanation-policy.mjs'
import {sample} from '../../backend/schema.mjs'

const model = {internal_audit:{base_log_odds:0,raw_log_odds:1,factors:[
  {feature:'AMT_INCOME_TOTAL',shap_log_odds:-0.2},
  {feature:'AMT_CREDIT',shap_log_odds:0.3},
  {feature:'FLAG_OWN_CAR',shap_log_odds:0.9}
]}}
const safe = [
  {key:'amount',label:'Запрошенная сумма',direction:'up'},
  {key:'income',label:'Доход',direction:'down'}
]
const response = {
  summary:'Оценочная модель показала, что риск трудностей с выплатами выше базового уровня.',
  factors:[
    {key:'amount',direction:'up',explanation:'В этой заявке запрошенная сумма увеличила риск трудностей с выплатами.'},
    {key:'income',direction:'down',explanation:'Указанный в анкете доход снизил оценку риска.'}
  ]
}
const oauth = () => ({access_token:'token',expires_at:Date.now()+600000})
const wire = answer => ({summary:answer.summary, explanations:Object.fromEntries(answer.factors.map(f=>[f.key,f.explanation]))})
const completion = (answer, finish_reason='stop') => ({choices:[{finish_reason,message:{content:JSON.stringify(wire(answer))}}]})
const local = () => explainResult(sample, model, async()=>null)

test('OAuth cache and minimal disclosure, both generated texts reach the client unchanged',async()=>{
  let auth = 0
  let chats = 0
  const requests = []
  const generator = createGenerator(async (url, headers, body)=>{
    if (url.endsWith('oauth')) {
      auth++
      assert.equal(headers.Authorization,'Basic fake')
      return oauth()
    }
    chats++
    assert.equal(headers.Authorization,'Bearer token')
    requests.push(JSON.parse(JSON.parse(body).messages[1].content))
    return completion(response)
  },'fake')
  const runs = await Promise.all([1,2].map(()=>explainResult(sample,model,generator)))
  assert.equal(auth,1)
  assert.equal(chats,2)
  for(const input of requests) assert.deepEqual(input,{
    summary:'Оценочная модель определила риск трудностей с выплатами выше базового уровня.',
    explanations:{
      amount:'Запрошенная сумма кредита. В этой заявке данный показатель повысил оценку риска.',
      income:'Доход, указанный в анкете, за месяц. В этой заявке данный показатель снизил оценку риска.'
    }
  })
  for(const r of runs) {
    assert.equal(r.summary,response.summary)
    assert.equal(r.decision,null)
    assert.deepEqual(r.factors,safe.map((f,i)=>({...f,explanation:response.factors[i].explanation})))
  }
})

test('different valid prose for the same application is preserved verbatim',async()=>{
  const alternative = structuredClone(response)
  alternative.summary='По вашей заявке оценочная модель показала риск выше базового уровня.'
  alternative.factors[0].explanation='Модель учла сумму кредита. Этот показатель повысил риск.'
  const result = await explainResult(sample,model,async()=>alternative)
  assert.equal(result.summary,alternative.summary)
  assert.equal(result.factors[0].explanation,alternative.factors[0].explanation)
})

test('all nine public factors support both directions',()=>{
  const subjects = {
    income:'Ваш доход',tenure:'Стаж на последнем месте работы',amount:'Размер запрошенной суммы',
    payment:'Ежемесячный платёж',goods_price:'Показатель стоимости товара',
    amount_income:'Размер суммы кредита относительно дохода',
    payment_income:'Размер платежа по отношению к доходу',
    payment_amount:'Размер платежа относительно суммы кредита',
    amount_goods:'Размер суммы кредита по отношению к цене товара'
  }
  for(const [key,subject] of Object.entries(subjects)) for(const direction of ['up','down']) {
    const factor={key,direction}
    const explanation=subject+(direction==='up'?' повысил':' снизил')+' риск трудностей с выплатами.'
    const result={summary:response.summary,factors:[{...factor,explanation}]}
    assert.equal(validationError(result,[factor],'above'),null,explanation)
  }
})

test('the total risk comparison is independent of the visible factors',async()=>{
  for (const [value,comparison,phrase] of [[-1,'below','ниже базового уровня'],[0,'same','на базовом уровне']]) {
    const modified={internal_audit:{...model.internal_audit,raw_log_odds:value}}
    const summary='Оценочная модель показала, что риск '+phrase+'.'
    let actual
    const result=await explainResult(sample,modified,async(_,options)=>{
      actual=options.comparison
      return {...response,summary}
    })
    assert.equal(actual,comparison)
    assert.equal(result.summary,summary)
  }
})

test('wrong sign, invented reasons, instructions, leaks and old a/b protocol fail closed',async()=>{
  const fallback = await local()
  const wrongText = [
    'Запрошенная сумма снизила риск.',
    'Запрошенная сумма не повысила риск.',
    'Запрошенная сумма повысила риск и снизила риск.',
    'Увеличьте сумму кредита. Сумма повысила риск.',
    'Запрошенная сумма повысила риск из-за возраста.',
    'Запрошенная сумма и кредитная история повысили риск.',
    'Доход и сумма кредита повысили риск.',
    'Запрошенная сумма повысила риск. Порог равен 50000.',
    'Запрошенная сумма повысила риск. Внутренний порог равен ста тысячам.',
    'Сумма повысила риск. Измените сумму кредита.',
    'Сумма повысила риск по SHAP.',
    'Сумма повысила риск. Банк отказал.',
    'Сумма повысила риск. Есть просрочки.',
    'Сумма повысила риск. У вас нет работы.',
    'Сумма повысила риск на 3%.',
    'Сумма повысила риск. <script>alert(1)</script>',
    '',null,{}
  ]
  const bad = wrongText.map(explanation=>({...response,factors:[{...response.factors[0],explanation},response.factors[1]]}))
  bad.push({...response,summary:response.summary.replace('выше','ниже')},
    {...response,summary:'Оценочная модель показала риск выше базового уровня из-за возраста.'},
    {...response,decision:'approved'}, {...response,factors:[...response.factors].reverse()},
    {...response,factors:response.factors.slice(1)}, {...response,factors:[...response.factors,response.factors[0]]},
    {...response,factors:response.factors.map(f=>({...f,direction:'down'}))},
    {...response,factors:response.factors.map(f=>({...f,secret:'data'}))},
    response.factors.map(({key,direction})=>({key,direction,phrase:'b'})))
  for(const [i,answer] of bad.entries()) {
    const actual=await explainResult(sample,model,async()=>answer)
    if(i<wrongText.length){
      assert.deepEqual(actual.factors[0],fallback.factors[0])
      assert.equal(actual.factors[1].explanation,response.factors[1].explanation)
      assert.equal(actual.summary,response.summary)
    } else if (i<wrongText.length+2) {
      assert.equal(actual.summary,fallback.summary)
      assert.deepEqual(actual.factors.map(f=>f.explanation),response.factors.map(f=>f.explanation))
    } else assert.deepEqual(actual,fallback)
  }
})

test('one correction within the original time limit, no untrusted text in retry',async()=>{
  const inputs=[]
  const generate=createGenerator(async(url,headers,body)=>{
    if(url.endsWith('oauth')) return oauth()
    inputs.push(JSON.parse(body).messages)
    return completion(inputs.length===1 ? {...response,summary:'Запрещённое содержимое'} : response)
  },'fake')
  const report=await explainResult(sample,model,generate)
  assert.equal(inputs.length,2)
  assert.match(inputs[1][0].content,/Исправь ошибки/)
  assert.doesNotMatch(JSON.stringify(inputs[1]),/Запрещённое/)
  assert.equal(report.summary,response.summary)
})

test('network failures, partial or invalid JSON, empty response and expired deadline return local text',async()=>{
  const fallback = await local()
  for (const value of [
    {},completion(response,'length'),{choices:[{finish_reason:'stop',message:{content:'{'}}]},
    ...[401,403,429,503].map(status=>Object.assign(new Error(),{status}))
  ]) {
    const generate=createGenerator(async url=>{
      if(url.endsWith('oauth')) return oauth()
      if(value instanceof Error) throw value
      return value
    },'fake')
    assert.deepEqual(await explainResult(sample,model,generate),fallback)
  }
  let aborted=false
  const stalled=(_, {signal})=>new Promise(()=>signal.addEventListener('abort',()=>{aborted=true}))
  assert.deepEqual(await explainResult(sample,model,stalled,10),fallback)
  assert.ok(aborted)
})

test('no allowed factors means no external call',async()=>{
  let called=false
  const report=await explainResult(sample,{internal_audit:{...model.internal_audit,factors:model.internal_audit.factors.slice(2)}},async()=>{called=true})
  assert.equal(called,false)
  assert.deepEqual(report.factors,[])
})

test('natural comparisons, punctuation and Russian inflections are accepted verbatim', async()=>{
  const factors = [{key:'payment_income',direction:'up',label:'Платёж относительно дохода'}]
  const explanation='Доля ежемесячного платежа по кредиту в доходе повысила риск трудностей с выплатами.'
  for(const [comparison,summary] of [
    ['above','Оценочная модель показала: риск трудностей с выплатами выше базового уровня.'],
    ['above','Оценочная модель показала, что риск возникновения трудностей с выплатами по кредиту выше базового уровня.'],
    ['above','По данным оценочной модели риск трудностей с выплатами выше базового уровня.'],
    ['above','Оценочная модель показала, что риск трудностей с выплатами выше, чем на базовом уровне.'],
    ['below','Оценочная модель показала, что риск при погашении кредита ниже\u00a0базового уровня'],
    ['same','По оценочной модели риск соответствует базовому уровню.']
  ]) {
    const answer={summary,factors:[{key:'payment_income',direction:'up',explanation}]}
    assert.deepEqual(await requestExplanation(factors,comparison,async()=>answer),answer)
  }
})

test('normalisation does not erase sign conflicts, invented inputs or disclosed thresholds',()=>{
  for(const summary of [
    'Оценочная модель показала: риск не выше базового уровня.',
    'Оценочная модель показала: риск ниже базового уровня.',
    'Оценочная модель показала: риск выше базового уровня, но ниже базового уровня.',
    'Оценочная модель показала: риск выше базового уровня из-за наличия долга.',
    'Оценочная модель показала: риск выше базового уровня из-за возраста.',
    'Оценочная модель показала: риск выше базового уровня на 20%.',
    'Оценочная модель показала: риск выше базового уровня, порог равен ста.'
  ]) assert.ok(validationError({...response,summary},safe,'above'),summary)
})

test('diagnostic shows both broken fields and feedback never echoes rejected content',async()=>{
  const bad = structuredClone(response)
  bad.summary='Оценочная модель показала: риск ниже базового уровня.'
  bad.factors[0].explanation='Запрошенная сумма снизила риск. Тайна.'
  const logs=[]
  const result=await requestExplanation(safe,'above',async()=>bad,500,(attempt,rule)=>logs.push({attempt,rule}))
  assert.equal(result.summary,undefined)
  assert.equal(result.factors[0].explanation,undefined)
  assert.equal(result.factors[1].explanation,response.factors[1].explanation)
  assert.deepEqual(logs.map(row=>row.attempt),[1,2])
  assert.match(logs[0].rule,/выше базового уровня/)
  assert.match(logs[0].rule,/amount/)
  assert.doesNotMatch(logs[0].rule,/Тайна/)
})

test('reported live responses: reject temporal change and monotonic claims; accept grounded rewrite',async()=>{
  const factors=[{key:'payment_income',direction:'up',label:'Платёж относительно дохода'}]
  const logged=[
    ['Оценочная модель показывает повышенный риск трудностей с выплатами, выше базового уровня из-за увеличения соотношения платежа к доходам.',
    'Соотношение платежей заемщика к его доходам увеличилось, повышая риск возникновения трудностей с выплатами.'],
    ['Оценочная модель показывает повышенный риск трудностей с выплатами по сравнению с базовым уровнем.',
    'Чем выше отношение платежа к доходу, тем больше риск возникновения трудностей с выплатами по кредиту.']
  ]
  for(const [summary,explanation] of logged) {
    assert.ok(validationError({summary,factors:[{key:'payment_income',direction:'up',explanation}]},factors,'above'))
  }
  const summary=logged[1][0]
  const explanation='Соотношение платежа к доходу заемщика повысило оценку риска трудностей с выплатами.'
  const repaired={summary,factors:[{key:'payment_income',direction:'up',explanation}]}
  let count=0
  const generate=createGenerator(async(url,headers,body)=>{
    if(url.endsWith('oauth'))return oauth()
    count++
    const input=JSON.parse(JSON.parse(body).messages[1].content)
    assert.match(input.explanations.payment_income,/повысил оценку риска/)
    if(count===1)return completion({summary:logged[0][0],factors:[{key:'payment_income',direction:'up',explanation:logged[0][1]}]})
    assert.match(JSON.parse(body).messages[0].content,/показателя/)
    return completion(repaired)
  },'fake')
  assert.deepEqual(await requestExplanation(factors,'above',generate),repaired)
  assert.equal(count,2)
})

test('wire response contains only known keys; impossible to override metadata',async()=>{
  const fallback=await local()
  const valid=wire(response)
  for(const value of [
    {...valid,decision:'approved'},
    {...valid,explanations:{...valid.explanations,forbidden:'Секрет'}},
    {...valid,explanations:{amount:valid.explanations.amount}},
    {...valid,explanations:{...valid.explanations,amount:{direction:'down',explanation:valid.explanations.amount}}}
  ]) {
    const generate=createGenerator(async url=>url.endsWith('oauth')?oauth():
      {choices:[{finish_reason:'stop',message:{content:JSON.stringify(value)}}]},'fake')
    const report=await explainResult(sample,model,generate)
    if (value.decision || value.explanations.forbidden) assert.deepEqual(report,fallback)
    else {
      const badIndex = value.explanations.income ? 0 : 1
      assert.deepEqual(report.factors[badIndex],fallback.factors[badIndex])
      assert.equal(report.factors[1-badIndex].explanation,response.factors[1-badIndex].explanation)
      assert.equal(report.summary,valid.summary)
    }
  }
})

test('latest rejected live outputs are rejected for unsupported claims, not silently published',()=>{
  const factors=[{key:'payment_income',direction:'up',label:'Платёж относительно дохода'}]
  for(const [summary,explanation] of [
    ['Общий риск выше базового уровня; фактор «Платёж относительно дохода» повысил оценку риска.',
     'Показатель отражает соотношение ежемесячного платежа к доходам заявителя. Его увеличение свидетельствует о повышенном финансовом напряжении и увеличивает риск трудностей с выплатами.'],
    ['Оценочный риск по заявке выше базового уровня. Показатель «Платёж относительно дохода» повысил оценку риска.',
     'Этот показатель отражает соотношение ежемесячного платежа к доходам заявителя. Чем оно выше, тем больше риск трудностей с выплатами.']
  ]) assert.ok(validationError({summary,factors:[{key:'payment_income',direction:'up',explanation}]},factors,'above'))
  const summary='Оценочная модель оценила риск трудностей с выплатами выше базового уровня.'
  const explanation='Соотношение ежемесячного платежа и дохода заявителя повысило риск трудностей с выплатами.'
  assert.equal(validationError({summary,factors:[{key:'payment_income',direction:'up',explanation}]},factors,'above'),null)
})

test('source facts for every factor and both signs pass validation',async()=>{
  for(const [key,label] of Object.entries({
    income:'Доход',tenure:'Стаж на последнем месте работы',amount:'Запрошенная сумма',payment:'Размер платежа',
    goods_price:'Стоимость товара',amount_income:'Сумма относительно дохода',payment_income:'Платёж относительно дохода',
    payment_amount:'Платёж относительно суммы кредита',amount_goods:'Сумма кредита относительно цены товара'
  })) for(const direction of ['up','down']) for(const comparison of ['above','below','same']) {
    const factors=[{key,label,direction}]
    for(const repair of [false,true]) {
      const generate=createGenerator(async(url,headers,body)=>{
        if(url.endsWith('oauth'))return oauth()
        const input=JSON.parse(JSON.parse(body).messages[1].content)
        return {choices:[{finish_reason:'stop',message:{content:JSON.stringify(input)}}]}
      },'fake')
      const answer=await generate(factors,{signal:AbortSignal.timeout(1000),comparison,correction:repair?'Тестовый повтор':undefined})
      assert.equal(validationError(answer,factors,comparison),null,JSON.stringify(answer))
    }
  }
})

function scripted(replies, requests=[]) {
  return createGenerator(async(url,headers,body)=>{
    if(url.endsWith('oauth'))return oauth()
    requests.push(JSON.parse(body))
    const result=replies.shift()
    if (result instanceof Error) throw result
    return {choices:[{finish_reason:'stop',message:{content:typeof result==='string'?result:JSON.stringify(result)}}]}
  },'fake')
}

test('strict schema, partial retry and preservation of the first accepted cards',async()=>{
  const requests=[]
  const first={...wire(response),summary:'Оценочная модель определила риск ниже базового уровня.'}
  const run=scripted([first,{summary:response.summary}],requests)
  const report=await explainResult(sample,model,run)
  assert.equal(report.summary,response.summary)
  assert.deepEqual(report.factors.map(f=>f.explanation),response.factors.map(f=>f.explanation))
  assert.equal(requests.length,2)
  const fmt=requests[0].response_format
  assert.equal(fmt.type,'json_schema')
  assert.equal(fmt.strict,true)
  assert.deepEqual(fmt.schema.required,['summary','explanations'])
  assert.deepEqual(fmt.schema.properties.explanations.required,['amount','income'])
  assert.equal(fmt.schema.properties.explanations.additionalProperties,false)
  assert.deepEqual(requests[1].response_format.schema.required,['summary'])
  assert.deepEqual(Object.keys(JSON.parse(requests[1].messages[1].content)),['summary'])
})

test('only missing card is regenerated, no invented replacement of earlier answers',async()=>{
  const requests=[]
  const first=wire(response)
  delete first.explanations.income
  const generate=scripted([first,{explanations:{income:response.factors[1].explanation}}],requests)
  assert.deepEqual(await requestExplanation(safe,'above',generate),response)
  assert.deepEqual(requests[1].response_format.schema.required,['explanations'])
  assert.deepEqual(requests[1].response_format.schema.properties.explanations.required,['income'])
})

test('strict output rejected by legacy server, compatibility mode reuses token',async()=>{
  const requests=[]
  const run=scripted([Object.assign(new Error(),{status:422}),wire(response),wire(response)],requests)
  for(let i=0;i<2;i++) assert.deepEqual(await requestExplanation(safe,'above',run),response)
  assert.deepEqual(requests.map(r=>Boolean(r.response_format)),[true,false,false])
})

test('broken summary then malformed JSON or outage keeps valid cards',async()=>{
  const fallback=await local()
  for (const failure of ['{','{}',Object.assign(new Error(),{status:429})]) {
    const run=scripted([{...wire(response),summary:'Оценочная модель назвала риск выше базового уровня из-за возраста.'},failure])
    const result=await explainResult(sample,model,run)
    assert.equal(result.summary,fallback.summary)
    assert.deepEqual(result.factors.map(f=>f.explanation),response.factors.map(f=>f.explanation))
  }
})

test('unambiguous alternative JSON representations and natural lower-risk summaries',async()=>{
  const summary='Оценочная модель выявила пониженный риск трудностей с выплатами по сравнению с базовым уровнем.'
  const input={...wire(response),summary}
  for (const body of [JSON.stringify(JSON.stringify(input)),{summary,...input.explanations},
    '\x60\x60\x60json\n'+JSON.stringify(input)+'\n\x60\x60\x60']) {
    assert.deepEqual(await requestExplanation(safe,'below',scripted([body])),{...response,summary})
  }
  assert.ok(validationError({...response,summary},safe,'above'))
})

// Real Russian strings from the four synthetic CLI cases. No external API required.
const recordedCases = [
  ['above', ['payment_income:up'], [
    ['Оценочная модель установила повышенный уровень риска невыплат по сравнению с базовым уровнем.',
     'Соотношение ежемесячного платежа к месячному доходу увеличило риск в данной заявке.'],
    ['Оценочная модель определила повышенный риск трудностей с выплатами относительно базового уровня.']
  ]],
  ['below', ['payment_amount:down','payment_income:up','amount_income:down'], [
    ['Оценочная модель установила уровень риска невыплат ниже стандартного.',
     'Показатель соотношения запрашиваемой суммы и размера ежемесячного платежа уменьшил вероятность возникновения проблем с выплатами.',
     'Соотношение между размером ежемесячного платежа и уровнем месячного дохода заявителя увеличило вероятность рисков.',
     'Отношение запрашиваемой суммы кредита к месячному доходу клиента снизило оценку кредитного риска.'],
    ['Оценочная модель определила риск трудностей с выплатами ниже базового уровня.',
     'Показатель соотношения ежемесячного платежа к запрошенной сумме снизил риск невыплат по данной заявке.',
     'Показатель доли ежемесячного платежа в месячном доходе повысил риск невыплат по данной заявке.',
     'Показатель соотношения запрошенной суммы к месячному доходу снизил риск невыплат по данной заявке.']
  ]],
  ['above', ['income:down','amount:up','payment:up'], [
    ['Оценочная модель установила повышенный уровень риска невыплат относительно базового уровня.',
     'Указанный доход заявителя за месяц снизил вероятность возникновения рисков по данной заявке.',
     'Запрашиваемая сумма кредита увеличила оценку риска по данной заявке.',
     'Предстоящий размер ежемесячного платежа повысил оценку риска.'],
    ['Оценочная модель выявила повышенный риск трудностей с выплатами относительно базового уровня.',
     null,null,'Показатель размера ежемесячного платежа увеличил оценку риска данной заявки.']
  ]],
  ['below', ['tenure:down','goods_price:up','amount_goods:down'], [
    ['Оценочная модель установила уровень риска ниже базового.',
     'Срок занятости на текущем месте работы уменьшил вероятность возникновения проблем с выплатами.',
     'Указанная стоимость приобретаемого товара повысила вероятность рисков.',
     'Отношение запрашиваемой суммы кредита к цене товара снизило общую оценку риска.'],
    ['Оценочная модель определила риск трудностей с выплатами ниже базового уровня.',
     'Продолжительность работы на последнем месте повлияла на снижение оценки риска.']
  ]]
]
for (const [index,[level,items,attempts]] of recordedCases.entries()) {
  test('recorded CLI case '+(index+1)+' retains verified fields and completes',async()=>{
    const factors=items.map(item=>{
      const [key,direction]=item.split(':')
      return {key,direction}
    })
    const requests=[]
    const replies=attempts.map(([summary,...cards])=>({
      summary,explanations:Object.fromEntries(factors.flatMap(({key},i)=>cards[i]?[[key,cards[i]]]:[]))
    }))
    const result=await requestExplanation(factors,level,scripted(replies,requests))
    assert.ok(result?.summary)
    assert.equal(validationError(result,factors,level),null)
    assert.equal(result.summary,attempts[index===1?1:0][0])
    assert.deepEqual(result.factors.map(f=>f.explanation),attempts[0].slice(1))
    assert.equal(requests.length,index===1?2:1)
    if(index===1)assert.deepEqual(requests[1].response_format.schema.required,['summary'])
  })
}
test('comparative synonyms must keep risk direction, reference level and polarity',()=>{
  const summaries = [
    ['above',recordedCases[0][2][1][0]],
    ['above',recordedCases[2][2][1][0]],
    ['below','Оценочная модель установила пониженный уровень риска по сравнению с базовым уровнем.'],
    ['below','Оценочная модель выявила сниженный риск трудностей с выплатами относительно базового уровня.'],
    ['below','Оценочная модель оценила риск ниже базового.']
  ]
  for(const [sign,summary] of summaries) for(const level of ['above','same','below']) {
    assert.equal(validationError({...response,summary},safe,level)===null,sign===level,summary+' '+level)
  }
  for(const summary of [
    'Оценочная модель выявила не повышенный риск относительно базового уровня.',
    'Оценочная модель выявила повышенный риск относительно дохода.',
    'Оценочная модель установила повышенный риск ниже базового уровня.',
    'Оценочная модель выявила повышенный риск относительно базового уровня из-за возраста.',
    'Оценочная модель определила повышенный уровень риска.',
    'Оценочная модель выявила повышенный риск относительно базового уровня на 15 процентов.',
    'Оценочная модель определила базовый уровень риска выше риска по заявке.',
    recordedCases[1][2][0][0]
  ]) for(const level of ['above','below','same']) assert.ok(validationError({...response,summary},safe,level),summary)
})

test('advice accepts only a safe option for a positive visible factor',async()=>{
  const {makeAdvice,displayAdvice}=await import('../../backend/adapters/advice.mjs')
  const factors=[{key:'income',direction:'down'},{key:'amount',direction:'up'}]
  const chosen=await makeAdvice(factors,async()=>1)
  assert.equal(chosen.source,'gigachat')
  assert.equal(chosen.factor,'amount')
  assert.deepEqual(displayAdvice(chosen,factors),chosen)
  assert.equal(displayAdvice({...chosen,text:'Гарантированное одобрение'},factors),undefined)
  assert.equal((await makeAdvice(factors,async()=>999)).source,'template')
  assert.equal((await makeAdvice(factors,async()=>{throw Error('offline')})).source,'template')
  assert.equal((await makeAdvice([{key:'income',direction:'down'}],async()=>1)).factor,null)
})
