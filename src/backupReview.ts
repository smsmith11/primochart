import { effortStarted, hasValidDraftEffort, importBackup } from '../domain.js'
import type { Log } from './types'

export function readBackupFile(text:string) {
  const archive = JSON.parse(text)
  return {data:importBackup(archive) as Log, savedAt:archive.savedAt}
}

// A backup describes the clock at capture, not a live session. Older device
// copies without a timestamp can only retain previously accumulated time.
export function reviewSnapshot(data:Log, timestamp?:string, now=Date.now()): {data:Log, savedAt:number|null, running:boolean, resting:boolean} {
  const time = typeof timestamp === 'string' ? Date.parse(timestamp) : NaN
  const savedAt = Number.isFinite(time) && time <= now ? time : null
  const draft = data.draft
  const running = !!draft?.startedAt
  const resting = draft?.restUntil != null
  if (!running && !resting) return {data,savedAt,running,resting}
  const paused = {...draft}
  if (running) {
    paused.startedAt = null
    const segment = savedAt === null ? 0 : Math.max(0, savedAt - Date.parse(draft.startedAt))
    paused.workoutElapsedMs = (draft.workoutElapsedMs ?? 0) + segment
  }
  if (resting) {
    paused.restUntil = null
    paused.restRemainingMs = savedAt === null ? null : Math.max(0,draft.restUntil-savedAt) || null
  }
  return {data:{...data,draft:paused},savedAt,running,resting}
}

export function draftSummary(draft:Log, exercises:Log[]) {
  const catalog = new Map(exercises.map(exercise=>[exercise.id,exercise]))
  let sets = 0, incomplete = 0, blank = 0, planned = 0
  for (const entry of draft.entries) {
    const exercise = catalog.get(entry.exerciseId)
    for (const effort of entry.efforts) {
      if (effort.planned && !effort.done) planned++
      else if (!effortStarted(effort)) blank++
      else if (exercise && hasValidDraftEffort({entries:[{...entry,efforts:[effort]}]}, [exercise])) {
        sets += Number(effort.count ?? 1)
      } else incomplete++
    }
  }
  return [draft.name || 'Workout', draft.date, sets + (sets === 1 ? ' set' : ' sets'),
    planned && planned+' planned',incomplete && incomplete + ' incomplete', blank && blank + (blank === 1 ? ' blank row' : ' blank rows'),
    draft.cardioEntries?.length && draft.cardioEntries.length + ' cardio'].filter(Boolean).join(' · ')
}
