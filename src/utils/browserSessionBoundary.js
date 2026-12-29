import { combineAbortSignals, throwIfAborted } from './abortSignals.js'
import { OAUTH_TRANSACTION_STORAGE_KEY } from './oauthTransaction.js'
import { OAUTH_HISTORY_STORAGE_KEY, OAUTH_RESUME_STORAGE_KEY } from './oauthNavigationHistory.js'

export const BROWSER_SESSION_KEY = 'cyf.browser-session.v1'
const BINDING_KEY = 'cyf.oauth.binding.v1'
const PENDING = 'pending:'

// No marker means a legacy session. Only a confirmed logout leaves a bare UUID.
export function browserSession () {
  try {
    if (window.sessionStorage.getItem(BROWSER_SESSION_KEY) !== null) return PENDING + 'local'
    return window.localStorage.getItem(BROWSER_SESSION_KEY)
  } catch {
    return 'blocked'
  }
}

export function browserLogoutPending (session = browserSession()) {
  return session !== null && !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(session)
}

// Called only on initial app/store setup. A background token request must never navigate.
export function redirectPendingHallEntry () {
  const location = globalThis.window?.location
  if (/^\/juyiting\/?$/.test(location?.pathname) && browserSession()?.startsWith(PENDING)) {
    location.replace('/profile')
  }
}

export function browserSessionId () {
  return browserSession()?.replace(/^pending:/, '') ?? null
}

export function startBrowserLogout () {
  try {
    const id = crypto.randomUUID()
    window.localStorage.setItem(BROWSER_SESSION_KEY, PENDING + id)
    window.sessionStorage.removeItem(BROWSER_SESSION_KEY)
    return id
  } catch (error) {
    // If shared storage cannot be written, still prevent this tab from silently retrying SSO.
    window.sessionStorage.setItem(BROWSER_SESSION_KEY, PENDING + 'local')
    throw error
  }
}

export function clearPendingAuthorization () {
  for (const key of [OAUTH_TRANSACTION_STORAGE_KEY, BINDING_KEY, OAUTH_HISTORY_STORAGE_KEY, OAUTH_RESUME_STORAGE_KEY]) {
    window.sessionStorage.removeItem(key)
  }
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
  if (browserSession() !== PENDING + id) throw new Error('Browser logout superseded')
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
        response.url !== `${origin}/login/index.html?logout` || browserSession() !== PENDING + id) {
      throw new Error('Browser logout not confirmed')
    }
    window.localStorage.setItem(BROWSER_SESSION_KEY, id)
    if (browserSession() !== id) throw new Error('Browser logout not persisted')
  } finally {
    signal.removeEventListener('abort', onAbort)
    cleanup()
  }
}
