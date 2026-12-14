// Self-contained: serialized into the opaque frame before author JS runs.
export function installToolSdk(ticket) {
  const channel = new MessageChannel(), port = channel.port1, pending = new Map(), listeners = new Set()
  // Capture browser primitives and the private sender before author code is evaluated.
  const send=port.postMessage.bind(port), NativePromise=Promise, proof=crypto.randomUUID()
  const eventData=Function.prototype.call.bind(Object.getOwnPropertyDescriptor(MessageEvent.prototype,'data').get)
  const phase=Function.prototype.call.bind(Object.getOwnPropertyDescriptor(Event.prototype,'eventPhase').get)
  const closest=Function.prototype.call.bind(Element.prototype.closest)
  let gesture=null
  window.addEventListener('click',event=>{
    if(event.isTrusted && event.target instanceof Element && closest(event.target,'button,input[type="submit"],input[type="button"],[role="button"],a[href]'))gesture=event
  },true)
  function consume(){
    if(!gesture || !phase(gesture))throw Error('请直接点击工具中的操作按钮')
    gesture=null
  }
  const materialListeners=new Set();let materials=[]
  let seq = 0, snapshot = null
  port.onmessage = event => {
    const data=eventData(event)
    if(data?.event==='materials'){materials=data.value;for(const fn of [...materialListeners]){try{fn(materials)}catch{}}return}
    if (data?.event === 'state') {
      snapshot = data.value
      for(const listener of [...listeners]){try{listener(snapshot)}catch{/* One callback cannot block the others. */}}
      return
    }
    const p = pending.get(data?.id)
    if (!p) return
    pending.delete(data.id)
    if (data.ok) p.resolve(data.value); else p.reject(Object.assign(new Error(data.reason || '操作未完成'),data.error))
  }
  const request = (method, args) => new NativePromise((resolve,reject) => {
    if (pending.size >= 8) return reject(new Error('请先完成当前操作'))
    const id = ++seq; pending.set(id,{resolve,reject}); send({id,method,args,proof})
  })
  const watch = (listener) => {if(typeof listener!=='function')throw TypeError('callback required');listeners.add(listener);if(snapshot)listener(snapshot);return ()=>listeners.delete(listener)}
  Object.defineProperty(window,'juyi',{value:Object.freeze({
    schedules:Object.freeze({create:({input,period,endDate,parameters})=>{consume();return request('schedules.create',{input,period,endDate,parameters})}}),
    tasks:Object.freeze({retryOriginal:()=>{consume();return request('tasks.retryOriginal',{})},newRound:()=>{consume();return request('tasks.newRound',{})},submit:({text})=>{consume();return request('tasks.submit',{text})},watch}),
    materials:Object.freeze({watch:fn=>{if(typeof fn!=='function')throw TypeError('callback required');materialListeners.add(fn);fn(materials);return ()=>materialListeners.delete(fn)},readThumbnail:id=>request('materials.readThumbnail',{id}),pick:({text=''}={})=>{consume();return request('materials.pick',{text})}}),
    outputs:Object.freeze({readPreview:(outputId)=>request('outputs.readPreview',{outputId}),download:(outputId)=>{consume();return request('outputs.download',{outputId})}})
  })})
  parent.postMessage({kind:'tool-ready',ticket,proof},'*',[channel.port2])
}
