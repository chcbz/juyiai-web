// Self-contained: serialized into the opaque frame before author JS runs.
export function installToolSdk(ticket) {
  const channel = new MessageChannel(), port = channel.port1, pending = new Map(), listeners = new Set()
  let seq = 0, snapshot = null
  port.onmessage = ({data}) => {
    if (data?.event === 'state') {
      snapshot = data.value
      for(const listener of [...listeners]){try{listener(snapshot)}catch{/* One callback cannot block the others. */}}
      return
    }
    const p = pending.get(data?.id)
    if (!p) return
    pending.delete(data.id)
    if (data.ok) p.resolve(data.value); else p.reject(new Error(data.reason || '操作未完成'))
  }
  const request = (method, args) => new Promise((resolve,reject) => {
    if (pending.size >= 8) return reject(new Error('请先完成当前操作'))
    const id = ++seq; pending.set(id,{resolve,reject}); port.postMessage({id,method,args})
  })
  const watch = (listener) => {if(typeof listener!=='function')throw TypeError('callback required');listeners.add(listener);if(snapshot)listener(snapshot);return ()=>listeners.delete(listener)}
  Object.defineProperty(window,'juyi',{value:Object.freeze({
    tasks:Object.freeze({setInput:({text})=>{if(typeof text!=='string'||text.length>4000)throw Error('输入不能超过 4000 字');port.postMessage({event:'input',text})},submit:({text})=>request('tasks.submit',{text}),watch}),
    outputs:Object.freeze({readPreview:(outputId)=>request('outputs.readPreview',{outputId}),download:(outputId)=>request('outputs.download',{outputId})})
  })})
  parent.postMessage({kind:'tool-ready',ticket},'*',[channel.port2])
}
