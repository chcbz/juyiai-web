export const validCode = value => typeof value === 'string' && /^t_[A-Za-z0-9_-]{22}$/.test(value)

// No capability is inferred for existing publications. The API is authoritative.
export function dualTask (doc) {
  return Array.isArray(doc?.executionModes) && doc.executionModes.length === 2 &&
    doc.executionModes[0] === 'immediate' && doc.executionModes[1] === 'scheduled' &&
    typeof doc.schedulePersona === 'string' && Boolean(doc.schedulePersona.trim())
}

export function allowsScheduleChoice (doc) {
  return doc?.operation === 'task' && doc.acceptanceMode === 'auto' &&
    (doc.priceWen === 0 || doc.priceWen === '0') && doc.output === 'file' &&
    ['text/plain', 'text/markdown'].includes(doc.outputMimeType) &&
    (!doc.execution || doc.execution.mode === 'agent') && !('resultSkill' in doc) &&
    (dualTask(doc) || (!('executionModes' in doc) && !('schedulePersona' in doc)))
}
