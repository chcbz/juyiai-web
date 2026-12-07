if (location.hash === '#tool-home') addEventListener('load', () => {
  document.body.innerHTML = `<main style="box-sizing:border-box;max-width:544px;margin:0 auto;padding:20px;color:#302c28"><header style="background:#173936;color:white;padding:18px;border-radius:16px"><strong>聚义</strong><small> · AI 协作工作台</small></header><h2>顺手小工具</h2><section style="border:1px solid #dedbd5;border-radius:16px;background:white"><a href="#made-tool">报名费均摊器（示例）</a> · <a href="#task-tool">图片生成</a></section><button style="margin-top:20px">进入工作台 →</button><p role="status"></p></main>`
  document.querySelectorAll('main a').forEach(a=>a.onclick=()=>{location.hash=a.hash;location.reload()})
  document.querySelector('button').onclick = () => { document.querySelector('[role=status]').textContent = '工作台入口（离线示例）' }
})
if (location.hash === '#made-tool') addEventListener('load', () => {
  document.body.innerHTML = `<main style="max-width:560px;margin:auto;padding:24px"><small>顺手小工具 · 离线示例</small><h1>报名费均摊器</h1><label>总费用 <input type="number"></label><label>人数 <input type="number"></label><p role="status">请填写两项数值</p><details><summary>转为事项草稿</summary>确认后只保存草稿，不扣费。</details><a href="#tool-home">工具首页</a></main>`
  const [sum, count] = document.querySelectorAll('input');document.body.oninput = () => { document.querySelector('[role=status]').textContent = sum.value && +count.value > 0 ? (+sum.value / +count.value).toFixed(2) : '请填写有效的费用和人数' }
  document.querySelector('main a').onclick = () => { location.hash = '#tool-home'; location.reload() }
})
if (location.hash === '#task-tool') addEventListener('load', () => {
  document.body.innerHTML = `<main class="tool-sheet"><section class="tool-panel"><small>文字生图 · PNG</small><h1>图片生成</h1><p>输入你想要的画面，生成一张可预览、可下载的 PNG 图片。</p><label class="tool-field">描述画面<textarea maxlength="4000" placeholder="描述主体、环境、构图和风格……"></textarea></label><button class="tool-primary" type="button" disabled>生成图片 · 1 文</button></section><footer aria-label="办理进度"><small>离线原型，不下单、不扣费</small><p role="status" aria-live="polite" style="position:fixed;bottom:max(12px,env(safe-area-inset-bottom));left:50%;transform:translateX(-50%);background:#173936;color:white;border-radius:16px;max-width:90vw;pointer-events:none" hidden></p></footer></main>`
  mountToolHeader(document.querySelector('main'), {title:'图片生成',description:'描述你想看到的画面，在这里查看和下载生成的图片。',price:1});
  const input = document.querySelector('textarea'), button = document.querySelector('.tool-primary'), status = document.querySelector('footer [role=status]');
  input.oninput = () => { button.disabled = !input.value.trim() };
  button.onclick = () => {
    button.disabled = true; input.readOnly = true; status.hidden=false;status.style.padding='10px 16px'; status.textContent = '正在提交…';
    setTimeout(() => { status.textContent = '已接单 · 正在制作'; }, 400);
    setTimeout(() => { status.textContent = 'Agent 回复 · 已收到描述，正在准备成果（示例）'; }, 1600);
    setTimeout(() => { status.textContent = '成果已就绪（示例）'; }, 4500);
    setTimeout(() => { status.hidden = true; }, 9500);
  };
})
if (location.hash === '#task-tool-progress') addEventListener('load', () => {
  document.body.innerHTML = `<main class="tool-sheet"><section class="tool-panel"><h2>制作进度</h2><p class="tool-progress" role="status">正在制作 · 完成后会自动显示</p><small>无需刷新或重复提交。</small></section></main>`
  mountToolHeader(document.querySelector('main'), {title:'图片生成',description:'描述你想看到的画面，在这里查看和下载生成的图片。',price:1});
})
if (location.hash === '#armory') location.replace('armory.html')
