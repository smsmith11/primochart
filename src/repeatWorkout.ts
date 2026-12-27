import {datedDraft, effortStarted, newDraft, newDraftEntry, newId, today} from '../domain.js'
import type {Log} from './types'

export function matchingMeasures(source: Log, exercise: Log) {
  return source.configurationId === exercise.configurationId &&
    source.measures.length === exercise.measures.length &&
    source.measures.every(key => exercise.measures.includes(key))
}

// A repeat references the selected session, even when a newer one uses the
// same exercises. Never overwrite edits made after opening the draft.
export function copyableEntries(draft: Log, workout: Log, exercises: Log[]) {
  const reusable = new Map<string, Log>()
  if (workout.date > (draft.date || today())) return reusable
  const catalog = new Map(exercises.map(item => [item.id, item]))
  const previous = new Map<string, Log>(workout.entries.map(entry => [entry.exerciseId, entry]))
  for (const entry of draft.entries) {
    const id = entry.exerciseId
    const source = previous.get(id)
    const exercise = catalog.get(id)
    if (!source || !exercise || exercise.archived || entry.review || entry.efforts.length !== 1) continue
    const [row] = entry.efforts
    if (row.done || row.warmup || effortStarted(row) || row.timeParts || entry.selectedEffortId) continue
    if (!matchingMeasures(source, exercise)) continue
    reusable.set(id, source)
  }
  return reusable
}

export function copyWorkoutSets(draft: Log, workout: Log, exercises: Log[]) {
  const sources = copyableEntries(draft, workout, exercises)
  if (!sources.size) return draft
  const entries = draft.entries.map(entry => {
    const source = sources.get(entry.exerciseId)
    if (!source) return entry
    // Retain typed quantities and their original units. The editor handles
    // display conversion without rounding the stored weight on every repeat.
    const efforts = source.efforts.map(effort => ({
      id: newId(), values: structuredClone(effort.values), count: effort.count || 1, done: false,
      ...(effort.warmup ? {warmup:true} : {})
    }))
    return {...entry, efforts, selectedEffortId: null}
  })
  const next: Log = {...draft, entries}
  delete next.repeatSourceId
  return datedDraft(next, exercises)
}

export function repeatPlan(state: Log, workout: Log) {
  const available = new Set(state.exercises.filter(ex => !ex.archived).map(ex => ex.id))
  const ids: string[] = workout.entries.map(entry => entry.exerciseId).filter(id => available.has(id))
  const cardioIds: string[] = state.cardio.filter(item => item.workoutId === workout.id).map(item => item.activityId)
  return {ids, cardioIds}
}

export function repeatDraft(state: Log, workout: Log, copy: boolean): Log {
  const {ids, cardioIds} = repeatPlan(state, workout)
  if (!ids.length && !cardioIds.length) throw new Error('This workout has no active exercises or cardio.')
  const draft = {...newDraft(ids), name: workout.name, plannedCardioIds: cardioIds}
  if (copy) return copyWorkoutSets(draft, workout, state.exercises)
  return ids.length ? {...draft, repeatSourceId: workout.id} : draft
}

export function startFavorite(draft: Log | null, exercise: Log) {
  if (exercise.archived) throw new Error('Restore this exercise before starting it.')
  if (!draft) return newDraft([exercise.id])
  if (draft.entries.some(entry => entry.exerciseId === exercise.id)) return draft
  return {...draft, entries: [...draft.entries, newDraftEntry(exercise.id)]}
}
