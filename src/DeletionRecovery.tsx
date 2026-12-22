import {useEffect, useState} from 'react'
import {Undo2, X} from 'lucide-react'
import {restoreDeletion, type DeletionUndo} from './deletionUndo'
import type {ScreenProps} from './types'

type Props = Pick<ScreenProps, 'save' | 'state' | 'notify' | 'tab' | 'id'> & {
  undo: DeletionUndo, dismiss: () => void, notice: boolean
}

export function DeletionRecovery({undo,dismiss,state,save,notify,tab,id,notice}:Props) {
  const [recent,setRecent] = useState(true)
  const [busy,setBusy] = useState(false)
  const [error,setError] = useState('')
  const [focused,setFocused] = useState(false)
  useEffect(()=>{
    if (!recent || focused || busy || notice || error) return
    const timer=window.setTimeout(()=>setRecent(false),15000)
    return ()=>window.clearTimeout(timer)
  },[recent,focused,busy,notice,error])

  async function restore() {
    if (busy) return
    setBusy(true)
    try {
      const next=restoreDeletion(state,undo)
      await save(next,'Before undoing a deletion')
      dismiss()
      notify(undo.label + ' restored.')
    } catch (problem) {
      setError((problem as Error).message)
      setBusy(false)
    }
  }
  // Leave Undo available on the corresponding list after the toast fades.
  const onList = !id && tab === (undo.kind==='routine' ? 'routines' : 'history')
  if (notice || (!recent && !onList)) return null
  return <div className={'delete-recovery '+(recent?'toast':'recovery-inline')} onFocus={()=>setFocused(true)}
    onBlur={event=>{ if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false) }}>
    <span role={error?'alert':'status'}>{error || (undo.label + ' deleted.')}</span>
    <button type="button" disabled={busy} onClick={restore}><Undo2 size={17}/>{busy?'Restoring…':'Undo'}</button>
    <button type="button" disabled={busy} aria-label="Dismiss deletion recovery" onClick={dismiss}><X size={18}/></button>
  </div>
}
