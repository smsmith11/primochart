import type { Log } from './types'

const names = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })

// Sorting is a display preference. Keep the original catalog, routine lists
// and any in-progress workout in their own order.
export function orderedExercises(exercises: Log[], settings: Log): Log[] {
  if (settings.exerciseSort !== 'custom') {
    return [...exercises].sort((a, b) => names.compare(a.name, b.name))
  }
  // Legacy custom backups use the catalog itself as their manual order.
  // A stable sort appends newer exercises after the last arranged one.
  const rank = new Map<string, number>((settings.exerciseOrder ?? []).map((id, i) => [id, i]))
  return [...exercises].sort((a, b) => (rank.get(a.id) ?? rank.size) - (rank.get(b.id) ?? rank.size))
}

// Only exchange the slots occupied by visible results. A move in Favorites,
// a group, or a search should leave all other exercises in place.
export function visibleOrder(library: Log[], arranged: Log[]) {
  const visible = new Set(arranged.map(item => item.id))
  let position = 0
  return library.map(item => visible.has(item.id) ? arranged[position++].id : item.id)
}
