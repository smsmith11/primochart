import {compareChronology, compareRatio, direction, formatMeasurement, metric, sameQuantity} from '../domain.js'
import type {Log} from './types'

export type ProgressMetric = 'weight' | 'reps' | 'volume' | 'assistance'
export const metricLabels: Record<ProgressMetric,string> = {
  weight:'Weight', reps:'Reps', volume:'Volume', assistance:'Assistance'
}
export type ProgressPoint = {
  date:string, workoutId:string, workoutName:string, value:number, detail:string, reps?:number
}
export type ProgressLift = {
  id:string, name:string, metrics:ProgressMetric[],
  records:Partial<Record<ProgressMetric,ProgressPoint[]>>,
  weeks:Partial<Record<ProgressMetric,(number|null)[]>>
}

export function progressUnit(key:ProgressMetric, weightUnit:string) {
  return key === 'reps' ? 'reps' : weightUnit
}

const decimal = new Intl.NumberFormat('en-US',{maximumFractionDigits:1})
const integer = new Intl.NumberFormat('en-US',{maximumFractionDigits:0})
export function progressNumber(value:number, key:ProgressMetric) {
  const label = (key === 'volume' ? integer : decimal).format(value)
  // Small changes, especially across units, must not appear as a gain of zero.
  return value && Math.abs(value) < (key === 'volume' ? .5 : .05)
    ? value.toLocaleString('en-US',{maximumSignificantDigits:2}) : label
}

type Ratio = bigint[]
type Session = {workout:Log, entry:Log, week:number}

function liftMetrics(measures:string[]) {
  const keys: ProgressMetric[] = []
  if (measures.includes('weight')) keys.push('weight')
  if (measures.includes('assistance')) keys.push('assistance')
  if (measures.includes('reps')) keys.push('reps')
  if (keys.includes('weight') && keys.includes('reps') && !keys.includes('assistance')) keys.push('volume')
  return keys
}

// The domain stores decimal masses as exact kg fractions with power-of-ten
// denominators. Keep that precision for mixed lb/kg totals and record ties.
function addMass(a:Ratio,b:Ratio):Ratio {
  const divisor = a[1] > b[1] ? a[1] : b[1]
  return [a[0]*(divisor/a[1]) + b[0]*(divisor/b[1]), divisor]
}

// Reduce before converting to chart numbers so equivalent inputs (e.g. 21
// and 21.00 lb) cannot produce different rounded values or a spurious delta.
function toNumber(n:bigint,d:bigint) {
  let a=n, b=d
  while (b) [a,b]=[b,a%b]
  return Number(n/a)/Number(d/a)
}

function sessionResult(efforts:Log[], key:ProgressMetric) {
  if (key === 'volume') {
    let total:Ratio = [0n,1n]
    for (const effort of efforts) {
      const [mass,divisor] = metric(effort.values,'weight')!
      const reps = BigInt(effort.values.reps.quantity)
      total = addMass(total,[mass * reps * BigInt(effort.count),divisor])
    }
    return {ratio:total, effort:efforts[0]}
  }
  let effort = efforts[0]
  let ratio = metric(effort.values,key)!
  for (let i=1; i<efforts.length; i++) {
    const next = metric(efforts[i].values,key)!
    const rank = compareRatio(next,ratio)*direction(key,null)
    if (rank > 0 || (rank === 0 && Number(efforts[i].values.reps?.quantity) > Number(effort.values.reps?.quantity))) {
      effort = efforts[i]
      ratio = next
    }
  }
  return {ratio,effort}
}

function detail(entry:Log, effort:Log, units:{unit:string,distanceUnit:string}, key:ProgressMetric) {
  const values = effort.values
  let matching = 0, sets = 0, reps = 0
  for (const row of entry.efforts) {
    if (entry.measures.every((m:string)=>sameQuantity(row.values[m],values[m]))) matching += row.count
    sets += row.count
    reps += row.count * Number(row.values.reps?.quantity ?? 0)
  }
  if (key === 'volume' && matching !== sets) return sets+' sets · '+reps+' reps'
  const text = values.reps ? [matching+' × '+values.reps.quantity+' reps'] : []
  for (const m of entry.measures) {
    if (m !== 'reps') text.push(formatMeasurement(m,values[m],units)+(m==='assistance'?' assistance':''))
  }
  return text.join(' · ')
}

// These are all-time lift records and weekly statistics from every completed
// working set. Single-exercise reports separately compare phases and matched loads.
export function progressLifts(state:Log, today:string):ProgressLift[] {
  const unit = state.settings.weightUnit
  const [factor, divisor] = metric({weight:{quantity:'1',unit}},'weight')!
  const day = 86400000
  const current = new Date(today)
  const monday = current.getTime() - (current.getUTCDay()+6)%7 * day
  const history = new Map<string,Session[]>()
  const order = new Map<string,number>()
  const workouts = state.workouts.filter((w:Log)=>w.date<=today).sort(compareChronology)
  for (const workout of workouts) {
    const week = 11 + Math.floor((Date.parse(workout.date)-monday)/(7*day))
    order.set(workout.id, order.size)
    for (const entry of workout.entries) {
      if (!entry.tracking || entry.cardio || entry.efforts.some((row:Log)=>row.cardio)) continue
      // Keep the original working sets unless a warm-up needs removing.
      const working = entry.efforts.some((effort:Log)=>effort.warmup)
        ? {...entry,efforts:entry.efforts.filter((effort:Log)=>!effort.warmup)}
        : entry
      if (!working.efforts.length) continue
      const rows = history.get(entry.exerciseId) ?? []
      rows.push({workout,entry:working,week})
      history.set(entry.exerciseId,rows)
    }
  }

  const lifts:ProgressLift[] = []
  for (const exercise of state.exercises) {
    if (!exercise.tracking || !history.has(exercise.id)) continue
    const metrics = liftMetrics(exercise.measures)
    if (!metrics.length) continue
    const rows = history.get(exercise.id)!.filter(({entry})=>
      entry.measures.length===exercise.measures.length &&
      entry.measures.every((m:string)=>exercise.measures.includes(m)) &&
      (!entry.measures.includes('time') || entry.timeGoal===exercise.timeGoal))
    if (!rows.length) continue
    const lift:ProgressLift = {id:exercise.id,name:exercise.name,metrics,records:{},weeks:{}}
    const units = {unit,distanceUnit:exercise.distanceUnit}
    for (const key of metrics) {
      const records:ProgressPoint[] = []
      const weeks:(Ratio|null)[] = Array(12).fill(null)
      const numeric = ([n,d]:Ratio)=>key==='reps' ? Number(n)/Number(d) : toNumber(n*divisor,d*factor)
      const better = (next:Ratio, last:Ratio)=>compareRatio(next,last)*direction(key,null)>0
      let best:Ratio|undefined
      for (const {entry,workout,week} of rows) {
        const {ratio,effort} = sessionResult(entry.efforts,key)
        if (week>=0) {
          const prior = weeks[week]
          if (prior && key==='volume') weeks[week] = addMass(prior,ratio)
          else if (!prior || better(ratio,prior)) weeks[week] = ratio
        }
        if (best && !better(ratio,best)) continue
        best = ratio
        records.push({
          date:workout.date, workoutId:workout.id, workoutName:workout.name, value:numeric(ratio),
          detail:detail(entry,effort,units,key),
          reps:key!=='volume' && effort.values.reps ? Number(effort.values.reps.quantity) : undefined
        })
      }
      lift.records[key] = records.reverse()
      lift.weeks[key] = weeks.map(ratio=>ratio ? numeric(ratio) : null)
    }
    lifts.push(lift)
  }
  const newest = (lift:ProgressLift)=>order.get(lift.records[lift.metrics[0]]![0].workoutId)!
  return lifts.sort((a,b)=>newest(b)-newest(a) || a.name.localeCompare(b.name))
}
