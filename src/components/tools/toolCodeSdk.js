// Self-contained: serialized into the opaque frame before author JS runs.
export function installToolSdk(ticket, createUuid) {
  const channel = new MessageChannel(), port = channel.port1, pending = new Map(), listeners = new Set()
  // Capture browser primitives and the private sender before author code is evaluated.
  const send=port.postMessage.bind(port), NativePromise=Promise, proof=createUuid()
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
  // Legacy bundles use named controls. New tools can own arbitrary layouts via schedules.watch.
  const scheduleListeners = new Set()
  let scheduleFields = null
  function restoreSchedule(fields) {
    scheduleFields = fields
    if (scheduleListeners.size) {
      for (const fn of [...scheduleListeners]) { try { fn(fields) } catch {} }
      return
    }
    const values = { input:fields.input, period:fields.period, endDate:fields.endDate, ...fields.parameters }
    const aliases = { input:'topic', endDate:'end' }
    const controls = Object.keys(values).map(key => document.getElementById(key) ||
      document.getElementsByName(key)[0] || (aliases[key] && document.getElementById(aliases[key])))
    const buttons = document.querySelectorAll('button')
    if (buttons.length !== 1 || controls.some(el => !el || !('value' in el))) {
      document.body.textContent = '此版本的工具未提供可回填的表单，请联系工具作者。'
      return
    }
    const entries = Object.values(values)
    // Select changes can rebuild dependent fields. Apply them before restoring text.
    for (const select of [true,false]) controls.forEach((el,i) => {
      if ((el.tagName === 'SELECT') !== select) return
      el.value = entries[i]
      if (select) el.dispatchEvent(new Event('change', {bubbles:true}))
    })
    buttons[0].textContent = '保存修改'
  }
  const materialListeners=new Set();let materials=[]
  let seq = 0, snapshot = null
  port.onmessage = event => {
    const data=eventData(event)
    if(data?.event==='materials'){materials=data.value;for(const fn of [...materialListeners]){try{fn(materials)}catch{}}return}
    if (data?.event === 'state') {
      if (data.value?.schedule) { restoreSchedule(data.value.schedule); return }
      snapshot = data.value
      for(const listener of [...listeners]){try{listener(snapshot)}catch{/* One callback cannot block the others. */}}
      // Legacy tools may leave a failed order with no way back to the form.
      // This is a display hint only; the host checks its own state and requires a click.
      if (snapshot?.status === 'failed') {
        const current = snapshot
        requestAnimationFrame(() => {
          if (snapshot !== current) return
          const controls = document.querySelectorAll('button:enabled, input[type="submit"]:enabled, input[type="button"]:enabled, [role="button"]:not([aria-disabled="true"])')
          const available = Array.from(controls).some(el => el.getClientRects().length && getComputedStyle(el).visibility === 'visible')
          send({ event:'failedActions', available, proof })
        })
      }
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
    schedules:Object.freeze({
      watch:fn=>{if(typeof fn!=='function')throw TypeError('callback required');scheduleListeners.add(fn);if(scheduleFields)fn(scheduleFields);return ()=>scheduleListeners.delete(fn)},
      create:({input,period,endDate,parameters})=>{consume();return request('schedules.create',{input,period,endDate,parameters})}}),
    tasks:Object.freeze({retryOriginal:()=>{consume();return request('tasks.retryOriginal',{})},newRound:()=>{consume();return request('tasks.newRound',{})},submit:({text})=>{consume();return request('tasks.submit',{text})},watch}),
    materials:Object.freeze({watch:fn=>{if(typeof fn!=='function')throw TypeError('callback required');materialListeners.add(fn);fn(materials);return ()=>materialListeners.delete(fn)},readThumbnail:id=>request('materials.readThumbnail',{id}),pick:({text=''}={})=>{consume();return request('materials.pick',{text})}}),
    outputs:Object.freeze({readPreview:(outputId)=>request('outputs.readPreview',{outputId}),download:(outputId)=>{consume();return request('outputs.download',{outputId})}})
  })})
  parent.postMessage({kind:'tool-ready',ticket,proof},'*',[channel.port2])
}
