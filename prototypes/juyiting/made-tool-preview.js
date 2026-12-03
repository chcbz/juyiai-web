if (location.hash === '#tool-home') addEventListener('load', () => {
  document.body.innerHTML = `<main style="box-sizing:border-box;max-width:544px;margin:0 auto;padding:20px;color:#302c28"><header style="background:#173936;color:white;padding:18px;border-radius:16px"><strong>聚义</strong><small> · AI 协作工作台</small></header><h2>顺手小工具</h2><section style="border:1px solid #dedbd5;border-radius:16px;background:white"><a href="#made-tool">报名费均摊器（示例）</a></section><button style="margin-top:20px">进入工作台 →</button><p role="status"></p></main>`
  document.querySelectorAll('main a').forEach(a=>a.onclick=()=>{location.hash=a.hash;location.reload()})
  document.querySelector('button').onclick = () => { document.querySelector('[role=status]').textContent = '工作台入口（离线示例）' }
})
if (location.hash === '#made-tool') addEventListener('load', () => {
  document.body.innerHTML = `<main style="max-width:560px;margin:auto;padding:24px"><small>顺手小工具 · 离线示例</small><h1>报名费均摊器</h1><label>总费用 <input type="number"></label><label>人数 <input type="number"></label><p role="status">请填写两项数值</p><details><summary>转为事项草稿</summary>确认后只保存草稿，不扣费。</details><a href="#tool-home">工具首页</a></main>`
  const [sum, count] = document.querySelectorAll('input');document.body.oninput = () => { document.querySelector('[role=status]').textContent = sum.value && +count.value > 0 ? (+sum.value / +count.value).toFixed(2) : '请填写有效的费用和人数' }
  document.querySelector('main a').onclick = () => { location.hash = '#tool-home'; location.reload() }
})
if (location.hash === '#task-tool') addEventListener('load', () => {
  document.body.innerHTML = `<main class="tool-sheet"><nav class="tool-nav" aria-label="工具页导航"><a class="tool-back" href="#tool-home">返回工具首页</a><a class="tool-workbench" href="index.html#home">进入工作台 <span aria-hidden="true">→</span></a></nav><header class="tool-heading"><h1>图片生成</h1><p>描述你想看到的画面，在这里查看和下载生成的图片。</p></header><section class="tool-panel"><p class="tool-meta"><strong>每次 0 文</strong><span>交付一张图片</span></p><label class="tool-field">想画什么？<textarea maxlength="4000"></textarea></label><button class="tool-primary">登录后办理</button><p role="status"></p></section></main>`
  document.querySelector('.tool-back').onclick = () => { location.hash='#tool-home'; location.reload() }
  document.querySelector('.tool-workbench').onclick = () => { location.hash='#home'; location.reload() }
  document.querySelector('.tool-primary').onclick = () => { document.querySelector('[role=status]').textContent='离线预览，不发起登录。' }
})
if (location.hash === '#task-tool-progress') addEventListener('load', () => {
  document.body.innerHTML = `<main class="tool-sheet"><header class="tool-heading"><h1>图片生成</h1></header><section class="tool-panel"><h2>制作进度</h2><p class="tool-progress" role="status">正在制作 · 完成后会自动显示</p><small>无需刷新或重复提交。</small></section></main>`
})
if (location.hash === '#armory') addEventListener('load', () => {
  let published=false
  document.body.innerHTML=`<main class="tool-sheet"><header class="tool-heading"><h1>兵工坊</h1><p>预览草稿，管理工具的公开版本。</p></header><article class="tool-panel"><strong>报名费均摊器</strong> · <small>未发布</small><hr><button>预览</button> <button>发布</button><p role="status"></p></article></main>`
  const [preview,action]=document.querySelectorAll('main button'),note=document.querySelector('main [role=status]')
  preview.onclick=()=>{note.textContent='草稿预览 · 输入费用和人数，计算每人的分摊金额。'}
  action.onclick=()=>{if(!confirm(published?'确认下架？':'确认发布到首页？'))return;published=!published;document.querySelector('main small').textContent=published?'首页可见':'未发布';action.textContent=published?'下架':'发布';note.textContent='离线示例已更新。'}
})
