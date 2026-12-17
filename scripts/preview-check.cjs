const {chromium}=require('/tmp/check/node_modules/playwright-core'), fs=require('fs'), {stripTypeScriptTypes}=require('node:module'),assert=require('node:assert/strict');
(async()=>{
const chrome=require('/tmp/check/node_modules/@sparticuz/chromium')
const browser=await chromium.launch({executablePath:await chrome.executablePath(),args:chrome.args})
try{
const {preview}=await import('vite')
const server=await preview({preview:{host:'127.0.0.1',port:4187}})
try {
 const ui=await browser.newPage({viewport:{width:1280,height:720},reducedMotion:'reduce'})
 ui.setDefaultTimeout(8500)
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
 const click=id=>by(id).click()
 const vid=by('native-video')
 const prefs=()=>ui.evaluate(()=>JSON.parse(localStorage.getItem('hp_prefs_v1')))
 assert.equal((await prefs()).audio.showAudioVisualizer,false)
 assert.equal((await prefs()).video.showMagnifierWidget,false)
 assert.equal(await by('magnifier-widget').count(),0)
 await ui.mouse.click(340,300,{button:'right'})
 await by('magnifier-lens').waitFor()
 await ui.mouse.click(340,300,{button:'right'})
 await by('magnifier-lens').waitFor({state:'hidden'})
 console.log('DEFAULTS AND RIGHT CLICK OK')
 await click('video-menu-btn')
 await wait(400)
 assert.deepEqual(await pixel(),before)
 await click('video-tab-framing')
 await click('toggle-magnifier-switch')
 assert.equal(await by('toggle-magnifier-switch').getAttribute('aria-checked'),'true')
 await ui.mouse.click(350,370)
 await by('video-menu').waitFor({state:'hidden'})
 await by('magnifier-widget').waitFor()
 await click('video-menu-btn')
 await wait(350)
 const dist=(a,b)=>Math.max(...a.slice(0,3).map((v,i)=>Math.abs(v-b[i])))
 const slider=async(name,v)=>{await ui.getByRole('slider',{name,exact:true}).fill(String(v));await wait(110);return pixel()}
 const reset=()=>ui.getByRole('button',{name:'Neutral colors'}).click()
 const samples={}
 for(const mode of ['off','lite','A']){
   if(mode!=='off'){
     await click('video-tab-shaders')
     await click('shader-mode-'+mode)
     await by('anime4k-canvas').waitFor({state:'visible'})
   }
   await click('video-tab-adjust')
   await reset()
   await wait(250)
   let base=await pixel()
   console.log('BASE',mode,base)
   assert.ok(base[2]>95)
   for(const [name,v] of [['Brightness',1.7],['Contrast',1.9],['Saturation',0],['Gamma',1.8],['Warmth',-30],['Warmth',30],['Hue',120]]){
    await reset()
    if(name==='Brightness')await click('video-compare-btn')
    let val=await slider(name,v)
    console.log('COLOR',mode,name,v,val)
    assert.ok(dist(val,base)>20,name+' no visible change')
    assert.equal(await by('video-compare-btn').getAttribute('aria-pressed'),'false')
    if(mode==='off')samples[name+v]=val
    if(mode==='lite'){
      // Native YUV display and WebGL upload have different unfiltered RGB values.
      const expected=await ui.evaluate(({base,name,v})=>{
       const ctx=document.createElement('canvas').getContext('2d')
       const factors={Brightness:'brightness('+v+')',Contrast:'contrast('+v+')',Saturation:'saturate('+v+')',Hue:'hue-rotate('+v+'deg)'}
       if(name==='Gamma')return base.map(x=>255*Math.pow(x/255,1/v))
       if(name==='Warmth')return [base[0]*(1+v/100),base[1],base[2]*(1-v/100)]
       ctx.filter=factors[name];ctx.fillStyle='rgb('+base.slice(0,3).join(',')+')';ctx.fillRect(0,0,1,1)
       return [...ctx.getImageData(0,0,1,1).data]
      },{base,name,v})
      assert.ok(dist(val,expected)<3,name+' vs reference '+expected)
    }
   }
   await reset()
   await click('video-tab-presets')
   for(const id of ['crisp-anime','vivid-pop','anime-4k']){
    await click('preset-card-'+id)
    await wait(250)
    let val=await pixel()
    console.log('PRESET',id,val)
    assert.ok(dist(val,before)>15)
   }
   assert.equal(await by('active-shader-summary').innerText(),'Off')
   await click('preset-card-neutral')
 }
 console.log('COLOR CHECKS PASSED')
 await vid.evaluate(v=>v.currentTime=1.3)
 await wait(500)
 await click('video-tab-shaders')
 await click('shader-mode-lite')
 await by('anime4k-canvas').waitFor({state:'visible'})
 await click('refresh-picture-btn')
 await by('video-menu').waitFor({state:'hidden'})
 await vid.waitFor({state:'visible'})
 await wait(1050)
 const recover=await vid.evaluate(v=>[v.currentTime,v.paused,v.readyState])
 console.log('RECOVERY',recover,await pixel())
 assert.ok(Math.abs(recover[0]-1.3)<.1&&recover[1]&&recover[2]>=2)
 assert.equal((await prefs()).video.anime4kMode,'off')
 assert.ok(dist(await pixel(),before)<5)
 await vid.evaluate(v=>v.currentTime=0.2)
 await click('video-menu-btn')
 await click('video-tab-shaders')
 await vid.evaluate(v=>v.play())
 await click('refresh-picture-btn')
 await by('video-menu').waitFor({state:'hidden'})
 await wait(700)
 const playing=await vid.evaluate(v=>[v.currentTime,v.paused,v.readyState])
 console.log('PLAYING RECOVERY',playing)
 assert.ok(playing[0]>.5&&!playing[1])
 await ui.reload()
 await wait(500)
 assert.equal((await prefs()).video.showMagnifierWidget,true)
 console.log('REFRESH + WIDGET PERSISTENCE PASSED')
 }finally{await server.close()}
}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})