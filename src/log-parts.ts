import { validateState, withValidatedDraft } from '../domain.js'
import type { Log } from './types'

// A Firestore document must fit in 1 MiB. Keep the frequently edited draft and
// preferences separate from completed workouts, so typing never rewrites history.
const partSize = 240_000
const groups = ['current', 'workouts', 'cardio'] as const
export type LogManifest = { revision: string, hashes: Record<string, string> }
export type LogBase = { source: Log, log: Log, hashes: LogManifest['hashes'] }

function corrupt(): never {
  throw Object.assign(new Error('Invalid workout data'), { code: 'log/invalid' })
}

async function digest(text: string) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('')
}

export function readManifest(data: unknown): LogManifest {
  const value = data as LogManifest
  if (!value || typeof value.revision !== 'string' || !value.revision || !value.hashes ||
    !groups.every(group => Object.hasOwn(value.hashes, group + '-0'))) corrupt()
  for (const [id, hash] of Object.entries(value.hashes)) {
    if (!/^(current|workouts|cardio)-[0-9]+$/.test(id) || !/^[0-9a-f]{64}$/.test(hash)) corrupt()
  }
  return value
}

// Keep photos on their own chunk boundaries, even when a workout changes
// length. Joining the parts still produces an ordinary current JSON object.
function serialize(key: string, items: any) {
  if (key === 'current' && items.bodyLog && Object.keys(items.bodyLog).length) {
    const { bodyLog, ...rest } = items
    return [JSON.stringify(rest).slice(0, -1), ',"bodyLog":' + JSON.stringify(bodyLog) + '}']
  }
  return [JSON.stringify(items)]
}

async function packFields(fields: Record<string, unknown>) {
  const parts = new Map<string, string>()
  for (const [key, items] of Object.entries(fields)) {
    let part = 0
    for (const json of serialize(key, items)) {
      if (!json) corrupt()
      let start = 0
      while (start < json.length) {
        let end = Math.min(start + partSize, json.length)
        // Avoid splitting an emoji into two invalid UTF-8 strings.
        if (/[\ud800-\udbff]/.test(json[end - 1])) end--
        parts.set(`${key}-${part++}`, json.slice(start, end))
        start = end
      }
    }
  }
  const hashes = Object.fromEntries(await Promise.all([...parts].map(async ([id, data]) =>
    [id, await digest(data)] as const)))
  return { hashes, parts }
}

export function packLog(log: Log) {
  const { workouts, cardio, ...current } = log
  return packFields({ current, workouts, cardio })
}

// React replaces edited branches. Compare the UI references, since validation
// produces a separate JSON snapshot for the confirmed log and recovery copies.
function onlyDraftChanged(source: Log, next: Log) {
  const keys = Object.keys(source).filter(key => key !== 'draft')
  return keys.length === Object.keys(next).filter(key => key !== 'draft').length &&
    keys.every(key => Object.hasOwn(next, key) && next[key] === source[key])
}

// Compare the acknowledged revisions, before reapplying any local keystrokes.
export function sameWorkout(base: Log, remote: Log) {
  return base.datasetId === remote.datasetId && base.version === remote.version &&
    ['draft', 'exercises', 'routines'].every(key => JSON.stringify(base[key]) === JSON.stringify(remote[key]))
}

// A local set edit and an unrelated remote change can coexist. A new
// exercise configuration or a different draft requires an explicit choice.
export function rebaseDraft(base: Log, local: Log, remote: Log): Log | null {
  if (!local.draft || !onlyDraftChanged(base, local) || !sameWorkout(base, remote)) return null
  try { return withValidatedDraft(remote, local.draft) }
  catch { return null }
}

// The manifest always describes the whole log. For draft edits the payload map
// omits history, whose verified hashes belong to the same acknowledged revision.
export async function prepareLogSave(source: Log, previous?: LogBase) {
  if (previous?.hashes['workouts-0'] && previous.hashes['cardio-0'] &&
      (onlyDraftChanged(previous.source, source) || onlyDraftChanged(previous.log, source))) {
    const log = withValidatedDraft(previous.log, source.draft)
    const { workouts, cardio, ...current } = log
    const { hashes, parts } = await packFields({ current })
    for (const [id, hash] of Object.entries(previous.hashes)) {
      if (!id.startsWith('current-')) hashes[id] = hash
    }
    return { source, log, hashes, parts }
  }
  // Keep the confirmed copy isolated without expanding a large history into
  // an indented download and parsing that extra whitespace on every save.
  const log = validateState(JSON.parse(JSON.stringify(source)))
  return { source, log, ...await packLog(log) }
}

export function logChanges(remote: LogManifest['hashes'], next: Awaited<ReturnType<typeof prepareLogSave>>) {
  const writes = new Map<string, string>()
  for (const [id, hash] of Object.entries(next.hashes)) {
    if (remote[id] === hash) continue
    const payload = next.parts.get(id)
    if (payload === undefined) throw Object.assign(new Error('History changed'), { code: 'log/conflict' })
    writes.set(id, payload)
  }
  const removals = Object.keys(remote).filter(id => !Object.hasOwn(next.hashes, id))
  if (!next.parts.has('workouts-0') && removals.some(id => !id.startsWith('current-'))) {
    throw Object.assign(new Error('History changed'), { code: 'log/conflict' })
  }
  return { writes, removals }
}

// Match the complete set of history hashes in both directions, including
// removed chunks. The current fields still have to match apart from the draft.
function matchesBase(previous: LogBase, hashes: LogManifest['hashes'], current: Log) {
  const history = (id: string) => !id.startsWith('current-')
  const ids = Object.keys(hashes).filter(history)
  if (ids.length !== Object.keys(previous.hashes).filter(history).length ||
      ids.some(id => hashes[id] !== previous.hashes[id])) return false
  const { workouts, cardio, draft, ...oldFields } = previous.log
  const { draft: incoming, ...newFields } = current
  return JSON.stringify(oldFields) === JSON.stringify(newFields)
}

export async function unpackLog(manifest: LogManifest, parts: Map<string, string>, previous?: LogBase): Promise<Log> {
  const ids = Object.keys(manifest.hashes)
  if (parts.size !== ids.length) corrupt()
  await Promise.all(ids.map(async id => {
    const part = parts.get(id)
    if (typeof part !== 'string' || await digest(part) !== manifest.hashes[id]) corrupt()
  }))
  function combine(group: typeof groups[number]) {
    const count = ids.filter(id => id.startsWith(group + '-')).length
    const values: string[] = []
    for (let i = 0; i < count; i++) values.push(parts.get(`${group}-${i}`) ?? corrupt())
    return JSON.parse(values.join(''))
  }
  try {
    const current = combine('current')
    // All payloads passed the integrity check above. A set edit from another
    // device can reuse exactly the history validated for this account.
    if (previous && matchesBase(previous, manifest.hashes, current)) {
      return withValidatedDraft(previous.log, current.draft)
    }
    return validateState({ ...current, workouts: combine('workouts'), cardio: combine('cardio') })
  } catch {
    corrupt()
  }
}
