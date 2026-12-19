// Offline content providers. The private conversation never interprets a tool or a file.
const collaborationContent = (() => {
  const ideaStore = 'juyi-armory-ideas-v1'
  const ledgerStore = 'juyi-ledger-example-v1'
  const read = (key, fallback) =>
    JSON.parse(sessionStorage.getItem(key)) ?? fallback
  const tools = () =>
    read(
      'juyi-armory-prototype-v2',
      ['报名费均摊器', '图片生成', '活动准备清单'].map((title) => ({ title })),
    )
  const ideas = () => read(ideaStore, [])
  const ledger = () =>
    read(ledgerStore, { rev: 2, added: [], budget: false, blue: false })
  const icons = {
    ledger: 'M5 3h14v18H5zM8 3v18m3-13h5m-5 4h4',
    book: 'M12 6Q6 3 2 5v15q4-2 10 0 6-2 10 0V5q-4-2-10 1v14',
    file: 'M5 3h9l5 5v13H5zM14 3v6h5M9 13h6m-6 4h4',
    utensils: 'M4 3v5q3 6 6 0V3M7 3v18M19 21V3q-5 4-4 11h4',
    bus: 'M4 5Q12 1 20 5v14H4zM4 12h16M7 16h1m8 0h1M6 19v2m12-2v2',
    'shopping-basket': 'M2 10h20l-3 10H5zM6 10l4-7m8 7-4-7M10 14v2m4-2v2',
    receipt: 'M5 3h14v18l-4-2-3 2-3-2-4 2zM9 8h6m-6 5h4',
  }
  const ic = (key) =>
    `<svg aria-hidden="true" viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round"><path d="${icons[key]}"/></svg>`
  function ledgerView(s) {
    const money = (n) =>
      n.toLocaleString('en-US', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })
    const entries = [
      ...s.added.map((n) => ['receipt', '其他支出', '刚刚', n]),
      ['utensils', '午餐', '今天 12:30', 38],
      ['bus', '地铁', '今天 08:15', 6],
      ['shopping-basket', '超市采购', '昨天 18:20', 126.5],
    ]
    const added = s.added.reduce((sum, n) => sum + n, 0)
    return `<div class="ledger"><div class="land" data-color="${s.blue ? 'blue' : 'green'}"><svg viewBox="0 0 440 168" aria-hidden="true"><circle cx="359" cy="48" r="24" fill="#f6dfb3"/><path fill="#bcd6c6" opacity=".26" d="M90 166L221 85 246 94 304 40 323 60 340 55 370 77 410 42 440 59V168Z"/><path fill="#cce2d1" opacity=".25" d="M120 168L248 127 284 92 317 106 377 79 391 83 440 60V168Z"/><path fill="#132e33" opacity=".44" d="M130 168Q254 122 290 132T440 95V168Z"/><path d="M240 70q5-2 9 3 2-6 9-6m8-12q5-2 8 3 3-6 8-5" fill="none" stroke="#f6dfb3"/></svg><small>12 月　/　本月结余</small><div class="sum">¥ ${money(4800 - added)}</div><div class="co-row" data-ui="amounts"><div><small>收入</small><br>¥ 8,000.00</div><div><small>支出</small><br>¥ ${money(3200 + added)}</div></div></div><div class="co-rows">${s.budget ? `<div data-ui="budget">月预算 ¥ 5,000　剩余 ¥ ${money(1800 - added)}<progress max="5000" value="${3200 + added}"></progress></div>` : ''}<div class="co-row" data-ui="recent"><strong class="co-grow">最近明细</strong><button data-co="add" data-ui="entry-add">＋ 记一笔</button></div>${entries.map(([i, t, d, n]) => `<div class="entry co-row"><span class="co-badge">${ic(i)}</span><div class="co-grow">${t}<br><small>${d}</small></div><strong>−${money(n)}</strong></div>`).join('')}</div></div>`
  }
  function changeLedger(doc, change) {
    const next = ledger()
    if (next.rev !== doc.rev) throw Error('草稿版本已变化，请刷新后核对。')
    change(next)
    sessionStorage.setItem(ledgerStore, JSON.stringify(next))
    Object.assign(doc, ledger())
    doc.version = `第 ${doc.rev} 版`
  }
  function ledgerDoc() {
    const doc = ledger()
    return Object.assign(doc, {
      id: 'ledger',
      requiresMaker: true,
      title: '家庭记账本',
      source: '兵工坊',
      back: 'armory.html',
      kind: '工具预览',
      icon: 'ledger',
      initial: '3',
      version: `第 ${doc.rev} 版`,
      seed: [
        '想做个全家都能用的记账本。',
        '首页想先看全家的收支，还是每个人花了多少？',
        '先看本月收支，下面放最近几笔。',
        '已加上本月结余和最近明细。试着记一笔，看看顺不顺手。',
      ],
      suggestions: () => [
        doc.budget ? '隐藏月预算' : '加上月预算',
        doc.blue ? '换回青绿色' : '换成蓝色',
      ],
      render: (root) => {
        root.innerHTML = ledgerView(doc)
      },
      respond(text) {
        const command = text
          .replace(/^(?:请)?(?:帮我)?/, '')
          .replace(/[。！!]$/, '')
          .trim()
        const changes = new Map([
          ['加上月预算', ['budget', true]],
          ['隐藏月预算', ['budget', false]],
          ['换成蓝色', ['blue', true]],
          ['换回青绿色', ['blue', false]],
        ])
        if (!changes.has(command))
          return '草稿未改动。要修改预览，可以说「加上月预算」或「换成蓝色」。发布、删除和收费需单独确认。'
        const [field, value] = changes.get(command)
        if (doc[field] === value) return '预览已经是这个设置，无需重复保存。'
        changeLedger(doc, (next) => {
          next[field] = value
          next.rev++
        })
        return `已保存第 ${doc.rev} 版草稿，记账明细都保留了。`
      },
      action: '发布',
      operate(action, refresh) {
        const add = action === 'add'
        const d = dialog(
          add ? '记一笔 · 其他支出' : '发布家庭记账本？',
          add
            ? '<label>金额（元）<input aria-label="金额" type="number" required min="0.01" max="99999999" step="0.01" value="28.50"></label>'
            : `<p>第 ${doc.rev} 版草稿。仅模拟发布，不会公开工具。</p>`,
          button('取消', 'close-dialog') +
            `<button class="mmd-primary" data-confirm>${add ? '保存到预览' : '模拟发布'}</button>`,
        )
        const input = $('input', d)
        input?.select()
        $('[data-confirm]', d).onclick = () => {
          if (add && !input.reportValidity()) return
          d.close()
          if (!add) return feedback('发布演示完成，未对外公开。')
          try {
            changeLedger(doc, (next) => next.added.unshift(input.valueAsNumber))
            refresh()
          } catch {
            feedback('未能保存，请刷新后核对草稿。')
          }
        }
      },
    })
  }
  function toolDoc(t, i) {
    const idea = i === undefined
    function saveIdea(goal) {
      const all = ideas(),
        current = all.find((a) => a.id === t.id)
      if (!current || current.revision !== t.revision || goal.length > 1200)
        throw Error()
      current.goal = goal.trim()
      current.revision++
      sessionStorage.setItem(ideaStore, JSON.stringify(all))
      const saved = ideas().find((a) => a.id === t.id)
      if (saved?.revision !== current.revision || saved.goal !== current.goal)
        throw Error()
      Object.assign(t, saved)
    }
    return {
      id: idea ? t.id : `tool-${i}`,
      requiresMaker: true,
      title: t.title,
      source: '兵工坊',
      back: 'armory.html',
      kind: idea ? '工具想法' : '工具预览',
      icon: 'ledger',
      get version() {
        return `第 ${t.revision || 1} 版`
      },
      suggestions: () =>
        idea
          ? ['帮我梳理输入', '梳理预期结果']
          : ['怎么简化操作？', '帮我检查输入'],
      greeting: idea
        ? '谁会用这个工具？说说最希望它帮你解决的一个问题。'
        : '先试一试这份草稿。你想改进哪一步？',
      render(root) {
        if (!idea) {
          root.innerHTML = `<iframe title="工具草稿预览" src="armory-draft.html?tool=${i}&embedded=1"></iframe>`
          return
        }
        root.innerHTML = `<section class="co-paper"><h2>${esc(t.title)}</h2><p>${esc(t.goal || '还没有补充说明')}</p><small>仅自己可见 · 还未生成工具</small></section>`
      },
      respond(text) {
        const addition =
          idea &&
          text.match(/^(?:请)?(?:帮我)?补入草稿[：:]\s*(.+)$/)?.[1]?.trim()
        if (addition && !/[?？]|发布|下架|删除|收费|扣费/.test(addition)) {
          const goal = [t.goal, addition].filter(Boolean).join('\n')
          if (goal.length > 1200) return '补入后会超过 1200 字，请先精简草稿。'
          saveIdea(goal)
          return `已补入第 ${t.revision} 版草稿，尚未发布。`
        }
        return /输入/.test(text)
          ? '哪些信息每次都需要填写？固定不变的部分可以设成默认值。'
          : idea
            ? '最后希望直接看到一个结果，还是能保存一份明细？可以把确定的要求补入想法。'
            : '可以把必填项放在最前面，其他设置收起来。你最常用哪一项？'
      },
      ...(idea
        ? {
            action: '编辑想法',
            offer: '补入草稿',
            operate(_, refresh, addition = '') {
              const goal = [t.goal, addition].filter(Boolean).join('\n')
              const d = dialog(
                '编辑想法',
                `<label>想让它做什么？<textarea rows="6" maxlength="1200">${esc(goal)}</textarea></label><p role="status"></p>`,
                button('取消', 'close-dialog') +
                  '<button class="mmd-primary" data-confirm>保存草稿</button>',
              )
              $('[data-confirm]', d).onclick = () => {
                try {
                  if ($('textarea', d).value.length > 1200) {
                    $('[role=status]', d).textContent = '请精简到 1200 字以内。'
                    return
                  }
                  saveIdea($('textarea', d).value)
                  d.close()
                  refresh()
                  feedback('想法已保存到草稿。')
                } catch {
                  $('[role=status]', d).textContent =
                    '保存失败，请复制修改内容并重新核对版本。'
                }
              }
            },
          }
        : {}),
    }
  }
  function bookDoc() {
    return {
      id: 'reader',
      title: '水滸傳',
      source: '典籍阁',
      icon: 'book',
      kind: '典籍共读',
      back: 'index.html#reader',
      initial: '4',
      get version() {
        return `第 ${state.reader?.chapter || 1} 回`
      },
      suggestions: () => ['概括本回', '用白话解释'],
      greeting: '一起读这一回吧。你想了解哪一段？',
      render(root) {
        root.innerHTML = '<div class="co-reader"></div>'
        renderReader(root.firstElementChild)
      },
      respond: () =>
        '同行的人把见闻记下来，把还拿不准的事留待查证。这一段写的是他们怎样整理一路所见。',
    }
  }
  function fileDoc(id) {
    const a = asset(id),
      meta = state.fileMeta[id] || {}
    if (!a || meta.recycled || meta.demoDetailError) return null
    const version = String(meta.demoVersion || (meta.versions?.length || 0) + 1)
    const file =
      asset(meta.versions?.find((v) => String(v.version) === version)?.id) || a
    return {
      id: 'file:' + id,
      title: a.name,
      source: '资料',
      icon: 'file',
      kind: '资料详情',
      back: 'index.html#file',
      initial: '4',
      version: 'v' + version,
      scope: id + ':v' + version,
      suggestions: () => ['提炼要点', '整理待办'],
      greeting: `当前查看的是 v${version}。想先梳理重点，还是列出待办？`,
      render(root) {
        state.fileId = id
        const versions = meta.demoHistory
          ? Array.from({ length: 102 }, (_, i) => 102 - i)
          : [...(meta.versions || []).map((v) => v.version).reverse(), 1]
        root.innerHTML = `<section class="co-paper"><div class="co-row"><strong class="co-grow">${esc(a.name)}</strong><select aria-label="文件版本" data-workspace-version>${versions.map((v) => `<option value="${esc(v)}" ${version === String(v) ? 'selected' : ''}>v${esc(v)}</option>`).join('')}</select>${button('预览', 'preview', `data-id="${esc(file.id)}"`)}</div><div class="treasure-preview">${media(file, true)}</div></section>`
      },
      respond: () =>
        file.id === 'ref-brief'
          ? '面向亲子家庭的自然观察活动，需要准备一张配图、一段介绍和一份活动方案。'
          : '本次讨论只关联当前版本，不改原文件。可以指出希望重点讨论的段落。',
    }
  }
  function list() {
    return [
      ledgerDoc(),
      bookDoc(),
      fileDoc(state.fileId || 'ref-brief'),
      ...ideas().map((t) => toolDoc(t)),
      ...tools().map((t, i) => !t.deleted && toolDoc(t, i)),
    ].filter(Boolean)
  }
  return { list, ic }
})()
