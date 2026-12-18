import assert from 'node:assert/strict'
import http from 'node:http'
import { readFile } from 'node:fs/promises'
import { buildToolDocument, toolBootstrap } from '../../src/components/tools/toolBundle.js'
import { launchChrome, stopChrome, waitForExpression } from './e13/lib/cdp-harness.mjs'

const container = await readFile(new URL('../../public/tool-frame-v1.html', import.meta.url))
const files = {
  'index.html': '<button>提交示例</button><output></output>',
  'style.css': 'button{position:fixed;inset:0;width:100%;height:100%}output{color:rgb(1,2,3)}',
  'main.js': `
    const el = document.querySelector('output')
    el.textContent = '本地计算：' + (6 * 7)
    let canRead = false
    try { canRead = Boolean(parent.document.body) } catch {}
    document.querySelector('button').onclick = async () => {
      const receipt = await juyi.tasks.submit({text:'示例'})
      const ready = await new Promise(resolve => juyi.tasks.watch(s => { if(s.status === 'ready') resolve(s) }))
      const preview = await juyi.outputs.readPreview(ready.outputs[0].outputId)
      let network = false
      try { await fetch('/forbidden'); network = true } catch {}
      top.postMessage({preview:await preview.text(), receipt, text:el.textContent, color:getComputedStyle(el).color, canRead, network}, '*')
    }`
}
function fixture(page) {
  const ticket = crypto.randomUUID()
  const source = page ? toolBootstrap(files, ticket, true) : buildToolDocument(files, ticket)
  return `<!doctype html><iframe sandbox="allow-scripts" style="width:400px;height:400px"></iframe><script>
    const frame = document.querySelector('iframe'), source = ${JSON.stringify(source).replace(/</g,'\\u003c')}
    window.orders = 0
    onmessage = e => {
      if(e.origin !== 'null') return
      if(e.source !== frame.contentWindow) {
        if(e.data.preview) window.result = {...e.data, origin:e.origin, orders:window.orders}
        return
      }
      if(e.data.kind === 'tool-bootstrap' && ${page}) { e.ports[0].postMessage(source); return }
      if(e.data.ticket !== '${ticket}') return
      if(e.data.kind === 'tool-rendered') { window.rendered = '${page}'; return }
      if(e.data.kind !== 'tool-ready') return
      const port = e.ports[0]
      port.onmessage = ({data}) => {
        if(data.proof !== e.data.proof) return
        if(data.method === 'tasks.submit' && data.args.text === '示例') {
          window.orders++
          port.postMessage({id:data.id,ok:true,value:'fixture-only'})
          port.postMessage({event:'state',value:{status:'ready',outputs:[{outputId:'fixture-output'}]}})
        } else if(data.method === 'outputs.readPreview' && data.args.outputId === 'fixture-output') {
          port.postMessage({id:data.id,ok:true,value:new Blob(['fixture-bytes'])})
        }
      }
    }
    ${page ? "frame.src='/tool-frame-v1.html'" : 'frame.srcdoc=source'}
  </script>`
}
let external = 0
const server = http.createServer((req, res) => {
  if(req.url === '/forbidden') external++
  res.setHeader('Content-Type', 'text/html;charset=utf-8')
  res.end(req.url === '/tool-frame-v1.html' ? container : fixture(req.url === '/page'))
})
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
let chrome
try {
  chrome = await launchChrome({debugPort:Number(process.env.TOOL_CDP_PORT || 19783)})
  const { cdp } = chrome
  for(const page of [false, true]) {
    await cdp.send('Page.navigate', {url:`http://127.0.0.1:${server.address().port}/${page ? 'page' : 'srcdoc'}`})
    await waitForExpression(cdp, `window.rendered === '${page}' && window.orders === 0`)
    // The SDK requires a trusted user click; loading alone must never submit an order.
    for(const type of ['mousePressed','mouseReleased']) {
      await cdp.send('Input.dispatchMouseEvent', {type, x:60, y:60, button:'left', clickCount:1})
    }
    const result = await waitForExpression(cdp, 'window.result')
    assert.deepEqual(result, {preview:'fixture-bytes',receipt:'fixture-only',text:'本地计算：42',color:'rgb(1, 2, 3)',canRead:false,network:false,origin:'null',orders:1})
    assert.equal(external, 0)
    console.log('PASS', page ? 'same-site sandbox' : 'srcdoc', JSON.stringify(result))
  }
} finally {
  if(chrome) { chrome.cdp.close(); await stopChrome(chrome.chrome, chrome.userDataDir) }
  server.close()
}
