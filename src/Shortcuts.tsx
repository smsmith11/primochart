import {useEffect, useRef, useState, type KeyboardEvent} from 'react'
import {Activity, Check, FolderClosed, LayoutGrid, Trophy, Users} from 'lucide-react'
import type {ScreenProps} from './types'

export const shortcuts = [
  ['routines','Routines',FolderClosed], ['cardio','Cardio',Activity],
  ['challenges','Challenges',Trophy], ['friends','Friends',Users]
] as const

export function Shortcuts({tab,go}:Pick<ScreenProps,'tab'|'go'>) {
  const [open,setOpen]=useState(false)
  const root=useRef<HTMLDivElement>(null)
  const toggle=useRef<HTMLButtonElement>(null)
  const panel=useRef<HTMLElement>(null)
  const current=shortcuts.some(([key])=>key===tab)
  useEffect(()=>{
    if (!open) return
    const closeOutside=(e:Event)=>{
      if (!root.current?.contains(e.target as Node)) setOpen(false)
    }
    const escape=(e:globalThis.KeyboardEvent)=>{
      if (e.key!=='Escape') return
      e.preventDefault()
      setOpen(false)
      toggle.current?.focus()
    }
    const desktop=window.matchMedia('(min-width:881px)')
    const close=()=>setOpen(false)
    desktop.addEventListener('change',close)
    window.addEventListener('popstate',close)
    document.addEventListener('keydown',escape)
    document.addEventListener('pointerdown',closeOutside)
    document.addEventListener('focusin',closeOutside)
    return ()=>{
      desktop.removeEventListener('change',close)
      window.removeEventListener('popstate',close)
      document.removeEventListener('keydown',escape)
      document.removeEventListener('pointerdown',closeOutside)
      document.removeEventListener('focusin',closeOutside)
    }
  },[open])
  function move(event:KeyboardEvent<HTMLDivElement>) {
    const delta:Record<string,number>={ArrowDown:2,ArrowUp:-2,ArrowLeft:-1,ArrowRight:1}
    const step=delta[event.key]
    const edge=open && (event.key==='Home' || event.key==='End')
    if ((!step && !edge) || event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) return
    event.preventDefault()
    setOpen(true)
    requestAnimationFrame(()=>{
      const tiles=panel.current?.querySelectorAll('button')
      if (!tiles?.length) return
      if (edge) return tiles[event.key==='Home'?0:tiles.length-1].focus()
      const index=Array.from(tiles).findIndex(tile=>tile===document.activeElement)
      tiles[index<0 ? (step>0 ? 0 : tiles.length-1) : (index+step+tiles.length)%tiles.length].focus()
    })
  }
  return <div className="shortcuts" ref={root} onKeyDown={move}>
    <button type="button" className="shortcuts-toggle" ref={toggle}
      aria-label={(open?'Close':'Open')+' shortcuts menu'} aria-expanded={open}
      aria-description={open ? undefined : shortcuts.map(([,label])=>label).join(', ')}
      data-current={current} aria-controls={open?'shortcuts-panel':undefined} onClick={()=>setOpen(!open)}>
      <span><LayoutGrid size={22} aria-hidden="true"/></span>
    </button>
    {open && <nav id="shortcuts-panel" aria-label="Shortcuts" ref={panel}>
      {shortcuts.map(([key,label,Icon])=><button key={key} type="button" data-shortcut={key}
        aria-current={tab===key?'page':undefined} onClick={()=>{
          setOpen(false)
          if (tab===key) toggle.current?.focus()
          go(key)
        }}>
        <span><Icon size={23} aria-hidden="true"/></span>{label}
        {tab===key && <Check size={17} aria-hidden="true"/>}
      </button>)}
    </nav>}
  </div>
}
