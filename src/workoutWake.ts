// A request can finish after a tab is hidden, the timer stops or the workout ends.
// Retire it without touching a newer request from the next visible session.
export function holdWorkoutScreen(wake:WakeLock, doc:Document, page:Window) {
  let lock:WakeLockSentinel | undefined
  let pending=false
  let generation=0
  function release() {
    generation++
    pending=false
    if (lock && !lock.released) void lock.release().catch(()=>{})
    lock=undefined
  }
  async function sync() {
    if (doc.hidden) return release()
    if (pending || (lock && !lock.released)) return
    const ticket=generation
    pending=true
    try {
      const next=await wake.request('screen')
      if (generation!==ticket || doc.hidden) await next.release()
      else lock=next
    } catch { /* Power saving or browser policy can deny a wake lock. */ }
    finally { if (generation===ticket) pending=false }
  }
  doc.addEventListener('visibilitychange',sync)
  page.addEventListener('pagehide',release)
  page.addEventListener('pageshow',sync)
  void sync()
  return () => {
    doc.removeEventListener('visibilitychange',sync)
    page.removeEventListener('pagehide',release)
    page.removeEventListener('pageshow',sync)
    release()
  }
}
