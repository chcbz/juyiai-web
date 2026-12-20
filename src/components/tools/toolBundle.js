// Bundle v1: three fixed UTF-8 source files. Never insert author HTML in the host DOM.
import { installToolSdk } from './toolCodeSdk.js'
import { toolUuid } from './toolUuid.js'

const filenames = ['index.html', 'style.css', 'main.js']

// Serialized into either sandbox. Install the SDK before any authored code runs.
function renderTool([html, css, js], ticket, install, inspectLayout) {
  const report = kind => parent.postMessage({ kind, ticket }, '*')
  let failed = false
  function fail() { failed = true; report('tool-error') }
  try {
    const nonce = document.currentScript.nonce || document.currentScript.getAttribute('nonce')
    if (install) install()
    const page = new DOMParser().parseFromString(html, 'text/html')
    const body = document.body
    body.textContent = ''
    while (page.body.firstChild) body.appendChild(page.body.firstChild)
    const style = document.createElement('style')
    style.textContent = css
    document.head.appendChild(style)
    const script = document.createElement('script')
    script.nonce = nonce
    script.textContent = js
    window.addEventListener('error', fail)
    body.appendChild(script)
    window.removeEventListener('error', fail)
    if (failed) return
    report('tool-rendered')
    if (inspectLayout) {
      // The outer frame is initially hidden. Measure after ready, not during HTML parsing.
      let last
      const measure = () => {
        const root = document.documentElement
        if (!root.clientWidth) return
        const overflow = root.scrollWidth > root.clientWidth + 1
        if (last === overflow) return
        last = overflow
        parent.postMessage({ kind: 'tool-layout', ticket, overflow }, '*')
      }
      requestAnimationFrame(measure)
      window.addEventListener('resize', measure)
      window.addEventListener('load', measure)
      if (typeof ResizeObserver === 'function') new ResizeObserver(measure).observe(body)
    }
  } catch { fail() }
}

export function toolBootstrap(files, ticket, scoped, inspectLayout = false) {
  if (!files || Object.keys(files).length !== filenames.length || !filenames.every(k => typeof files[k] === 'string')) throw Error('工具代码包不完整')
  if (!/^[a-f0-9-]{36}$/.test(ticket)) throw Error('无法打开工具')
  const install = scoped ? `()=>(${installToolSdk.toString()})('${ticket}',${toolUuid.toString()})` : 'null'
  const data = JSON.stringify(filenames.map(k => files[k])).replace(/</g, '\\u003c')
  return `(${renderTool.toString()})(${data},'${ticket}',${install},${inspectLayout === true})`
}

export function buildToolDocument(files, ticket = null, scoped = !!ticket, inspectLayout = false) {
  const id = ticket || toolUuid()
  const boot = toolBootstrap(files, id, scoped, inspectLayout)
  const nonce = Array.from(crypto.getRandomValues(new Uint8Array(16)), n => n.toString(16).padStart(2, '0')).join('')
  const policy = `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'unsafe-inline'; img-src data: blob:; media-src blob:; connect-src 'none'; frame-src 'none'; worker-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'`
  const inner = `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${policy}"><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{overscroll-behavior-y:contain}</style></head><body><script nonce="${nonce}">${boot}</script></body></html>`
  const outerPolicy = policy.replace("frame-src 'none'", 'frame-src about:')
  const encoded = JSON.stringify(inner).replace(/</g, '\\u003c')
  const relay = `addEventListener('message',function(e){
    if(e.source!==frame.contentWindow||e.origin!=='null'||!e.data||e.data.ticket!=='${id}')return;
    const {kind,ticket,proof}=e.data;
    if(kind==='tool-ready'&&e.ports.length===1)parent.postMessage({kind,ticket,proof},'*',[e.ports[0]]);
    if(kind==='tool-rendered'||kind==='tool-error')parent.postMessage({kind,ticket},'*');
    if(kind==='tool-layout')parent.postMessage({kind,ticket,overflow:e.data.overflow===true},'*');
  });`
  return `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${outerPolicy}"><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body,iframe{width:100%;height:100%;border:0;margin:0;display:block}html,body{overflow:hidden;overscroll-behavior-y:none}</style><iframe sandbox="allow-scripts" referrerpolicy="no-referrer" title="工具内容"></iframe><script nonce="${nonce}">{const frame=document.querySelector('iframe');${relay}frame.srcdoc=${encoded}}</script>`
}
