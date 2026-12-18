import { createServer } from 'node:http'
import { readFile,mkdir,rename,writeFile,readdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { join,extname,resolve } from 'node:path'
import { spawn } from 'node:child_process'
import { service,summary } from './lib/service.mjs'

const root=fileURLToPath(new URL('.',import.meta.url))
try { process.loadEnvFile(join(root,'.env')) }
catch (error) { if (error.code !== 'ENOENT') throw error }
const data=resolve(root,process.env.NEYASNO_DATA_DIR||'data')
await mkdir(data,{recursive:true})
const store={
  async get(id){
    try{return JSON.parse(await readFile(join(data,id+'.json'),'utf8'))}
    catch(e){if(e.code==='ENOENT')return null;throw e}
  },
  async put(item){
    const target=join(data,item.id+'.json')
    const temp=target+'.'+crypto.randomUUID()+'.tmp'
    await writeFile(temp,JSON.stringify(item,null,2)+'\n',{mode:0o600,flag:'wx'})
    await rename(temp,target)
  },
  async list(){
    const items=[]
    for(const f of await readdir(data)){
      if(!/^[a-f0-9-]{36}\.json$/.test(f))continue
      const item=await this.get(f.slice(0,-5))
      if(item)items.push(summary(item))
    }
    return items
  }
}
const port=Number(process.env.PORT||3641)
const origin='http://127.0.0.1:'+port
const routes=new Set(["/","/anketa","/kak-eto-rabotaet","/moi-razbory","/razbor","/primer","/primer/sboy"])
const publicDir=join(root,'public')
const files=new Set(await readdir(publicDir))
const mime={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.ttf':'font/ttf','.webp':'image/webp','.jpg':'image/jpeg','.svg':'image/svg+xml','.txt':'text/plain; charset=utf-8'}
const app=createServer(async (req,res)=>{
  res.setHeader('X-Content-Type-Options','nosniff')
  res.setHeader('Cache-Control','no-store')
  res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'")
  try{
    if(req.headers.host!=='127.0.0.1:'+port || (req.headers.origin && req.headers.origin!==origin)) {
      res.writeHead(403);res.end();return
    }
    const url=new URL(req.url,origin)
    const page=url.pathname.replace(/\/$/,'')||'/'
    if(page==='/api/reports'){
      let body=''
      req.setEncoding('utf8')
      for await(const part of req){
        body+=part
        if(body.length>8192){res.writeHead(413);res.end();return}
      }
      const request=new Request(url,{method:req.method,headers:req.headers,body:req.method==='POST'?body:undefined})
      const reply=await service(request,store)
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
app.listen(port,'127.0.0.1',()=>{
  console.log('Сайт открыт по адресу '+origin+'\nАнкеты сохраняются в '+data+'\nЧтобы остановить сервер, нажмите Ctrl+C.')
  if(process.platform==='win32' && process.argv.includes('--open')){
    const browser=spawn('explorer.exe',[origin],{detached:true,windowsHide:true,stdio:'ignore'})
    browser.on('error',()=>console.log('Откройте '+origin+' в браузере.'));browser.unref()
  }
})
