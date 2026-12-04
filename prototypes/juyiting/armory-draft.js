const entries=[['报名费均摊器','输入总费用和人数，算出每人应付的金额。'],['图片生成','描述想看到的画面，交给好汉生成一张图片。'],['活动准备清单','出发前核对集合时间、地点和随身物品。']];
try{const saved=JSON.parse(sessionStorage.getItem('juyi-armory-prototype-v2'));if(Array.isArray(saved))entries.forEach((_,i)=>{if(saved[i]?.deleted)entries[i]=null;else if(typeof saved[i]?.title==='string'&&typeof saved[i]?.desc==='string')entries[i]=[saved[i].title,saved[i].desc]})}catch{}
const key=new URLSearchParams(location.search).get('tool');
if(/^[012]$/.test(key)&&entries[Number(key)]){const i=Number(key);document.title=entries[i][0]+' · 草稿预览';document.querySelector('h1').textContent=entries[i][0];document.querySelector('#description').textContent=entries[i][1];document.querySelector('.tool-panel').innerHTML=[ '<label>总费用（元）<input id="sum" type="number" inputmode="decimal"></label><label>人数<input id="count" type="number" inputmode="numeric"></label><output>请填写两项数值</output>', '<p>每次 0 文 · 交付一张图片</p><label>想画什么？<textarea placeholder="描述你想看到的画面"></textarea></label>', '<p>□ 集合时间　□ 地点　□ 随身物品</p>'][i];document.querySelectorAll('label').forEach(l=>l.className='tool-field');if(i===1)document.querySelector('.tool-panel').insertAdjacentHTML('beforeend','<button class="tool-primary" disabled>确认按 0 文办理</button>')}
document.oninput=()=>{const sum=document.querySelector('#sum'),count=document.querySelector('#count');if(sum&&count)document.querySelector('output').textContent=sum.value!==''&&+count.value>0?`每人 ${(Number(sum.value)/Number(count.value)).toFixed(2)} 元`:'请填写有效费用和人数'}

if(key==='1'&&entries[1]){
  document.querySelector('#task-notice').textContent='确认办理会创建真实事项，并按页面标价计费。';
  const panel=document.querySelector('.tool-panel'),input=panel.querySelector('textarea'),button=panel.querySelector('button');
  input.oninput=()=>{button.disabled=!input.value.trim()};
  button.onclick=()=>{input.readOnly=true;button.disabled=true;button.textContent='正在办理…';const result=document.createElement('section');result.setAttribute('role','status');result.textContent='正在准备示例交付…';panel.append(result);
    setTimeout(()=>{result.innerHTML='<h2>办理结果</h2><p>离线示例图片，不是根据输入生成的真实图片。</p><img width="240" src="assets/bird-v2.svg" alt="办理示例：一只鸟"><p><a href="assets/bird-v2.svg" download="办理示例.svg">下载示例图片</a> · <a href="armory.html">返回兵工坊</a></p>';button.textContent='办理结束'},450)};
}
