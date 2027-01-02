import { computed, onScopeDispose, ref, watch } from 'vue'
import { validMaterialVersion } from './materialVersion.js'
import { scopeIdentity } from './requirementScope.js'
import { pointAndStartLong } from './hallPointAndStartIntent.js'

// The shared workspace picker uses canonical strings; the edit wire uses int32 numbers.
export const requirementPickerMaterials = attachments => attachments.map(a => ({ ...a, version: String(a.version), displayName: `资料 ${a.fileId}` }))
const editAttachments = attachments => attachments.map(({ fileId, version }) => {
  if (!validMaterialVersion(String(version))) throw new Error('资料版本无效，请重新选择固定版本。')
  return { fileId, version: Number(version) }
})

const attachmentsKey = refs => JSON.stringify(refs.map(({ fileId, version }) => [fileId, version]).sort())
const validView = (value, taskId) => value?.taskId === taskId && pointAndStartLong(value.taskVersion, true) &&
  pointAndStartLong(value.requirementRevision) && typeof value.title === 'string' &&
  (value.description === null || typeof value.description === 'string') && Array.isArray(value.attachments) &&
  value.attachments.every(a => typeof a?.fileId === 'string' && Number.isInteger(a.version) && a.version > 0)

// Persistence and recommendation are separate outcomes: only an authoritative save emits saved.
export function useHallRequirementEdit({ agentApi, task, identity, enabled, onSaved, onNewerVersion, onConflict }) {
  const snapshot = ref(null), busy = ref(false), error = ref(''), pending = ref(null)
  let generation = 0, controller = null
  const reset = () => { generation++; controller?.abort(); controller = null; snapshot.value = null; busy.value = false; error.value = ''; pending.value = null }
  const stop = watch([identity, () => task()?.id], reset, { flush: 'sync' })
  onScopeDispose(() => { stop(); reset() })
  const run = async action => {
    if (busy.value || !enabled() || !task()?.id) return false
    const id = task().id, owner = identity(), epoch = ++generation
    const own = new AbortController(); controller = own; busy.value = true; error.value = ''
    const current = () => epoch === generation && owner === identity() && task()?.id === id
    try { return await action(id, { autoLoading: false, needAuth: true, signal: own.signal }, current) }
    catch (cause) {
      if (current()) error.value = pending.value ? '保存结果待核对，请查询结果或继续原保存操作，不要重复编辑。' : cause?.message || '需求暂不可读取，请重试。'
      return false
    } finally { if (current()) { busy.value = false; controller = null } }
  }
  const load = (includeScopeOptions = false) => run(async (id, options, current) => {
    if (pending.value) return false
    const path = `/tasks/${encodeURIComponent(id)}/requirements/edit`
    let value
    try { value = await agentApi.get(path, includeScopeOptions ? { includeScopeOptions: true } : undefined, options) }
    catch (cause) {
      // Only a read of optional declarations may degrade. Never replay a write or bypass a denial.
      if (!includeScopeOptions || Number(cause?.status) !== 503 || !current() || !enabled()) throw cause
      value = await agentApi.get(path, undefined, options)
    }
    if (!current()) return false
    if (!enabled() || !validView(value, id) || (pointAndStartLong(task()?.taskVersion, true) && BigInt(value.taskVersion) < BigInt(task().taskVersion))) throw new Error('事项需求已变化，请重新读取。')
    snapshot.value = value
    // A read can reveal a change made elsewhere, even if this edit is cancelled or saved unchanged.
    if (pointAndStartLong(task()?.taskVersion, true) && value.taskVersion !== task().taskVersion) {
      onNewerVersion?.({ id, taskVersion: value.taskVersion })
    }
    return true
  })
  const accept = (value, id) => {
    const command = pending.value?.body
    if (!enabled() || (pointAndStartLong(value?.taskVersion, true) && pointAndStartLong(task()?.taskVersion, true) && BigInt(value.taskVersion) < BigInt(task().taskVersion))) { pending.value = null; error.value = '事项已变化，请重新查看当前需求。'; return false }
    if (!validView(value, id) || !command) return false
    const delta = BigInt(value.taskVersion) - BigInt(command.expectedTaskVersion)
    if (![0n, 1n].includes(delta) || BigInt(value.requirementRevision) !== BigInt(command.expectedRequirementRevision) + delta ||
      value.title !== command.title || value.description !== command.description ||
      attachmentsKey(value.attachments) !== attachmentsKey(command.attachments)) return false
    if (command.scopeConfirmation) {
      try { if (scopeIdentity(value.confirmedScope) !== scopeIdentity(command.scopeConfirmation)) return false }
      catch { return false }
    }
    snapshot.value = value; pending.value = null; error.value = ''; onSaved(delta === 0n ? { ...value, changed: false } : value)
    return true
  }
  const showConflict = (id, code, message) => {
    const taskVersion = pending.value.body.expectedTaskVersion
    pending.value = null
    error.value = message + '请复制要保留的内容，关闭后重新推荐。'
    onConflict?.({ id, taskVersion, changed: code === 'REQUIREMENT_CHANGED' })
    return false
  }
  const save = values => run(async (id, options, current) => {
    const retry = Boolean(pending.value)
    if (!retry) {
      if (!snapshot.value || snapshot.value.taskId !== id) throw new Error('请先读取当前事项需求。')
      if (pointAndStartLong(task().taskVersion, true) && BigInt(snapshot.value.taskVersion) < BigInt(task().taskVersion)) {
        throw new Error('事项需求已变化，请关闭后重新读取。')
      }
      const body = { expectedTaskVersion: snapshot.value.taskVersion, expectedRequirementRevision: snapshot.value.requirementRevision,
        title: values.title.trim(), description: values.description.trim(), attachments: editAttachments(values.attachments) }
      if (!body.title) throw new Error('请填写事项标题。')
      if (!body.description && !body.attachments.length) throw new Error('请填写需求描述或选择资料。')
      if (values.scopeConfirmation !== undefined) body.scopeConfirmation = JSON.parse(scopeIdentity(values.scopeConfirmation))
      pending.value = { key: crypto.randomUUID(), body }
    }
    const intent = pending.value
    try {
      const value = await agentApi.put(`/tasks/${encodeURIComponent(id)}/requirements/edit`, intent.body, {
        ...options, headers: { 'Idempotency-Key': intent.key }
      })
      if (!current()) return false
      if (!accept(value, id)) throw new Error('保存响应尚未核对。')
      return true
    } catch (cause) {
      // A retry's rejection says nothing about the first write; malformed responses are not receipts.
      if (!retry && current() && cause?.failureClass !== 'protocol' && [400, 401, 403, 404, 409].includes(Number(cause?.status))) {
        // A scope or material rejection alone does not invalidate the entire task.
        if (cause.status === 409 && ['REQUIREMENT_CHANGED', 'REQUIREMENT_NOT_EDITABLE'].includes(cause.code)) {
          return showConflict(id, cause.code, '事项已变化，本次未保存。')
        }
        pending.value = null
        error.value = Number(cause.status) === 409 ? '事项状态或需求已变化，本次保存未提交；请关闭后重新读取。' : '保存被拒绝，请核对权限及所选资料后重试。'
        return false
      }
      throw cause
    }
  })
  const check = () => run(async (id, options, current) => {
    if (!pending.value) return false
    let value
    try {
      value = await agentApi.get(`/tasks/${encodeURIComponent(id)}/requirements/edit`, undefined, {
        ...options, headers: { 'Idempotency-Key': pending.value.key }
      })
    } catch (cause) {
      // Only readSaved checks the original operation before reporting a changed result.
      if (current() && cause?.failureClass === 'http' && cause.status === 409 && cause.code === 'REQUIREMENT_CHANGED') {
        return showConflict(id, cause.code, '事项已变化，原保存结果已过时。')
      }
      throw cause
    }
    if (!current()) return false
    if (accept(value, id)) return true
    error.value = '尚未确认本次修改。可继续原保存操作；若事项已被他人修改，请关闭后重新读取。'
    return false
  })
  return { snapshot, busy, error, pending, blocked: computed(() => busy.value || !!pending.value), load, save, check }
}
