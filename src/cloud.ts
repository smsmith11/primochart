import { deleteUser } from 'firebase/auth'
import { active, app, auth, emulate, failure, reauthenticate } from './auth'
import {
  collection, connectFirestoreEmulator, doc, getDocFromServer, getDocsFromServer, getFirestore,
  onSnapshot, query, where, documentId, runTransaction, type DocumentData,
} from 'firebase/firestore'
import { createState } from '../domain.js'
import { logChanges, previewHistory, prepareLogSave, readManifest, unpackLog, type LogBase } from './log-parts'
import * as local from './account-recovery'
import { upgradeStarterGroups } from './groupMembership'
import { cleanupSocial } from './socialStore'
import {closeLog,isClosing} from './deleteLog'
import {layout,invalidLog,journalId,readGroups,maxParts,planTransfer,type Layout} from './log-transfer'
import type { Log } from './types'

export const db = getFirestore(app)
if (emulate) connectFirestoreEmulator(db, '127.0.0.1', 8080)

const logRef = (uid: string) => collection(db, 'users', uid, 'log')
type Confirmed = LogBase & Layout & { revision:string, parts:Map<string,string> }
const confirmed = new Map<string, Confirmed>()
export const confirmedLog = (uid:string) => confirmed.get(uid)
const ownWrites = new Set<string>()

export type DamagedLog = {uid:string, records:Record<string,DocumentData>}

export function watchLog(
  uid: string, receive: (data: Log, revision: string) => void, report: (error: unknown, damaged?: DamagedLog) => void,
  progress?: (message:string) => void,
) {
  active(uid)
  const records=logRef(uid)
  let disposed=false, sequence=0
  let lastSeen: string | undefined, loading:string|undefined
  let cleanupTimer:ReturnType<typeof setTimeout>|undefined
  const visible = () => !disposed && auth.currentUser?.uid === uid
  const onFailure=async(error:unknown)=>{
    if(!visible()) return
    if((error as {code?:string})?.code==='permission-denied') {
      const marker=await getDocFromServer(doc(db,'users',uid)).catch(()=>null)
      if(marker?.get('closed')===true) {
        if(visible()) report(failure('log/delete-incomplete'))
        return
      }
    }
    if(visible()) report(error)
  }
  // A manifest is the only publication point. In-progress uploads and
  // unreferenced records must never change totals or trigger social updates.
  const stop = onSnapshot(query(records,where(documentId(),'in',['manifest',journalId])),
    {includeMetadataChanges:true},async snapshot=>{
    if(!visible() || snapshot.metadata.hasPendingWrites || snapshot.metadata.fromCache) return
    const raw=snapshot.docs.find(d=>d.id==='manifest')?.data()
    const pending=journal(snapshot.docs.find(d=>d.id===journalId)?.get('payload'))
    clearTimeout(cleanupTimer)
    if(pending) {
      const wait=Math.min(lease, Math.max(0,pending.expires-Date.now()))
      cleanupTimer=setTimeout(()=>{
        if(visible()) void cleanTransfer(uid,pending.token,true).catch(()=>undefined)
      },wait+10000)
    }
    if(isClosing(raw)) {
      ++sequence
      report(failure('log/delete-incomplete'))
      return
    }
    const revision=raw ? raw.revision : ''
    if(typeof revision==='string' && (revision===lastSeen || revision===loading)) return
    const current=++sequence
    const watching=()=>visible() && current===sequence
    loading=revision
    try {
      if (lastSeen!==undefined && ownWrites.has(revision)) {
        lastSeen=revision
        ownWrites.delete(revision)
        return
      }
      let log:Log
      const parts=new Map<string,string>()
      let index:Layout={hashes:{},locations:{}}
      if (!raw) {
        // Preserve the salvage path for a missing header, including a single
        // orphaned chunk. An interrupted first upload is not an existing log.
        const all=await getDocsFromServer(records)
        if(!watching() || all.docs.some(item=>item.id==='manifest')) return
        if(all.docs.some(item=>!pending || (item.id!==journalId&&!pending.discard.includes(item.id)))) throw invalidLog()
        log=createState()
      } else {
        index=layout(readManifest(raw).hashes)
        const previous=confirmed.get(uid)
        const {hashes,locations}=index
        for (const [id,value] of previous?.parts ?? []) {
          if (hashes[id] && hashes[id]===previous!.hashes[id]) parts.set(id,value)
        }
        const pages=readGroups(hashes,previous)
        let preview:string|null=null
        for (const [i,ids] of pages.entries()) {
          const response=await getDocsFromServer(query(records,where(documentId(),'in',ids.map(id=>locations[id]))))
          if(!watching()) return
          const payloads=new Map(response.docs.map(d=>[d.id,d.get('payload')]))
          for (const id of ids) {
            const value=payloads.get(locations[id])
            if(typeof value!=='string') throw invalidLog()
            parts.set(id,value)
          }
          if(lastSeen===undefined && i+1<pages.length && progress) {
            if(i===0) preview=await previewHistory(parts,hashes)
            if(!watching()) return
            progress((preview ? preview+' · ' : '')+'Loading history '+(i+1)+' of '+pages.length+'…')
          }
        }
        log=upgradeStarterGroups(await unpackLog({revision,hashes},parts,previous))
      }
      if(!watching()) return
      lastSeen=revision
      confirmed.set(uid,{log,source:log,revision,parts,...index})
      receive(log,revision)
    } catch(error) {
      if(!watching()) return
      if((error as {code?:string})?.code!=='log/invalid') return onFailure(error)
      // A competing commit can change a chunk between page requests. Never
      // offer repair for a stale read or a network failure.
      try {
        const all=await getDocsFromServer(records)
        if(!watching() || recordText(all.docs.find(d=>d.id==='manifest')?.data())!==recordText(raw)) return
        const copy=Object.fromEntries(all.docs.map(d=>[d.id,d.data()]))
        if(lastSeen===undefined) report(error,{uid,records:copy})
        else report(error)
      } catch(problem) { if(watching()) void onFailure(problem) }
    } finally {
      if(watching()) loading=undefined
    }
  },onFailure)
  return () => {
    disposed=true
    clearTimeout(cleanupTimer)
    stop()
    confirmed.delete(uid)
  }
}

// Firestore maps can arrive in a different key order on a fresh read.
function recordText(item?:DocumentData) {
  return JSON.stringify(item, (_,value)=>value && typeof value==='object' && !Array.isArray(value)
    ? Object.fromEntries(Object.keys(value).sort().map(key=>[key,value[key]])) : value)
}

// A small journal makes cleanup retryable if a tab closes during a large
// import. Reserved slots never replace a live part before the final commit.
type Journal = {token:string, expires:number, discard:string[]}
const lease=15*60_000
function journal(payload:unknown):Journal | undefined {
  if (typeof payload!=='string') return
  try {
    const j=JSON.parse(payload)
    if (typeof j.token==='string' && /^[0-9a-f-]{36}$/.test(j.token) && Number.isSafeInteger(j.expires) && Array.isArray(j.discard) &&
        j.discard.every((id:unknown)=>typeof id==='string' && id!==journalId && /^(current|workouts|cardio)-[0-9]+$/.test(id))) return j
  } catch { /* A malformed journal is never an instruction to delete records. */ }
}

function checkOwner(uid:string, raw?:DocumentData) {
  active(uid)
  if(isClosing(raw)) throw failure('log/delete-incomplete')
}

async function cleanTransfer(uid:string, token:string, expiredOnly=false) {
  const records=logRef(uid)
  const guard=doc(records,journalId)
  let more=true
  while(more) {
    more=await runTransaction(db,async tx=>{
      const [marker,header]=await Promise.all([tx.get(guard),tx.get(doc(records,'manifest'))])
      const pending=journal(marker.get('payload'))
      if(!pending || pending.token!==token || (expiredOnly && pending.expires>Date.now())) return false
      const raw=header.data()
      checkOwner(uid,raw)
      const ids=pending.discard.filter(id=>!Object.hasOwn(raw?.hashes ?? {},id))
      // The cleanup write invalidates an interrupted uploader's lease.
      for (const id of ids.splice(0,7)) tx.delete(doc(records,id))
      if(!ids.length) tx.delete(guard)
      else tx.set(guard,{payload:JSON.stringify({token,expires:0,discard:ids})})
      return ids.length>0
    })
  }
}

type Transfer=ReturnType<typeof planTransfer>
async function commit(uid:string, revision:string, plan:Transfer, check:(raw?:DocumentData)=>void, reviewed?:DamagedLog) {
  const records=logRef(uid)
  const header=doc(records,'manifest'), guard=doc(records,journalId)
  const discard=plan.uploads.flatMap(batch=>[...batch.writes.keys()])
  const marker=(ids:string[],expires:number)=>({payload:JSON.stringify({token:revision,expires,discard:ids})})
  // A valid manifest can never point at the reserved slot. For a damaged
  // log compare the slot with the reviewed copy before replacing it.
  const reviewedGuard=reviewed?.records[journalId]
  function checkFree(record?:DocumentData) {
    if(reviewed && recordText(record)!==recordText(reviewedGuard)) throw failure('log/conflict')
    if(journal(record?.payload)) throw failure('log/busy')
  }
  // Use a single revision-checked transaction for the common case. Only
  // oversized replacements need an upload reservation and multiple commits.
  try {
    if(plan.staged) {
      for (const [index,chunk] of plan.uploads.entries()) {
        await runTransaction(db,async tx=>{
          const [head,lock]=await Promise.all([tx.get(header),tx.get(guard)])
          checkOwner(uid,head.data())
          check(head.data())
          const pending=journal(lock.get('payload'))
          if (index===0 && pending?.token!==revision) checkFree(lock.data())
          if (index>0 && (pending?.token!==revision || !pending.expires)) throw failure('log/conflict')
          tx.set(guard,marker(discard,Date.now()+lease))
          for (const [key,payload] of chunk.writes) tx.set(doc(records,key),{payload})
        })
      }
    }
    await runTransaction(db,async tx=>{
      const head=await tx.get(header)
      const raw=head.data()
      checkOwner(uid,raw)
      if (raw?.revision===revision) return
      check(raw)
      if (plan.staged) {
        const lock=await tx.get(guard)
        const pending=journal(lock.get('payload'))
        if (!plan.uploads.length) checkFree(lock.data())
        else if (pending?.token!==revision || !pending.expires) throw failure('log/busy')
      }
      if (reviewed) {
        // Every participant in a repair must still match the salvage copy.
        const keys=new Set([...Object.keys(reviewed.records), ...plan.publish.keys()])
        keys.delete('manifest')
        keys.delete(journalId)
        const snapshots=await Promise.all([...keys].map(key=>tx.get(doc(records,key))))
        for (const part of snapshots) {
          if(recordText(part.data())!==recordText(reviewed.records[part.id])) throw failure('log/conflict')
        }
      }
      active(uid)
      for(const [key,payload] of plan.publish) tx.set(doc(records,key),{payload})
      if (plan.staged) {
        if(plan.obsolete.length) tx.set(guard,marker(plan.obsolete,0))
        else if(plan.uploads.length || reviewedGuard) tx.delete(guard)
      } else for(const id of plan.obsolete) tx.delete(doc(records,id))
      tx.set(header,{revision,hashes:plan.hashes})
    })
  } finally {
    // Only touch this operation's inactive slots. A later session can finish
    // the sweep after a lost connection without rolling back a confirmed save.
    if (plan.staged && (plan.uploads.length || plan.obsolete.length))
      await cleanTransfer(uid,revision).catch(()=>undefined)
  }
}

// Repair never trusts a missing revision. Check the damaged records against
// the copy the owner reviewed, and stage only in unused physical slots.
export async function repairLog(uid:string, damaged:DamagedLog, data:Log) {
  active(uid)
  if(damaged.uid!==uid||!Object.keys(damaged.records).length) throw failure('log/conflict')
  if(journal(damaged.records[journalId]?.payload)) throw failure('log/busy')
  const {parts,hashes}=await prepareLogSave(data)
  if(parts.size>maxParts) throw failure('log/large')
  const ids=Object.keys(damaged.records).filter(id=>id!=='manifest' && id!==journalId)
  const plan=planTransfer({hashes:{},locations:{}},hashes,{writes:parts,removals:[]},ids)
  await commit(uid,crypto.randomUUID(),plan,raw=>{
    if(recordText(raw)!==recordText(damaged.records.manifest)) throw failure('log/conflict')
  },damaged)
}

export async function saveLog(uid: string, next: Log, expectedRevision: string, recoveryReason?: string, before?: Log) {
  active(uid)
  const previous=confirmed.get(uid)
  if (!previous || previous.revision!==expectedRevision) throw failure('log/conflict')
  const prepared=await prepareLogSave(next,previous)
  const {log,hashes}=prepared
  if (Object.keys(hashes).length>maxParts) throw failure('log/large')
  const changes=logChanges(previous.hashes,prepared)
  const changed=!!(changes.writes.size || changes.removals.length)
  active(uid)
  if(confirmed.get(uid)!==previous) throw failure('log/conflict')
  if(!changed && !recoveryReason && expectedRevision) return expectedRevision
  const writeId=crypto.randomUUID()
  const plan=planTransfer(previous,hashes,changes)
  ownWrites.add(writeId)
  try {
    const check=(raw?:DocumentData)=>{
      const remote=raw ? readManifest(raw) : {revision:'',hashes:{}}
      if(remote.revision!==expectedRevision) throw failure('log/conflict')
      const index=layout(remote.hashes)
      if(recordText(index)!==recordText({hashes:previous.hashes,locations:previous.locations})) throw failure('log/conflict')
    }
    if(changed) await commit(uid,writeId,plan,check)
    else {
      const header=await getDocFromServer(doc(logRef(uid),'manifest'))
      check(header.data())
    }
  } catch(error) {
    ownWrites.delete(writeId)
    throw error
  }
  const revision=changed?writeId:expectedRevision
  if(changed) setTimeout(()=>ownWrites.delete(writeId),60_000)
  else ownWrites.delete(writeId)
  active(uid)
  if(confirmed.get(uid)===previous) {
    const parts=new Map(previous.parts)
    for (const [id,payload] of changes.writes) parts.set(id,payload)
    for (const id of changes.removals) parts.delete(id)
    confirmed.set(uid,{log,source:next,revision,parts,...layout(plan.hashes)})
  }
  if (recoveryReason) {
    const copy = recoveryReason === 'Completed workout' ? log : before ?? previous?.log
    // A browser storage failure must never undo a successful cloud save.
    if (copy) await local.writeRecovery(uid, copy, recoveryReason).catch(() => undefined)
  }
  return revision
}

async function forOwner<T>(uid: string, task: () => Promise<T>): Promise<T> {
  active(uid)
  const result = await task()
  active(uid)
  return result
}

export const hasLegacy = (uid: string) => forOwner(uid, () => local.hasLegacy(uid))
export const loadLegacy = (uid: string) => forOwner(uid, () => local.loadLegacy(uid))
export const markLegacyImported = (uid: string) => forOwner(uid, () => local.markLegacyImported(uid))
export const listRecoveries = (uid: string) => forOwner(uid, () => local.listRecoveries(uid))
export const loadRecovery = (uid: string, id: string) => forOwner(uid, () => local.loadRecovery(uid, id))

export async function deleteAccount(currentPassword: string, markCleanup:(pending:boolean)=>void) {
  const user = await reauthenticate(currentPassword)
  const uid = user.uid
  if (user.emailVerified) {
    const marker = doc(db, 'users', uid)
    if (!(await getDocFromServer(marker)).exists()) {
      // Social cleanup spans several retryable writes before the closing marker.
      active(uid)
      markCleanup(true)
      await cleanupSocial(db,uid)
    }
    await closeLog(db,uid)
    // The server marker now directs this account to the finish-deletion screen.
    markCleanup(false)
  }
  try {
    await local.clearDeviceData(uid)
    await deleteUser(active(uid))
  } catch {
    throw failure('log/delete-incomplete')
  }
}
