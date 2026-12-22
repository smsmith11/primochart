import {newId} from '../domain.js'
import type {Log} from './types'

// An incomplete count is still one editable row. The existing workout
// validator checks the raw value before completion or saving.
export function setCount(effort: Log): number {
  const count = Number(effort.count)
  return Number.isSafeInteger(count) && count > 0 ? count : 1
}

// Keep the first ID for the selected effort and preserve source quantities,
// units and any explicit completion. Limit the DOM work for very large imports.
export const splitLimit = 50
export function separateSets(effort: Log): Log[] {
  const count = setCount(effort)
  if (count === 1) return [effort]
  const rows: Log[] = [{...effort, count: 1}]
  for (let i = 1; i < Math.min(count, splitLimit); i++) {
    rows.push({...structuredClone(effort), id: newId(), count: 1})
  }
  if (count > splitLimit) rows.push({...structuredClone(effort), id: newId(), count: count - splitLimit})
  return rows
}

// Match the physical set number across different groupings. Only a lone
// single set inherits the old group size. Keep explicit counts and split rows.
export function setRows(efforts: Log[], previous: Log[], hasReps: boolean) {
  const size = (row: Log) => hasReps ? setCount(row) : 1
  let priorIndex = 0
  let priorEnd = previous.length ? size(previous[0]) : 0
  let next = 1
  return efforts.map(effort => {
    const start = next, count = size(effort)
    next += count
    while (priorEnd < start && priorIndex + 1 < previous.length) priorEnd += size(previous[++priorIndex])
    const source = previous[priorIndex]
    const preserve = source && hasReps && (count > 1 || efforts.length > 1)
    const prior = preserve ? {...source, count} : source
    const label = count > 1 ? 'Sets ' + start + '–' + (next - 1) : (hasReps ? 'Set ' : 'Effort ') + start
    return {effort, start, count, label, prior, priorEnd}
  })
}
