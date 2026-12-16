// Only explicit author actions can grant a write. No metadata, instructions or model output grant one.
const exact = value => typeof value === 'string' && /^[1-9]\d{0,18}$/.test(value) && BigInt(value) <= 9223372036854775807n
const invalid = () => new Error('未能核对本次密议，请重新查询，勿重复发送。')
export function draftTurn (reference, agentId, conversationId, question, description) {
  const version = String(reference.revision)
  if (!exact(version) || !/^t_[\w-]{22}$/.test(reference.code) || !/^[a-f0-9]{64}$/.test(reference.draftSha) ||
      !agentId || (conversationId != null && !exact(conversationId))) throw invalid()
  const edit = description !== undefined
  if (edit && (!description.trim() || description.trim() !== description || description.length > 1200)) throw invalid()
  return { requestId: globalThis.crypto.randomUUID(), conversationId: conversationId ?? null, agentId,
    contextRef: { kind: 'TOOL_DRAFT', objectId: reference.code, version, draftSha: reference.draftSha },
    content: edit ? `将草稿简介修改为：${description}` : question.trim() || '请只讨论这份草稿，给我一个具体的改进建议。',
    intent: edit ? { kind: 'EDIT_DESCRIPTION', description } : { kind: 'DISCUSS' } }
}
export async function submitTurn (api, turn, signal) {
  const result = await api.post('/private/context', turn, { autoLoading: false, signal, headers: { 'Idempotency-Key': turn.requestId } })
  if (result?.requestId !== turn.requestId || !exact(result.conversationId) || !exact(result.generation) ||
      (turn.conversationId && result.conversationId !== turn.conversationId)) throw invalid()
  return result
}
export async function readTurn (api, turn, accepted, signal) {
  const { requestId, agentId, contextRef: { objectId } } = turn
  const row = await api.get('/private/context', { requestId, agentId, objectId }, { autoLoading: false, signal })
  if (row?.requestId !== requestId || row.agentId !== agentId || row.objectId !== objectId || !exact(row.conversationId) ||
      !exact(row.generation) || (turn.conversationId && row.conversationId !== turn.conversationId) ||
      (accepted && (accepted.conversationId !== row.conversationId || accepted.generation !== row.generation))) throw invalid()
  if (row.state === 'RESULT_COMMITTED' && (!exact(row.messageId) || typeof row.content !== 'string')) throw invalid()
  if (!['RESULT_COMMITTED', 'RUNNING', 'FAILED', 'CANCELLED', 'INPUTS_REVOKED'].includes(row.state)) throw invalid()
  return row
}
