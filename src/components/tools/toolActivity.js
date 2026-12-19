// The server owns phase and recoverability. Do not infer either from duration or output type.
const labels = new Map([
  ['QUEUED', '排队中'], ['RUNNING', '处理中'], ['WAITING_PROVIDER', '等待处理结果'],
  ['RESULT_READY', '结果已就绪'], ['ACCEPTING', '正在核对结果'], ['ACCEPTED', '已完成'],
  ['ACCEPT_FAILED', '验收未成功'], ['FAILED', '未成功'], ['CANCELLED', '已取消']
])

export const activityLabel = phase => labels.get(phase) || '正在核对状态'
export const processing = phase => ['QUEUED', 'RUNNING', 'WAITING_PROVIDER', 'ACCEPTING'].includes(phase)

// Project only public facts to the author frame, not the raw message or conversation.
export function activityFacts(snapshot, connection) {
  const { phase, createdAt, serverTime, recoverable } = snapshot || {}
  const known = labels.has(phase)
  // A completed record's age is not its execution duration, even while files load.
  const timed = processing(phase) && Number.isSafeInteger(createdAt) && createdAt > 0 &&
    Number.isSafeInteger(serverTime) && serverTime >= createdAt
  return {
    connection,
    ...(known ? { phase } : {}),
    ...(timed ? { timing: { createdAt, serverTime } } : {}),
    canLeave: known && recoverable === true && connection === 'connected'
  }
}
