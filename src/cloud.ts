import { deleteUser } from 'firebase/auth'
import { active, app, auth, emulate, failure, reauthenticate } from './auth'
import {
  collection, connectFirestoreEmulator, doc, getDocFromServer, getDocsFromServer, getFirestore,
  onSnapshot, runTransaction, type DocumentData,
} from 'firebase/firestore'
import { createState } from '../domain.js'
import { logChanges, prepareLogSave, readManifest, unpackLog, type LogBase } from './log-parts'
import * as local from './account-recovery'
import { upgradeStarterGroups } from './groupMembership'
import { cleanupSocial, player } from './socialStore'
import type { Log } from './types'

export const db = getFirestore(app)
if (emulate) connectFirestoreEmulator(db, '127.0.0.1', 8080)

const logRef = (uid: string) => collection(db, 'users', uid, 'log')
type Confirmed = LogBase & { revision: string }
const confirmed = new Map<string, Confirmed>()
export const confirmedLog = (uid:string) => confirmed.get(uid)
const ownWrites = new Set<string>()

export type DamagedLog = {uid:string, records:Record<string,DocumentData>}

export function watchLog(
  uid: string, receive: (data: Log, revision: string) => void, report: (error: unknown, damaged?: DamagedLog) => void,
) {
  active(uid)
  let disposed = false
  let sequence = 0
  let lastSeen: string | undefined
  const visible = () => !disposed && auth.currentUser?.uid === uid
  const stop = onSnapshot(logRef(uid), { includeMetadataChanges: true }, async snapshot => {
    if (!visible() || snapshot.metadata.hasPendingWrites || snapshot.metadata.fromCache) return
    const current = ++sequence
    try {
      let revision = ''
      let hashes: LogBase['hashes'] = {}
      let log: Log
      if (snapshot.empty) {
        log = createState()
      } else {
        const record = snapshot.docs.find(item => item.id === 'manifest')
        const manifest = readManifest(record?.data())
        revision = manifest.revision
        hashes = manifest.hashes
        if (revision === lastSeen) return
        if (lastSeen !== undefined && ownWrites.has(revision)) {
          lastSeen = revision
          ownWrites.delete(revision)
          return
        }
        const parts = snapshot.docs.filter(item => item.id !== 'manifest')
          .map(item => [item.id, item.get('payload')] as const)
        log = upgradeStarterGroups(await unpackLog(manifest, new Map(parts), confirmed.get(uid)))
      }
      if (!visible() || current !== sequence || revision === lastSeen) return
      lastSeen = revision
      confirmed.set(uid, { log, source: log, revision, hashes })
      receive(log, revision)
    } catch (error) {
      if (visible() && current === sequence) {
        // Only a verified, server-sourced, unreadable log qualifies for repair.
        // A connection or permissions error must never offer to replace data.
        if ((error as any)?.code === 'log/invalid' && lastSeen === undefined) {
          report(error, {uid, records:Object.fromEntries(snapshot.docs.map(item=>[item.id,item.data()]))})
        } else report(error)
      }
    }
  }, async error => {
    if (!visible()) return
    if (error.code === 'permission-denied') {
      // If the network failed between log removal and deletion of the Auth
      // account, the original operation can finish after reauthentication.
      const marker = await getDocFromServer(doc(db, 'users', uid)).catch(() => null)
      if (marker?.get('closed') === true) {
        if (visible()) report(failure('log/delete-incomplete'))
        return
      }
    }
    if (visible()) report(error)
  })
  return () => {
    disposed = true
    stop()
    confirmed.delete(uid)
  }
}

// Firestore maps can arrive in a different key order on a fresh read.
function recordText(item?:DocumentData) {
  return JSON.stringify(item, (_,value)=>value && typeof value==='object' && !Array.isArray(value)
    ? Object.fromEntries(Object.keys(value).sort().map(key=>[key,value[key]])) : value)
}

// This path is available before a usable revision exists. Check every reviewed
// part, including the manifest, in one transaction so a concurrent repair wins.
export async function repairLog(uid:string, damaged:DamagedLog, data:Log) {
  active(uid)
  if (damaged.uid !== uid || !Object.keys(damaged.records).length) throw failure('log/conflict')
  const {parts, hashes} = await prepareLogSave(data)
  const ids = new Set(['manifest', ...Object.keys(damaged.records), ...parts.keys()])
  if (ids.size > 500 || parts.size > 450) throw failure('log/large')
  const records = logRef(uid)
  const revision = crypto.randomUUID()
  await runTransaction(db, async tx => {
    const current = await Promise.all([...ids].map(id => tx.get(doc(records,id))))
    active(uid)
    for (const item of current) {
      const prior = Object.hasOwn(damaged.records,item.id) ? damaged.records[item.id] : undefined
      if (recordText(item.data()) !== recordText(prior)) throw failure('log/conflict')
    }
    for (const item of current) {
      if (item.id === 'manifest') continue
      const payload = parts.get(item.id)
      if (payload !== undefined) tx.set(item.ref, {payload})
      else if (item.exists()) tx.delete(item.ref)
    }
    tx.set(doc(records,'manifest'), {revision, hashes})
  })
}

export async function saveLog(uid: string, next: Log, expectedRevision: string, recoveryReason?: string, before?: Log) {
  active(uid)
  const previous = confirmed.get(uid)
  if (previous && previous.revision !== expectedRevision) throw failure('log/conflict')
  const prepared = await prepareLogSave(next, previous)
  const { log, hashes } = prepared
  if (Object.keys(hashes).length > 450) throw failure('log/large')
  // Typing and undoing a draft edit within the save window can leave every
  // chunk identical. This has no mutation to send. A real change or explicit
  // recovery action still checks the server revision inside the transaction.
  if (!recoveryReason && previous?.revision && confirmed.get(uid) === previous &&
      !prepared.parts.has('workouts-0')) {
    const { writes, removals } = logChanges(previous.hashes, prepared)
    if (!writes.size && !removals.length) {
      active(uid)
      return expectedRevision
    }
  }
  const writeId = crypto.randomUUID()
  ownWrites.add(writeId)
  let revision: string
  try {
    const records = logRef(uid)
    const header = doc(records, 'manifest')
    revision = await runTransaction(db, async tx => {
      const snapshot = await tx.get(header)
      active(uid)
      const remote = snapshot.exists() ? readManifest(snapshot.data()) : { revision: '', hashes: {} }
      if (remote.revision === writeId) return writeId
      if (remote.revision !== expectedRevision) throw failure('log/conflict')
      const { writes, removals } = logChanges(remote.hashes, prepared)
      if (!writes.size && !removals.length) return expectedRevision
      for (const [id, payload] of writes) tx.set(doc(records, id), { payload })
      for (const id of removals) tx.delete(doc(records, id))
      tx.set(header, { revision: writeId, hashes })
      return writeId
    })
  } catch (error) {
    ownWrites.delete(writeId)
    throw error
  }
  // A listener may have been closed or missed the event during reconnection.
  if (revision === writeId) setTimeout(() => ownWrites.delete(writeId), 60_000)
  else ownWrites.delete(writeId)
  active(uid)
  if (confirmed.get(uid) === previous) confirmed.set(uid, { log, source: next, revision, hashes })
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
    const header = doc(logRef(uid), 'manifest')
    if (!(await getDocFromServer(marker)).exists()) {
      // Social cleanup spans several retryable writes before the closing marker.
      active(uid)
      markCleanup(true)
      await cleanupSocial(db,uid)
    }
    await runTransaction(db, async tx => {
      if ((await tx.get(marker)).exists()) return
      // A profile recreated on another device requires a fresh cleanup before closing.
      if ((await tx.get(player(db,uid))).exists()) throw failure('log/conflict')
      await tx.get(header)
      // Include old and orphaned parts. Any concurrent application save must
      // change the manifest and will force Firestore to retry the whole deletion.
      const records = await getDocsFromServer(logRef(uid))
      active(uid)
      for (const item of records.docs) tx.delete(item.ref)
      tx.set(marker, { closed: true })
    })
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
