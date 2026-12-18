import {randomUUID} from 'node:crypto'

const oauth = 'https://ngw.devices.sberbank.ru:9443/api/v2/oauth'
const chat = 'https://api.giga.chat/v1/chat/completions'

// Only category names and reviewed phrases are sent to the model.
export function createGigaChat(env=process.env, request=fetch) {
  let token, pending
  async function authorize(key) {
    const response = await request(oauth, {
      method:'POST', redirect:'error', signal:AbortSignal.timeout(3000),
      headers:{
        'Content-Type':'application/x-www-form-urlencoded', Accept:'application/json',
        Authorization:'Basic '+key, RqUID:randomUUID()
      },
      body:new URLSearchParams({scope:env.GIGACHAT_SCOPE || 'GIGACHAT_API_PERS'})
    })
    if (!response.ok) throw new Error('GIGACHAT_AUTH')
    const data=await response.json()
    if (!data.access_token) throw new Error('GIGACHAT_TOKEN')
    return {value:data.access_token, expires:Number(data.expires_at)}
  }
  return async function generate({factor,actions,reasons}) {
    const key=env.GIGACHAT_CREDENTIALS?.trim().replace(/^Basic\s+/i,'')
    if (!key) return null
    if (!token || !(token.expires > Date.now()+60000)) {
      pending ??= authorize(key).finally(()=>{pending=undefined})
      token=await pending
    }
    const current=token
    const response=await request(chat, {
      method:'POST', redirect:'error', signal:AbortSignal.timeout(5000),
      headers:{'Content-Type':'application/json', Authorization:'Bearer '+current.value},
      body:JSON.stringify({
        model:env.GIGACHAT_MODEL || 'GigaChat-2',
        messages:[
          {role:'system',content:'Составь короткую подсказку по фактору нагрузки. Выбери одно действие и подходящее к нему пояснение без повторов. Используй фразы из списков дословно. Ответ только в формате JSON с полями action и reason.'},
          {role:'user',content:JSON.stringify({factor,actions,reasons})}
        ],
        response_format:{type:'json_schema',schema:{
          type:'object',properties:{
            action:{type:'string',enum:actions}, reason:{type:'string',enum:reasons}
          },required:['action','reason']
        }},
        stream:false,max_tokens:200
      })
    })
    if (response.status===401 && token===current) token=undefined
    if (!response.ok) throw new Error('GIGACHAT_CHAT')
    const data=await response.json()
    return JSON.parse(data.choices[0].message.content)
  }
}
