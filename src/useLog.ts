import { useCallback, useEffect, useRef, useState } from 'react'
import { errorMessage } from './auth'
import { saveLog, watchLog, type DamagedLog } from './cloud'
import { checkpoint, checkpointKey, forgetCheckpoint } from './pendingDraft'
import { rebaseDraft, sameWorkout } from './log-parts'
import { recordFailure } from './diagnostics'
import type { Log, ScreenProps } from './types'

type Save = ScreenProps['save']
type Batch = {
  log: Log
  reason?: string
  before?: Log
  requests: {resolve:()=>void, reject:(error:Error)=>void}[]
}
type Failure = {message:string, conflict:boolean, closing?:boolean, confirmedAction?:boolean, damaged?:DamagedLog}

// One active session per mounted account. Only acknowledged versions become
// bases for writes. Edits during a transaction go into the next batch.
export function useLog(uid:string) {
  const [log,setLog] = useState<Log|null>(null)
  const [progress,setProgress] = useState('')
  const [copyUnavailable,setCopyUnavailable] = useState(false)
  const [saving,setSaving] = useState(false)
  const [failure,setFailure] = useState<Failure|null>(null)
  const [attempt,reconnect] = useState(0)
  const [remoteVersion,setRemoteVersion] = useState(0)
  const [resetVersion,setResetVersion] = useState(0)
  const [workoutVersion,setWorkoutVersion] = useState(0)
  const session = useRef<{save:Save,flush:()=>void,retry:()=>void,reload:()=>void}|null>(null)
  useEffect(()=>{
    const key = checkpointKey(uid)
    setProgress('')
    let revision:string|undefined
    let base:Log|undefined
    let disposed = false
    let working = false
    let confirming = false
    let blocked = false
    let next:Batch|undefined
    let timer:number
    let wake: (()=>void)|undefined
    let newerCopy:{log:Log, revision:string}|undefined
    const startTimeout = () => window.setTimeout(()=>{
      if (!disposed && revision === undefined) setFailure({message:'Still waiting for your workout log. Check your connection and try again.',conflict:false})
    },12000)
    let timeout = startTimeout()
    function fail(error:unknown, damaged?:DamagedLog) {
      if (disposed) return
      window.clearTimeout(timeout)
      blocked = true
      recordFailure(navigator.onLine ? 'sync' : 'connection')
      const conflict = !!newerCopy || (error as any)?.code==='log/conflict'
      if (next) {
        // Even a queued, explicitly confirmed edit must be included in the
        // downloadable copy if a conflict stops the timer before it can run.
        const failed = new Error(errorMessage(error))
        for (const request of next.requests) request.reject(failed)
        next.requests = []
        setLog(next.log)
      }
      setFailure({message:errorMessage(error),conflict,damaged,closing:(error as any)?.code==='log/delete-incomplete',
        confirmedAction:!!next?.reason})
      setSaving(false)
    }
    function receive(data:Log, version:string, discardLocal=false) {
      if (revision!==undefined) {
        setRemoteVersion(value=>value+1)
        if (discardLocal) setResetVersion(value=>value+1)
        // Preferences and history can refresh while a workout form is open.
        // Undo relies on the identity of the unchanged exercise definition.
        if (!discardLocal && base && sameWorkout(base,data) && JSON.stringify(base.groups)===JSON.stringify(data.groups)) {
          data = {...data, exercises:base.exercises}
        } else setWorkoutVersion(value=>value+1)
      }
      revision = version
      base = data
      setLog(data)
      setFailure(null)
      return data
    }
    // Only replay draft-only edits over a server update that left the draft
    // and its exercise definitions untouched. All other collisions need review.
    function mergePending(batch:Batch) {
      if (!newerCopy || !base || batch.reason) return false
      const merged = rebaseDraft(base, batch.log, newerCopy.log)
      if (!merged) return false
      const received = receive(newerCopy.log, newerCopy.revision)
      newerCopy = undefined
      next = {...batch, log:{...received, draft:merged.draft}}
      setLog(next.log)
      return true
    }
    const unsubscribe = watchLog(uid,(data,version)=>{
      window.clearTimeout(timeout)
      if (version === revision) return
      // An invalid first snapshot may have been repaired in another window.
      if (revision === undefined && !next) blocked = false
      if (working || next || blocked) {
        newerCopy = {log:data, revision:version}
        wake?.()
        if (!working && (blocked || !next || !mergePending(next))) fail({code:'log/conflict'})
        return
      }
      receive(data,version)
    },fail,message=>{
      if(disposed || revision!==undefined) return
      window.clearTimeout(timeout)
      timeout = startTimeout()
      setProgress(message)
    })

    async function flush() {
      window.clearTimeout(timer)
      if (!next || working || disposed || blocked || revision===undefined) return
      working = true
      const batch = next
      next = undefined
      try {
        revision = await saveLog(uid,batch.log,revision,batch.reason,batch.before)
        if (disposed) return
        base = batch.log
        if (!next) {
          forgetCheckpoint(key)
          setCopyUnavailable(false)
        }
        if(batch.reason) {
          confirming = false
          setLog(batch.log)
        }
        for (const pending of batch.requests) pending.resolve()
        if (newerCopy) {
          if (next) {
            if (!mergePending(next)) fail({code:'log/conflict'})
          } else {
            // A later server revision arrived while this save was finishing.
            receive(newerCopy.log, newerCopy.revision)
            newerCopy = undefined
          }
        }
      } catch (error) {
        if (disposed) return
        // Firestore can reject a stale revision just before the listener
        // finishes validating that revision. Let the listener catch up once.
        if (!newerCopy && !batch.reason && (error as any)?.code==='log/conflict') {
          await new Promise<void>(resolve=>{
            const wait = window.setTimeout(resolve, 1500)
            wake = () => { window.clearTimeout(wait); resolve() }
          })
          wake = undefined
          if (disposed || blocked) return
        }
        const queued = next as Batch|undefined
        if (!batch.reason && (error as any)?.code === 'log/conflict' && mergePending(queued
          ? {...queued, requests:[...batch.requests, ...queued.requests]} : batch)) return
        next = queued ? {...queued, requests:[...batch.requests, ...queued.requests]} : batch
        fail(error)
      } finally {
        working = false
        if (!disposed && !blocked) {
          if (next) void flush()
          else setSaving(false)
        }
      }
    }
    function save(data:Log,reason?:string) {
      if (disposed || blocked || revision===undefined) return Promise.reject(new Error('Reconnect before saving.'))
      if (confirming) return Promise.reject(new Error('Wait for the previous change to finish saving.'))
      // Reflect keystrokes immediately. Keep corrections, imports and other
      // confirmed actions in their dialog until the server accepts the change.
      if(reason) confirming = true
      else {
        if (data.draft && data.draft !== base?.draft) {
          try {
            checkpoint(key, data)
            setCopyUnavailable(false)
          } catch {
            setCopyUnavailable(true)
          }
        }
        setLog(data)
      }
      setSaving(true)
      // If an edit and discard arrive during the same debounce window, the
      // pre-discard snapshot must include the edit still waiting to upload.
      const batch:Batch = {
        log:data, reason:reason||next?.reason, requests:next?.requests||[],
        before:reason ? next?.log : next?.before,
      }
      next = batch
      const done = new Promise<void>((resolve,reject)=>batch.requests.push({resolve,reject}))
      window.clearTimeout(timer)
      timer = window.setTimeout(flush,reason || !data.draft ? 0 : 380)
      return done
    }
    function retry() {
      if (!next || newerCopy || revision===undefined) {
        setLog(null)
        setFailure(null)
        reconnect(number=>number+1)
      } else {
        if (next.reason && base) setLog(base)
        setFailure(null)
        blocked = false
        setSaving(true)
        void flush()
      }
    }
    function reload() {
      // The user explicitly chose the cloud copy. Prefer the validated
      // snapshot already received, preserving active forms and live sensors.
      forgetCheckpoint(key)
      setCopyUnavailable(false)
      if (newerCopy) {
        blocked = false
        confirming = false
        next = undefined
        receive(newerCopy.log, newerCopy.revision, true)
        newerCopy = undefined
      } else {
        setLog(null)
        setFailure(null)
        reconnect(number=>number+1)
      }
    }
    function beforeUnload(e:BeforeUnloadEvent) {
      if (!working && !next) return
      e.preventDefault()
      e.returnValue=true
    }
    function onHide() { if (document.hidden) void flush() }
    session.current={save,flush,retry,reload}
    window.addEventListener('beforeunload',beforeUnload)
    document.addEventListener('visibilitychange',onHide)
    window.addEventListener('pagehide',flush)
    return ()=>{
      disposed=true
      wake?.()
      session.current=null
      unsubscribe()
      window.clearTimeout(timer)
      window.clearTimeout(timeout)
      window.removeEventListener('beforeunload',beforeUnload)
      document.removeEventListener('visibilitychange',onHide)
      window.removeEventListener('pagehide',flush)
    }
  },[uid,attempt])
  const save:Save = useCallback((data,reason)=>session.current?.save(data,reason) ??
    Promise.reject(new Error('Sign in again to save.')),[])
  return {log, save, saving, copyUnavailable, failure, progress, reload:()=>session.current?.reload(), retry:()=>session.current?.retry(), remoteVersion, workoutVersion, resetVersion}
}
