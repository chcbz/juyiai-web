/* Recommendation R1: offline examples only; never calls a model or dispatches a task. */
(() => {
  const params = new URLSearchParams(location.search);
  if (params.get('scenario') !== 'assignee-recommendation') return;
  document.body.classList.add('model-recommendation-page');
  let stage = 'READY', alternatives = null, showAll = false;
  let removed = params.get('selectionLost') === '1' ? '吴用' : '';
  let manual = removed;
  const labels = { LOADING:'推荐中', READY:'推荐完成', UNAVAILABLE:'推荐暂不可用', LEXICAL_ONLY:'部分推荐依据暂不可用，仍可查看候选并手动选择。', NO_MATCH:'暂无合适推荐', NO_CANDIDATES:'暂无可承办候选', ERROR:'推荐暂不可用', STALE:'推荐已过期' };
  if (labels[params.get('recommendationState')]) stage = params.get('recommendationState');
  let nextFailure = params.get('pageFailure'), pageError = '';
  const mixed = params.get('mixedAvailability') === '1';
  let partial = params.get('partialPicker') === '1' && (stage === 'LOADING' || stage === 'ERROR');
  // Local fixtures only. One visible candidate set, one intent; retry preserves its identity.
  let budget = null, sequence = 0, rejectOnce = params.get('confirmState') === 'QUOTE_UNAVAILABLE';
  let notReadyOnce = params.get('confirmState') === 'NOT_READY', unavailable = '';
  let changeOnce = params.get('confirmState') === 'TASK_CHANGED', waitingForDetail = false;
  function readNewVersion() {
    waitingForDetail=false;
    state.task.description='请核对更新后的活动通知和报名时间';
    render();
  }
  function estimate(name, retry = false) {
    const intent = retry ? budget : {name, key:`demo-key-${++sequence}`, requestId:`demo-request-${sequence}`};
    budget = intent;
    intent.status = 'LOADING';
    setTimeout(() => {
      if (budget !== intent || page !== 'detail') return;
      if (sequence===2 && params.get('budgetState')==='STALE') {
        state.task.description='请核对更新后的活动通知和报名时间';
        requirement=null; manual=''; alternatives=null; stage='STALE';
        intent.status='STALE';
        return renderResponse();
      }
      intent.status = params.get('budgetState') === 'INACCESSIBLE' ? 'INACCESSIBLE' :
        sequence === 1 && params.get('budgetState') === 'CHECK_CANDIDATES' ? 'CHECK_CANDIDATES' :
        !retry && params.get('budgetState') === 'ERROR' ? 'ERROR' :
        params.get('budgetState') === 'UNAVAILABLE' ? 'UNAVAILABLE' : 'AVAILABLE';
      renderResponse();
    }, 350);
  }
  // A simulated server reply must not tear down the active edit dialog.
  function renderResponse() {
    const editor=document.querySelector('dialog.matter-requirement-dialog[open]');
    if(!editor) return render();
    editor.addEventListener('close',render,{once:true});
  }
  const originalRender = render;
  render = function () {
    if (page !== 'detail') { budget = null; manual = ''; alternatives = null; }
    originalRender();
  };
  // The roster selects a person, it does not confirm or reserve the quote.
  const baseRoster = renderAgents;
  renderAgents = function () {
    baseRoster();
    const action = document.querySelector('.point-and-deliberate');
    if (!action) return;
    const name = ['林冲','吴用'].find(n => state.selectedAgent?.name?.includes(n));
    action.textContent = '查看事项预算'; action.dataset.action = 'review-budget';
    action.disabled = !!sending || !name || stage === 'NO_CANDIDATES' || params.get('fundedHistory') === 'true';
    action.dataset.reviewCandidate = name || '';
  };
  let sending = null;
  let requirement, refreshTimer, newEvidence = false;
  document.addEventListener('requirement-conflict',()=>{
    budget=null;waitingForDetail=true;stage='STALE';
    renderResponse();
  });
  if (params.get('teamVersion') === 'newer') window.addEventListener('online', () => {
    if (page !== 'detail' || sending || waitingForDetail) return;
    state.task.conflictSeen = true;
    document.dispatchEvent(new Event('requirement-conflict'));
  }, { once: true });
  function startRecommendation(next) {
    clearTimeout(refreshTimer);
    const previous = budget;
    stage='LOADING';
    refreshTimer=setTimeout(()=>{
      if(page!=='detail'||stage!=='LOADING')return;
      stage=labels[next] ? next : 'READY';
      if (['READY','LEXICAL_ONLY','NO_MATCH'].includes(stage)) unavailable='';
      if (stage==='READY' && params.get('recoverEvidence')==='1') newEvidence=true;
      if(previous===budget && budget?.status==='CHECK_CANDIDATES' && ['READY','LEXICAL_ONLY','NO_MATCH'].includes(stage)) budget.status='RECHECKED';
      renderResponse();
      if (budget?.status==='RECHECKED') document.querySelector('[data-budget-renew]')?.focus();
    },900);
  }
  const previous = renderDetail;
  renderDetail = function () {
    previous();
    document.body.classList.add('model-recommendation-page');
    const card = document.querySelector('.matter-advice-card'); if (!card) return;
    if (params.get('fundedHistory') === 'true') {
      const materials = document.querySelector('.task-material-links');
      materials?.querySelectorAll('.matter-edit-button').forEach(button => button.remove());
      const hint = materials?.querySelector('.mmd-muted'); if (hint) hint.textContent = '历史资料与成果仅供查阅，不再修改需求或追加执行。';
      card.innerHTML = '<div class="matter-advice-heading"><span>历史资金榜</span><strong>仅供查阅</strong></div><h3>原资金榜事项</h3><p>旧资金榜已停止创建、领令、恢复、退款和结算操作；历史记录仍可查阅。</p><p>原请求结果未知时，不会自动重发，不会按新规则补价执行。</p><button type="button" data-history-settlement>查看历史结算示例</button><p data-history-receipt hidden>原始历史结算：总额100文，成本3文，平台费2文，好汉所得95文。仅为离线示例。</p>';
      return;
    }
    const {title,description,files,confirmedScope} = state.task;
    if (sending) {
      const unknown = sending.status === 'UNKNOWN';
      document.querySelectorAll('.task-material-links .matter-edit-button').forEach(b => b.remove());
      card.innerHTML = `<div class="matter-advice-heading"><span>事项进展</span><strong>${unknown?'发送结果待确认':'正在准备会话'}</strong></div>
        <h3>${esc(title)}</h3><dl><div><dt>承办人</dt><dd>${esc(sending.name)}</dd></div></dl>
        <section class="matter-send-status ${sending.status.toLowerCase()}" aria-label="需求发送状态">
          <p role="status">${unknown?'发送结果暂未确认，请先查询，避免重复提交。':'正在准备议事…需求已保存，无需重复提交。'}</p>
          <button type="button" data-model-check>查询发送结果</button>${unknown?'<button type="button" data-model-resume>继续原请求</button><p>继续原请求将沿用原提交信息恢复，不创建新的需求。</p>':''}
        </section><p class="draft-hint">离线演示：仅核对原请求，不执行、不预占、不扣费。</p>`;
      return;
    }
    if (waitingForDetail) {
      budget=null;
      document.querySelector('.task-material-links')?.remove();
      const loading=stage==='LOADING';
      card.innerHTML=`<div class="matter-advice-heading"><span>事项进展</span><strong>待承办</strong></div>
        <section class="model-recommendation-demo" aria-live="polite">
          <div class="model-recommendation-status" role="status">${loading?'正在更新事项…':state.task.conflictSeen?'事项已变化，请重新推荐。':'事项已变化，未能读取最新内容。'}</div>
          ${loading?'':'<button type="button" class="matter-recommend-again" data-model-retry>重新推荐</button>'}
        </section>
        <div class="matter-primary-actions"><button type="button" class="matter-primary-action" data-model-confirm disabled>确认承办</button></div>`;
      return;
    }
    const current = JSON.stringify([title,description,files,confirmedScope]);
    if (requirement && requirement !== current) {
      manual=''; alternatives=null; budget=null; unavailable='';
      startRecommendation('READY');
    }
    requirement=current;
    if (!['LOADING','ERROR','STALE'].includes(stage)) {partial=false;pageError='';}
    const paired = params.get('pairedEvidence') === '1';
    const common = '检索命中以下能力，尚未核实本事项的可执行性。';
    const candidates = stage === 'NO_CANDIDATES' || pageError === 'reset' ? [] : [
      {name:'林冲',mine:true,status:'在线',skills:['资料核对','识图','统计整理'],reason:paired?common:'已登记资料核对、识图与统计整理能力。',price:'13文'},
      {name:'吴用',mine:false,status:'离线',price:'1文',skills:['资料核对'],reason:paired?common:newEvidence?'已登记资料核对能力。':''}
    ].filter(a => a.name !== removed && (!partial || (mixed ? a.mine : !a.mine)));
    if (mixed && ['NO_MATCH','ERROR','LOADING','STALE'].includes(stage)) {
      unavailable = '林冲';
      for (const a of candidates) if (!a.mine) a.status = '在线';
    }
    for (const a of candidates) if (a.name === unavailable) a.status='暂不能接单';
    const setKey = JSON.stringify(candidates.map(a => a.name).sort());
    if (!candidates.length) budget = null;
    else if (setKey !== budget?.name && !(partial && stage === 'LOADING' && alternatives === null && !manual)) estimate(setKey);
    const ready = budget?.status === 'AVAILABLE';
    const incapable = a => !(params.get('recoverOnRenew') === '1' && sequence > 1) && params.get('budgetReason') === 'CAPABILITY_MISMATCH' && (params.get('allUnavailable') === 'true' || a.mine);
    const eligible = a => ready && !incapable(a) && a.name !== unavailable;
    const hasMatches = stage === 'READY' || stage === 'LEXICAL_ONLY';
    const selectedAgent = manual ? candidates.find(a => a.name === manual) : hasMatches && candidates.find(a => a.reason && eligible(a));
    const selected = selectedAgent?.name;
    const expanded = alternatives ?? (!selected && stage !== 'LOADING');
    const quote = a => incapable(a) ? '暂不能承办此事项' : `本次固定报价 ${a.price}`;
    const needsCheck = budget?.status === 'CHECK_CANDIDATES';
    const batch = {STALE:'事项已变化，请重新取价', CHECK_CANDIDATES:'暂时无法报价，请重新推荐', RECHECKED:'已核对承办人，请重新取价', INACCESSIBLE:'当前不可取价，请核对访问权限', LOADING:'正在获取报价…', ERROR:'未能获取报价', REJECTED:'原报价已失效', UNAVAILABLE:'暂无法报价'}[budget?.status];
    const noPrice = budget?.status === 'UNAVAILABLE' || (ready && candidates.every(incapable));
    const noneEligible = ready && !selected && noPrice;
    const matches = candidates.filter(a => a.reason);
    const unpricedMatches = ready && hasMatches && matches.length > 0 && matches.every(incapable);
    const price = batch || (noneEligible ? '当前候选人均暂不能承办' : selected ? quote(selectedAgent) : unpricedMatches && !manual ? '匹配人选暂无报价' : '');
    const action = budget?.status === 'ERROR' ? '<button type="button" data-budget-retry>重试报价</button>' :
      ['STALE','RECHECKED','REJECTED','UNAVAILABLE','AVAILABLE'].includes(budget?.status) ? '<button type="button" data-budget-renew>重新取价</button>' : '';
    const prompt = pageError==='reset' ? '待核实' : !candidates.length ? '暂无可选承办人' : manual ? '请重新选择承办人' : stage === 'UNAVAILABLE' ? '暂不能推荐，可手选' : stage === 'NO_MATCH' ? '暂无推荐，可手选' : stage === 'LOADING' ? '正在推荐…' : noPrice ? '暂无可用报价' : '请选择承办人';
    const sharedChange = stage === 'STALE' && budget?.status === 'STALE';
    const refresh = (sharedChange || ['NO_MATCH','NO_CANDIDATES','UNAVAILABLE'].includes(stage) || ((unavailable || needsCheck || noPrice || unpricedMatches || (selectedAgent && !selectedAgent.reason)) && stage === 'READY')) ? '<button type="button" class="matter-recommend-again" data-model-retry>重新推荐</button>' : '';
    const reason = a => hasMatches && a.reason ? `<small>${a.reason}</small>` : '';
    const commonReason = hasMatches && selectedAgent?.reason && candidates.length > 1 && candidates.every(a => a.reason === selectedAgent.reason);
    const skills = hasMatches && selectedAgent?.reason ? selectedAgent.skills : [];
    const same = title === description, editable = canEditMatterRequirement();
    const edits = `<span class="matter-short-edits">${button('改标题','complete-edit-requirement','class="matter-edit-button" data-field="title"')}${button('改描述','complete-edit-requirement','class="matter-edit-button" data-field="description"')}</span>`;
    const visible = ['NO_MATCH','ERROR','LOADING','STALE'].includes(stage) && selectedAgent?.name !== unavailable ? candidates.filter(a => a.name !== unavailable) : candidates;
    const canFold = (partial || visible.length > 0) && visible.length < candidates.length;
    const list = canFold && !showAll ? visible : candidates;
    const shared = stage === 'NO_MATCH' && !selected && candidates.length > 1;
    card.innerHTML = `<div class="matter-advice-heading"><span>事项进展</span><strong>待承办</strong></div>
      <div class="matter-edit-row${same?' matter-short-request':''}"><h3>${esc(title)}</h3>${editable?(same?edits:matterEditButton('title','修改事项标题')):''}</div>
      ${same?'':`<div class="matter-edit-row matter-description-row"><p class="matter-request">${esc(description)}</p>${editable?matterEditButton('description','修改需求描述'):''}</div>`}
      <dl><div><dt>${selected?(manual?'已选承办':'默认推荐'):'承办人'}</dt><dd aria-live="polite">${selected || prompt}${refresh}</dd></div>
      ${selectedAgent?`<div><dt>所属用户 / 当前状态</dt><dd>${selectedAgent.mine?'我的':'外部'} · ${selectedAgent.status}</dd></div>`:''}
      ${!expanded && skills.length?`<div class="matter-selected-evidence"><dt>匹配能力</dt><dd>${skills[0]}${skills.length>1?` 等 ${skills.length} 项`:''}</dd></div>`:''}
      <div><dt>资料 / 成果</dt><dd data-model-resources>${state.task.files.length} 份资料 · 0 份成果引用</dd></div></dl>
      ${selectedAgent?(stage==='NO_MATCH'?'<small>未检索到该候选的相关能力依据。</small>':reason(selectedAgent)):''}
      ${editable?button('确认交付范围','complete-edit-requirement','data-field="scope" class="matter-edit-button matter-scope-trigger"')+'<p class="mmd-muted" role="status" data-scope-notice hidden></p>':''}
      ${price?`<div class="matter-quote" role="status" data-budget-state="${budget.status}"><span>${price}${selected===unavailable?'<small>本次未预占费用</small>':selected && eligible(selectedAgent)?'<small>确认承办时预占，验收后扣除</small>':''}</span>${action}</div>`:''}
      ${!sharedChange && ['LOADING','ERROR','STALE','LEXICAL_ONLY'].includes(stage)?`<section class="model-recommendation-demo" aria-live="polite"><div class="model-recommendation-status" role="status">${stage==='LOADING'?'<span class="model-recommendation-spinner" aria-hidden="true"></span>':''}<strong>${stage==='LOADING'?'正在为你挑选合适的好汉…':stage==='ERROR'?(candidates.length?'智能推荐暂不可用，可重试或手动选择承办。':'智能推荐暂不可用。'):labels[stage]}</strong></div>${stage==='LOADING'?(candidates.length?'<p class="model-recommendation-hint">推荐期间仍可手动选择承办人。</p>':''):'<button type="button" class="matter-recommend-again" data-model-retry>重新推荐</button>'}</section>`:''}
      ${pageError==='reset'?'<div role="alert"><button type="button" class="matter-more-candidates" data-model-reload>候选暂不可用，重新加载</button></div>':''}
      ${candidates.length?`<button type="button" data-model-alternatives aria-expanded="${expanded}">${expanded?'收起候选列表':selected?'更换承办人':'选择承办人'}</button>
      ${expanded?`<div class="matter-roster-summary">${shared?'<small class="matter-common-reason">暂无匹配的能力信息。</small>':''}${canFold?`<button type="button" data-model-show-all aria-expanded="${showAll}">${showAll?'收起暂不能接单者':partial?`查看暂不能接单的 ${candidates.length-visible.length} 人`:`查看全部 ${candidates.length} 人`}</button>`:''}</div><div class="model-manual-options">${list.map(a=>`<button type="button" data-model-candidate="${a.name}" aria-pressed="${selected===a.name}"><span class="model-candidate-avatar" aria-hidden="true">${a.name.slice(0,1)}</span><span><strong>${a.name}</strong><small>${a.mine?'我的':'外部'} · ${a.status}</small>${hasMatches && a.reason?a.skills.map(label=>`<small>${label}</small>`).join(''):''}${commonReason?'':reason(a)}${ready && !noneEligible?`<small>${quote(a)}</small>`:''}</span><span aria-hidden="true">${selected===a.name?'✓':''}</span></button>`).join('')}</div>${partial?`<button type="button" class="matter-more-candidates" data-model-more aria-live="polite">${pageError?'加载失败，重试':'加载更多候选'}</button>`:''}`:''}
      <div class="matter-primary-actions"><button type="button" class="matter-primary-action" data-model-confirm ${stage==='LOADING' || !selected || !eligible(selectedAgent)?'disabled':''}>${noPrice || selected===unavailable?'暂不能确认承办':selected?`确认由${selected}承办`:'请选择承办人'}</button></div>`:''}
      <p class="draft-hint">离线演示：人物、能力和报价均为合成示例，不执行、不预占、不扣费。</p><details><summary>切换演示状态</summary><div class="model-state-options">${removed?'<button type="button" data-model-return>恢复原名单</button>':manual?'<button type="button" data-model-remove>手选人退出</button>':''}${Object.entries(labels).map(([key,label])=>`<button type="button" data-recommendation-stage="${key}" aria-pressed="${key===stage}">${label}</button>`).join('')}</div></details>`;
  };
  document.addEventListener('click', e => {
    const b=e.target.closest('button'); if(!b)return;
    if (b.dataset.action === 'review-budget') {
      e.preventDefault(); e.stopImmediatePropagation();
      if (!b.disabled && b.dataset.reviewCandidate) { manual = b.dataset.reviewCandidate; alternatives = false; go('detail'); }
      return;
    }
    if(b.hasAttribute('data-history-settlement')){e.preventDefault();e.stopImmediatePropagation();document.querySelector('[data-history-receipt]').hidden=false;return;}
    // These offline controls are handled here, not by the generic page fallback.
    if(b.closest('.matter-advice-card') && [...b.attributes].some(a=>/^data-(model-|budget-|recommendation-stage)/.test(a.name))) e.stopPropagation();
    if(b.hasAttribute('data-model-remove')){removed=manual;alternatives=null;render();}
    if(b.hasAttribute('data-model-return')){removed='';alternatives=null;render();}
    if(b.dataset.recommendationStage){stage=b.dataset.recommendationStage;alternatives=null;render();}
    if(b.hasAttribute('data-model-alternatives')){alternatives=b.getAttribute('aria-expanded')!=='true';render();document.querySelector('[data-model-alternatives]')?.focus();}
    if(b.hasAttribute('data-model-more')){
      pageError=nextFailure;nextFailure='';
      if(!pageError) partial=false;
      render();
      document.querySelector(pageError==='reset'?'[data-model-reload]':pageError?'[data-model-more]':'[data-model-candidate]')?.focus();
    }
    if(b.hasAttribute('data-model-reload')){pageError='';render();document.querySelector('[data-model-candidate]')?.focus();}
    if(b.hasAttribute('data-model-show-all')){showAll=!showAll;render();document.querySelector('[data-model-show-all]')?.focus();}
    if(b.dataset.modelCandidate){manual=b.dataset.modelCandidate;alternatives=false;render();document.querySelector('[data-model-alternatives]')?.focus();}
    if(b.hasAttribute('data-model-retry')){
      if(waitingForDetail){
        stage='LOADING';render();
        setTimeout(()=>{if(waitingForDetail && page==='detail')readNewVersion();},900);return;
      }
      if(manual) alternatives=true;
      startRecommendation(params.get('retryState'));render();
    }
    if(b.hasAttribute('data-budget-retry') && budget?.status==='ERROR'){estimate(budget.name,true);render();}
    if(b.hasAttribute('data-budget-renew') && budget){estimate(budget.name);render();}
    if(b.hasAttribute('data-model-confirm') && budget?.status==='AVAILABLE' && params.get('confirmState')==='UNKNOWN'){
      sending={status:'UNKNOWN',name:manual || '林冲'};
      render();document.querySelector('[data-model-check]')?.focus();return;
    }
    if(sending && (b.hasAttribute('data-model-check') || b.hasAttribute('data-model-resume'))){
      sending.status='PREPARING';render();document.querySelector('[data-model-check]')?.focus();return;
    }
    if(b.hasAttribute('data-model-confirm') && budget?.status==='AVAILABLE' && notReadyOnce){
      notReadyOnce=false; unavailable=manual || '林冲'; manual=unavailable; render();
      document.querySelector('[data-model-retry]')?.focus();
      return;
    }
    if(b.hasAttribute('data-model-confirm') && budget?.status==='AVAILABLE' && changeOnce){
      changeOnce=false;
      if(params.get('detailLag')==='1') {waitingForDetail=true;stage='STALE';render();document.querySelector('[data-model-retry]')?.focus();return;}
      else readNewVersion();
      feedback('事项已变化，请核对后再确认。');return;
    }
    if(b.hasAttribute('data-model-confirm') && budget?.status==='AVAILABLE' && rejectOnce){
      rejectOnce=false; budget.status='REJECTED'; if(!manual)alternatives=null; render();
      document.querySelector('[data-budget-renew]')?.focus(); return;
    }
    if(b.hasAttribute('data-model-confirm') && budget?.status==='AVAILABLE')feedback(params.get('funds') === 'insufficient' ? '可用文余额不足，无法确认承办；本次未预占费用。' : '离线演示：仅确认选择，未发送真实任务。');
  }, true);
  state.task=params.get('shortRequest')==='1'?{title:'帮我核对活动通知',description:'帮我核对活动通知',files:[],complete:false}:{title:'统计一下成绩',description:'请根据上传的成绩图片整理统计。',files:[],complete:false};
  state.agent=null; render();
})();
