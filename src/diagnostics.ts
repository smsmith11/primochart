type Failure = 'screen' | 'request' | 'script' | 'sync' | 'connection'
const key = 'primochart:diagnostics'
// Keep the report local to this tab. Never record URLs, exceptions, forms,
// Firebase identifiers or the contents of a user's workout.
export function diagnostics() {
  try {
    const values = JSON.parse(sessionStorage.getItem(key) ?? '[]')
    return Array.isArray(values) ? values.filter(item =>
      typeof item === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\dZ · (screen|request|script|sync|connection)$/.test(item)
    ).slice(-10) as string[] : []
  } catch { return [] }
}

export function recordFailure(kind:Failure) {
  try {
    const line = new Date().toISOString().slice(0,16) + 'Z · ' + kind
    const items = diagnostics()
    if(items.at(-1)!==line) sessionStorage.setItem(key,JSON.stringify([...items,line].slice(-10)))
  } catch { /* Reporting must work without storage access. */ }
}

export function monitor() {
  window.addEventListener('unhandledrejection',()=>recordFailure('request'))
  window.addEventListener('error',()=>recordFailure('script'))
}
