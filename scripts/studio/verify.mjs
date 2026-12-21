import {chromium} from 'playwright'
import assert from 'node:assert/strict'
export async function verify(html,type){
 const browser=await chromium.launch({channel:'chrome',headless:true})
 try{
 const p=await browser.newPage()
 p.setDefaultTimeout(5000)
 const errors=[]
 p.on('pageerror',e=>errors.push(e.message))
 const url='http://127.0.0.1:8791/test'
 await p.route('**/*',r=>r.request().url()===url?r.fulfill({contentType:'text/html',body:html}):r.abort())
 await p.goto(url)
 const checks=[]
 if(type==='gallery'){
 const images=[]
 for(const [name,width] of [['z.png',12],['a.png',32]]){
 const data=await p.evaluate(w=>{const c=document.createElement('canvas');c.width=w;c.height=16;return c.toDataURL()},width)
 images.push({name,mimeType:'image/png',buffer:Buffer.from(data.split(',')[1],'base64')})
 }
 await p.waitForFunction(()=>!document.querySelector('#add').disabled)
 await p.setInputFiles('#files',[...images,{name:'bad.png',mimeType:'image/png',buffer:Buffer.from('bad')}])
 await p.waitForSelector('article')
 assert.equal(await p.locator('article').count(),2)
 assert.match(await p.innerText('#note'),/1 skipped/)
 checks.push('Import and reject invalid images')
 for(const sort of ['name','pixels','size','date']){
 await p.selectOption('#sort',sort)
 if(['name','pixels'].includes(sort)) assert.equal(await p.locator('article b').first().innerText(),'a.png')
 }
 checks.push('Name and resolution order')
 await p.locator('article img').first().click()
 await p.click('#close')
 await p.getByText('♡ Favorite').first().click()
 await p.waitForSelector('text=♥ Saved')
 await p.click('#fav')
 assert.equal(await p.locator('article').count(),1)
 await p.fill('article input','ocean')
 await p.locator('article input').blur()
 await p.waitForTimeout(200)
 await p.reload()
 await p.waitForSelector('article')
 await p.fill('#search','ocean')
 assert.equal(await p.locator('article').count(),1)
 await p.waitForSelector('text=♥ Saved')
 checks.push('Preview, favorites, tag search and persistence')
 p.once('dialog',d=>d.dismiss())
 await p.getByRole('button',{name:'Remove',exact:true}).click()
 assert.equal(await p.locator('article').count(),1)
 p.once('dialog',d=>d.accept())
 await p.getByRole('button',{name:'Remove',exact:true}).click()
 await p.waitForSelector('article',{state:'detached'})
 await p.reload()
 await p.waitForSelector('article')
 assert.equal(await p.locator('article').count(),1)
 checks.push('Cancel and confirm copy removal')
 }else{
 await p.fill('#task','Buy milk')
 await p.click('#add')
 await p.click('text=Edit')
 await p.fill('#task','Buy tea')
 await p.click('#add')
 await p.click('text=Finish')
 await p.reload()
 await p.waitForSelector('s')
 assert.equal(await p.innerText('s'),'Buy tea')
 await p.click('text=Delete')
 assert.equal(await p.locator('article').count(),0)
 checks.push('Add, edit, complete, reload and delete')
 }
 await p.setViewportSize({width:375,height:760})
 assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
 assert.deepEqual(errors,[])
 return [...checks,'Mobile width and browser errors']
 }finally{await browser.close()}
}
