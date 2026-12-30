import {collection, doc, getDocsFromServer, limit, query, runTransaction, type Firestore} from 'firebase/firestore'
import {active, failure} from './auth'
import {journalId} from './log-transfer'
import {player} from './socialStore'

// Fits the existing private manifest rules but cannot be a valid set of hashes.
// Readers must show the reauthentication screen, never a repair or blank log.
const closing = {
  revision:'00000000-0000-0000-0000-000000000000',
  hashes:{'current-0':'closing','workouts-0':'closing','cardio-0':'closing'},
}

export function isClosing(data:unknown):boolean {
  const value = data as typeof closing | undefined
  return value?.revision === closing.revision && Object.keys(value).length === 2 &&
    !!value.hashes && Object.keys(value.hashes).length === 3 &&
    Object.keys(closing.hashes).every(key => value.hashes[key] === 'closing')
}

// Called only after confirmation, reauthentication and social cleanup. Firestore
// counts the size of deleted documents, so cap each commit even for full parts.
export async function closeLog(db:Firestore, uid:string):Promise<void> {
  const marker = doc(db,'users',uid)
  const records = collection(marker,'log')
  const header = doc(records,'manifest')
  const journal = doc(records,journalId)
  const batch = 7
  // Allow for the manifest and one extra payload to tell if more remain.
  const page = query(records,limit(batch + 2))
  let started = false
  while (true) {
    const done = await runTransaction(db,async tx => {
      active(uid)
      if ((await tx.get(marker)).exists()) return true
      // If a profile reappears, require another social cleanup before closing.
      if ((await tx.get(player(db,uid))).exists()) throw failure('log/conflict')
      const manifest = await tx.get(header)
      await tx.get(journal)
      const pending = isClosing(manifest.data())
      if (started && !pending) throw failure('log/conflict')
      // Reading both guards before listing fences concurrent saves and staging.
      // Enumerate actual records, including old chunks outside the manifest.
      const snapshot = await getDocsFromServer(page)
      active(uid)
      const parts = snapshot.docs.filter(item => item.id !== header.id)
      if (parts.length > batch && !pending) {
        tx.set(header,closing)
        return false
      }
      for (const part of parts.slice(0,batch)) tx.delete(part.ref)
      if (parts.length > batch) return false
      // Small accounts close atomically. For larger ones, the same transaction
      // finishes the last page before the parent marker locks out all sessions.
      if (manifest.exists()) tx.delete(header)
      tx.set(marker,{closed:true})
      return true
    })
    if (done) return
    started = true
  }
}
