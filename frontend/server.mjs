import { createServer } from 'node:http'
import { readFile, readdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { join,extname,resolve } from 'node:path'
import {timingSafeEqual, createHash, randomBytes} from 'node:crypto'
import { spawn } from 'node:child_process'
import { service } from '../backend/service.mjs'
import { createJsonStore } from '../backend/storage/json-store.mjs'

import {gigachatEnabled} from '../backend/adapters/gigachat.mjs'
console.info('[GigaChat]', gigachatEnabled ? 'enabled' : 'local explanations')

const root=fileURLToPath(new URL('.',import.meta.url))
const data=resolve(root,process.env.NEYASNO_DATA_DIR||'../data-v2')
const store=await createJsonStore(data)
const port=Number(process.env.PORT||3641)
const origin='http://127.0.0.1:'+port
const hosted=process.env.NEYASNO_HOSTED==='1'
const publicOrigin=hosted ? new URL(process.env.RENDER_EXTERNAL_URL || process.env.NEYASNO_PUBLIC_URL).origin : origin
const pass=process.env.NEYASNO_DEMO_PASSWORD || ''
if(hosted && (pass.length<16 || !publicOrigin.startsWith('https://'))) throw Error('Hosted demo needs HTTPS origin and a strong password')
const hash=value=>createHash('sha256').update(value).digest()
const authHeader='Basic '+Buffer.from('demo:'+pass).toString('base64')
const authorized=req=>!hosted||timingSafeEqual(hash(req.headers.authorization||''),hash(authHeader))
let active=0, minute=0, requests=0
const routes=new Set(["/","/anketa","/kak-eto-rabotaet","/razbor"])
const publicDir=join(root,'public')
const files=new Set(await readdir(publicDir))
const mime={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.ttf':'font/ttf','.webp':'image/webp','.jpg':'image/jpeg','.svg':'image/svg+xml','.txt':'text/plain; charset=utf-8'}
const app=createServer(async (req,res)=>{
  res.setHeader('X-Content-Type-Options','nosniff')
  res.setHeader('Cache-Control','no-store')
  res.setHeader('Referrer-Policy','no-referrer')
  res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'")
  try{
    if(req.url==='/healthz' && req.method==='GET'){
      res.writeHead(200,{'Content-Type':'text/plain'});res.end('ok');return
    }
    const expectedHost=new URL(publicOrigin).host
    if(req.headers.host!==expectedHost || (req.headers.origin && req.headers.origin!==publicOrigin)){
      res.writeHead(403);res.end();return
    }
    if(!authorized(req)){
      res.writeHead(401,{'WWW-Authenticate':'Basic realm="Neyasno"'});res.end('Authentication required');return
    }
    const url=new URL(req.url,publicOrigin)
    const page=url.pathname.replace(/\/$/,'')||'/'
    // A separate opaque browser session protects access even when the site password is shared.
    let session=(req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith('neyasno_session='))?.slice('neyasno_session='.length)
    if(!/^[a-f0-9]{64}$/.test(session||'')){
      session=randomBytes(32).toString('hex')
      res.setHeader('Set-Cookie',`neyasno_session=${session}; Path=/; HttpOnly; SameSite=Strict; Max-Age=86400${hosted?'; Secure':''}`)
    }
    const ownerHash=hash(session).toString('hex')
    if(page==='/api/reports'){
      let body=''
      req.setEncoding('utf8')
      for await(const part of req){
        body+=part
        if(body.length>8192){res.writeHead(413);res.end();return}
      }
      const request=new Request(url,{method:req.method,headers:req.headers,body:req.method==='POST'?body:undefined})
      if(hosted && req.method==='POST'){
        const now=Math.floor(Date.now()/60000)
        if(now!==minute){minute=now;requests=0}
        if(active>=1 || requests>=12){
          res.writeHead(429,{'Content-Type':'application/json','Retry-After':'60'});res.end(JSON.stringify({error:'RATE_LIMIT'}));return
        }
        active++;requests++
        try{
          const reply=await service(request,store,ownerHash)
          res.writeHead(reply.status,Object.fromEntries(reply.headers))
          res.end(Buffer.from(await reply.arrayBuffer()));return
        }finally{active--}
      }
      const reply=await service(request,store,ownerHash)
      res.writeHead(reply.status,Object.fromEntries(reply.headers))
      res.end(Buffer.from(await reply.arrayBuffer()));return
    }
    const filename=routes.has(page)?'index.html':page.slice(1)
    if(!files.has(filename)||!['GET','HEAD'].includes(req.method)){res.writeHead(404);res.end();return}
    const content=await readFile(join(publicDir,filename))
    res.writeHead(200,{'Content-Type':mime[extname(filename)]||'application/octet-stream'})
    res.end(content)
  }catch{res.writeHead(500);res.end()}
})
app.on('error',error=>{
  console.error(error.code==='EADDRINUSE'?'Порт занят. Если сайт уже запущен, откройте '+origin:error.message)
  process.exitCode=1
})
app.listen(port,hosted?'0.0.0.0':'127.0.0.1',()=>{
  console.log('Сайт открыт по адресу '+origin+'\nАнкеты сохраняются в '+data+'\nЧтобы остановить сервер, нажмите Ctrl+C.')
  if(process.platform==='win32' && process.argv.includes('--open')){
    const browser=spawn('explorer.exe',[origin],{detached:true,windowsHide:true,stdio:'ignore'})
    browser.on('error',()=>console.log('Откройте '+origin+' в браузере.'));browser.unref()
  }
})
