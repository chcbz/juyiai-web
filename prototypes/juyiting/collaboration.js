// A content pane for the existing P07 conversation, not a separate chat application.
const collaboration = (() => {
  const paths = {
    search: 'M17 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0ZM16 16l5 5',
    pin: 'M14 3l7 7-3 1-4 5-1 4-9-9 4-1 5-4zM4 20l5-5',
    back: 'M20 12H4m7-7-7 7 7 7',
    down: 'M6 9l6 6 6-6',
    close: 'M6 6l12 12M18 6 6 18',
    expand: 'M14 4h6v6m0-6-6 6M10 20H4v-6m0 6 6-6',
    split: 'M3 4h18v16H3zM14 4v16',
    chat: 'M21 11a9 8 0 0 1-9 8 12 12 0 0 1-4-.8L3 20l1.5-4A9 8 0 1 1 21 11zM8 10h8m-8 4h5',
    link: 'M10 13a4 4 0 0 0 6 0l4-4a4 4 0 0 0-6-6l-2 2M14 11a4 4 0 0 0-6 0l-4 4a4 4 0 0 0 6 6l2-2',
    plus: 'M5 12h14M12 5v14',
    check: 'M4 12l5 5L20 6',
    next: 'M9 5l7 7-7 7',
  }
  const icon = (k) =>
    `<svg width="18" height="18" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[k]}"/></svg>`
  const control = (a, label, k, extra = '') =>
    `<button type="button" class="co-btn" data-co="${a}" aria-label="${label}" title="${label}" ${extra}>${icon(k)}</button>`
  const avatar = (agent) =>
    `<img class="co-avatar" src="shared/juyiting-portraits/thumbs/${agent.id === '4' ? 'wuyong' : 'linchong'}.webp" alt="">`
  const params = () => new URLSearchParams(location.search)
  const embedded = privateLauncher.embedded
  const host = embedded ? parent.privateLauncher : privateLauncher
  const own = () =>
    commissionAgents.filter(
      (a) => a.owner === commissionViewer && a.status === '在线',
    )
  const preference = privateLauncher.readPrefs
  const defaults = {
    3: { text: '有新想法，随时来找我一起琢磨。', time: '昨天' },
    4: { text: '读书计划整理好了，要一起看看吗？', time: '09:36' },
  }
  let doc,
    source,
    thread,
    agents,
    selected,
    active = false,
    screen,
    mode,
    ratio = 65,
    query = '',
    initial = true
  let unreadAgent,
    pickReason = ''
  const replies = () => preference().replies || []
  const badge = (id) =>
    replies().reduce((n, r) => n + (!id || r.id === id ? r.count : 0), 0)
  const save = (patch) => privateLauncher.store(patch)
  const chatKey = (id, content) =>
    content
      ? JSON.stringify([commissionViewer, content.id, content.scope || '', id])
      : id
  function seedReplies() {
    if (preference().replies) return
    const rows = []
    for (const sample of privateLauncher.samples()) {
      const a = findAgent(sample.id)
      const content =
        sample.object &&
        collaborationContent.list().find((t) => t.id === sample.object)
      if (!a || (sample.object && !content)) continue
      const key = chatKey(a.id, content)
      const ctx = (state.privateChats[key] ??= empty(a))
      if (ctx.messages.length || ctx.histories?.length || ctx.inboxSeen)
        continue
      ctx.topicId ||= 'demo-topic-' + ++serial
      ctx.messages = sample.messages.map((text) => ({ role: 'AGENT', text }))
      rows.push({
        id: a.id,
        topic: ctx.topicId,
        object: content?.id,
        scope: content?.scope,
        version: content?.version,
        title: content?.title,
        kind: content?.kind,
        icon: content?.icon,
        count: sample.messages.length,
        preview: sample.messages.at(-1),
      })
    }
    save({ replies: rows })
  }
  const available = () =>
    params().get('crew') === 'none'
      ? []
      : params().get('crew') === 'one'
        ? own().slice(0, 1)
        : own()
  const findAgent = (id) => agents.find((a) => a.id === id)
  function allowed(bound, target = source) {
    const makers = bound && target?.requiresMaker && preference().makers
    return available().filter(
      (a) => makers !== 'none' && (makers !== 'unknown' || a.id === '3'),
    )
  }
  function prepare() {
    active = false
    thread = doc = source = null
    if (page !== 'private' || (!embedded && !params().has('with'))) return
    const id = embedded ? host.hostTopic() : params().get('with')
    if (id)
      try {
        source = collaborationContent.list().find((t) => t.id === id)
      } catch {}
    if (!embedded && !source) {
      // A missing or deleted object must not fall through to an unrelated chat.
      page = 'mine'
      history.replaceState(null, '', 'index.html#mine')
      setTimeout(() => feedback('找不到这份内容，未关联到密议。'), 0)
      return
    }
    active = true
    state.collaborators ??= {}
    if (initial) {
      initial = false
      mode =
        embedded || ['chat', 'list'].includes(params().get('focus'))
          ? ''
          : 'content'
      screen = 'list'
      agents = available()
      if (!embedded && source?.requiresMaker)
        save({ makers: params().get('makers') })
      seedReplies()
      if (!embedded && params().get('focus') === 'chat') {
        const topic = params().get('unread')
        if (!topic) return startBound(params().get('agent'))
        const item = replies().find(
          (r) =>
            r.topic === topic &&
            r.id === params().get('agent') &&
            r.object === source.id,
        )
        if (item && restoreReply(item)) {
          // This is a one-time jump, not a durable claim that the reply is unread.
          const url = new URL(location.href)
          url.searchParams.delete('unread')
          history.replaceState(null, '', url)
          return
        }
        setTimeout(unavailable, 0)
      }
      if (embedded) restore()
    } else {
      agents = allowed(screen === 'bound' || screen === 'pick')
      if (
        ['ordinary', 'bound'].includes(screen) &&
        selected &&
        findAgent(selected.id)
      )
        select(findAgent(selected.id), screen === 'bound')
    }
    if (!thread) thread = empty()
  }
  function empty(a) {
    return {
      agent: a ? { id: a.id, name: a.name } : { name: '选择好汉' },
      olderMessagesLoaded: true,
      messages: [],
      outputs: [],
      delivery: [],
      chatDraft: '',
      chatFiles: [],
      quote: null,
      pending: false,
    }
  }
  function startBound(explicit) {
    agents = allowed(true)
    const uncertain = source.requiresMaker && preference().makers === 'unknown'
    pickReason = uncertain
      ? '部分好汉的制作技能待核对，请选择已确认的好汉。'
      : ''
    const candidate = explicit
      ? findAgent(explicit)
      : !uncertain &&
        (findAgent(state.collaborators[source.id]) ||
          findAgent(source.initial) ||
          (agents.length === 1 && agents[0]))
    if (candidate) select(candidate, true)
    else {
      if (explicit && agents.length)
        pickReason = '原好汉暂时无法参与，请重新选择。'
      screen = 'pick'
      thread = empty()
      selected = doc = null
    }
  }
  function select(a, bound) {
    if (!a) return
    selected = a
    doc = bound ? source : null
    screen = doc ? 'bound' : 'ordinary'
    agents = allowed(!!doc)
    const key = chatKey(a.id, doc)
    thread = state.privateChats[key] ??= empty(a)
    if (doc) {
      if (
        !thread.seeded &&
        !thread.messages.length &&
        !thread.histories?.length &&
        a.id === doc.initial
      ) {
        thread.messages = (doc.seed || []).map((text, i) => ({
          text,
          role: i % 2 ? 'AGENT' : 'USER',
        }))
      }
      thread.seeded = true
      state.collaborators[doc.id] = a.id
    } else {
      if (
        !thread.messages.length &&
        !thread.chatDraft &&
        !thread.histories?.length &&
        !thread.topicId &&
        !thread.inboxSeen &&
        defaults[a.id]
      )
        thread.messages = [{ role: 'AGENT', text: defaults[a.id].text }]
      thread.olderMessagesLoaded ??= true
      thread.inboxSeen = true
    }
    save({
      last: {
        id: a.id,
        object: doc?.id,
        scope: doc?.scope,
        version: doc?.version,
      },
    })
  }
  function restore() {
    agents = available()
    const last = preference().last
    if (badge()) {
      screen = 'list'
      return
    }
    if (
      last &&
      findAgent(last.id) &&
      (!last.object ||
        (source?.id === last.object &&
          source.scope === last.scope &&
          source.version === last.version &&
          allowed(true).some((a) => a.id === last.id)))
    )
      select(findAgent(last.id), !!last.object)
    else if (agents.length === 1) select(agents[0], false)
    else screen = 'list'
  }
  const editing = () =>
    embedded &&
    parent.document.querySelector('#idea:not([hidden]),.detail [data-field]')
  function route(target, agent, origin, unread, collapsed = false) {
    const query = new URLSearchParams({ with: target.id })
    if (!collapsed) query.set('focus', 'chat')
    for (const key of ['crew', 'scenario'])
      if (params().has(key)) query.set(key, params().get(key))
    if (target.requiresMaker && preference().makers)
      query.set('makers', preference().makers)
    if (unread) query.set('unread', unread)
    if (agent) query.set('agent', agent)
    if (origin) query.set('from', origin)
    persist()
    const dest = `index.html?${query}#private`
    if (editing()) return feedback('请先保存兵工坊中的修改，再切换内容。')
    if (embedded) parent.location.assign(dest)
    else location.assign(dest)
  }
  function chooseContent(switchView) {
    const list = collaborationContent.list()
    const d = dialog(
      switchView ? '切换内容' : doc ? '切换关联内容' : '关联内容',
      `<p>选择一份内容一起看。不同内容的密议和未发消息分别保留。</p>${list.map((t, i) => `<button class="co-option" data-item="${i}">${collaborationContent.ic(t.icon)}<span>${esc(t.title)}<small>${t.source} · ${esc(t.version)}</small></span>${icon((switchView ? source : doc)?.id === t.id ? 'check' : 'next')}</button>`).join('')}`,
      doc && !switchView
        ? '<button data-detach>解除关联，回到普通密议</button>'
        : '',
    )
    d.classList.add('co-picker')
    for (const b of $$('[data-item]', d))
      b.onclick = () => {
        d.close()
        const next = list[Number(b.dataset.item)]
        if (source?.id === next.id) return
        if (switchView && mode === 'content')
          return route(next, null, params().get('from'), null, true)
        route(
          next,
          switchView ? null : conversation().agent.id,
          active ? null : 'private',
        )
      }
    if (doc && !switchView)
      $('[data-detach]', d).onclick = () => {
        d.close()
        enter(selected, false)
      }
  }
  function enter(a, bound) {
    if (!allowed(bound).some((x) => x.id === a?.id))
      return feedback('这位好汉暂时无法参与，请重新选择。')
    query = ''
    select(a, bound)
    persist()
    renderChat()
    updateLayout()
  }
  function list(pick = false) {
    query = ''
    pickReason = ''
    screen = pick ? 'pick' : 'list'
    agents = allowed(pick)
    if (!pick) save({ last: null })
    updateLayout()
  }
  function rowState(a) {
    const c = state.privateChats[a.id]
    const text = c?.chatDraft?.trim()
      ? `[草稿] ${c.chatDraft}`
      : c?.messages.at(-1)?.text ||
        (!c?.inboxSeen && defaults[a.id]?.text) ||
        '还没有密议，聊点什么吧'
    const at = c?.inboxAt || 0
    const time = at
      ? new Date(at).toLocaleTimeString('zh-CN', {
          hour: '2-digit',
          minute: '2-digit',
        })
      : defaults[a.id]?.time || ''
    return {
      a,
      text,
      time,
      at,
      pinned: !!preference().pins?.includes(a.id),
      unread: badge(a.id),
    }
  }
  function drawRows() {
    const pick = screen === 'pick'
    const rows = agents
      .map(rowState)
      .filter((r) => r.a.name.includes(query.trim()))
    if (!pick)
      rows.sort(
        (a, b) =>
          b.pinned - a.pinned ||
          b.at - a.at ||
          b.unread - a.unread ||
          Number(b.a.id) - Number(a.a.id),
      )
    $('.pm-rows').innerHTML =
      rows
        .map(
          ({
            a,
            text,
            time,
            pinned,
            unread,
          }) => `<div class="pm-row ${pinned && !pick ? 'pinned' : ''}">
      <button data-co="person" data-person="${a.id}">${avatar(a)}<span class="pm-info"><span class="pm-title"><strong>${a.name}</strong>${pick && source.requiresMaker && a.id === '3' ? '<em>擅长工具制作</em>' : ''}${!pick ? `<time>${esc(time)}</time>` : ''}</span><span class="pm-last">${esc(pick ? a.ability : text)}</span></span></button>
      ${!pick && unread ? `<button class="pm-unread-btn" data-co="unread" data-agent="${a.id}" aria-label="查看${a.name}的 ${unread} 条未读" title="查看未读来源"><span class="pm-count">${privateLauncher.countLabel(unread)}</span></button>` : ''}
      ${pick ? '' : control('pin', (pinned ? '取消置顶' : '置顶') + a.name, 'pin', `aria-pressed="${pinned}" data-person="${a.id}"`)}
      </div>`,
        )
        .join('') ||
      `<div class="pm-empty">${agents.length ? '没有找到这位好汉。<button data-co="clear">清除搜索</button>' : pick && available().length ? '暂时没有好汉可制作工具。请先启用「工具制作」技能，草稿仍会保留。' : '还没有可密议的好汉。<button data-co="roster">去好汉名册</button>'}</div>`
  }
  function drawUnread() {
    const items = replies().filter((r) => r.id === unreadAgent.id)
    const pane = $('.pm-list')
    pane.dataset.view = 'unread'
    pane.innerHTML = `<div class="pm-top">${control('inbox', '返回密议列表', 'back')}<strong>${esc(unreadAgent.name)} · 未读消息</strong>${topControls()}</div>
      <div class="pm-body">${items
        .map(
          (
            r,
          ) => `<button class="pm-source" data-co="reply" data-topic="${esc(r.topic)}">
        ${r.object ? collaborationContent.ic(r.icon || 'file') : icon('chat')}
        <span class="pm-info"><span class="pm-title"><strong>${esc(r.title || '普通密议')}</strong></span>
        ${r.object ? `<small>${esc(r.kind)} · ${esc(r.version)}</small>` : ''}<span class="pm-last">${esc(r.preview)}</span></span>
        <span class="pm-count" aria-label="${r.count} 条未读">${privateLauncher.countLabel(r.count)}</span>${icon('next')}</button>`,
        )
        .join('')}</div>`
  }
  const unavailable = () =>
    feedback('暂时无法核对这条消息的来源或版本，未读仍保留。')
  function restoreReply(item) {
    const target = item.object ? source : null
    if (
      target?.id !== item.object ||
      target?.scope !== item.scope ||
      target?.version !== item.version
    )
      return false
    const a = allowed(!!target).find((a) => a.id === item.id)
    const ctx = state.privateChats[chatKey(item.id, target)]
    if (
      !a ||
      !ctx ||
      (ctx.topicId !== item.topic && !selectConversationTopic(ctx, item.topic))
    )
      return false
    select(a, !!target)
    return true
  }
  function openReply(topic) {
    const item = replies().find(
      (r) => r.id === unreadAgent.id && r.topic === topic,
    )
    if (!item) return unavailable()
    if (item.object && item.object !== source?.id) {
      const target = collaborationContent
        .list()
        .find(
          (t) =>
            t.id === item.object &&
            t.scope === item.scope &&
            t.version === item.version,
        )
      if (!target || !allowed(true, target).some((a) => a.id === item.id))
        return unavailable()
      return route(target, item.id, null, topic)
    }
    if (!restoreReply(item)) return unavailable()
    persist()
    renderChat()
    updateLayout()
  }
  function markVisible() {
    if (
      !active ||
      !host.open ||
      document.hidden ||
      !['ordinary', 'bound'].includes(screen) ||
      $('dialog[open]')
    )
      return
    const rows = replies()
    const row = rows.find(
      (r) =>
        r.id === selected.id &&
        r.object === doc?.id &&
        r.scope === doc?.scope &&
        r.topic === thread.topicId &&
        r.version === doc?.version,
    )
    if (!row) return
    const m = $('.hall-messages')
    const last = $$('.hall-message.AGENT .message-content', m).at(-1)
    if (
      !last ||
      !m.clientHeight ||
      m.scrollHeight - m.clientHeight - m.scrollTop > 2
    )
      return
    const box = last.getBoundingClientRect(),
      view = m.getBoundingClientRect()
    if (!box.height || box.bottom <= view.top || box.top >= view.bottom) return
    save({ replies: rows.filter((r) => r !== row) })
    $('.co-identity [data-co=inbox]')?.classList.toggle('pm-unread', !!badge())
  }
  document.addEventListener('visibilitychange', markVisible)
  document.addEventListener('close', markVisible, true)
  const topControls = () =>
    control(
      'solo',
      mode === 'chat' ? '恢复面板' : '放大密议',
      mode === 'chat' ? 'split' : 'expand',
    ) + control('collapse', '收起密议', 'close')
  function drawList() {
    const pick = screen === 'pick'
    const candidate =
      source && (state.collaborators[source.id] || source.initial)
    const last =
      !(source?.requiresMaker && preference().makers === 'unknown') &&
      allowed(true).find((a) => a.id === candidate)
    const content =
      source && agents.length
        ? `<${pick ? 'div' : 'button data-co="topic"'} class="pm-topic">${collaborationContent.ic(source.icon)}<span>${esc(source.title)}<small>${pick ? '只带入当前内容，不转发其他对话' : last ? `与${last.name}继续密议` : '围绕这份内容密议'}</small></span>${pick ? '' : icon('next')}</${pick ? 'div' : 'button'}>`
        : ''
    $('.pm-list').dataset.view = screen
    $('.pm-list').innerHTML =
      `<div class="pm-top">${pick ? control('inbox', '返回密议列表', 'back') : ''}<strong>${pick ? '选择密议好汉' : '密议'}</strong>${topControls()}</div>
      <div class="pm-body">${agents.length ? `<label class="pm-search">${icon('search')}<input type="search" aria-label="搜索好汉" placeholder="搜索好汉" value="${esc(query)}"></label>` : ''}${content}${pick && pickReason ? `<p role="status">${pickReason}</p>` : ''}<div class="pm-caption">${pick ? '可选好汉' : '我的好汉'} · ${agents.length}</div><div class="pm-rows"></div></div>`
    const input = $('.pm-search input')
    if (input)
      input.oninput = () => {
        query = input.value
        drawRows()
      }
    drawRows()
  }
  function updateLayout() {
    const panel = $('.co-panel')
    if (!panel) return
    const listing = ['list', 'pick', 'unread'].includes(screen)
    panel.dataset.mode = embedded ? 'frame' : mode
    panel.dataset.screen = listing ? 'list' : 'chat'
    panel.style.setProperty('--co-size', ratio + '%')
    $('.co-handle')?.setAttribute('aria-valuenow', ratio)
    if (listing) {
      if (
        !$('.pm-list').children.length ||
        $('.pm-list').dataset.view !== screen
      )
        screen === 'unread' ? drawUnread() : drawList()
    } else $('.pm-list').replaceChildren()
    if (embedded) host.resize(mode === 'chat')
    else privateLauncher.reveal(mode !== 'content')
    for (const b of $$('.co-panel [data-co=solo]')) {
      b.title = b.ariaLabel = mode === 'chat' ? '恢复面板' : '放大密议'
      b.innerHTML = icon(mode === 'chat' ? 'split' : 'expand')
    }
    const phone = !embedded && innerWidth < 800 && mode !== 'content'
    if ($('.co-work')) $('.co-work').inert = phone
    if (!listing && badge()) {
      $('.hall-messages')?.addEventListener('scroll', markVisible)
      requestAnimationFrame(markVisible)
    }
  }
  function reopen() {
    mode = ''
    if (screen === 'list' || badge() || !selected) {
      query = ''
      restore()
      $('.pm-list').replaceChildren()
    }
    if (['bound', 'ordinary'].includes(screen)) renderChat()
    updateLayout()
    requestAnimationFrame(() => {
      const m = $('.hall-messages')
      if (m && !m.scrollTop && !m.dataset.resumeTop) m.scrollTop = m.scrollHeight
    })
  }
  function collapse() {
    mode = 'content'
    persist()
    if (embedded) {
      host.reveal(false)
      return
    }
    updateLayout()
  }
  function mount() {
    if (!active) {
      if (!['private', 'login'].includes(page)) privateLauncher.mount()
      return
    }
    const panel = $('.panel-private')
    panel.classList.add('co-panel')
    const discussion = $('.discussion-panel', panel)
    discussion.insertAdjacentHTML(
      'afterbegin',
      `<div class="pm-grip" aria-hidden="true"></div><section class="pm-list" aria-label="密议会话列表"></section>`,
    )
    let start
    const grip = $('.pm-grip')
    grip.onpointerdown = (e) => {
      start = e.clientY
      grip.setPointerCapture(e.pointerId)
    }
    grip.onpointerup = (e) => {
      const delta = e.clientY - start
      if (delta > 36) {
        if (mode !== 'chat') return collapse()
        mode = ''
      } else if (delta < -36) mode = 'chat'
      updateLayout()
    }
    if (!embedded) {
      privateLauncher.mount(reopen)
      document.title = `${source.title} · ${source.source} · 聚义AI（离线示例）`
      const fromPrivate = params().get('from') === 'private'
      panel.insertAdjacentHTML(
        'afterbegin',
        `<section class="co-work" aria-label="${esc(source.kind)}"><header class="co-head">
      <a href="${fromPrivate ? 'index.html#private' : source.back}" aria-label="返回${fromPrivate ? '密议' : source.source}" class="co-btn">${icon('back')}</a>
      <span class="co-source">${source.source} ${icon('next')}</span>
      <button class="co-name" data-co="attach" title="切换内容"><strong>${esc(source.title)}</strong>${icon('down')}</button>
      <span class="co-grow"></span>${source.action ? `<button class="co-primary" data-co="operate">${source.action}</button>` : ''}
      </header><div class="co-scroll"><div class="co-meta"><strong>${source.kind}</strong><span class="co-version"></span><small>离线示例</small></div><div class="co-stage"></div></div></section>
      <div class="co-handle" role="separator" aria-label="调整分栏宽度" aria-orientation="vertical" tabindex="0" aria-valuemin="40" aria-valuemax="75"></div><div class="pm-shade" data-co="collapse"></div>`,
      )
      const handle = $('.co-handle')
      function resize(percent) {
        ratio = Math.round(Math.max(40, Math.min(75, percent)))
        updateLayout()
      }
      handle.onpointerdown = (e) => handle.setPointerCapture(e.pointerId)
      handle.onpointermove = (e) => {
        if (handle.hasPointerCapture(e.pointerId))
          resize((e.clientX * 100) / panel.clientWidth)
      }
      handle.onkeydown = (e) => {
        if (['ArrowLeft', 'ArrowRight'].includes(e.key)) {
          e.preventDefault()
          resize(ratio + (e.key === 'ArrowLeft' ? -3 : 3))
        }
      }
      handle.ondblclick = () => resize(65)
      refresh()
    }
    updateLayout()
  }
  function refresh() {
    if (!embedded) {
      if (doc && screen === 'bound' && preference().last?.object === doc.id)
        save({ last: { ...preference().last, version: doc.version } })
      $('.co-version').textContent = source.version
      source.render($('.co-stage'))
    }
    decorateChat()
  }
  const positions = new WeakMap()
  let positionEvents
  function retainPosition(panel, topic) {
    positionEvents?.abort()
    positionEvents = new AbortController()
    const { signal } = positionEvents
    const input = $('.composer-textarea', panel), box = $('.hall-messages', panel)
    const saved = positions.get(topic) || {}
    positions.set(topic, saved)
    const caret = () => {
      saved.start = input.selectionStart
      saved.end = input.selectionEnd
    }
    for (const event of ['input', 'select', 'keyup', 'pointerup', 'blur'])
      input.addEventListener(event, caret, { signal })
    if (input.value && saved.start != null) input.setSelectionRange(saved.start, saved.end)
    const track = () => {
      if (!box.clientHeight) return
      saved.top = box.scrollHeight - box.scrollTop - box.clientHeight > 24 ? box.scrollTop : null
    }
    box.addEventListener('scroll', track, { signal })
    delete box.dataset.resumeTop
    if (saved.top != null) {
      box.dataset.resumeTop = saved.top
      box.scrollTop = saved.top
    }
  }
  function decorateChat() {
    if (page !== 'private') return
    if (!active) {
      const bar = $('.chat-panel .toolbar-actions')
      if (bar && !$('[data-co=attach]', bar))
        bar.insertAdjacentHTML(
          'afterbegin',
          control('attach', '关联内容', 'link'),
        )
      return
    }
    if (!selected || !['bound', 'ordinary'].includes(screen)) return
    const panel = $('.chat-panel'),
      toolbar = $('.panel-toolbar', panel)
    $('.co-identity', panel)?.remove()
    toolbar.insertAdjacentHTML(
      'afterbegin',
      `<div class="co-identity">${control('inbox', '返回密议列表', 'back')}<button data-co="agent" aria-label="切换密议好汉">${avatar(selected)}<strong>${selected.name}</strong>${icon('down')}</button></div>`,
    )
    $('.co-identity [data-co=inbox]', toolbar).classList.toggle(
      'pm-unread',
      !!badge(),
    )
    const actions = $('.toolbar-actions', toolbar)
    $$('[data-co]', actions).forEach((b) => b.remove())
    actions.insertAdjacentHTML('beforeend', topControls())
    $('.co-reference', panel)?.remove()
    const label = doc
      ? `${esc(doc.title)} · ${esc(doc.version)}`
      : source
        ? `关联当前内容：${esc(source.title)}`
        : '关联内容'
    toolbar.insertAdjacentHTML(
      'afterend',
      `<button class="co-reference" data-co="${source && !doc ? 'bind' : 'attach'}" title="${doc ? '切换或解除关联' : '关联内容'}">${icon('link')}<span>${label}</span>${icon(doc ? 'down' : 'plus')}</button>`,
    )
    retainPosition(panel, thread)
    $('.composer-textarea', panel).placeholder =
      `和${selected.name}说说你的想法…`
    $('.co-chips', panel)?.remove()
    if (doc)
      $('.hall-chat-composer', panel).insertAdjacentHTML(
        'beforebegin',
        `<div class="co-chips">${doc
          .suggestions()
          .map((s) => `<button data-co="suggest">${esc(s)}</button>`)
          .join('')}</div>`,
      )
    if (!thread.messages.length) {
      const m = $('.hall-messages .mmd-pending', panel)
      if (m) m.textContent = doc?.greeting || `可以直接和${selected.name}聊聊。`
    }
    $('.co-offer', panel)?.remove()
    const last = thread.messages.at(-2)
    if (
      doc?.offer &&
      !thread.messages.at(-1)?.saved &&
      last?.role === 'USER' &&
      !last.files?.length &&
      !doc.suggestions().includes(last.text)
    )
      $('.hall-message.AGENT:last-of-type', panel)?.insertAdjacentHTML(
        'beforeend',
        `<button class="co-offer" data-co="supplement">${icon('plus')} ${doc.offer}</button>`,
      )
    updateLayout()
  }
  function respond(ctx, text) {
    if (!active || ctx !== thread || page !== 'private') return false
    if (!doc) {
      ctx.topicId ||= 'demo-topic-' + ++serial
      ctx.inboxAt = Date.now()
      return false
    }
    const oldVersion = doc.version
    let response
    try {
      response = doc.respond(text)
    } catch {
      response = '草稿未能保存，请先核对最新版本。'
    }
    ctx.messages.push({
      role: 'AGENT',
      text: response,
      saved: doc.version !== oldVersion,
    })
    if (doc.version !== oldVersion) refresh()
    persist()
    renderChat()
    return true
  }
  function received(ctx) {
    if (!active || !ctx.inboxAt) return
    ctx.inboxAt = Date.now()
    const rows = replies()
    const row = rows.find(
      (r) => r.id === ctx.agent.id && !r.object && r.topic === ctx.topicId,
    )
    if (row) rows.splice(rows.indexOf(row), 1)
    rows.unshift({
      id: ctx.agent.id,
      topic: ctx.topicId,
      count: (row?.count || 0) + 1,
      title: ctx.topicTitle || '普通密议',
      preview: ctx.messages.at(-1).text,
    })
    save({ replies: rows })
    if (screen === 'list') drawRows()
    if (screen === 'unread') drawUnread()
    const back = $('.co-identity [data-co=inbox]')
    if (back) back.classList.toggle('pm-unread', !!badge())
  }
  function escape() {
    if (mode === 'chat') {
      mode = ''
      updateLayout()
    } else if (mode !== 'content') collapse()
  }
  addEventListener('resize', () => {
    if (active) updateLayout()
  })
  document.addEventListener(
    'click',
    (e) => {
      const b = e.target.closest('[data-co]')
      if (!b) return
      e.preventDefault()
      e.stopImmediatePropagation()
      const action = b.dataset.co
      if (action === 'collapse') return collapse()
      if (action === 'solo') {
        mode = mode === 'chat' ? '' : 'chat'
        return updateLayout()
      }
      if (action === 'inbox') return list()
      if (action === 'unread') {
        unreadAgent = findAgent(b.dataset.agent)
        screen = 'unread'
        return updateLayout()
      }
      if (action === 'reply') return openReply(b.dataset.topic)
      if (action === 'clear') {
        const input = $('.pm-search input')
        query = input.value = ''
        drawRows()
        return input.focus()
      }
      if (action === 'roster') {
        if (editing()) return feedback('请先保存兵工坊中的修改，再前往名册。')
        persist()
        return window.top.location.assign('index.html#agents')
      }
      if (action === 'agent') return list(!!doc)
      if (action === 'person')
        return enter(findAgent(b.dataset.person), screen === 'pick')
      if (action === 'pin') {
        const pins = new Set(preference().pins || []),
          id = b.dataset.person
        if (pins.has(id)) pins.delete(id)
        else pins.add(id)
        save({ pins: [...pins] })
        drawRows()
        return
      }
      if (action === 'topic') {
        startBound()
        query = ''
        persist()
        renderChat()
        return updateLayout()
      }
      if (action === 'bind') {
        if (allowed(true).some((a) => a.id === selected.id))
          return enter(selected, true)
        startBound(selected.id)
        return updateLayout()
      }
      if (action === 'attach')
        return chooseContent(b.classList.contains('co-name'))
      if (action === 'suggest') {
        if (thread.chatDraft.trim() || thread.chatFiles.length || thread.quote)
          return feedback('请先处理输入框里的内容，未发送建议。')
        thread.chatDraft = b.textContent
        send()
        return
      }
      if (action === 'supplement')
        return doc.operate(action, refresh, thread.messages.at(-2).text)
      if (action === 'operate' || action === 'add')
        return source.operate(action, refresh)
    },
    true,
  )
  return {
    prepare,
    mount,
    decorateChat,
    respond,
    received,
    escape,
    reopen,
    openFor(id) {
      mode = ''
      const agent = allowed(false).find(a => a.id === id)
      if (!agent) {
        list()
        return feedback('这位好汉暂时无法参与，请重新选择。')
      }
      enter(agent, false)
    },
    get active() {
      return active
    },
    get bound() {
      return active && screen === 'bound'
    },
    get thread() {
      return thread
    },
  }
})()
window.collaboration = collaboration
