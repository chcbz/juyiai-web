if (window.parent !== window && new URLSearchParams(location.search).get('embedded') === '1') document.body.classList.add('studio-embedded')
const configs=[{operation:'divide',leftLabel:'总费用（元）',rightLabel:'人数',digits:2},{operation:'task',priceWen:0,delivery:'交付一张图片',inputLabel:'想画什么？',output:'image'},{operation:'none'}];
const entries=[['报名费均摊器','输入总费用和人数，算出每人应付的金额。'],['图片生成','描述想看到的画面，交给好汉生成一张图片。'],['活动准备清单','出发前核对集合时间、地点和随身物品。']];
const many=new URLSearchParams(location.search).get('many')==='1'
if(many){
  entries.push(null); configs.push(null)
  for(let i=5;i<=105;i++){
    entries.push([`活动清单 ${i}`,`第 ${i} 期出发前检查`]); configs.push({operation:'none'})
  }
}
try{const saved=JSON.parse(sessionStorage.getItem(many?'juyi-armory-many-v1':'juyi-armory-prototype-v2'));if(Array.isArray(saved))entries.forEach((_,i)=>{if(saved[i]?.config)configs[i]=saved[i].config;if(saved[i]?.deleted)entries[i]=null;else if(typeof saved[i]?.title==='string'&&typeof saved[i]?.desc==='string')entries[i]=[saved[i].title,saved[i].desc]})}catch{}
const key=new URLSearchParams(location.search).get('tool');
if(/^\d{1,3}$/.test(key)&&entries[Number(key)]){const i=Number(key);document.title=entries[i][0]+' · 草稿预览';document.querySelector('h1').textContent=entries[i][0];document.querySelector('#description').textContent=entries[i][1];const cfg=configs[i],panel=document.querySelector('.tool-panel');
  document.querySelector('.tool-nav').remove();document.querySelector('.tool-heading').remove();mountToolHeader(document.querySelector('main'),{title:entries[i][0],description:entries[i][1],price:cfg.operation==='task'?cfg.priceWen:null,draft:true});
  const label=(text,el)=>{const l=document.createElement('label');l.className='tool-field';l.append(text,el);panel.append(l)};
  if(cfg.operation==='task'){label(cfg.inputLabel,document.createElement('textarea'));const button=document.createElement('button');button.className='tool-primary';button.disabled=true;button.textContent=`确认按 ${cfg.priceWen} 文办理`;panel.append(button)}
  else if(cfg.operation!=='none'){const inputs=[cfg.leftLabel,cfg.rightLabel].map((text,j)=>{const el=document.createElement('input');el.type='number';el.id=j?'count':'sum';label(text,el);return el});const out=document.createElement('output');panel.append(out);const update=()=>{const [x,y]=inputs.map(el=>el.valueAsNumber);const result=({add:x+y,subtract:x-y,multiply:x*y,divide:x/y})[cfg.operation];out.textContent=Number.isFinite(result)?result.toFixed(cfg.digits):'请填写有效数值'};inputs.forEach(el=>el.oninput=update);update()}}
if(entries[Number(key)]&&configs[Number(key)]?.operation==='task'){
  document.querySelector('#task-notice').textContent='确认办理会创建真实事项，并按页面标价计费。';
  const panel=document.querySelector('.tool-panel'),input=panel.querySelector('textarea'),button=panel.querySelector('button');
  input.oninput=()=>{button.disabled=!input.value.trim()};
  const example=document.createElement('button');example.textContent='使用示例：一只鸟';button.before(example);example.onclick=()=>{input.value='一只鸟';input.oninput();input.focus()};
  button.onclick=()=>{input.readOnly=true;button.disabled=true;button.textContent='正在办理…';const result=document.createElement('section');result.setAttribute('role','status');result.textContent='正在准备示例交付…';panel.append(result);
    setTimeout(()=>{if(configs[Number(key)].output==='file')result.textContent='已完成示例文件交付（离线演示）。';else result.innerHTML='<h2>办理结果</h2><p>离线示例图片，不是根据输入生成的真实图片。</p><img width="240" src="assets/bird-v2.svg" alt="办理示例：一只鸟"><p><a href="assets/bird-v2.svg" download="办理示例.svg">下载示例图片</a> · <a href="armory.html">返回兵工坊</a></p>';button.textContent='办理结束'},450)};
}

if(location.search.includes('overflow=1'))document.querySelector('main').insertAdjacentHTML('afterbegin','<p role="status">预览内容超出屏幕宽度，建议调整布局后再发布。</p>')
