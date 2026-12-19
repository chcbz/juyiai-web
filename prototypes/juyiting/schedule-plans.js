// Local interaction model only. Each occurrence keeps its own snapshot, even after edits.
const planPreview = window.planPreview = (() => {
  let sourceMatter, current, filter='全部', screen='list', run, notice=''
  const newsGoal='筛选过去 24 小时的国际要闻，归纳重点并列出信息来源。'
  const supportsAuto=(goal,agent)=>goal===newsGoal&&agent==='林冲'
  const acceptance=p=>p.auto&&supportsAuto(p.goal,p.agent)?'自动验收':'人工验收'
  const success='已完成', failed='失败', skipped='已跳过', busy='办理中', review='待验收'
  const context=r=>r.id&&(state.task?.id===r.id?state:state.matterLibrary[r.id])
  const outcome=r=>{
    const task=context(r)?.task
    return !task?r.status:task.complete?success:task.phase===failed?failed:listedMatterStatus(context(r))===review?review:busy
  }
  const runBadge=r=>outcome(r)===failed?`<span class="pl-state bad">${r.id?'办理失败':'创建失败'}</span>`:badge(outcome(r))
  const counts=(p,s)=>p.runs.filter(r=>outcome(r)===s).length
  const icon=(name)=>`<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${({plus:'M12 5v14M5 12h14',clock:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M12 7v5l3 2',file:'M6 3h8l5 5v13H5V3zM14 3v6h5M9 13h6m-6 4h4',back:'m15 5-7 7 7 7',next:'m9 5 7 7-7 7',more:'M5 12h.5M12 12h.5M19 12h.5'})[name]}"/></svg>`
  function seed(){
    return [
      ['每日国际新闻摘要','林冲','每天','09:00','12月18日',newsGoal,[success,success,failed,skipped,success,success]],
      ['竞品动态周报','吴用','每周四','08:30','12月24日','汇总本周同类产品的功能更新，整理成对比表。',[failed,success,success]],
      ['读书笔记整理','公孙胜','每天','20:00','12月17日','把当天的读书笔记整理成摘要和三个思考题。',[success,success]]
    ].map(([title,agent,period,time,date,goal,states],i)=>({title,agent,period,time,date,goal,paused:i!==0,blockedAgent:i===1?agent:null,runs:states.map((status,n)=>({status,agent,goal,title,terminal:status===failed,at:`12月${(i===1?17-n*7:17-n-(i===2?1:0))}日 ${time}`,id:status===skipped||i===1&&!n?null:`S${i+1}0${states.length-n}`,reason:status===skipped?'上期仍在办理，本期未重复派单。':status===failed?(i?'好汉的调研技能已停用，未创建事项。请先恢复技能或更换好汉。':'资料来源暂时无法访问，未生成摘要。'):''}))}))
  }
  const plans=()=>state.planExamples??=(selectedScenario==='empty'?[]:seed())
  const btn=(a,t,c='',id='')=>`<button type="button" class="${c}" data-plan="${a}" data-key="${id}">${t}</button>`
  const badge=s=>`<span class="pl-state ${s===failed?'bad':s===success||s==='已启用'?'ok':s===busy?'working':''}">${s}</span>`
  const status=p=>p.deleted?'已删除':p.paused?'已暂停':p.ended?'已结束':'已启用'
  const when=p=>`${esc(p.period)} ${esc(p.time)}`
  const head=p=>`<div class="pl-head"><h3>${esc(p.title)}</h3>${badge(status(p))}</div><div class="pl-meta">${icon('clock')}${when(p)}<i></i>${esc(p.agent)}<i></i>${acceptance(p)}</div>`
  const blocked=p=>!!p.blockedAgent&&p.blockedAgent===p.agent
  const canRedo=(p,r)=>!p.deleted&&!p.ended&&!blocked(p)&&!r.retried&&outcome(r)===failed&&(!r.id||r.terminal===true)&&!r.unresolved
  const next=p=>p.deleted?'仅保留历史记录':p.paused?blockedFee(p)||(blocked(p)?'技能已停用，请更换好汉':'恢复后继续执行'):p.ended?'不再创建新事项':`下次 ${esc(p.date)} ${esc(p.time)}`
  const stats=p=>`共 ${p.runs.length} 条记录 · ${counts(p,success)} 完成`+([failed,skipped,busy,review].map(s=>counts(p,s)?` · ${counts(p,s)} ${s}`:'').join(''))
  const titlebar=(title,side='')=>`<div class="pl-bar"><strong>${title}</strong>${side}</div>`
  function list(){
    const active=plans().filter(p=>!p.deleted), archived=plans().length-active.length
    return titlebar(`我的计划 <small>${active.length}</small>`,`<button type="button" data-plan="new" aria-label="新建定时任务">${icon('plus')}新建</button>`)+
      (active.map(p=>{const last=p.runs[0],i=plans().indexOf(p);return `<div class="pl-card">${head(p)}<div class="pl-times"><div>最近执行 <b>${last?esc(last.at):'尚未执行'}</b>${last?runBadge(last):''}</div><div>${next(p)}</div></div><div class="pl-actions">${btn('history',`执行记录 · ${p.runs.length}`,'main',i)}${p.ended?'':blockedFee(p)?btn('history','处理异常','',i):btn('pause',p.paused?'恢复':'暂停','',i)}${btn('menu','更多','quiet',i)}</div></div>`}).join('')||'<div class="pl-card">还没有定时任务。新建计划后，每次到期将创建一个独立事项。</div>')+
      (archived?btn('archive',`已删除计划 · ${archived} ${icon('next')}`,'quiet'):'')+`<div class="pl-foot">北京时间 · 离线演示，不会真实派单</div>`
  }
  function historyView(){
    const p=current
    return `<div class="pl-card">${head(p)}<div class="pl-meta">${next(p)}</div>${p.deleted||p.ended?'':p.price?`<div class="pl-bill"><p>预计 ${p.price} 文/次 · 人工验收</p><p>${p.grant?limits(p.grant):'未授权'}</p><div class="pl-actions">${p.grant?btn('revoke','撤销授权','link'):''}${p.problem==='balance'?btn('fund','模拟补足余额','main'):btn('grant','设置费用授权',blockedFee(p)?'main':'')}${blockedFee(p)?'':btn('pause',p.paused?'恢复':'暂停','main')}</div><small>离线示例，不会真实扣费</small></div>`:`<div class="pl-actions">${blocked(p)?'':btn('once','立即执行一次','main')}${btn('edit','编辑计划')}</div>`}</div>`+
      titlebar('执行记录')+`<div class="pl-summary">${stats(p)}</div><div class="pl-filters">${['全部',success,busy,review,failed,skipped].map(s=>btn('filter',s,s===filter?'active':'',s)).join('')}</div>`+
      (p.runs.map((r,i)=>{
        const stateLabel=outcome(r)
        if(filter!=='全部'&&stateLabel!==filter)return ''
        const meta=[r.id?'#'+r.id:'',r.agent,context(r)?.operation?.stage==='completed'?'已验收':'',r.parentAt?'原期 '+r.parentAt:''].filter(Boolean)
        return `<div class="pl-card pl-run">
          <div class="pl-head"><b>${esc(r.at)}${r.manual?' · '+esc(r.manual):''}</b>${runBadge(r)}</div>
          <p>${meta.map(esc).join(' · ')}</p>${r.reason?`<p>${esc(r.reason)}</p>`:''}
          <div class="pl-actions">
            ${stateLabel===success?btn('result','查看成果','link',i):''}
            ${r.id?btn('task',stateLabel===review?'前往事项验收':'查看事项','link',i):''}
            ${canRedo(p,r)?btn('retry',r.id?'重新办理':'按当前计划重新发起','link',i):r.retried?'<small>已另建事项</small>':''}
            ${stateLabel===busy?btn('complete','模拟提交成果','link',i):''}
          </div></div>`
      }).join('')||'<div class="pl-foot">暂无对应的执行记录</div>')
  }
  // Materialize each issued matter exactly once. Plan changes never rewrite the task snapshot.
  function issue(r){
    if(!r.id || state.matterLibrary[r.id])return
    const ctx=blankMatterContext(), agent=Object.values(state.matterLibrary).find(m=>m.agent?.name===r.agent)?.agent
    ctx.agent={id:agent?.id??'demo:'+r.agent,name:r.agent}
    ctx.task={id:r.id,createdAt:r.at,title:r.title,description:r.goal,phase:r.status,files:[],example:true,complete:false}
    ctx.messages=[{role:'USER',text:r.goal,files:[]}]
    if(r.reason)ctx.messages.push({role:'AGENT',text:r.reason})
    state.matterLibrary[r.id]=ctx
    if(r.status===success)deliver(r,true)
  }
  function deliver(r,accepted=false){
    const ctx=state.task?.id===r.id?state:state.matterLibrary[r.id]
    if(!ctx||ctx.task.complete||ctx.delivery?.length)return
    const text=r.title==='每日国际新闻摘要'?'一、国际合作\n多地研究团队公布联合海洋观测计划，重点关注沿海生态变化。\n\n二、科技动态\n开放数据联盟发布新一批多语言科研资料。\n\n来源：示例公报、研究简讯（虚构样稿）':`本期已按要求完成：${r.goal}（离线样稿）`
    const id=r.id+'-result'
    ctx.outputs=[{id,name:`${r.title} · ${r.at}.md`,type:'text',text,note:'离线示例'}]
    ctx.delivery=[id];ctx.task.phase=accepted?success:review
    ctx.messages.push({role:'AGENT',text:'已提交本期成果。',outputs:[id]})
    if(accepted){
      ctx.task.complete=true;ctx.final=[id]
      ctx.operation={id:r.id+'-acceptance',stage:'completed',outputs:[id],writes:1}
    }
    if(ctx===state)saveMatterContext()
  }
  const demo=new URLSearchParams(location.search).get('commission')
  const paidGoal='跟踪行业新发布的产品，整理三条更新并标注来源。'
  const limits=g=>`单次 ${g.once} 文 · 每月 ${g.month} 文 · 至 ${g.until}`
  const blockedFee=p=>p.problem==='balance'?'余额不足，未预留费用':p.problem==='limit'?'报价 2 文，超出单次上限 1 文':p.price&&!p.grant?'尚未授权费用':''
  function feeEditor(p,save){
    const g=p.grant
    const d=pop('设置费用授权',`<form class="pl-fee"><p>${esc(p.title)} · 预计 ${p.price} 文/次</p>
      <label>单次上限（文）<input name="once" type="number" required min="${p.price}" step="1" placeholder="至少 ${p.price}" value="${g?.once||''}"></label>
      <label>每月累计上限（文）<input name="month" type="number" required min="${p.price}" step="1" placeholder="含已预留和已结算费用" value="${g?.month||''}"></label>
      <label>授权有效至（北京时间）<input required type="date" name="until" min="${p.first.slice(0,10)}" value="${g?.until||''}"></label>
      <p>仅限本计划。超额、余额不足或授权到期时暂停，不补扣。仍需人工验收。</p>
      <p>离线示例，不会真实扣费。</p><div class="pl-actions">${btn('cancel','取消')}<input class="main" type="submit" value="${p.runs?'确认授权':'保存设置'}"></div></form>`)
    const f=d.querySelector('form'),{once,month,until}=f.elements
    f.oninput=()=>{month.min=String(Math.max(p.price,Number(once.value)||0))}
    f.oninput()
    f.onsubmit=e=>{e.preventDefault();e.stopPropagation();if(![once,month].every(x=>Number.isSafeInteger(x.valueAsNumber)))return feedback('请输入有效的整数上限。')
      d.close();save({once:once.valueAsNumber,month:month.valueAsNumber,until:until.value})}
  }
  const sourcePlan=id=>id&&plans().find(p=>p.runs.some(r=>r.id===id))
  const writable=ctx=>ctx.task&&!ctx.task.complete&&!ctx.task.cancelled&&!ctx.task.archived&&ctx.task.phase!==failed&&!acceptanceLocked()
  function initialize(){
    if(!['ready','empty'].includes(selectedScenario)&&!state.planExamples)return
    if(page==='schedules'&&demo==='exceptions'&&!state.feeExamples){
      state.feeExamples=true
      for(const problem of ['balance','limit']){
        const p={title:problem==='limit'?'产品动态简报':'市场资讯摘录',goal:paidGoal,agent:'林冲',period:'每天',time:'09:00',first:'2026-12-18T09:00',date:'12月18日',price:problem==='limit'?2:1,grant:{once:1,month:30,until:'2027-01-31'},problem,paused:true,runs:[]}
        p.runs.push({at:'12月17日 09:00',agent:p.agent,status:failed,reason:blockedFee(p),unresolved:true});plans().unshift(p)
      }
    }
    ensureMatterLibrary();plans().forEach(p=>p.runs.forEach(issue))
    if(page!=='chat'||privateLauncher.embedded||!['matter','future','input'].includes(demo)||state.commissionDemo===demo||state.pending||acceptanceLocked())return
    const future=demo==='future',id=future?'S107':demo==='input'?'D102':'D101'
    if(!state.matterLibrary[id]){
      const base=future?plans().find(p=>p.runs.some(r=>r.id==='S106')):null
      if(future&&!base)return
      const r={id,status:busy,at:future?'12月17日 10:00':'12月17日 09:30',title:base?.title||'整理行业简报',goal:base?.goal||'汇总过去一天的行业动态，列出三条重点和来源。',agent:base?.agent||'吴用'}
      if(demo==='input')Object.assign(r,{title:'汇总销售报表',goal:'请汇总今天上传的销售报表。'})
      if(base){r.manual='手动加跑';base.runs.unshift(r)}
      issue(r)
      if(demo==='input')state.matterLibrary[id].task.files=['ref-brief']
    }
    saveMatterContext();Object.assign(state,matterContextSnapshot(state.matterLibrary[id]))
    state.matterSelectionKey=id;state.selectedAgent={...state.agent};state.commissionDemo=demo
  }
  function sourceLink(){
    const p=plans().find(item=>item.runs.some(r=>r.id&&r.id===state.task?.id))
    const card=$('.matter-advice-card')
    if(!p||!card||card.querySelector('[data-plan-source]'))return
    const link=document.createElement('button');link.type='button';link.dataset.planSource='';link.className='mmd-muted'
    const issued=p.runs.find(r=>r.id===state.task.id)
    link.textContent=`来源：${issued.title} · ${issued.manual?issued.manual+' · ':''}${issued.at} ›`
    if(issued.title!==p.title)link.title=`当前计划：${p.title}`
    link.onclick=e=>{e.stopPropagation();sourceMatter=state.returnPages?.detail==='schedules'?null:state.task.id;current=p;filter='全部';show('history')}
    card.append(link)
  }
  function paint(){
    const root=$('.schedules');if(!root)return
    root.classList.add('pl')
    const title=$('#juyiting-floating-panel-title',root.parentElement)
    if(title)title.textContent=({list:'定时任务',history:'计划详情',archive:'已删除计划'})[screen]
    const back=$('.panel-return',root.parentElement)
    if(back)back.onclick=e=>{e.stopPropagation();if(screen==='list')return go('mine');if(screen==='history'&&sourceMatter){const original=sourceMatter;sourceMatter=null;return state.task?.id===original?go('detail',{returnTo:'tasks'}):go('tasks')}show(screen==='history'&&current.deleted?'archive':'list')}
    root.innerHTML=(notice?`<p role="status">${notice}</p>`:'')+(screen==='list'?list():screen==='history'?historyView():plans().map((p,i)=>p.deleted?btn('history',esc(p.title)+' · 查看记录','',i):'').join(''))
    notice='';root.onclick=click;root.scrollTop=0
  }
  function show(s){screen=s;if(page==='schedules')paint();else go('schedules')}
  function pop(title,body,action){
    const d=document.createElement('dialog');d.className='pl pl-pop';d.setAttribute('aria-label',title)
    d.innerHTML=`<h3>${title}</h3>${body}`;document.body.append(d);d.onclose=()=>d.remove()
    d.onclick=e=>{e.stopPropagation();const b=e.target.closest('button');if(!b)return;d.close();if(b.dataset.plan==='yes')action?.();else if(b.dataset.plan!=='cancel')click(e)}
    d.onkeydown=e=>e.stopPropagation();d.showModal();return d
  }
  const confirm=(title,body,label,fn)=>pop(title,`<p>${body}</p><div class="pl-actions">${btn('cancel','取消')}${btn('yes',label,'main')}</div>`,fn)
  function editor(p,goal='',agent='',source='',mode='',inline=null){
    if(!inline&&privateLauncher.embedded)return parent.planPreview.editor(null,goal,agent,source,mode)
    const initial=p?.first|| (p?`2026-12-${p.date.match(/月(\d+)/)?.[1]}T${p.time}`:'2026-12-18T09:00')
    const frequency=mode==='once'?'仅一次':p?.period?.startsWith('每周')?'每周':p?.period?.startsWith('每月')?'每月':p?.period||(/每周/.test(goal)?'每周':/每月/.test(goal)?'每月':'每天')
    const title=p?.title||(goal===newsGoal?'每日国际新闻摘要':source==='创建事项'&&state.title||goal.slice(0,22))
    const markup=`<form><div data-fields><label>事项名称<input name="title" required maxlength="48" value="${esc(title)}"></label><label>工作要求<textarea name="goal" required rows="3">${esc(p?.goal||goal)}</textarea></label><label>承办好汉<select name="agent" required>${p?.agent||agent?'':'<option value="">请选择承办好汉</option>'}${[...new Set([p?.agent||agent,'林冲','吴用','公孙胜'])].filter(Boolean).map(a=>`<option>${esc(a)}</option>`).join('')}</select></label><label>执行频率<select name="period">${['每天','每周','每月','仅一次'].map(k=>`<option ${k===frequency?'selected':''}>${k}</option>`).join('')}</select></label><label>首次执行时间（北京时间）<input type="datetime-local" name="first" required min="2026-12-17T10:31" value="${initial}"></label><p>每次到期创建独立事项 · ${p?.price?'预计 '+p.price+' 文':'免费'}</p></div>
      <details${p?.material||p?.variable?' open':''}><summary>资料和报价（可选）</summary>
        <label>每期使用<select name="material"><option value="">仅文字要求</option><option value="weekly" ${p?.material?'selected':''}>周报素材.txt · 每期取最新版本</option></select></label>
        <label><input type="checkbox" name="variable" value="yes" ${p?.variable?'checked':''}>接受限额内的实际报价</label><small>预留不能超过你确认的每次和每月上限。资料失效时暂停。</small></details>
      <label>验收方式<select name="accept"><option value="manual">人工验收</option><option value="auto">自动验收</option></select></label>
      <p data-help></p><div class="pl-actions">${btn('cancel','取消')}<input type="submit" class="main" value="${inline?'保存修改':p?'保存修改':'确认委托'}"></div></form>`
    const d=inline?.box||pop(p?'编辑计划':'定时委托',markup)
    if(inline){
      d.innerHTML=markup
      d.querySelector('[data-plan=cancel]').onclick=inline.cancel
      d.onkeydown=e=>{e.stopPropagation();if(e.key==='Escape')inline.cancel()}
    }
    const f=d.querySelector('form'), fields=f.elements
    const accept=fields.namedItem('accept')
    if(p?.auto)accept.value='auto'
    const preview=document.createElement('p');preview.setAttribute('aria-live','polite')
    f.querySelector('.pl-actions').before(preview)
    function refresh(e){
      const eligible=!fields.material.value&&!fields.variable.checked&&!p?.price&&supportsAuto(fields.goal.value,fields.agent.value)
      if(!eligible||e&&e.target!==accept)accept.value='manual'
      accept.options[1].disabled=!eligible
      f.querySelector('[data-help]').textContent=accept.value==='auto'?'确认即授权每期自动验收此零文订阅。成果会在消息中通知你。':'待验收不影响下期。'+(eligible?'此订阅可授权自动验收。':'仅支持人工验收。')
      const first=fields.first.value
      const unavailable=fields.agent.value===p?.blockedAgent
      fields.agent.setCustomValidity(unavailable?'该好汉的技能已停用，请更换承办好汉。':'')
      if(unavailable){preview.textContent='当前技能已停用，请更换承办好汉。';return}
      if(!first||!fields.first.validity.valid){preview.textContent='请选择未来的执行时间。';return}
      const once=fields.period.value==='仅一次'
      preview.textContent=(p?.paused?'恢复后首期：':'首次执行：')+first.replace('T',' ')+(once?' · 当日有效':' · 办理中不重复派单')
    }
    f.oninput=refresh;refresh()
    f.onsubmit=e=>{e.preventDefault();e.stopPropagation();const data=Object.fromEntries(new FormData(f));if(!data.goal.trim()||!data.title.trim())return
      data.variable=!!data.variable;data.auto=data.accept==='auto'&&supportsAuto(data.goal,data.agent);delete data.accept
      const [date,time]=data.first.split('T')
      if(data.period==='每周')data.period+='日一二三四五六'[new Date(date+'T12:00').getDay()]
      if(data.period==='每月')data.period+=' '+Number(date.slice(-2))+' 日'
      Object.assign(data,{date:(date.startsWith('2026-')?'':date.slice(0,4)+'年')+date.slice(5).replace('-','月')+'日',time})
      if(inline)return inline.save(data)
      current=p||{runs:[],source};Object.assign(current,data);current.rev=(current.rev||0)+1;if(!p)plans().unshift(current);persist();d.close();filter='全部';notice=p?'修改已保存，历史事项不变。':'计划已创建。';show('history')}
  }
  function click(e){
    e.stopPropagation();const b=e.target.closest('[data-plan]');if(!b)return
    const a=b.dataset.plan,k=b.dataset.key
    if(k&&['menu','pause','history'].includes(a))current=plans()[+k]
    const p=current
    if(k&&['task','result','retry','complete'].includes(a))run=p.runs[+k]
    if(a==='task'||a==='result'){
      openListedMatter(run.id)
      if(a==='result'&&page==='detail'&&state.task?.id===run.id&&state.task.complete)go('results')
      return
    }
    if(a==='new')return editor(null)
    if(p?.price&&['grant','revoke','fund','edit','once','retry'].includes(a)){
      if(p.deleted||p.ended)return
      if(a==='grant')return feeEditor(p,g=>{
        p.grant=g;if(p.problem==='limit')delete p.problem
        notice=p.paused?'授权已更新，确认恢复后从下期开始。':'授权已更新。';persist();paint()
      })
      if(a==='revoke')return confirm('撤销费用授权？','计划同时暂停，已创建事项的费用仍按原约定处理。','撤销并暂停',()=>{p.paused=true;delete p.grant;if(p.problem==='limit')delete p.problem;persist();paint()})
      if(a==='fund'){delete p.problem;notice='示例余额已补足，计划仍暂停，不补扣。';persist();return paint()}
      return feedback('示例仅演示定时费用授权。')
    }
    if(a==='edit')return editor(p)
    if(a==='menu')return pop(esc(p.title),`<div class="pl-menu">${p.ended||p.price||blocked(p)?'':btn('once','立即执行一次')}${p.ended||p.price?'':btn('edit','编辑计划')}${btn('delete','删除','link')}${btn('cancel','取消')}</div>`)
    if(a==='delete')return confirm('删除定时任务？',`${esc(p.title)}<br>停止后续执行，已创建的事项和执行记录不受影响。`,'删除',()=>{p.deleted=true;persist();show('list')})
    if(a==='once'||a==='retry'){
      const parent=a==='retry'?run:null
      if(p.deleted||p.ended||blocked(p)||parent&&!canRedo(p,parent)){
        notice='当前无法发起，请先核对承办好汉和原事项状态。';return paint()
      }
      const open=p.runs.find(r=>r.id&&(outcome(r)===busy||context(r)?.operation&&context(r).operation.stage!=='completed'||outcome(r)===failed&&(!r.terminal||r.unresolved)))
      if(open)return confirm('上期仍在处理',`请先处理 #${esc(open.id)}，本次不会重复创建。`,'查看事项',()=>openListedMatter(open.id))
      const {title,goal,agent}=p
      const before=parent?`原期 ${esc(parent.at)} · ${esc(parent.agent)}<br>${esc(parent.title)}：${esc(parent.goal)}<br><br>`:''
      const message=`${before}当前计划 · ${esc(agent)}<br>${esc(title)}：${esc(goal)}<br><br>按当前要求新建独立事项，0 文，${acceptance(p)}。保留原记录，不改变周期或启停状态。`
      return confirm(parent?(parent.id?'重新办理本期？':'按当前计划重新发起？'):'立即执行一次？',message,'确认新建事项',()=>{
        if(parent)parent.retried=true
        const id='M'+(++serial)
        p.runs.unshift({title,goal,agent,auto:acceptance(p)==='自动验收',status:busy,manual:parent?'重新办理':'手动加跑',parentAt:parent?.parentAt||parent?.at,parentId:parent?.id,at:'12月17日 10:30',id})
        issue(p.runs[0]);persist();filter='全部';show('history')
      })
    }
    if(a==='pause'){
      if(p.paused&&blockedFee(p))return feedback(blockedFee(p))
      if(blocked(p)&&p.paused){notice='好汉的技能已停用，请先编辑计划更换承办好汉。';return paint()}
      p.paused=!p.paused;p.rev=(p.rev||0)+1;persist();return paint()
    }
    if(a==='filter'){filter=k;return paint()}
    if(a==='complete'){deliver(run,run.auto===true&&supportsAuto(run.goal,run.agent));notice=outcome(run)===success?'已自动验收，成果可在消息中查看。':'成果待你验收，不影响下一期。';persist();filter='全部';return paint()}
    if(a==='history')filter='全部'
    show(a)
  }
  function createFromCard(c){
    const list=plans()
    if(list.some(p=>p.cardKey===c.key))return true
    list.unshift({...c.draft,source:c.taskId?'事项议事':'密议',originTask:c.taskId,cardKey:c.key,runs:[]})
    if(persist())return true
    list.shift();return false
  }
  function viewCardPlan(key){
    const plan=plans().find(p=>p.cardKey===key)
    if(!plan)return feedback('找不到该计划，请在定时任务中核对。')
    current=plan;filter='全部';sourceMatter=null;show('history')
  }
  const planHost=()=>privateLauncher.embedded&&parent.planPreview||planPreview
  const card={
    send(ctx,text){
      const task=page==='chat'?ctx.task:null
      if((page==='chat'?!writable(ctx):collaboration.bound)||!text||/[?？]$/.test(text))return false
      const respond=(reply,card)=>{
        if(!task){ctx.topicId||='demo-topic-'+(++serial);ctx.inboxAt=Date.now()}
        ctx.messages.push({role:'USER',text,files:[]},{role:'AGENT',text:reply,card,files:[]})
        ctx.chatDraft='';persist();renderChat();return true
      }
      const drafts=ctx.messages.filter(m=>m.card?.kind==='commission'&&m.card.status==='draft').map(m=>m.card)
      const match=text.match(/^(?:请)?(以后|今后)?(?:都)?(?:改成|改到|改为|调整为)(?:每天)?(?:早上|上午)?([01]?\d|2[0-3]|[八九])(?:点|:([0-5]\d))[。！]?$/)
      const timeValue=match&&(({八:'08',九:'09'}[match[2]]||match[2].padStart(2,'0'))+':'+(match[3]||'00'))
      const source=sourcePlan(task?.id)
      if(source&&match){
        if(!match[1])return respond('你想改本次事项，还是调整以后每期的时间？')
        if(source.deleted||source.ended||source.period!=='每天')return respond('请在「我的 → 定时任务」核对原计划，本次事项不变。')
        if(source.time===timeValue)return respond('原计划已经是这个时间，无需修改。')
        if(source.price||source.auto)return respond('调整时间需重新核对授权，请在计划详情中处理。')
        for(const m of ctx.messages)if(m.card?.status==='source'&&!m.card.result)m.card.result='已更新'
        return respond('从下次执行开始生效，本次事项不变。',{kind:'commission',taskId:task.id,status:'source',rev:source.rev||0,time:timeValue,from:source.time,title:source.title})
      }
      if(match&&drafts.length>1)return respond('有多份委托待确认，请在要调整的卡片上点「修改」。')
      const previous=match&&drafts[0],change=!!previous
      const separate=/^(另建|另外新建)/.test(text)
      const repeat=task&&/^(以后|今后)都?按(照)?这次的要求(办理|执行)[。！]?$/.test(text)
      if(!change&&!repeat&&!/^(请|帮我|请帮我|另外，?|另建|另外新建)?(以后|今后)?(每天|每周|每月|定时)/.test(text))return false
      if(!change&&task){
        if(task.files?.length||!task.description)return respond('本次材料不能自动用到下一期。以后每次从哪里获取最新资料？请先说明固定来源，或提供不依赖附件的要求。')
        if(!separate&&(source||plans().some(p=>p.originTask===task.id&&!p.deleted&&!p.ended)))return respond('已有相关计划。请在「我的 → 定时任务」调整，或明确说「另建每天…」。')
      }
      const news=/^(请|帮我|请帮我)?每天(早上|上午)?(9点|09:00)(帮我)?整理国际新闻[。！]?$/.test(text)
      const c={kind:'commission',key:crypto.randomUUID(),status:'draft',taskId:task?.id,separate:previous?.separate||separate}
      if(change){
        const time=timeValue
        c.needsEdit=previous.needsEdit&&!text.includes('每天')
        c.draft={...previous.draft,time,first:previous.draft.first.slice(0,11)+time,auto:false}
        if(text.includes('每天'))c.draft.period='每天'
      }else{
        const t=text.match(/(?:早上|上午|每天)([01]?\d|2[0-3])(?:点|:([0-5]\d))/)
        const time=t?t[1].padStart(2,'0')+':'+(t[2]||'00'):'09:00'
        c.draft={title:task?task.title:news?'每日国际新闻摘要':text.slice(0,22),agent:ctx.agent.name,goal:task?task.description:news?newsGoal:text,period:text.includes('每周')?'每周':text.includes('每月')?'每月':text.includes('每天')?'每天':'仅一次',first:'2026-12-18T'+time,date:'12月18日',time,auto:false}
        c.needsEdit=!t||c.draft.period!=='每天'
      }
      if(!task&&text==='每天早上9点跟踪产品动态')Object.assign(c.draft,{title:'产品动态简报',goal:paidGoal,price:1})
      if(change)delete c.draft.grant
      if(previous)previous.status='replaced'
      return respond(change?'时间已调整，请确认新的安排。':c.needsEdit?'请补充执行安排，再确认委托。':task?'已按本次要求整理好后续安排。':'我整理好了委托内容，请确认。',c)
    },
    mount(box,ctx,c){
      const p=c.draft
      box.classList.add('pl','pl-chat')
      const inScope=()=>c.taskId?page==='chat'&&ctx.task?.id===c.taskId&&writable(ctx):page==='private'
      const active=()=>inScope()&&conversation()===ctx&&box.isConnected&&c.status==='draft'
      const action=(k,label,style='')=>`<button type="button" data-card-action="${k}" class="${style}">${label}</button>`
      if(c.status==='source'){
        const source=sourcePlan(c.taskId)
        const valid=()=>inScope()&&source&&!source.deleted&&!source.ended&&!source.price&&!source.auto&&(source.rev||0)===c.rev&&source.time===c.from&&source.title===c.title&&source.period==='每天'
        const drawChange=()=>{
          const result=c.result||(!valid()?'安排已变化':'')
          box.dataset.status=result?'closed':'draft'
          box.innerHTML=`<div class="pl-head"><strong>${esc(c.title)}</strong><small>${result||'调整时间'}</small></div>
            <div class="pl-shift"><span>每天 ${esc(c.from)}</span><span aria-hidden="true">→</span><strong>${esc(c.time)}</strong></div>
            <p>北京时间 · ${source?.paused?'仍保持暂停，恢复后生效':'只调整后续执行'}</p>
            <div class="pl-actions">${!result?action('cancel','取消')+action('source','确认修改','main'):c.result==='已修改'&&source?action('view','查看计划','link'):''}</div>`
        }
        drawChange()
        box.onclick=e=>{
          e.stopPropagation();const k=e.target.closest('[data-card-action]')?.dataset.cardAction
          if(k==='view'&&c.result==='已修改'&&source){current=source;filter='全部';return show('history')}
          if(!['cancel','source'].includes(k)||c.result||!valid()||!box.isConnected)return
          const old={...source}
          c.result=k==='source'?'已修改':'已取消'
          if(k==='source'){
            source.time=c.time;source.rev=c.rev+1
            if(source.first)source.first=source.first.slice(0,11)+c.time
          }
          if(!persist()){Object.assign(source,old);source.rev=c.rev;delete c.result;return feedback('未保存，请重试。')}
          drawChange()
        }
        return
      }
      function draw(){
        box.onkeydown=null
        const draft=c.status==='draft'&&inScope(),done=c.status==='confirmed'
        const label=done?'已确认委托':draft?'待确认':c.status==='replaced'?'已更新':c.status==='cancelled'?'已取消':'只读'
        box.dataset.status=c.status
        box.classList.toggle('pl-priced',!!p.price)
        box.innerHTML=`<div class="pl-head"><strong>${esc(p.title)}</strong><small>${label}</small></div>
          ${draft?p.price?`<details><summary>查看办理要求</summary><p>${esc(p.goal)}</p></details>`:`<p>${esc(p.goal)}</p>`:''}
          ${draft&&p.price&&!c.needsEdit?`<dl><dt>${esc(p.agent)} · ${esc(p.period)}</dt><dd>${esc(p.time)} 北京时间</dd><dt>首次执行</dt><dd>${esc(p.first.slice(0,10))}</dd><dt>预计 ${p.price} 文/次</dt><dd>人工验收</dd></dl>`:`<dl><dt>承办好汉</dt><dd>${esc(p.agent)}</dd><dt>执行时间</dt><dd>${c.needsEdit?'待补充':when(p)}</dd>
          ${draft?`${c.needsEdit?'':`<dt>首次执行</dt><dd>${esc(p.first.replace('T',' '))} 北京时间</dd>`}<dt>验收方式</dt><dd>${acceptance(p)}</dd><dt>${p.price?'预计费用':'每次费用'}</dt><dd>${p.price?`${p.price} 文/次`:'免费'}</dd>`:''}</dl>`}
          ${draft&&p.price?`<div class="pl-bill"><p>${p.grant?limits(p.grant):p.period==='每天'?'按 30 天估算约 '+p.price*30+' 文':'按实际执行次数计费。'}</p>${p.grant?action('fee','修改授权','link'):''}<small>仅演示，不扣费</small></div>`:''}
          ${draft&&c.taskId?`<p class="pl-impact">${c.separate?'另建计划，原计划继续运行':'新建计划，不改变本次事项'}</p>`:''}
          ${draft&&p.auto?'<p>确认后，每期成果将自动验收。</p>':''}
          <div class="pl-actions">${draft?action('cancel','取消')+action('edit',c.needsEdit?'补充安排':'修改',c.needsEdit?'main':'')+(c.needsEdit?'':p.price&&!p.grant?action('fee','设置费用授权','main'):action('confirm',p.price?'授权并委托':'确认委托','main')):done?action('view','查看计划','link'):''}</div>`
      }
      box.onclick=e=>{
        e.stopPropagation()
        const k=e.target.closest('[data-card-action]')?.dataset.cardAction
        if(k==='view'&&c.status==='confirmed'){
          if(privateLauncher.embedded&&parent.planPreview)parent.privateLauncher.reveal(false)
          return planHost().viewCardPlan(c.key)
        }
        if(!active()||!k)return
        if(k==='fee'&&p.price)return feeEditor(p,g=>{if(active()){p.grant=g;persist();draw();box.scrollIntoView({block:'end'})}})
        if(k==='edit'){
          editor(p,'','','','',{box,cancel:draw,save:data=>{
            if(!active())return
            Object.assign(p,data);delete p.grant;c.needsEdit=false;persist();draw();box.scrollIntoView({block:'nearest'})
          }})
          box.scrollIntoView({block:'start'});return
        }
        if(k==='confirm'&&!c.needsEdit&&(!p.price||p.grant)){
          c.status='confirmed'
          if(!planHost().createFromCard(c)){c.status='draft';return feedback('未保存，请重试。')}
        }else if(k==='cancel')c.status='cancelled'
        persist();draw()
      }
      draw()
    }
  }
  let demoShown=false
  function mount(){
    if(!demoShown&&page==='chat'&&state.commissionDemo===demo&&ctxIsDemo()){
      demoShown=true
      if(!state.chatDraft&&state.messages.length===1)card.send(state,demo==='future'?'以后改成每天早上8点':'以后每天早上9点都按这次的要求办理')
    }
    function ctxIsDemo(){return demo==='future'?state.task?.id==='S107':demo==='input'?state.task?.id==='D102':demo==='matter'&&state.task?.id==='D101'}
    if(!demoShown&&page==='private'&&!privateLauncher.embedded&&['news','paid'].includes(demo)){
      demoShown=true
      const ctx=conversation()
      if(ctx.agent&&!ctx.chatDraft&&!ctx.messages.some(m=>m.card))card.send(ctx,demo==='paid'?'每天早上9点跟踪产品动态':'每天早上9点帮我整理国际新闻')
    }
    if(page==='schedules'){
      ensureMatterLibrary();plans().forEach(p=>p.runs.forEach(issue))
      if(!current&&new URLSearchParams(location.search).get('records')==='1'&&plans().length){current=plans()[0];screen='history'}
      paint();return
    }
    if(page==='messages'){sourceMatter=null;screen='list';ensureMatterLibrary();messageUpdates();return}
    if(page==='detail'){sourceLink();return}
    if(['chat','results'].includes(page))return
    sourceMatter=null;screen='list'
    if(page==='create'){
      const input=$('[name=taskDescription]');if(!input)return
      const el=document.createElement('div');el.className='pl pl-short'
      el.innerHTML='<span>执行时间</span><strong>立即</strong>'+btn('once','指定时间','link')+btn('repeat','周期执行','link')
      input.closest('label').after(el)
      el.onclick=e=>{
        const action=e.target.closest('button')?.dataset.plan;if(!action)return
        e.stopPropagation()
        if(state.draftFiles?.length)return feedback('临时附件无法在以后读取，请先提供长期可访问的资料。')
        editor(null,input.value,state.selectedAgent?.name,'创建事项',action)
      }
    }
  }
  function messageUpdates(){
    const root=$('.all-messages .overview-section');if(!root)return
    const intro=$('.all-messages .hall-overview > p')
    if(intro)intro.textContent='在这里查看待办和委托动态。打开消息不会自动验收。'
    const seen=new Set([...root.querySelectorAll('[data-message-matter]')].map(el=>el.dataset.messageMatter))
    const updates=[]
    for(const p of plans()){
      for(const r of p.runs){
        const status=outcome(r)
        if(r.id&&seen.has(r.id)||!r.id&&(!blocked(p)||p.deleted)||![success,failed,review].includes(status))continue
        if(status===success&&updates.some(x=>x.p===p&&x.status===success))continue
        updates.push({p,r,status})
      }
    }
    if(!updates.length)return
    const section=document.createElement('section');section.className='overview-section'
    section.innerHTML='<div class="overview-list-heading"><h3>委托动态</h3></div>'+updates.map(({r,status},i)=>{
      const action=status===success?'查看成果':r.id?'查看事项':'查看计划'
      const message=status===failed?r.reason:status===review?'成果待验收，不影响下期。':r.auto?'已自动验收，成果可查看。':'已完成，成果可查看。'
      return `<article class="overview-item"><div class="overview-item-copy"><strong>${esc(r.title)}</strong><p>${esc(r.agent)} · ${esc(r.at)}</p><p>${esc(message)}</p></div><button type="button" data-update="${i}">${action}</button></article>`
    }).join('')
    section.onclick=e=>{
      const b=e.target.closest('[data-update]');if(!b)return;e.stopPropagation()
      const {p,r,status}=updates[+b.dataset.update]
      if(!r.id){current=p;filter='全部';return show('history')}
      openListedMatter(r.id)
      if(status===success&&page==='detail'&&state.task?.id===r.id)go('results')
    }
    root.after(section);scoped(section,'data-v-f49dcdd7');scoped(section,'data-v-d13db084')
  }
  return {mount,editor,initialize,card,createFromCard,viewCardPlan}
})()
