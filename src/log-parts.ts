import { exportBackup, importBackup } from '../domain.js'
import type { Log } from './types'

// A Firestore document must fit in 1 MiB. Keep the frequently edited draft and
// preferences separate from completed workouts, so typing never rewrites history.
const partSize = 240_000
const groups = ['current', 'workouts', 'cardio'] as const
export type LogManifest = { revision: string, hashes: Record<string, string> }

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

export async function packLog(log: Log) {
  const { workouts, cardio, ...current } = log
  const parts = new Map<string, string>()
  for (const [key, items] of Object.entries({ current, workouts, cardio })) {
    const json = JSON.stringify(items)
    if (!json) corrupt()
    let start = 0
    let part = 0
    while (start < json.length) {
      let end = Math.min(start + partSize, json.length)
      // Avoid splitting an emoji into two invalid UTF-8 strings.
      if (/[\ud800-\udbff]/.test(json[end - 1])) end--
      parts.set(`${key}-${part++}`, json.slice(start, end))
      start = end
    }
  }
  const hashes = Object.fromEntries(await Promise.all([...parts].map(async ([id, data]) =>
    [id, await digest(data)] as const)))
  return { hashes, parts }
}

export async function unpackLog(manifest: LogManifest, parts: Map<string, string>): Promise<Log> {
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
    const log = { ...combine('current'), workouts: combine('workouts'), cardio: combine('cardio') }
    return importBackup(exportBackup(log))
  } catch {
    corrupt()
  }
}
