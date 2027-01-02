import { decodeHttpResponse } from '../src/utils/apiEnvelope.js'
import { expect } from 'chai'
import { readFileSync } from 'node:fs'
import { effectScope, ref } from 'vue'
import { requirementPickerMaterials, useHallRequirementEdit } from '../src/composables/juyiting/useHallRequirementEdit.js'

const initial = () => ({ taskId: '1', taskVersion: '0', requirementRevision: '1', title: '原事项', description: '原需求', attachments: [{ fileId: 'file', version: 1 }] })
const after = () => ({ ...initial(), taskVersion: '1', requirementRevision: '2', title: '新事项', description: '新需求' })
function fixture(api = {}) {
  const task = ref({ id: '1', taskVersion: '0' }), identity = ref('owner'), enabled = ref(true), saved = [], conflicts = []
  const scope = effectScope(), writes = []
  const agentApi = { get: async () => initial(), put: async (url, body, options) => { writes.push({ url, body, options }); return after() }, ...api }
  const editor = scope.run(() => useHallRequirementEdit({ agentApi, task: () => task.value, identity: () => identity.value, enabled: () => enabled.value, onSaved: value => saved.push(value), onConflict: value => conflicts.push(value) }))
  return { editor, scope, task, identity, enabled, saved, writes, conflicts }
}
const values = () => ({ title: '新事项', description: '新需求', attachments: [{ fileId: 'file', version: 1, displayName: '不上传展示字段' }] })
describe('待承办事项真实需求编辑', () => {
  for (const status of [503, 403]) it(`handles optional scope read ${status} without bypassing authority or writing`, async () => {
    const reads = []
    const f = fixture({ get: async (_, query) => {
      reads.push(query)
      if (query?.includeScopeOptions) throw Object.assign(new Error('unavailable'), { status })
      return initial()
    } })
    try {
      expect(await f.editor.load(true)).to.equal(status === 503)
      expect(reads).to.deep.equal(status === 503 ? [{ includeScopeOptions: true }, undefined] : [{ includeScopeOptions: true }])
      expect(f.writes).to.have.length(0)
    } finally { f.scope.stop() }
  })
  it('reads current source and saves one full versioned requirement; saved event triggers recommendation once', async () => {
    const f = fixture()
    try {
      expect(await f.editor.load()).to.equal(true)
      expect(f.writes).to.have.length(0)
      expect(await f.editor.save(values())).to.equal(true)
      expect(f.writes).to.have.length(1)
      expect(f.writes[0].body).to.deep.equal({ expectedTaskVersion: '0', expectedRequirementRevision: '1', title: '新事项', description: '新需求', attachments: [{ fileId: 'file', version: 1 }] })
      expect(f.writes[0].options.headers['Idempotency-Key']).to.be.a('string')
      expect(f.saved).to.have.length(1)
      expect(f.editor.pending.value).to.equal(null)
      expect(f.editor.blocked.value).to.equal(false)
    } finally { f.scope.stop() }
  })
  it('leaves cancellation as read-only and rejects blank title without a write', async () => {
    const f = fixture()
    try { await f.editor.load(); expect(await f.editor.save({ ...values(), title: '  ' })).to.equal(false); expect(f.writes).to.have.length(0); expect(f.saved).to.have.length(0) } finally { f.scope.stop() }
  })
  it('keeps the save key after a mismatched reply and a rejected retry until the original is read', async () => {
    const calls = [], checks = []
    const f = fixture({ put: async (_, body, options) => {
      calls.push({ body, key: options.headers['Idempotency-Key'] })
      const wire = { protocolVersion: 1, code: 'REQUIREMENT_CHANGED', requestId: calls.length === 1 ? 'other' : 'edit', msg: 'conflict', data: null }
      return decodeHttpResponse(JSON.stringify(wire), { status: 409, requestId: 'edit' })
    }, get: async (_, query, options) => {
      if (!options.headers) return initial()
      checks.push(options.headers['Idempotency-Key']); return after()
    } })
    try {
      await f.editor.load()
      for (const attempt of [values(), { ...values(), title: '不替换原请求' }]) {
        expect(await f.editor.save(attempt)).to.equal(false)
        expect(f.editor.error.value).to.include('保存结果待核对')
        expect(f.editor.pending.value.key).to.equal(calls[0].key)
        expect(f.conflicts).to.be.empty
        expect(f.editor.blocked.value).to.equal(true); expect(f.saved).to.have.length(0)
      }
      expect(calls[1]).to.deep.equal(calls[0])
      expect(await f.editor.check()).to.equal(true)
      expect(checks).to.deep.equal([calls[0].key]); expect(calls).to.have.length(2)
      expect(f.editor.blocked.value).to.equal(false); expect(f.saved).to.deep.equal([after()])
    } finally { f.scope.stop() }
  })
  it('retains one exact retry body/key after lost reply and does not emit saved prematurely', async () => {
    const calls = []; let first = true
    const f = fixture({ put: async (url, body, options) => { calls.push({ body, key: options.headers['Idempotency-Key'] }); if (first) { first = false; throw new Error('lost reply') } return after() } })
    try {
      await f.editor.load(); expect(await f.editor.save(values())).to.equal(false)
      expect(f.editor.blocked.value).to.equal(true); expect(f.saved).to.have.length(0)
      expect(await f.editor.save({ ...values(), title: '不替换原请求' })).to.equal(true)
      expect(calls[1]).to.deep.equal(calls[0]); expect(f.saved).to.have.length(1)
    } finally { f.scope.stop() }
  })
  it('does not erase an edit or a pending key on a same-matter detail refresh', async () => {
    const response = {}, keys = []
    const f = fixture({ put: (_, body, options) => {
      keys.push(options.headers['Idempotency-Key'])
      return new Promise((resolve, reject) => { response.reject = reject })
    }, get: async (_, query, options) => {
      if (!options.headers) return initial()
      keys.push(options.headers['Idempotency-Key']); return after()
    } })
    try {
      await f.editor.load(); f.task.value = { ...f.task.value }
      expect(f.editor.snapshot.value).to.deep.equal(initial())
      const saving = f.editor.save(values())
      f.task.value = { ...f.task.value }
      expect(f.editor.busy.value).to.equal(true)
      response.reject(new Error('reply lost')); expect(await saving).to.equal(false)
      f.task.value = { ...f.task.value, taskVersion: '1' }
      expect(f.editor.blocked.value).to.equal(true); expect(f.saved).to.be.empty
      expect(await f.editor.check()).to.equal(true)
      expect(keys).to.have.length(2); expect(keys[0]).to.equal(keys[1])
      expect(f.saved).to.deep.equal([after()]); expect(f.editor.blocked.value).to.equal(false)
    } finally { f.scope.stop() }
  })
  it('never starts a new save from an overtaken edit or takes an old key into another matter', async () => {
    const f = fixture({ put: async () => { throw new Error('lost reply') } })
    try {
      await f.editor.load(); f.task.value = { ...f.task.value, taskVersion: '1' }
      expect(await f.editor.save(values())).to.equal(false)
      expect(f.editor.error.value).to.include('已变化'); expect(f.editor.pending.value).to.equal(null)
      f.task.value = { id: '2', taskVersion: '0' }
      expect(f.editor.snapshot.value).to.equal(null); expect(f.editor.error.value).to.equal('')
      f.task.value = { id: '1', taskVersion: '0' }
      await f.editor.load(); await f.editor.save(values()); expect(f.editor.pending.value).to.not.equal(null)
      f.task.value = { id: '2', taskVersion: '0' }
      expect(f.editor.pending.value).to.equal(null); expect(f.editor.blocked.value).to.equal(false)
    } finally { f.scope.stop() }
  })
  it('can query an unknown save without resubmitting', async () => {
    let reads = 0
    const f = fixture({ get: async () => ++reads === 1 ? initial() : after(), put: async () => { throw new Error('lost reply') } })
    try { await f.editor.load(); await f.editor.save(values()); expect(await f.editor.check()).to.equal(true); expect(f.saved).to.have.length(1); expect(f.editor.pending.value).to.equal(null) } finally { f.scope.stop() }
  })
  it('retires a superseded save only on a correlated lookup of the original key', async () => {
    const keys = [], changed = 'REQUIREMENT_CHANGED'
    const responses = [[409, changed, 'other'], [403, 'REQUIREMENT_FORBIDDEN'], [404, 'REQUIREMENT_NOT_FOUND'],
      [503, 'REQUIREMENT_UNAVAILABLE'], [409, 'REQUIREMENT_NOT_EDITABLE'], [409, 'REQUIREMENT_SCOPE_UNAVAILABLE'], [409, changed]]
    const f = fixture({
      put: async (_, body, options) => { keys.push(options.headers['Idempotency-Key']); throw new Error('lost') },
      get: async (_, query, options) => {
        if (!options.headers) return initial()
        keys.push(options.headers['Idempotency-Key'])
        const [status, code, requestId = 'read'] = responses.shift()
        return decodeHttpResponse(JSON.stringify({ protocolVersion: 1, requestId, code, msg: 'no', data: null }), { status, requestId: 'read' })
      }
    })
    try {
      await f.editor.load(); await f.editor.save(values())
      while (responses.length > 1) {
        expect(await f.editor.check()).to.equal(false)
        expect(f.editor.pending.value.key).to.equal(keys[0]); expect(f.conflicts).to.be.empty
      }
      expect(await f.editor.check()).to.equal(false)
      expect(f.editor.pending.value).to.equal(null); expect(f.saved).to.be.empty
      expect(f.editor.error.value).to.include('原保存结果已过时')
      expect(f.conflicts).to.deep.equal([{ id: '1', taskVersion: '0', changed: true }])
      expect(keys).to.have.length(8); expect(new Set(keys).size).to.equal(1)
    } finally { f.scope.stop() }
  })
  it('ignores a late superseded save lookup after switching accounts', async () => {
    let reject
    const f = fixture({ put: async () => { throw new Error('lost') },
      get: async (_, query, options) => options.headers ? new Promise((_, fail) => { reject = fail }) : initial() })
    try {
      await f.editor.load(); await f.editor.save(values()); const read = f.editor.check()
      f.identity.value = 'other'
      reject(Object.assign(new Error('changed'), { status: 409, code: 'REQUIREMENT_CHANGED', failureClass: 'http' }))
      expect(await read).to.equal(false); expect(f.conflicts).to.be.empty; expect(f.saved).to.be.empty
      expect(f.editor.error.value).to.equal(''); expect(f.editor.pending.value).to.equal(null)
    } finally { f.scope.stop() }
  })
  it('distinguishes a first task conflict from scope rejection and a late response after an identity change', async () => {
    for (const code of ['REQUIREMENT_CHANGED', 'REQUIREMENT_NOT_EDITABLE', 'REQUIREMENT_SCOPE_UNAVAILABLE']) {
      const f = fixture({ put: async () => decodeHttpResponse(JSON.stringify({ protocolVersion: 1, requestId: 'edit', code, msg: 'no', data: null }), { status: 409, requestId: 'edit' }) })
      try {
        await f.editor.load(); expect(await f.editor.save(values())).to.equal(false)
        const expected = code === 'REQUIREMENT_SCOPE_UNAVAILABLE' ? [] : [{ id: '1', taskVersion: '0', changed: code === 'REQUIREMENT_CHANGED' }]
        expect(f.conflicts).to.deep.equal(expected); expect(f.saved).to.be.empty
        expect(f.editor.snapshot.value).to.deep.equal(initial()); expect(f.editor.pending.value).to.equal(null)
        const late = f.editor.save(values()); f.identity.value = 'other'; await late
        expect(f.conflicts).to.deep.equal(expected); expect(f.editor.error.value).to.equal('')
      } finally { f.scope.stop() }
    }
  })
  it('conflict preserves the edit snapshot and never triggers recommendation', async () => {
    const f = fixture({ put: async () => { throw Object.assign(new Error('state changed'), { status: 409 }) } })
    try { await f.editor.load(); expect(await f.editor.save(values())).to.equal(false); expect(f.saved).to.have.length(0); expect(f.editor.error.value).to.include('已变化'); expect(f.editor.snapshot.value.title).to.equal('原事项'); expect(f.editor.pending.value).to.equal(null) } finally { f.scope.stop() }
  })
  it('late load/save cannot cross an identity or matter switch', async () => {
    let finish
    const f = fixture({ put: () => new Promise(resolve => { finish = resolve }) })
    try { await f.editor.load(); const saving = f.editor.save(values()); f.identity.value = 'other'; finish(after()); expect(await saving).to.equal(false); expect(f.saved).to.have.length(0); expect(f.editor.snapshot.value).to.equal(null) } finally { f.scope.stop() }
  })
  it('state does not permit edits after assignment and disabled reads have no side effects', async () => {
    const f = fixture()
    try { f.enabled.value = false; expect(await f.editor.load()).to.equal(false); expect(await f.editor.save(values())).to.equal(false); expect(f.writes).to.have.length(0) } finally { f.scope.stop() }
  })
})

describe('requirement edit later authoritative state fencing', () => {
  it('does not overwrite a newer task version with a late save receipt', async () => {
    let finish
    const f = fixture({ put: () => new Promise(resolve => { finish = resolve }) })
    try { await f.editor.load(); const saving = f.editor.save(values()); f.task.value = { id: '1', taskVersion: '2' }; finish(after()); expect(await saving).to.equal(false); expect(f.saved).to.have.length(0) } finally { f.scope.stop() }
  })
})

describe('shared matter edit Q/R wire fixture', () => {
  it('consumer uses the same request and canonical receipt as the API fixture', async () => {
    const wire = JSON.parse(readFileSync(new URL('./fixtures/matter-requirement-edit-v1.json', import.meta.url)))
    const before = { ...wire.response.data, taskVersion: '0', requirementRevision: '1' }
    let captured
    const f = fixture({ get: async () => before, put: async (url, body) => { captured = { url, body }; return wire.response.data } })
    try {
      await f.editor.load()
      await f.editor.save({ title: '事项标题', description: '需求', attachments: wire.response.data.attachments })
      expect(captured).to.deep.equal({ url: wire.request.path.replace('/agent', ''), body: wire.request.body.data })
      expect(f.saved[0]).to.deep.equal(wire.response.data)
    } finally { f.scope.stop() }
  })
})


describe('actual workspace picker version boundary', () => {
  it('loads numeric edit snapshots back into canonical picker strings without selecting a newer version', () => {
    expect(requirementPickerMaterials(initial().attachments)).to.deep.equal([{ fileId: 'file', version: '1', displayName: '资料 file' }])
  })
  it('saves real picker string versions as the exact numeric edit contract and accepts the receipt', async () => {
    const f = fixture()
    try {
      await f.editor.load()
      expect(await f.editor.save({ ...values(), attachments: [{ fileId: 'file', version: '1' }] })).to.equal(true)
      expect(f.writes[0].body.attachments).to.deep.equal([{ fileId: 'file', version: 1 }])
      expect(f.saved).to.have.length(1)
    } finally { f.scope.stop() }
  })
  it('rejects out-of-range or fractional picker versions without a write or pending recovery', async () => {
    for (const version of ['2147483648', '1.5']) {
      const f = fixture()
      try {
        await f.editor.load()
        expect(await f.editor.save({ ...values(), attachments: [{ fileId: 'file', version }] })).to.equal(false)
        expect(f.writes).to.have.length(0); expect(f.editor.pending.value).to.equal(null)
      } finally { f.scope.stop() }
    }
  })
})


describe('current-state saves are not audit revisions', () => {
  it('accepts an unchanged authoritative save without invalidating recommendations', async () => {
    const f = fixture({ put: async () => initial() })
    try {
      await f.editor.load()
      expect(await f.editor.save(initial())).to.equal(true)
      expect(f.saved[0]).to.deep.equal({ ...initial(), changed: false })
      expect(f.editor.pending.value).to.equal(null)
    } finally { f.scope.stop() }
  })
  it('queries the original operation identity, never just a matching current value', async () => {
    let queriedKey
    const f = fixture({ get: async (url, params, options) => {
      queriedKey = options.headers?.['Idempotency-Key']
      return queriedKey ? after() : initial()
    }, put: async () => { throw new Error('reply lost') } })
    try {
      await f.editor.load(); await f.editor.save(values())
      const key = f.editor.pending.value.key
      expect(await f.editor.check()).to.equal(true)
      expect(queriedKey).to.equal(key)
    } finally { f.scope.stop() }
  })
  it('rejects a mixed unchanged/changed version receipt', async () => {
    const f = fixture({ put: async () => ({ ...after(), taskVersion: '0' }) })
    try { await f.editor.load(); expect(await f.editor.save(values())).to.equal(false); expect(f.saved).to.have.length(0) } finally { f.scope.stop() }
  })
})

 describe('material-only requirement edits', () => {
  it('saves empty description with fixed materials and preserves the authoritative empty value', async () => {
    let captured
    const f = fixture({ get: async () => ({ ...initial(), description: '' }), put: async (url, body) => { captured = body; return { ...initial(), ...body, taskVersion: '1', requirementRevision: '2' } } })
    try {
      await f.editor.load()
      expect(await f.editor.save({ title: '资料处理', description: '', attachments: [{ fileId: 'file', version: '2' }] })).to.equal(true)
      expect(captured.description).to.equal(''); expect(captured.attachments).to.deep.equal([{ fileId: 'file', version: 2 }])
      expect(f.saved).to.have.length(1); expect(f.editor.pending.value).to.equal(null)
    } finally { f.scope.stop() }
  })
  it('does not save an empty requirement after removing its last material', async () => {
    const f = fixture()
    try { await f.editor.load(); expect(await f.editor.save({ title: '资料处理', description: '  ', attachments: [] })).to.equal(false); expect(f.writes).to.have.length(0); expect(f.editor.pending.value).to.equal(null) } finally { f.scope.stop() }
  })
})
