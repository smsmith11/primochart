import {useState} from 'react'
import {ArrowDownRight, Plus, Timer} from 'lucide-react'
import {formatDuration} from '../domain.js'
import {Sheet} from './TrainingControls'
import {blockName, roundStatus, targetSummary, type RoutineBlock} from './routinePlan'
import type {Log} from './types'

export function RoundControl({block,entries,exercises,focus,add}:{
  block:RoutineBlock,entries:Log[],exercises:Log[],focus:(id:string)=>void,add:()=>void
}) {
  const {next,rounds,completed}=roundStatus(block,entries)
  const name=next && exercises.find(e=>e.id===next.entry.exerciseId)?.name
  return <div className="round-control">
    <div><strong>{blockName(block)} · {completed} of {rounds} rounds complete</strong>
      {next && <small>Alternate exercises, then rest after each round.</small>}
    </div>
    {next && <button type="button" className="text-link" onClick={()=>focus(next.effort.id)}>
      <ArrowDownRight size={16}/>Next · {name} · Round {next.index+1}
    </button>}
    <button className="text-link" type="button" onClick={add}><Plus size={16}/>Add round</button>
  </div>
}

export function SessionTarget({entry,exercise,block,rest,defaultRest,autoRest,patch}:{
  entry:Log,exercise:Log,block?:RoutineBlock,rest:number,defaultRest:number,autoRest:boolean,
  patch:(entry:Log,change?:{exerciseRest?:number|null,restSeconds?:number})=>void
}) {
  const [edit,setEdit]=useState<string>()
  const [remember,setRemember]=useState(false)
  const target=entry.target
  const label=targetSummary({...target,restSeconds:undefined},exercise)
  const seconds=Number(edit)
  const valid=Number.isInteger(seconds) && seconds>=5 && seconds<=3600
  return <div className="session-target">
    <span>{[block && blockName(block)+' '+(block.exerciseIds.indexOf(entry.exerciseId)+1)+'/'+block.exerciseIds.length,
      label && 'Target '+label].filter(Boolean).join(' · ')}</span>
    {!autoRest && <button className="text-link" aria-label={'Start rest for '+exercise.name}
      onClick={()=>patch(entry,{restSeconds:rest})}>Start rest</button>}
    <button className="text-link" onClick={()=>{setRemember(false);setEdit(String(rest))}} aria-label={'Edit rest for '+exercise.name}>
      <Timer size={15}/>Rest {formatDuration(rest)}
    </button>
    {edit!==undefined && <Sheet title={'Rest for '+exercise.name} close={()=>setEdit(undefined)}>
      <form className="stack" onSubmit={event=>{
        event.preventDefault()
        if (!valid) return
        patch({...entry,restSeconds:seconds},remember ? {exerciseRest:seconds} : undefined)
        setEdit(undefined)
      }}>
        <label>Rest (sec)<input type="number" required min="5" max="3600" inputMode="numeric" value={edit}
          onChange={e=>setEdit(e.target.value)}/></label>
        <label className="check"><input type="checkbox" checked={remember} onChange={e=>setRemember(e.target.checked)}/>
          Remember for this exercise</label>
        <small>{remember ? 'Future workouts will use this time unless a routine specifies another.' : 'Applies to this workout only.'}
          {autoRest && block && ' Automatic rest starts after the final exercise in each round.'}</small>
        {entry.restSeconds!=null && <button type="button" className="text-link" onClick={()=>{
          const next={...entry}
          delete next.restSeconds
          patch(next)
          setEdit(undefined)
        }}>Use {target?.restSeconds ? 'routine' : exercise.restSeconds ? 'saved' : 'default'} rest ({formatDuration(target?.restSeconds ?? exercise.restSeconds ?? defaultRest)})</button>}
        {exercise.restSeconds!=null && <button type="button" className="text-link" onClick={()=>{
          const next={...entry}
          delete next.restSeconds
          patch(next,{exerciseRest:null})
          setEdit(undefined)
        }}>Forget saved rest for this exercise</button>}
        <div className="actions"><button type="submit" disabled={!valid} className="button primary">Apply rest</button>
          <button type="button" className="button" onClick={()=>setEdit(undefined)}>Cancel</button></div>
      </form>
    </Sheet>}
  </div>
}
