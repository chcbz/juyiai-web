// Offline prototype: ideas are not executable tool documents.
(() => {
  const key = 'juyi-armory-ideas-v1'
  const start = document.querySelector('#start')
  const form = document.querySelector('#idea')
  const {title, goal} = form.elements
  const list = document.querySelector('#ideas')
  const feedback = document.querySelector('#feedback')
  let ideas = [], editing = null
  try { ideas = JSON.parse(sessionStorage.getItem(key) || '[]') }
  catch { feedback.textContent = '无法读取草稿，请检查浏览器存储权限。' }

  function edit(i) {
    editing = i
    title.value = ideas[i]?.title || ''
    goal.value = ideas[i]?.goal || ''
    title.setCustomValidity('')
    start.hidden = true
    list.hidden = true
    form.hidden = false
    feedback.textContent = ''
    title.focus()
  }
  start.onclick = () => edit(null)
  title.oninput = () => title.setCustomValidity('')
  form.onreset = () => {
    start.hidden = list.hidden = false
    form.hidden = true
    feedback.textContent = ''
    renderIdeas()
    start.focus()
  }
  function save(next) {
    try { sessionStorage.setItem(key, JSON.stringify(next)) }
    catch { feedback.textContent = '未能保存。请先复制内容，再检查浏览器存储权限。'; return false }
    ideas = next
    return true
  }
  form.onsubmit = e => {
    e.preventDefault()
    if (!title.value.trim()) {
      title.setCustomValidity('请给工具起个名字。')
      title.reportValidity()
      return
    }
    const draft = {title:title.value.trim(), goal:goal.value.trim()}
    if (!save([draft, ...ideas.filter((_, i) => i !== editing)])) return
    form.reset()
    feedback.textContent = '草稿已保存在本标签页。可以现在密议，也可以稍后继续。'
  }
  function renderIdeas(active, mode) {
    list.innerHTML = ideas.map(({title, goal}, i) => {
      let detail = ''
      if (active === i && mode === 'remove') detail = `<div class="detail">确定删除这份草稿？删除后无法恢复。<div class="actions">${btn('erase','确认删除')}${btn('back','取消')}</div></div>`
      if (active === i && mode === 'chat') detail = `<div class="detail">
        <h3>与智多星密议 · 消息预览</h3>
        <small>已选中安装了「工具制作」的好汉。原型不发送消息。</small>
        <label>你可以继续补充<textarea rows="5">请帮我完善「${escapeText(title)}」这份草稿。${goal ? '我的想法是：' + escapeText(goal) : ''}\n请先问我最需要确认的问题，一次问一个。只改这份草稿，不发布。</textarea></label>
        ${btn('back','返回草稿')}
        <details><summary>如果没有合适的好汉</summary>请先为自己的好汉安装「工具制作」。草稿已保留，安装后可回来继续。</details></div>`
      return `<article data-id="${i}"><div class="head"><h2>${escapeText(title)}</h2><b>待完善</b></div>
        <p>${escapeText(goal || '还没想好细节？让好汉问你几个问题。')}</p>
        <div class="actions">${btn('chat','密议完善',true)}${btn('edit','编辑想法')}${btn('remove','删除')}</div>${detail}</article>`
    }).join('')
  }
  list.onclick = e => {
    const button = e.target.closest('button')
    if (!button) return
    const i = Number(button.closest('article').dataset.id)
    const mode = button.dataset.action
    feedback.textContent = ''
    if (mode === 'edit') return edit(i)
    if (mode === 'erase' && !save(ideas.filter((_, index) => index !== i))) return
    renderIdeas(i, mode)
    list.querySelector('textarea')?.focus()
  }
  renderIdeas()
})()
