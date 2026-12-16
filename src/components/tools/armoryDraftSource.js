import { validCode } from './madeTool.js'
import { findToolMakers, makerInstruction } from './armoryIdeas.js'

const digest = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value)
const revision = value => Number.isSafeInteger(Number(value)) && Number(value) > 0 && String(Number(value)) === String(value)
const unavailable = () => new Error('暂时无法核对草稿，请回兵工坊重新选择。')
const changed = () => Object.assign(new Error('草稿已有变化。补充文字已保留，请先核对新版本。'), { code: 'DRAFT_CHANGED' })

// Only the author-facing basics command is available here. The chat transport cannot invoke it.
export function armoryDraftSource (api, updated) {
  async function load (code, signal) {
    if (signal.aborted || !validCode(code)) throw unavailable()
    const d = await api.get(`/my-tools/${code}/draft`, {}, { needAuth: true, autoLoading: false, signal })
    if (!revision(d?.revision) || !digest(d.draftSha) || !d.document?.title || typeof d.document.description !== 'string') throw unavailable()
    return d
  }
  async function resolve (ref, agent, signal) {
    const d = await load(ref.code, signal)
    if (String(d.revision) !== String(ref.revision) || d.draftSha !== ref.draftSha || d.document.title !== ref.title ||
      makerInstruction(ref.code, d) !== ref.text) throw changed()
    await verifyMaker(agent, signal)
    return d
  }
  async function verifyMaker (agent, signal) {
    const { available } = await findToolMakers([agent], api, { needAuth: true, autoLoading: false, signal })
    if (signal.aborted || !available.has(agent.agentId)) throw new Error('暂时无法确认这位好汉的制作能力，请稍后重试。')
  }
  async function prepare (ref, agent, signal, note) {
    const d = await resolve(ref, agent, signal)
    if (d.document.operation !== 'idea') throw new Error('只有待完善的想法可以补入文字。')
    const before = d.document.description
    return { before, description: [before, note.trim()].filter(Boolean).join('\n') }
  }
  async function latest (ref, agent, signal, note) {
    const d = await load(ref.code, signal)
    if (!ref.idea || d.document.operation !== 'idea' || Number(d.revision) <= Number(ref.revision)) throw unavailable()
    const next = { ...ref, title: d.document.title, revision: d.revision, draftSha: d.draftSha, text: makerInstruction(ref.code, d) }
    await verifyMaker(agent, signal)
    const before = d.document.description
    const included = before === note || before.endsWith(`\n${note}`)
    const description = included ? before : [before, note].filter(Boolean).join('\n')
    return { latest: next, preview: note ? { before, description } : null }
  }
  async function save (ref, agent, signal, description) {
    const d = await resolve(ref, agent, signal)
    const text = description.trim()
    if (d.document.operation !== 'idea' || !text || text.length > 1200 || text === d.document.description.trim()) throw new Error('请核对补入内容，简介限 1200 字。')
    let result
    try {
      result = await api.post(`/my-tools/${ref.code}/basics`, { revision: d.revision, title: d.document.title, description: text },
        { needAuth: true, autoLoading: false, signal })
    } catch (e) {
      if (e.status === 409) throw changed()
      throw new Error('保存结果待确认，请先回兵工坊核对，不要重复提交。')
    }
    let fresh
    try { fresh = await load(ref.code, signal) } catch { throw new Error('暂时无法读回保存结果，请回兵工坊核对。') }
    if (Number(result?.revision) !== Number(d.revision) + 1 || String(fresh.revision) !== String(result.revision) ||
      fresh.draftSha === d.draftSha || fresh.document.operation !== 'idea' || fresh.document.title !== ref.title || fresh.document.description !== text) throw new Error('保存后版本或内容有变化，请先回兵工坊核对，勿重复提交。')
    if (!signal.aborted) updated(ref.code, fresh)
    return { ...ref, revision: fresh.revision, draftSha: fresh.draftSha, text: makerInstruction(ref.code, fresh) }
  }
  async function verifyEdit (ref, agent, signal, description) {
    const d = await load(ref.code, signal)
    if (Number(d.revision) !== Number(ref.revision) + 1 || d.draftSha === ref.draftSha || d.document.operation !== 'idea' ||
      d.document.title !== ref.title || d.document.description !== description) throw changed()
    await verifyMaker(agent, signal)
    if (signal.aborted) throw unavailable()
    updated(ref.code, d)
    return { ...ref, revision: d.revision, draftSha: d.draftSha, text: makerInstruction(ref.code, d) }
  }
  return { resolve, prepare, save, latest, verifyEdit }
}
