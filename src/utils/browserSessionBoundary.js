import { combineAbortSignals, throwIfAborted } from './abortSignals.js'
import { OAUTH_TRANSACTION_STORAGE_KEY } from './oauthTransaction.js'
import { OAUTH_HISTORY_STORAGE_KEY, OAUTH_RESUME_STORAGE_KEY } from './oauthNavigationHistory.js'

export const BROWSER_SESSION_KEY = 'cyf.browser-session.v1'
export const identityKeys = Object.freeze(['api_token', 'userId', 'jiacn', 'openid'])
const BINDING_KEY = 'cyf.oauth.binding.v1'
const CONFIRMED = `${BROWSER_SESSION_KEY}.confirmed:`
const PENDING = 'pending:'
const LOCAL_PENDING = PENDING + 'local'

// A non-secret deny-only marker for new tabs when quota prevents even a shared
// pending generation. It cannot authorize a login or confirm a logout.
function fallbackCookie () {
  return `cyf.logout.${window.location.port || 'default'}=pending`
}

function fallbackPending () {
  return document.cookie.split(/;\s*/).includes(fallbackCookie())
}

// Legacy sessions have no marker or a bare UUID. New logouts keep the latest
// pending marker even after success; only its own confirmation can release it.
export function browserSession () {
  try {
    const storage = window.localStorage
    const marker = storage.getItem(BROWSER_SESSION_KEY)
    let session = marker
    if (marker?.startsWith(PENDING)) {
      const id = marker.slice(PENDING.length)
      if (!browserLogoutPending(id) && storage.getItem(CONFIRMED + id) === id) session = id
    }
    if (window.sessionStorage.getItem(BROWSER_SESSION_KEY) !== null || fallbackPending()) return LOCAL_PENDING
    return storage.getItem(BROWSER_SESSION_KEY) === marker ? session : 'blocked'
  } catch {
    return 'blocked'
  }
}

export function browserLogoutPending (session = browserSession()) {
  return session !== null && !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(session)
}

export function browserLogoutUnshared () {
  const session = browserSession()
  return session === LOCAL_PENDING || session === 'blocked'
}

export function browserSessionId () {
  return browserSession()?.replace(/^pending:/, '') ?? null
}

// Serialize only short synchronous commits, never the network or PKCE digest.
// Even without Web Locks, readers reject an interleaved stale envelope.
export function withIdentityWriteLock (signal, commit) {
  const locks = globalThis.navigator?.locks
  return locks?.request ? locks.request(BROWSER_SESSION_KEY, { signal }, commit) : commit()
}

// Sweep on logout, not on every read. Check the live marker *after* finding
// each key so a concurrent newer confirmation is never collected. UUIDs are
// single-use; obsolete records (including interrupted writes) cannot reactivate.
function pruneConfirmations () {
  try {
    const storage = window.localStorage
    for (let i = storage.length - 1; i >= 0; i--) {
      const key = storage.key(i)
      if (!key?.startsWith(CONFIRMED)) continue
      const id = key.slice(CONFIRMED.length)
      if (!browserLogoutPending(id) && storage.getItem(BROWSER_SESSION_KEY) !== PENDING + id) storage.removeItem(key)
    }
  } catch {
    // A later logout can retry cleanup; stale records never authorize another ID.
  }
}

function publishPending (marker) {
  try {
    window.localStorage.setItem(BROWSER_SESSION_KEY, marker)
    // Verify after cleanup. Only a failed write may be retried, never a
    // successful publication already superseded by another tab.
    return true
  } catch {
    return false
  }
}

export function startBrowserLogout (clearIdentity) {
  let id = null
  try {
    const uuid = window.crypto?.randomUUID?.()
    if (uuid && !browserLogoutPending(uuid)) id = uuid
  } catch {
    // No unique generation: publish a deny-only marker, never a reusable session.
  }
  const marker = id ? PENDING + id : LOCAL_PENDING
  const published = publishPending(marker)
  clearIdentity()
  // Removing the four identity entries may have freed the missing quota.
  if (published || publishPending(marker)) {
    pruneConfirmations()
    try {
      window.sessionStorage.removeItem(BROWSER_SESSION_KEY)
      if (fallbackPending()) document.cookie = `${fallbackCookie()}; Path=/; Max-Age=0; SameSite=Strict`
      if (browserSession() === marker) return id
    } catch {
      // Still attempt the cookie logout, but never release an unverified fence.
    }
  }
  try {
    window.sessionStorage.setItem(BROWSER_SESSION_KEY, LOCAL_PENDING)
  } catch {
    // The cookie marker is independent of session storage.
  }
  try {
    document.cookie = `${fallbackCookie()}; Path=/; SameSite=Strict; Max-Age=31536000`
  } catch {
    // Block this tab and surface the browser handoff warning even if cookies are disabled.
  }
  return null
}

export function clearPendingAuthorization () {
  let cleared = true
  for (const key of [OAUTH_TRANSACTION_STORAGE_KEY, BINDING_KEY, OAUTH_HISTORY_STORAGE_KEY, OAUTH_RESUME_STORAGE_KEY]) {
    try {
      window.sessionStorage.removeItem(key)
    } catch {
      cleared = false
    }
  }
  return cleared
}

// consumeOAuthTransaction removes state. Bind the public S256 challenge instead,
// never a second copy of the verifier, and never in shared storage.
export function bindAuthorization (session, challenge) {
  if (session !== null) window.sessionStorage.setItem(BINDING_KEY, `${session}:${challenge}`)
}

export function matchesAuthorization (session, challenge) {
  return session === null || window.sessionStorage.getItem(BINDING_KEY) === `${session}:${challenge}`
}

export function browserLogoutConfigured (authorizationServer) {
  const { origin } = window.location
  return /^https?:\/\//.test(origin) && (authorizationServer === origin || authorizationServer === `${origin}/`)
}

export async function confirmBrowserLogout (authorizationServer, id, timeout) {
  const { origin } = window.location
  if (!browserLogoutConfigured(authorizationServer)) {
    throw new Error('Browser logout requires same-origin authorization')
  }
  if (id && browserSession() !== PENDING + id) throw new Error('Browser logout superseded')
  if (!Number.isSafeInteger(timeout) || timeout < 0) throw new Error('Invalid logout timeout')
  const { signal, cleanup } = combineAbortSignals({ timeout })
  let onAbort
  try {
    const aborted = new Promise((_, reject) => {
      onAbort = () => reject(signal.reason)
      signal.addEventListener('abort', onAbort, { once: true })
    })
    // This is a browser cookie endpoint, not an authenticated API envelope.
    const response = await Promise.race([aborted, fetch(`${origin}/logout`, {
      method: 'POST', credentials: 'same-origin', mode: 'same-origin', redirect: 'follow', cache: 'no-store', signal
    })])
    throwIfAborted(signal)
    if (response.ok !== true || response.status !== 200 || response.redirected !== true ||
        response.url !== `${origin}/login/index.html?logout` || !id) {
      throw new Error('Browser logout not confirmed')
    }
    await withIdentityWriteLock(signal, () => {
      throwIfAborted(signal)
      if (browserSession() !== PENDING + id) throw new Error('Browser logout superseded')
      // Another tab can start even inside this lock. Never rewrite the latest
      // marker or a shared confirmation slot from a late response.
      window.localStorage.setItem(CONFIRMED + id, id)
      if (browserSession() !== id) {
        pruneConfirmations()
        throw new Error('Browser logout not persisted')
      }
    })
  } finally {
    signal.removeEventListener('abort', onAbort)
    cleanup()
  }
}
