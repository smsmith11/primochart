import type {HealthData} from './healthFiles'

// Only worker/transfer failures return undefined so the caller can retry locally.
// A file error is final even when the parser never reported progress.
export function readHealthWorker(file:File,date:string,mode:'day'|'heart',signal:AbortSignal,
                                 progress:(pct:number)=>void):Promise<HealthData|undefined> {
  return new Promise((resolve,reject)=>{
    if (signal.aborted) return reject(signal.reason)
    let worker:Worker
    try {
      worker=new Worker(new URL('./healthFileWorker.ts',import.meta.url),{type:'module'})
    } catch { return resolve(undefined) }
    const timeout=setTimeout(unavailable,5000)
    function close() {
      clearTimeout(timeout)
      signal.removeEventListener('abort',abort)
      worker.terminate()
    }
    function abort() { close(); reject(signal.reason) }
    function unavailable() { close(); resolve(undefined) }
    signal.addEventListener('abort',abort,{once:true})
    worker.onerror=worker.onmessageerror=unavailable
    worker.onmessage=event=>{
      clearTimeout(timeout)
      const {started,progress:pct,data,error}=event.data
      if (event.data.unavailable) return unavailable()
      if (started) return
      if (pct!=null) return progress(pct)
      close()
      if (!data) reject(new Error(error || 'Couldn’t read this file.'))
      else resolve(data)
    }
    try { worker.postMessage({file,date,mode}) }
    catch { unavailable() }
  })
}
