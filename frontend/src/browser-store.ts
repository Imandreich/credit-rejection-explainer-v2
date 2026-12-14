// Standalone edition. Use the browser's private file system if available.
// File URLs can have restricted storage in some browsers.
import {summary,service} from '../lib/service.mjs'
import type {Entry} from '../lib/types'

const prefix='neyasno.offline.report.'
const session=new Map<string,Entry>()
async function getFolder() {
  try {
    const root=await navigator.storage.getDirectory()
    return await root.getDirectoryHandle('neyasno-reports',{create:true})
  } catch {return null}
}

export async function browserRequest<T>(suffix='',body?:unknown):Promise<T>{
  const dir=await getFolder()
  const store={
    async get(id:string){
      if(dir) {
        try {
          const handle=await dir.getFileHandle(id+'.json')
          return JSON.parse(await (await handle.getFile()).text())
        } catch(e) {if(e.name!=='NotFoundError')throw e}
      }
      try{return JSON.parse(localStorage.getItem(prefix+id)||'null')||session.get(id)} catch{return session.get(id)}
    },
    async put(record:Entry){
      const text=JSON.stringify(record,null,2)
      if(dir){
        const handle=await dir.getFileHandle(record.id+'.json',{create:true})
        const stream=await handle.createWritable()
        await stream.write(text)
        await stream.close()
        return
      }
      try{localStorage.setItem(prefix+record.id,text)}catch{
        session.set(record.id,record)
        const note=document.querySelector('#volatile')
        if(note)note.hidden=false
      }
    },
    async list(){
      const ids=new Set<string>(session.keys())
      if(dir){
        for await(const name of dir.keys())if(name.endsWith('.json'))ids.add(name.slice(0,-5))
      } else {
        try{for(const k of Object.keys(localStorage))if(k.startsWith(prefix))ids.add(k.slice(prefix.length))}catch{}
      }
      const result=[]
      for(const id of ids) {
        const entry=await this.get(id)
        if(entry)result.push(summary(entry))
      }
      return result
    }
  }
  // An in-process request object, never sent over the network.
  const input=new Request('https://offline.invalid/api/reports'+suffix,body?{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)
  }:undefined)
  const response=await service(input,store)
  const value=await response.json()
  if(!response.ok&&value.error!=='BANK_UNAVAILABLE')throw new Error(value.error)
  return value
}
