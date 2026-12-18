import { newId } from '../domain.js'
import type { Log } from './types'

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
