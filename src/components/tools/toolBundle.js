// Bundle v1: three fixed UTF-8 source files. Never insert author HTML in the host DOM.
import { installToolSdk } from './toolCodeSdk.js'
const filenames = ['index.html', 'style.css', 'main.js']
export function buildToolDocument(files, ticket = null) {
  if (!files || Object.keys(files).length !== filenames.length || !filenames.every(k => typeof files[k] === 'string')) throw Error('工具代码包不完整')
  const nonce = Array.from(crypto.getRandomValues(new Uint8Array(16)), n => n.toString(16).padStart(2, '0')).join('')
  const policy = `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'unsafe-inline'; img-src data: blob:; media-src blob:; connect-src 'none'; frame-src 'none'; worker-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'`
  // Populate the opaque-origin document only after its CSP is active. The named JS file is the only script entrypoint.
  const scoped = ticket && /^[a-f0-9-]{36}$/.test(ticket)
  const boot = scoped ? `(${installToolSdk.toString()})('${ticket}');` : ''
  const data = JSON.stringify(filenames.map(k => files[k])).replaceAll('<','\\u003c')
  const inner = `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${policy}"><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{overscroll-behavior-y:contain}</style></head><body><script nonce="${nonce}">{${boot}const [html,css,js]=${data};const page=new DOMParser().parseFromString(html,'text/html');document.body.replaceChildren(...page.body.childNodes);const style=document.createElement('style');style.textContent=css;document.head.append(style);const script=document.createElement('script');script.nonce='${nonce}';script.textContent=js;document.body.append(script)}</script></body></html>`
  // The inner page cannot change its parent's frame-src. Only the handshake port is relayed;
  // later RPC messages are directly between the host and the inner document.
  const outerPolicy = policy.replace("frame-src 'none'", "frame-src about:")
  const encoded = JSON.stringify(inner).replaceAll('<','\\u003c')
  const relay = scoped ? `addEventListener('message',function ready(e){if(e.source!==frame.contentWindow||e.origin!=='null'||e.data?.kind!=='tool-ready'||e.data.ticket!=='${ticket}'||e.ports.length!==1)return;removeEventListener('message',ready);parent.postMessage({kind:'tool-ready',ticket:'${ticket}',proof:e.data.proof},'*',[e.ports[0]])});` : ''
  return `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${outerPolicy}"><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body,iframe{width:100%;height:100%;border:0;margin:0;display:block}html,body{overflow:hidden;overscroll-behavior-y:none}</style><iframe sandbox="allow-scripts" referrerpolicy="no-referrer" title="工具内容"></iframe><script nonce="${nonce}">{const frame=document.querySelector('iframe');${relay}frame.srcdoc=${encoded}}</script>`
}
