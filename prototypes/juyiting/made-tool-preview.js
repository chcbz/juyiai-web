if (location.hash === '#tool-home') addEventListener('load', () => {
  const entries = [['报名费均摊器（示例）','#made-tool'],['图片生成','#task-tool'],['图片编辑','#task-tool'],['图片转 PDF','#made-tool'],['PDF 抽页','#made-tool'],['数字华容道','#made-tool']]
  document.body.innerHTML = `<main style="box-sizing:border-box;max-width:544px;margin:0 auto;padding:20px;color:#302c28"><header style="background:#173936;color:white;padding:18px;border-radius:16px"><strong>聚义</strong><small> · AI 协作工作台</small></header><h2 style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;justify-content:space-between">顺手小工具${location.search.includes('signed=1')?'':'<small style="font:13px system-ui;color:#895022">登录领 20 文 · 限领一次</small>'}</h2><ul tabindex="0" aria-label="可用工具" style="box-sizing:border-box;max-block-size:calc(4 * 73px + 2px);overflow-y:auto;list-style:none;margin:0;padding:0 14px;border:1px solid #dedbd5;border-radius:16px;background:white">${entries.map(([name,hash], i) => `<li style="box-sizing:border-box;block-size:73px;border-block-end:1px solid ${i===entries.length-1?'transparent':'#eeeae4'}"><a href="${hash}" style="display:flex;align-items:center;gap:12px;height:100%;color:inherit;text-decoration:none;outline-offset:-2px"><span aria-hidden="true" style="display:grid;place-items:center;flex:none;width:40px;height:40px;border-radius:12px;background:#f6ece2;color:#794721">✦</span><strong style="flex:1">${name}</strong><span aria-hidden="true">›</span></a></li>`).join('')}</ul><button style="margin-top:20px">进入工作台 →</button><p role="status"></p></main>`
  document.querySelectorAll('main a').forEach(a=>a.onclick=()=>{location.hash=a.hash;location.reload()})
  document.querySelector('button').onclick = () => { document.querySelector('[role=status]').textContent = '工作台入口（离线示例）' }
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
  function startClock(offset=0){
    const start=performance.now()-offset;
    const tick=()=>{const sec=Math.floor((performance.now()-start)/1000);timer.textContent=`${Math.floor(sec/60)}:${String(sec%60).padStart(2,'0')}`};
    tick();return setInterval(tick,1000);
  }
  if(new URLSearchParams(location.search).get('preview')==='processing'){
    input.value='一只停在树枝上的蓝色小鸟';input.readOnly=true;bar.hidden=false;
    message.textContent='已收到描述，正在生成图片。';startClock(2000);return;
  }
  if(new URLSearchParams(location.search).get("preview")==="busy"){
    input.value="一只停在树枝上的蓝色小鸟";input.readOnly=true;bar.hidden=false;
    const clock=startClock();message.textContent='正在提交事项';
    setTimeout(()=>{
      clearInterval(clock);timer.hidden=true;input.readOnly=false;button.disabled=false;
      message.textContent='当前办理人数较多，未创建事项，请稍后再试。';
      setTimeout(()=>{if(!input.readOnly)bar.hidden=true},6000);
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
    setTimeout(()=>{message.textContent='已收到描述，正在生成图片。'},1600);
    setTimeout(()=>{clearInterval(clock);timer.hidden=true;message.textContent='成果已就绪';if(motion)motion.cancel();const link=document.createElement('a');link.href='assets/bird-v2.svg';link.download='bird.svg';link.textContent='下载';art.append(link);
      setTimeout(()=>{if(art.isConnected)art.replaceChildren(location.search.includes('preview=error')?'暂时无法预览，不影响下载。':Object.assign(new Image(),{src:link.href,alt:'示例成果'}),link)},1800);button.disabled=false;button.dataset.done='1';button.textContent='再做一张'},4500);
    setTimeout(()=>{bar.hidden=true},10500);
  };
})
if (location.hash === '#task-tool-progress') addEventListener('load', () => {
  document.body.innerHTML = `<main class="tool-sheet"><section class="tool-panel"><h2>制作进度</h2><p class="tool-progress" role="status">正在制作 · 完成后会自动显示</p><small>无需刷新或重复提交。</small></section></main>`
  mountToolHeader(document.querySelector('main'), {title:'图片生成',description:'描述你想看到的画面，在这里查看和下载生成的图片。',price:1});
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
