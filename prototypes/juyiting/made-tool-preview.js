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
