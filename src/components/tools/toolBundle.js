// Bundle v1: three fixed UTF-8 source files. Never insert author HTML in the host DOM.
import { installToolSdk } from './toolCodeSdk.js'
const filenames = ['index.html', 'style.css', 'main.js']
export function buildToolDocument(files, ticket = null) {
  if (!files || Object.keys(files).length !== filenames.length || !filenames.every(k => typeof files[k] === 'string')) throw Error('工具代码包不完整')
  const nonce = Array.from(crypto.getRandomValues(new Uint8Array(16)), n => n.toString(16).padStart(2, '0')).join('')
  const policy = `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'unsafe-inline'; img-src data: blob:; media-src blob:; connect-src 'none'; frame-src 'none'; worker-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'`
  // Populate the opaque-origin document only after its CSP is active. The named JS file is the only script entrypoint.
  const boot = ticket && /^[a-f0-9-]{36}$/.test(ticket) ? `(${installToolSdk.toString()})('${ticket}');` : ''
  const data = JSON.stringify(filenames.map(k => files[k])).replaceAll('<','\\u003c')
  return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${policy}"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><script nonce="${nonce}">{${boot}const [html,css,js]=${data};const page=new DOMParser().parseFromString(html,'text/html');document.body.replaceChildren(...page.body.childNodes);const style=document.createElement('style');style.textContent=css;document.head.append(style);const script=document.createElement('script');script.nonce='${nonce}';script.textContent=js;document.body.append(script)}</script></body></html>`
}
