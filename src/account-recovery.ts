import { createState, exportBackup, guestExercises, importBackup } from '../domain.js'
import { database, loadState, updateState } from '../storage.js'
import { removeAccountCheckpoints } from './pendingDraft'
import { clearChallengeNotices } from './challengeNotices'
import { upgradeStarterGroups } from './groupMembership'
import type { Log } from './types'

// Only the old guest log uses the original state key. Claiming it is an
// explicit, atomic action so two tabs cannot import it into different accounts.
function available(log: Log | null, uid: string) {
  return log && !log.legacyImported && (!log.legacyOwner || log.legacyOwner === uid)
}

export async function hasLegacy(uid: string): Promise<boolean> {
  const previous = await loadState() as Log | null
  if (!previous || !available(previous, uid)) return false
  const comparable = upgradeStarterGroups(previous)
  const blank = createState()
  if (['workouts', 'cardio', 'draft', 'routines', 'groups', 'breaks', 'settings']
    .some(key => JSON.stringify(comparable[key]) !== JSON.stringify(blank[key]))) return true
  // A change to the starter library alone must never trigger a guest import.
  const exercises = JSON.stringify(comparable.exercises)
  return exercises !== JSON.stringify(blank.exercises) && exercises !== JSON.stringify(guestExercises())
}

export async function loadLegacy(uid: string): Promise<Log | null> {
  if (!await hasLegacy(uid)) return null
  const claimed = await updateState((previous: Log | null) => {
    if (!previous || !available(previous, uid)) return previous
    return { ...previous, legacyOwner: uid, storageRevision: crypto.randomUUID() }
  }) as Log | null
  if (!claimed || claimed.legacyOwner !== uid || claimed.legacyImported) return null
  const { storageRevision, legacyOwner, legacyImported, ...data } = claimed
  return importBackup(exportBackup(data))
}

export async function markLegacyImported(uid: string) {
  await updateState((previous: Log | null) => {
    if (previous?.legacyOwner !== uid) return previous
    return { ...previous, legacyImported: true, storageRevision: crypto.randomUUID() }
  })
}

type RecoverySummary = {
  id: string, savedAt: string, reason: string, workouts: number, cardio: number, routines: number
}

const prefix = (uid: string) => 'account:' + encodeURIComponent(uid) + ':'
// A separate key keeps reading a summary from cloning the entire log, including
// photos. Older versions can still open the original immutable snapshot.
const summaryKey = (id: string) => 'summary:' + id
const range = (start: string) => IDBKeyRange.bound(start, start + '\uffff')
const limit = 30

function summary(id: string, record: {savedAt: string, reason: string, data: Log}): RecoverySummary | null {
  const { savedAt, reason, data } = record ?? {}
  if (!Array.isArray(data?.workouts) || !Array.isArray(data.cardio) || !Array.isArray(data.routines)) return null
  return {
    id,
    savedAt: typeof savedAt === 'string' && Number.isFinite(Date.parse(savedAt)) ? savedAt : '',
    reason: typeof reason === 'string' && reason.trim() ? reason : 'Recovery copy',
    workouts: data.workouts.length,
    cardio: data.cardio.length,
    routines: data.routines.length
  }
}

function validSummary(id: string, item: RecoverySummary | undefined) {
  return item?.id === id && typeof item.savedAt === 'string' && (!item.savedAt || Number.isFinite(Date.parse(item.savedAt))) &&
    typeof item.reason === 'string' && !!item.reason.trim() &&
    [item.workouts, item.cardio, item.routines].every(count => Number.isSafeInteger(count) && count >= 0)
}

// Keep device recovery copies separate from the online account data.
async function localData<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore, done: (value: T) => void) => void) {
  const db = await database() as IDBDatabase
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction('data', mode)
    let result: T
    tx.oncomplete = () => resolve(result)
    tx.onabort = () => reject(tx.error)
    work(tx.objectStore('data'), value => { result = value })
  })
}

export function writeRecovery(uid: string, data: Log, reason: string) {
  return localData<void>('readwrite', store => {
    const savedAt = new Date().toISOString()
    const key = prefix(uid) + savedAt + ':' + crypto.randomUUID()
    const record = { savedAt, reason, data }
    store.put(record, key)
    store.put(summary(key, record), summaryKey(key))
    const scan = store.openKeyCursor(range(prefix(uid)), 'prev')
    let count = 0
    scan.onsuccess = () => {
      const cursor = scan.result
      if (!cursor) return
      if (++count > limit) {
        store.delete(cursor.primaryKey)
        store.delete(summaryKey(String(cursor.primaryKey)))
      }
      cursor.continue()
    }
  })
}

function readSummaries(uid: string, cache: boolean) {
  return localData<{copies:RecoverySummary[], skipped:number}>(cache ? 'readwrite' : 'readonly', (store, done) => {
    const result = { copies: [] as RecoverySummary[], skipped: 0 }
    function collect(start: string) {
      // Only show snapshots that still exist, even if a previous app version
      // has removed one without removing its summary.
      const scan = store.openKeyCursor(range(start), 'prev')
      scan.onsuccess = () => {
        const cursor = scan.result
        if (!cursor) return
        const id = String(cursor.primaryKey)
        const saved = store.get(summaryKey(id))
        saved.onsuccess = () => {
          if (validSummary(id, saved.result)) {
            result.copies.push(saved.result)
            cursor.continue()
            return
          }
          // Backfill older copies one at a time so a first visit never queues
          // 30 large logs in memory. Full validation still happens at Review.
          const snapshot = store.get(id)
          snapshot.onsuccess = () => {
            const item = summary(id, snapshot.result)
            if (item) {
              result.copies.push(item)
              if (cache) store.put(item, summaryKey(id))
            } else result.skipped++
            cursor.continue()
          }
        }
      }
    }
    collect(prefix(uid))
    const legacy = store.count(range('recovery:'))
    legacy.onsuccess = () => {
      if (!legacy.result) return
      const guest = store.get('state')
      guest.onsuccess = () => { if (guest.result?.legacyOwner === uid) collect('recovery:') }
    }
    done(result)
  }).then(({copies,skipped}) => ({copies: copies.sort((a, b) => b.savedAt.localeCompare(a.savedAt)).slice(0, limit), skipped}))
}

export function listRecoveries(uid: string) {
  // A full device can still read older copies even if it cannot add metadata.
  return readSummaries(uid, true).catch(() => readSummaries(uid, false))
}

export function loadRecovery(uid: string, id: string) {
  return localData<Log | null>('readonly', (store, done) => {
    function read() {
      const record = store.get(id)
      record.onsuccess = () => {
        if (!record.result?.data) return done(null)
        const { storageRevision, legacyOwner, legacyImported, ...log } = record.result.data
        done(log)
      }
    }
    if (id.startsWith(prefix(uid))) return read()
    if (!id.startsWith('recovery:')) return done(null)
    const guest = store.get('state')
    guest.onsuccess = () => guest.result?.legacyOwner === uid ? read() : done(null)
  }).then(log => log && importBackup(exportBackup(log)))
}

export function clearDeviceData(uid: string) {
  removeAccountCheckpoints(uid)
  clearChallengeNotices(uid)
  return localData<void>('readwrite', store => {
    store.delete(range(prefix(uid)))
    store.delete(range(summaryKey(prefix(uid))))
    const guest = store.get('state')
    guest.onsuccess = () => {
      if (guest.result?.legacyOwner !== uid) return
      store.delete('state')
      store.delete(range('recovery:'))
      store.delete(range(summaryKey('recovery:')))
    }
  })
}
