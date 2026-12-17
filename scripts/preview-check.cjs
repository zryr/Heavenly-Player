const {chromium}=require('/tmp/check/node_modules/playwright-core'), fs=require('fs'), {stripTypeScriptTypes}=require('node:module'),assert=require('node:assert/strict');
(async()=>{
const chrome=require('/tmp/check/node_modules/@sparticuz/chromium')
const browser=await chromium.launch({executablePath:await chrome.executablePath(),args:chrome.args})
try{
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
 const click=id=>by(id).click()
 ui.on('console',m=>console.log('WEB',m.text().slice(0,160)))
 ui.on('requestfailed',r=>console.log('FAILED',r.url().slice(0,120)))
 ui.on('response',r=>{if(r.status()>399 || /wasm|woff2/.test(r.url()))console.log('RESPONSE',r.url().slice(0,120),r.status())})
 await click('subtitles-menu-btn')
 await by('external-subtitle-input').setInputFiles({name:'Dialogue.ass',mimeType:'text/plain',buffer:Buffer.from("[Script Info]\nTitle: Heavenly Player Reference Track\nScriptType: v4.00+\nPlayResX: 1280\nPlayResY: 720\nScaledBorderAndShadow: yes\n\n[V4+ Styles]\nFormat: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding\nStyle: Default,DejaVu Serif,44,&H00FFFFFF,&H000000FF,&H0012101C,&H80000000,-1,0,0,0,100,100,0,0,1,3,1.5,2,48,48,42,1\nStyle: Sign,DejaVu Serif,36,&H00FFDFC8,&H000000FF,&H00221834,&H80000000,-1,0,0,0,100,100,1.5,0,1,2.5,0,8,30,30,32,1\n\n[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\nDialogue: 1,0:00:00.00,0:00:03.80,Sign,,0,0,0,,{\\an8\\pos(640,68)}EPISODE 03 · DAYLIGHT VERIFICATION SCENE\nDialogue: 0,0:00:00.00,0:00:02.60,Default,Hero,0,0,0,,This bright frame checks subtitle contrast over daylight skies.\nDialogue: 0,0:00:02.80,0:00:05.20,Default,Companion,0,0,0,,Switching to evening light—styled libass borders stay crisp.\nDialogue: 1,0:00:04.20,0:00:07.80,Sign,,0,0,0,,{\\an8\\pos(640,68)}NIGHTFALL · EMBEDDED FONT TEST\nDialogue: 0,0:00:05.40,0:00:07.70,Default,Hero,0,0,0,,Use Align here in the transcript to lock timing to the millisecond.\n")})
 await wait(4200)
 console.log('BEFORE',(await ui.locator('body').innerText()).slice(-900));console.log('SUB COUNT',await by('jassub-canvas').count())
 if(!await by('subtitle-menu').isVisible()) await click('subtitles-menu-btn')
 await click('subtitle-pos-raised')
 await by('subtitle-font-scale-slider').press('ArrowRight')
 await wait(4200)
 console.log('LIBASS CANVAS',await by('jassub-canvas').count())
 console.log('SUBS', (await by('subtitle-menu').innerText()).slice(0,260))
 await ui.keyboard.press('Escape')
 await wait(400)
const frame=require('/tmp/check/node_modules/pngjs').PNG.sync.read(await ui.screenshot())
 let bright=0;for(let y=430;y<606;y++)for(let x=100;x<1050;x++)if(frame.data[(y*1280+x)*4]>220)bright++
 console.log('BRIGHT DIALOGUE PIXELS',bright)
 }finally{await server.close()}
}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})