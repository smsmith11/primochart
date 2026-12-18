import {useEffect, useRef, useState} from 'react'
import {ArchiveRestore, Download, FileUp, History} from 'lucide-react'
import {exportBackup, importBackup, today} from '../domain.js'
import {hasLegacy, listRecoveries, loadLegacy, loadRecovery, markLegacyImported} from './cloud'
import { upgradeStarterGroups } from './groupMembership'
import type {Account} from './auth'
import {Modal} from './Help'
import type {Log, ScreenProps} from './types'

export function download(name:string, data:string, type:string) {
  const link=document.createElement('a')
  const url=URL.createObjectURL(new Blob([data],{type}))
  link.href=url
  link.download=name
  link.click()
  window.setTimeout(()=>URL.revokeObjectURL(url),10000)
}
export function exportLog(log:Log) {
  download('Liftfolio-'+today()+'.json',exportBackup(log),'application/json')
}
function summary(log:Log) {
  const fields = ['Date','Workout','Exercises','Sets','Cardio seconds','Notes']
  const rows = log.workouts.map(workout=>[
    workout.date,workout.name,workout.entries.length,
    workout.entries.flatMap(entry=>entry.efforts).reduce((sum,effort)=>sum+Number(effort.count),0),
    log.cardio.filter(c=>c.workoutId===workout.id).reduce((sum,c)=>sum+c.duration,0),workout.notes
  ])
  for (const c of log.cardio.filter(item=>!item.workoutId)) rows.push([c.date,c.name,0,0,c.duration,c.notes])
  function csv(value:unknown) {
    const text=String(value??'')
    return '"' + (/^\s*[=+@-]/.test(text)?"'":'') + text.replaceAll('"','""') + '"'
  }
  download('Liftfolio-'+today()+'.csv',[fields,...rows].map(row=>row.map(csv).join(',')).join('\r\n'),'text/csv;charset=utf-8')
}

type DataProps=ScreenProps & {account:Account, promptOnly?:boolean}
export function Data({state,save,account,notify,promptOnly=false}:DataProps) {
  const [legacy,setLegacy]=useState(false)
  const [claim,setClaim]=useState(false)
  const [copies,setCopies]=useState<Awaited<ReturnType<typeof listRecoveries>>>([])
  const [review,setReview]=useState<{data:Log,legacy:boolean}|null>(null)
  const [problem,setProblem]=useState('')
  const [busy,setBusy]=useState(false)
  const file=useRef<HTMLInputElement>(null)
  const uid=account.uid
  useEffect(()=>{
    let active=true
    hasLegacy(uid).then(available=>{if(active)setLegacy(available)}).catch(()=>setProblem('Unable to read this device’s previous log.'))
    if(!promptOnly) listRecoveries(uid).then(items=>{if(active)setCopies(items)}).catch(()=>setProblem('Recovery copies are unavailable on this device.'))
    return ()=>{active=false}
  },[uid,promptOnly,review])
  async function preview(source:()=>Promise<Log|null>,isLegacy=false) {
    if(busy)return
    setBusy(true)
    setProblem('')
    try {
      const data=await source()
      if(!data) throw new Error()
      const verified=upgradeStarterGroups(importBackup(exportBackup(data)))
      setReview({data:verified,legacy:isLegacy})
    } catch {setProblem('Unable to open that log. Choose a valid Liftfolio backup or recovery copy.')}
    finally {setClaim(false);setBusy(false)}
  }
  async function restore() {
    if(!review || busy)return
    setBusy(true)
    const log=review.data
    const settings={...state.settings,...log.settings,name:state.settings.name,avatar:state.settings.avatar,onboarded:true}
    try {
      await save({...log,settings},'Before restoring a backup')
      if(review.legacy){
        setLegacy(false)
        await markLegacyImported(uid).catch(()=>notify('Restored. This browser could not mark the import complete.'))
      }
      setReview(null)
      notify('Workout log restored to your account.')
    } catch {setProblem('This log could not be saved. Review the connection and retry.')}
    finally {setBusy(false)}
  }
  if(promptOnly && !legacy)return null
  return <>
    {legacy && <section className="card stack">
      <h2>Bring over your previous log</h2>
      <p className="muted">This browser has a log from before account sync. If it’s yours, review it before adding it to your account.</p>
      <div className="actions"><button className="button" onClick={()=>setClaim(true)}><ArchiveRestore/>Review device log</button></div>
    </section>}
    {!promptOnly && <>
      <section className="card stack">
        <h2>Data and backups</h2>
        <p>Keep a JSON copy for recovery or export a spreadsheet summary of completed workouts.</p>
        <div className="actions">
          <button className="button" onClick={()=>exportLog(state)}><Download/>Export backup</button>
          <button className="button" onClick={()=>summary(state)}>Export CSV</button>
          <button className="button" disabled={busy} onClick={()=>file.current?.click()}><FileUp/>Import backup</button>
          <input ref={file} hidden type="file" accept="application/json,.json" onChange={event=>{
            const selected=event.currentTarget.files?.[0]
            event.currentTarget.value=''
            if(selected)void preview(async()=>importBackup(await selected.text()))
          }}/>
        </div>
      </section>
      <section className="card stack"><h2><History size={18}/> Recovery copies</h2>
        <p className="muted">Up to 30 recent snapshots are saved in this browser for this account.</p>
        {!copies.length && <p>No recovery copies yet.</p>}
        {copies.map(copy=><button key={copy.id} className="list-link" onClick={()=>preview(()=>loadRecovery(uid,copy.id))}>
          <span><strong>{copy.reason}</strong><small>{new Date(copy.savedAt).toLocaleString()} · {copy.workouts} workouts</small></span>Review</button>)}
      </section>
    </>}
    {problem && !review && <p role="alert" className="problem">{problem}</p>}
    {claim && <Modal title="Is this your previous log?" close={()=>setClaim(false)}>
      <p>Claiming links this browser’s earlier log and recovery copies to <strong>{account.email}</strong>. Only claim a log you own. You’ll review its contents before upload.</p>
      <div className="actions"><button className="button" onClick={()=>setClaim(false)}>Cancel</button>
        <button className="button primary" disabled={busy} onClick={()=>preview(()=>loadLegacy(uid),true)}>Claim and review</button></div>
    </Modal>}
    {review && <Modal title="Review your import" close={()=>{if(!busy)setReview(null)}}>
      <p>This replaces the workout log for <strong>{account.email}</strong> on all signed-in devices. It includes any current draft.</p>
      <table><thead><tr><th>Records</th><th>Current</th><th>Incoming</th></tr></thead>
        <tbody>{['workouts','cardio','routines','exercises'].map(key=><tr key={key}><td>{key}</td><td>{state[key].length}</td><td>{review.data[key].length}</td></tr>)}</tbody></table>
      <p>Download your current log to keep an independent copy.</p>
      <button className="button" onClick={()=>exportLog(state)}>Export current backup</button>
      {problem && <p role="alert" className="problem">{problem}</p>}
      <div className="actions"><button className="button" disabled={busy} onClick={()=>setReview(null)}>Cancel</button>
        <button className="button primary" disabled={busy} onClick={restore}>Replace workout log</button></div>
    </Modal>}
  </>
}
