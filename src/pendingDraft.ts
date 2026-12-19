import { withValidatedDraft } from '../domain.js'
import type { Log } from './types'

// Each window owns one checkpoint. A successful save in one window must
// never erase another window's unsent edits for this account.
const prefix = (uid: string) => 'liftfolio:pending:' + encodeURIComponent(uid) + ':'
export const checkpointKey = (uid: string) => prefix(uid) + crypto.randomUUID()

export type PendingDraft = {
  key: string
  raw: string
  savedAt: number
  draft: Log
  datasetId: string
  definitions: string
}

function definitions(state: Log, draft: Log) {
  const exercises = new Map(state.exercises.map(item => [item.id, item] as const))
  return JSON.stringify(draft.entries.map(entry => {
    const exercise = exercises.get(entry.exerciseId) as Log | undefined
    return [entry.exerciseId, exercise?.configurationId, exercise?.unit, exercise?.distanceUnit]
  }))
}

export function checkpoint(key: string, state: Log) {
  // Synchronous and draft-sized, so closing the app before the save timer
  // fires still leaves a copy. Sensor streams are never part of a draft.
  const {draft, datasetId} = state
  localStorage.setItem(key, JSON.stringify({
    datasetId, draft, definitions: definitions(state, draft), savedAt: Date.now()
  }))
}

export function forgetCheckpoint(key: string, expected?: string) {
  try {
    if (expected === undefined || localStorage.getItem(key) === expected) localStorage.removeItem(key)
  } catch { /* A successful account save is authoritative. */ }
}

function keys(uid: string) {
  const result: string[] = []
  for (let index = 0; index < localStorage.length; index++) {
    const key = localStorage.key(index)
    if (key?.startsWith(prefix(uid))) result.push(key)
  }
  return result
}

export function removeAccountCheckpoints(uid: string) {
  for (const key of keys(uid)) localStorage.removeItem(key)
}

export function pendingDrafts(uid: string, cloud: Log): PendingDraft[] {
  const result: PendingDraft[] = []
  for (const key of keys(uid)) {
    const raw = localStorage.getItem(key)
    if (!raw) continue
    try {
      const item = JSON.parse(raw)
      if (!Number.isFinite(item.savedAt) || typeof item.draft?.id !== 'string' ||
          typeof item.draft.name !== 'string' || !Array.isArray(item.draft.entries)) continue
      if (item.datasetId === cloud.datasetId && JSON.stringify(item.draft) === JSON.stringify(cloud.draft)) {
        // The server accepted this edit before the browser closed.
        forgetCheckpoint(key, raw)
        continue
      }
      result.push({...item, key, raw})
    } catch { /* A malformed local copy must never block the account. */ }
  }
  return result.sort((a, b) => b.savedAt - a.savedAt)
}

export function recoverDraft(cloud: Log, pending: PendingDraft): Log | null {
  try {
    // Never reinterpret existing weights in changed units, reopen a completed
    // workout, or transplant a draft into a different imported log.
    if (pending.datasetId !== cloud.datasetId ||
        pending.definitions !== definitions(cloud, pending.draft)) return null
    // A newly saved routine may not have reached the account before the
    // window closed. Offer the sets separately, still validating the full draft.
    const {draft} = pending
    const missing = typeof draft.routineId === 'string' && draft.routineId.trim() &&
      !cloud.routines.some(routine => routine.id === draft.routineId)
    return withValidatedDraft(cloud, missing ? {...draft, routineId:null} : draft)
  } catch { return null }
}
