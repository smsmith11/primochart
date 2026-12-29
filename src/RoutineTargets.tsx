import {useState} from 'react'
import {Layers, Link2} from 'lucide-react'
import {formatMeasurement} from '../domain.js'
import {Sheet} from './TrainingControls'
import {useEditGuard} from './EditGuard'
import type {RoutineBlock, RoutineTarget} from './routinePlan'
import type {Log, ScreenProps} from './types'
import './routineTargets.css'

export type TargetFields = {sets?:string,reps?:string,weight?:string,restSeconds?:string}
export type TargetEdits = Record<string,TargetFields>
const massKey = (exercise:Log):string|undefined => exercise.measures.find(k=>k==='weight'||k==='assistance')

function displayLoad(weight:RoutineTarget['weight'],exercise:Log) {
  if (!weight || weight.key!==massKey(exercise)) return ''
  return formatMeasurement(weight.key,weight,{unit:exercise.unit,distanceUnit:exercise.distanceUnit})
    .replace(/^≈/,'').split(' ')[0]
}

export function targetFromFields(exercise:Log, original:RoutineTarget|undefined, changes:TargetFields={}):RoutineTarget {
  const target:RoutineTarget={exerciseId:exercise.id}
  for (const key of ['sets','reps','restSeconds'] as const) {
    if (key==='reps' && !exercise.measures.includes('reps')) continue
    const raw=changes[key] ?? original?.[key]
    if (raw!==undefined && raw!=='') {
      if (!/^\d+$/.test(String(raw))) throw new Error('Use whole numbers for sets, reps and rest.')
      target[key]=Number(raw)
    }
  }
  const key=massKey(exercise)
  if (key) {
    // Saving a label or folder must not round a stored weight after a unit switch.
    if (changes.weight===undefined && original?.weight?.key===key) target.weight=original.weight
    else if (changes.weight) target.weight={key,quantity:changes.weight,unit:exercise.unit}
  }
  return target
}

export function draftTargets(draft:Log,exercises:Log[]):TargetEdits {
  const edits:TargetEdits={}
  for (const entry of draft.entries) {
    const exercise=exercises.find(e=>e.id===entry.exerciseId)
    const working=entry.efforts.filter(e=>!e.warmup)
    if (!exercise || !working.length) continue
    const first=working[0].values
    const count=working.reduce((n,e)=>n+Number(e.count??1),0)
    const key=massKey(exercise)
    const weight=key && first[key]
    const values:TargetFields={}
    if (count>0 && count<=50) values.sets=String(count)
    if (first.reps) values.reps=String(first.reps.quantity ?? first.reps)
    if (key && weight!=null) values.weight=typeof weight==='object' ? displayLoad({...weight,key},exercise) : String(weight)
    const rest=entry.restSeconds ?? entry.target?.restSeconds
    if (rest) values.restSeconds=String(rest)
    edits[exercise.id]=values
  }
  return edits
}

function displayedTarget(exercise:Log,target:RoutineTarget|undefined,key:keyof TargetFields) {
  return key==='weight' ? displayLoad(target?.weight,exercise) : String(target?.[key] ?? '')
}

// Compare the text in the form, including unfinished input, against the
// original displayed units without rounding or validating the saved values.
export function targetChanged(exercise:Log|undefined,target:RoutineTarget|undefined,edits:TargetFields) {
  if (!exercise) return true // A remote deletion can leave locally edited fields.
  return (Object.keys(edits) as (keyof TargetFields)[]).some(key=>edits[key]!==displayedTarget(exercise,target,key))
}

export function TargetInputs({exercise,target,edits={},change}:{
  exercise:Log,target?:RoutineTarget,edits?:TargetFields,change:(fields:TargetFields)=>void
}) {
  const mass=massKey(exercise)
  function field(key:keyof TargetFields,label:string) {
    const value=edits[key] ?? displayedTarget(exercise,target,key)
    return <label>{label}<input type="text" inputMode={key==='weight'?'decimal':'numeric'}
      maxLength={key==='weight'?32:5} value={value} placeholder="—"
      onChange={e=>change({...edits,[key]:e.target.value.replace(',','.')})}/></label>
  }
  return <div className="target-fields" role="group" aria-label={'Targets for '+exercise.name}>
    {field('sets','Sets')}
    {exercise.measures.includes('reps') && field('reps','Reps')}
    {mass && field('weight',(mass==='assistance'?'Assisted weight':'Weight')+' ('+exercise.unit+')')}
    {field('restSeconds','Rest (sec)')}
  </div>
}

export function GroupEditor({ids,exercises,blocks,editing,apply,close,lockedOrder,guardNavigation}:{
  ids:string[],exercises:Log[],blocks:RoutineBlock[],editing?:RoutineBlock,
  apply:(ids:string[],blocks:RoutineBlock[])=>void,close:()=>void,lockedOrder?:boolean
  guardNavigation?:ScreenProps['guardNavigation']
}) {
  const [kind,setKind]=useState<RoutineBlock['kind']>(editing?.kind ?? 'superset')
  const [selected,setSelected]=useState<string[]>(editing?.exerciseIds ?? [])
  const others=blocks.filter(b=>b!==editing)
  const free=ids.filter(id=>!others.some(b=>b.exerciseIds.includes(id)))
  const members=ids.filter(id=>selected.includes(id))
  const dirty=kind!==(editing?.kind ?? 'superset') || JSON.stringify(members)!==JSON.stringify(editing?.exerciseIds ?? [])
  const {requestClose,confirmation}=useEditGuard({dirty,busy:false,close,guardNavigation})
  const first=ids.indexOf(members[0])
  const adjacent=members.every((id,i)=>ids[first+i]===id)
  const ready=members.length>=2 && (kind==='circuit' || members.length===2) && (!lockedOrder || adjacent)
  const commit=()=>{
    const order=ids.filter(id=>!members.includes(id))
    order.splice(first,0,...members)
    apply(order,[...others,{kind,exerciseIds:members}])
  }
  return <Sheet title="Superset or circuit" close={()=>requestClose()}>
    <div className="stack">
      <div className="train-segment">
        {(['superset','circuit'] as const).map(type=>
          <button key={type} type="button" aria-pressed={type===kind} onClick={()=>setKind(type)}>
            {type==='superset'?<Link2 size={16}/>:<Layers size={16}/>} {type==='superset'?'Superset':'Circuit'}
          </button>)}
      </div>
      <p>{kind==='superset'?'Choose two exercises to alternate.':'Choose two or more exercises to do in sequence.'} Rest after each round.</p>
      <div className="train-list">{free.map(id=>{
        const checked=selected.includes(id)
        return <label key={id} className="train-check train-line">
          <input type="checkbox" checked={checked} onChange={()=>setSelected(checked?selected.filter(n=>n!==id):[...selected,id])}/>
          {exercises.find(e=>e.id===id)?.name}
        </label>
      })}</div>
      {!adjacent && <small>{lockedOrder?'Choose consecutive exercises in this workout.':'These exercises will move together in routine order.'}</small>}
      {kind==='superset' && members.length>2 && <small>Choose exactly two exercises for a superset.</small>}
      <div className="actions">
        <button type="button" className="button primary" disabled={!ready} onClick={commit}>{editing?'Update ':'Create '}{kind}</button>
        {editing && <button type="button" className="button danger" onClick={()=>apply(ids,others)}>Ungroup</button>}
        <button type="button" className="button" onClick={close}>Cancel</button>
      </div>
    </div>
    {confirmation}
  </Sheet>
}
