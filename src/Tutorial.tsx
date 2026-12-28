import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  Activity, ArrowRight, BookOpen, CalendarDays, ChartNoAxesCombined, Check,
  ChevronLeft, ChevronRight, CircleHelp, Clock, Compass, Dumbbell, FolderClosed, History, Play, Plus,
  Repeat2, RotateCcw, Search, Trophy, Users, X
} from 'lucide-react'
import { Help, Modal, helpArticles } from './Help'
import { MiniDirectory, miniEntry } from './MiniGuides'
import { isMiniTab, miniTabs, miniTutorials, readMiniProgress, type MiniTab, type MiniStatus, type MiniProgress } from './miniTutorials'
import { featureTips, guidanceStore, type Preferences } from './guidance'
import { useVisitState } from './visit'
import { helpMatcher } from './helpSearch'
import type { ScreenProps, Tab } from './types'
import './tutorial.css'

const MiniExamples = lazy(() => import('./MiniExamples'))

// The tour and the individual page tips use the same destinations and copy.
const topics = [
  { tab:'home', icon:CalendarDays, title:'Your training calendar', target:'.home-calendar',
    copy:'Pick a date here or in Progress. Use Customize Home to move or hide cards, including this calendar.' },
  { tab:'home', icon:Repeat2, title:'Repeat a workout', target:'.training-hero',
    copy:'Start today’s scheduled routine here. Repeat Workout lets you choose a past session and copy its sets, or start a saved routine.' },
  { tab:'exercises', icon:Dumbbell, title:'Your exercise library', target:'.train-filter',
    copy:'Filter by group, star your favorites or choose a custom order. Duplicate an exercise to track a variation separately.' },
  { tab:'history', icon:History, title:'Past workouts', target:'.home-calendar, .report-line > button:has(.lucide-calendar-days)[aria-pressed=false]',
    copy:'Pick a date to filter your sessions. Search by name or notes and use the pencil to correct a set.' },
  { tab:'progress', icon:ChartNoAxesCombined, title:'Goals and records', target:'.weekly-goals',
    copy:'The rings follow your selected week. Check your personal records, set a longer goal or open Training insights to compare months.' },
  { tab:'challenges', icon:Trophy, title:'Challenges', target:'.challenges > .card, .friend-setup',
    copy:'Create an optional social profile and add friends to invite them to a challenge. Play once or repeat weekly or monthly. Check the bell for updates.' },
  { tab:'routines', icon:FolderClosed, title:'Saved routines', target:'.training > .card',
    copy:'Add targets and group exercises into supersets. Choose Schedule routine to put a training day on your calendar.' },
  { tab:'cardio', icon:Activity, title:'Cardio', target:'.training > .card',
    copy:'Save a preset to start your usual activity faster. Use Heart rate zones to import Apple Health readings for a session.' },
  { tab:'friends', icon:Users, title:'Friends', target:'.friends-page > section:not(.friend-profile), .friend-setup',
    copy:'Find a friend by exact username. Share activity sends a summary only to the friends you choose. Your workout log stays private.' },
  { tab:'workout', icon:Plus, title:'Workout shortcuts', target:'.training > .card, .training-hero',
    copy:'Once you open a workout, tap the Rest time at the top to change the countdown. The LiftFolio logo takes you Home while your timers keep running.' }
] as const

const tour = topics.slice(0, 6)
type Popup = { mode:'welcome'|'complete', tab:Tab } | { mode:'tour'|'tip', tab:Tab, step:number }
  | { mode:'mini', tab:Tab, guide:MiniTab, step:number }
type Options = Pick<ScreenProps,'tab'|'go'|'back'> & {
  uid:string, firstSetup:boolean, hasDraft:boolean, homeCalendar:boolean, home:()=>void
}

function readStep(key:string) {
  try {
    const value = Number(localStorage.getItem(key) ?? -1)
    if (Number.isInteger(value) && value >= 0 && value <= tour.length) return value
  } catch { /* Tour progress is optional when browser storage is unavailable. */ }
  return -1
}

export function useTutorial({ uid, tab, go, back, home, firstSetup, hasDraft, homeCalendar }:Options) {
  // Workspace is keyed by account. Avoid syncing hints or visit history to the training log.
  const [store] = useState(() => guidanceStore(uid))
  const {tourKey:key, miniPrefix:prefix} = store
  const [preferences, setPreferences] = useState(() => store.preferences())
  const [unread,setUnread] = useState(() => store.unread())
  const [progress, setProgress] = useState(() => readStep(key))
  const [minis, setMinis] = useState(() => readMiniProgress(prefix))
  const [completed, setCompleted] = useState<MiniTab>()
  const [quickTips, setQuickTips] = useState(false)
  const [popup, setPopup] = useState<Popup | null>(firstSetup && preferences.suggestions ? {mode:'welcome', tab:'home'} : null)
  const tip = topics.findIndex(topic => topic.tab === tab)
  const active = popup?.tab === tab
  const mini = active && popup.mode === 'mini' ? popup : null
  useEffect(() => { setCompleted(undefined) }, [tab])
  // Browser navigation, a blocked route change or a remote workout update
  // must not leave a tip attached to the wrong screen.
  useEffect(() => {
    if (!popup) return
    if (!active) { setPopup(null); return }
    function leave() { setPopup(null) }
    window.addEventListener('popstate', leave)
    return () => window.removeEventListener('popstate', leave)
  }, [popup, active])

  function remember(step:number) {
    setProgress(step)
    try { localStorage.setItem(key, String(step)) } catch { /* Resume in memory. */ }
  }
  function dismiss() {
    setPopup(null)
    requestAnimationFrame(() => {
      if (mini?.tab==='help') {
        const tile=document.querySelector<HTMLElement>('[data-guide="'+mini.guide+'"]')
        tile?.focus({preventScroll:true})
        tile?.scrollIntoView({block:'nearest'})
      } else document.querySelector<HTMLElement>('[data-tutorial-tip]')?.focus({preventScroll:true})
    })
  }
  function showDirectory(quick:boolean) {
    setQuickTips(quick)
    setPopup(null)
    go('help')
  }
  function openHelp() { showDirectory(false) }
  function reset() {
    setProgress(-1)
    setMinis({})
    setCompleted(undefined)
    return store.reset(miniTabs)
  }
  function setOption(option:keyof Preferences, on:boolean) {
    setPreferences(current => ({...current, [option]:on}))
    return store.setOption(option,on)
  }
  function updateMini(name:MiniTab, changes:MiniStatus) {
    const status = {...minis[name], ...changes}
    setMinis({...minis, [name]:status})
    try { localStorage.setItem(prefix + name, JSON.stringify(status)) } catch { /* Resume in memory. */ }
  }
  function openMini(name:MiniTab, step = minis[name]?.step ?? 0) {
    const destination = isMiniTab(name) ? name : 'help'
    if (tab !== destination) go(destination)
    setCompleted(undefined)
    updateMini(name, {step})
    setPopup({mode:'mini', tab:destination, guide:name, step})
  }
  function hidePrompt() {
    if (!isMiniTab(tab)) return
    if (completed === tab) setCompleted(undefined)
    else updateMini(tab, {muted:true})
    dismiss()
  }
  function welcome() {
    if (tab !== 'home') go('home')
    setPopup({mode:'welcome', tab:'home'})
  }
  function open(step:number, mode:'tip'|'tour') {
    const target = topics[step].tab
    // Opening the workout editor with no draft would create a real workout.
    // Show its Home shortcuts instead. A page tip never navigates away.
    const destination = target === 'workout' && !hasDraft && tab !== 'workout' ? 'home' : target
    if (tab !== destination) go(destination, undefined, popup?.mode === 'tour')
    if (mode === 'tour') remember(step)
    setPopup({mode, step, tab:destination})
  }
  function next() {
    if (mini) {
      if (mini.step + 1 < miniTutorials[mini.guide].steps.length) openMini(mini.guide, mini.step + 1)
      else {
        updateMini(mini.guide, {step:undefined, done:true})
        setCompleted(mini.guide)
        dismiss()
      }
      return
    }
    if (popup?.mode !== 'tour') return
    if (popup.step + 1 < tour.length) open(popup.step + 1, 'tour')
    else {
      remember(tour.length)
      setPopup({mode:'complete', tab})
    }
  }
  function previous() {
    if (mini) {
      if (mini.step === 0) {
        if (mini.tab==='help') dismiss()
        else openHelp()
      } else openMini(mini.guide, mini.step - 1)
      return
    }
    if (popup?.mode !== 'tour') return
    if (popup.step === 0) welcome()
    else open(popup.step - 1, 'tour')
  }

  const highlight = preferences.updates && unread && !hasDraft && !active
  return {
    active, openHelp, welcome, dismiss,
    guidance: {
      store, preferences, setOption, reset, openHelp, highlight,
      tipsEnabled:preferences.tips && !hasDraft && !active,
      announce:highlight && !firstSetup,
      acknowledge:() => {store.readRelease(); setUnread(false)}
    },
    entry: !active && isMiniTab(tab) ?
      miniEntry(tab, minis[tab] ?? {}, completed === tab, () => openMini(tab), hidePrompt, openHelp, preferences.suggestions && !hasDraft) : undefined,
    // Keep the underlying screen mounted, including the user's filters, form
    // edits and live trackers. No account data or save callbacks reach the examples.
    sample: mini && <div className="mini-sample" inert>
      <h1>{miniTutorials[mini.guide].label}</h1>
      <Suspense fallback={<p>Loading example…</p>}>
        <MiniExamples tab={mini.guide} step={mini.step}/>
      </Suspense>
    </div>,
    showTip: tip < 0 ? undefined : () => open(tip, 'tip'),
    page: <TutorialPage progress={progress} back={back} start={step => open(step, 'tour')}
      quick={quickTips} toggle={() => setQuickTips(!quickTips)}
      minis={minis} openMini={openMini}
      showTopic={step => open(step, 'tip')} settings={() => go('settings')} home={home}/>,
    overlay: active && <TutorialDialog popup={popup} homeCalendar={homeCalendar} close={dismiss} openTopics={() => showDirectory(true)}
      start={() => open(0, 'tour')} next={next} previous={previous} home={() => { setPopup(null); home() }}/>
  }
}

function TutorialPage({progress, back, start, showTopic, settings, home, quick, toggle, minis, openMini}:{
  quick:boolean, toggle:()=>void, minis:MiniProgress, openMini:(name:MiniTab)=>void,
  progress:number, back:()=>void, start:(step:number)=>void, showTopic:(step:number)=>void,
  settings:()=>void, home:()=>void
}) {
  const [help, setHelp] = useState(false)
  const [query,setQuery] = useVisitState<string>('tutorialSearch','')
  const input = useRef<HTMLInputElement>(null)
  const searching = !!query.trim()
  const matches = helpMatcher(query)
  const guides = searching ? miniTabs.filter(name=>{
    const guide=miniTutorials[name]
    return matches([guide.label,guide.blurb,...guide.steps.flat()].join(' '))
  }) : undefined
  const articles = searching ? helpArticles.filter(article=>matches(article.text)) : []
  const tips = Object.values(featureTips).filter(tip=>!searching || matches(tip.title+' '+tip.text))
  const destinations=topics.map((item,step)=>({...item,step}))
    .filter(item=>!searching || matches(item.title+' '+item.copy))
  const showWelcome = !searching || matches('Welcome tour Show me around Start over Resume Replay')
  const support = searching && matches('Help and feedback support report an issue suggest a feature install LiftFolio add to Home Screen iPhone Safari Mac Dock')
  const count = (guides?.length ?? 0)+articles.length+tips.length+destinations.length+Number(showWelcome)+Number(support)
  function clear() {
    setQuery('')
    input.current?.focus()
  }
  function switchDirectory() { setQuery(''); toggle() }
  const finished = progress === tour.length
  const paused = progress >= 0 && !finished
  const Icon = finished ? RotateCcw : Play
  return <div className="stack tutorial-page">
    <div className="page-title">
      <button className="icon-button" onClick={back} aria-label="Back"><ChevronLeft size={22}/></button>
      <h1>Help &amp; Tutorials</h1>
      {quick ? <button className="page-tip" onClick={switchDirectory} aria-label="Mini tutorials"><BookOpen size={16}/>Guides</button>
        : <button className="page-tip" onClick={switchDirectory} aria-label="Quick tips and welcome tour">
          <CircleHelp size={16}/><span className="mini-wide">Quick tips</span><span className="mini-small">Tips</span>
        </button>}
    </div>
    <div className="input-icon help-search">
      <Search size={18} aria-hidden="true"/>
      <input ref={input} type="search" aria-label="Search Help & Tutorials" placeholder="Search guides, tips and help"
        value={query} onChange={e=>setQuery(e.target.value)} autoComplete="off" maxLength={120}
        onKeyDown={event=>{if (event.key==='Escape' && query) {event.preventDefault();clear()}}}/>
      {query && <button className="icon-button" aria-label="Clear search" onClick={clear}><X size={18}/></button>}
    </div>
    <div role="status" className="help-result-count">{searching && (count ?
      count+(count===1?' result':' results') : 'No matches. Try “warm-up”, “calendar” or “backup”.')}</div>
    {(searching ? !!guides?.length : !quick) && <MiniDirectory progress={minis} open={openMini} results={guides}/>}
    {(quick || searching) && <>
      {showWelcome && <section className="card tutorial-start">
        <div className="row"><h2>Show me around</h2><Compass size={23} aria-hidden="true"/></div>
        <p>{paused ? 'You left off at “' + topics[progress].title + '.”' : 'See the highlights in about 30 seconds.'}</p>
        <div className="actions">
          <button className="button primary" onClick={() => start(paused ? progress : 0)}>
            <Icon size={15}/>{finished ? 'Replay tour' : paused ? 'Resume tour' : 'Start tour'}
          </button>
          {paused && <button className="text-link" onClick={() => start(0)}>Start over</button>}
        </div>
      </section>}
      {destinations.length>0 && <section aria-label="Browse topics">
        <h2>Browse topics</h2>
        <div className="tutorial-topics">
          {destinations.map(({icon:Icon, title, step}) => <button key={title} onClick={() => showTopic(step)}>
            <span><Icon size={17}/></span>{title}<ChevronRight size={16}/>
          </button>)}
        </div>
      </section>}
      {tips.length>0 && <section aria-label="Feature tips" className="help-answers">
        <h2>Feature tips</h2>
        {tips.map(tip=><details key={tip.title}><summary>{tip.title}</summary><p>{tip.text}</p></details>)}
      </section>}
      {articles.length>0 && <section aria-label="Help articles" className="help-answers">
        <h2>Help articles</h2>
        {articles.map(article=><details key={article.title}><summary>{article.title}</summary>{article.body}</details>)}
      </section>}
    </>}
    {support && <p className="muted">Open Help and feedback for installation instructions and support.</p>}
    <button className="list-link" onClick={() => setHelp(true)} aria-haspopup="dialog">
      <span className="link-info"><BookOpen/>Help and feedback</span><ChevronRight size={18}/>
    </button>
    <div className="row">
      <button className="text-link" onClick={settings}><ChevronLeft size={15}/>Settings</button>
      <button className="text-link muted" onClick={home}>Back to Home</button>
    </div>
    {help && <Modal title="Help and feedback" close={() => setHelp(false)}><Help/></Modal>}
  </div>
}

function WelcomeArt() {
  return <svg className="tutorial-art" viewBox="0 0 240 114" aria-hidden="true">
    <defs><linearGradient id="tour-art" x1="0" y1="0" x2=".82" y2="1">
      <stop stopColor="#548fff"/><stop offset="1" stopColor="#124bd7"/>
    </linearGradient></defs>
    <ellipse cx="120" cy="58" rx="93" ry="48" fill="var(--tint)"/>
    <path d="M29 74 Q58 17 130 23 T219 53" stroke="var(--brand)" strokeDasharray="2 6" strokeLinecap="round" strokeWidth="1.6" opacity=".6" fill="none"/>
    <g fill="var(--brand)" opacity=".38">
      <rect x="134" y="66" width="10" height="19" rx="3"/><rect x="151" y="53" width="10" height="32" rx="3"/><rect x="168" y="42" width="10" height="43" rx="3"/>
    </g>
    <path d="m129 58 15-15 9 3 19-20m-13 0h13v13" stroke="var(--brand)" strokeLinecap="round" strokeLinejoin="round" strokeWidth="3.5" fill="none"/>
    <g transform="translate(97 57) rotate(-35)">
      <rect x="-55" y="-5" width="110" height="11" rx="4" fill="#174fc3"/>
      <rect x="-22" width="44" height="3" y="-4" fill="#9ac4ff"/>
      <g stroke="var(--tint)" strokeWidth="2" fill="url(#tour-art)">
        <rect x="-40" y="-28" width="17" height="56" rx="6"/><rect x="23" y="-28" width="17" height="56" rx="6"/>
        <rect x="-51" y="-18" width="12" height="36" rx="5"/><rect x="39" y="-18" width="12" height="36" rx="5"/>
      </g>
    </g>
    <path fill="#f3af26" d="M47 24q1 10 11 11-10 1-11 11-1-10-11-11 10-1 11-11zm148 30q1 8 9 9-8 1-9 9-1-8-9-9 8-1 9-9z"/>
    <circle cx="122" cy="91" r="3" fill="var(--brand)"/><circle cx="190" cy="35" r="2.5" fill="var(--brand)"/>
  </svg>
}

function TutorialDialog({popup, homeCalendar, close, openTopics, start, next, previous, home}:{
  popup:Popup, homeCalendar:boolean, close:()=>void, openTopics:()=>void, start:()=>void, next:()=>void, previous:()=>void, home:()=>void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const welcome = popup.mode === 'welcome'
  const tip = popup.mode === 'tip'
  const mini = popup.mode === 'mini' ? miniTutorials[popup.guide] : null
  const step = 'step' in popup ? popup.step : -1
  const topic = mini ? { ...mini, tab:popup.tab, target:'[data-mini-target]', title:mini.steps[step][0], copy:mini.steps[step][1] }
    : step===0 && !homeCalendar ? {...topics[0], target:'.home-heading',
      copy:'Your calendar is hidden. Choose Customize Home, check Workout calendar and save the layout to bring it back. You can also use the calendar on Progress.'}
    : topics[step]
  const Icon = topic?.icon
  const steps = mini?.steps ?? tour
  const last = step === steps.length - 1
  const heading = topic?.title ?? (welcome ? 'Welcome to LiftFolio' : 'Tour complete')
  useLayoutEffect(() => {
    const node = dialog.current!
    node.showModal()
    return () => node.close()
  }, [])
  useLayoutEffect(() => {
    const node = dialog.current!
    node.querySelector<HTMLButtonElement>('.primary')?.focus({preventScroll:true})
    return followTarget(node, topic?.target, popup.tab)
  }, [topic?.target, popup.tab, popup.mode, step])

  return <dialog className="tutorial-overlay" aria-label={mini ? mini.label+' tutorial' : heading} aria-describedby="tutorial-description"
    ref={dialog} onCancel={event => { event.preventDefault(); close() }}
    onKeyDown={event => {
      if ((!mini && popup.mode !== 'tour') || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
      if (event.key === 'ArrowRight') { event.preventDefault(); next() }
      if (event.key === 'ArrowLeft') { event.preventDefault(); previous() }
    }}>
    <div aria-hidden="true" className="tutorial-veil" onClick={event => {
      if (mini && event.target === event.currentTarget) close()
    }}><div className="tutorial-focus" hidden/></div>
    <button className="tutorial-logo" aria-label={popup.tab === 'home' ? 'LiftFolio, scroll Home to the top' : 'LiftFolio, go to Home'} onClick={home}/>
    {topic ? <section className={'tutorial-float tutorial-coach'+(mini ? ' mini-coach' : '')} key={heading}>
      <div className="row tutorial-caption">
        {mini ? <span><Icon size={16}/>{mini.label} · {step+1} of {steps.length}</span> :
          tip ? <span><Icon size={15}/>{topic.tab[0].toUpperCase() + topic.tab.slice(1)}</span> :
          <span>Stop {step + 1} of {tour.length}</span>}
        {mini ? <button onClick={close} aria-label="Skip tutorial">Skip</button> :
          tip ? <button className="tutorial-close" aria-label="Close tip" onClick={close}><X size={17}/></button> :
          <button onClick={close}>Skip tour</button>}
      </div>
      {!tip && <div className="tutorial-steps" aria-hidden="true">
        {steps.map((_, i) => <i key={i} className={i === step && !mini ? 'current' : i <= step ? 'past' : ''}/>)}
      </div>}
      <div aria-live="polite" aria-atomic="true">
        <h2>{heading}</h2>
        <p id="tutorial-description">{topic.copy}</p>
      </div>
      <div className="row tutorial-controls">
        <button onClick={tip ? openTopics : previous}><ChevronLeft size={15}/>{tip ? 'All topics' : mini && !step ? 'All tutorials' : 'Back'}</button>
        <button className="primary" onClick={tip ? close : next}>
          {tip || (mini && last) ? 'Got it' : last ? 'Finish' : 'Next'}{tip || last ? <Check size={17}/> : <ArrowRight size={16}/>}
        </button>
      </div>
    </section> : <section className="tutorial-float tutorial-center">
      {welcome ? <>
        <button className="tutorial-close" aria-label="Close welcome screen" onClick={close}><X size={18}/></button>
        <WelcomeArt/>
        <h1>Welcome to LiftFolio</h1>
        <p id="tutorial-description">See where to find your workouts, goals and personal records. There’s nothing to set up or log.</p>
        <div className="tutorial-duration"><Clock size={15}/>About 30 seconds <span aria-hidden="true">·</span> {tour.length} stops</div>
        <button className="primary" onClick={start}>Show me around<ArrowRight size={16}/></button>
        <button onClick={close}>Explore on my own</button>
      </> : <>
        <span className="tutorial-check"><Check size={34}/></span>
        <h1>You’re all set</h1>
        <p id="tutorial-description">You can revisit any topic or replay the tour in <strong>Settings → Help &amp; Tutorials</strong>.</p>
        <button className="primary" onClick={home}>Back to Home<ArrowRight size={16}/></button>
        <button className="text-link" onClick={openTopics}>Browse topics</button>
      </>}
    </section>}
  </dialog>
}

const clamp = (value:number, min:number, max:number) => Math.max(min, Math.min(value, max))
function rect(element:HTMLElement, left:number, top:number, width:number, height:number) {
  Object.assign(element.style, { left:left+'px', top:top+'px', width:width+'px', height:height+'px' })
}

// The transparent modal keeps the live screen in place and blocks edits.
// Only the highlighted area and the Home logo show through its shade.
function followTarget(dialog:HTMLDialogElement, selector:string|undefined, tab:Tab) {
  const workspace = document.getElementById('workspace')!
  const veil = dialog.querySelector<HTMLElement>('.tutorial-veil')!
  const focus = dialog.querySelector<HTMLElement>('.tutorial-focus')!
  const logo = dialog.querySelector<HTMLElement>('.tutorial-logo')!
  const card = dialog.querySelector<HTMLElement>('.tutorial-float')!

  function center() {
    focus.hidden = true
    card.removeAttribute('data-side')
    card.style.removeProperty('top')
    card.style.removeProperty('left')
  }

  function position() {
    const brand = Array.from(document.querySelectorAll('.brand-link, .mobile-logo'))
      .map(node => node.getBoundingClientRect()).find(box => box.width && box.bottom > 0)
    logo.hidden = !brand
    if (brand) {
      const {left, top, right, bottom, width, height} = brand
      rect(logo, left, top, width, height)
      const path = [[left,top],[right,top],[right,bottom],[left,bottom],[left,top]]
      veil.style.clipPath = 'polygon(evenodd, 0 0, 100% 0, 100% 100%, 0 100%, 0 0, ' +
        path.map(([x,y]) => x + 'px ' + y + 'px').join(', ') + ', 0 0)'
    } else veil.style.clipPath = ''
    if (!selector) return center()

    // A lazy-loaded page may replace a loading indicator after the dialog opens.
    const target = workspace.querySelector(selector) ??
      (selector === '[data-mini-target]' ? null : workspace.querySelector('.card, h1'))
    if (!target?.getBoundingClientRect().width) return center()
    const edge = 14, gap = 17
    const width = dialog.clientWidth, height = dialog.clientHeight
    const w = card.offsetWidth, h = card.offsetHeight
    const bottomBar = document.querySelector('.tabbar')?.getBoundingClientRect().height ?? 0
    const toolbar = document.querySelector('.toolbar')
    // On short landscape screens the clocks can take more room than is
    // available above a side-by-side coach. Keep its controls reachable.
    const toolbarHeight = toolbar && getComputedStyle(toolbar).position === 'sticky' ? toolbar.getBoundingClientRect().height : 0
    const minY = clamp(edge + toolbarHeight, edge, height - edge - h)
    const maxY = height - edge - (height > h + minY + bottomBar + 100 ? bottomBar : 0)
    let box = target.getBoundingClientRect()
    let extent = box.height
    if (tab === 'exercises' && selector === '.train-filter') {
      // Include filters, favorite toggles and the first rows, even in long libraries.
      const sample = workspace.querySelector('.exercise-library .train-line:nth-of-type(2)') ??
        workspace.querySelector('.exercise-library')
      if (sample) extent = sample.getBoundingClientRect().bottom - box.top
    }
    // On short landscape screens, keep the first part of the highlighted
    // section visible beside the card when there's no room below it.
    const split = maxY - minY < h + gap + 72 && width - edge - w - gap > box.left + 120
    const endX = split ? Math.min(box.right, width - edge - w - gap) : box.right
    const right = endX + gap + w <= width - edge
    const left = box.left - gap - w >= edge
    const side = left || right
    const room = Math.max(0, maxY - minY - (side ? 0 : gap + h))
    const visible = Math.min(extent, room)
    const above = !side && box.top >= minY + h + gap && box.top + visible + gap + h > maxY
    const low = minY + (above ? h + gap : 0)
    const high = maxY - visible - (side || above ? 0 : gap + h)
    const move = box.top - clamp(box.top, low, high)
    if (Math.abs(move) >= 1) {
      window.scrollBy({ top:move, behavior:'instant' })
      box = target.getBoundingClientRect()
    }
    const y = Math.max(minY, box.top)
    const end = Math.min(box.top + extent, maxY - (above || side ? 0 : gap + h))
    if (end <= y) return center()
    focus.hidden = false
    rect(focus, box.left, y, endX - box.left, end - y)
    const cx = (box.left + endX) / 2, cy = (y + end) / 2
    const x = side ? (right ? endX + gap : box.left - gap - w) : clamp(cx - w / 2, edge, width - w - edge)
    const top = side ? clamp(cy - h / 2, edge, maxY - h) : above ? y - h - gap : end + gap
    const pin = side ? clamp(cy - top, 24, h - 24) : clamp(cx - x, 24, w - 24)
    card.dataset.side = side ? (right ? 'right' : 'left') : above ? 'above' : 'below'
    card.style.left = Math.round(x) + 'px'
    card.style.top = Math.round(top) + 'px'
    card.style.setProperty('--pin', Math.round(pin) + 'px')
  }

  position()
  const resize = new ResizeObserver(position)
  for (const element of [workspace, dialog, card]) resize.observe(element)
  const content = new MutationObserver(position)
  content.observe(workspace, { childList:true, subtree:true })
  workspace.addEventListener('animationend', position)
  window.addEventListener('scroll', position, true)
  return () => {
    resize.disconnect()
    content.disconnect()
    workspace.removeEventListener('animationend', position)
    window.removeEventListener('scroll', position, true)
  }
}
