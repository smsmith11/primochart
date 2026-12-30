import {useEffect, useState, type ReactNode} from 'react'
import {draftSummary} from './backupReview'
import {CARDIO_FIELDS, formatDuration, effortStarted} from '../domain.js'
import {AccessFrame} from './Access'
import {download, exportLog} from './download'
import {forgetCheckpoint, pendingDrafts, recoverDraft} from './pendingDraft'
import type {Log, ScreenProps} from './types'

function DraftDetails({log, device=false}:{log:Log,device?:boolean}) {
  const draft = log.draft
  return <div>
    <strong>{device ? 'On this device' : 'In your account'}</strong>
    {draft ? <>
      <p>{draftSummary(draft,log.exercises)}</p>
      <details><summary>{device ? 'Review device edits' : 'Review account draft'}</summary>
        {draft.entries.map(entry => {
          const exercise = log.exercises.find(item => item.id === entry.exerciseId)
          return <div key={entry.id}>
            <strong>{exercise.name}</strong>
            {entry.efforts.map(effort => <p key={effort.id}>
              {effort.warmup && 'Warm-up · '}
              {!effortStarted(effort) && !effort.planned ? 'Blank row' : <>
                {effort.planned && !effort.done && 'Planned · '}
                {Number(effort.count)>1 && effort.count+' × '}
                {exercise.measures.map(key => {
                  const value = effort.values[key]
                  const unit = value?.unit || (['weight','assistance'].includes(key) ? exercise.unit :
                    key === 'distance' ? exercise.distanceUnit : key === 'time' ? 's' : key)
                  return String(value?.quantity ?? value ?? '–') + ' ' + unit
                }).join(' × ')}
              </>}
            </p>)}
            {entry.notes && <p>{entry.notes}</p>}
          </div>
        })}
        {draft.cardioEntries?.map(item=><div key={item.id}>
          <strong>{item.name} · {item.environment} · {formatDuration(item.duration)}</strong>
          {Object.entries(item.fields).map(([key,value]) => {
            const field = CARDIO_FIELDS[key]
            return <p key={key}>{field.label} · {String(value)} {field.unit}</p>
          })}
          {!!item.splits?.length && <p>Mile splits · {item.splits.map(formatDuration).join(', ')}</p>}
          {item.notes && <p>{item.notes}</p>}
        </div>)}
        {draft.notes && <p>Workout notes · {draft.notes}</p>}
      </details>
    </> : <p>No open workout</p>}
  </div>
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
        <DraftDetails log={candidate} device/>
        <DraftDetails log={log}/>
        <p>Recovering replaces only the open workout. Your completed history stays the same.</p>
        {withoutRoutine && <p>The linked routine is missing from your account. You can recover this workout and save it as a new routine later.</p>}
        <button className="button primary" disabled={busy} onClick={restore}>{busy?'Saving…':withoutRoutine?'Recover without routine':'Recover device draft'}</button>
        <button className="button" onClick={()=>exportLog(candidate)}>Download with device edits</button>
      </> : <>
        <p>The workout may already be complete or the exercise library has changed. Download the device draft for reference before continuing.</p>
        <button className="button" onClick={()=>download('LiftFolio-draft.json',JSON.stringify(pending.draft,null,2),'application/json')}>Download draft</button>
      </>}
      <button className="button" disabled={busy} onClick={dismiss}>Keep cloud copy and discard device edits</button>
      {error && <p role="alert" className="problem">{error}</p>}
    </div>
  </AccessFrame>
}
