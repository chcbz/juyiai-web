const tools=[{title:'报名费均摊器',desc:'输入总费用和人数，算出每人应付的金额。',status:0},{title:'图片生成',desc:'描述想看到的画面，交给好汉生成一张图片。',status:1,changed:true},{title:'活动准备清单',desc:'出发前核对集合时间、地点和随身物品。',status:2}]
const shapes=[{operation:'divide',leftLabel:'总费用（元）',rightLabel:'人数',digits:2},{operation:'task',agentId:'demo-agent',skillKey:'image',inputLabel:'想画什么？',delivery:'交付一张图片',output:'image',priceWen:0},{operation:'none'}];
tools.push({title:'读书计划',desc:'生成一份阅读提纲。',status:0})
shapes.push({operation:'task',output:'file',outputMimeType:'text/plain',priceWen:0,acceptanceMode:'auto'})
if(new URLSearchParams(location.search).get('many')==='1'){
  for(let i=5;i<=105;i++){
    tools.push({title:`活动清单 ${i}`,desc:`第 ${i} 期出发前检查`,status:i%3,changed:i%7===0 && i%3!==0})
    shapes.push({operation:'none'})
  }
}
const labels={title:'工具名称',description:'工具简介',operation:'办理类型',leftLabel:'第一项输入名称',rightLabel:'第二项输入名称',digits:'结果小数位数',agentId:'承办 Agent ID',skillKey:'承办技能标识',inputLabel:'输入框名称',delivery:'交付要求',output:'交付类型',priceWen:'每次固定费用（文）'};
function controls(data){return Object.entries(data).map(([k,v])=>{const name=escapeText(k),type=v===null||typeof v==='object'?'json':typeof v;const attr=`data-field="${name}" data-type="${type}"`;return `<label>${escapeText(Object.hasOwn(labels,k)?labels[k]:k)}${type==='number'?`<input ${attr} type="number" step="any" value="${v}">`:type==='boolean'?`<input ${attr} type="checkbox" ${v?'checked':''}>`:`<textarea ${attr}>${escapeText(type==='json'?JSON.stringify(v,null,2):v)}</textarea>`}</label>`}).join('')}
const store=tools.length>4?'juyi-armory-many-v1':'juyi-armory-prototype-v2';
const escapeText=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
for(const t of tools)t.live=t.status?[t.title,t.changed?'输入画面描述，生成一张图片。':t.desc]:null;
try{const saved=JSON.parse(sessionStorage.getItem(store));if(Array.isArray(saved)&&saved.length===tools.length)saved.forEach((v,i)=>{if(typeof v.title==='string'&&typeof v.desc==='string'&&[0,1,2].includes(v.status))Object.assign(tools[i],v)})}catch{}
const states=['未发布','首页可见','凭码访问'], cards=document.querySelector('#cards'), notice=document.querySelector('#notice');let panel=null
const btn=(a,text,primary=false,changed=false)=>`<button data-action="${a}" class="${primary?'primary':''} ${changed?'changed':''}" ${changed?'aria-label="发布，有未发布的改动" title="有未发布的改动"':''}>${text}</button>`
function detail(i,t){if(panel?.i!==i)return '';const action=panel.action;let body=''
 if(action==='publish')body=`<h3>确认发布 · ${escapeText(t.title)}</h3><p>${escapeText(t.desc)}</p><label>发布范围<select id="scope"><option value="1">公开展示在首页</option><option value="2" ${t.status===2?'selected':''}>仅凭链接或小程序码访问</option></select></label><div class="actions">${btn('confirm-publish','确认发布',true)}${btn('close','取消')}</div><details><summary>原型测试选项</summary>${btn('stale','模拟草稿已被修改')}</details>`
 if(action==='withdraw')body=`<h3>确认下架 · ${escapeText(t.title)}</h3><p>原链接和小程序码将不能打开工具，草稿仍然保留。</p><div class="actions">${btn('confirm-withdraw','确认下架',true)}${btn('close','取消')}</div>`
 if(action==='delete')body=`<h3>确认删除「${escapeText(t.title)}」？</h3><p>删除后无法恢复，已创建的事项不受影响。</p>${btn('confirm-delete','确认删除')} ${btn('close','取消')}`
 if(action==='basics')body=`<h3>基本信息</h3><p>仅保存到草稿，发布后才对外生效。</p>${controls({title:t.title,description:t.desc})}<details><summary>高级设置</summary>${i===3?'<label>定时办理角色<select data-field="schedulePersona" data-type="string"><option value="">不开启定时办理</option><option value="reader" '+(t.config?.schedulePersona?'selected':'')+'>读书好汉</option></select></label>':''}${controls(Object.fromEntries(Object.entries(t.config??shapes[i]).filter(([k])=>k!=='schedulePersona')))}</details>${btn('save-basics','保存草稿',true)} ${btn('close','取消')}`
 if(action==='optimize')body=makerChoice()
 return `<section class="detail">${body}</section>`}
const finder=document.querySelector('#finder'), search=finder.querySelector('input'), state=finder.querySelector('select'), more=document.querySelector('#more-tools'), matches=document.querySelector('#matches')
const listRoot=document.querySelector('.armory-scroll'), end=document.querySelector('#tool-end')
let limit=20, observer
function filterTools(){
  const q=search.value.trim().toLowerCase()
  let count=0
  for(const el of document.querySelectorAll('#cards article,#ideas article,#ledger-example')){
    if(el.id && new URLSearchParams(location.search).get('flow')==='live')continue
    const t=tools[el.dataset.i], category=el.dataset.id!=null?'idea':t?.status?'live':'draft'
    const text=t?t.title+' '+t.desc:el.querySelector('h2').textContent+' '+el.querySelector('p').textContent
    const match=text.toLowerCase().includes(q) && (state.value==='all'||state.value===category||state.value==='changed'&&t?.changed)
    el.hidden=!match || ++count>limit
  }
  finder.hidden=matches.hidden=!q && state.value==='all' && count<=5
  matches.textContent=count?`共 ${count} 个`:'没有匹配的工具'
  observer?.disconnect()
  observer=null
  end.hidden=count<=limit || !!panel || typeof IntersectionObserver==='undefined'
  more.hidden=count<=limit || typeof IntersectionObserver!=='undefined'
  if(!end.hidden){
    observer=new IntersectionObserver((entries,current)=>{
      if(observer!==current || !entries.some(e=>e.isIntersecting))return
      limit+=20
      filterTools()
    },{root:listRoot,rootMargin:'0px 0px 120px 0px'})
    observer.observe(end)
  }
  more.disabled=!!panel
  search.disabled=state.disabled=!!panel
}
search.oninput=state.onchange=()=>{limit=20;listRoot.scrollTop=0;filterTools()}
more.onclick=()=>{limit+=20;filterTools()}
function render(){cards.innerHTML=tools.map((t,i)=>t.deleted?'':`<article data-i="${i}"><div class="head"><h2>${escapeText(t.title)}</h2><b class="${t.status?'live':''}">${states[t.status]}</b></div><div class="actions">${btn('optimize','功能优化',t.status&&!t.changed)}${btn('preview','预览',!t.status)}${!t.status?btn('publish','发布'):t.changed?btn('publish','发布更新',true,true):''}<details><summary>更多</summary>${t.status&&!t.changed?btn('publish','发布范围'):''}${btn('basics','基本信息')}${t.status?btn('withdraw','下架'):btn('delete','删除')}${t.status?btn('download','小程序码')+btn('share','分享图'):''}</details></div>${detail(i,t)}</article>`).join('');filterTools()}
function downloadShareSample(t){
 const [title,desc]=t.live??[t.title,t.desc],canvas=document.createElement('canvas');canvas.width=640;canvas.height=740;
 const c=canvas.getContext('2d');c.fillStyle='#EAF8FA';c.fillRect(0,0,640,740);
 for(const [r,color] of [[243,'#C7E9ED'],[264,'#D5EEF1']]){c.strokeStyle=color;c.beginPath();c.arc(320,430,r,-0.65,0.94);c.moveTo(320-r*Math.cos(0.94),430+r*Math.sin(0.94));c.arc(320,430,r,Math.PI-0.94,Math.PI+0.65);c.stroke()}
 c.textAlign='center';c.textBaseline='middle';c.fillStyle='#142E35';c.font='bold 59px system-ui, sans-serif';c.fillText(title,320,desc?115:145,520);
 c.fillStyle='#3F626A';c.font='23px system-ui, sans-serif';if(desc){const lines=[''];for(const ch of desc){const last=lines.length-1;if(c.measureText(lines[last]+ch).width<=414)lines[last]+=ch;else if(!last)lines.push(ch);else{while(c.measureText(lines[last]+'…').width>414)lines[last]=lines[last].slice(0,-1);lines[last]+='…';break}}lines.forEach((line,i)=>c.fillText(line,320,165+33*i))}
 c.beginPath();c.fillStyle='#D0EFF2';c.arc(320,430,65,0,Math.PI*2);c.fill();c.fillStyle='#3F626A';c.fillText('离线样张 · 无真实小程序码',320,430);
 c.font='600 24px system-ui, sans-serif';c.beginPath();c.fillStyle='#079E80';c.arc(329-c.measureText('微信扫码打开').width/2-14,667,4,0,Math.PI*2);c.fill();c.fillStyle='#28606B';c.fillText('微信扫码打开',329,667);
 const link=document.createElement('a');link.download=title+'-分享图样张.png';link.href=canvas.toDataURL();link.click();notice.textContent='已发起下载分享图样张，不含真实小程序码。';
}
cards.onclick=e=>{const b=e.target.closest('button');if(!b)return;const i=Number(b.closest('article').dataset.i),t=tools[i],a=b.dataset.action;notice.textContent='';if(a==='preview'&&i===3){location.assign('index.html?draft=1#dual-tool');return}if(a==='preview'){location.assign(`armory-draft.html?tool=${i}${tools.length>4?'&many=1':''}`);return}if(a==='discuss'||a==='optimize'){if(a==='discuss'||!needsMakerChoice())discussTool({id:'tool-'+i,title:t.title,goal:t.desc,revision:t.revision||1},'功能优化');else {panel={i,action:a};render()}return}if(['publish','withdraw','delete','basics','optimize'].includes(a))panel={i,action:a};else{if(a==='save-basics'){let doc;try{doc=Object.fromEntries([...cards.querySelectorAll('[data-field]')].map(e=>{const type=e.dataset.type;if(type==='number'&&!Number.isFinite(e.valueAsNumber))throw Error();return [e.dataset.field,type==='number'?e.valueAsNumber:type==='boolean'?e.checked:type==='json'?JSON.parse(e.value):e.value]}))}catch{notice.textContent='请检查数值和 JSON 格式。';return}const {title,description:desc,...config}=doc;Object.assign(t,{revision:(t.revision||1)+1,config,title,desc,changed:!!t.status&&(!t.live||title!==t.live[0]||desc!==t.live[1]||JSON.stringify(config)!==JSON.stringify(t.live[2]??shapes[i]))});notice.textContent='基本信息已保存到草稿。'}if(a==='confirm-delete'&&!t.status){t.deleted=true;notice.textContent='工具已删除。'}if(a==='confirm-publish'){t.live=[t.title,t.desc,t.config??shapes[i]];t.changed=false;t.status=Number(document.querySelector('#scope').value);notice.textContent='工具已发布 · '+states[t.status]}if(a==='confirm-withdraw'){t.changed=false;t.status=0;notice.textContent='工具已下架，草稿已保留。'}if(a==='stale' && t.status)t.changed=true;if(a==='stale')notice.textContent='工具已变更，未发布。请重新预览最新草稿再操作。';if(a==='share')downloadShareSample(t);if(a==='download'){const canvas=document.createElement('canvas');canvas.width=520;canvas.height=180;const c=canvas.getContext('2d');c.fillStyle='#e6efe7';c.fillRect(0,0,520,180);c.fillStyle='#295340';c.font='24px sans-serif';c.fillText(t.title,25,65);c.font='18px sans-serif';c.fillText('离线下载样张 · 不含真实小程序码',25,115);const link=document.createElement('a');link.download=t.title+'-离线样张.png';link.href=canvas.toDataURL();link.click();notice.textContent='已发起下载离线样张，不含真实小程序码。'}panel=null;sessionStorage.setItem(store,JSON.stringify(tools))}render()};render()
const productionFlow = new URLSearchParams(location.search).get('flow') === 'live'
document.querySelector('#ledger-example').hidden = productionFlow
if (needsMakerChoice()) {
  const link = document.querySelector('#ledger-example a')
  const target = new URL(link.href)
  target.searchParams.set('makers', new URLSearchParams(location.search).get('makers'))
  link.href = target.href
}
function discussTool(tool,mode){
  const card = new URLSearchParams(location.search).get('flow') === 'card'
  if(!productionFlow && !card){
    const params = new URLSearchParams({with:tool.id, focus:'chat'})
    if(new URLSearchParams(location.search).get('makers')==='unknown')params.set('makers','unknown')
    location.assign('index.html?'+params+'#private')
    return
  }
  try {
    sessionStorage.setItem('prototype-tool-transfer',JSON.stringify({...tool,mode,card}))
    location.assign('index.html#private')
  } catch { notice.textContent='无法带入密议，请检查浏览器存储权限。' }
}
function needsMakerChoice(){return ['none'].includes(new URLSearchParams(location.search).get('makers'))}
function makerChoice(){
  if(new URLSearchParams(location.search).get('makers')==='none')return '<p role="status">请先为自家好汉安装并启用「工具制作」技能，再回来继续。草稿已保留。</p>'
  return ''

}

const legacyStudio = new URLSearchParams(location.search).get('studio')
if (legacyStudio) {
  const target = new URL(document.querySelector('#ledger-example a').href)
  target.searchParams.set('with',legacyStudio)
  if (!/^tool-|^ledger$/.test(legacyStudio)) target.searchParams.delete('makers')
  location.replace(target.href)
}
