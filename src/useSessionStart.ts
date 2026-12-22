import {useLayoutEffect, useRef, useState} from 'react'
import {repeatDraft, repeatPlan} from './repeatWorkout'
import type {Log, ScreenProps} from './types'

// Home shortcuts and the management sheet use the same draft safeguards.
export function useSessionStart({state,go,save,notify}:ScreenProps) {
  const [busy,setBusy]=useState(false)
  const [pending,setPending]=useState<{id:string,draft:Log,copy:boolean}>()
  const mounted=useRef(false)
  useLayoutEffect(()=>{
    mounted.current=true
    return ()=>{ mounted.current=false }
  },[])
  const draft=state.draft
  async function launch(next:Log) {
    if (busy) return
    setBusy(true)
    try {
      if (next!==draft) await save({...state,draft:next}, draft && next.id!==draft.id ? 'Before repeating workout' : undefined)
      if (mounted.current) go('workout')
    } finally { setBusy(false) }
  }
  async function repeat(item:Log,copy=false) {
    if (!item.entries) return go('cardio',item.activityId)
    const {ids,cardioIds}=repeatPlan(state,item)
    if (!ids.length && cardioIds.length===1) return go('cardio',cardioIds[0])
    if (!ids.length && !cardioIds.length) return notify('Restore an exercise before repeating this workout.')
    if (draft) return setPending({id:item.id,draft,copy})
    await launch(repeatDraft(state,item,copy))
  }
  async function replace() {
    const workout=state.workouts.find(item=>item.id===pending?.id)
    if (!pending || !workout || JSON.stringify(draft)!==JSON.stringify(pending.draft)) {
      throw new Error('Your workout changed. Cancel and choose it again.')
    }
    await launch(repeatDraft(state,workout,pending.copy))
  }
  return {busy,pending,launch,repeat,replace,cancelRepeat:()=>setPending(undefined)}
}
