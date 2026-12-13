import { useCallback, useEffect, useRef, useState } from 'react'
import { errorMessage, saveLog, watchLog } from './cloud'
import { recordFailure } from './diagnostics'
import type { Log, ScreenProps } from './types'

type Save = ScreenProps['save']
type Batch = {
  log: Log
  reason?: string
  before?: Log
  requests: {resolve:()=>void, reject:(error:Error)=>void}[]
}
type Failure = {message:string, conflict:boolean, closing?:boolean}

// One active session per mounted account. Only acknowledged versions become
// bases for writes. Edits during a transaction go into the next batch.
export function useLog(uid:string) {
  const [log,setLog] = useState<Log|null>(null)
  const [saving,setSaving] = useState(false)
  const [failure,setFailure] = useState<Failure|null>(null)
  const [attempt,reconnect] = useState(0)
  const [remoteVersion,setRemoteVersion] = useState(0)
  const session = useRef<{save:Save,flush:()=>void,retry:()=>void}|null>(null)
  useEffect(()=>{
    let revision:string|undefined
    let disposed = false
    let working = false
    let confirming = false
    let blocked = false
    let next:Batch|undefined
    let timer:number
    let newerCopy = false
    const timeout = window.setTimeout(()=>{
      if (revision === undefined) setFailure({message:'Still waiting for your workout log. Check your connection and try again.',conflict:false})
    },12000)
    function fail(error:unknown) {
      if (disposed) return
      window.clearTimeout(timeout)
      blocked = true
      recordFailure(navigator.onLine ? 'sync' : 'connection')
      const conflict = newerCopy || (error as any)?.code==='log/conflict'
      setFailure({message:errorMessage(error),conflict,closing:(error as any)?.code==='log/delete-incomplete'})
      setSaving(false)
    }
    const unsubscribe = watchLog(uid,(data,version)=>{
      window.clearTimeout(timeout)
      if (version === revision) return
      if (working || next || blocked) {
        newerCopy = true
        if (!working) fail({code:'log/conflict'})
        return
      }
      if (revision!==undefined) setRemoteVersion(value=>value+1)
      revision = version
      setLog(data)
      setFailure(null)
    },fail)

    async function flush() {
      window.clearTimeout(timer)
      if (!next || working || disposed || blocked || revision===undefined) return
      working = true
      const batch = next
      next = undefined
      try {
        revision = await saveLog(uid,batch.log,revision,batch.reason,batch.before)
        if (disposed) return
        if(batch.reason) {
          confirming = false
          setLog(batch.log)
        }
        for (const pending of batch.requests) pending.resolve()
        if (newerCopy) fail({code:'log/conflict'})
      } catch (error) {
        if (disposed) return
        fail(error)
        const failed = new Error(errorMessage(error))
        for (const pending of batch.requests) pending.reject(failed)
        const queued = next as Batch|undefined
        for (const pending of queued?.requests || []) pending.reject(failed)
        next = {...(queued ?? batch), requests:[]}
        // Offer the most recent edits for download if the connection failed.
        setLog(next.log)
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
      else setLog(data)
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
        setFailure(null)
        blocked = false
        setSaving(true)
        void flush()
      }
    }
    function beforeUnload(e:BeforeUnloadEvent) {
      if (!working && !next) return
      e.preventDefault()
      e.returnValue=true
    }
    function onHide() { if (document.hidden) void flush() }
    session.current={save,flush,retry}
    window.addEventListener('beforeunload',beforeUnload)
    document.addEventListener('visibilitychange',onHide)
    return ()=>{
      disposed=true
      session.current=null
      unsubscribe()
      window.clearTimeout(timer)
      window.clearTimeout(timeout)
      window.removeEventListener('beforeunload',beforeUnload)
      document.removeEventListener('visibilitychange',onHide)
    }
  },[uid,attempt])
  const save:Save = useCallback((data,reason)=>session.current?.save(data,reason) ??
    Promise.reject(new Error('Sign in again to save.')),[])
  function reload() {
    setLog(null)
    setSaving(false)
    setFailure(null)
    reconnect(number=>number+1)
  }
  return {log, save, saving, failure, reload, retry:()=>session.current?.retry(), remoteVersion}
}
