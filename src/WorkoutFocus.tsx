import {useLayoutEffect, useRef, useState} from 'react'
import {createPortal} from 'react-dom'
import {Maximize, Minimize} from 'lucide-react'
import './workoutFocus.css'

function releaseScreen() {
  if (document.fullscreenElement===document.documentElement) {
    void document.exitFullscreen().catch(()=>{})
  }
}

export function WorkoutFocus() {
  const [toolbar,setToolbar]=useState<Element>()
  const session=useRef<{native:boolean}|null>(null)
  const button=useRef<HTMLButtonElement>(null)
  const restoreFocus=useRef(false)
  function close() {
    restoreFocus.current=true
    setToolbar(undefined)
  }
  useLayoutEffect(()=>{
    if (!toolbar && !restoreFocus.current) return
    restoreFocus.current=false
    button.current?.focus({preventScroll:true})
    if (!toolbar) return
    const escape=(event:KeyboardEvent)=>{
      if (event.key==='Escape' && !event.defaultPrevented && !document.querySelector('dialog[open]')) close()
    }
    const changed=()=>{
      if (!session.current?.native || document.fullscreenElement===document.documentElement) return
      session.current.native=false
      if (!document.querySelector('dialog[open]')) close()
    }
    document.addEventListener('keydown',escape)
    document.addEventListener('fullscreenchange',changed)
    return ()=>{
      document.removeEventListener('keydown',escape)
      document.removeEventListener('fullscreenchange',changed)
      if (session.current?.native) releaseScreen()
      session.current=null
    }
  },[toolbar])

  async function enter() {
    const slot=button.current?.closest('.app-shell')?.querySelector('.toolbar-links')
    if (!slot) return
    setToolbar(slot)
    const request={native:false}
    session.current=request
    // The reduced layout also works in installed apps and browsers without native fullscreen.
    if (!document.fullscreenEnabled || document.fullscreenElement) return
    try {
      await document.documentElement.requestFullscreen()
      // A route change or quick exit may have happened before the request settled.
      if (session.current===request) request.native=true
      else if (!session.current) releaseScreen()
    } catch { /* Keep the in-app layout if the browser declines. */ }
  }

  // Keep Exit within reach above a long workout, beside the existing save indicator.
  return toolbar ? createPortal(
    <button ref={button} type="button" className="button workout-focus-exit" onClick={close}>
      <Minimize aria-hidden="true"/>Exit full screen
    </button>,toolbar
  ) : <button ref={button} type="button" className="button workout-focus-enter" onClick={enter}
    aria-label="Enter full screen" title="Enter full screen">
    <Maximize aria-hidden="true"/><span>Full screen</span>
  </button>
}
