import {useEffect, useState, type ReactNode} from 'react'
import {AccessFrame} from './Access'
import {download, exportLog} from './Data'
import {forgetCheckpoint, pendingDrafts, recoverDraft} from './pendingDraft'
import type {Log, ScreenProps} from './types'

function summary(draft: Log) {
  const sets = draft.entries.reduce((count, entry) => count + entry.efforts.length, 0)
  return [draft.name || 'Workout', draft.date, sets + (sets === 1 ? ' set' : ' sets'),
    draft.cardioEntries?.length ? draft.cardioEntries.length + ' cardio' : ''].filter(Boolean).join(' · ')
}

// Only consult this device after receiving the verified account's server log.
// A recovered draft is a proposal, never an automatic replacement.
export function DraftRecovery({uid, log, save, saving, children}: {
  uid:string, log:Log, saving:boolean, save:ScreenProps['save'], children:ReactNode
}) {
  const [busy,setBusy] = useState(false)
  const [error,setError] = useState('')
  function read() {
    try { return pendingDrafts(uid, log) }
    catch { return [] }
  }
  const [copies,setCopies] = useState(()=>saving ? [] : read())
  const pending = copies[0]
  useEffect(()=>{
    if (!pending) return
    // Another open window may have just finished saving its own edits.
    function refresh(event:StorageEvent) {
      if (event.key === pending.key || !event.key) setCopies(read())
    }
    window.addEventListener('storage',refresh)
    return ()=>window.removeEventListener('storage',refresh)
  },[pending,log])

  if (!pending) return <>{children}</>
  const candidate = recoverDraft(log, pending)
  const withoutRoutine = pending.draft.routineId != null && candidate?.draft.routineId == null
  function dismiss() {
    forgetCheckpoint(pending.key, pending.raw)
    setCopies(copies.slice(1))
    setError('')
  }
  async function restore() {
    if (!candidate || busy) return
    setBusy(true)
    try {
      if (localStorage.getItem(pending.key) !== pending.raw) {
        setCopies(read())
        return
      }
      await save(candidate,'Before recovering a draft')
      dismiss()
    } catch {
      setError('Couldn’t recover the workout. Your device copy is still here.')
    } finally { setBusy(false) }
  }
  return <AccessFrame>
    <header><h1>Recover workout edits?</h1>
      <p>This device has changes from {new Date(pending.savedAt).toLocaleString()} that differ from your account.</p></header>
    <div className="stack">
      {candidate ? <>
        <div><strong>On this device</strong><p>{summary(candidate.draft)}</p></div>
        <div><strong>In your account</strong><p>{log.draft ? summary(log.draft) : 'No open workout'}</p></div>
        <details><summary>Review device edits</summary>
          {candidate.draft.entries.map(entry => {
            const exercise = log.exercises.find(item => item.id === entry.exerciseId)
            return <p key={entry.id}><strong>{exercise.name}</strong> {entry.efforts.map(effort =>
              exercise.measures.map(key => {
                const value = effort.values[key]
                const unit = value?.unit || (['weight','assistance'].includes(key) ? exercise.unit :
                  key === 'distance' ? exercise.distanceUnit : key === 'time' ? 's' : key)
                return String(value?.quantity ?? value ?? '–') + ' ' + unit
              }).join(' × ')).join(' / ')}</p>
          })}
          {candidate.draft.notes && <p>{candidate.draft.notes}</p>}
        </details>
        <p>Recovering replaces only the open workout. Your completed history stays the same.</p>
        {withoutRoutine && <p>The linked routine is missing from your account. You can recover this workout and save it as a new routine later.</p>}
        <button className="button primary" disabled={busy} onClick={restore}>{busy?'Saving…':withoutRoutine?'Recover without routine':'Recover device draft'}</button>
        <button className="button" onClick={()=>exportLog(candidate)}>Download with device edits</button>
      </> : <>
        <p>The workout may already be complete or the exercise library has changed. Download the device draft for reference before continuing.</p>
        <button className="button" onClick={()=>download('Liftfolio-draft.json',JSON.stringify(pending.draft,null,2),'application/json')}>Download draft</button>
      </>}
      <button className="button" disabled={busy} onClick={dismiss}>Keep cloud copy and discard device edits</button>
      {error && <p role="alert" className="problem">{error}</p>}
    </div>
  </AccessFrame>
}
