import {useRef, useState} from 'react'
import {Copy, Download, Share} from 'lucide-react'
import {Sheet} from './TrainingControls'
import {download} from './download'
import {shareTrainingText} from './shareTrainingText'
import type {Log} from './types'
import './shareTraining.css'

type Props = {kind:'workout'|'routine', item:Log, state:Log, disabled?:boolean}

export function ShareTraining({kind,item,state,disabled}:Props) {
  const [preview,setPreview]=useState<{basic:string,full:string}>()
  if (kind==='routine' && !item.exerciseIds.length) return null
  return <>
    <button type="button" disabled={disabled} aria-haspopup="dialog" onClick={()=>{
      // Freeze the preview so edits from another device can't change the
      // names or values between inspecting the text and handing it off.
      setPreview({basic:shareTrainingText(kind,item,state,false),full:shareTrainingText(kind,item,state,true)})
    }}><Share aria-hidden="true"/>Share {kind}</button>
    {preview && <SharePreview kind={kind} {...preview} close={()=>setPreview(undefined)}/>}
  </>
}

function SharePreview({kind,basic,full,close}:{kind:Props['kind'],basic:string,full:string,close:()=>void}) {
  const [loads,setLoads]=useState(false)
  const [busy,setBusy]=useState(false)
  const [status,setStatus]=useState('')
  const area=useRef<HTMLTextAreaElement>(null)
  const text=loads?full:basic
  const native=typeof navigator.share==='function'
  async function send(action:'share'|'copy') {
    setBusy(true)
    setStatus('')
    try {
      if (action==='share') await navigator.share({text})
      else {
        await navigator.clipboard.writeText(text)
        setStatus('Text copied.')
      }
    } catch (error) {
      if (action==='copy') {
        area.current?.focus()
        area.current?.select()
        setStatus('Use Copy on the selected text or download the file.')
      } else if ((error as Error).name!=='AbortError') {
        setStatus('Sharing is unavailable. Copy the text or download the file.')
      }
    } finally {setBusy(false)}
  }
  return <Sheet title={'Share '+kind} close={close}>
    <div className="stack share-training">
      <p>Review the names and numbers below. Only this text is shared. Notes, dates, heart rate and photos stay private.</p>
      {basic!==full && <label className="check">
        <input type="checkbox" disabled={busy} checked={loads}
          onChange={event=>{setLoads(event.target.checked);setStatus('')}}/>
        Include exercise weights
      </label>}
      <textarea ref={area} aria-label="Share preview" readOnly value={text} rows={8}/>
      <div className="actions">
        {native && <button type="button" className="button primary" disabled={busy} onClick={()=>send('share')}>
          <Share aria-hidden="true"/>Share…
        </button>}
        <button type="button" className={'button'+(native?'':' primary')} disabled={busy} onClick={()=>send('copy')}>
          <Copy aria-hidden="true"/>Copy text
        </button>
        <button type="button" className="button" disabled={busy}
          onClick={()=>download('LiftFolio-'+kind+'.txt',text,'text/plain;charset=utf-8')}>
          <Download aria-hidden="true"/>Download text
        </button>
      </div>
      {status && <p role="status" className="muted">{status}</p>}
      <button type="button" className="text-link" onClick={close}>Back to actions</button>
    </div>
  </Sheet>
}
