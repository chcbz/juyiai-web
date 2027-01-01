import { readFileSync } from 'node:fs'
import { expect } from 'chai'
import { ref } from 'vue'
import { useHallData } from '../src/composables/juyiting/useHallData.js'
import { parseAssigneeRecommendation, taskQuoteText, isAvailableTaskQuote } from '../src/composables/juyiting/hallAssigneeRecommendation.js'

const task = () => ({ id: 'task-r1', taskVersion: '7', title: '写一份说明', description: '说明使用方式', status: 'open' })
const agent = { agentId: 'a', name: '好汉', status: 'online', canOperate: true, boundToMe: true, abilities: ['写作'] }
const result = () => ({ taskId: 'task-r1', taskVersion: '7', state: 'READY', observedAt: 1000,
  candidateSetComplete: true, retrievalMode: 'HYBRID', rankingVersion: 'v1', degradedReasons: [], recommendations: [{ agent,
    reason: '登记了写作本领', evidence: [{ id: 'ability:0', kind: 'DECLARED_ABILITY', label: '写作', description: '登记声明', available: true }], gaps: ['受众未知，不保证适合具体使用场景'] }] })
const create = implementation => {
  const selectedTask = ref(task()), identityScope = ref('owner-a')
  const data = useHallData({ agentApi: { create: implementation, get: async url => url.endsWith('/assignee-candidates') ? ({ items: [{ agentId: 'a', displayName: '好汉', providerDisplayName: null, isMine: true, availability: 'online' }], nextAfterAgentId: null }) : selectedTask.value }, log: { warn() {} },
    normalizeStatus: value => value?.toLowerCase(), selectedAgent: ref(null), selectedTask, identityScope })
  data.agents.value = [agent]
  return { data, selectedTask, identityScope }
}
describe('single-track model assignee recommendation R1', () => {
  it('consumes the complete envelope fixture matched by the actual API controller', () => {
    const envelope = JSON.parse(readFileSync(new URL('./fixtures/billing/task-recommendation.json', import.meta.url), 'utf8'))
    expect(envelope.protocolVersion).to.equal(1); expect(envelope.code).to.equal('E0')
    const parsed = parseAssigneeRecommendation(envelope.data, { id: 'task', taskVersion: '7' })
    expect(parsed.recommendations[0]).not.to.have.property('quote')
  })
  it('keeps complete lexical-only candidates selectable without treating retrieval as a price', async () => {
    const value = { ...result(), state: 'DEGRADED', retrievalMode: 'LEXICAL_ONLY', degradedReasons: ['QUERY_VECTOR_UNAVAILABLE'] }
    const { data } = create(async (_url, _input, options) => options.onSuccess(value))
    await data.loadTaskRecommendations()
    expect(data.canAssign(task(), agent)).to.equal(true)
    expect(data.recommendedAgents.value[0]).not.to.have.property('taskQuote')
    data.dispose()
    for (const invalid of [{ degradedReasons: [] }, { retrievalMode: 'UNAVAILABLE' }, { candidateSetComplete: false }])
      expect(() => parseAssigneeRecommendation({ ...value, ...invalid }, task())).to.throw()
  })
  it('keeps the manual list when no disclosed evidence needs retrieval', async () => {
    const row = { ...result().recommendations[0], agent: { ...agent, abilities: [] }, evidence: [] }
    const value = { ...result(), state: 'NO_MATCH', retrievalMode: 'NOT_NEEDED', recommendations: [row] }
    const { data } = create(async (_url, _input, options) => options.onSuccess(value))
    await data.loadTaskRecommendations()
    expect(data.recommendationState.value.state).to.equal('NO_MATCH'); expect(data.canAssign(task(), agent)).to.equal(true)
    data.dispose()
    for (const bad of [{ recommendations: [] }, { state: 'READY' }, { recommendations: [{ ...row, evidence: result().recommendations[0].evidence }] }])
      expect(() => parseAssigneeRecommendation({ ...value, ...bad }, task())).to.throw()
  })
  it('preserves retrieval order and keeps unmatched candidates for manual selection', async () => {
    const first = result().recommendations[0]
    const rows = [{ ...first, agent: { ...agent, boundToMe: false } }, { ...first, agent: { ...agent, agentId: 'b' }, evidence: [] }]
    const { data } = create(async (_url, _input, options) => options.onSuccess({ ...result(), recommendations: rows }))
    await data.loadTaskRecommendations()
    expect(data.recommendedAgents.value.map(a => a.agentId)).to.deep.equal(['a', 'b'])
    data.dispose()
  })

  it('accepts additive fields but rejects old scored arrays, stale task and unsupported states', () => {
    expect(parseAssigneeRecommendation({ ...result(), future: true }, task()).state).to.equal('READY')
    for (const value of [[], [{ agent, score: 80 }], { ...result(), taskVersion: '8' }, { ...result(), state: 'DONE' },
      { ...result(), recommendations: [] }, { ...result(), state: 'NO_MATCH' }]) {
      expect(() => parseAssigneeRecommendation(value, task())).to.throw()
    }
  })
  it('uses authoritative evidence with no score and coalesces an in-flight request', async () => {
    let release, calls = 0, body
    const { data } = create(async (_url, input, options) => { calls++; body = input; await new Promise(r => { release = r }); options.onSuccess(result()) })
    const first = data.loadTaskRecommendations(), second = data.loadTaskRecommendations()
    expect(first).to.equal(second)
    expect(data.recommendationState.value.state).to.equal('LOADING')
    release(); await first
    expect(calls).to.equal(1); expect(body).to.deep.equal({ expectedTaskVersion: '7' })
    expect(data.recommendedAgents.value[0].recommendationEvidence[0].label).to.equal('写作')
    expect(data.recommendedAgents.value[0]).not.to.have.property('recommendationScore')
    await data.loadTaskRecommendations(); expect(calls).to.equal(1)
    data.dispose()
  })
  it('rechecks the same version on reentry, replacing a no-match and dropping withdrawn candidates', async () => {
    let calls = 0
    const { data, selectedTask } = create(async (_url, _body, options) => {
      const value = result()
      if (++calls === 1) {
        value.state = 'NO_MATCH'; value.recommendations[0].evidence = []
      } else if (calls === 2) value.recommendations[0].agent = { ...agent, agentId: 'b' }
      else { value.state = 'NO_CANDIDATES'; value.retrievalMode = 'NOT_NEEDED'; value.recommendations = [] }
      options.onSuccess(value)
    })
    await data.loadTaskRecommendations()
    expect(data.recommendationState.value.state).to.equal('NO_MATCH')
    selectedTask.value = null; selectedTask.value = task()
    expect(data.recommendationState.value.state).to.equal('IDLE')
    await data.loadTaskRecommendations()
    expect(data.recommendationState.value.state).to.equal('READY')
    expect(data.canAssign(task(), agent)).to.equal(false)
    expect(data.canAssign(task(), { agentId: 'b' })).to.equal(true)
    await data.loadTaskRecommendations(task(), { refresh: true })
    expect(data.recommendationState.value.state).to.equal('NO_CANDIDATES')
    expect(data.assigneeCandidates.value).to.deep.equal([])
    expect(data.canAssign(task(), { agentId: 'b' })).to.equal(false)
    expect(calls).to.equal(3); data.dispose()
  })
  it('does not restore a withdrawn candidate from a delayed picker page after a complete empty result', async () => {
    let release
    const selectedTask = ref(task())
    const data = useHallData({ selectedTask, selectedAgent: ref(null), identityScope: ref('owner'),
      normalizeStatus: v => v, log: { warn() {} }, agentApi: {
        get: () => new Promise(resolve => { release = resolve }),
        create: async (_url, _body, options) => options.onSuccess({ ...result(), state: 'NO_CANDIDATES', retrievalMode: 'NOT_NEEDED', recommendations: [] })
      } })
    await data.loadTaskRecommendations()
    release({ items: [{ agentId: 'a', displayName: '好汉', isMine: true, availability: 'online', providerDisplayName: null }], nextAfterAgentId: 'a' })
    await Promise.resolve()
    expect(data.assigneeCandidates.value).to.deep.equal([])
    expect(data.candidatesNextAfterAgentId.value).to.equal(null)
    expect(data.candidatesLoading.value).to.equal(false)
    expect(data.canAssign(task(), agent)).to.equal(false); data.dispose()
  })
  it('retains unknown assessments for manual selection without inventing positive recommendations', async () => {
    const { data } = create(async (_url, _input, options) => options.onSuccess({ ...result(), state: 'NO_MATCH', recommendations: [{ ...result().recommendations[0], reason: '资料不足', evidence: [] }] }))
    await data.loadTaskRecommendations(); expect(data.recommendationState.value.state).to.equal('NO_MATCH')
    expect(data.recommendedAgents.value[0].recommendationEvidence).to.deep.equal([]); expect(data.canAssign(task(), agent)).to.equal(true)
    data.dispose()
    const failed = create(async () => { throw new Error('provider offline') })
    await failed.data.loadTaskRecommendations(); expect(failed.data.recommendationState.value.state).to.equal('ERROR')
    expect(failed.data.recommendedAgents.value).to.deep.equal([]); failed.data.dispose()
  })
  it('discards responses after identity or task version changes', async () => {
    for (const scopeChange of [true, false]) {
      let release
      const { data, selectedTask, identityScope } = create(async (_url, _input, options) => { await new Promise(r => { release = r }); options.onSuccess(result()) })
      const request = data.loadTaskRecommendations()
      if (scopeChange) identityScope.value = 'other-owner'
      else selectedTask.value = { ...task(), taskVersion: '8' }
      release(); await request
      expect(data.recommendedAgents.value).to.deep.equal([])
      expect(data.recommendationState.value.state).not.to.equal('LOADING')
      data.dispose()
    }
  })
  it('requires evidence for each recommended candidate, while allowing missing skills', () => {
    const valid = result(); expect(parseAssigneeRecommendation(valid, task())).to.equal(valid)
    valid.recommendations[0].evidence[0].available = false
    expect(() => parseAssigneeRecommendation(valid, task())).to.throw()
  })
  it('rejects removed clarification and questions, retaining explicit stale retry', async () => {
    let calls = 0
    const { data } = create(async () => { calls++; throw Object.assign(new Error(), { code: 'RECOMMENDATION_STALE', status: 409 }) })
    await data.loadTaskRecommendations(); expect(data.recommendationState.value.state).to.equal('STALE')
    await data.loadTaskRecommendations(); expect(calls).to.equal(1)
    await data.loadTaskRecommendations(task(), { refresh: true }); expect(calls).to.equal(2)
    data.dispose()
    for (const value of [
      { ...result(), state: 'NEEDS_CLARIFICATION', recommendations: [], questions: ['面向谁？'] },
      { ...result(), state: 'NEEDS_CLARIFICATION', recommendations: [], questions: [] },
      { ...result(), state: 'NO_MATCH', recommendations: [], questions: ['请补充需求'] }
    ]) expect(() => parseAssigneeRecommendation(value, task())).to.throw()
  })
  it('refreshes detail once before retry, adopts current version and coalesces repeated clicks', async () => {
    const selectedTask = ref(task()), identityScope = ref('owner')
    let release, calls = 0, reads = 0
    const data = useHallData({ selectedTask, selectedAgent: ref(null), identityScope,
      normalizeStatus: v => v, log: { warn() {} }, agentApi: {
        get: async url => {
          if (url.endsWith('/assignee-candidates')) return { items: [], nextAfterAgentId: null }
          reads++; await new Promise(r => { release = r }); return { ...task(), taskVersion: '8' }
        },
        create: async (_url, body, options) => {
          calls++; expect(body.expectedTaskVersion).to.equal('8')
          options.onSuccess({ ...result(), taskVersion: '8' })
        }
      } })
    const first = data.loadTaskRecommendations(selectedTask.value, { refresh: true })
    expect(data.loadTaskRecommendations(selectedTask.value, { refresh: true })).to.equal(first)
    expect(data.recommendationState.value.state).to.equal('LOADING')
    expect(calls).to.equal(0); release(); await first
    expect(reads).to.equal(1); expect(calls).to.equal(1)
    expect(data.recommendationState.value.state).to.equal('READY')
    data.dispose()
  })
  for (const phase of ['detail', 'recommendation']) it(`starts a fresh version on save during ${phase} and ignores the old response`, async () => {
    const [old, saved] = ['new-order-quote-01', 'after-baseline'].map(name =>
      JSON.parse(readFileSync(new URL(`./fixtures/billing/hall-supply/${name}.json`, import.meta.url), 'utf8')))
    const selectedTask = ref(old.task), recommendations = [], quotes = []
    let release, started, current = old
    const waiting = new Promise(resolve => { started = resolve })
    const pause = () => new Promise(resolve => { release = resolve; started() })
    const data = useHallData({ selectedTask, selectedAgent: ref(null), identityScope: ref('owner'),
      normalizeStatus: v => v, log: { warn() {} }, agentApi: {
        get: async url => {
          const wire = current
          if (url.endsWith('/assignee-candidates')) return wire.candidates.data
          if (wire === old && phase === 'detail') await pause()
          return wire.task
        },
        create: async (url, body, options) => {
          const wire = current
          if (url.endsWith('/quotes')) {
            quotes.push(body.expectedTaskVersion)
            return wire.quotes.data
          }
          recommendations.push(body.expectedTaskVersion)
          if (wire === old && phase === 'recommendation') await pause()
          options.onSuccess(wire.recommend.data)
        }
      } })
    const refresh = () => data.loadTaskRecommendations(selectedTask.value, { refresh: true })
    const getPrices = () => data.requestBudgets(selectedTask.value, data.assigneeCandidates.value.map(a => a.agentId))
    try {
      const first = refresh(); await waiting
      await getPrices(); expect(data.budget.value.state).to.equal('READY')
      current = saved; selectedTask.value = saved.task
      expect(data.budget.value.state).to.equal('IDLE')
      const latest = refresh()
      expect(latest).not.to.equal(first)
      expect(refresh()).to.equal(latest)
      await latest; await getPrices()
      expect(data.recommendationState.value.state).to.equal('READY')
      const match = data.recommendedAgents.value.find(a => a.recommendationEvidence.length)
      const price = data.budget.value.quotesByAgentId.get(match.agentId)
      expect(price.amount.amountMinor).to.equal('7')
      release(); await first
      expect(data.recommendationState.value.result.taskVersion).to.equal('1')
      expect(data.budget.value.quotesByAgentId.get(match.agentId)).to.equal(price)
      expect(quotes).to.deep.equal(['0', '1'])
      expect(recommendations).to.deep.equal(phase === 'detail' ? ['1'] : ['0', '1'])
    } finally { release(); data.dispose() }
  })
  it('coalesces the version adopted by the detail read while the recommendation is pending', async () => {
    let release, started, reads = 0
    const waiting = new Promise(resolve => { started = resolve }), selectedTask = ref(task())
    const data = useHallData({ selectedTask, selectedAgent: ref(null), identityScope: ref('owner'),
      normalizeStatus: v => v, log: { warn() {} }, agentApi: {
        get: async url => {
          if (url.endsWith('/assignee-candidates')) return { items: [], nextAfterAgentId: null }
          reads++; return { ...task(), taskVersion: '8' }
        },
        create: async (_url, body, options) => {
          await new Promise(resolve => { release = resolve; started() })
          options.onSuccess({ ...result(), taskVersion: body.expectedTaskVersion })
        }
      } })
    const first = data.loadTaskRecommendations(selectedTask.value, { refresh: true })
    await waiting
    expect(data.loadTaskRecommendations()).to.equal(first)
    expect(data.loadTaskRecommendations(selectedTask.value, { refresh: true })).to.equal(first)
    release(); await first
    expect(reads).to.equal(1); expect(data.recommendationState.value.result.taskVersion).to.equal('8')
    data.dispose()
  })
  it('keeps the new refresh active when the previous visit finishes on the same task version', async () => {
    const selectedTask = ref(task()), details = []
    let calls = 0
    const data = useHallData({ selectedTask, selectedAgent: ref(null), identityScope: ref('owner'),
      normalizeStatus: v => v, log: { warn() {} }, agentApi: {
        get: async url => url.endsWith('/assignee-candidates') ? { items: [], nextAfterAgentId: null }
          : new Promise(resolve => details.push(resolve)),
        create: async (_url, _body, options) => { calls++; options.onSuccess(result()) }
      } })
    const refresh = () => data.loadTaskRecommendations(selectedTask.value, { refresh: true })
    const old = refresh()
    selectedTask.value = null; selectedTask.value = task()
    const current = refresh()
    expect(details).to.have.length(2)
    details[0](task()); await old
    expect(calls).to.equal(0)
    expect(data.recommendationState.value.state).to.equal('LOADING')
    expect(refresh()).to.equal(current)
    details[1](task()); await current
    expect(calls).to.equal(1)
    expect(data.recommendationState.value.state).to.equal('READY')
    data.dispose()
  })
  it('does not call the model on failed detail refresh or after identity/task switching', async () => {
    for (const change of ['failure', 'identity', 'task']) {
      const selectedTask = ref(task()), identityScope = ref('owner')
      let release, calls = 0
      const data = useHallData({ selectedTask, selectedAgent: ref(null), identityScope,
        normalizeStatus: v => v, log: { warn() {} }, agentApi: {
          get: async url => {
            if (url.endsWith('/assignee-candidates')) return { items: [], nextAfterAgentId: null }
            await new Promise(r => { release = r })
            if (change === 'failure') throw new Error('offline')
            return { ...task(), taskVersion: '8' }
          }, create: async () => { calls++ }
        } })
      const pending = data.loadTaskRecommendations(selectedTask.value, { refresh: true })
      if (change === 'identity') identityScope.value = 'other'
      if (change === 'task') selectedTask.value = { ...task(), id: 'other' }
      release(); await pending
      expect(calls).to.equal(0)
      expect(data.recommendationState.value.state).to.equal(change === 'failure' ? 'ERROR' : 'IDLE')
      data.dispose()
    }
  })

})


describe('task quotation availability explanations', () => {
  const unavailable = reason => ({ state: 'UNAVAILABLE', quoteId: null, recommendationId: 'rec', amount: null, unavailableReason: reason })
  for (const reason of ['NO_BASELINE', 'OUT_OF_DISTRIBUTION', 'USAGE_INCOMPLETE', 'PRICE_MISSING',
    'BILLING_ROUTE_MISSING', 'MODEL_PRICE_MISSING', 'TOKEN_PRICE_MISSING', 'TOOL_PRICE_MISSING',
    'QUOTE_AMOUNT_OVERFLOW', 'CAPABILITY_MISMATCH']) it(`shows business status for ${reason} without technical details`, () => {
    const quote = unavailable(reason)
    expect(taskQuoteText(quote)).to.equal(reason === 'CAPABILITY_MISMATCH'
      ? '暂不能承办此事项' : '暂无法报价，请重新取价或选择其他承办人。')
    for (const technical of ['首次交付方式', '模型', 'token', '样本', '计费配置', '历史用量']) {
      expect(taskQuoteText(quote)).not.to.include(technical)
    }
    expect(taskQuoteText(quote)).not.to.include('稍后重试')
    expect(taskQuoteText(quote)).not.to.include('0文')
    expect(isAvailableTaskQuote(quote)).to.equal(false)
    const response = result(); response.recommendations[0].quote = quote
    expect(parseAssigneeRecommendation(response, task())).to.equal(response)
  })
  for (const reason of ['NEW_REASON', 'constructor', '__proto__']) it(`keeps unknown reason ${reason} readable without rejecting the whole recommendation`, () => {
    const quote = unavailable(reason)
    expect(taskQuoteText(quote)).to.equal('暂无法报价，请重新取价或选择其他承办人。')
    const response = result(); response.recommendations[0].quote = quote
    expect(parseAssigneeRecommendation(response, task())).to.equal(response)
  })
  it('shows the issued fixed price without creating a client quote', () => {
    const quote = { state: 'AVAILABLE', quoteId: 'issued', recommendationId: 'batch', amount: { currency: 'WEN', amountMinor: '1' }, estimateSummary: { method: 'FIXED_FALLBACK' } }
    expect(taskQuoteText(quote)).to.equal('本次固定报价 1文')
    expect(isAvailableTaskQuote({ ...quote, quoteId: null })).to.equal(false)
  })
  it('keeps an absent quote distinct from an explicitly available zero or positive quote', () => {
    expect(taskQuoteText(null)).to.equal('尚未取得报价')
    for (const amount of ['0', '1', '13']) {
      const quote = { state: 'AVAILABLE', quoteId: 'quote', recommendationId: 'rec', amount: { currency: 'WEN', amountMinor: amount } }
      expect(taskQuoteText(quote)).to.equal(`本次固定报价 ${amount}文`)
      expect(isAvailableTaskQuote(quote)).to.equal(true)
    }
  })
})

describe('independent selected-assignee budget', () => {
  const unavailable = id => ({ taskId: 'task-r1', taskVersion: '7', observedAt: 1, quotes: [{ agentId: id,
    state: 'UNAVAILABLE', quoteId: null, recommendationId: 'batch', amount: null, unavailableReason: 'NO_BASELINE' }] })
  it('requests one explicit ID; retries preserve both headers, new intent replaces both', async () => {
    const calls = []; const { data } = create(async (url, body, opts) => {
      calls.push({ url, body, headers: opts.headers }); if (calls.length === 1) throw new Error('network')
      return unavailable('a')
    })
    await data.loadAssigneeCandidates(); await data.requestBudgets(task(), ['a']); expect(data.budget.value.state).to.equal('ERROR')
    await data.requestBudgets(task(), ['a'], 'retry'); expect(data.budget.value.quotesByAgentId.get('a').state).to.equal('UNAVAILABLE')
    await data.requestBudgets(task(), ['a']); expect(calls).to.have.length(2)
    await data.requestBudgets(task(), ['a'], 'renew'); expect(calls[0].url).to.equal('/tasks/task-r1/quotes')
    expect(calls[0].body).to.deep.equal({ expectedTaskVersion: '7', agentIds: ['a'] }); expect(calls[1].headers).to.deep.equal(calls[0].headers)
    for (const header of ['Idempotency-Key', 'X-Request-Id']) expect(calls[2].headers[header]).to.not.equal(calls[0].headers[header]); data.dispose()
  })
  for (const status of [401, 403, 404]) it(`does not replay a ${status} or infer access from cached or incomplete recommendations`, async () => {
    const calls = []
    let response = result()
    const { data } = create(async (url, body, opts) => {
      if (url.endsWith('/recommend')) return opts.onSuccess(response)
      calls.push(opts.headers)
      throw Object.assign(new Error(), { status })
    })
    try {
      await data.loadTaskRecommendations()
      await data.requestBudgets(task(), ['a'])
      const blocked = status === 404 ? 'CHECK_CANDIDATES' : 'INACCESSIBLE'
      expect(data.budget.value.state).to.equal(blocked)
      await data.loadTaskRecommendations()
      response = { ...result(), candidateSetComplete: false }
      await data.loadTaskRecommendations(task(), { refresh: true })
      expect(data.recommendationState.value.state).to.equal('ERROR')
      expect(data.budget.value.state).to.equal(blocked)
      for (const mode of ['select', 'retry', 'renew']) await data.requestBudgets(task(), ['a'], mode)
      response = result()
      await data.loadTaskRecommendations(task(), { refresh: true })
      expect(data.budget.value.state).to.equal(status === 404 ? 'RECHECKED' : blocked)
      if (status !== 404) await data.requestBudgets(task(), ['a'], 'renew')
      expect(calls).to.have.length(1)
    } finally { data.dispose() }
  })
  it('does not unlock a 404 received after the recommendation check began', async () => {
    let fail, finish
    const { data } = create((url, body, opts) => new Promise((resolve, reject) => {
      if (url.endsWith('/recommend')) finish = () => { opts.onSuccess(result()); resolve() }
      else fail = () => reject(Object.assign(new Error(), { status: 404 }))
    }))
    try {
      await data.loadAssigneeCandidates()
      const pending = data.requestBudgets(task(), ['a'])
      const checking = data.loadTaskRecommendations(task(), { refresh: true })
      fail(); await pending; finish(); await checking
      expect(data.recommendationState.value.state).to.equal('READY')
      expect(data.budget.value.state).to.equal('CHECK_CANDIDATES')
    } finally { data.dispose() }
  })
  it('retires the rejected batch without automatic renewal, and never clears a newer quote for the same agent', async () => {
    const calls = []
    const { data } = create(async (_, body, options) => {
      calls.push(options.headers['Idempotency-Key'])
      return { ...unavailable('a'), quotes: body.agentIds.map(agentId => ({ agentId, state: 'AVAILABLE',
        quoteId: `quote-${calls.length}-${agentId}`, recommendationId: `batch-${calls.length}`,
        amount: { amountMinor: '7', currency: 'WEN' }, unavailableReason: null })) }
    })
    try {
      await data.loadAssigneeCandidates(); data.assigneeCandidates.value.push({ agentId: 'b' })
      await data.requestBudgets(task(), ['a', 'b'])
      const old = data.budget.value.quotesByAgentId.get('a')
      data.rejectBudgetQuote('b', old)
      expect(data.budget.value.state).to.equal('READY')
      data.rejectBudgetQuote('a', old)
      expect(data.budget.value.state).to.equal('REJECTED')
      expect(data.budget.value.quotesByAgentId.size).to.equal(0)
      await data.requestBudgets(task(), ['a', 'b']); await data.requestBudgets(task(), ['a', 'b'], 'retry')
      expect(calls).to.have.length(1)
      await data.requestBudgets(task(), ['a', 'b'], 'renew')
      expect(new Set(calls).size).to.equal(2)
      data.rejectBudgetQuote('a', old)
      expect(data.budget.value.quotesByAgentId.get('a').quoteId).to.equal('quote-2-a')
    } finally { data.dispose() }
  })
  it('validates the entire batch, maps reverse order by agent and reuses the authorized set', async () => {
    let calls = 0, rows = ['b','a']; const { data } = create(async (_url, body) => {
      calls++; expect(body.agentIds).to.deep.equal(['a','b'])
      return { ...unavailable('a'), quotes: rows.map(id => unavailable(id).quotes[0]) }
    })
    await data.loadAssigneeCandidates(); data.assigneeCandidates.value.push({ agentId: 'b' })
    await data.requestBudgets(task(), ['b','a','b']); expect(data.budget.value.quotesByAgentId.get('b').agentId).to.equal('b')
    await data.requestBudgets(task(), ['a','b']); expect(calls).to.equal(1)
    rows = ['a','a']; await data.requestBudgets(task(), ['a','b'], 'renew')
    expect(data.budget.value.state).to.equal('ERROR'); expect(data.budget.value.quotesByAgentId.size).to.equal(0); data.dispose()
  })
  for (const boundary of ['close','version','identity','dispose']) it(`discards a late response after ${boundary}`, async () => {
    let resolve; const { data, selectedTask, identityScope } = create(() => new Promise(done => { resolve = done }))
    await data.loadAssigneeCandidates(); const flight = data.requestBudgets(task(), ['a']); expect(data.budget.value.state).to.equal('LOADING')
    if (boundary === 'close') data.clearBudget(); else if (boundary === 'version') selectedTask.value.taskVersion = '8'
    else if (boundary === 'identity') identityScope.value = 'different'; else data.dispose()
    resolve(unavailable('a')); await flight; expect(data.budget.value.state).to.equal('IDLE'); data.dispose()
  })
})
