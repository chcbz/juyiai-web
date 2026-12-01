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
