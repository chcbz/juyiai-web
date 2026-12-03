// Real Vue screen, PNG codecs, file selection, downloaded output and mobile layout.
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { createServer } from 'vite'
import vue from '@vitejs/plugin-vue'
import { launchChrome, evaluate, waitForExpression, stopChrome } from '../scripts/juyiting/e13/lib/cdp-harness.mjs'
const dir = await mkdtemp(join(tmpdir(),'juyi-image-test-'))
const server = await createServer({configFile:false,cacheDir:join(dir,'vite'),optimizeDeps:{noDiscovery:true,include:['vue','vue-router'],entries:[]},plugins:[vue(),{
  name:'tool-host',resolveId(id){if(id==='/tool-host.js')return '\0tool-host.js'},load(id){if(id==='\0tool-host.js')return `import {createApp,h} from 'vue';import {createRouter,createWebHistory,RouterView} from 'vue-router';import {skillToolRoutes} from '/src/router/skillToolRoutes.js';const router=createRouter({history:createWebHistory(),routes:skillToolRoutes});createApp({render:()=>h(RouterView)}).use(router).mount('#app');`},
  configureServer(s){s.middlewares.use((req,res,next)=>{if(!req.url.startsWith('/tools/'))return next();res.setHeader('Content-Type','text/html');res.end('<meta name="viewport" content="width=device-width"><div id="app"></div><script type="module" src="/tool-host.js"></script>')})}
}],server:{host:'127.0.0.1',port:18691,strictPort:true}})
let browser
try {
  await server.listen();browser=await launchChrome({debugPort:19691});const c=browser.cdp
  await c.send('Page.setDownloadBehavior',{behavior:'allow',downloadPath:dir});await c.send('Emulation.setDeviceMetricsOverride',{width:360,height:800,deviceScaleFactor:1,mobile:true})
  await c.send('Page.navigate',{url:'http://127.0.0.1:18691/tools/white-square'});await waitForExpression(c,`document.querySelector('input[type=file]')` ,30000)
  const choose=`async(blob)=>{let f=new File([blob],'fixture.png',{type:'image/png'});let t=new DataTransfer();t.items.add(f);let input=document.querySelector('input');input.files=t.files;input.dispatchEvent(new Event('change',{bubbles:true}))}`
  for(const [i,w,h] of [[0,800,800],[1,800,600]]){
    if(i){await evaluate(c,`document.querySelector('nav a[href*=image-resize]').click()`);await waitForExpression(c,`document.querySelector('h1').innerText==='图片改尺寸' && !document.querySelector('section img')`)}
    const start=performance.now();await evaluate(c,`(async()=>{const cv=document.createElement('canvas');cv.width=40;cv.height=20;const ctx=cv.getContext('2d');ctx.fillStyle='red';ctx.fillRect(0,0,40,20);await (${choose})(await new Promise(r=>cv.toBlob(r)))})()`)
    await waitForExpression(c,`document.querySelector('section img')?.naturalWidth===${w}`)
    const pixels=await evaluate(c,`(()=>{const im=document.querySelector('section img'),cv=document.createElement('canvas');cv.width=im.naturalWidth;cv.height=im.naturalHeight;const ctx=cv.getContext('2d');ctx.drawImage(im,0,0);return [cv.height,[...ctx.getImageData(0,0,1,1).data],[...ctx.getImageData(400,300,1,1).data]]})()`)
    assert.deepEqual(pixels,[h,i?[0,0,0,0]:[255,255,255,255],[255,0,0,255]])
    console.log('preview including CDP polling (ms)',Math.round(performance.now()-start));assert.ok(await evaluate(c,'document.documentElement.scrollWidth<=360'))
    await evaluate(c,`document.querySelector('section button').click()`);let png;for(let n=0;n<40&&!png;n++){try{png=await readFile(join(dir,`聚义-${w}x${h}.png`))}catch{await sleep(100)}}assert.equal(png?.readUInt32BE(16),w);assert.equal(png.readUInt32BE(20),h)
  }
  await evaluate(c,`(${choose})(new Blob(['bad']))`);await waitForExpression(c,`!document.querySelector('section img')&&document.querySelector('[role=status]').innerText.includes('JPG')`)
  await evaluate(c,`document.querySelector('nav a[href*=text-check]').click()`);await waitForExpression(c,`!!document.querySelector('textarea')`)
  await evaluate(c,`(()=>{const set=(el,v)=>{el.value=v;el.dispatchEvent(new Event('input',{bubbles:true}))};set(document.querySelector('textarea'),'春天，Hi 123！');set(document.querySelector('input[placeholder]'),'样稿');set(document.querySelector('input[type=number]'),'3')})()`)
  await waitForExpression(c,`document.body.innerText.includes('还差 1 字') && document.querySelector('button').disabled`)
  await evaluate(c,`const n=document.querySelector('input[type=number]');n.value='2';n.dispatchEvent(new Event('input',{bubbles:true}))`)
  await waitForExpression(c,`!document.querySelector('button').disabled`);await evaluate(c,`document.querySelector('button').click()`);let txt;for(let n=0;n<40&&!txt;n++){try{txt=await readFile(join(dir,'样稿.txt'),'utf8')}catch{await sleep(100)}}assert.equal(txt,'样稿\n\n春天，Hi 123！\n')
  console.log('PASS: source file → both screens → pixel-checked PNG downloads; mobile layout and invalid input')
}catch(e){if(browser)console.error(await evaluate(browser.cdp,'document.body.innerText'),browser.cdp.events.filter(x=>x.method==='Runtime.exceptionThrown'));throw e}finally{if(browser){browser.cdp.close();await stopChrome(browser.chrome,browser.userDataDir)}await server.close();await rm(dir,{recursive:true,force:true})}
