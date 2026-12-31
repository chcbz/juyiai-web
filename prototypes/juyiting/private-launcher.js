// All surfaces share the same floating control. Non-discussion pages host the
// existing P07 in a same-origin frame so their forms and scroll positions survive.
const privateLauncher = (() => {
  const params = new URLSearchParams(location.search)
  const embedded = window !== parent && params.get('dock') === '1'
  const prefKey =
    'juyi-inbox:demo-owner-a:' +
    (params.get('scenario') || 'ready') +
    ':' +
    (params.get('crew') || 'all')
  if (params.get('reset') === '1')
    try {
      sessionStorage.removeItem(prefKey)
    } catch {}
  let button,
    frame,
    shade,
    show,
    prefs,
    open = false
  function readPrefs() {
    try {
      return JSON.parse(sessionStorage.getItem(prefKey)) || {}
    } catch {
      return {}
    }
  }
  function store(patch) {
    prefs = { ...readPrefs(), ...patch }
    try {
      sessionStorage.setItem(prefKey, JSON.stringify(prefs))
    } catch {}
    update()
    if (embedded) parent.privateLauncher.update()
  }
  // The demo starts with replies, not just a number. P07 materializes these
  // into the corresponding local topics the first time the dock is loaded.
  function samples() {
    if (params.has('crew')) return []
    const rows = [{ id: '4', messages: ['读书计划整理好了，要一起看看吗？'] }]
    if (params.get('scenario') === 'inbox')
      rows.push(
        {
          id: '4',
          object: 'ledger',
          messages: [
            '最近几笔开支可以按日期分组。',
            '要不要在首页加上月预算？',
          ],
        },
        {
          id: '4',
          object: 'reader',
          messages: ['这一回的出场人物，我整理出了一份清单。'],
        },
        { id: '3', messages: ['出游清单拟好了，一起看看吧。'] },
      )
    return rows
  }
  const countLabel = (n) => (n > 99 ? '99+' : String(n || ''))
  function update() {
    prefs = readPrefs()
    if (!button) return
    const count = (prefs.replies ?? samples()).reduce(
      (n, r) => n + (r.count ?? r.messages.length),
      0,
    )
    button.querySelector('sup').textContent = countLabel(count)
    button.setAttribute('aria-expanded', String(open))
    button.title = button.ariaLabel = count ? `密议，${count} 条未读` : '密议'
    const header = innerWidth < 800 && typeof page !== 'undefined' && ['create', 'detail'].includes(page)
      ? document.querySelector('.production-page-header') : null
    const host = header || document.body
    if (host !== button.parentNode) host.append(button)
    button.hidden = open
    button.dataset.side = prefs.side || 'right'
    let floor = 22
    for (const el of document.querySelectorAll(
      '.workbench-mobile-nav,.hall-chat-composer,.reader-footer,.overview-quick-request',
    )) {
      const r = el.getBoundingClientRect()
      if (
        r.height &&
        r.top > innerHeight * 0.55 &&
        r.top < innerHeight &&
        (prefs.side === 'left' ? r.left < 74 : r.right > innerWidth - 74)
      )
        floor = Math.max(floor, innerHeight - r.top + 14)
    }
    if (shade) {
      const modal = open && innerWidth < 800
      shade.hidden = !modal
      const root = document.querySelector('#app, body > main')
      if (root) root.inert = modal
    }
    const bottom = Math.max(
      floor,
      Math.min(innerHeight - 104, (prefs.y || 0) * innerHeight),
    )
    button.style.bottom = `max(${bottom}px, calc(16px + env(safe-area-inset-bottom)))`
  }
  function reveal(value) {
    const closing = open && !value
    open = value
    if (frame) frame.hidden = !open
    update()
    if (closing) button?.focus({ preventScroll: true })
  }
  function resize(full) {
    frame?.classList.toggle('pm-full', full)
  }
  function openFor(id) {
    openFrame(id)
  }
  function openFrame(id) {
    if (!frame?.isConnected) {
      frame = document.createElement('iframe')
      frame.className = 'pm-frame'
      frame.title = '密议'
      const query = new URLSearchParams({ dock: '1' })
      for (const key of ['scenario', 'crew', 'makers'])
        if (params.has(key)) query.set(key, params.get(key))
      if (id) frame.onload = () => {
        frame.onload = null
        frame.contentWindow.collaboration?.openFor(id)
      }
      frame.src = `index.html?${query}#private`
      shade = document.createElement('div')
      shade.className = 'pm-backdrop'
      shade.onclick = (e) => {
        e.stopPropagation()
        reveal(false)
      }
      document.body.append(shade, frame)
    } else {
      if (id) frame.contentWindow.collaboration?.openFor(id)
      else frame.contentWindow.collaboration?.reopen()
    }
    reveal(true)
  }
  function mount(onOpen) {
    if (embedded || window !== parent) return
    frame = shade = null
    open = false
    show = onOpen || openFrame
    button = document.createElement('button')
    button.id = 'pm-launch'
    button.type = 'button'
    button.innerHTML = `<svg aria-hidden="true" width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linejoin="round" stroke-linecap="round"><path d="M21 11.3c0 4.7-4 8.3-9 8.3-1.4 0-2.8-.3-4-.8L3 20.5l1.5-4.7A7.7 7.7 0 0 1 3 11.3C3 6.6 7 3 12 3s9 3.6 9 8.3Z"/><path d="M8 10h8m-8 4h5"/></svg><sup></sup>`
    document.body.append(button)
    update()
    let start,
      moved = false
    button.onpointerdown = (e) => {
      moved = false
      if (button.parentNode !== document.body) return
      start = { x: e.clientX, y: e.clientY }
      button.setPointerCapture(e.pointerId)
    }
    button.onpointermove = (e) => {
      if (!start || !button.hasPointerCapture(e.pointerId)) return
      if (!moved && Math.hypot(e.clientX - start.x, e.clientY - start.y) < 6)
        return
      moved = true
      button.style.left = `${Math.max(8, Math.min(innerWidth - 56, e.clientX - 24))}px`
      button.style.bottom = `${Math.max(14, Math.min(innerHeight - 100, innerHeight - e.clientY - 24))}px`
    }
    button.onpointerup = (e) => {
      start = null
      if (!moved) return
      button.style.left = ''
      store({
        side: e.clientX < innerWidth / 2 ? 'left' : 'right',
        y: (innerHeight - e.clientY - 24) / innerHeight,
      })
    }
    button.onpointercancel = () => {
      start = null
      button.style.left = ''
      update()
    }
    button.onclick = (e) => {
      e.preventDefault()
      e.stopPropagation()
      if (!moved || !e.detail) show()
    }
    requestAnimationFrame(update)
  }
  function hostTopic() {
    if (typeof page !== 'undefined') {
      if (page === 'reader') return 'reader'
      if (page === 'file' && !state.fileManage)
        return 'file:' + (state.fileId || 'ref-brief')
    }
    if (location.pathname.endsWith('armory-draft.html'))
      return 'tool-' + params.get('tool')
    return null
  }
  // Share only private conversations and local attachment data. Never replace
  // the caller's business state or selection when the panel persists a draft.
  function shared() {
    return typeof state === 'undefined'
      ? null
      : {
          privateChats: state.privateChats,
          collaborators: (state.collaborators ??= {}),
          localFiles: state.localFiles,
          archive: state.archive,
          fileMeta: state.fileMeta,
          reader: state.reader,
          fileId: state.fileId,
          serial,
        }
  }
  function saveChild(seq) {
    serial = Math.max(serial, seq)
    return persist()
  }
  addEventListener('resize', update)
  addEventListener(
    'keydown',
    (e) => {
      if (
        e.key === 'Escape' &&
        open &&
        frame &&
        !document.querySelector('dialog[open]')
      ) {
        e.stopImmediatePropagation()
        reveal(false)
      }
    },
    true,
  )
  if (
    location.pathname.endsWith('armory.html') ||
    location.pathname.endsWith('armory-draft.html')
  ) {
    if (
      window === parent &&
      (location.pathname.endsWith('armory.html') || params.has('makers'))
    )
      store({ makers: params.get('makers') })
    if (params.get('flow') !== 'live') mount()
  }
  return {
    mount,
    openFor,
    store,
    readPrefs,
    samples,
    countLabel,
    reveal,
    resize,
    update,
    hostTopic,
    shared,
    saveChild,
    embedded,
    get open() {
      return open
    },
  }
})()
window.privateLauncher = privateLauncher
