// Offline prototype: ideas are not executable tool documents.
;(() => {
  const key = 'juyi-armory-ideas-v1'
  const start = document.querySelector('#start')
  const form = document.querySelector('#idea')
  const { title, goal } = form.elements
  const list = document.querySelector('#ideas')
  const feedback = document.querySelector('#feedback')
  let ideas = [],
    editing = null
  try {
    ideas = JSON.parse(sessionStorage.getItem(key) || '[]')
  } catch {
    feedback.textContent = '无法读取草稿，请检查浏览器存储权限。'
  }

  function edit(i) {
    editing = i
    title.value = ideas[i]?.title || ''
    goal.value = ideas[i]?.goal || ''
    title.setCustomValidity('')
    cards.hidden = start.hidden = true
    form.querySelector('h2').textContent =
      i === null ? '你想做个什么工具？' : '编辑想法'
    form.querySelector('.primary').disabled = !title.value.trim()
    list.hidden = true
    form.hidden = false
    feedback.textContent = ''
    title.focus()
  }
  start.onclick = () => edit(null)
  title.oninput = () => {
    title.setCustomValidity('')
    form.querySelector('.primary').disabled = !title.value.trim()
  }
  form.onreset = () => {
    cards.hidden = start.hidden = list.hidden = false
    form.hidden = true
    feedback.textContent = ''
    renderIdeas()
    start.focus()
  }
  function save(next) {
    try {
      sessionStorage.setItem(key, JSON.stringify(next))
    } catch {
      feedback.textContent = '未能保存。请先复制内容，再检查浏览器存储权限。'
      return false
    }
    ideas = next
    return true
  }
  form.onsubmit = (e) => {
    e.preventDefault()
    if (!title.value.trim()) {
      title.setCustomValidity('请给工具起个名字。')
      title.reportValidity()
      return
    }
    const draft = {
      revision: (ideas[editing]?.revision || 0) + 1,
      id: ideas[editing]?.id || crypto.randomUUID(),
      title: title.value.trim(),
      goal: goal.value.trim(),
    }
    if (!save([draft, ...ideas.filter((_, i) => i !== editing)])) return
    search.value=''
    state.value='all'
    form.reset()
    feedback.textContent =
      '草稿已保存在本标签页。可以现在密议，也可以稍后继续。'
  }
  function renderIdeas(active, mode) {
    list.innerHTML = ideas
      .map(({ title, goal }, i) => {
        let detail = active === i && mode === 'chat' ? makerChoice() : ''
        if (active === i && mode === 'remove')
          detail = `<div class="detail">确定删除这份草稿？删除后无法恢复。<div class="actions">${btn('erase', '确认删除')}${btn('back', '取消')}</div></div>`
        return `<article data-id="${i}"><div class="head"><h2>${escapeText(title)}</h2><b>待完善</b></div>
        <p>${escapeText(goal || '还没想好细节？让好汉问你几个问题。')}</p>
        <div class="actions">${btn('chat', '密议完善', true)}${btn('edit', '编辑想法')}${btn('remove', '删除')}</div>${detail}</article>`
      })
      .join('')
    filterTools()
  }
  list.onclick = (e) => {
    const button = e.target.closest('button')
    if (!button) return
    const i = Number(button.closest('article').dataset.id)
    const mode = button.dataset.action
    feedback.textContent = ''
    if (mode === 'discuss' || (mode === 'chat' && !needsMakerChoice())) {
      if (
        !ideas[i].id &&
        !save(
          ideas.map((item, index) =>
            index === i ? { ...item, id: crypto.randomUUID() } : item,
          ),
        )
      )
        return
      discussTool(ideas[i], '密议完善')
      return
    }
    if (mode === 'edit') return edit(i)
    if (mode === 'erase' && !save(ideas.filter((_, index) => index !== i)))
      return
    renderIdeas(i, mode)
    list.querySelector('textarea')?.focus()
  }
  renderIdeas()
})()
