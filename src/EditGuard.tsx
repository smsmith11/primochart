import {useLayoutEffect, useRef, useState} from 'react'
import {Confirm} from './TrainingControls'
import type {ScreenProps} from './types'

type GuardOptions = {
  dirty:boolean
  busy:boolean
  close:()=>void
  guardNavigation:ScreenProps['guardNavigation']
  paused?:boolean
}

// Cancel is explicit. Closing the sheet, swiping Back or starting a different
// action should give the user a chance to keep their unsaved form instead.
export function useEditGuard({dirty,busy,close,guardNavigation,paused}:GuardOptions) {
  const [pending,setPending]=useState<()=>void>()
  // A nested editor needs its own ref so a parent rerender cannot replace
  // the active editor's Back handler while the parent is paused.
  const childNavigation=useRef<NonNullable<ScreenProps['guardNavigation']>['current']>(null)
  function requestClose(action:()=>void=close) {
    if (busy || pending || paused) return
    if (dirty) setPending(()=>action)
    else action()
  }
  useLayoutEffect(()=>{
    if (!dirty && !busy && !paused) return
    // Back dismisses the editor first. A nested dialog owns its own controls.
    const guard=(leave:()=>void)=>paused ? childNavigation.current?.(leave) : requestClose()
    if (guardNavigation) guardNavigation.current=guard
    function warn(e:BeforeUnloadEvent) {
      e.preventDefault()
      e.returnValue=true
    }
    if (dirty || busy) window.addEventListener('beforeunload',warn)
    return ()=>{
      window.removeEventListener('beforeunload',warn)
      if (guardNavigation?.current===guard) guardNavigation.current=null
    }
  })
  const confirmation=pending && <Confirm title="Discard changes?" action="Discard changes"
    cancelLabel="Keep editing" close={()=>setPending(undefined)} accept={pending}>
    <p>Your changes in this editor haven’t been saved.</p>
  </Confirm>
  return {requestClose,confirmation,childNavigation}
}
