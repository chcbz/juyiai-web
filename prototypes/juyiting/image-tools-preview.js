// Offline interaction reference, not a processed user file.
if (location.hash === '#image-tools') addEventListener('load', () => {
  document.body.innerHTML = `<main style="max-width:560px;margin:5vh auto;padding:24px;background:white"><small>聚义 · 图片工具（交互示例）</small><h1>方图加白边</h1><p>图片完整居中，不裁剪，不抠图。只在本机处理。</p><button>方图加白边</button> <button>图片改尺寸</button><p><select aria-label="成品尺寸"><option>800 × 800</option><option>1200 × 1200</option></select></p><button>选图并生成（示例）</button><p role="status"></p></main>`
  const [square, resize, run] = document.querySelectorAll('button')
  const reset = title => { document.querySelector('h1').textContent = title; document.querySelector('[role=status]').textContent = '' }
  square.onclick = () => reset(square.textContent); resize.onclick = () => reset(resize.textContent)
  run.onclick = () => { document.querySelector('[role=status]').textContent = '结果预览 · 保存 PNG（示例）' }
})
if (location.hash === '#text-check') addEventListener('load', () => {
  document.body.innerHTML = `<main style="max-width:560px;margin:5vh auto;padding:24px;background:white"><small>聚义 · 文稿工具（交互示例）</small><h1>投稿字数核对</h1><label>正文<textarea></textarea></label><p role="status">正文汉字：0（不含标题、标点）</p></main>`
  const area = document.querySelector('textarea'); area.oninput = () => { document.querySelector('[role=status]').textContent = `正文汉字：${(area.value.match(/\p{Script=Han}/gu)||[]).length}（不含标题、标点）` }
})
if (location.hash === '#tool-home') addEventListener('load', () => {
  document.body.innerHTML = `<main style="box-sizing:border-box;max-width:544px;margin:0 auto;padding:20px;color:#302c28"><header style="background:#173936;color:white;padding:18px;border-radius:16px"><strong>聚义</strong><small> · AI 协作工作台</small></header><h2>顺手小工具</h2><section style="border:1px solid #dedbd5;border-radius:16px;background:white">${[['方图加白边','不裁原图，补成正方形','#image-tools'],['图片改尺寸','按目标宽高调整图片','#image-tools'],['投稿字数核对','核对正文汉字数','#text-check']].map(([title,detail,href])=>`<a href="${href}" style="display:block;padding:14px 18px;text-decoration:none;color:inherit"><strong>${title}</strong><br><small>${detail}</small></a>`).join('')}</section><button style="margin-top:20px">进入工作台 →</button><p role="status"></p></main>`
  document.querySelectorAll('main a').forEach(a=>a.onclick=()=>{location.hash=a.hash;location.reload()})
  document.querySelector('button').onclick = () => { document.querySelector('[role=status]').textContent = '工作台入口（离线示例）' }
})
if (location.hash === '#made-tool') addEventListener('load', () => {
  document.body.innerHTML = `<main style="max-width:560px;margin:auto;padding:24px"><small>顺手小工具 · 离线示例</small><h1>报名费均摊器</h1><label>总费用 <input type="number"></label><label>人数 <input type="number"></label><p role="status">请填写两项数值</p><details><summary>转为事项草稿</summary>确认后只保存草稿，不扣费。</details><a href="#tool-home">工具首页</a></main>`
  const [sum, count] = document.querySelectorAll('input');document.body.oninput = () => { document.querySelector('[role=status]').textContent = sum.value && +count.value > 0 ? (+sum.value / +count.value).toFixed(2) : '请填写有效的费用和人数' }
  document.querySelector('main a').onclick = () => { location.hash = '#tool-home'; location.reload() }
})
