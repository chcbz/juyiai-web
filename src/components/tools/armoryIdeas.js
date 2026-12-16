// Keep profile reads off the initial list path. Unknown availability is not an installation.
export async function findToolMakers(agents, api, options) {
  const available = new Set()
  let unknown = false
  const queue = agents.values()
  async function check() {
    for (const { agentId } of queue) {
      if (options.signal.aborted) return
      try {
        const profile = await api.get(`/${encodeURIComponent(agentId)}/profile-capabilities`, {}, options)
        if (profile.agentId !== agentId || profile.skills?.status !== 'AVAILABLE') unknown = true
        else if (profile.skills.items.some(s => s.skillKey === 'tool-maker' && s.installationVerified === true && s.runtimeState === 'RUNTIME_READY')) available.add(agentId)
      } catch { unknown = true }
    }
  }
  await Promise.all([check(), check(), check()])
  return { available, unknown }
}

export function makerInstruction(code, { revision, document }) {
  const target = `请使用「工具制作」读取我名下的工具 ${code}（第 ${revision} 版）。如果版本已变化，请先和我核对。仅提问或讨论时只给建议，明确要求修改后再动手。`
  if (document.operation !== 'idea') return `${target}需要修改时只更新这份草稿，不新建、不发布。`
  const template = document.template ? '参考草稿里的 template，先确认真实承办好汉、技能和费用。' : ''
  return `${target}请帮我完善这份想法，一次只问一个必要的问题。${template}确认需求并明确要求制作后，请用 edit 提交完整工具，沿用同一工具码和核对过的版本，不新建、不发布。\n工具名称：${document.title}${document.description ? `\n我的想法：${document.description}` : ''}`
}
