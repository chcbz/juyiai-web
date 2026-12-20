'use strict'
// Only the fixed DOM and presentation scopes are shared with the deployed build.
// No production bundle, session or mutation API is used by the prototype.
function mountWorkbench(target, device) {
  const layer =
    target === 'messages'
      ? 'mine'
      : ['private', 'public'].includes(target)
        ? 'chat'
        : target
  const overlay =
    samplePanels[device + '-' + layer]
      ?.replaceAll('../bird.svg', 'assets/bird-v1.svg')
      .replaceAll('./juyiting-portraits/', 'shared/juyiting-portraits/')
      .replaceAll('./static/', 'shared/static/') ??
    hallSurfaces[layer] ??
    hallSurfaces.mine
  const mode =
    device === 'mobile'
      ? 'experience-portrait-command'
      : 'experience-landscape-map'
  document.body.className = document.documentElement.className = ''
  document.body.innerHTML = `<div id="app"><div class="app-container"><div class="app-content"><div class="juyi-hall-entry"><div class="juyi-hall-background">
    <div data-v-450df666 data-v-09132298 tabindex="-1" class="juyi-page has-workbench-dock ${mode} home-overview ${target === 'home' ? '' : 'is-panel-open'}">${hallSurfaces.shell}${target === 'home' ? '' : overlay}</div>
    </div></div></div></div></div>`
  if (target !== 'home') $('.hall-portrait-home').inert = true
  if (layer === 'mine') {
    const destinations = [
      'agents',
      'armory',
      'library',
      'schedules',
      'messages',
      'map',
      'account',
      'help',
    ]
    $$('.mine-grid button').forEach((b, i) => {
      if (destinations[i] === 'armory') b.dataset.armoryLink = 'true'
      else b.dataset.prototypePage = destinations[i]
    })
  }
}
function presentWorkbench() {
  document.title = labels[page] + ' · 聚义AI（离线示例）'
  document.body.dataset.uiRevision = 'workbench-1.16.164'
  const embedded = [
    'tasks',
    'workspace',
    'mine',
    'detail',
    'file',
    'results',
  ].includes(page)
  const panel = $('.floating-panel'),
    overlay = $('.panel-overlay')
  if (panel && overlay) {
    overlay.setAttribute('data-v-450df666', '')
    panel.setAttribute('data-v-450df666', '')
    const full =
      ['chat', 'private', 'public', 'reader'].includes(page) ||
      matchMedia('(pointer:coarse)').matches ||
      innerHeight <= 500
    panel.classList.toggle('layout-full-window', full)
    panel.classList.toggle('layout-center-modal', !full)
    overlay.classList.toggle('is-full-window', full)
    overlay.classList.toggle('is-agent-overlay', page === 'agents')
    if (!embedded && page !== 'map')
      for (const el of $$('.juyi-page > :not(.panel-overlay)')) el.inert = true
  }
  const scopes = {
    '.overview-section': 'f49dcdd7',
    '.personal-workspace': '1bfe7cd3',
    '.agent-panel': 'a05a5b06',
    '.archive-reader,.archive-reader-fullscreen': '5617aed3',
    '.library-tabs': '29383c32',
    '.chat-panel': '20269d0d',
    '.composer-submit': '08eb3b50',
    '.bounty-panel .task-list': 'aaa73c5d',
  }
  for (const [selector, id] of Object.entries(scopes))
    for (const node of $$(selector)) scoped(node, 'data-v-' + id)
  if (page === 'messages') {
    const rows = $$('.overview-list .overview-item')
    const source = document.createElement('template')
    source.innerHTML = hallSurfaces.messages
    const list = source.content.querySelector('.overview-section')
    if (rows.length) list.replaceChildren(...rows)
    else list.innerHTML = '<p role="status">暂时没有需要你处理的事项。</p>'
    scoped(list, 'data-v-f49dcdd7')
    source.content.querySelector(
      '.overview-list-heading .hall-tool',
    ).dataset.action = 'complete-task-refresh'
    $('.all-messages')?.replaceChildren(
      source.content.querySelector('.hall-overview'),
    )
  }
  if (page === 'schedules') {
    $('.panel-return').dataset.prototypePage = 'mine'

  }
  if (!embedded && !['home', 'help'].includes(page))
    $('.workbench-mobile-nav')?.remove()
  if (page === 'private') {
    const input = $('.composer-textarea')
    if (!conversation().toolCard) input.placeholder = '向这位好汉提问或讨论想法…'
    input.maxLength = 1200
    const ctx = conversation()
    const small = $('.chat-panel .context-summary small')
    if (small) small.textContent = '普通密议 / ' + ctx.agent.name
    const triggers = $$('.chat-panel [data-schedule-preview]')
    if (triggers.length) {
      const tools = document.createElement('div')
      tools.className = 'schedule-tools'
      triggers[0].before(tools)
      tools.append(...triggers.reverse())
    }
    if (history.state?.fromArmory)
      $('.panel-return')?.setAttribute('aria-label', '返回兵工坊')
    if (ctx.tool && ctx.chatDraft) {
      const context = document.createElement('small')
      context.className = 'tool-reference'
      context.textContent = '兵工坊 · ' + ctx.tool.title
      input.before(context)
    }
  }
}
function mountRequirementEditor() {
  const root = $('.hall-draft-editor')
  if (!root) return
  const tpl = document.createElement('template')
  tpl.innerHTML = hallSurfaces.create
  root.replaceChildren(
    ...tpl.content.querySelector('.hall-draft-editor').childNodes,
  )
  const form = $('form', root),
    text = $('textarea', form),
    title = $('input', form),
    start = $('.primary', form)
  text.name = 'taskDescription'
  text.value = state.draft
  title.name = 'taskTitle'
  title.value = state.title
  $('details', root).open = !!state.title
  const recovery = $('.draft-recovery', root)
  $('button', recovery).onclick = (e) => {
    e.stopPropagation()
    if (!state.savedPrivateDraft)
      return feedback('当前标签页还没有保存的草稿。')
    const fields = state.savedPrivateDraft.fields
    if (
      (state.draft || state.title || state.draftFiles.length) &&
      !confirm('用已保存的草稿替换当前填写的内容？')
    )
      return
    Object.assign(state, {
      draft: fields.instruction,
      title: fields.title,
      draftFiles: [...fields.inputs],
    })
    render()
  }
  Object.assign($('.quick-material-open', root).dataset, {
    action: 'materials',
    context: 'draft',
  })
  if (state.draftFiles.length)
    $('.draft-materials', root).insertAdjacentHTML(
      'beforeend',
      files(state.draftFiles, 'draft', true),
    )
  const save = $('[type=submit]', form)
  save.type = 'button'
  save.dataset.action = 'complete-draft-save'
  start.dataset.action = 'complete-draft-next'
  function sync() {
    start.disabled = !text.value.trim() && !state.draftFiles.length
  }
  sync()
  text.addEventListener('input', sync)
  form.onsubmit = (e) => {
    e.preventDefault()
    saveDemoDraft()
  }
  form.insertAdjacentHTML(
    'beforeend',
    '<small data-draft-save-status role="status"></small>',
  )
  if (demoDraftSaved())
    $('[data-draft-save-status]', form).textContent =
      '已保存到当前标签页，尚未交办。'
}

function receiveToolDraft() {
  let tool
  try {
    tool = JSON.parse(sessionStorage.getItem('prototype-tool-transfer'))
    sessionStorage.removeItem('prototype-tool-transfer')
  } catch {
    return
  }
  if (!tool?.id || !tool.title) return
  history.replaceState({ ...history.state, fromArmory: true }, '')
  const agent = { id: '3', name: '林冲' }
  const ctx = (state.privateChats[agent.id] ??= {
    agent,
    messages: [],
    outputs: [],
    delivery: [],
    chatDraft: '',
    chatFiles: [],
    quote: null,
    pending: false,
  })
  state.privateAgentId = agent.id
  state.selectedAgent = agent
  if (ctx.toolCard || ctx.chatDraft || ctx.chatFiles.length || ctx.quote || ctx.pending) {
    setTimeout(
      () => feedback('这段密议有未完成的内容，已保留原稿，未带入新工具。'),
      0,
    )
    return
  }
  ctx.tool = tool
  const target = `请使用「工具制作」读取我名下的工具 ${tool.id}（第 ${tool.revision || 1} 版）。如果版本已变化，请先和我核对。`
  ctx.chatDraft =
    target +
    (tool.mode === '密议完善'
      ? `请帮我完善这份想法，一次只问一个必要的问题。确认需求后，请用 edit 提交完整工具，沿用同一工具码和核对过的版本，不新建、不发布。\n工具名称：${tool.title}${tool.goal ? '\n我的想法：' + tool.goal : ''}`
      : '和我讨论如何优化。只修改这份草稿，不发布。')
  if (tool.card) {
    ctx.toolCard = { idea: tool.mode === '密议完善', title: tool.title, revision: tool.revision || 1, text: ctx.chatDraft }
    ctx.chatDraft = ''
    delete ctx.tool
  }
  if (ctx.chatDraft.length > 1200)
    ctx.chatDraft = ctx.chatDraft.slice(0, 1190) + '…（详见草稿）'
}
