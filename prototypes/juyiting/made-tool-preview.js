// Offline host fixtures only. The tool owns its form and result presentation.
function demoToolOrders() {
  const key = 'prototype:tool-ux-20261219:created'
  let created = Date.now() - 36000
  try {
    created = Number(sessionStorage.getItem(key)) || created
    sessionStorage.setItem(key, String(created))
  } catch { /* The offline demo can still run without storage. */ }
  return [
    { id:'active', title:'读书计划', status:'处理中', created },
    { id:'done', title:'会议纪要', status:'已完成', created:created - 720000 },
    { id:'failed', title:'行程整理', status:'未完成', created:created - 4500000 },
    { id:'history', title:'会议纪要', status:'历史结果 · 只读', created:created - 86400000, readOnly:true }
  ]
}
function demoToolClock(timer, created) {
  const tick = () => {
    const seconds = Math.max(0, Math.floor((Date.now() - created) / 1000))
    timer.textContent = `已用 ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2,'0')}`
  }
  tick()
  const clock = setInterval(tick, 1000)
  return clock
}
function mountDemoHistory(root) {
  root.addEventListener('click', event => event.stopPropagation())
  const query = new URLSearchParams(location.search)
  const signed = query.get('signed') === '1'
  const orders = signed ? demoToolOrders() : []
  const state = query.get('records') || 'ready'
  const row = (order, withTime) => {
    const time = new Date(order.created).toLocaleString('zh-CN', {month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false})
    const target = order.readOnly ? 'data-history-only href="?signed=1#tool-history-result"' : `href="?signed=1&record=${order.id}#task-tool-progress"`
    return `<a ${target}><span>${order.title}${withTime ? `<small>${time}</small>` : ''}</span><strong>${order.status}</strong><span aria-hidden="true">›</span></a>`
  }
  root.querySelector('header').insertAdjacentHTML('beforeend','<button id="tool-history-open" aria-haspopup="dialog">使用记录</button>')
  root.insertAdjacentHTML('beforeend',`<dialog id="tool-history" aria-labelledby="tool-history-title"><header><h2 id="tool-history-title">使用记录</h2><button aria-label="关闭使用记录">关闭</button></header><div class="tool-records"></div></dialog>`)
  const dialog = root.querySelector('#tool-history'), list = dialog.querySelector('.tool-records')
  function show(mode) {
    if (!signed) list.innerHTML = '<p role="status">登录后可查看自己的使用记录。</p>'
    else if (mode === 'loading') list.innerHTML = '<p role="status">正在读取使用记录…</p>'
    else if (mode === 'empty') list.innerHTML = '<p role="status">暂无使用记录。</p>'
    else if (mode === 'failed') {
      list.innerHTML = '<p role="alert">暂时无法读取使用记录。</p><button>重新加载</button>'
      list.querySelector('button').onclick = () => { show('loading'); setTimeout(() => show('ready'), 450) }
    } else {
      list.innerHTML = orders.map(order => row(order, true)).join('')
      if (!root.querySelector('.tool-recent')) root.querySelector('ul').insertAdjacentHTML('afterend',`<section class="tool-recent" aria-label="最近使用">${orders.slice(0,2).map(order => row(order, false)).join('')}</section>`)
    }
  }
  show(state)
  const open = () => dialog.showModal()
  root.querySelector('#tool-history-open').onclick = open
  dialog.querySelector('button').onclick = () => dialog.close()
  if (query.has('history')) open()
}
if (location.hash === '#tool-home') addEventListener('load', () => {
  const entries = [['报名费均摊器（示例）','#made-tool'],['图片生成','#task-tool'],['图片编辑','#task-tool'],['图片转 PDF','#made-tool'],['PDF 抽页','#made-tool'],['数字华容道','#made-tool']]
  document.body.innerHTML = `<main style="box-sizing:border-box;max-width:544px;margin:0 auto;padding:20px;color:#302c28"><header style="background:#173936;color:white;padding:18px;border-radius:16px"><strong>聚义</strong><small> · AI 协作工作台</small></header><h2 style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;justify-content:space-between">顺手小工具${location.search.includes('signed=1')?'':'<small style="font:13px system-ui;color:#895022">登录领 20 文 · 限领一次</small>'}</h2><ul tabindex="0" aria-label="可用工具" style="box-sizing:border-box;max-block-size:calc(4 * 73px + 2px);overflow-y:auto;list-style:none;margin:0;padding:0 14px;border:1px solid #dedbd5;border-radius:16px;background:white">${entries.map(([name,hash], i) => `<li style="box-sizing:border-box;block-size:73px;border-block-end:1px solid ${i===entries.length-1?'transparent':'#eeeae4'}"><a href="${hash}" style="display:flex;align-items:center;gap:12px;height:100%;color:inherit;text-decoration:none;outline-offset:-2px"><span aria-hidden="true" style="display:grid;place-items:center;flex:none;width:40px;height:40px;border-radius:12px;background:#f6ece2;color:#794721">${Array.from(name)[0]}</span><strong style="flex:1">${name}</strong><span aria-hidden="true">›</span></a></li>`).join('')}</ul><button style="margin-top:20px">进入工作台 →</button><p role="status"></p></main>`
  document.querySelectorAll('main a').forEach(a=>a.onclick=()=>{location.hash=a.hash;location.reload()})
  document.querySelector('button').onclick = () => { document.querySelector('[role=status]').textContent = '工作台入口（离线示例）' }
  const title=document.querySelector('main h2'), rows=[...document.querySelectorAll('main li')]
  title.insertAdjacentHTML('beforeend',`<button id="browse" style="border:0;background:none;color:#215244;min-height:44px">全部工具 (${rows.length})</button>`)
  title.insertAdjacentHTML('afterend',`<div id="finder" hidden style="margin-bottom:10px"><input type="search" placeholder="搜索工具名称" style="width:60%;padding:9px"><select style="padding:9px"><option>全部</option><option>最近用过</option><option>常用</option></select><p aria-live="polite"></p></div>`)
  const box=document.querySelector('#finder'), field=box.querySelector('input'), group=box.querySelector('select')
  box.oninput=()=>{
    rows.forEach((row,i)=>{row.hidden=!entries[i][0].toLowerCase().includes(field.value.trim().toLowerCase()) || !!group.selectedIndex && (!location.search.includes('signed=1') || i!==1)})
    box.querySelector('p').textContent=rows.some(r=>!r.hidden)?'':'没有匹配的工具，试试其他关键词或筛选条件。'
  }
  document.querySelector('#browse').onclick=e=>{box.hidden=!box.hidden;e.target.textContent=box.hidden?`全部工具 (${rows.length})`:'收起';if(box.hidden){field.value='';group.selectedIndex=0;box.oninput()}else field.focus()}
  mountDemoHistory(document.querySelector('main'))
})
if (location.hash === '#made-tool') addEventListener('load', () => {
  document.body.innerHTML = `<main style="max-width:560px;margin:auto;padding:24px"><small>顺手小工具 · 离线示例</small><h1>报名费均摊器</h1><label>总费用 <input type="number"></label><label>人数 <input type="number"></label><p role="status">请填写两项数值</p><details><summary>转为事项草稿</summary>确认后只保存草稿，不扣费。</details><a href="#tool-home">工具首页</a></main>`
  const [sum, count] = document.querySelectorAll('input');document.body.oninput = () => { document.querySelector('[role=status]').textContent = sum.value && +count.value > 0 ? (+sum.value / +count.value).toFixed(2) : '请填写有效的费用和人数' }
  document.querySelector('main a').onclick = () => { location.hash = '#tool-home'; location.reload() }
})
if (location.hash === '#task-tool') addEventListener('load', () => {
  const preview = new URLSearchParams(location.search).get('preview')
  if (preview === 'loading' || preview === 'failed') {
    document.body.innerHTML = '<main class="tool-sheet"><section style="padding:48px 12px;text-align:center"><p role="status">正在打开工具…</p></section></main>'
    mountToolHeader(document.querySelector('main'), {title:'图片生成',description:'描述你想看到的画面，在这里查看和下载生成的图片。',price:1})
    if (preview === 'failed') {
      document.querySelector('[role=status]').textContent = '工具暂时无法显示，请重新加载。'
      const retry = document.createElement('button')
      retry.className = 'tool-primary'; retry.textContent = '重新加载'
      retry.onclick = () => location.replace(location.pathname + '#task-tool')
      document.querySelector('main section').append(retry)
    }
    return
  }
  document.body.innerHTML = `<main class="tool-sheet task-demo"><section class="tool-panel"><small>文字生图 · PNG</small><h1>图片生成</h1><p>输入你想要的画面，生成一张可预览、可下载的 PNG 图片。</p><label class="tool-field">描述画面<textarea maxlength="4000" placeholder="描述主体、环境、构图和风格……"></textarea></label><button class="tool-primary" type="button" disabled>生成图片</button></section><footer class="activity-bar" aria-label="事项动态" hidden><span role="status"></span><small role="timer" aria-live="off"></small></footer></main>`
  mountToolHeader(document.querySelector('main'), {title:'图片生成',description:'描述你想看到的画面，在这里查看和下载生成的图片。',price:1});
  const input = document.querySelector('textarea'), button = document.querySelector('.tool-primary'), bar = document.querySelector('.activity-bar');
  const message=bar.querySelector('[role=status]'),timer=bar.querySelector('[role=timer]');
  const startClock = (offset=0) => demoToolClock(timer, Date.now() - offset)
  if(new URLSearchParams(location.search).get('preview')==='processing'){
    input.value='一只停在树枝上的蓝色小鸟';input.readOnly=true;bar.hidden=false;
    message.textContent='处理中';demoToolClock(timer, demoToolOrders()[0].created);return;
  }
  if(new URLSearchParams(location.search).get("preview")==="busy"){
    input.value="一只停在树枝上的蓝色小鸟";input.readOnly=true;bar.hidden=false;
    const clock=startClock();message.textContent='正在提交事项';
    setTimeout(()=>{
      clearInterval(clock);timer.hidden=true;input.readOnly=false;button.disabled=false;
      message.textContent='当前办理人数较多，未创建事项，请稍后再试。';
    },2700);
  }
  if(location.search.includes('preview=retry')){input.value='一只停在树枝上的蓝色小鸟';input.readOnly=true;button.disabled=false;button.textContent='重试原请求';bar.hidden=false;timer.hidden=true;message.textContent='提交结果未确认，重试将继续原请求，可能完成下单。'}
  input.oninput = () => { button.disabled = !input.value.trim() };
  button.onclick = () => {
    if(button.dataset.done){delete button.dataset.done;button.textContent='生成图片';input.readOnly=false;document.querySelector('.round-art')?.remove();bar.hidden=true;input.focus();return}
    button.disabled = true; input.readOnly = true; bar.hidden=false;timer.hidden=false;
    const art=document.createElement('div');art.className='round-art';art.textContent='正在渲染…';button.after(art);const motion=!matchMedia('(prefers-reduced-motion: reduce)').matches && art.animate([{opacity:.35},{opacity:1}],{duration:900,iterations:Infinity,direction:'alternate'});
    const clock=startClock();message.textContent='正在提交…';
    setTimeout(()=>{message.textContent='正在办理…'},400);
    setTimeout(()=>{message.textContent='处理中'},1600);
    setTimeout(()=>{clearInterval(clock);timer.hidden=true;message.textContent='成果已就绪';if(motion)motion.cancel();const link=document.createElement('a');link.href='assets/bird-v2.svg';link.download='bird.svg';link.textContent='下载';art.append(link);
      setTimeout(()=>{if(art.isConnected)art.replaceChildren(location.search.includes('preview=error')?'暂时无法预览，不影响下载。':Object.assign(new Image(),{src:link.href,alt:'示例成果'}),link)},1800);button.disabled=false;button.dataset.done='1';button.textContent='再做一张'},4500);
    setTimeout(()=>{bar.hidden=true},10500);
  };
})
if (location.hash === '#tool-history-result') addEventListener('load', () => {
  const query = new URLSearchParams(location.search)
  document.body.innerHTML = `<main class="tool-sheet tool-host-demo tool-history-result">
    <nav aria-label="历史结果导航"><a class="tool-back" href="?signed=1&history=1#tool-home">返回使用记录</a></nav>
    <section class="tool-panel"><h1>历史结果</h1><p role="status"></p></section>
  </main>`
  const root = document.querySelector('main'), status = root.querySelector('[role=status]')
  root.addEventListener('click', event => event.stopPropagation())
  if (query.get('signed') !== '1') { status.textContent = '请登录原账号查看这条使用记录。'; return }
  if (query.has('unavailable')) { status.textContent = '暂时无法读取历史结果，请返回使用记录重试。'; return }
  if (query.has('empty')) { status.textContent = '这次任务暂无可查看的结果。'; return }
  const order = demoToolOrders().find(item => item.readOnly)
  status.textContent = `${order.title} · ${new Date(order.created).toLocaleString('zh-CN')} · 只读`
  status.insertAdjacentHTML('afterend',`<p>原工具已更新或下架，仅展示这次任务已验收的文件。</p>
    <article><strong>会议纪要.txt</strong><small>离线示例</small>
      <details><summary>预览</summary><p>本周计划：周三核对资料，周五讨论安排。</p></details>
    </article>`)
  if (!query.has('noDownload')) {
    const link = document.createElement('a')
    link.download = '会议纪要-离线示例.txt'; link.textContent = '下载示例文件'
    link.href = URL.createObjectURL(new Blob([root.querySelector('details p').textContent], {type:'text/plain;charset=utf-8'}))
    root.querySelector('article').append(link)
  }
})
if (location.hash === '#task-tool-progress') addEventListener('load', () => {
  const query = new URLSearchParams(location.search)
  const order = demoToolOrders().find(item => !item.readOnly && item.id === (query.get('record') || 'active'))
  document.body.innerHTML = `<main class="tool-sheet task-demo tool-host-demo"><section class="tool-panel"><small>离线示例 · 工具内容区</small><h2></h2><p></p></section><footer class="activity-bar" aria-label="任务动态"><span role="status"></span><small role="timer" aria-label="已用时间" aria-live="off"></small></footer></main>`
  const root = document.querySelector('main'), bar = root.querySelector('footer')
  root.addEventListener('click', event => event.stopPropagation())
  mountToolHeader(root, {title:order?.title || '使用记录',description:'此处由对应工具展示原任务。'})
  const back = root.querySelector('.tool-back')
  back.onclick = null; back.href = '?signed=1#tool-home'
  const status = bar.querySelector('[role=status]'), timer = bar.querySelector('[role=timer]')
  root.querySelector('h2').textContent = order?.title || '无法打开记录'
  root.querySelector('section p').textContent = !order ? '请返回首页核对使用记录。' : order.id === 'done' ? '已回到原工具，可查看本次结果。' : order.id === 'failed' ? '本次未完成，请在原工具中查看原因。' : '无需重复提交。'
  status.textContent = order?.status || '记录不可用'
  timer.hidden = order?.id !== 'active' || query.has('noTime')
  if (!timer.hidden) demoToolClock(timer, order.created)
  if (order?.id === 'failed' && !query.has('offline')) {
    bar.insertAdjacentHTML('beforeend','<button type="button">重新填写</button>')
    bar.querySelector('button').onclick = () => { location.href = '?fresh=1#task-tool' }
  } else if (order && !query.has('noReturn')) bar.insertAdjacentHTML('beforeend','<a href="?signed=1&history=1#tool-home">使用记录</a>')
  if (query.has('offline') && order) {
    status.textContent = '暂时无法更新进度，请勿重复提交。'
    const history = bar.querySelector('a')
    if (history) history.hidden = true
    bar.insertAdjacentHTML('beforeend','<button>重新连接</button>')
    bar.querySelector('button').onclick = event => { status.textContent = order.status; event.currentTarget.remove(); if (history) history.hidden = false }
  }
})
if (location.hash === '#armory') location.replace('armory.html')

if (location.hash === '#tool-input-image') addEventListener('load', () => {
  document.body.innerHTML = `<main class="tool-sheet"><label class="tool-field">选择原图<input type="file" accept="image/*"></label><div aria-label="已选图片" hidden><img alt="已选原图" style="width:84px;height:84px;object-fit:contain;border-radius:6px"></div><label class="tool-field">修改要求<textarea></textarea></label></main>`;
  mountToolHeader(document.querySelector('main'), {title:'图片编辑',description:'修改选中的原图。',price:1});
  const input=document.querySelector('input'), row=document.querySelector('[aria-label="已选图片"]'), img=row.querySelector('img');
  input.onchange=()=>{if(input.files[0]){if(img.src) URL.revokeObjectURL(img.src); img.src=URL.createObjectURL(input.files[0]);row.hidden=false}};
})

if (['#dual-tool','#once-tool'].includes(location.hash)) addEventListener('load', () => {
  document.body.innerHTML = `<main class="pl" style="max-width:540px;margin:auto;padding:20px"><h1>读书计划</h1><p>离线预览，不创建真实事项或计划。</p><label class="tool-field">书名与阅读目标<textarea rows="5" placeholder="例如：为《论语》制定每日阅读计划"></textarea></label><div class="pl-actions"><button id="immediate" class="main">立即办理</button><button id="plan">定时执行</button></div><p id="hint"></p></main>`
  document.querySelector('#plan').onclick=e=>{e.stopPropagation();planPreview.editor(null,document.querySelector('textarea').value,'吴用','读书计划')}
  document.querySelector('#immediate').onclick=e=>{e.stopPropagation();document.querySelector('#hint').textContent='预览模式，不会派单。'}
})
if (location.hash === '#schedule-tool') addEventListener('load', () => {
  if (location.search.includes('signed=1')) {
    const time=new Date(Date.now()+8*3600000+600000).toISOString().slice(0,16)
    document.body.innerHTML=`<main class="tool-sheet"><h1>读书计划</h1><label>方式<select><option>仅一次</option></select></label><label>执行于<input type="datetime-local" value="${time}"></label><p>北京时间 · 离线示例，不创建任务。</p></main>`
    return
  }
  document.body.innerHTML = `<main class="tool-sheet"><h1>读书计划</h1><p>每天生成一份阅读提纲。</p><p>登录后可设置执行时间，确认前不会创建定时任务。</p><button class="tool-primary">登录后设置</button><p role="status"></p></main>`
  document.querySelector('button').onclick = e => { e.stopPropagation(); document.querySelector('main [role=status]').textContent = '离线示例：登录后返回当前工具。' }
})
