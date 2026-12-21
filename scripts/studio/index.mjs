import fs from 'node:fs'
import http from 'node:http'
import {fileURLToPath} from 'node:url'
import {randomUUID} from 'node:crypto'
import {loadCatalog} from '../../server/catalog.mjs'
import {createTaskRouter} from '../../server/task-routing.mjs'
import {createOllamaAdapter} from '../../server/model-providers.mjs'
import {verify} from './verify.mjs'

const root=fileURLToPath(new URL('../../',import.meta.url))
const router=createTaskRouter(loadCatalog(root))
const model=createOllamaAdapter({enabled:true,defaultModel:'qwen2.5:1.5b',timeoutMs:120000})
const origin='http://127.0.0.1:8791'
const output=root+'.data/studio/'
fs.mkdirSync(output,{recursive:true})
const read=file=>fs.readFileSync(new URL(file,import.meta.url),'utf8')
const latest=()=>fs.readdirSync(output).filter(x=>/^\d{13}-[a-f0-9-]+$/.test(x)&&fs.existsSync(output+x+'/ready.json')).sort().pop()
let last=latest()
let status=last?JSON.parse(fs.readFileSync(output+last+'/ready.json')):{stage:'Waiting for a brief'}
function plan(brief){
  if(typeof brief!=='string'||brief.length>1500) throw Error('Use a brief under 1500 characters.')
  const type=/gallery|wallpaper|photo album/i.test(brief)?'gallery':/to.do|todo|task list/i.test(brief)?'todo':null
  if(!type) throw Error('Choose a supported app: wallpaper gallery or to-do list.')
  const route=router.preview({objective:'Responsive frontend UI with browser tests',requirements:[type]})
  const roles=['ux_designer','frontend_engineer','qa_test_engineer']
  if(!roles.every(r=>route.selected_roles.includes(r))) throw Error('Required roles unavailable')
  return {brief,type,roles,route}
}
async function build(spec){
  const id=Date.now()+'-'+randomUUID()
  const dir=output+id+'/'
  fs.mkdirSync(dir)
  const log=[]
  function step(stage,detail={}){
    log.push({stage,time:new Date(),...detail})
    status={id,busy:true,stage,log}
    fs.writeFileSync(dir+'progress.json',JSON.stringify({spec,...status},null,2))
  }
  try{
    step('Approved locally',spec)
    async function ask(role,task){
      const response=await model.complete({messages:[{role:'system',content:'You are the '+role+'. '+task},{role:'user',content:spec.brief}],temperature:0.15,max_tokens:100})
      if(!response.content.trim()) throw Error('Empty model response')
      return response.content.trim()
    }
    step('UX designer • drafting a visual direction')
    const design=await ask(spec.roles[0],'Describe the visual direction and a short product name in one sentence. No code.')
    step('Frontend engineer • choosing layout and theme',{design})
    const answer=await ask(spec.roles[1],'Use this direction: '+design+' Return only JSON with keys title (short app name), accent (bright hex color #RRGGBB), layout (compact or spacious), corners (round or square).')
    const config=JSON.parse(answer.match(/\{[^{}]+\}/)?.[0]||'null')
    if(!config||typeof config.title!=='string'||!config.title.trim()) throw Error('Model returned an invalid design. Try again.')
    const title=config.title.replace(/[^\p{L}\p{N} &-]/gu,'').replaceAll('&','&amp;').slice(0,40)
    const color=/^#[0-9a-f]{6}$/i.test(config.accent)?config.accent:'#bff58b'
    const html=read('shell.html').replaceAll('@title',title).replaceAll('@accent',color)
      .replaceAll('@size',config.layout==='compact'?'190':'270').replaceAll('@radius',config.corners==='square'?'4':'18')
      .replace('@component',read(spec.type+'.html').replaceAll('@size',config.layout==='compact'?'190':'270'))
    fs.writeFileSync(dir+'index.html',html)
    step('QA engineer • running browser checks',{config})
    const checks=await verify(html,spec.type)
    step('Verified',{checks})
    status={id,busy:false,stage:'Ready',title,checks,log}
    fs.writeFileSync(dir+'ready.json',JSON.stringify(status,null,2))
    last=id
  }catch(e){
    step('Build failed',{error:e.message})
    status={...status,busy:false,stage:'Failed • '+e.message.slice(0,200)}
    console.error(e)
  }
}
http.createServer(async(req,res)=>{
  res.setHeader('Cache-Control','no-store')
  res.setHeader('X-Frame-Options','DENY')
  res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src blob: data:; connect-src 'self'; base-uri 'none'; form-action 'none'")
  function send(data,code=200){
    res.writeHead(code,{'Content-Type':typeof data==='string'?'text/html; charset=utf-8':'application/json'})
    res.end(typeof data==='string'?data:JSON.stringify(data))
  }
  try{
    if(req.headers.host!==origin.slice(7))return send({},403)
    if(req.method==='GET'){
      if(req.url==='/')return send(read('studio.html'))
      if(req.url==='/status')return send({...status,last})
      const id=req.url.slice(5)
      if(req.url.startsWith('/app/')&&/^\d{13}-[a-f0-9-]+$/.test(id)&&fs.existsSync(output+id+'/ready.json'))return send(fs.readFileSync(output+id+'/index.html','utf8'))
    }
    if(req.method==='POST'&&req.headers.origin===origin&&req.headers['content-type']==='application/json'){
      let body=''
      req.setEncoding('utf8')
      for await(const part of req){body+=part;if(body.length>8000)return send({},413)}
      const input=JSON.parse(body),spec=plan(input.brief)
      if(req.url==='/plan')return send(spec)
      if(req.url==='/build'&&input.approved===true){
        if(status.busy)return send({error:'Already running'},409)
        build(spec).catch(console.error)
        return send(status,202)
      }
    }
    send({},404)
  }catch(e){send({error:e.message},400)}
}).listen(8791,'127.0.0.1',()=>console.log(origin))
