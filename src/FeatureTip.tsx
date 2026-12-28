import {createContext, useContext, useEffect, useId, useRef, useState} from 'react'
import {Lightbulb} from 'lucide-react'
import {featureTips, type Feature, type guidanceStore, type Preferences} from './guidance'

type Guidance = {
  store:ReturnType<typeof guidanceStore>
  preferences:Preferences
  tipsEnabled:boolean
  highlight:boolean
  announce:boolean
  acknowledge:()=>void
  setOption:(key:keyof Preferences, value:boolean)=>boolean
  reset:()=>boolean
  openHelp:()=>void
}

export const GuidanceContext = createContext<Guidance | null>(null)

export function FeatureTip({topic}:{topic:Feature}) {
  const guidance = useContext(GuidanceContext)
  if (!guidance?.tipsEnabled) return null
  return <InlineTip key={topic} topic={topic} store={guidance.store}/>
}

function InlineTip({topic,store}:{topic:Feature,store:Guidance['store']}) {
  const [visible,setVisible] = useState(() => store.shouldShow(topic))
  const note = useRef<HTMLDivElement>(null)
  const description = useId()
  const {title,text} = featureTips[topic]
  useEffect(() => {
    if (!visible || !note.current) return
    // An offscreen chart or a hidden sheet is not a first encounter.
    if (!('IntersectionObserver' in window)) { store.seen(topic); return }
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.intersectionRatio >= .5)) {
        store.seen(topic)
        observer.disconnect()
      }
    }, {threshold:.5})
    observer.observe(note.current)
    return () => observer.disconnect()
  }, [visible,store,topic])

  if (!visible) return null
  return <div ref={note} className="feature-tip" role="note" aria-label={title+' tip'}>
    <Lightbulb size={17} aria-hidden="true"/>
    <div><span id={description}>{text}</span>
      <button type="button" aria-describedby={description} onClick={() => {store.seen(topic,true); setVisible(false)}}>Don’t show again</button>
    </div>
  </div>
}
