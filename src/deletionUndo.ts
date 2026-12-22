import type {Log} from './types'

type Removed = {item: Log, index: number}
export type DeletionUndo = Removed & {datasetId: string, label: string} & (
  | {kind: 'routine', unlinkedDraft?: string}
  | {kind: 'workout', linked: Removed[]}
  | {kind: 'entry', workoutId: string, date: string}
  | {kind: 'cardio'}
)

// Preserve only the deleted records, including their positions in the original
// lists. Unrelated edits can continue while the undo action is on screen.
function removed(before: Log[], after: Log[]): Removed[] {
  if (before.length <= after.length) return []
  const kept = new Set(after.map(item => item.id))
  return before.flatMap((item, index) => kept.has(item.id) ? [] : [{item: structuredClone(item), index}])
}

export function createUndo(before: Log, after: Log): DeletionUndo | undefined {
  const {datasetId} = before
  if (datasetId !== after.datasetId || before.exercises.length !== after.exercises.length) return
  const routines = removed(before.routines, after.routines)
  const workouts = removed(before.workouts, after.workouts)
  const cardio = removed(before.cardio, after.cardio)
  if (routines.length) {
    if (routines.length !== 1 || workouts.length || cardio.length) return
    const routine = routines[0]
    const unlinked = before.draft?.routineId === routine.item.id && after.draft?.id === before.draft.id &&
      after.draft.routineId == null
    return {...routine, datasetId, kind: 'routine', label: routine.item.name,
      unlinkedDraft: unlinked ? JSON.stringify(after.draft) : undefined}
  }
  // Removing a final entry can also remove its parent, notes and duration.
  if (workouts.length) {
    const workout = workouts[0]
    if (workouts.length !== 1 || cardio.some(row => row.item.workoutId !== workout.item.id)) return
    return {...workout, datasetId, kind: 'workout', label: workout.item.name, linked: cardio}
  }
  if (cardio.length) {
    if (cardio.length !== 1) return
    return {...cardio[0], datasetId, kind: 'cardio', label: cardio[0].item.name}
  }
  const parents = new Map<string, Log>(after.workouts.map(workout => [workout.id, workout]))
  for (const workout of before.workouts) {
    const parent = parents.get(workout.id)
    if (!parent || parent.entries.length === workout.entries.length) continue
    const entries = removed(workout.entries, parent.entries)
    if (entries.length !== 1) return
    const label = before.exercises.find(exercise => exercise.id === entries[0].item.exerciseId)?.name || workout.name
    return {...entries[0], datasetId, kind: 'entry', label, workoutId: workout.id, date: workout.date}
  }
}

function insert(current: Log[], rows: Removed[]) {
  if (!rows.length) return current
  const ids = new Set(current.map(item => item.id))
  const next = [...current]
  for (const {item, index} of rows) {
    if (ids.has(item.id)) throw new Error('This record has already been restored or replaced.')
    next.splice(index, 0, structuredClone(item))
  }
  return next
}

export function restoreDeletion(current: Log, undo: DeletionUndo): Log {
  if (current.datasetId !== undo.datasetId) throw new Error('This deletion belongs to a different workout log.')
  const {item} = undo
  const exercises = new Set(current.exercises.map(exercise => exercise.id))
  function requireExercise(id: string) {
    if (!exercises.has(id)) throw new Error('A required exercise was deleted. Restore it before undoing this deletion.')
  }
  function requireParent(id: string, date: string) {
    const parent = current.workouts.find(workout => workout.id === id)
    if (!parent || parent.date !== date) throw new Error('The original workout was removed or moved to a different date.')
    return parent
  }
  switch (undo.kind) {
    case 'routine': {
      item.exerciseIds.forEach(requireExercise)
      if (current.routines.some(routine => routine.name.trim().toLocaleLowerCase() === item.name.trim().toLocaleLowerCase())) {
        throw new Error('A routine already uses this name. Rename it before restoring the deleted routine.')
      }
      const draft = undo.unlinkedDraft && JSON.stringify(current.draft) === undo.unlinkedDraft
        ? {...current.draft, routineId: item.id} : current.draft
      return {...current, routines: insert(current.routines, [undo]), draft}
    }
    case 'workout': {
      if (current.draft?.id === item.id) throw new Error('This workout is already open as a draft.')
      item.entries.forEach(entry => requireExercise(entry.exerciseId))
      return {...current, workouts: insert(current.workouts, [undo]), cardio: insert(current.cardio, undo.linked)}
    }
    case 'cardio':
      if (item.workoutId) requireParent(item.workoutId, item.date)
      return {...current, cardio: insert(current.cardio, [undo])}
    case 'entry': {
      requireExercise(item.exerciseId)
      const parent = requireParent(undo.workoutId, undo.date)
      if (parent.entries.some(entry => entry.exerciseId === item.exerciseId)) {
        throw new Error('The workout already includes this exercise.')
      }
      const entries = insert(parent.entries, [undo])
      return {...current, workouts: current.workouts.map(workout => workout === parent ? {...parent, entries} : workout)}
    }
  }
}
