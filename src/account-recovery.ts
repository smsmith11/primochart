import { createState, exportBackup, importBackup } from '../domain.js'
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
  return ['workouts', 'cardio', 'draft', 'exercises', 'routines', 'groups', 'breaks', 'settings']
    .some(key => JSON.stringify(comparable[key]) !== JSON.stringify(blank[key]))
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
const range = (start: string) => IDBKeyRange.bound(start, start + '\uffff')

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
    store.put({ savedAt, reason, data }, key)
    const scan = store.openKeyCursor(range(prefix(uid)), 'prev')
    let count = 0
    scan.onsuccess = () => {
      const cursor = scan.result
      if (!cursor) return
      if (++count > 30) store.delete(cursor.primaryKey)
      cursor.continue()
    }
  })
}

export function listRecoveries(uid: string) {
  return localData<{copies:RecoverySummary[], skipped:number}>('readonly', (store, done) => {
    const result = { copies: [] as RecoverySummary[], skipped: 0 }
    const guest = store.get('state')
    guest.onsuccess = () => {
      const prefixes = [prefix(uid)]
      if (guest.result?.legacyOwner === uid) prefixes.push('recovery:')
      for (const start of prefixes) {
        const scan = store.openCursor(range(start), 'prev')
        scan.onsuccess = () => {
          const cursor = scan.result
          if (!cursor) return
          // One damaged snapshot must not abort the cursor and hide all the
          // other copies. Validate the full log only when a copy is opened.
          const { savedAt, reason, data } = cursor.value ?? {}
          if (Array.isArray(data?.workouts) && Array.isArray(data.cardio) && Array.isArray(data.routines)) {
            result.copies.push({ id: String(cursor.key),
              savedAt: typeof savedAt === 'string' && Number.isFinite(Date.parse(savedAt)) ? savedAt : '',
              reason: typeof reason === 'string' && reason.trim() ? reason : 'Recovery copy',
              workouts: data.workouts.length, cardio: data.cardio.length, routines: data.routines.length })
          } else result.skipped++
          cursor.continue()
        }
      }
      done(result)
    }
  }).then(({copies,skipped}) => ({copies: copies.sort((a, b) => b.savedAt.localeCompare(a.savedAt)).slice(0, 30), skipped}))
}

export function loadRecovery(uid: string, id: string) {
  return localData<Log | null>('readonly', (store, done) => {
    const guest = store.get('state')
    guest.onsuccess = () => {
      const ownLegacy = guest.result?.legacyOwner === uid && id.startsWith('recovery:')
      if (!ownLegacy && !id.startsWith(prefix(uid))) return done(null)
      const record = store.get(id)
      record.onsuccess = () => {
        if (!record.result?.data) return done(null)
        const { storageRevision, legacyOwner, legacyImported, ...log } = record.result.data
        done(log)
      }
    }
  }).then(log => log && importBackup(exportBackup(log)))
}

export function clearDeviceData(uid: string) {
  removeAccountCheckpoints(uid)
  clearChallengeNotices(uid)
  return localData<void>('readwrite', store => {
    store.delete(range(prefix(uid)))
    const guest = store.get('state')
    guest.onsuccess = () => {
      if (guest.result?.legacyOwner !== uid) return
      store.delete('state')
      store.delete(range('recovery:'))
    }
  })
}
