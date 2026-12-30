import { today, validDate, validateState, withValidatedDraft, withValidatedSettings } from '../domain.js'
import type { Log } from './types'

// A Firestore document must fit in 1 MiB. Keep the frequently edited draft and
// preferences separate from completed workouts, so typing never rewrites history.
const partSize = 240_000
const groups = ['current', 'workouts', 'cardio'] as const
export type LogManifest = { revision: string, hashes: Record<string, string> }
export type LogBase = { source: Log, log: Log, hashes: LogManifest['hashes'], parts?: Map<string, string> }

function corrupt(): never {
  throw Object.assign(new Error('Invalid workout data'), { code: 'log/invalid' })
}

export async function digest(text: string) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('')
}

export function readManifest(data: unknown): LogManifest {
  const value = data as LogManifest
  if (!value || typeof value.revision !== 'string' || !value.revision || !value.hashes ||
    !groups.every(group => Object.hasOwn(value.hashes, group + '-0'))) corrupt()
  for (const [id, hash] of Object.entries(value.hashes)) {
    if (!/^(current|workouts|cardio)-[0-9]+$/.test(id) || typeof hash!=='string' || !/^[0-9a-f]{64}$/.test(hash)) corrupt()
  }
  return value
}

function split(text: string) {
  const chunks: string[] = []
  for (let start = 0; start < text.length;) {
    let end = Math.min(start + partSize, text.length)
    // Avoid splitting an emoji into two invalid UTF-8 strings.
    if (/[\ud800-\udbff]/.test(text[end - 1])) end--
    chunks.push(text.slice(start, end))
    start = end
  }
  return chunks
}

// Keep ordinary edits local to one page. Reserve space for note edits and
// prefer a stable record count over filling every document to the last byte.
// A newline before the separating comma marks an independently readable tail.
// All parts still concatenate into a single JSON array for existing clients.
function historyPages(rows: Log[]) {
  const pages: string[] = []
  let page = '['
  for (let i = 0; i < rows.length; i++) {
    const row = JSON.stringify(rows[i])
    if (i && (page.length + row.length + 2 > partSize || (i % 32 === 0 && page.length >= 160_000))) {
      pages.push(...split(page))
      page = '\n,'
    } else if (i) page += ','
    page += row
  }
  pages.push(...split(page + ']'))
  return pages
}

// A preview is read-only. Never hand partially downloaded history to saving,
// reports or scoring. Old and oversized pages may begin halfway through a row.
export async function previewHistory(parts: Map<string, string>, hashes: LogManifest['hashes']) {
  let recent: Log | undefined
  const end = today()
  for (const group of ['workouts', 'cardio']) {
    const count = Object.keys(hashes).filter(key => key.startsWith(group + '-')).length
    const id = group + '-' + (count - 1)
    const text = parts.get(id)
    if (!text || (count > 1 && !text.startsWith('\n,'))) continue
    if (await digest(text) !== hashes[id]) return null
    try {
      const rows = JSON.parse(count === 1 ? text : '[' + text.slice(2))
      if (!Array.isArray(rows)) return null
      for (const row of rows) {
        if (!validDate(row?.date) || typeof row.name !== 'string' || !row.name.trim()) return null
        if (row.date <= end && (!recent || row.date > recent.date)) recent = row
      }
    } catch { return null }
  }
  if (!recent) return null
  const name = recent.name.trim().replace(/\s+/g, ' ')
  return (name.length > 60 ? Array.from(name).slice(0, 59).join('') + '…' : name) + ' · ' + recent.date
}

type Part = { payload: string, hash: string }
// Only a confirmed, unchanged body log is eligible for reuse. Weak keys let
// the serialized data disappear with the corresponding account snapshot.
const bodyParts = new WeakMap<object, Part[]>()
const bodyText = (body: object) => ',"bodyLog":' + JSON.stringify(body) + '}'

async function packCurrent(current: Log, reuseBody = false) {
  const {bodyLog, ...rest} = current
  const cached = reuseBody && bodyParts.get(bodyLog)
  const photos = cached || (bodyLog && Object.keys(bodyLog).length)
  const text = photos ? JSON.stringify(rest).slice(0, -1) : JSON.stringify(current)
  const chunks = await Promise.all(split(text).map(async payload => ({payload, hash:await digest(payload)})))
  if (photos) {
    const body = cached || await Promise.all(split(bodyText(bodyLog)).map(async payload => ({payload, hash:await digest(payload)})))
    bodyParts.set(bodyLog, body)
    chunks.push(...body)
  }
  const parts = new Map<string, string>()
  const hashes: LogManifest['hashes'] = {}
  chunks.forEach(({payload,hash}, index) => {
    parts.set('current-' + index, payload)
    hashes['current-' + index] = hash
  })
  return {hashes, parts}
}

export async function packLog(log: Log) {
  const { workouts, cardio, ...current } = log
  const {hashes, parts} = await packCurrent(current)
  let strength = historyPages(workouts), activities = historyPages(cardio)
  // Very large legacy logs can need every byte of the 450-part allowance.
  if (parts.size + strength.length + activities.length > 450) {
    strength = split(JSON.stringify(workouts))
    activities = split(JSON.stringify(cardio))
  }
  strength.forEach((part, i) => parts.set('workouts-' + i, part))
  activities.forEach((part, i) => parts.set('cardio-' + i, part))
  const history = [...parts].filter(([id]) => !id.startsWith('current-'))
  const digests = await Promise.all(history.map(([,part]) => digest(part)))
  history.forEach(([id], i) => hashes[id] = digests[i])
  return {hashes, parts}
}

// React replaces edited branches. Compare the UI references, since validation
// produces a separate JSON snapshot for the confirmed log and recovery copies.
function onlyDraftChanged(source: Log, next: Log, allowSettings = false) {
  const fixed = (key: string) => key !== 'draft' && !(allowSettings && key === 'settings')
  const keys = Object.keys(source).filter(fixed)
  return keys.length === Object.keys(next).filter(fixed).length &&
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
      (onlyDraftChanged(previous.source, source, true) || onlyDraftChanged(previous.log, source, true))) {
    const settingsChanged = source.settings !== previous.source.settings && source.settings !== previous.log.settings
    const base = settingsChanged ? withValidatedSettings(previous.log, source.settings) : previous.log
    const log = withValidatedDraft(base, source.draft)
    const { workouts, cardio, ...current } = log
    const { hashes, parts } = await packCurrent(current, true)
    for (const [id, hash] of Object.entries(previous.hashes)) {
      if (id.startsWith('current-')) continue
      hashes[id] = hash
      // Callers retaining full payloads can use a complete map for a
      // settings save without cloning, validating or serializing history.
      if (settingsChanged && previous.parts?.has(id)) parts.set(id, previous.parts.get(id)!)
    }
    // A growing draft can push an otherwise valid paged log over the limit.
    if (Object.keys(hashes).length > 450) return { source, log, ...await packLog(log) }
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
    if (typeof part !== 'string') corrupt()
    if (previous?.parts?.get(id) === part && previous.hashes[id] === manifest.hashes[id]) return
    if (await digest(part) !== manifest.hashes[id]) corrupt()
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
    const log = validateState({ ...current, workouts: combine('workouts'), cardio: combine('cardio') })
    if (log.bodyLog && Object.keys(log.bodyLog).length) {
      // Prime the cache only if the server used the same canonical photo suffix.
      const body = split(bodyText(log.bodyLog))
      const start = ids.filter(id => id.startsWith('current-')).length - body.length
      if (start > 0 && body.every((data, index) => parts.get('current-' + (start + index)) === data)) {
        bodyParts.set(log.bodyLog, body.map((payload, index) =>
          ({payload, hash:manifest.hashes['current-' + (start + index)]})))
      }
    }
    return log
  } catch {
    corrupt()
  }
}
