import {useContext, useState} from 'react'
import {ArrowRight, BookOpen, ChartSpline, ChevronRight, Lightbulb, Megaphone, RotateCcw, SlidersHorizontal} from 'lucide-react'
import {Modal} from './Help'
import {GuidanceContext} from './FeatureTip'
import type {Preferences} from './guidance'
import './guidance.css'

const options = [
  ['suggestions','Show tutorial suggestions','Offer a three-step guide when you visit a new page.'],
  ['tips','Show contextual tips','Show a short explanation the first time you use a feature.'],
  ['updates','Show feature updates','Highlight new features on Home and in Settings.']
] as const

export function TutorialPreferences() {
  const guidance = useContext(GuidanceContext)!
  const [open,setOpen] = useState(false)
  const [confirm,setConfirm] = useState(false)
  const [message,setMessage] = useState('')
  function toggle(key:keyof Preferences, on:boolean) {
    const saved = guidance.setOption(key, on)
    setMessage(saved ? '' : 'This browser could only apply the change for this session.')
  }
  function reset() {
    const saved = guidance.reset()
    setConfirm(false)
    setMessage(saved ? 'Tutorial progress reset. Your preferences are unchanged.' :
      'Progress reset for this session. This browser couldn’t clear every saved tutorial.')
  }
  return <>
    <button className="list-link" type="button" aria-label="Tutorial preferences" aria-haspopup="dialog"
      onClick={() => {setOpen(true);setConfirm(false);setMessage('')}}>
      <SlidersHorizontal size={20}/>
      <span>Tutorial preferences{guidance.highlight && <b className="guidance-new">New</b>}
        <small>Suggestions, tips and feature updates</small></span>
      <ChevronRight size={18}/>
    </button>
    {open && <Modal title="Tutorial preferences" close={() => setOpen(false)}>
      <div className="guidance-options">
        {options.map(([key,title,detail]) => <label key={key}>
          <span><strong>{title}</strong><small id={'option-'+key}>{detail}</small></span>
          <input type="checkbox" aria-label={title} aria-describedby={'option-'+key}
            checked={guidance.preferences[key]} onChange={event => toggle(key,event.target.checked)}/>
        </label>)}
      </div>
      <p className="guidance-description">These choices apply to your account in this browser. Help &amp; Tutorials is always available.</p>
      {confirm ? <section className="guidance-confirm" aria-label="Confirm tutorial reset">
        <h3>Reset tutorial progress?</h3>
        <p>Clear the welcome tour, mini tutorial progress and dismissed tips in this browser. Your preferences, workouts and routines will stay the same.</p>
        <div className="actions">
          <button className="button" type="button" autoFocus onClick={() => setConfirm(false)}>Cancel</button>
          <button className="button primary" type="button" onClick={reset}>Reset progress</button>
        </div>
      </section> :
        <button className="text-link guidance-reset" type="button"
          onClick={() => {setConfirm(true);setMessage('')}}><RotateCcw size={16}/>Reset tutorial progress</button>}
      {message && <p role="status" className="guidance-description">{message}</p>}
    </Modal>}
  </>
}

const newsTitle = 'What’s new in LiftFolio'
export function WhatsNew({home=false}:{home?:boolean}) {
  const guidance = useContext(GuidanceContext)!
  const [open,setOpen] = useState(false)
  if (home && !open && !guidance.announce) return null
  function show() {
    guidance.acknowledge()
    setOpen(true)
  }
  return <>
    <button type="button" className={home ? 'guidance-news' : 'list-link'}
      aria-label={newsTitle} aria-haspopup="dialog" onClick={show}>
      <Megaphone size={home ? 15 : 20}/>
      {home ? 'What’s new' : <span>What’s new</span>}
      {!home && <ChevronRight size={18}/>}
    </button>
    {open && <Modal title={newsTitle} close={() => setOpen(false)}>
      <div className="guidance-release">
        <section><ChartSpline/><div><h3>Training insights</h3>
          <p>Open Progress for weekly and monthly summaries, exercise trends and training frequency by group. Turn on progression ideas if you want suggestions.</p></div></section>
        <section><Lightbulb/><div><h3>Tips when you need them</h3>
          <p>Switch the Home calendar to Year or open Repeat Workout to see a tip the first time you use it. Tips stay out of active workouts.</p></div></section>
        <section><BookOpen/><div><h3>Eight mini tutorials</h3>
          <p>Explore a feature in three steps with sample data. Skip to save your place or replay a guide whenever you need it.</p></div></section>
        <section><SlidersHorizontal/><div><h3>Choose what you see</h3>
          <p>In Settings, open Tutorial preferences to turn suggestions, tips and updates on or off, or reset your progress.</p></div></section>
      </div>
      <button className="button primary" type="button" onClick={() => {setOpen(false);guidance.openHelp()}}>
        Explore tutorials<ArrowRight size={17}/>
      </button>
      <details><summary>Version 2.0 · Earlier features</summary><p>Private workout sync, editable history, workout and rest timers, routine folders, and progress reports.</p></details>
    </Modal>}
  </>
}
