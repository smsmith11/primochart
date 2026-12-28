import {cardioDistance, formatDuration, formatMeasurement} from '../domain.js'
import type {RoutineBlock, RoutineTarget} from './routinePlan'
import type {Log} from './types'

type Kind = 'routine'|'workout'
const name = (label:string)=>label.replace(/\s+/g,' ').trim()
const details = (...parts:(string|undefined)[])=>parts.filter(Boolean).join(' · ')
const sets = (n:number)=>n+(n===1?' set':' sets')

// Preserve the units recorded at the time. Today's exercise configuration
// may have changed since the workout or routine was saved.
function measurement(key:string, value:Log) {
  const shown = formatMeasurement(key,value,{unit:value.unit,distanceUnit:value.unit})
  return key==='assistance' ? shown+' assisted' : shown
}

function prescription(target:RoutineTarget|undefined, loads:boolean) {
  if (!target) return ''
  const {sets:count,reps,weight,restSeconds} = target
  return details(count ? sets(count) : undefined, reps ? reps+' reps' : undefined,
    loads && weight ? measurement(weight.key,weight) : undefined,
    restSeconds ? formatDuration(restSeconds)+' rest' : undefined)
}

function effortText(effort:Log, loads:boolean) {
  // Use a fixed allowlist, never serialized log objects or custom fields.
  const allowed = loads ? ['weight','assistance','reps','time','distance'] : ['reps','time','distance']
  const values = allowed.filter(key=>effort.values[key]!=null).map(key=>measurement(key,effort.values[key]))
  return details((effort.warmup?'Warm-up · ':'')+sets(effort.count),...values)
}

export function shareTrainingText(kind:Kind, item:Log, state:Log, loads:boolean) {
  const exercises = new Map<string,Log>(state.exercises.map(ex=>[ex.id,ex]))
  const lines = ['LiftFolio '+kind+' · '+name(item.name)]
  if (kind==='routine') {
    const targets = new Map<string,RoutineTarget>((item.targets??[]).map(target=>[target.exerciseId,target]))
    const blocks = new Map<string,RoutineBlock>((item.blocks??[]).map(block=>[block.exerciseIds[0],block]))
    item.exerciseIds.forEach((id:string,i:number)=>{
      const block = blocks.get(id)
      if (block) {
        const label = block.kind==='superset'?'Superset':'Circuit'
        lines.push(label+' (exercises '+(i+1)+'–'+(i+block.exerciseIds.length)+')')
      }
      lines.push(details((i+1)+'. '+name(exercises.get(id)?.name??'Exercise'),prescription(targets.get(id),loads)))
    })
  } else {
    item.entries.forEach((entry:Log,i:number)=>{
      lines.push((i+1)+'. '+name(exercises.get(entry.exerciseId)?.name??'Exercise'))
      for (const effort of entry.efforts) lines.push('   '+effortText(effort,loads))
    })
    for (const activity of state.cardio) {
      if (activity.workoutId!==item.id) continue
      const distance = cardioDistance(activity)
      lines.push(details(name(activity.name),formatDuration(activity.duration),
        distance ? measurement('distance',distance) : undefined))
    }
  }
  return lines.join('\n')
}
