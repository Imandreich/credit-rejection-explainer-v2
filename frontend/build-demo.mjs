import {readFile,writeFile} from 'node:fs/promises'
import path from 'node:path'
import {createRequire} from 'node:module'
const req = createRequire(import.meta.url)
const esbuild=req('esbuild')
const read=file=>readFile(file,'utf8')
const uri=async (filename,mime)=>'data:'+mime+';base64,'+(await readFile('public/'+filename)).toString('base64')
const assets={
  '/favicon.svg':await uri('favicon.svg','image/svg+xml'),
  '/apple-tree.jpg':await uri('apple-tree.jpg','image/jpeg'),
  '/01-application.svg':await uri('01-application.svg','image/svg+xml'),
  '/02-analysis.svg':await uri('02-analysis.svg','image/svg+xml'),
  '/03-report.svg':await uri('03-report.svg','image/svg+xml'),
  '/onest.ttf':await uri('onest.ttf','font/ttf')
}
const code=await esbuild.build({
 entryPoints:['src/main.tsx'],write:false,bundle:true,jsx:'automatic',minify:true,define:{'process.env.NODE_ENV':'"production"'},
 nodePaths:process.env.NODE_PATH?.split(path.delimiter) || [],
 plugins:[{name:'single-file',setup(build){
  build.onLoad({filter:/[\\/]src[\\/]main\.tsx$/},async ({path})=>{
    const source=await read(path)
    const prelude=source.slice(0,source.indexOf('const [screen,title]'))
    return {loader:'tsx',contents:prelude+`
      const root=createRoot(document.getElementById('root')!)
      function render(){
        const [screen,title]=routes[location.hash.slice(1).split('?')[0]||'/']||routes['/']
        document.title=title
        root.render(<Portal key={location.hash} screen={screen}/>)
        window.scrollTo(0,0)
      }
      addEventListener('hashchange',render)
      render()
    `}
  })
  build.onLoad({filter:/[\\/]lib[\\/]client\.ts$/},async ({path})=>{
    const source=await read(path)
    return {loader:'ts',contents:source.slice(0,source.indexOf('export async function request'))+
      "export { browserRequest as request } from '../src/browser-store'\n"+
      source.slice(source.indexOf('export function download'))}
  })
  build.onLoad({filter:/[\\/]components[\\/].*\.tsx$/},async ({path})=>{
    let contents=(await read(path))
      .replaceAll('href="/','href="#/')
      .replaceAll("href={'/","href={'#/")
      .replaceAll("location.assign('/","location.assign('#/")
      .replaceAll("location.replace('/","location.replace('#/")
      .replaceAll('new URLSearchParams(location.search)',"new URLSearchParams(location.hash.split('?')[1]||'')")
      .replaceAll('/favicon.svg',assets['/favicon.svg'])
      .replaceAll('/apple-tree.jpg',assets['/apple-tree.jpg'])
      .replaceAll('Ответы сохраняются в файле JSON.', 'Ответы хранятся в этом браузере. Скачайте JSON, чтобы перенести их на другое устройство.')
      .replaceAll('Анкета сохранится в «Моих разборах».','Анкета сохранится в «Моих разборах» в этом браузере.')
    return {loader:'tsx',contents}
  })
 }}]
})
let css=await read('public/globals.css')
for(const [name,src] of Object.entries(assets))css=css.replaceAll(name,src)
const js=code.outputFiles[0].text.replaceAll('</script','<\\/script')
const license=await Promise.all(['licenses/react.txt','licenses/react-dom.txt','licenses/scheduler.txt','licenses/lucide-react.txt','public/Onest-LICENSE.txt'].map(read))
const shell=`<!DOCTYPE html><html lang="ru"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; font-src data:; connect-src 'none'; base-uri 'none'">
<title>неясно</title><link rel="icon" href="${assets['/favicon.svg']}">
<style>${css}</style></head>
<body><p id="volatile" class="notice" hidden>Хранилище браузера недоступно. Скачайте результат до закрытия страницы.</p>
<div id="root"></div><noscript>Включите JavaScript для работы сайта.</noscript>
<script>${js}</script><!-- ${license.join('\n').replaceAll('--','–')} --></body></html>`
await writeFile(process.argv[2]||'neyasno.html',shell)

