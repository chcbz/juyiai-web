export const queueBusy = error => error?.status === 429 && error.code === 'TOOL_QUEUE_BUSY'

// Only a new intent with a definite negative receipt can be retried automatically.
// Do not abort an in-flight POST: its response may still be the only receipt.
export async function submitWithBackoff(post, current, wait = ms => new Promise(resolve => setTimeout(resolve, ms))) {
  let stopped = document.hidden
  const stop = () => { stopped = true }
  document.addEventListener('visibilitychange', stop)
  window.addEventListener('pagehide', stop)
  try {
    for (let attempt = 0; ; attempt++) {
      try { return await post() }
      catch (error) {
        if (!queueBusy(error) || attempt >= 2 || stopped || !current()) throw error
        // Spread the first wave beyond the 250ms ingress wait; the second crosses the 2s reservation bridge.
        const delay = attempt === 0 ? 300 + Math.random() * 300 : 2000 + Math.random() * 500
        const started = performance.now()
        await wait(delay)
        if (stopped || document.hidden || !current() || performance.now() - started > delay + 1000) throw error
      }
    }
  } finally {
    document.removeEventListener('visibilitychange', stop)
    window.removeEventListener('pagehide', stop)
  }
}
