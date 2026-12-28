import {useEffect, useRef, useState} from 'react'
import {ArchiveRestore, Download, FileUp, History} from 'lucide-react'
import {exportBackup, formatDuration, today} from '../domain.js'
import {hasLegacy, listRecoveries, loadLegacy, loadRecovery, markLegacyImported, repairLog, type DamagedLog} from './cloud'
import { upgradeStarterGroups } from './groupMembership'
import {errorMessage, type Account} from './auth'
import {draftSummary, readBackupFile, reviewSnapshot} from './backupReview'
import {entryTotals} from './reportData'
import {photoCount} from './bodyLog'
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
  download('LiftFolio-'+today()+'.json',exportBackup(log),'application/json')
}
function summary(log:Log) {
  const fields = ['Date','Workout','Exercises','Sets','Cardio seconds','Notes']
  const durations=new Map<string,number>()
  for (const c of log.cardio) if (c.workoutId) {
    durations.set(c.workoutId,(durations.get(c.workoutId)??0)+c.duration)
  }
  const rows = log.workouts.map(workout=>{
    const totals=entryTotals(workout.entries)
    return [workout.date,workout.name,workout.entries.length,totals.sets,
      totals.cardioDuration+(durations.get(workout.id)??0),workout.notes]
  })
  for (const c of log.cardio.filter(item=>!item.workoutId)) rows.push([c.date,c.name,0,0,c.duration,c.notes])
  function csv(value:unknown) {
    const text=String(value??'')
    return '"' + (/^\s*[=+@-]/.test(text)?"'":'') + text.replaceAll('"','""') + '"'
  }
  download('LiftFolio-'+today()+'.csv',[fields,...rows].map(row=>row.map(csv).join(',')).join('\r\n'),'text/csv;charset=utf-8')
}

type DataProps = {
  account:Account, state:Log|null, save:ScreenProps['save'], notify:ScreenProps['notify'],
  promptOnly?:boolean, damaged?:DamagedLog, onLogRestored?:()=>void
}

export function RepairLog({account,damaged,retry}:{account:Account,damaged:DamagedLog,retry:()=>void}) {
  return <Data account={account} state={null} damaged={damaged} notify={()=>{}}
    save={async data=>{await repairLog(account.uid,damaged,data);retry()}}/>
}

type Review = ReturnType<typeof reviewSnapshot> & {legacy:boolean, current:Log|null}
function SnapshotDetails({review}:{review:Review}) {
  const {savedAt,running,resting,data} = review
  const draft = data.draft
  return <div>
    <p>{savedAt === null ? 'Backup date unknown' : 'Saved '+new Date(savedAt).toLocaleString()}</p>
    <p>Incoming draft · {draft ? draftSummary(draft,data.exercises) : 'No open workout'}</p>
    {(running || draft?.workoutElapsedMs > 0) && <p>Workout timer will restore paused at {formatDuration(Math.floor(draft.workoutElapsedMs/1000))}.</p>}
    {(resting || draft?.restRemainingMs > 0) && <p>{draft.restRemainingMs ? 'Rest timer will restore paused with '+formatDuration(Math.ceil(draft.restRemainingMs/1000))+' remaining.' : 'Rest timer has ended.'}</p>}
    {running && savedAt === null && <p>Only time accumulated before the last start is available.</p>}
  </div>
}

export function Data({state,save,account,notify,promptOnly=false,damaged,onLogRestored}:DataProps) {
  const [legacy,setLegacy]=useState(false)
  const [claim,setClaim]=useState(false)
  const [{copies,skipped},setCopies]=useState<Awaited<ReturnType<typeof listRecoveries>>>({copies:[],skipped:0})
  const [recoveryVersion,refreshRecoveries]=useState(0)
  const [review,setReview]=useState<Review|null>(null)
  const changed=review !== null && review.current !== state
  const [downloaded,setDownloaded]=useState<DamagedLog>()
  const [confirmed,setConfirmed]=useState<DamagedLog>()
  const [problem,setProblem]=useState('')
  const [busy,setBusy]=useState(false)
  const file=useRef<HTMLInputElement>(null)
  const uid=account.uid
  useEffect(()=>{
    let active=true
    if(!damaged) hasLegacy(uid).then(available=>{if(active)setLegacy(available)}).catch(()=>setProblem('Unable to read this device’s previous log.'))
    if(!promptOnly) listRecoveries(uid).then(items=>{if(active)setCopies(items)}).catch(()=>setProblem('Recovery copies are unavailable on this device.'))
    return ()=>{active=false}
  },[uid,promptOnly,recoveryVersion,damaged])
  async function preview(source:()=>Promise<{data:Log|null,savedAt?:string}>,isLegacy=false) {
    if(busy)return
    setBusy(true)
    setProblem('')
    try {
      const {data,savedAt}=await source()
      if(!data) throw new Error()
      // File, legacy and recovery readers each validate the snapshot once.
      const verified=upgradeStarterGroups(data)
      setConfirmed(undefined)
      setReview({...reviewSnapshot(verified,savedAt),legacy:isLegacy,current:state})
      if(isLegacy)refreshRecoveries(value=>value+1)
    } catch {setProblem('Unable to open that log. Choose a valid LiftFolio backup or recovery copy.')}
    finally {setClaim(false);setBusy(false)}
  }
  async function restore() {
    if(!review || changed || busy || (damaged && (confirmed!==damaged || downloaded!==damaged)))return
    setBusy(true)
    const log=review.data
    const settings=state ? {...state.settings,...log.settings,name:state.settings.name,avatar:state.settings.avatar,onboarded:true}
      : {...log.settings,name:log.settings.name || account.name || 'Athlete',onboarded:true}
    // An omitted layout or streak target represents the original defaults.
    for (const key of ['homeLayout','streakDays']) if (!Object.hasOwn(log.settings,key)) delete settings[key]
    try {
      await save({...log,settings},'Before restoring a backup')
      onLogRestored?.()
      if(review.legacy){
        setLegacy(false)
        await markLegacyImported(uid).catch(()=>notify('Restored. This browser could not mark the import complete.'))
      }
      setReview(null)
      refreshRecoveries(value=>value+1)
      notify('Workout log restored to your account.')
    } catch(error) {setProblem(damaged ? errorMessage(error) : 'This log could not be saved. Review the connection and retry.')}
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
        <h2>{damaged ? 'Restore a saved backup' : 'Data and backups'}</h2>
        <p>{damaged ? 'Choose a LiftFolio JSON backup or a recovery copy to review before replacing this log.' :
          'Keep a JSON copy for recovery or export a spreadsheet summary of completed workouts.'}</p>
        {state && !!Object.keys(state.bodyLog??{}).length && <small>JSON backups and recovery copies include body measurements and any private photos. Keep these files private.</small>}
        <div className="actions">
          {state && <><button className="button" onClick={()=>exportLog(state)}><Download/>Export backup</button>
          <button className="button" onClick={()=>summary(state)}>Export CSV</button></>}
          <button className="button" disabled={busy} onClick={()=>file.current?.click()}><FileUp/>Import backup</button>
          <input ref={file} hidden type="file" accept="application/json,.json" onChange={event=>{
            const selected=event.currentTarget.files?.[0]
            event.currentTarget.value=''
            if(selected)void preview(async()=>readBackupFile(await selected.text()))
          }}/>
        </div>
      </section>
      <section className="card stack"><h2><History size={18}/> Recovery copies</h2>
        <p className="muted">Up to 30 recent snapshots are saved in this browser for this account.</p>
        {skipped>0 && <p role="status">Some recovery copies couldn’t be read. You can still import a JSON backup.</p>}
        {!copies.length && !skipped && <p>No recovery copies yet.</p>}
        {copies.map(copy=><button key={copy.id} className="list-link" onClick={()=>preview(async()=>({data:await loadRecovery(uid,copy.id),savedAt:copy.savedAt}))}>
          <span><strong>{copy.reason}</strong><small>{copy.savedAt ? new Date(copy.savedAt).toLocaleString() : 'Backup date unknown'} · {copy.workouts} workouts</small></span>Review</button>)}
      </section>
    </>}
    {problem && !review && <p role="alert" className="problem">{problem}</p>}
    {claim && <Modal title="Is this your previous log?" close={()=>setClaim(false)}>
      <p>Claiming links this browser’s earlier log and recovery copies to <strong>{account.email}</strong>. Only claim a log you own. You’ll review its contents before upload.</p>
      <div className="actions"><button className="button" onClick={()=>setClaim(false)}>Cancel</button>
        <button className="button primary" disabled={busy} onClick={()=>preview(async()=>({data:await loadLegacy(uid)}),true)}>Claim and review</button></div>
    </Modal>}
    {review && <Modal title="Review your import" close={()=>{if(!busy)setReview(null)}}>
      <p>This replaces the workout log for <strong>{account.email}</strong> on all signed-in devices. It includes any current draft.</p>
      <table><thead><tr><th>Records</th><th>Current</th><th>Incoming</th></tr></thead>
        <tbody>{['workouts','cardio','routines','exercises'].map(key=><tr key={key}><td>{key}</td><td>{state ? state[key].length : 'Unknown'}</td><td>{review.data[key].length}</td></tr>)}
          {(state?.activityDays || review.data.activityDays) && <tr><td>Daily activity</td>
            <td>{state ? Object.keys(state.activityDays??{}).length : 'Unknown'}</td>
            <td>{Object.keys(review.data.activityDays??{}).length}</td></tr>}
          {(state?.fitnessGoals || review.data.fitnessGoals) && <tr><td>Personal goals</td>
            <td>{state ? state.fitnessGoals?.length??0 : 'Unknown'}</td>
            <td>{review.data.fitnessGoals?.length??0}</td></tr>}
          {(state?.bodyLog || review.data.bodyLog) && <>
            <tr><td>Measurement entries</td>
              <td>{state ? Object.keys(state.bodyLog??{}).length : 'Unknown'}</td>
              <td>{Object.keys(review.data.bodyLog??{}).length}</td></tr>
            <tr><td>Private photos</td>
              <td>{state ? photoCount(state.bodyLog) : 'Unknown'}</td>
              <td>{photoCount(review.data.bodyLog)}</td></tr>
          </>}
        </tbody></table>
      <SnapshotDetails review={review}/>
      {state && <>
        <p>Current draft · {state.draft ? draftSummary(state.draft,state.exercises) : 'No open workout'}</p>
        <button className="button" onClick={()=>exportLog(state)}>Export current backup</button>
      </>}
      {damaged && <>
        <p>Save the unreadable data for possible recovery first. Keep this file private. It cannot be imported directly.</p>
        <button type="button" className="button" disabled={busy} onClick={()=>{
          download('LiftFolio-damaged-'+today()+'.json',JSON.stringify(damaged.records,null,2),'application/json')
          setDownloaded(damaged)
        }}><Download/>Download damaged copy</button>
        <label className="check"><input type="checkbox" checked={confirmed===damaged} disabled={busy || downloaded!==damaged}
          onChange={event=>setConfirmed(event.target.checked ? damaged : undefined)}/>
          I saved the damaged copy and understand this replaces my entire online log.</label>
      </>}
      {problem && <p role="alert" className="problem">{problem}</p>}
      {changed && !busy && <div className="stack">
        <p role="alert" className="problem">Your account changed during review. Check the updated counts and current draft before replacing your log.</p>
        <button className="button" onClick={()=>setReview({...review,current:state})}>I reviewed the updated log</button>
      </div>}
      <div className="actions"><button className="button" disabled={busy} onClick={()=>setReview(null)}>Cancel</button>
        <button className="button primary" disabled={busy || changed || (!!damaged && confirmed!==damaged)} onClick={restore}>Replace workout log</button></div>
    </Modal>}
  </>
}
