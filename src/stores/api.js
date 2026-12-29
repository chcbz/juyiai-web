import { useHttp } from '../composables/useHttp.js'
import { encodeHttpRequest, decodeHttpResponse } from '../utils/apiEnvelope.js'
import { defineStore, getActivePinia } from 'pinia'
import { onScopeDispose } from 'vue'
import { useUtilStore } from './util'
import { useGlobalStore } from './global'
import { createCodeChallenge, createOAuthTransaction, safeAppRelativePath } from '../utils/oauthTransaction.js'
import { rememberOAuthBackNavigation } from '../utils/oauthNavigationHistory.js'
import { registerIdentityCleanup, stopIdentityBoundWork } from '../utils/identityLifecycle.js'
import { cancelReauthentication } from '../utils/reauthentication.js'
import { combineAbortSignals, throwIfAborted } from '../utils/abortSignals.js'
import {
  BROWSER_SESSION_KEY, bindAuthorization, browserLogoutPending, browserSession, browserSessionId,
  clearPendingAuthorization, confirmBrowserLogout, identityKeys, matchesAuthorization, startBrowserLogout, withIdentityWriteLock
} from '../utils/browserSessionBoundary.js'

const runtimeEnv = import.meta.env ?? {}

function isNonblankRuntimeString (value) {
  return typeof value === 'string' && value.trim() !== ''
}

function currentReturnPath () {
  return safeAppRelativePath(`${window.location.pathname}${window.location.search}${window.location.hash}`)
}

function unauthenticatedError () {
  const error = new Error('Authentication is required')
  error.code = 'AUTHENTICATION_REQUIRED'
  return error
}

function revokeError (response, code) {
  const error = new Error('Session revocation failed')
  error.status = response.status
  if (code) error.code = code
  return error
}

async function responseErrorCode (response) {
  try {
    const payload = await response.clone().json()
    return typeof payload?.code === 'string' ? payload.code : null
  } catch {
    return null
  }
}

function resetIdentity (store, pinia, removeShared) {
  store.authorizationGeneration += 1
  store.authorizationStarted = false
  cancelReauthentication(store)
  stopIdentityBoundWork()
  if (removeShared) {
    const utilStore = useUtilStore(pinia)
    for (const key of identityKeys) {
      try {
        utilStore.removeLocalStorage(key)
      } catch {
        // Continue clearing independent identity state even if browser storage is unavailable.
      }
    }
  }
  try {
    useGlobalStore(pinia).clearUserIdentity()
  } catch {
    // Registered identity work and token removal are not rolled back by peripheral state failure.
  }
}

function activeBrowserSession (store, session = browserSession()) {
  return !browserLogoutPending(session) && store.browserSessionId === session
}

function observeBrowserSession () {
  const pinia = getActivePinia()
  const target = globalThis.window
  const sync = event => {
    if (event.type === 'storage' && event.key !== BROWSER_SESSION_KEY) return
    // Events may arrive after a fresh login. Read the live generation, never erase shared credentials.
    const store = useApiStore(pinia)
    const id = browserSessionId()
    if (id === store.browserSessionId) return
    store.browserSessionId = id
    resetIdentity(store, pinia, false)
    clearPendingAuthorization()
  }
  target?.addEventListener?.('storage', sync)
  target?.addEventListener?.('pageshow', sync)
  onScopeDispose(() => {
    target?.removeEventListener?.('storage', sync)
    target?.removeEventListener?.('pageshow', sync)
  })
  return browserSessionId()
}

function createIdentityOperation (apiStore, callerSignal) {
  const session = browserSession()
  const authorizationGeneration = apiStore.authorizationGeneration
  const identityController = new AbortController()
  const combined = combineAbortSignals({ signals: [callerSignal, identityController.signal] })
  const unregister = registerIdentityCleanup(() => {
    identityController.abort(new DOMException('Identity cleared', 'AbortError'))
  })
  let cleaned = false

  return {
    session,
    signal: combined.signal,
    assertCurrent () {
      throwIfAborted(combined.signal)
      if (authorizationGeneration !== apiStore.authorizationGeneration ||
          !activeBrowserSession(apiStore, session) || session !== browserSession()) {
        throw new DOMException('Identity changed', 'AbortError')
      }
    },
    cleanup () {
      if (cleaned) return
      cleaned = true
      unregister()
      combined.cleanup()
    }
  }
}

function validateTokenResponse (data) {
  if (!data || typeof data.access_token !== 'string' || data.access_token.trim() === '') {
    throw new Error('Token response is missing access_token')
  }
  if (typeof data.token_type !== 'string' || data.token_type.toLowerCase() !== 'bearer') {
    throw new Error('Token response has an invalid token_type')
  }
  const expiresIn = data.expires_in
  if (typeof expiresIn !== 'number' || !Number.isFinite(expiresIn) || expiresIn <= 0) {
    throw new Error('Token response has an invalid expires_in')
  }
  return { accessToken: data.access_token, expiresIn }
}

export const useApiStore = defineStore('api', {
  state: () => ({
    baseUrl: runtimeEnv.VITE_API_BASE_URL || '',
    dwzDomain: runtimeEnv.VITE_DWZ_DOMAIN,
    oauthClientId: runtimeEnv.VITE_OAUTH_CLIENT_ID,
    browserSessionId: observeBrowserSession(),
    authorizationStarted: false,
    authorizationGeneration: 0
  }),
  actions: {
    oauthRuntimeConfig () {
      return Object.freeze({
        clientId: this.oauthClientId,
        redirectUri: `${window.location.origin}/oauth2/callback`,
        authorizationServer: this.baseUrl || window.location.origin
      })
    },

    async beginAuthorization (returnTo = currentReturnPath()) {
      const session = browserSession()
      if (this.authorizationStarted || !activeBrowserSession(this, session)) return false
      const authorizationGeneration = this.authorizationGeneration
      const current = challenge => {
        if (authorizationGeneration !== this.authorizationGeneration || !this.authorizationStarted) return false
        if ((!challenge || matchesAuthorization(session, challenge)) && session === browserSession()) return true
        this.authorizationStarted = false
        return false
      }
      this.authorizationStarted = true
      try {
        const config = this.oauthRuntimeConfig()
        // Yield once so a synchronous logout can cancel a queued reauthentication
        // before it creates a PKCE transaction.
        await Promise.resolve()
        if (!current()) return false
        const transaction = await createOAuthTransaction({ returnTo, ...config })
        if (!current()) return false
        const codeChallenge = await createCodeChallenge(transaction.codeVerifier)
        if (!current()) return false
        const params = new URLSearchParams({
          response_type: 'code',
          client_id: config.clientId,
          scope: 'openid',
          redirect_uri: config.redirectUri,
          code_challenge: codeChallenge,
          code_challenge_method: 'S256',
          state: transaction.state
        })
        if (!current()) return false
        bindAuthorization(session, codeChallenge)
        rememberOAuthBackNavigation(transaction.state, { now: transaction.createdAt })
        const url = `${config.authorizationServer}/oauth2/authorize?${params.toString()}`
        if (!current(codeChallenge)) return false
        window.location.replace(url)
        return true
      } catch (error) {
        if (authorizationGeneration === this.authorizationGeneration) this.authorizationStarted = false
        throw error
      }
    },

    async token () {
      if (!activeBrowserSession(this)) return null
      const utilStore = useUtilStore()
      const accessToken = utilStore.getLocalStorage('api_token')
      if (!activeBrowserSession(this)) return null
      if (!accessToken) {
        await this.beginAuthorization()
        return null
      }
      return accessToken
    },

    async exchangeCodeForToken (code, transaction, { signal } = {}) {
      if (typeof code !== 'string' || code.trim() === '' ||
          typeof transaction?.codeVerifier !== 'string' || !/^[A-Za-z0-9_-]{86}$/.test(transaction.codeVerifier) ||
          !isNonblankRuntimeString(transaction.clientId) ||
          !isNonblankRuntimeString(transaction.redirectUri) ||
          !isNonblankRuntimeString(transaction.authorizationServer)) {
        throw new Error('Invalid authorization transaction')
      }
      const operation = createIdentityOperation(this, signal)
      try {
        operation.assertCurrent()
        const challenge = operation.session === null ? null : await createCodeChallenge(transaction.codeVerifier)
        const assertBound = () => {
          if (!matchesAuthorization(operation.session, challenge)) throw new DOMException('Authorization expired', 'AbortError')
          operation.assertCurrent()
        }
        assertBound()
        const params = new URLSearchParams({
          grant_type: 'authorization_code',
          code,
          redirect_uri: transaction.redirectUri,
          client_id: transaction.clientId,
          code_verifier: transaction.codeVerifier
        })
        const response = await fetch(`${transaction.authorizationServer}/oauth2/token`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded'
          },
          body: params,
          signal: operation.signal
        })
        operation.assertCurrent()
        if (!response.ok) throw new Error('Token exchange failed')

        const payload = await response.json()
        operation.assertCurrent()
        const token = validateTokenResponse(payload)
        const expiresAt = Date.now() + token.expiresIn * 1000
        await withIdentityWriteLock(operation.signal, () => {
          assertBound()
          useUtilStore().setLocalStorage('api_token', token.accessToken, expiresAt, operation.session)
        })
        assertBound()
        return token.accessToken
      } catch (error) {
        operation.assertCurrent()
        throw error
      } finally {
        operation.cleanup()
      }
    },

    clearIdentity () {
      resetIdentity(this, getActivePinia(), true)
    },

    async logoutCurrentDevice ({ timeout = 8_000 } = {}) {
      this.browserSessionId = 'blocked'
      const id = startBrowserLogout(() => this.clearIdentity())
      this.browserSessionId = id ?? 'blocked'
      let cleared = clearPendingAuthorization()
      try {
        cleared = cleared && identityKeys.every(key => window.localStorage.getItem(key) === null)
      } catch {
        cleared = false
      }
      // Even when persistence fails, attempt to end the same-origin SSO cookie.
      // Without a verified shared fence and cleanup, confirmation must fail.
      await confirmBrowserLogout(this.oauthRuntimeConfig().authorizationServer, cleared ? id : null, timeout)
    },

    async revokeAllSessions ({ signal, timeout = 15_000 } = {}) {
      const token = useUtilStore().getLocalStorage('api_token')
      if (!token) throw unauthenticatedError()

      const requestSignal = combineAbortSignals({ signals: [signal], timeout })
      try {
        throwIfAborted(requestSignal.signal)
        const response = await fetch(`${this.baseUrl}/user/me/sessions/revoke-all`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
          signal: requestSignal.signal
        })
        if (response.status === 204) return
        throw revokeError(response, await responseErrorCode(response))
      } finally {
        requestSignal.cleanup()
      }
    },

    wxJsToken (url) {
      const utilStore = useUtilStore()
      const globalStore = useGlobalStore()

      const wxJsTokenKey = `wx_js_token_${utilStore.getHashCode(url)}`
      let accessToken = utilStore.getLocalStorage(wxJsTokenKey)
      if (!accessToken) {
        const xhr = new XMLHttpRequest()
        const requestId = crypto.randomUUID()
        xhr.open('POST', `${this.baseUrl}/wx/mp/jsapi/signature?appid=${encodeURIComponent(globalStore.user.appid)}&url=${encodeURIComponent(url)}`, false)
        xhr.setRequestHeader('X-Request-Id', requestId)
        xhr.setRequestHeader('Content-Type', 'application/json')
        xhr.send(JSON.stringify(encodeHttpRequest(null, requestId)))
        const { value: data } = decodeHttpResponse(xhr.responseText, { status: xhr.status, requestId, responseRequestId: xhr.getResponseHeader('X-Request-Id') })
        if (data) {
          accessToken = data
          utilStore.setLocalStorage(wxJsTokenKey, accessToken, new Date().getTime() + 6000000)
        }
      }
      return accessToken
    },

    cleanToken () {
      if (!activeBrowserSession(this)) return
      const utilStore = useUtilStore()
      utilStore.removeLocalStorage('api_token')
    },

    async getUserInfo ({ signal } = {}) {
      const operation = createIdentityOperation(this, signal)
      try {
        operation.assertCurrent()
        const data = await useHttp().execute({
          url: `${this.baseUrl}/user/my`,
          method: 'GET',
          authStore: this,
          needAuth: true,
          autoLoading: false,
          signal: operation.signal
        })
        await withIdentityWriteLock(operation.signal, () => {
          operation.assertCurrent()
          // The legacy global setters persist untagged IDs. Publish the profile only
          // after its caches have been committed under the request's generation.
          const util = useUtilStore()
          const expiresAt = Date.now() + 7 * 24 * 60 * 60 * 1000
          for (const [key, value] of [['userId', data.id], ['jiacn', data.jiacn], ['openid', data.openid]]) {
            if (value) util.setLocalStorage(key, value, expiresAt, operation.session)
          }
          operation.assertCurrent()
          const globalStore = useGlobalStore()
          globalStore.user = { ...globalStore.user, ...data }
        })
        operation.assertCurrent()
        return data
      } catch (error) {
        operation.assertCurrent()
        throw error
      } finally {
        operation.cleanup()
      }
    }
  }
})
