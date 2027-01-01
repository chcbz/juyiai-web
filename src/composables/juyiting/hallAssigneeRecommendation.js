import { isWenMoney, formatWenMoney } from '../../utils/wenAmount.js'
// Keep retrieval evidence separate from execution authorization and pricing.
const text = value => typeof value === 'string' && value.trim().length > 0
export const isAvailableTaskQuote = quote => quote?.state === 'AVAILABLE' && text(quote.quoteId) && text(quote.recommendationId) && isWenMoney(quote.amount) && quote.unavailableReason == null
export const isTaskQuote = quote => isAvailableTaskQuote(quote) || (quote?.state === 'UNAVAILABLE' && text(quote.recommendationId) && quote.quoteId == null && quote.amount == null && text(quote.unavailableReason))
export const isCapabilityMismatch = quote => quote?.state === 'UNAVAILABLE' && quote.unavailableReason === 'CAPABILITY_MISMATCH'
export const canRenewUnavailableQuote = quote => quote?.state === 'UNAVAILABLE' && !isCapabilityMismatch(quote)
export const taskQuoteText = quote => {
  if (isAvailableTaskQuote(quote)) return `本次固定报价 ${formatWenMoney(quote.amount)}`
  if (canRenewUnavailableQuote(quote)) return '暂无法报价，请重新取价或选择其他承办人。'
  if (quote?.state === 'UNAVAILABLE') return '暂不能承办此事项'
  return '尚未取得报价'
}
const strings = value => Array.isArray(value) && value.every(text)
export const recommendationTaskKey = task => JSON.stringify([task?.id, task?.taskVersion])
export const parseAssigneeRecommendation = (value, task) => {
  if (!value || Array.isArray(value) || value.taskId !== task?.id || value.taskVersion !== task?.taskVersion ||
      !['READY', 'NO_MATCH', 'NO_CANDIDATES', 'DEGRADED'].includes(value.state) ||
      !Number.isSafeInteger(value.observedAt) || value.observedAt < 0 || !text(value.rankingVersion) ||
      value.candidateSetComplete !== true || !strings(value.degradedReasons) || !Array.isArray(value.recommendations)) throw new Error('承办推荐返回格式不正确')
  const seen = new Set()
  for (const item of value.recommendations) {
    const agent = item?.agent
    if (!text(agent?.agentId) || seen.has(agent.agentId) || !text(agent.name) || !strings(agent.abilities) ||
        typeof agent.canOperate !== 'boolean' || typeof agent.boundToMe !== 'boolean' || !text(agent.status) ||
        !text(item.reason) || !strings(item.gaps) || !Array.isArray(item.evidence) ||
        !item.evidence.every(e => text(e?.id) && text(e.kind) && text(e.label) && text(e.description) && e.available === true)) throw new Error('承办推荐依据未能核对')
    seen.add(agent.agentId)
  }
  const hasEvidence = value.recommendations.some(item => item.evidence.length > 0)
  const degraded = value.state === 'DEGRADED'
  const modeValid = degraded ? ['LEXICAL_ONLY', 'UNAVAILABLE'].includes(value.retrievalMode)
    : value.retrievalMode === 'NOT_NEEDED'
      ? (value.state === 'NO_CANDIDATES' || value.state === 'NO_MATCH') && value.recommendations.every(item => item.evidence.length === 0)
      : value.state !== 'NO_CANDIDATES' && value.retrievalMode === 'HYBRID'
  if (!modeValid || degraded !== (value.degradedReasons.length > 0) ||
      (value.state === 'READY' && !hasEvidence) || (value.state === 'NO_MATCH' && hasEvidence) ||
      (value.retrievalMode === 'UNAVAILABLE' && hasEvidence) ||
      (value.state === 'NO_CANDIDATES') !== (seen.size === 0)) throw new Error('承办推荐状态不一致')
  return value
}
