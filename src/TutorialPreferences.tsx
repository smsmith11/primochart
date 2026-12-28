import {useContext, useState} from 'react'
import {ArrowRight, BookOpen, ChevronRight, Lightbulb, Megaphone, RotateCcw, Search, SlidersHorizontal} from 'lucide-react'
import {Modal} from './Help'
import {GuidanceContext} from './FeatureTip'
import type {Preferences} from './guidance'
import {miniTabs} from './miniTutorials'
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
        <section><BookOpen aria-hidden="true"/><div><h3>{miniTabs.length} mini tutorials</h3>
          <p>Six new guides cover workout tools, planning, training insights, personal goals, body measurements and customizing Home. Try them with sample data.</p></div></section>
        <section><Search aria-hidden="true"/><div><h3>Search Help &amp; Tutorials</h3>
          <p>Try “warm-ups” or “schedule” to find guides, tips and answers in one place.</p></div></section>
        <section><Lightbulb aria-hidden="true"/><div><h3>New tips between workouts</h3>
          <p>Learn how to copy previous sets, edit a group of sets or share an activity with selected friends. Tips stay hidden while you have a workout draft.</p></div></section>
      </div>
      <button className="button primary" type="button" onClick={() => {setOpen(false);guidance.openHelp()}}>
        Explore tutorials<ArrowRight size={17}/>
      </button>
      <div className="guidance-archive">
        <details><summary>Earlier updates</summary>
          <p><strong>Training insights.</strong> Open Progress to compare weekly or monthly totals, review exercise trends and see how often you train each group. Turn on progression ideas for optional suggestions.</p>
          <p><strong>Guides and tips.</strong> Skip a three-step guide to save your place or replay it later. In Settings, open Tutorial preferences to control suggestions, tips and updates or reset your progress.</p>
        </details>
        <details><summary>Version 2.0 · Earlier features</summary><p>Private workout sync, editable history, workout and rest timers, routine folders, and progress reports.</p></details>
      </div>
    </Modal>}
  </>
}
