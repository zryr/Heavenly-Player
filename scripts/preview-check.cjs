const {chromium}=require('/tmp/check/node_modules/playwright-core'), fs=require('fs'), {stripTypeScriptTypes}=require('node:module'),assert=require('node:assert/strict');
(async()=>{
const chrome=require('/tmp/check/node_modules/@sparticuz/chromium')
const browser=await chromium.launch({executablePath:await chrome.executablePath(),args:chrome.args})
try{
const page=await browser.newPage()
page.on('console',m=>{if(m.type()==='error')console.log(m.text())})
await page.route('http://localhost/**',async r=>{
let p=new URL(r.request().url()).pathname;
if(p==='/')return r.fulfill({contentType:'text/html',body:'<canvas id="out"></canvas>'})
if(p.startsWith('/vendor/'))return r.fulfill({path:'public'+p})
if(p.endsWith('.webm'))return r.fulfill({path:'../fixture.webm',contentType:'video/webm'})
return r.fulfill({contentType:'text/javascript',body:stripTypeScriptTypes(fs.readFileSync('.'+p+'.ts','utf8'))})
})
await page.goto('http://localhost/')
const results=await page.evaluate(async()=>{
 const {Anime4KWebGl2Processor}=await import('/src/engine/anime4kPipeline')
 const out=document.querySelector('canvas'),source=document.createElement('canvas');source.width=96;source.height=54
 const ctx=source.getContext('2d');ctx.fillStyle='#537695';ctx.fillRect(0,0,96,54);ctx.fillStyle='#c08024';ctx.fillRect(0,27,96,27)
 let draws=0,uploads=0,frame=1
 const gl=out.getContext('webgl2',{preserveDrawingBuffer:true,alpha:false})
 const original=gl.drawArrays.bind(gl),upload=gl.texSubImage2D.bind(gl)
 gl.drawArrays=(...args)=>{draws++;original(...args)}
 gl.texSubImage2D=(...args)=>{uploads++;upload(...args)}
 const pix=(x,y)=>{const b=new Uint8Array(4);gl.readPixels(x,y,1,1,gl.RGBA,gl.UNSIGNED_BYTE,b);return [...b]}
 const p=new Anime4KWebGl2Processor(()=>{})
 const wait=ms=>new Promise(r=>setTimeout(r,ms))
 let res=[]
 for(const mode of ['lite','A','C','B+B']){
  const neutral={brightness:1,contrast:1,saturation:1,gamma:1,warmth:0,hue:0}
  p.setColorSettings(neutral,false)
  draws=uploads=0
  await p.configure(mode,'mid',out,()=>source,96,54,()=>frame)
  let info=p.getStatus(),first=pix(10,12),top=pix(10,92),firstDraws=draws
  await wait(530)
  let still=draws-firstDraws
  p.setColorSettings({...neutral,brightness:1.1},false)
  const adjusted=pix(10,12),slider=draws-firstDraws-still,up=uploads
  frame++;await wait(530)
  const delta=draws-firstDraws-still-slider
  p.setColorSettings(neutral,true);frame++;await wait(520)
  let bypass=draws-delta-firstDraws-still-slider
  p.setColorSettings(neutral,false)
  res.push({info,first,top,adjusted,firstDraws,still,slider,up,delta,bypass,error:gl.getError()})
  await p.configure('off','mid',null,()=>null,0,0)
 }
 p.destroy()
 return res
})
for(const x of results){console.log(x);assert.equal(x.info.status,'active');assert.equal(x.error,0);assert.equal(x.firstDraws,x.info.passCount);assert.equal(x.still,0);assert.equal(x.slider,1);assert.equal(x.up,1);assert.equal(x.bypass,0);assert.equal(x.delta,x.info.passCount);assert.ok(x.adjusted[1]>x.first[1]);assert.ok(x.top[2]>x.top[0]);assert.ok(x.first[0]>x.first[2])}
const {preview}=await import('vite')
const server=await preview({preview:{host:'127.0.0.1',port:4187}})
try {
 const ui=await browser.newPage({viewport:{width:1280,height:720},reducedMotion:'reduce'})
 ui.setDefaultTimeout(6000)
 ui.on('pageerror',e=>console.log('PAGE ERROR',e.message))
 const by=id=>ui.getByTestId(id)
 await ui.goto('http://127.0.0.1:4187/')
 await by('media-file-input').setInputFiles({name:'colors.webm',mimeType:'video/webm',buffer:Buffer.from('GkXfo59ChoEBQveBAULygQRC84EIQoKEd2VibUKHgQJChYECGFOAZwEAAAAAAAWhEU2bdLpNu4tTq4QVSalmU6yBoU27i1OrhBZUrmtTrIHWTbuMU6uEElTDZ1OsggEjTbuMU6uEHFO7a1OsggWL7AEAAAAAAABZAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAVSalmsCrXsYMPQkBNgIxMYXZmNjEuNy4xMDNXQYxMYXZmNjEuNy4xMDNEiYhAp3AAAAAAABZUrmvIrgEAAAAAAAA/14EBc8WI6OkUBX+VWqGcgQAitZyDdW5kiIEAhoVWX1ZQOIOBASPjg4QE95DV4JCwgaC6gVqagQJVsIRVuYEBElTDZ/tzc59jwIBnyJlFo4dFTkNPREVSRIeMTGF2ZjYxLjcuMTAzc3PWY8CLY8WI6OkUBX+VWqFnyKFFo4dFTkNPREVSRIeUTGF2YzYxLjE5LjEwMSBsaWJ2cHhnyKFFo4hEVVJBVElPTkSHkzAwOjAwOjAzLjAwMDAwMDAwMAAfQ7Z1Q+LngQCj0oEAAIDwBQCdASqgAFoAAEcIhYWIhYSIAgICdaoD+AIGmhPghqqTXcQ6qk13EOqpNdxDqqTXcQ6qk13EGAD+8ZWP/Qk/BJ+CT90//5+Z3bi/nMCjmIEAUwARAgAFEKwAGAAYWC/0AAiAgQAAAKOYgQCnABECAAUQrAAYABhYL/QACICBAAAAo5iBAPoAEQIABRCsABgAGFgv9AAIgIEAAACjmIEBTQARAgAFEKwAGAAYWC/0AAiAgQAAAKOYgQGhABECAAUQrAAYABhYL/QACICBAAAAo5iBAfQAEQIABRCsABgAGFgv9AAIgIEAAACjl4ECRwDxAQAFEBAUYABhYL/QACICBAAAo5iBApsAEQIABRCsABgAGFgv9AAIgIEAAACjmIEC7gARAgAFEKwAGAAYWC/0AAiAgQAAAKOYgQNBABECAAUQrAAYABhYL/QACICBAAAAo5iBA5UAEQIABRCsABgAGFgv9AAIgIEAAACjmIED6AARAgAFEKwAGAAYWC/0AAiAgQAAAKOYgQQ7ABECAAUQrAAYABhYL/QACICBAAAAo5iBBI8AEQIABRCsABgAGFgv9AAIgIEAAACjmIEE4gARAgAFEKwAGAAYWC/0AAiAgQAAAKOYgQU1ABECAAUQrAAYABhYL/QACICBAAAAo5iBBYkAEQIABRCsABgAGFgv9AAIgIEAAACjl4EF3ADxAQAFEBAUYABhYL/QACICBAAAo5iBBi8AEQIABRCsABgAGFgv9AAIgIEAAACjmIEGgwARAgAFEKwAGAAYWC/0AAiAgQAAAKOYgQbWABECAAUQrAAYABhYL/QACICBAAAAo5iBBykAEQIABRCsABgAGFgv9AAIgIEAAACjmIEHfQARAgAFEKwAGAAYWC/0AAiAgQAAAKOYgQfQABECAAUQrAAYABhYL/QACICBAAAAo5iBCCMAEQIABRCsABgAGFgv9AAIgIEAAACjmIEIdwARAgAFEKwAGAAYWC/0AAiAgQAAAKOYgQjKABECAAUQrAAYABhYL/QACICBAAAAo5iBCR0AEQIABRCsABgAGFgv9AAIgIEAAACjl4EJcQDxAQAFEBAUYABhYL/QACICBAAAo5iBCcQAEQIABRCsABgAGFgv9AAIgIEAAACjmIEKFwARAgAFEKwAGAAYWC/0AAiAgQAAAKOYgQprABECAAUQrAAYABhYL/QACICBAAAAo5iBCr4AEQIABRCsABgAGFgv9AAIgIEAAACjmIELEQARAgAFEKwAGAAYWC/0AAiAgQAAAKOYgQtlABECAAUQrAAYABhYL/QACICBAAAAHFO7a5G7j7OBALeK94EB8YIBo/CBAw==','base64')})
 await by('native-video').waitFor({state:'visible'})
 await by('native-video').evaluate(v=>v.pause())
 const wait=ms=>new Promise(r=>setTimeout(r,ms))
 await wait(700)
 const pixel=async()=>[...require('/tmp/check/node_modules/pngjs').PNG.sync.read(await ui.screenshot({clip:{x:350,y:370,width:1,height:1}})).data]
 const before=await pixel()
 await by('video-menu-btn').click()
 await by('video-menu').waitFor()
 await wait(500)
 const during=await pixel()
 console.log('menu pixels',before,during)
 assert.deepEqual(before,during)
 assert.ok(before[2]>90)
 await by('shader-mode-lite').click()
 await wait(700)
 console.log('Lite',await by('anime4k-note').innerText())
 assert.equal(await by('anime4k-status').innerText().then(s=>s.toLowerCase()),'active')
 await by('video-tab-presets').click()
 await by('preset-card-anime-4k').click()
 await wait(400)
 const changed=await pixel()
 console.log('preset',await by('active-shader-summary').innerText(),changed)
 assert.equal(await by('active-shader-summary').innerText(),'Off')
 assert.notDeepEqual(changed,before)
 await ui.mouse.click(350,370)
 await by('video-menu').waitFor({state:'hidden'})
 await wait(400)
 assert.deepEqual(await pixel(),changed)
 console.log('UI CHECK PASSED')
 const mouse=ui.mouse
 const click=async id=>by(id).click()
 const active=()=>by('magnifier-widget').getAttribute('aria-pressed')
 await mouse.click(340,300,{button:'right'})
 await by('magnifier-lens').waitFor()
 assert.equal(await active(),'true')
 await click('magnifier-widget')
 assert.equal(await active(),'false')
 const box=await by('magnifier-widget').boundingBox()
 await mouse.move(box.x+25,box.y+15);await mouse.down();await mouse.move(600,220,{steps:5});await mouse.up()
 assert.equal(await active(),'false')
 assert.ok((await by('magnifier-widget').boundingBox()).x<700)
 console.log('WIDGET PASSED')
 await ui.getByLabel('Audio tracks, volume boost, and equalizer').click()
 await click('loudness-mode-leveler')
 await click('speech-clear')
 assert.equal(await by('speech-clear').getAttribute('aria-pressed'),'true')
 await click('audio-dynamics-reset-btn')
 assert.equal(await by('loudness-mode-off').getAttribute('aria-checked'),'true')
 await ui.keyboard.press('Escape')
 await wait(400)
 console.log('AUDIO PASSED')
 await click('subtitles-menu-btn')
 await by('external-subtitle-input').setInputFiles({name:'sample.srt',mimeType:'text/plain',buffer:Buffer.from('1\\n00:00:00,000 --> 00:00:03,000\\nDialogue\\n')})
 await wait(900)
 console.log('SUB COUNT',await by('jassub-canvas').count())
 if(!await by('subtitle-menu').isVisible()) await click('subtitles-menu-btn')
 await click('subtitle-pos-raised')
 await by('subtitle-font-scale-slider').press('ArrowRight')
 await wait(1200)
 console.log('LIBASS CANVAS',await by('jassub-canvas').count())
 console.log('SUBS', (await by('subtitle-menu').innerText()).slice(0,260))
 await ui.keyboard.press('Escape')
 await wait(400)
 await ui.evaluate(()=>{
  const doc=document;let active=null
  Object.defineProperty(doc,'pictureInPictureEnabled',{get:()=>true,configurable:true})
  Object.defineProperty(doc,'pictureInPictureElement',{get:()=>active,configurable:true})
  HTMLVideoElement.prototype.requestPictureInPicture=async function(){active=this}
  doc.exitPictureInPicture=async()=>{const v=active;active=null;v.dispatchEvent(new Event('leavepictureinpicture'))}
 })
 await click('pip-mini-btn');await wait(180)
 assert.equal(await by('pip-mini-btn').getAttribute('aria-pressed'),'true')
 await click('pip-mini-btn');await wait(180)
 assert.equal(await by('pip-mini-btn').getAttribute('aria-pressed'),'false')
 console.log('PIP PASSED')
 await ui.evaluate(()=>{HTMLVideoElement.prototype.requestPictureInPicture=async()=>{throw new Error('simulated denial')}})
 await click('pip-mini-btn');await wait(300)
 assert.equal(await by('video-stage').getAttribute('data-stage-mode'),'mini-player')
 console.log('FALLBACK PASSED')
}finally{await server.close()}
} finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
