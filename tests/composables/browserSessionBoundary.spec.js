import { expect } from 'chai'
import { effectScope, nextTick } from 'vue'
import { readFileSync } from 'node:fs'
import { webcrypto } from 'node:crypto'
import { createPinia, setActivePinia } from 'pinia'
import { useAccountSecuritySession } from '../../src/composables/useAccountSecuritySession.js'
import { useApiStore } from '../../src/stores/api.js'
import { useGlobalStore } from '../../src/stores/global.js'
import { useUtilStore } from '../../src/stores/util.js'
import { redirectLoggedInHome } from '../../src/router/homeLoginRedirect.js'
import { BROWSER_SESSION_KEY, browserLogoutPending, browserSession, confirmBrowserLogout, startBrowserLogout } from '../../src/utils/browserSessionBoundary.js'
import { registerIdentityCleanup } from '../../src/utils/identityLifecycle.js'
import { initiateReauthentication } from '../../src/utils/reauthentication.js'
import { consumeOAuthTransaction, OAUTH_TRANSACTION_STORAGE_KEY } from '../../src/utils/oauthTransaction.js'
import { OAUTH_HISTORY_STORAGE_KEY, OAUTH_RESUME_STORAGE_KEY } from '../../src/utils/oauthNavigationHistory.js'

const hall = readFileSync(new URL('../../src/components/world/JuyiHall.vue', import.meta.url), 'utf8')
const mountHall = new Function('globalStore', 'apiStore', 'router', 'nextTick', 'browserLogoutPending', 'panelDisposed',
  `return (${hall.match(/onMounted\((async \(\) => \{[\s\S]*?\n\})\)/)[1]})()`)
const origin = window.location.origin
const confirmed = { ok: true, status: 200, redirected: true, url: `${origin}/login/index.html?logout` }
const token = { access_token: 'fresh', expires_in: 60, token_type: 'Bearer' }
const oauthKeys = [OAUTH_TRANSACTION_STORAGE_KEY, OAUTH_HISTORY_STORAGE_KEY, OAUTH_RESUME_STORAGE_KEY]
const identityKeys = ['api_token', 'userId', 'openid', 'jiacn']

function deferred () {
  let resolve
  const promise = new Promise(done => { resolve = done })
  return { promise, resolve }
}

async function expectAbort (promise) {
  const [result] = await Promise.allSettled([promise])
  expect(result.status).to.equal('rejected')
  expect(result.reason.name).to.equal('AbortError')
}

describe('current browser session logout', () => {
  const browser = window
  let originalFetch, store, session, requests, routes, redirects

  function reload (baseUrl = '') {
    store?.$dispose()
    setActivePinia(createPinia())
    store = useApiStore()
    store.baseUrl = baseUrl
    store.oauthClientId = 'public-web'
    session = useAccountSecuritySession({ router: { replace: path => routes.push(path) } })
  }

  async function authorize () {
    expect(await store.beginAuthorization('/juyiting')).to.equal(true)
    const state = new URL(redirects.at(-1)).searchParams.get('state')
    reload()
    return consumeOAuthTransaction(state, store.oauthRuntimeConfig())
  }

  beforeEach(() => {
    originalFetch = global.fetch
    localStorage.clear()
    sessionStorage.clear()
    requests = []
    routes = []
    redirects = []
    global.fetch = async (url, options) => { requests.push({ url, options }); return confirmed }
    global.window = Object.assign(new browser.EventTarget(), {
      location: { origin, pathname: '/profile', search: '', hash: '', replace: url => redirects.push(url) },
      history: { length: 2, state: { back: '/' } },
      crypto: webcrypto, localStorage, sessionStorage
    })
    reload()
  })

  afterEach(() => {
    store.$dispose()
    document.cookie = 'cyf.logout.default=; Path=/; Max-Age=0'
    global.window = browser
    global.fetch = originalFetch
    localStorage.clear()
    sessionStorage.clear()
  })

  it('stops work and clears only identity and pending OAuth synchronously; waits for the cookie logout redirect', async () => {
    for (const key of identityKeys) localStorage.setItem(key, 'old')
    for (const key of oauthKeys) sessionStorage.setItem(key, 'old')
    localStorage.setItem('theme', 'dark')
    sessionStorage.setItem('draft', 'kept')
    const response = deferred()
    global.fetch = (url, options) => { requests.push({ url, options }); return response.promise }
    let stopped = 0
    const unregister = registerIdentityCleanup(() => { stopped++ })
    const queued = initiateReauthentication(store)
    const result = session.signOutCurrentDevice()
    unregister()
    expect(stopped).to.equal(1)
    for (const key of identityKeys) expect(localStorage.getItem(key)).to.equal(null)
    for (const key of oauthKeys) expect(sessionStorage.getItem(key)).to.equal(null)
    expect(localStorage.getItem('theme')).to.equal('dark')
    expect(sessionStorage.getItem('draft')).to.equal('kept')
    expect(await queued).to.equal(false)
    expect(session.busy.value).to.equal(true)
    expect(session.status.value).to.equal('')
    expect(await session.signOutCurrentDevice()).to.equal(false)
    expect(await session.signOutAllDevices()).to.equal(false)
    expect(await store.token()).to.equal(null)
    expect(await store.beginAuthorization()).to.equal(false)
    expect(requests).to.have.length(1)
    const { url, options } = requests[0]
    expect(new URL(url, origin).href).to.equal(`${origin}/logout`)
    expect(options).to.include({ method: 'POST', mode: 'same-origin', credentials: 'same-origin', redirect: 'follow', cache: 'no-store' })
    expect(options.body).to.equal(undefined)
    expect(new Headers(options.headers).has('Authorization')).to.equal(false)
    expect(routes).to.deep.equal([])
    response.resolve(confirmed)
    expect(await result).to.equal(true)
    expect(routes).to.deep.equal(['/'])
    expect(session.status.value).to.equal('已退出当前设备。')
    expect(session.busy.value).to.equal(false)
  })

  it('keeps an explicit handoff warning across reload for an unverified authorization root', async () => {
    for (const base of ['https://elsewhere.example', `${origin}.example`, 'not a URL', 'http://user@localhost', '/api', `${origin}/api`]) {
      store.baseUrl = base
      localStorage.setItem('api_token', 'old')
      expect(await session.signOutCurrentDevice()).to.equal(false)
      expect(localStorage.getItem('api_token')).to.equal(null)
      expect(session.error.value).to.contain('重试')
      expect(session.error.value).to.include('本站无法确认').and.include('请勿交接此浏览器').and.include('联系管理员')
      reload(base)
      expect(session.error.value).to.include('联系管理员')
      expect(await store.beginAuthorization()).to.equal(false)
    }
    expect(requests).to.deep.equal([])
    expect(routes).to.deep.equal([])
  })

  it('does not accept a generic 2xx, wrong redirect, error or offline response', async () => {
    for (const override of [
      { status: 204 }, { ok: false }, { redirected: false }, { url: '' }, { url: `${origin}/login/index.html` },
      { url: `${origin}/login/index.html?logout=1` }, { url: 'https://elsewhere.example/login/index.html?logout' }, null
    ]) {
      global.fetch = async () => {
        if (!override) throw new Error('private network diagnostic')
        return { ...confirmed, ...override }
      }
      expect(await session.signOutCurrentDevice()).to.equal(false)
      expect(session.error.value).to.include('重试').and.not.include('private')
      expect(session.status.value).to.equal('')
      expect(session.busy.value).to.equal(false)
      expect(await store.beginAuthorization()).to.equal(false)
    }
    expect(routes).to.deep.equal([])
    expect(redirects).to.deep.equal([])
  })

  it('keeps profile hydration, reauth and callbacks fenced across reload until an explicit retry succeeds', async () => {
    const old = await authorize()
    global.fetch = async () => { throw new TypeError('offline') }
    expect(await session.signOutCurrentDevice()).to.equal(false)
    reload()
    expect(session.error.value).to.include('退出当前设备').and.include('重试')
    global.fetch = async (url, options) => { requests.push({ url, options }); return confirmed }
    expect((await Promise.allSettled([store.getUserInfo()]))[0].status).to.equal('rejected')
    expect(await initiateReauthentication(store)).to.equal(false)
    await expectAbort(store.exchangeCodeForToken('old-code', old))
    expect(requests).to.deep.equal([])
    expect(redirects).to.have.length(1)
    expect(await session.signOutCurrentDevice()).to.equal(true)
    expect(session.error.value).to.equal('')
    expect(routes).to.deep.equal(['/'])
    const fresh = await authorize()
    expect(fresh).not.to.have.property('state')
    expect(JSON.stringify([localStorage, sessionStorage])).not.to.include(fresh.codeVerifier)
    await expectAbort(store.exchangeCodeForToken('old-code', old))
    expect(requests).to.have.length(1)
    global.fetch = async () => ({ ok: true, json: async () => token })
    expect(await store.exchangeCodeForToken('fresh-code', fresh)).to.equal('fresh')
    expect(await store.token()).to.equal('fresh')
  })

  it('sends direct and SPA Hall mounts to profile retry, never background token calls', async () => {
    window.location.pathname = '/juyiting'
    reload()
    expect(redirects).to.deep.equal([])
    window.location.pathname = '/profile'
    global.fetch = async () => { throw new TypeError('offline') }
    expect(await session.signOutCurrentDevice()).to.equal(false)
    for (const path of ['/profile', '/', '/demo', '/oauth2/callback', '/juyiting-other']) {
      window.location.pathname = path
      reload()
      expect(await store.token()).to.equal(null)
      expect(await initiateReauthentication(store)).to.equal(false)
    }
    window.location.pathname = '/juyiting'
    window.location.search = '?panel=tasks'
    expect(await store.token()).to.equal(null)
    expect(redirects).to.deep.equal([])
    const enter = () => mountHall(useGlobalStore(), store, { replace: url => redirects.push(url) }, nextTick, browserLogoutPending, false)
    await enter() // PublicLanding RouterLink: the store already exists.
    expect(redirects).to.deep.equal(['/profile'])
    reload() // Address bar entry creates a fresh store and mounts the same component.
    await enter()
    expect(redirects).to.deep.equal(['/profile', '/profile'])
    expect(await store.token()).to.equal(null)
    expect(await store.token()).to.equal(null)
    window.location.pathname = '/profile'
    reload()
    expect(session.error.value).to.include('退出当前设备').and.include('重试')
    global.fetch = async () => confirmed
    expect(await session.signOutCurrentDevice()).to.equal(true)
    window.location.pathname = '/juyiting'
    reload()
    expect(redirects).to.deep.equal(['/profile', '/profile'])
    expect(await store.beginAuthorization()).to.equal(true)
    expect(new URL(redirects[2]).pathname).to.equal('/oauth2/authorize')
  })

  it('rejects another tab’s pre-logout PKCE after navigation, even after two successful logouts', async () => {
    await store.logoutCurrentDevice()
    await store.beginAuthorization('/juyiting')
    const pending = { ...sessionStorage }
    const state = new URL(redirects[0]).searchParams.get('state')
    await store.logoutCurrentDevice()
    for (const [key, value] of Object.entries(pending)) sessionStorage.setItem(key, value)
    reload()
    const stale = consumeOAuthTransaction(state, store.oauthRuntimeConfig())
    await expectAbort(store.exchangeCodeForToken('stale', stale))
    expect(requests).to.have.length(2)
    expect(localStorage.getItem('api_token')).to.equal(null)
  })

  it('rejects late token JSON when the shared generation changes before a storage event', async () => {
    const old = await authorize()
    const body = deferred()
    const started = deferred()
    global.fetch = async () => ({ ok: true, json: () => { started.resolve(); return body.promise } })
    const exchange = store.exchangeCodeForToken('old', old)
    await started.promise
    localStorage.setItem('cyf.browser-session.v1', webcrypto.randomUUID())
    body.resolve(token)
    await expectAbort(exchange)
    expect(localStorage.getItem('api_token')).to.equal(null)
  })

  for (const legacy of [true, false]) {
    it(`rejects a ${legacy ? 'legacy' : 'bound'} callback writing after another tab checked cleanup`, async () => {
      if (!legacy) await store.logoutCurrentDevice()
      const transaction = await authorize()
      const prior = browserSession()
      const storage = browser.Storage.prototype
      const set = storage.setItem
      const logoutResponse = deferred()
      let logout
      global.fetch = async url => url.endsWith('/logout') ? logoutResponse.promise : { ok: true, json: async () => token }
      storage.setItem = function (key, value) {
        if (key === 'api_token') {
          // Suspend A immediately before the native write. B publishes its fence,
          // clears and verifies all four keys, then waits for the cookie response.
          // No storage event, tab-local cancellation or PKCE invalidation reaches A.
          const id = startBrowserLogout(() => identityKeys.forEach(k => localStorage.removeItem(k)))
          expect(identityKeys.every(k => localStorage.getItem(k) === null)).to.equal(true)
          logout = confirmBrowserLogout(origin, id, 8000)
        }
        set.call(this, key, value)
      }
      try {
        await expectAbort(store.exchangeCodeForToken('late', transaction))
        expect(logout).to.be.a('promise')
        const written = JSON.parse(localStorage.getItem('api_token'))
        expect(written.generation ?? null).to.equal(prior)
        expect(redirectLoggedInHome({})).to.equal(undefined)
      } finally {
        storage.setItem = set
        logoutResponse.resolve(confirmed)
        await logout
      }
      reload()
      expect(useUtilStore().getLocalStorage('api_token')).to.equal(null)
      expect(redirectLoggedInHome({})).to.equal(undefined)
      expect(await store.token()).to.equal(null)
      expect(new URL(redirects.at(-1)).pathname).to.equal('/oauth2/authorize')
    })
  }

  it('does not roll back a newer credential on a failed post-write check', async () => {
    const transaction = await authorize()
    const storage = browser.Storage.prototype
    const set = storage.setItem
    const generation = webcrypto.randomUUID()
    global.fetch = async () => ({ ok: true, json: async () => token })
    storage.setItem = function (key, value) {
      set.call(this, key, value)
      if (key === 'api_token') {
        set.call(this, BROWSER_SESSION_KEY, generation)
        set.call(this, key, JSON.stringify({ data: 'next', expTime: Date.now() + 60000, generation }))
      }
    }
    try {
      await expectAbort(store.exchangeCodeForToken('late', transaction))
    } finally { storage.setItem = set }
    reload()
    expect(await store.token()).to.equal('next')
    expect(redirectLoggedInHome({}).path).to.equal('/juyiting')
  })

  it('checks the captured generation inside the write lock before replacing a newer login', async () => {
    const transaction = await authorize()
    const generation = webcrypto.randomUUID()
    const original = global.navigator
    const names = []
    global.navigator = { locks: { request: async (name, options, commit) => {
      names.push(name)
      localStorage.setItem(BROWSER_SESSION_KEY, generation)
      useUtilStore().setLocalStorage('api_token', 'next', Date.now() + 60000, generation)
      return commit()
    } } }
    global.fetch = async () => ({ ok: true, json: async () => token })
    try {
      await expectAbort(store.exchangeCodeForToken('late', transaction))
    } finally { global.navigator = original }
    expect(names).to.deep.equal([BROWSER_SESSION_KEY])
    expect(useUtilStore().getLocalStorage('api_token')).to.equal('next')
  })

  it('binds the profile caches and token, without changing ordinary keys or accepting untagged data after logout', async () => {
    const util = useUtilStore()
    const expiry = Date.now() + 60000
    for (const key of identityKeys) {
      util.setLocalStorage(key, 'legacy', expiry)
      expect(util.getLocalStorage(key)).to.equal('legacy')
    }
    await store.logoutCurrentDevice()
    const generation = browserSession()
    for (const key of identityKeys) {
      localStorage.setItem(key, JSON.stringify({ data: 'legacy', expTime: expiry }))
      expect(util.getLocalStorage(key)).to.equal(null)
    }
    expect(redirectLoggedInHome({})).to.equal(undefined)
    const transaction = await authorize()
    global.fetch = async () => ({ ok: true, json: async () => token })
    await store.exchangeCodeForToken('current', transaction)
    const profile = { id: 11, username: 'next', jiacn: 'hero', openid: 'wx' }
    global.fetch = async (url, { headers }) => {
      expect(url).to.equal('/user/my')
      expect(headers.Authorization).to.equal('Bearer fresh')
      return new Response(JSON.stringify({
        protocolVersion: 1, requestId: headers['X-Request-Id'], code: 'E0', msg: 'ok', data: profile
      }), { status: 200, headers: { 'X-Request-Id': headers['X-Request-Id'] } })
    }
    expect(await store.getUserInfo()).to.deep.equal(profile)
    expect(useGlobalStore().user).to.include(profile)
    for (const key of identityKeys) expect(JSON.parse(localStorage.getItem(key)).generation).to.equal(generation)
    expect(useGlobalStore().getUserId).to.equal(11)
    util.setLocalStorage('theme', 'dark', expiry)
    expect(JSON.parse(localStorage.getItem('theme'))).to.deep.equal({ data: 'dark', expTime: expiry })
    localStorage.setItem(BROWSER_SESSION_KEY, webcrypto.randomUUID())
    for (const key of identityKeys) expect(util.getLocalStorage(key)).to.equal(null)
    expect(util.getLocalStorage('theme')).to.equal('dark')
  })

  it('never publishes a profile whose session changed inside a cache write', async () => {
    useUtilStore().setLocalStorage('api_token', 'current', Date.now() + 60000)
    global.fetch = async (_, { headers }) => new Response(JSON.stringify({
      protocolVersion: 1, requestId: headers['X-Request-Id'], code: 'E0', msg: 'ok',
      data: { id: 9, jiacn: 'old', openid: 'old' }
    }), { status: 200, headers: { 'X-Request-Id': headers['X-Request-Id'] } })
    const storage = browser.Storage.prototype
    const set = storage.setItem
    storage.setItem = function (key, value) {
      if (key === 'userId') set.call(this, BROWSER_SESSION_KEY, webcrypto.randomUUID())
      set.call(this, key, value)
    }
    try {
      await expectAbort(store.getUserInfo())
    } finally { storage.setItem = set }
    expect(useGlobalStore().user.id).to.equal(null)
    for (const key of identityKeys) expect(useUtilStore().getLocalStorage(key)).to.equal(null)
  })

  it('rechecks shared generation after PKCE digest and before leaving for authorization', async () => {
    const digest = deferred()
    const started = deferred()
    window.crypto = {
      getRandomValues: bytes => webcrypto.getRandomValues(bytes),
      subtle: { digest: () => { started.resolve(); return digest.promise } }
    }
    const beginning = store.beginAuthorization()
    await started.promise
    localStorage.setItem('cyf.browser-session.v1', webcrypto.randomUUID())
    digest.resolve(new Uint8Array(32).buffer)
    expect(await beginning).to.equal(false)
    expect(store.authorizationStarted).to.equal(false)
    expect(redirects).to.deep.equal([])
  })

  it('does not leave for authorization if the persisted PKCE binding is lost during history setup', async () => {
    await store.logoutCurrentDevice()
    window.history = {
      get length () {
        sessionStorage.removeItem('cyf.oauth.binding.v1')
        return 1
      }
    }
    expect(await store.beginAuthorization()).to.equal(false)
    expect(store.authorizationStarted).to.equal(false)
    expect(redirects).to.deep.equal([])
  })

  it('does not attach the next account to stale work before storage notification', async () => {
    const key = 'cyf.browser-session.v1'
    const newValue = webcrypto.randomUUID()
    localStorage.setItem(key, newValue)
    localStorage.setItem('api_token', JSON.stringify({ data: 'next', expTime: Date.now() + 60000, generation: newValue }))
    store.cleanToken()
    expect(await store.token()).to.equal(null)
    expect(await initiateReauthentication(store)).to.equal(false)
    expect(redirects).to.deep.equal([])
    window.dispatchEvent(new browser.StorageEvent('storage', { key, newValue, storageArea: localStorage }))
    expect(await store.token()).to.equal('next')
  })

  it('checks the exact PKCE binding again after a token response has been read', async () => {
    await store.logoutCurrentDevice()
    const current = await authorize()
    global.fetch = async () => ({
      ok: true,
      json: async () => {
        sessionStorage.removeItem('cyf.oauth.binding.v1')
        return token
      }
    })
    await expectAbort(store.exchangeCodeForToken('code', current))
    expect(localStorage.getItem('api_token')).to.equal(null)
  })

  for (const unavailable of ['missing', 'throwing']) {
    it(`clears synchronously and ends the cookie but stays fenced with a ${unavailable} UUID source`, async () => {
      window.crypto = unavailable === 'missing' ? {} : { randomUUID () { throw new Error('unavailable') } }
      for (const key of identityKeys) localStorage.setItem(key, 'old')
      for (const key of oauthKeys) sessionStorage.setItem(key, 'old')
      const logout = session.signOutCurrentDevice()
      for (const key of identityKeys) expect(localStorage.getItem(key)).to.equal(null)
      for (const key of oauthKeys) expect(sessionStorage.getItem(key)).to.equal(null)
      expect(await logout).to.equal(false)
      expect(requests.map(r => r.url)).to.deep.equal([`${origin}/logout`])
      expect(routes).to.deep.equal([])
      expect(session.status.value).to.equal('')
      expect(session.error.value).to.include('请勿交接此浏览器').and.include('联系管理员')
      window.crypto = webcrypto
      sessionStorage.clear()
      reload()
      expect(await store.token()).to.equal(null)
      expect(await store.beginAuthorization()).to.equal(false)
      expect(session.error.value).to.include('请勿交接此浏览器')
      expect(await session.signOutCurrentDevice()).to.equal(true)
      expect(await store.beginAuthorization()).to.equal(true)
    })
  }

  it('retries the shared marker only after clearing identity to free quota', async () => {
    for (const key of identityKeys) localStorage.setItem(key, 'old')
    localStorage.setItem('theme', 'dark')
    const storage = browser.Storage.prototype
    const set = storage.setItem
    const counts = []
    storage.setItem = function (key, value) {
      if (this === localStorage && key === BROWSER_SESSION_KEY && value.startsWith('pending:')) {
        counts.push(identityKeys.filter(k => this.getItem(k)).length)
        if (counts.at(-1)) throw new DOMException('full', 'QuotaExceededError')
      }
      set.call(this, key, value)
    }
    try {
      expect(await session.signOutCurrentDevice()).to.equal(true)
    } finally { storage.setItem = set }
    expect(counts).to.deep.equal([4, 0])
    expect(localStorage.getItem('theme')).to.equal('dark')
    expect(requests.map(r => r.url)).to.deep.equal([`${origin}/logout`])
    expect(routes).to.deep.equal(['/'])
  })

  it('keeps the tab fenced on reload if shared storage rejects the marker and permits explicit repair', async () => {
    localStorage.setItem('api_token', 'old')
    const storage = browser.Storage.prototype
    const set = storage.setItem
    storage.setItem = function (key, value) {
      if (this === localStorage) throw new Error('storage unavailable')
      set.call(this, key, value)
    }
    try {
      expect(await session.signOutCurrentDevice()).to.equal(false)
      expect(localStorage.getItem('api_token')).to.equal(null)
      expect(requests.map(r => r.url)).to.deep.equal([`${origin}/logout`])
      expect(session.error.value).to.include('请勿交接此浏览器').and.include('联系管理员')
      expect(session.status.value).to.equal('')
      expect(routes).to.deep.equal([])
      reload()
      expect(await store.beginAuthorization()).to.equal(false)
      sessionStorage.clear() // New tab, without the original tab's fallback.
    } finally { storage.setItem = set }
    reload()
    expect(session.error.value).to.include('请勿交接此浏览器').and.include('联系管理员')
    expect(await store.beginAuthorization()).to.equal(false)
    expect(await session.signOutCurrentDevice()).to.equal(true)
    expect(await store.beginAuthorization()).to.equal(true)
  })

  it('keeps new tabs fenced when both the shared write and cookie logout fail', async () => {
    const storage = browser.Storage.prototype
    const set = storage.setItem
    storage.setItem = function (key, value) {
      if (this === localStorage) throw new DOMException('full', 'QuotaExceededError')
      set.call(this, key, value)
    }
    global.fetch = async url => { requests.push(url); throw new TypeError('offline') }
    try {
      expect(await session.signOutCurrentDevice()).to.equal(false)
      expect(requests).to.deep.equal([`${origin}/logout`])
      sessionStorage.clear()
      reload()
      expect(await store.token()).to.equal(null)
      expect(await initiateReauthentication(store)).to.equal(false)
      expect(session.error.value).to.include('请勿交接此浏览器').and.include('联系管理员')
      expect(redirects).to.deep.equal([])
    } finally { storage.setItem = set }
  })

  it('does not announce success when local identity removal is incomplete', async () => {
    localStorage.setItem('api_token', 'old')
    const storage = browser.Storage.prototype
    const remove = storage.removeItem
    storage.removeItem = function (key) {
      if (key === 'api_token') throw new Error('storage unavailable')
      remove.call(this, key)
    }
    try {
      expect(await session.signOutCurrentDevice()).to.equal(false)
      expect(session.error.value).to.include('重试')
      expect(await store.token()).to.equal(null)
      expect(routes).to.deep.equal([])
    } finally { storage.removeItem = remove }
    expect(await session.signOutCurrentDevice()).to.equal(true)
  })

  it('finishes the cookie logout but never navigates from a disposed profile', async () => {
    const scope = effectScope()
    const view = scope.run(() => useAccountSecuritySession({ router: { replace: path => routes.push(path) } }))
    const response = deferred()
    global.fetch = () => response.promise
    const result = view.signOutCurrentDevice()
    scope.stop()
    response.resolve(confirmed)
    expect(await result).to.equal(true)
    expect(routes).to.deep.equal([])
    expect(view.status.value).to.equal('')
    expect(await store.beginAuthorization()).to.equal(true)
  })

  it('stops old tab work on notification without removing newer shared identity, even for delayed events', async () => {
    const profile = useGlobalStore()
    profile.setUser({ id: 7 })
    await store.beginAuthorization()
    const key = 'cyf.browser-session.v1'
    const newValue = webcrypto.randomUUID()
    localStorage.setItem(key, newValue)
    for (const identityKey of identityKeys) localStorage.setItem(identityKey, 'new')
    let stopped = 0
    const unregister = registerIdentityCleanup(() => { stopped++ })
    try {
      const notify = () => window.dispatchEvent(new browser.StorageEvent('storage', { key, newValue, storageArea: localStorage }))
      notify()
      notify()
      expect(stopped).to.equal(1)
      expect(profile.user.id).to.equal(null)
      expect(store.authorizationStarted).to.equal(false)
      expect(sessionStorage.getItem(OAUTH_TRANSACTION_STORAGE_KEY)).to.equal(null)
      for (const identityKey of identityKeys) expect(localStorage.getItem(identityKey)).to.equal('new')
    } finally { unregister() }
  })

  it('times out even if fetch ignores abort, and a late success cannot undo a failed retry', async () => {
    const response = deferred()
    let signal
    global.fetch = (_url, options) => { signal = options.signal; return response.promise }
    const [outcome] = await Promise.allSettled([store.logoutCurrentDevice({ timeout: 5 })])
    expect(outcome.reason.name).to.equal('TimeoutError')
    expect(signal.aborted).to.equal(true)
    global.fetch = async () => ({ ...confirmed, status: 500 })
    expect(await session.signOutCurrentDevice()).to.equal(false)
    response.resolve(confirmed)
    await Promise.resolve()
    reload()
    expect(await store.beginAuthorization()).to.equal(false)
    expect(routes).to.deep.equal([])
  })

  it('does not release a newer tab’s fence from an earlier in-flight logout', async () => {
    const response = deferred()
    global.fetch = () => response.promise
    const previous = session.signOutCurrentDevice()
    reload()
    global.fetch = async () => ({ ...confirmed, redirected: false })
    expect(await session.signOutCurrentDevice()).to.equal(false)
    response.resolve(confirmed)
    expect(await previous).to.equal(false)
    expect(await store.beginAuthorization()).to.equal(false)
    expect(routes).to.deep.equal([])
  })

  for (const locked of [false, true]) {
    it(`preserves a failed logout published between the final check and write ${locked ? 'with' : 'without'} Web Locks`, async () => {
      const original = global.navigator
      const storage = browser.Storage.prototype
      const set = storage.setItem
      let commits = 0
      global.navigator = locked ? { locks: { request: async (_, options, commit) => { commits++; return commit() } } } : {}
      let second, marker
      try {
        const first = session.signOutCurrentDevice()
        global.fetch = async () => ({ ...confirmed, status: 500 })
        // A has published and fetched. Interrupt its next native write, not its
        // network response: even an exclusive commit lock cannot stop B starting.
        storage.setItem = function (key, value) {
          if (this === localStorage) {
            storage.setItem = set
            reload()
            second = session.signOutCurrentDevice()
            marker = localStorage.getItem(BROWSER_SESSION_KEY)
          }
          set.call(this, key, value)
        }
        expect(await first).to.equal(false)
        expect(await second).to.equal(false)
      } finally {
        storage.setItem = set
        global.navigator = original
      }
      expect(commits).to.equal(locked ? 1 : 0)
      expect(marker).to.equal(`pending:${store.browserSessionId}`)
      expect(localStorage.getItem(BROWSER_SESSION_KEY)).to.equal(marker)
      sessionStorage.clear()
      reload()
      expect(session.error.value).to.include('重试')
      expect(await store.token()).to.equal(null)
      expect(await store.beginAuthorization()).to.equal(false)
      expect(redirects).to.deep.equal([])
      expect(routes).to.deep.equal([])
    })
  }

  it('does not displace a newer confirmation or credential with a late confirmation', async () => {
    const storage = browser.Storage.prototype
    const set = storage.setItem
    const first = session.signOutCurrentDevice()
    const next = webcrypto.randomUUID()
    storage.setItem = function (key, value) {
      if (this === localStorage) {
        storage.setItem = set
        set.call(this, BROWSER_SESSION_KEY, `pending:${next}`)
        set.call(this, `${BROWSER_SESSION_KEY}.confirmed:${next}`, next)
        useUtilStore().setLocalStorage('api_token', 'next', Date.now() + 60000, next)
      }
      set.call(this, key, value)
    }
    try {
      expect(await first).to.equal(false)
    } finally { storage.setItem = set }
    reload()
    expect(browserSession()).to.equal(next)
    expect(await store.token()).to.equal('next')
    expect(redirects).to.deep.equal([])
  })

  it('rejects a confirmation if the latest logout changes during the read', async () => {
    await store.logoutCurrentDevice()
    const id = browserSession()
    const storage = browser.Storage.prototype
    const get = storage.getItem
    const next = `pending:${webcrypto.randomUUID()}`
    storage.getItem = function (key) {
      const value = get.call(this, key)
      if (this === localStorage && key === `${BROWSER_SESSION_KEY}.confirmed:${id}`) this.setItem(BROWSER_SESSION_KEY, next)
      return value
    }
    try {
      expect(browserLogoutPending()).to.equal(true)
    } finally { storage.getItem = get }
    expect(browserSession()).to.equal(next)
  })

  it('keeps a failed confirmation fenced and prunes obsolete confirmations on retry', async () => {
    const storage = browser.Storage.prototype
    const set = storage.setItem
    storage.setItem = function (key, value) {
      if (key.startsWith(`${BROWSER_SESSION_KEY}.confirmed:`)) throw new DOMException('full', 'QuotaExceededError')
      set.call(this, key, value)
    }
    try {
      expect(await session.signOutCurrentDevice()).to.equal(false)
    } finally { storage.setItem = set }
    reload()
    expect(await store.beginAuthorization()).to.equal(false)
    for (let i = 0; i < 4; i++) await store.logoutCurrentDevice()
    expect(Object.keys(localStorage)).to.have.members([BROWSER_SESSION_KEY, `${BROWSER_SESSION_KEY}.confirmed:${browserSession()}`])
  })
})
