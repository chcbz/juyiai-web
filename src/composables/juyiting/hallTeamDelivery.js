import { reviewVersion } from './hallDeliveryReviewIntent.js'

const text = {
  'notice:1': '通知正文与依据', 'campaign:1': '社群文案与分镜', 'campaign-trio:1': '社群文案、分镜与常见问题',
  base: '初版', change: '变更单', brief: '共同简报', brand: '品牌限制', copy: '社群文案', story: '分镜脚本',
  social: '社群文案', shots: '分镜脚本', questions: '常见问题', faq: '常见问题', merge: '统一合稿',
  card: '事实卡', draft: '初稿', timeline: '分镜稿', answers: '答复草稿', notice: '通知正文', basis: '依据',
  assigned: '等待开工', pending: '等待前序', ready: '等待领取', claimed: '已领取', running: '办理中',
  submitted: '已提交', completed: '已完成', cancelled: '已取消', failed: '办理失败', blocked: '暂时受阻',
  reviewing: '待整批验收', archived: '已归档', HELD: '已预占，尚未扣除', CAPTURED: '已验收，站内分账完成', RELEASED: '已全额释放，未分账',
  MANUAL: '手动选人', RECOMMENDED: '推荐搭配', DELEGATED: '授权主责招募', QUESTION: '等待你的决定',
  TEAM_LIMIT: '已达重办上限，无法重办或换人', FAILED: '有步骤办理失败', DEPENDENCY: '前序步骤尚未完成',
  GRANT_REVOKED: '办理权限已撤回', OFFLINE: '暂时离线，等待原人恢复', RECONCILING: '正在核对原结果',
  PAUSE_NEW: '暂停新步骤', RESUME: '恢复办理', DISABLE_REPLACEMENT: '关闭自动替补', RECOVER_FAILED: '原人重办失败项'
}
export const label = key => Object.hasOwn(text, key) ? text[key] : '待核对'
export function needsTeamAnswer ({ snapshot, stale, pending }) {
  const question = snapshot?.question
  return !stale && !pending && snapshot?.holdState === 'HELD' && snapshot.allowedActions.includes('ANSWER') &&
    Boolean(question?.questionId && question.basisDigest && Array.isArray(question.fields) && question.fields.length)
}
export const leadSlot = template => template === 'notice:1' ? 'base' : 'copy'
export const timeText = value => new Date(Number(value)).toLocaleString('zh-CN', { hour12: false })
export const teamErrors = {
  TEAM_INVALID: '请核对资料、人数、锁定人选和替补条件。', TEAM_CAPABILITY_REQUIRED: '暂不支持此方式，请改用推荐或手选。',
  NOT_ELIGIBLE: '人选不符合本次要求，请核对当前分工。', TEAM_LIMIT: '当前人数或推荐范围受限，请核对交付要求或手选。',
  PLAN_STALE: '方案或人选已变，请重新预览。', DECISION_STALE: '依据已更新，请重新决定。',
  HOLD_UNAVAILABLE: '暂时无法预占，请核对报价和余额。', MANDATE_STALE: '授权已变化或到期，请重新核对。',
  BUDGET_EXCEEDED: '超过预算，请换用较低报价。', REPLACEMENT_BLOCKED: '暂不能换人，请核对原人进展与已采纳成果。',
  ALLOCATION_STALE: '分账已更新，请重新查看成果。', TEAM_UNAVAILABLE: '暂时无法取得方案或报价，请稍后再试。',
  TASK_VERSION_CONFLICT: '事项有更新，请刷新后再决定。'
}
// Signed work uses metered execution limits, not the buyer's quote ceiling.
export function teamRejection (op, body, code) {
  if (op === 'REVISE' || op === 'SWAP_CONFIRM' || (op === 'CONTROL' && body.action === 'RECOVER_FAILED')) {
    if (code === 'NOT_ELIGIBLE') return '团队暂未就绪，请刷新分工后再试。'
    if (code === 'BUDGET_EXCEEDED') return '团队执行额度不足，本次操作未生效。'
  }
  return teamErrors[code]
}
export const versionOf = ({ planId, generation, controlVersion }) => ({ planId, generation, controlVersion })
export const confirmation = ({ taskVersion, requirementRevision, planId, planDigest, quoteId, assignments }) => ({
  taskVersion, requirementRevision, planId, planDigest, quoteId, assignments: assignments.map(({ slot, agentId }) => ({ slot, agentId }))
})
export function impact (plan, targets) {
  const final = plan.nodes.find(n => n.kind === 'FINAL')
  const all = plan.template === 'notice:1' || targets.includes(final.nodeId)
  const ports = targets.map(id => id === 'questions' ? 'faq' : id)
  const changed = final.outputs.filter(p => targets.length && (all || ports.includes(p)))
  return { changed, kept: final.outputs.filter(p => !changed.includes(p)) }
}
const revisionPhrases = { shots: '调整分镜', social: '调整社群', questions: '调整答疑', merge: '调整统一措辞' }
const supportsRevision = (plan, id) => plan?.template === 'notice:1' ? id === 'merge' : Object.hasOwn(revisionPhrases, id)
export function revisionNodes (snapshot) {
  if (!snapshot.allowedActions.includes('REVISE') || !snapshot.deliveryRef) return []
  return snapshot.plan.nodes.filter(({ nodeId }) => supportsRevision(snapshot.plan, nodeId) && snapshot.nodes.some(n => n.nodeId === nodeId))
}
export function revisionExamples (targets) {
  if (!targets.length || targets.some(id => !Object.hasOwn(revisionPhrases, id))) return []
  const examples = [targets.map(id => revisionPhrases[id]).join('；')]
  if (targets.includes('shots')) examples.push(targets.map(id => id === 'shots' ? '请把分镜改为户外场景' : revisionPhrases[id]).join('；'))
  return examples
}
export function revision (snapshot, targets, instruction) {
  const value = instruction.trim()
  if (snapshot.plan?.template === 'notice:1' && value !== revisionPhrases.merge) return null
  if (!snapshot.allowedActions.includes('REVISE') || !snapshot.deliveryRef || !value || [...value].length > 500 ||
    !targets.length || new Set(targets).size !== targets.length ||
    targets.some(id => !supportsRevision(snapshot.plan, id) || !snapshot.nodes.some(n => n.nodeId === id))) return null
  return { taskId: snapshot.taskId, action: 'TEAM_REVISION_V1', ...versionOf(snapshot), deliveryRef: snapshot.deliveryRef,
    targetNodeIds: [...targets].sort(), instruction: value }
}
const viewsValid = rows => Array.isArray(rows) && rows.length >= 2 && rows.every(p => p?.slot && p.agentId && p.name && typeof p.ownedByMe === 'boolean' &&
  Array.isArray(p.inputLabels) && Array.isArray(p.handoffs))
export function priced (view) {
  const { participantsView: people, pricing, totalWen } = view
  if (!viewsValid(people) || !pricing?.feeRevision || !Number.isInteger(pricing.feeBps) || pricing.feeBps < 0 || pricing.feeBps >= 10000 ||
    !reviewVersion(totalWen) || !reviewVersion(pricing.totalFeeWen) || !Array.isArray(pricing.lines) || pricing.lines.length !== people.length ||
    new Set(people.map(p => p.agentId)).size !== people.length || new Set(pricing.lines.map(p => p.slot)).size !== people.length) return false
  let total = 0n, fees = 0n
  for (const line of pricing.lines) {
    if (![line.grossWen, line.netWen, line.feeWen].every(reviewVersion) || line.grossWen === '0' ||
      !people.some(p => p.slot === line.slot && p.agentId === line.agentId) || BigInt(line.grossWen) !== BigInt(line.netWen) + BigInt(line.feeWen)) return false
    total += BigInt(line.grossWen)
    fees += BigInt(line.feeWen)
  }
  return String(total) === totalWen && String(fees) === pricing.totalFeeWen
}
// Use one complete, explicitly allowed roster to read the fee schedule. This is not
// an assignment: only the mandate's full scope is ever authorized. Match distinct
// agents across slots without enumerating the cartesian product of candidate lists.
export function mandateFeeSample (slots, candidates, alternates) {
  if (!slots.length || slots.length > 8 || new Set(slots).size !== slots.length || candidates.length > 64) return null
  const excluded = new Set(alternates.map(p => p.agentId))
  const byAgent = new Map(), bySlot = new Map()
  function place (slot, seen) {
    for (const p of candidates) {
      if (p.slot !== slot || !p.agentId || excluded.has(p.agentId) || seen.has(p.agentId)) continue
      seen.add(p.agentId)
      if (byAgent.has(p.agentId) && !place(byAgent.get(p.agentId), seen)) continue
      byAgent.set(p.agentId, slot)
      bySlot.set(slot, p.agentId)
      return true
    }
    return false
  }
  if (!slots.every(slot => place(slot, new Set()))) return null
  return slots.map(slot => ({ slot, agentId: bySlot.get(slot) }))
}
export function validProposal (view, body) {
  if (view.available === false || !reviewVersion(view.expiresAtMs) || !body) return false
  if (body.templateIds) {
    // The terms component must show exactly the scope we will authorize, not
    // a participant or price projection from a regular team quote.
    if (view.participantsView || view.pricing) return false
    const key = p => JSON.stringify([p.slot, p.agentId])
    const expected = new Set([...body.allowedCandidates, ...body.replacementPolicy.alternates].map(key))
    return view.scopeDigest && view.feeRevision === body.feeRevision && view.maxTotalWen === body.maxTotalWen && view.maxMembers === body.maxMembers &&
      view.expiresAtMs === body.expiresAtMs && viewsValid(view.candidateViews) && view.candidateViews.length === expected.size &&
      view.candidateViews.every(v => v.template === body.templateIds[0] && expected.delete(key(v)))
  }
  return view.available === true && priced(view) && view.planId && view.planDigest && view.quoteId && view.plan?.template === body.template &&
    view.requirementRevision === body.requirementRevision && view.taskVersion === body.taskVersion && view.replacementPolicy &&
    Array.isArray(view.assignments) && view.assignments.length === view.participantsView.length &&
    (body.mode !== 'MANUAL' || view.assignments.length === body.preferences.length) &&
    [...view.participantsView, ...body.preferences].every(p => view.assignments.some(a => p.slot === a.slot && p.agentId === a.agentId))
}
