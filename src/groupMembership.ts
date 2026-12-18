import { newId } from '../domain.js'
import type { Log } from './types'

// Run once when opening an older account or restoring a backup. Keep any
// custom ordering and memberships, and never reapply a rename the user undoes.
export function upgradeStarterGroups(log: Log): Log {
  if (log.groupDefaultsVersion >= 2) return log
  const original = ['Abs', 'Arms', 'Back', 'Cardio', 'Chest', 'Legs', 'Shoulders']
  const untouched = log.groups.length === original.length && log.groups.every((group, i) =>
    group.id === original[i].toLowerCase() && group.name === original[i])
  const hasTriceps = log.groups.some(group => group.name.trim().toLowerCase() === 'triceps')
  const groups = log.groups.map(group =>
    !hasTriceps && group.id === 'arms' && group.name === 'Arms' ? { ...group, name: 'Triceps' } : group)
  if (untouched) groups.push({ id: 'biceps', name: 'Biceps' })
  return { ...log, groupDefaultsVersion: 2, groups }
}

// Group membership lives on the exercise. Keep every other group and the
// exercise's tracking configuration unchanged when editing this group.
function applyMembership(exercises: Log[], groupId: string, selected: ReadonlySet<string>) {
  return exercises.map(item => {
    const member = selected.has(item.id)
    if (item.groupIds.includes(groupId) === member) return item
    const groupIds = member ? [...item.groupIds, groupId] : item.groupIds.filter(id => id !== groupId)
    return { ...item, groupIds }
  })
}

export function saveGroup(state: Log, groupId: string | undefined, input: string, selected: ReadonlySet<string>) {
  const name = input.trim()
  if (!name || state.groups.some(group => group.id !== groupId &&
    group.name.trim().toLocaleLowerCase() === name.toLocaleLowerCase())) {
    throw new Error('Enter a unique group name.')
  }
  if (groupId && !state.groups.some(group => group.id === groupId)) {
    throw new Error('This group was deleted. Close the editor and choose another group.')
  }
  const id = groupId ?? newId()
  const groups = groupId
    ? state.groups.map(group => group.id === id ? { ...group, name } : group)
    : [...state.groups, {id, name}]
  return { ...state, groups, exercises: applyMembership(state.exercises, id, selected) }
}

export function deleteGroup(state: Log, id: string) {
  return {
    ...state,
    groups: state.groups.filter(group => group.id !== id),
    exercises: applyMembership(state.exercises, id, new Set()),
  }
}
