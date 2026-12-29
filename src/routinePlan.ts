import {formatDuration, formatMeasurement, newDraft, newEffort, validateRoutinePlan} from '../domain.js'
import type {Log} from './types'
import type {PlanRef} from './routineSchedule'

export type RoutineTarget = {
  exerciseId:string, sets?:number, reps?:number, restSeconds?:number,
  weight?:{key:string, quantity:string, unit:string}
}
export type RoutineBlock = {kind:'superset'|'circuit', exerciseIds:string[]}

export function targetSummary(target:RoutineTarget|undefined, exercise:Log) {
  if (!target) return ''
  const {sets,reps,weight,restSeconds} = target
  const volume = sets && reps ? sets+' × '+reps+' reps' :
    sets ? sets+(sets===1?' set':' sets') : reps ? reps+' reps' : ''
  const load = weight && formatMeasurement(weight.key, weight, {unit:exercise.unit,distanceUnit:exercise.distanceUnit}) +
    (weight.key==='assistance' ? ' assisted' : '')
  return [volume,load,restSeconds && formatDuration(restSeconds)+' rest'].filter(Boolean).join(' · ')
}

export const blockName = (block:RoutineBlock) => block.kind==='superset'?'Superset':'Circuit'

// Removing an exercise shortens a circuit. If a move separates a block,
// leave the exercises in their chosen order and release the grouping.
export function orderedBlocks(blocks:RoutineBlock[], ids:string[]):RoutineBlock[] {
  return blocks.flatMap(block=>{
    const members = ids.filter(id=>block.exerciseIds.includes(id))
    if (members.length<2 || ids.indexOf(members.at(-1)!) - ids.indexOf(members[0]) !== members.length-1) return []
    return [{...block,exerciseIds:members}]
  })
}

export function cleanRoutinePlan(routine:Log, exercises:Log[]):Log {
  const catalog = new Map(exercises.map(ex=>[ex.id,ex]))
  const ids = routine.exerciseIds
  const next = {...routine}
  if (routine.blocks) next.blocks = orderedBlocks(routine.blocks,ids)
  if (routine.targets) next.targets = routine.targets.flatMap((old:RoutineTarget)=>{
    const exercise = catalog.get(old.exerciseId)
    if (!exercise || !ids.includes(old.exerciseId)) return []
    const target = {...old}
    if (!exercise.measures.includes('reps')) delete target.reps
    if (target.weight && !exercise.measures.includes(target.weight.key)) delete target.weight
    return Object.keys(target).length>1 ? [target] : []
  })
  return next
}

export function withEntries(draft:Log, entries:Log[]):Log {
  if (!draft.blocks) return {...draft,entries}
  return {...draft,entries,blocks:orderedBlocks(draft.blocks,entries.map(e=>e.exerciseId))}
}

// Snapshot the prescription at launch. A routine edit never changes the
// in-progress workout, and workout edits never mutate the saved template.
export function routineDraft(routine:Log, exercises:Log[], plan?:PlanRef):Log {
  const available = new Set(exercises.filter(e=>!e.archived).map(e=>e.id))
  const ids = routine.exerciseIds.filter(id=>available.has(id))
  if (!ids.length) throw new Error('Restore or add an active exercise to start this routine.')
  validateRoutinePlan(routine,exercises)
  const targets = new Map<string,RoutineTarget>((routine.targets ?? []).map(t=>[t.exerciseId,t]))
  const draft = newDraft(ids,routine.id)
  const entries = draft.entries.map(entry=>{
    const target = targets.get(entry.exerciseId)
    if (!target) return entry
    const efforts = Array.from({length:target.sets ?? 1},()=>{
      const values:Log = {}
      if (target.weight) {
        const {key,quantity,unit} = target.weight
        values[key] = {quantity,unit}
      }
      if (target.reps) values.reps = String(target.reps)
      return {...newEffort(),values,done:false,planned:true}
    })
    return {...entry,target:structuredClone(target),efforts}
  })
  const blocks = orderedBlocks(routine.blocks ?? [],ids)
  return {...draft, name:routine.name, entries, ...(blocks.length ? {blocks}:{}), ...(plan ? {plan}:{})}
}

type Round = {entry:Log,effort:Log}[]

// Targets and individual sets line up by position until Add round starts a
// fresh group. Its shared marker keeps previously shorter exercises from
// filling old rounds, even after a split, removal or draft restore.
function blockRounds(block:RoutineBlock, entries:Log[]) {
  const groups = new Map<number,Round[]>()
  let latest = 0
  for (const id of block.exerciseIds) {
    const entry = entries.find(e=>e.exerciseId===id)!
    let start = 0, offset = 0
    for (const effort of entry.efforts) {
      if (effort.roundStart > start) {
        start = effort.roundStart
        latest = Math.max(latest,start)
        offset = 0
      }
      const group = groups.get(start) ?? []
      if (offset===0) groups.set(start,group)
      const round = group[offset++] ??= []
      round.push({entry,effort})
    }
  }
  const rounds = [...groups].sort(([a],[b])=>a-b).flatMap(([,group])=>group)
  return {rounds,latest}
}

export function roundStatus(block:RoutineBlock, entries:Log[]) {
  const {rounds} = blockRounds(block,entries)
  let next: {entry:Log,effort:Log,index:number}|undefined
  let completed = 0
  for (const [index,round] of rounds.entries()) {
    const pending = round.find(row=>!row.effort.done)
    if (!pending) completed++
    else if (!next) next={...pending,index}
  }
  return {next,rounds:rounds.length,completed}
}

export function endsRound(block:RoutineBlock, entries:Log[], exerciseId:string, index:number) {
  const effort = entries.find(entry=>entry.exerciseId===exerciseId)?.efforts[index]
  const round = blockRounds(block,entries).rounds.find(rows=>rows.some(row=>row.effort===effort))
  return !!round && round.every(row=>row.effort===effort || row.effort.done)
}

export function addRound(block:RoutineBlock, entries:Log[], exercises:Log[]) {
  // A deleted round can still be restored with Undo. Avoid reusing its key.
  const roundStart = Math.max(Date.now(),blockRounds(block,entries).latest + 1)
  return entries.map(entry=>{
    if (!block.exerciseIds.includes(entry.exerciseId)) return entry
    const exercise = exercises.find(e=>e.id===entry.exerciseId)
    const effort = newEffort(entry.efforts.at(-1),exercise?.measures)
    return {...entry,efforts:[...entry.efforts,{...effort,planned:true,roundStart}]}
  })
}
