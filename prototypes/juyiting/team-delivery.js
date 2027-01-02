'use strict'
// Runs after the deferred, shared workbench scripts. All scenarios below use local fixtures only.
document.addEventListener('DOMContentLoaded', () => {
  if (selectedScenario !== 'ready' || privateLauncher.embedded) return
  const params = new URLSearchParams(location.search)
  const templates = {
    campaign: ['新品推广文字包', '写一条社群预告和一份 30 秒竖屏视频分镜，口径统一，不发布。'],
    trio: ['新品推广文字包与常见问题', '写社群预告、30 秒竖屏视频分镜和常见问题答复，口径统一，不发布。'],
    notice: ['读书会通知与依据', '分别核对初版和变更单，合成一份 120 字以内的读书会通知，附变更依据。']
  }
  const sources = {
    notice: [['初版', '14:00，A 厅，带纸质书。'], ['变更单', '确认改到 15:30，B 厅待定，新增报名码。']],
    campaign: [['共同简报', '5 月 6 日预告，轻便折叠水杯，预约入口见群公告，未定价。'], ['品牌限制', '不得宣称全网最低，不得许诺赠品。']]
  }
  const modes = ['推荐搭配', '我来选人', '授权主责招募']
  // The zero-owned example uses two distinct external providers. Never display their accounts.
  const agents = [
    ['宋江', '乙'], ['萧让', '丙'], ['燕青', '乙'], ['朱武', '丁'], ['花荣', '戊', '暂不能单人承办'], ['吴用', '甲'], ['林冲', '甲']
  ]
  // Fixed, synthetic quote lines [gross, fee, net]; Web must consume the server's lines verbatim.
  const quote = t => [[101, 5, 96], t.linked ? [49, 2, 47] : [59, 2, 57], [40, 2, 38]].slice(0, t.ids.length)
  const task = () => state.task
  const plan = () => task()?.team22
  const person = id => agents[id][0]
  const badge = id => agents[id][1] === '甲' ? '我的' : '对外接单'
  const people = t => agents.map((_, i) => i).filter(i => t.mine || badge(i) !== '我的')
  const notice = t => t.kind === 'notice'
  const requiredFiles = t => notice(t) ? ['初版', '变更单'] : ['共同简报']
  const availableFiles = t => new Set(t.files.filter(id => asset(id)?.type === 'text')).size
  const roles = t => notice(t) ? ['初版核对', '变更核对'] : t.kind === 'trio' ? ['社群预告', '分镜脚本', '常见问题'] : ['社群预告', '分镜脚本']
  const goals = t => notice(t) ? ['读书会通知', '变更依据'] : roles(t)
  const price = t => quote(t).reduce((sum, line) => sum + line[0], 0)
  const single = t => t.ids.length === 3 ? 168 : 128
  const names = t => t.ids.map(person).join('、')
  const inputs = t => t.files.map(id => asset(id)?.name || '资料已失效')
  const reads = (t, i) => (notice(t) ? [inputs(t)[i]] : inputs(t)).map(n => n + ' v1')
  const active = t => !['choose', 'mandate', 'unknown'].includes(t.stage)
  const terminal = t => ['done', 'cancelled'].includes(t.stage)
  const btn = (key, label, cls = '', attrs = '') => `<button type="button" data-t22="${key}" class="${cls}" ${attrs}>${label}</button>`
  const row = html => `<div class="row actions">${html}</div>`
  const note = (text, warning = false) => `<div class="${warning ? 'warn' : 'note'}" role="${warning ? 'alert' : 'status'}">${esc(text)}</div>`
  const demo = html => `<details class="demo"><summary>离线演示 · 切换情形</summary>${row(html)}</details>`
  const pick = (key, labels, index) => `<div class="choices">${labels.map((l, i) => btn(key + ':' + i, l, '', `aria-pressed="${index === i}"`)).join('')}</div>`
  const option = (id, current) => `<option value="${id}" ${id === current ? 'selected' : ''}>${[person(id), badge(id), agents[id][2]].filter(Boolean).join(' · ')}</option>`
  const check = (key, text, on, disabled = false) => `<label><input type="checkbox" data-opt="${key}" ${on ? 'checked' : ''} ${disabled ? 'disabled' : ''}>${text}</label>`
  const title = text => `<h2 tabindex="-1" data-heading>${esc(text)}</h2>`
  const log = (t, text) => t.history.push(text)
  const focus = el => { if (el) { el.focus({ preventScroll: true }); el.scrollIntoView({ block: 'nearest' }) } }

  function fillExample(kind) {
    const [name, description] = templates[kind]
    const group = kind === 'notice' ? 'notice' : 'campaign'
    const files = sources[group].map(([name, text], i) => {
      const id = 't22-' + group + i
      if (!asset(id)) state.localFiles.push({ id, name, type: 'text', text, version: 1, note: '分工办理 · 合成资料' })
      return id
    })
    Object.assign(state, { title: name, draft: description, draftFiles: files })
    render()
    focus($(page === 'home' ? '.overview-quick-request textarea' : '[name=taskDescription]'))
  }

  function exampleDialog() {
    const hasDraft = state.draft.trim() || state.title || state.draftFiles.length
    openSheet('分工办理示例', `<p>有几份成果要一起交？先用示例填入需求和两份资料，保存后可比较单人与分工方案。</p>
      ${hasDraft ? note('选用示例会替换当前输入和附件。关闭可保留原稿。', true) : ''}
      ${Object.entries(templates).map(([id, [label, text]]) => `<div class="stack panel"><h3>${label}</h3><p class="hint">${text}</p>${btn('example:' + id, hasDraft ? '替换为此示例' : '填入此示例', '', 'aria-label="填入' + label + '示例"')}</div>`).join('')}
      <small>仅离线体验，不发送、不预占。</small>`)
  }

  function detect() {
    const a = task()
    if (!a?.unified || !awaitingAssignment() || a.scheduleId || a.commission) return
    if (params.get('team') === 'off' && !a.team22) return
    const text = a.description || ''
    if (/^(每天|每周|每月|定时)|发布到|发到|生成视频|生成图片/.test(text)) { delete a.team22; return }
    const kind = /初版/.test(text) && /变更单/.test(text) ? 'notice' : /社群/.test(text) && /分镜/.test(text) ? (/常见问题|FAQ/i.test(text) ? 'trio' : 'campaign') : ''
    const signature = JSON.stringify([text, a.files, a.confirmedScope])
    if (!kind) { delete a.team22; return }
    if (a.team22?.signature === signature) return
    const ids = kind === 'trio' ? [0, 1, 2] : [0, 1]
    const mine = params.get('owned') === '1'
    const named = agents.findIndex(([name]) => text.includes(name))
    const invalid = named >= 0 && !people({ mine }).includes(named)
    if (named >= 0 && !invalid) {
      const i = ids.indexOf(named)
      if (i >= 0) ids[i] = ids[0]
      ids[0] = named
    }
    const fault = params.get('team')
    a.team22 = { kind, signature, stage: 'choose', side: 0, ids, mine, mode: 0, files: a.files.slice(0, 2), locks: ids.map((_, i) => i === 0 && named >= 0),
      auto: false, limit: String(kind === 'trio' ? 220 : 180), history: [], batches: [], chat: [], draft: '', named, invalid,
      issue: ['none', 'unpriced', 'stale', 'limit'].includes(fault) ? fault : '', only: fault === 'only' }
  }

  // A single modal at a time. Editing a copy prevents an Escape or close from granting rights.
  let edit = null
  function openSheet(label, body, drawer = false) {
    const trigger = document.activeElement
    const d = document.createElement('dialog')
    d.className = 't22' + (drawer ? ' drawer' : '')
    d.setAttribute('aria-labelledby', 't22-label')
    d.innerHTML = `<header class="row spread"><h3 id="t22-label">${esc(label)}</h3>${btn('close', uiIcon('close'), '', 'aria-label="关闭窗口" title="关闭窗口"')}</header><section class="stack">${body}</section>`
    document.body.append(d)
    d.addEventListener('cancel', e => { e.preventDefault(); closeSheet() })
    d.onkeydown = e => {
      if (e.key !== 'Tab') return
      const list = $$('button:not(:disabled),input:not(:disabled),select,textarea,summary', d).filter(el => el.getClientRects().length)
      const first = list[0], last = list.at(-1)
      if (e.shiftKey && document.activeElement === first || !e.shiftKey && document.activeElement === last) {
        e.preventDefault(); focus(e.shiftKey ? last : first)
      }
    }
    d.origin = trigger
    d.showModal()
  }
  function closeSheet() {
    const d = $('dialog.t22')
    if (!d) return
    d.close(); d.remove(); edit = null
    if (plan()?.teamUnverified) repaint()
    else if (d.origin?.isConnected) focus(d.origin)
  }

  function flow(t, i) {
    const who = person(t.ids[0])
    const out = notice(t) ? '事实卡' : roles(t)[i] + '初稿'
    if (i) return `交${out}给${who}合稿`
    return `合稿时接收${notice(t) ? '两张事实卡，不读原件' : '全部初稿'}`
  }
  function member(t, id, i, role) {
    return `<div class="member"><div class="row"><strong>${role} · ${person(id)}</strong><span class="badge">${badge(id)}</span>${t.ids[i] === id && lock(t, i) ? '<small>已锁定</small>' : ''}</div>
      <p>${roles(t)[i]}${i ? '' : '与合稿'} · ${quote(t)[i][0]} 文</p><small>可读：${esc(reads(t, i).join('、'))}。${flow(t, i)}。</small></div>`
  }
  function roster(t) {
    return `<div class="drafts">${t.ids.map((id, i) => member(t, id, i, i ? '协办' : '主责')).join('')}
      ${t.mode === 2 && !active(t) && t.extra != null ? member(t, t.extra, 1, '可招募 · 二选一') : ''}</div>
      <small>仅签约成员可读，所属用户不参与。${notice(t) ? '两人各读一份原件。' : '只交文字，不发布。'}</small>`
  }
  function ledger(t) {
    const done = t.stage === 'done', cancelled = t.stage === 'cancelled'
    const lines = t.ids.map((id, i) => {
      const [gross, fee, net] = quote(t)[i]
      return `<span>${person(id)}</span><span>${gross}</span><span>${fee}</span><span>${net}</span>`
    }).join('')
    const fee = quote(t).reduce((sum, line) => sum + line[1], 0)
    return `<div><div class="row spread"><strong>${done ? '已扣款' : cancelled ? '已释放' : active(t) ? '已预占' : '固定总价'}</strong><strong class="amount">${price(t)} 文</strong></div>
      <p class="hint">${cancelled ? '原路全额释放，未分账。' : `内含服务费 ${fee} 文，约定内修改不另收费。`}</p>
      <details ${done ? 'open' : ''}><summary>${cancelled ? '原报价（未支付）' : done ? '站内分账回执' : '查看报价与分账'} · 示例费率 5%</summary>
        <div class="ledger"><b>好汉</b><b>报价</b><b>服务费</b><b>${done ? '已入账' : '应得'}</b>${lines}
        <b>合计</b><b>${price(t)}</b><b>${fee}</b><b>${price(t) - fee}</b></div><small>单位：文。服务费逐人内扣，不另加收。</small></details></div>`
  }
  const unused = t => people(t).filter(id => !t.ids.includes(id) && id !== t.extra && id !== t.unavailable)
  const lock = (t, i) => t.locks[i] || i === 0 && t.mode === 2
  const autoEligible = t => !lock(t, 1) && unused(t).length > 0
  function replacement(t) {
    if (!t.auto) return `<small>自动替补已关闭${t.swapped ? ' · 本次替补已用' : '，失败后由你决定'}。</small>`
    return `<div class="stack note"><strong>自动替补 · 仅限${roles(t)[1]}，最多 1 次</strong>
      ${member(t, t.alt, 1, '替补')}<p>仅在确认失败、重试已尽、无在途和已采纳贡献，且同价同职责、权限不变时替换。离线或结果不明只等待。有效至示例当日 18:00。</p>
      ${active(t) ? btn('disable', '关闭自动替补') : ''}</div>`
  }
  function adjust(mode) {
    const t = plan()
    edit = structuredClone(t)
    if (params.get('team') === 'files') edit.files[1] = null
    edit.more = params.get('team') === 'paged'
    if (mode !== t.mode && mode === 1) edit.locks.fill(true)
    if (mode !== 2) edit.extra = null
    edit.mode = mode
    openSheet('调整方案', '', true)
    redrawEditor()
  }
  const offPage = (t, id) => t.pageError === 'reset' || (t.more && id === 1)
  const waitingForPick = t => t.ids.some((id, i) => offPage(t, id) && (t.mode !== 0 || t.locks[i]))
  function validSelection(t) {
    if (waitingForPick(t) || t.files.includes(null)) return false
    const ids = [...t.ids]
    if (t.extra != null) ids.push(t.extra)
    if (t.auto) ids.push(t.alt)
    const candidates = people(t)
    return new Set(ids).size === ids.length && ids.every(id => candidates.includes(id) && id !== t.unavailable)
  }
  function redrawEditor(key) {
    const t = edit, box = $('dialog.t22 section'), delegation = t.mode === 2
    if (delegation && t.locks[1]) t.extra = null
    if (!autoEligible(t)) t.auto = false
    if (!unused(t).includes(t.alt)) t.alt = unused(t)[0]
    const options = (values, current) => values.map(id => option(id, current)).join('')
    const candidates = people(t).filter(id => id !== t.unavailable && !offPage(t, id))
    const fields = t.ids.map((id, i) => {
      const list = candidates.filter(n => n === id || !t.ids.includes(n) && n !== t.extra)
      const hidden = offPage(t, id) ? (t.mode || t.locks[i] ? '待加载' : '请系统推荐') : '请重新选择'
      const current = list.includes(id) ? '' : `<option value="" selected disabled>${hidden}</option>`
      return `<div class="line"><label class="field">${i ? '协办' : '主责'} · ${roles(t)[i]}${i ? '' : '与合稿'}
        <select data-opt="agent:${i}">${current}${options(list, id)}</select></label>
        ${check('lock:' + i, '锁定，不自动替换', lock(t, i), !i && delegation)}
        <small>可读：${esc(reads(t, i).join('、'))}。${flow(t, i)}。</small></div>`
    }).join('')
    const fileFields = task().files.length > 1 ? `<details ${key?.startsWith('file') || t.files.includes(null) ? 'open' : ''}><summary>调整可读资料 · 仅本事项已关联版本</summary><div class="stack">${t.files.map((id, i) => `<label class="field">${sources[notice(t) ? 'notice' : 'campaign'][i][0]}<select data-opt="file:${i}">${id === null ? '<option selected disabled>请重新选择资料</option>' : ''}${task().files.map((f, j) => `<option value="${j}" ${f === id ? 'selected' : ''}>${esc(asset(f)?.name)} v1</option>`).join('')}</select></label>`).join('')}</div></details>` : ''
    const disabled = !validSelection(t), rejected = t.issue === 'none'
    const optional = t.mode === 0 && !disabled && !t.auto && !t.locks.some(Boolean) && t.issue !== 'stale'
    const expanded = !!key && (!!$('.team-preferences[open]', box) || !key.startsWith('file'))
    box.innerHTML = `${pick('mode', modes, t.mode)}${fileFields}
      ${optional ? `<details class="team-preferences" ${expanded ? 'open' : ''}><summary>调整人选与替补（可选）</summary>` : ''}
      <div class="stack"><p class="hint">${t.mine ? '可混选我的与对外接单的好汉。' : '你没有自有好汉，也可直接选对外接单的好汉。'}同一人只占一个位置。单人承办状态仅供参考，能否分工以团队预览为准。</p>
      ${fields}
      ${t.pageError ? note(t.pageError === 'reset' ? '名单未能核实，请重新加载。' : '未能读取更多人选，请重试。', true) : ''}
      ${t.more ? btn('more-people', t.pageError === 'reset' ? '重新加载人选' : t.pageError ? '重试加载更多' : '加载更多可接单好汉') : ''}
      ${delegation ? `<div class="stack panel"><h3>招募范围 · 最多 ${t.ids.length} 人</h3>
        <label class="field">${roles(t)[1]}还可选（只招一人）<select data-opt="extra" ${t.locks[1] ? 'disabled' : ''}><option value="">${t.locks[1] ? '解锁后可添加候选' : '仅限上方人选'}</option>${options(candidates.filter(n => !t.ids.includes(n)), t.extra)}</select></label>
        <label class="field">总预算上限（文，含服务费）<input inputmode="numeric" data-opt="limit" value="${esc(t.limit)}" maxlength="6"></label>
        <small>${rejected ? '暂无报价。' : `当前组合 ${price(t)} 文。`}仅限本事项，示例当日 12:00 前有效。未签约可撤回。</small></div>` : ''}
      <div class="line">${check('auto', '允许同价自动替补 · ' + roles(t)[1], t.auto, !autoEligible(t))}
      ${!autoEligible(t) ? '<small>需先解除该人选锁定，并留出合格替补。</small>' : ''}
      ${t.auto ? `<label class="field">仅允许以下替补<select data-opt="alt">${options(unused(t), t.alt)}</select></label>${rejected ? '' : replacement(t)}` : ''}</div>
      </div>${optional ? '</details>' : ''}
      ${disabled && !t.pageError ? note(t.files.includes(null) ? '所选资料已变化，请重新核对。' : waitingForPick(t) ? '请加载更多并核对人选。' : '请核对人选，重新选择缺少的人选。', true) : ''}<div role="alert" data-edit-error></div>
      ${btn('preview', '重新预览 · 不签约', 'primary', disabled ? 'disabled' : '')}${btn('close', '放弃调整')}
      ${disabled ? '' : demo(btn('preview-none', '预览返回无合格组合'))}`
    focus(key ? $(`[data-opt="${key}"]`, box) : $('[aria-pressed=true]', box))
  }
  function changeOption(el) {
    const [key, index] = el.dataset.opt.split(':'), n = Number(el.value)
    if (key === 'agent') {
      edit.ids[index] = n; edit.locks[index] = true
      if (edit.mode === 0) edit.mode = 1
    } else if (key === 'file') {
      const other = 1 - Number(index), file = task().files[n]
      if (edit.files[other] === file) edit.files[other] = edit.files[index]
      edit.files[index] = file
    } else if (key === 'lock') edit.locks[index] = el.checked
    else if (key === 'auto') edit.auto = el.checked
    else if (key === 'limit') { edit.limit = el.value; return } else edit[key] = el.value === '' ? null : n
    redrawEditor(el.dataset.opt)
  }
  function preview(t, simulateNone = false) {
    if (!edit || !validSelection(edit)) return
    if (edit.files.length < requiredFiles(edit).length || new Set(edit.files).size !== edit.files.length || edit.files.some(id => !task().files.includes(id) || asset(id)?.type !== 'text')) {
      $('[data-edit-error]').textContent = '请为每项用途选择不同的有效文字资料。'
      return
    }
    // The URL fixture always refuses. A one-off rejection holds for the same lineup, even after changing modes.
    const sameLineup = edit.ids.every((id, i) => id === t.ids[i])
    const rejected = simulateNone || params.get('team') === 'none' || (t.issue === 'none' && sameLineup)
    if (edit.mode === 2 && (!/^[1-9]\d{0,5}$/.test(edit.limit) || Number(edit.limit) < price(edit))) {
      $('[data-edit-error]').textContent = rejected || t.issue === 'none' ? '请检查预算上限后重新预览。' : `当前组合需 ${price(edit)} 文，超出上限或金额无效。可另选组合或修改预算。`
      return focus($('[data-opt=limit]'))
    }
    if (rejected) {
      Object.assign(t, edit, { issue: 'none', invalid: false, side: 1, notice: '已重新预览，保留本次选择。' })
      closeSheet(); return repaint()
    }
    delete t.teamUnverified; delete edit.teamUnverified
    const changes = edit.ids.flatMap((id, i) => id === t.ids[i] ? [] : [person(t.ids[i]) + ' → ' + person(id)])
    if (edit.files.some((f, i) => f !== t.files[i])) changes.push('可读资料已变更')
    if (edit.locks.join() !== t.locks.join()) changes.push('锁定范围已变更')
    if (edit.auto !== t.auto || edit.auto && edit.alt !== t.alt) changes.push('替补授权已变更')
    Object.assign(t, edit, { issue: '', invalid: false, side: 1, notice: `已重新预览：${[modes[edit.mode], ...changes].join('，')}。尚未签约。` })
    closeSheet(); repaint()
  }

  function mandate(t) {
    return `<div class="stack note"><strong>指定主责：${person(t.ids[0])} · 最多 ${t.ids.length} 人 / ${esc(t.limit)} 文</strong>
      <p>仅此一单，示例当日 12:00 到期。按所列人选和转交范围招募。该组合报价 ${price(t)} 文（含服务费 ${t.ids.length === 3 ? 9 : 7} 文，费率 5%）。招募时不读资料。符合条件即签约，按实际总价预占并开始办理，不再二次确认。</p></div>`
  }
  function noCombination(t) {
    const selection = t.invalid ? `点名主责：${person(t.named)}（暂不能接单）` : `主责：${person(t.ids[0])} · 协办：${t.ids.slice(1).map(person).join('、')}`
    return `${note('未找到合格组合，没有分工报价。未签约、未占款，也未授权招募。', true)}
      <p>${modes[t.mode]} · ${selection}</p>
      <p class="hint">可返回事项，或刷新人选、调整分工后重新预览。</p>
      ${t.notice ? note(t.notice) : ''}
      ${row(btn('refresh-people', '刷新人选') + btn('adjust', '调整分工') + btn('retry', '重新预览', 'primary') + button('返回事项', 'complete-page-back', 'data-page="tasks"'))}`
  }
  function offer(t) {
    const n = t.ids.length, delegated = t.mode === 2
    const reasons = {
      unpriced: '暂时无法报价，不能确认。人选与资料已保留。',
      previewDiscarded: '已放弃本次预览，请核对选择后重新预览。',
      previewExpired: '原预览已失效，请核对后重新预览。',
      stale: '人选或资料已变化，旧方案失效。请核对后重新预览。',
      limit: '目前最多 2 人，不能漏掉常见问题。可选单人或等名额开放。',
      funds: '可用文不足，未预占，也未开始办理。请核对余额后重新预览。',
      expired: '授权已过期，未预占。继续招募需要重新预览和授权。',
      budget: '提案超出授权上限 1 文，未签约。请撤回后调整授权。'
    }
    if (t.issue === 'previewPending') return `${note('暂未查到预览结果。预览不会签约或扣费。', true)}
      ${row(btn('lookup-preview', '查询原操作', 'primary') + btn('discard-preview', '放弃本次预览'))}`
    if (t.stage === 'unknown') return `${note('确认结果核对中，请勿重复交办或切回单人。', true)}${btn('lookup', '查询原确认结果', 'primary')}`
    if (t.stage === 'mandate') return `${note('招募授权已生效 · 尚未签约或预占，可随时撤回。')}${t.issue ? note(reasons[t.issue], true) : ''}${btn('revoke', '撤回授权', 'danger')}
      ${mandate(t)}${roster(t)}${replacement(t)}
      ${demo((t.issue ? '' : btn('consume', '模拟招募完成') + btn('budget', '提案超预算')) + btn('expired', '授权到期') + (!t.issue ? btn('race', '撤回时已签约') : ''))}`
    if (!t.side) {
      if (t.singleUnverified) return note('名单未能核实，请重新推荐。', true) + btn('refresh-single', '重新推荐')
      const candidates = commissionEligible().filter(a => t.mine || a.owner !== commissionViewer)
      const chosen = candidates.find(a => a.id === task().assignmentCandidate) || candidates[0]
      if (!chosen || t.only) return note('暂无一位好汉能完整交付。选择分工办理可先查看分工和总价，不会直接签约。', true) + btn('side:1', '查看分工方案')
      const picker = `<label class="field">单人承办 · 独立交付全部 ${goals(t).length} 件<select data-single>${candidates.map(a => `<option value="${a.id}" ${a === chosen ? 'selected' : ''} ${a.id === t.pausedSingle ? 'disabled' : ''}>${esc(a.name)} · ${a.id === t.pausedSingle ? '暂不能接单' : a.owner === commissionViewer ? '我的' : '对外接单'}</option>`).join('')}</select></label>`
      if (t.pausedSingle === chosen.id) return `${picker}${note(chosen.name + ' · 暂不能接单，请重新推荐或更换承办人。', true)}
        ${btn('refresh-single', '重新推荐')}${btn('single', '暂不能确认承办', 'primary', 'disabled')}`
      if (t.renewSingle === chosen.id) return `${note(chosen.name + ' · 人选已恢复，请重新取价。')}
        ${btn('renew-single', '重新取价')}${btn('single', '暂不能确认承办', 'primary', 'disabled')}`
      task().assignmentCandidate = chosen.id
      const mention = t.named < 0 ? '' : note(t.invalid ? `点名的${person(t.named)}目前无法接单。请另选承办，或修改需求。` : `已在分工方案中优先安排${person(t.named)}为主责。单人方案请核对下方人选。`, t.invalid)
      return `${mention}${picker}
        <p class="hint">确认后可读本事项需求与全部 ${task().files.length} 份资料。先预占，验收后扣款，取消释放。</p>
        ${t.pausedSingle ? btn('renew-single', '重新取价') : ''}${btn('single', `确认${esc(chosen.name)}单人办理 · ${single(t)} 文`, 'primary')}<small>多份成果也可选择分工办理，由一位主责合稿后整批提交。</small>`
    }
    if (t.teamUnverified) return note('请核对人选后重新预览。', true) + btn('adjust', '调整方案')
    const controls = pick('mode', modes, t.mode)
    const required = requiredFiles(t), available = availableFiles(t)
    if (available < required.length) return `<p role="status">还需 ${required.length - available} 份文字资料。分工需要${required.join('、')}${required.length > 1 ? '各一份' : ''}。</p>` + btn('files', '选择资料', 'primary')
    if (t.files.some(id => asset(id)?.type !== 'text')) return note('请重新选择有效的文字资料。', true) + btn('files', '选择资料')
    if (t.issue === 'none') return noCombination(t)
    if (t.invalid) return note(`点名的${person(t.named)}暂不能接单。没有替你换人，请手选主责。`, true) + btn('mode:1', '我来选人')
    if (t.issue) return note(reasons[t.issue], true) + (t.issue === 'stale' ? btn('adjust', '调整方案') : btn('retry', '重新预览'))
    return `${controls}${t.notice ? note(t.notice) : ''}${roster(t)}${delegated ? mandate(t) : ledger(t)}${replacement(t)}
      <p class="hint">${delegated ? '授权不是扣款。' : '确认即预占并开始，验收扣款，取消全退。'}</p>
      ${row(btn('adjust', '调整方案') + btn(delegated ? 'grant' : 'confirm', delegated ? `授权主责 · 最多 ${n} 人 / ${esc(t.limit)} 文` : `确认 ${n} 人办理 · 共 ${price(t)} 文`, 'primary'))}
      ${demo(btn('version-lag', '需求换版，分工尚未更新') + btn('preview-lost', '预览超时后失效') + btn('none', '无合格组合') + btn('unpriced', '暂无报价') + btn('stale', '协办停止接单') + btn('funds', '余额不足') + (n === 3 ? btn('limit', '上限降至两人') : '') + (delegated ? '' : btn('unknown', '确认超时')))}`
  }
  function proposal(t) {
    if (t.issue === 'version-lag') return `<section class="stack panel">${title('分工与交付')}
      <p role="status">需求已更新，请刷新分工。</p>${btn('reload-options', '刷新', 'primary')}</section>`
    if (t.issue === 'version-ready') return `<section class="stack panel">${title('分工与交付')}
      <p>请核对新需求和资料，重新预览分工。</p>${btn('adjust', '调整方案', 'primary')}</section>`
    const choosing = t.stage === 'choose' && t.issue !== 'previewPending', unavailable = t.teamUnverified || t.issue || t.invalid || availableFiles(t) < requiredFiles(t).length || t.files.some(id => asset(id)?.type !== 'text')
    return `<section class="stack panel">${title(goals(t).join('、'))}
      ${t.linked ? note('关联新事项 · 原预占已释放，按新报价独立确认。') : ''}
      ${choosing ? pick('side', [t.singleUnverified || t.pausedSingle || t.renewSingle ? '单人办理' : t.only ? '单人 · 暂不可用' : t.side && t.issue === 'none' && commissionEligible().some(a => a.id === task().assignmentCandidate) ? '查看单人报价' : `单人办理 · ${single(t)} 文`, unavailable ? '分工办理' : `分工办理 · ${price(t)} 文`], t.only && !t.side ? -1 : t.side) : ''}
      ${offer(t)}</section>
      <section class="stack panel"><div class="row spread"><strong>原需求</strong>${choosing ? btn('edit', '修改需求', 'link') : ''}</div><p>${esc(task().description)}</p>
      <div class="row">${task().files.map((id, i) => btn('source:' + i, esc(asset(id)?.name || '失效资料'))).join('')}${choosing ? btn('files', '选择资料', 'link') : ''}</div>
      <small>离线示例 · 价格、候选与资料仅用于交互体验，不执行真实委托。</small></section>
      ${choosing ? row(button('取消未开工事项', 'complete-cancel')) : ''}`
  }

  // Advance only from explicit simulated receipts, not from a timer, an ordinary message or a read.
  function signed(t) {
    const lead = { id: 't22-' + t.ids[0], name: person(t.ids[0]) }
    state.agent = lead; state.selectedAgent = { ...lead }
    Object.assign(task(), { notStarted: false, phase: '办理中' })
    Object.assign(t, { stage: 'running', issue: '', version: 1, versions: t.ids.map(() => 1), done: [0], paused: false })
    log(t, `${t.mode === 2 ? '招募完成，授权已使用' : '签约成功'}：${names(t)}。已预占 ${price(t)} 文，自动开始办理。`)
    state.taskFilter = '进行中'
    repaint('chat')
  }
  function summary(t) {
    const ready = `已完成 ${t.done.length}/${t.ids.length} 份${notice(t) ? '事实卡' : '初稿'}`
    const labels = {
      running: `${ready}，待合稿`, question: '待你决定 · 读书会地点', merge: `${ready}，正在合稿`,
      capacity: '已达重办上限，无法重办或换人', failed: `${roles(t)[1]}未完成 · 请决定如何继续`, offline: '协办暂时离线 · 正在等待',
      reconciling: '结果核对中 · 请勿重复办理', dispute: '已有采纳贡献 · 请等待权益核对',
      review: `待验收 · 第 ${t.batches.length} 批，共 ${goals(t).length} 件`, done: '已完成 · 整批验收通过', cancelled: '已取消 · 预占已释放'
    }
    return (t.paused ? '已暂停新步骤 · ' : '') + labels[t.stage]
  }
  function progress(t) {
    const delivered = t.stage === 'review' || t.stage === 'done'
    return `<details><summary>分工与进度 · 已正式提交 ${delivered ? goals(t).length : 0}/${goals(t).length} 件</summary>
      <div class="stack">${t.ids.map((id, i) => {
        const reused = t.keep?.includes(i), complete = t.done.includes(i)
        const label = complete ? `已采纳 v${t.versions[i]}${reused ? ' · 沿用原稿' : ''}` : t.stage === 'cancelled' ? '已取消' : t.stage === 'capacity' || (i === 1 && t.stage === 'failed') ? '已确认失败' : t.paused ? '已暂停' : i === 1 && t.stage === 'offline' ? '等待上线' : i === 1 && t.stage === 'reconciling' ? '核对中' : '办理中'
        return `<div class="row spread"><span>${roles(t)[i]} · ${person(id)}</span><span class="badge">${label}</span></div>`
      }).join('')}<div class="row spread">合稿 · ${person(t.ids[0])}<span class="badge">${delivered ? '已提交 v' + t.version : t.stage === 'question' ? '待决定' : terminal(t) ? '已关闭' : t.stage === 'merge' ? '合稿中' : '等待前稿'}</span></div>
      ${roster(t)}${terminal(t) ? '' : replacement(t)}${ledger(t)}</div></details>`
  }
  function question(t) {
    return `<section class="panel stack"><h3>读书会最终在哪个厅举行？</h3>
      <p>初版写 A 厅，变更单只说 B 厅待定。时间已确认改为 15:30。地点会影响通知和变更依据。</p>
      <label><input type="radio" name="venue" value="A">保留 A 厅</label><label><input type="radio" name="venue" value="B">确认改为 B 厅</label>
      ${btn('answer', '确认地点并用于两件成果', 'primary', 'disabled')}
      <small>只决定本次地点，不扩大资料范围。${t.paused ? '答复不会恢复办理。' : ''}</small></section>`
  }
  function swapDialog(t) {
    const id = unused(t)[0], original = t.ids[1]
    const disclosure = reads(t, 1).map((s, i) => check('access:' + i, '允许' + person(id) + '读取' + esc(s), false)).join('')
    openSheet('同价换人确认', `<p>${person(original)} → ${person(id)} · ${roles(t)[1]}。因原人确认失败且未采纳，只重做该项和合稿。</p>
      ${member(t, id, 1, '新协办')}<p>仍为 ${price(t)} 文，不再预占。其他人收益不变。确认前新协办不能读取。</p>
      ${disclosure}${check('access:flow', `允许将${notice(t) ? '事实卡' : '初稿'}交给${person(t.ids[0])}合稿`, false)}
      ${btn('swap', '确认以上授权并换人', 'primary', 'disabled')}${btn('close', '暂不更换')}`)
  }
  function switchMember(t, auto) {
    const old = t.ids[1], id = auto ? t.alt : unused(t)[0]
    t.ids[1] = id; t.swapped = true; t.auto = false; t.stage = 'running'; t.locks[1] = true
    t.notice = `${auto ? '按授权替补' : '已确认换人'}：${person(old)} → ${person(id)}。${roles(t)[1]}失败且未采纳，只重做该项和合稿。总价仍为 ${price(t)} 文，原人退出且不分账。`
    log(t, t.notice)
  }
  function faultActions(t) {
    if (t.stage === 'offline') return note('离线不是失败，不自动换人。其他分工可继续。', true) + btn('reconnect', '刷新进展')
    if (t.stage === 'reconciling') return note('尚不能判断是否完成，不重发、不换人。', true) + btn('reconnect', '查询原执行')
    if (t.stage === 'dispute') return note('原人已有采纳贡献，不能自动改付替补。可等待人工核对或取消。', true)
    if (t.stage === 'capacity') return note('办理记录已保留，可核对进展或取消事项。', true)
    if (t.stage !== 'failed') return ''
    return note('重试已尽，其他分工已完成。可等原人、同价换人，或取消后另行签约。', true) +
      row(btn('recover', '由原人恢复') + (!t.swapped && unused(t).length ? btn('swap-preview', '查看同价替补') : '') + (!t.linked && unused(t).length ? btn('reprice', '查看变价方案') : ''))
  }
  function simulation(t) {
    if (terminal(t)) return ''
    const actions = [btn('disconnect', '进度断流')]
    if (t.stage === 'running' && !t.paused) {
      if (t.ids.length === 2 && !t.batches.length) actions.push(btn('capacity', '两项失败且达到重办上限'))
      actions.push(btn('advance', notice(t) ? '模拟事实卡齐备' : '模拟初稿齐备'))
      if (!t.done.includes(1) && !t.batches.length) actions.push(btn('offline', '协办离线'), btn('reconciling', '执行未知'), btn('failed', '协办确认失败'), btn('dispute', '已有贡献争议'))
    }
    if (t.stage === 'merge' && !t.paused) actions.push(btn('deliver', '模拟提交正式成果'))
    if (t.stage === 'question') actions.push(btn('stale-answer', '依据已更新'))
    if (t.stage === 'review') actions.push(btn('pay-fail', '分账失败'), btn('accept-unknown', '验收回执丢失'), btn('accept-elsewhere', '另一页先验收'))
    return `<section class="panel stack"><small>离线演示 · 仅模拟办理回执，不执行真实操作。</small>${row(actions.join(''))}</section>`
  }
  function contents(t) {
    if (notice(t)) return [`读书会通知：请于 15:30 到 ${t.venue} 厅参加读书会，携带纸质书及报名码。`,
      `初版：保留纸质书。变更单：14:00 改为 15:30，新增报名码。地点按你的决定使用 ${t.venue} 厅。`]
    return ['5 月 6 日，给随身的水杯腾点空间。轻便折叠水杯即将亮相，想抢先了解？预约入口见群公告。',
      '0–8 秒｜拿起折叠的水杯。字幕：轻便出门。\n8–20 秒｜展开杯身，放在桌上。字幕：轻便折叠水杯。\n20–30 秒｜折起收进包里。字幕：5 月 6 日预告，预约入口见群公告。',
      '什么时候预告？5 月 6 日。\n哪里预约？见群公告。\n多少钱？价格尚未公布。']
  }
  function deliver(t) {
    const prior = t.batches.at(-1), texts = contents(t)
    if (prior && !notice(t)) {
      // Alternative sample copy, not a model response or an echo of private instructions.
      texts[0] = '5 月 6 日预告｜轻便折叠水杯，折起来放进包。想预约？入口见群公告。'
      texts[1] = '0–5 秒｜折起杯身。字幕：轻便折叠。\n5–15 秒｜展开水杯，放在桌上。字幕：轻便折叠水杯。\n15–25 秒｜装入随身包。字幕：带上就走。\n25–30 秒｜定格杯身。字幕：5 月 6 日预告，预约入口见群公告。'
      texts[2] = '何时预告？5 月 6 日。\n如何预约？请看群公告。\n定价了吗？价格未公布。'
    }
    const items = goals(t).map((label, i) => {
      if (prior && t.keep.includes(i) && !t.mergeOnly) return prior[i]
      const id = `${task().id}-team-${t.version}-${i}`
      return { id, name: label, type: 'text', text: texts[i], version: t.version }
    })
    t.batches.push(items); t.stage = 'review'; t.notice = ''
    state.outputs = items; state.delivery = items.map(a => a.id)
    state.taskFilter = task().phase = '待验收'
    log(t, `第 ${t.version} 批正式提交 · ${items.length} 件。`)
  }
  function batch(t, index) {
    const list = t.batches[index]
    return `<div class="stack">${list.map((a, i) => `<div class="row spread line"><span>${esc(a.name)} · v${a.version}${a.version < index + 1 ? '（保留）' : ''}</span>
      ${btn(`item:${index}:${i}`, '预览', '', 'aria-label="预览' + esc(a.name) + '第' + (index + 1) + '批"')}</div>`).join('')}
      <details><summary>查看依据与口径</summary><p>${notice(t) ? '依据初版、变更单 v1 和你确认的 ' + t.venue + ' 厅。' : '依据' + (t.files.length > 1 ? '共同简报与品牌限制' : '共同简报') + ' v1。统一为 5 月 6 日、轻便折叠、群公告预约；不承诺价格与赠品。'}</p></details></div>`
  }
  function delivery(t) {
    if (!t.batches.length) return ''
    const reviewing = t.stage === 'review', last = t.batches.length - 1
    const current = reviewing || terminal(t)
    return `<section class="panel stack">${current ? `<h3>正式成果 · 第 ${last + 1} 批${reviewing ? '' : '（只读）'}</h3>${batch(t, last)}` : ''}
      ${reviewing ? row(btn('revise', '提修改') + btn('accept', '整批验收 · ' + goals(t).length + ' 件', 'primary')) : ''}
      ${t.batches.slice(0, current ? -1 : undefined).map((_, i) => `<details><summary>历史第 ${i + 1} 批 · 只读</summary>${batch(t, i)}</details>`).reverse().join('')}</section>`
  }
  function itemDialog(t, b, i) {
    const item = t.batches[b][i]
    openSheet(item.name + ' · v' + item.version, `<p class="text">${esc(item.text)}</p><small>预览和复制不表示验收。</small>
      ${btn('copy', '复制文字')}<div role="status" data-copy-result></div>`)
  }
  function revision(t) {
    const list = notice(t) ? ['只改合稿'] : goals(t).map(s => '只改' + s).concat('只改统一措辞')
    openSheet(`修改第 ${t.version} 批`, `<label class="field">修改范围<select data-revision>${list.map((s, i) => `<option value="${notice(t) ? -1 : i}">${s}</option>`).join('')}</select></label>
      <div class="note" role="status" data-impact></div><label class="field">具体修改要求<textarea rows="3" maxlength="500" data-instruction placeholder="不增加新目标或新资料"></textarea></label>
      <small>确认后旧批次只读，重新提交后再验收。原总价不变。演示使用固定样稿，不按输入生成内容。</small>${btn('revise-confirm', '确认修改 · 不加价', 'primary', 'disabled')}`)
    impact(t)
  }
  function impact(t) {
    const i = Number($('[data-revision]').value)
    const merge = i < 0 || i === t.ids.length
    $('[data-impact]').textContent = merge ? '保留全部初稿，仅重做合稿。' : `保留${goals(t).filter((_, n) => n !== i).join('、')}的正式版本，只重做${goals(t)[i]}和合稿。`
  }
  function revise(t) {
    const index = Number($('[data-revision]').value)
    t.instruction = $('[data-instruction]').value.trim()
    t.mergeOnly = index < 0 || index === t.ids.length
    t.keep = t.ids.flatMap((_, i) => i === index ? [] : [i]); t.done = [...t.keep]
    t.version++; t.stage = t.mergeOnly ? 'merge' : 'running'
    t.notice = $('[data-impact]').textContent + ' 不加价，原批次只读。'
    log(t, `第 ${t.version - 1} 批退改：${t.instruction}。${t.notice}`)
    state.delivery = []; state.outputs = []; state.taskFilter = '进行中'; task().phase = '办理中'
  }
  function thread(t) {
    const closed = terminal(t)
    const waiting = t.disconnected || t.pendingAccept
    const top = `<section class="panel stack"><div class="row spread"><strong>${person(t.ids[0])} · 主责议事</strong><span class="badge">${closed ? '已结束' : `已预占 ${price(t)} 文`}</span></div>${title(summary(t))}
      ${t.notice ? note(t.notice) : ''}${t.otherAcceptance ? btn('read-original', '查询原验收') : ''}${waiting ? '' : progress(t)}
      ${!waiting && !closed && t.stage !== 'review' && !['failed', 'dispute'].includes(t.stage) ? row(btn('pause', t.paused ? '恢复办理' : '暂停新步骤')) + '<small>暂停不终止已发出的办理请求。</small>' : ''}
      </section>`
    if (waiting) return top + `<section class="panel stack">${note(t.pendingAccept ? '验收结果核对中。暂不重复扣款或取消，请查询原验收。' : '连接中断，当前进展可能已过时。请刷新核对，不会重新交办。', true)}${btn('refresh', t.pendingAccept ? '查询原验收' : '刷新进展', 'primary')}</section>`
    return top + `${closed ? `<div class="panel stack">${ledger(t)}${t.rebid ? btn('new-order', '另建关联事项 · 查看新报价') : ''}</div>` : ''}
      ${t.stage === 'question' ? question(t) : faultActions(t)}${delivery(t)}
      ${t.chat.length ? `<div class="panel stack">${t.chat.map(s => `<p>我：${esc(s)}</p>`).join('')}<small>普通消息没有触发办理、授权或验收。</small></div>` : ''}
      ${closed ? '' : `<section class="stack panel"><label class="field">与${person(t.ids[0])}议事<textarea rows="2" maxlength="1200" data-talk placeholder="仅发给主责，提修改请用正式成果卡">${esc(t.draft)}</textarea></label>${row(btn('talk', '发送消息', '', t.draft.trim() ? '' : 'disabled') + btn('cancel', '取消事项', 'danger'))}</section>`}
      <details class="panel" ${closed ? 'open' : ''}><summary>办理与收支记录</summary>${t.history.map(s => `<p class="line">${esc(s)}</p>`).join('')}</details>${simulation(t)}`
  }

  function finish(t, cancelled) {
    t.stage = cancelled ? 'cancelled' : 'done'; t.notice = ''; t.paused = false; t.pendingAccept = false
    task().complete = !cancelled; task().cancelled = cancelled
    state.taskFilter = cancelled ? '异常/历史' : '已完成'; state.secondaryMatterFilter = 'history'
    if (!cancelled) state.final = [...state.delivery]
    log(t, cancelled ? `预占 ${price(t)} 文已原路全额释放，未分账。` : `验收第 ${t.version} 批，已扣 ${price(t)} 文并完成站内分账。`)
  }
  function confirmClose(t, cancelled) {
    const text = cancelled ? `确认后原路释放全部 ${price(t)} 文，不分账。保留历史，事项不能恢复。已发出的调用可能仍会结束。` :
      `一并验收第 ${t.version} 批的${goals(t).join('、')}。从已预占的 ${price(t)} 文扣款并分账，完成后不能再取消。`
    openSheet(cancelled ? '取消整个事项？' : '确认整批验收？', `<p>${text}</p>${cancelled ? '' : ledger(t)}${row(btn('close', cancelled ? '保留事项' : '再看看') + btn(cancelled ? 'cancel-confirm' : 'accept-confirm', cancelled ? '确认取消并释放' : '确认验收并扣款', cancelled ? 'danger' : 'primary'))}`)
  }
  function linkedDraft(t) {
    if (t.stage !== 'cancelled' || !t.rebid) return
    const original = task(), other = unused(t)[0]
    const saved = { draft: state.draft, title: state.title, draftFiles: state.draftFiles }
    // Create a separate, unsigned matter only after the release receipt and explicit user action.
    t.rebid = false
    Object.assign(state, { draft: original.description, title: original.title + '（另签）', draftFiles: [...original.files] })
    ensureUnifiedTask()
    Object.assign(state, saved)
    detect()
    const next = plan()
    next.linked = original.id
    next.ids = [...t.ids]; next.ids[1] = other
    next.files = [...t.files]; next.issue = ''; next.mode = 1; next.locks.fill(true)
    state.taskFilter = '待确认承办'
    repaint('detail')
  }
  function reprice(t) {
    openSheet('变价需要另签', `<p>新报价 ${price(t) - 10} 文，较原价 ${price(t)} 文少 10 文。原单不能直接改价。若要另签，请先取消，确认原款释放后再按新报价另建事项。</p>${row(btn('close', '保留原单') + btn('release', '取消原单', 'danger'))}`)
  }
  function action(el) {
    const [key, value, item] = el.dataset.t22.split(':'), i = Number(value), t = plan()
    if (t?.issue === 'none' && ['confirm', 'grant', 'unknown', 'lookup', 'consume', 'race'].includes(key)) return
    const refusal = params.get('teamExecution')
    if (['recover', 'swap', 'revise-confirm'].includes(key) && ['unavailable', 'limit'].includes(refusal)) {
      t.notice = refusal === 'limit' ? '团队执行额度不足，本次操作未生效。' : '团队暂未就绪，请刷新分工后再试。'
      closeSheet(); repaint(page, '#t22-thread [role="status"]')
      return
    }
    switch (key) {
      case 'close': return closeSheet()
      case 'examples': return exampleDialog()
      case 'example': closeSheet(); return fillExample(value)
      case 'edit': return openMatterRequirementEditor('description')
      case 'files': return openMatterRequirementEditor('files')
      case 'source': {
        const a = asset(task().files[i])
        return openSheet(a?.name || '资料已失效', `<p class="text">${esc(a?.text || '暂时无法预览。')}</p>`)
      }
      case 'single': delete task().team22; return confirmMatterAgent()
      case 'side': t.side = i; break
      case 'mode':
        if (!edit) return adjust(i)
        if (edit.mode !== i && i === 1) edit.locks.fill(true)
        if (i !== 2) edit.extra = null
        edit.mode = i; return redrawEditor()
      case 'version-lag': t.issue = key; break
      case 'reload-options':
        delete task().team22
        detect()
        Object.assign(plan(), { issue: 'version-ready', side: 1 }); break
      case 'more-people': {
        const failure = params.get('pageFailure')
        if (!edit.tried && ['retry', 'reset'].includes(failure)) {
          edit.tried = true
          edit.pageError = failure
          if (failure === 'reset') {
            edit.singleUnverified = t.singleUnverified = true
            t.teamUnverified = true
          }
        } else {
          edit.more = edit.pageError === 'reset'
          delete edit.pageError
        }
        return redrawEditor('agent:1')
      }
      case 'adjust': return adjust(t.mode)
      case 'preview': return preview(t)
      case 'preview-none': return preview(t, true)
      case 'none': t.issue = 'none'; t.notice = ''; break
      case 'refresh-single': delete t.singleUnverified; t.renewSingle = t.pausedSingle; delete t.pausedSingle; break
      case 'renew-single': delete t.renewSingle; break
      case 'refresh-people':
        if (params.get('team') === 'withdraw' && task().assignmentCandidate) {
          t.pausedSingle = task().assignmentCandidate
          t.notice = '单人承办人暂不能接单。没有替你换人。'; break
        }
        t.notice = '已刷新人选，原选择已保留。尚未重新预览。'; break
      case 'unpriced': case 'limit': case 'funds': case 'budget': t.issue = key; break
      case 'stale': t.unavailable = t.ids[1]; t.issue = key; break
      case 'retry': {
        if (t.issue === 'none') { t.notice = '已重新预览，仍无合格组合。原选择已保留。'; break }
        el.disabled = true
        el.setAttribute('aria-busy', 'true')
        el.textContent = '正在重新核对人选与报价…'
        // The response belongs to this preview only. Navigation or a new render invalidates it.
        setTimeout(() => {
          if (!el.isConnected || plan() !== t || page !== 'detail') return
          t.issue = ''; t.notice = '已重新预览，请核对人员、资料和总价。'
          repaint()
        }, 240)
        return
      }
      case 'preview-lost': t.issue = 'previewPending'; break
      case 'lookup-preview': t.issue = 'previewExpired'; break
      case 'discard-preview': t.issue = 'previewDiscarded'; break
      case 'unknown': t.stage = 'unknown'; break
      case 'grant': t.stage = 'mandate'; log(t, '招募授权生效，尚未预占。'); break
      case 'revoke': case 'expired':
        t.stage = 'choose'; t.issue = key === 'expired' ? 'expired' : ''
        t.notice = key === 'expired' ? '原授权已过期。' : '授权已撤回，未签约、未预占。'
        log(t, t.notice); break
      case 'race': t.notice = '撤回前已签约，原授权已使用。如需停止请取消事项。'; return signed(t)
      case 'consume': case 'confirm': case 'lookup':
        t.notice = key === 'consume' ? `招募完成：${names(t)}，实际总价 ${price(t)} 文。` : key === 'lookup' ? '已查到原确认回执，未重复交办。' : ''
        return signed(t)
      case 'open-thread': {
        const id = el.dataset.matterKey
        if (task()?.id !== id) openListedMatter(id)
        if (task()?.id === id && active(plan())) repaint('chat')
        return
      }
      case 'thread': return repaint('chat')
      case 'disable': t.auto = false; t.notice = '已关闭自动替补，不追溯已生效的换人。'; log(t, t.notice); break
      case 'pause': t.paused = !t.paused; t.notice = t.paused ? '已暂停新步骤，已发出的请求仍可完成。' : '已恢复办理。'; log(t, t.notice); break
      case 'advance':
        t.ids.forEach((_, i) => { if (!t.done.includes(i)) t.versions[i] = t.version })
        t.done = t.ids.map((_, i) => i); t.stage = notice(t) && !t.venue ? 'question' : 'merge'; t.notice = ''
        task().phase = t.stage === 'question' ? '待你补充' : '办理中'; break
      case 'stale-answer': t.notice = '依据已更新，旧答复未采用。请核对后重新选择。'; break
      case 'answer':
        t.venue = $('[name=venue]:checked').value; t.stage = 'merge'; task().phase = '办理中'
        t.notice = `已确认 ${t.venue} 厅，通知和依据将同步更新。`; log(t, t.notice); break
      case 'capacity': t.stage = key; t.done = []; t.notice = ''; task().phase = '受阻'; log(t, summary(t)); break
      case 'offline': case 'reconciling': case 'failed': case 'dispute':
        t.stage = key; t.notice = ''
        if (key === 'failed') {
          t.done = t.ids.flatMap((_, n) => n === 1 ? [] : [n]); task().phase = '受阻'
          if (t.auto) switchMember(t, true)
        }
        break
      case 'disconnect': t.disconnected = true; break
      case 'refresh': if (t.pendingAccept) finish(t, false); else t.disconnected = false; break
      case 'reconnect': case 'recover': t.stage = 'running'; t.notice = '原人继续办理，未重复预占。'; break
      case 'swap-preview': return swapDialog(t)
      case 'swap': switchMember(t, false); break
      case 'reprice': return reprice(t)
      case 'deliver': deliver(t); break
      case 'item': return itemDialog(t, i, Number(item))
      case 'copy': {
        const box = $('[data-copy-result]'), text = $('dialog.t22 .text').textContent
        navigator.clipboard?.writeText(text).then(() => { box.textContent = '已复制，未改变验收状态。' }, () => { box.textContent = '请长按或选中文字复制。' })
        if (!navigator.clipboard) box.textContent = '请选中文字复制。'
        return
      }
      case 'revise': return revision(t)
      case 'revise-confirm': revise(t); break
      case 'talk': t.chat.push(t.draft.trim()); t.draft = ''; break
      case 'new-order': return linkedDraft(t)
      case 'release': case 'cancel': {
        closeSheet(); confirmClose(t, true)
        if (key === 'release') $('[data-t22=cancel-confirm]').dataset.t22 = 'cancel-confirm:release'
        return
      }
      case 'accept': return confirmClose(t, false)
      case 'cancel-confirm': case 'accept-confirm': t.rebid = value === 'release'; finish(t, key === 'cancel-confirm'); break
      case 'pay-fail': t.notice = '本次结算未完成，仍为待验收。预占保留，未向任何人分账。'; break
      case 'accept-elsewhere':
        if (t.stage !== 'review') return
        finish(t, false); t.otherAcceptance = true
        t.notice = '这批成果已验收，无需再次提交。本页的操作回执尚未查到。'; break
      case 'read-original':
        if (!t.otherAcceptance) return
        t.notice = '暂未查到本页回执。这批成果已验收，无需再次提交。'; break
      case 'accept-unknown': t.pendingAccept = true; break
      default: return
    }
    if (t.stage === 'running') task().phase = '办理中'
    closeSheet(); repaint(page, key === 'talk' ? '[data-talk]' : key === 'side' ? (!i && t.issue === 'none' && !t.only ? '[data-single]' : `[data-t22="side:${i}"]`) : null)
  }
  document.addEventListener('click', e => {
    const el = e.target.closest('[data-t22]')
    if (!el) return
    e.preventDefault(); e.stopImmediatePropagation()
    if (!el.disabled && el.isConnected) action(el)
  }, true)
  document.addEventListener('change', ({ target: el }) => {
    if (el.matches('[data-opt^="access:"]')) $('[data-t22=swap]').disabled = !!$('[data-opt^="access:"]:not(:checked)')
    else if (el.matches('[data-opt]') && edit) changeOption(el)
    else if (el.matches('[data-single]')) {
      task().assignmentCandidate = el.value
      if (plan().pausedSingle) return repaint(page, '[data-single]')
      $('[data-t22=single]').textContent = `确认${el.selectedOptions[0].text.split(' · ')[0]}单人办理 · ${single(plan())} 文`
    } else if (el.matches('[data-revision]')) impact(plan())
    else if (el.matches('.t22 [name=venue]')) $('[data-t22=answer]').disabled = false
  })
  document.addEventListener('input', ({ target: el }) => {
    if (el.matches('[data-instruction]')) $('[data-t22=revise-confirm]').disabled = !el.value.trim()
    if (el.matches('[data-talk]')) { plan().draft = el.value; $('[data-t22=talk]').disabled = !el.value.trim() }
  })

  function repaint(next = page, selector) {
    if (page !== next) go(next)
    else render()
    const target = selector && $(selector) || $('.t22 [data-heading]')
    focus(target)
  }
  function mountEntry() {
    if (params.get('team') === 'off') return
    const host = page === 'home' ? $('.overview-start-copy') : $('.draft-recovery')
    const icon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><circle cx="9" cy="7" r="3.5"/><path d="M2 20v-2a7 6 0 0 1 14 0v2M16 4a3.5 3.5 0 0 1 0 7m2 2a6 6 0 0 1 4 5v2"/></svg>'
    host?.insertAdjacentHTML('beforeend', `<div class="t22 t22-entry">${btn('examples', icon + '分工办理示例', 'link', 'aria-haspopup="dialog"')}</div>`)
  }
  function mountTeam(t) {
    if (page === 'chat') {
      const host = $('.bounty-discussion-panel')
      host.innerHTML = `<div class="t22" id="t22-thread"><div class="stack">${thread(t)}</div></div>`
      $('.panel-chat .bounty-panel')?.remove()
      return
    }
    const root = page === 'detail' ? $('.modal-task-info') : $('.formal-results-page,.unified-results,.baseline-page')
    if (!root) return
    const view = active(t) ? `<section class="panel stack">${title(summary(t))}<p>${esc(task().title)}</p><p>${names(t)} · 主责 ${person(t.ids[0])}</p>
      ${row(btn('thread', t.stage === 'question' ? '前往原议事决定' : t.stage === 'review' ? '查看成果并验收' : terminal(t) ? '查看办理与收支记录' : '继续议事', 'primary'))}
      ${t.disconnected || t.pendingAccept ? note('请回到议事核对最新状态。', true) : progress(t)}</section>` : proposal(t)
    root.innerHTML = `<div class="t22 stack" id="t22-main">${view}</div>`
  }
  function mountList() {
    for (const { key, ctx } of listedMatters()) {
      const t = ctx.task.team22
      if (!t || !active(t)) continue
      const hit = $(`[data-matter-key="${CSS.escape(key)}"]`)
      const host = hit?.closest('.overview-item,.task-card')
      if (!host) continue
      const copy = $('.overview-item-copy,.task-meta', host)
      const status = document.createElement('small'); status.textContent = summary(t); copy?.append(status)
      if (page === 'messages' && t.stage === 'question') {
        hit.textContent = '前往原议事决定'
        delete hit.dataset.action
        hit.dataset.t22 = 'open-thread'
      }
    }
  }
  function mountAssets() {
    if (!['全部', '成果'].includes(state.workspaceFilter || '全部')) return
    const list = $('.treasure-file-list')
    if (!list) return
    const query = state.workspaceQuery?.trim() || ''
    for (const { key, ctx } of listedMatters()) {
      const t = ctx.task.team22
      if (!t?.batches?.length || ![ctx.task.title, ...goals(t)].join(' ').includes(query)) continue
      $('.all-empty', list)?.remove()
      const box = document.createElement('div'); box.className = 't22'
      box.innerHTML = `<section class="panel stack"><strong>${esc(ctx.task.title)} · 正式成果</strong><p>${goals(t).join('、')} · 第 ${t.batches.length} 批</p>${btn('open-thread', t.stage === 'review' ? '回原议事验收' : '查看正式记录', '', 'data-matter-key="' + esc(key) + '"')}</section>`
      list.prepend(box)
    }
  }
  function decorate() {
    if (page === 'home' || page === 'create') mountEntry()
    if (page === 'detail' && (!plan() || plan().stage === 'choose')) detect()
    const t = plan()
    if (t && (active(t) || awaitingAssignment()) && ['detail', 'chat', 'results'].includes(page)) mountTeam(t)
    if (['home', 'tasks', 'messages'].includes(page)) mountList()
    if (page === 'workspace') mountAssets()
    persist()
  }
  const baseRender = render
  render = function () {
    edit = null
    baseRender()
    decorate()
  }
  decorate()
})
