import './shell.css'
import {lazy, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode} from 'react'
import {AccessFrame, Brand, Launch, Welcome} from './Access'
import {signOut, type Account} from './auth'
import {ArrowLeft, ChartNoAxesCombined, CircleCheck, CircleHelp, Clock3, Dumbbell, House, Plus, Settings as Gear} from 'lucide-react'
import {exportLog} from './download'
import {useLog} from './useLog'
import {useSocial} from './useSocial'
import {Notifications, NotificationBell} from './Notifications'
import {useProfileSetup} from './useProfileSetup'
import {Shortcuts, shortcuts} from './Shortcuts'
import {PageTitle, TipContext} from './PageTitle'
import {useTutorial} from './Tutorial'
import {GuidanceContext} from './FeatureTip'
import {CalendarProvider} from './CalendarProvider'
import {Home} from './Home'
import {Avatar, SecurityForm, useAccountActions} from './AccountControls'
import {DraftRecovery} from './DraftRecovery'
import type {CardioRequest} from './Training'
import {RestAlarm} from './RestAlarm'
import {SaveStatus, WorkoutBar} from './WorkoutBar'
import {changeTimer, type TimerAction} from './workoutTimers'
import {newVisit, VisitContext} from './visit'
import {createUndo, type DeletionUndo} from './deletionUndo'
import {DeletionRecovery} from './DeletionRecovery'
import type {Tab, ScreenProps, ActionTarget, Log} from './types'
import './management.css'

const Settings = lazy(() => import('./Settings').then(module => ({default:module.Settings})))
const RepairLog = lazy(() => import('./Data').then(module => ({default:module.RepairLog})))
const Training = lazy(() => import('./Training').then(module => ({default:module.Training})))
const WorkoutCardio = lazy(() => import('./Training').then(module => ({default:module.WorkoutCardio})))
const Reports = lazy(() => import('./Reports').then(module => ({default:module.Reports})))
const ItemActions = lazy(() => import('./ItemActions'))
const Friends = lazy(() => import('./Friends').then(module => ({default:module.Friends})))
const Challenges = lazy(() => import('./Challenges').then(module => ({default:module.Challenges})))

const primary = [
  ['home','Home',House], ['exercises','Exercises',Dumbbell], ['workout','Workout',Plus],
  ['history','History',Clock3], ['progress','Progress',ChartNoAxesCombined]
] as const
const other = [...shortcuts,['settings','Settings',Gear]] as const
type Route = {tab:Tab,id?:string,restoreY?:number}
const first:Route={tab:'home'}

// Commit with the destination inside Suspense. A short loading fallback would
// clamp a saved offset before the actual list has been laid out.
function RouteScroll({route}:{route:Route}) {
  useLayoutEffect(()=>{
    // A browser can return a promise from scrollTo. Never hand that value
    // to React as the cleanup function for this screen.
    window.scrollTo(0,route.restoreY ?? 0)
  },[route])
  return null
}

function Workspace({account,log,store,firstSetup,request}:{account:Account,log:ScreenProps['state'],store:ReturnType<typeof useLog>,firstSetup:boolean,request:ReturnType<typeof useAccountActions>}) {
  const [cardio,setCardio]=useState<CardioRequest>()
  const [route,setRoute]=useState<Route>(first)
  const [notice,setNotice]=useState('')
  const [actions,manage]=useState<ActionTarget>()
  const [deletion,setDeletion]=useState<{undo:DeletionUndo, key:string}>()
  const [editingRest,setEditingRest]=useState(false)
  const timer=useRef<number>(0)
  const content=useRef<HTMLElement>(null)
  const [session]=useState(()=>crypto.randomUUID())
  const {save,saving,remoteVersion,workoutVersion,resetVersion}=store
  const social=useSocial(account.uid,log,saving || !!store.failure)
  const setup=useProfileSetup(social,log.settings.name,request.busy || request.interrupted || saving || !!store.failure)
  const guardNavigation = useRef<null | ((leave: () => void) => void)>(null)
  const position = useRef(0)
  const visits = useRef([newVisit()])
  const {tab,id}=route
  const label=tab==='help'?'Help & Tutorials':[...primary,...other].find(([value])=>value===tab)?.[1] || 'Home'
  const hasDraft=useRef(false)
  hasDraft.current=!!log.draft
  const [displayedVersion,setDisplayedVersion]=useState(workoutVersion)
  if(displayedVersion!==workoutVersion){
    setDisplayedVersion(workoutVersion)
    // A remote completion must not start another draft or replay a routine.
    if(tab==='workout')setRoute(log.draft ? {tab:'workout'} : first)
  }
  const notify=useCallback((message:string)=>{
    window.clearTimeout(timer.current)
    setNotice(message)
    timer.current=window.setTimeout(()=>setNotice(''),4000)
  },[])
  useEffect(()=>{
    const previousRestoration=history.scrollRestoration
    history.scrollRestoration='manual'
    history.replaceState({session,route:first,depth:0},'')
    // Back/Forward has already moved the browser history when popstate fires.
    // Return to the recording first. Only replay the move on explicit discard.
    let restoring = 0
    function pop(event:PopStateEvent) {
      const local = event.state?.session === session
      const depth = local ? event.state.depth : 0
      const guard = guardNavigation.current
      if (restoring) {
        const delta = restoring
        restoring = 0
        const leave = () => history.go(delta)
        if (guard) guard(leave)
        else leave()
        return
      }
      if (guard && depth !== position.current) {
        restoring = depth - position.current
        history.go(-restoring)
        return
      }
      // Only record a departure once the recording guard lets it proceed.
      visits.current[position.current].offset=window.scrollY
      position.current = depth
      const visit = visits.current[depth] ??= newVisit()
      const next=local ? event.state.route : first
      // Revisiting a completed workout must never start an empty session.
      if (!local || (next.tab==='workout' && !hasDraft.current)) setRoute({...first})
      else setRoute({...(next.tab==='workout' ? {tab:'workout'} : next),restoreY:visit.offset})
    }
    window.addEventListener('popstate',pop)
    return ()=>{
      window.removeEventListener('popstate',pop)
      history.scrollRestoration=previousRestoration
      window.clearTimeout(timer.current)
    }
  },[session])
  useEffect(()=>{
    content.current?.focus({preventScroll:true})
    document.title=label+' · LiftFolio'
  },[label,id])
  useEffect(()=>{
    if(remoteVersion)notify('Workout log updated from another device.')
  },[remoteVersion,notify])
  function go(tab:Tab,id?:string,replace=false) {
    if (tab===route.tab && id===route.id) return
    const navigate = () => {
      const next={tab,id}
      const depth = position.current + (replace ? 0 : 1)
      if (replace) history.replaceState({session,route:next,depth},'')
      else {
        visits.current[position.current].offset=window.scrollY
        visits.current.length=depth
        history.pushState({session,route:next,depth},'')
      }
      visits.current[depth]=newVisit()
      position.current = depth
      setRoute(next)
    }
    if (guardNavigation.current) guardNavigation.current(navigate)
    else navigate()
  }
  function back() {
    if(history.state?.session===session && history.state.depth)history.back()
    else go('home')
  }
  function scrollToTop() {
    const reduce=window.matchMedia('(prefers-reduced-motion: reduce)').matches
    window.scrollTo({top:0,behavior:reduce?'instant':'smooth'})
    content.current?.focus({preventScroll:true})
  }
  const home=()=>tab==='home' ? scrollToTop() : go('home')
  // Re-selecting a top-level screen should keep its filters, form and history.
  const selectTab=(key:Tab)=>key===tab && !id ? scrollToTop() : go(key)
  const logoProps={onClick:home,'aria-label':tab==='home'?'LiftFolio, scroll Home to the top':'LiftFolio, go to Home'}
  const tutorial=useTutorial({uid:account.uid,tab,go,back,home,firstSetup,hasDraft:!!log.draft,
    homeCalendar:log.settings.homeLayout?.includes('calendar') ?? true})
  useLayoutEffect(()=>{ manage(undefined) },[route,log.datasetId,resetVersion])
  useEffect(()=>{ setDeletion(undefined) },[log.datasetId,resetVersion])
  async function saveDeletion(next:Log, reason:string) {
    const undo=createUndo(log,next)
    await save(next,reason)
    setNotice('')
    setDeletion(undo ? {undo,key:crypto.randomUUID()} : undefined)
    if (!undo) notify('Deleted.')
  }
  const props={tab,id,state:log,save,saveDeletion,manage,notify,go,back,guardNavigation,onLogRestored:()=>setDeletion(undefined)}
  const nav=([key,label,Icon]:typeof primary[number] | typeof other[number])=>
    <button className={'nav-item nav-'+key} key={key} aria-current={tab===key?'page':undefined}
      aria-description={key===tab && !id ? 'Scroll to the top' : key==='workout' ?
        (log.draft ? 'Resume your workout' : 'Start a workout') : undefined}
      onClick={()=>selectTab(key)}>
      <span><Icon size={21} aria-hidden="true"/></span>{label}
    </button>
  const draft=log.draft
  useEffect(()=>setEditingRest(false),[tab,id,draft?.id,log.datasetId])
  const status=<SaveStatus saving={saving} failed={!!store.failure}/>
  const restSeconds = Number(log.settings.restSeconds) || 90
  function controlTimer(action: TimerAction) {
    const next = changeTimer(draft, action, restSeconds, Date.now())
    const settings = typeof action === 'object' && action.makeDefault && action.seconds !== restSeconds
      ? {...log.settings,restSeconds:action.seconds} : log.settings
    if (next !== draft || settings !== log.settings) {
      void save({...log,draft:next,settings}).catch(error=>notify(error.message))
    }
    return next
  }
  return <Notifications social={social} go={go}><div className="app-shell">
    <a className="skip-link" href="#workspace" onClick={event=>{
      // Native fragment navigation would add an entry outside our route stack.
      event.preventDefault()
      window.scrollTo(0,0)
      content.current?.focus({preventScroll:true})
    }}>Skip to content</a>
    <aside className="sidebar">
      <button className="brand-link" {...logoProps}><Brand/></button>
      <nav aria-label="Main">{primary.map(nav)}<hr/>{other.map(nav)}</nav>
      <button className="nav-item sidebar-help" aria-current={tab==='help'?'page':undefined}
        onClick={tutorial.openHelp}><CircleHelp size={17} aria-hidden="true"/>Help &amp; Tutorials</button>
    </aside>
    <div className="app-body">
      <header className={draft?'toolbar in-session':'toolbar'}>
        <div className="toolbar-links">
          <button className="mobile-logo" {...logoProps}><Brand/></button>
          {status}
          <NotificationBell/>
          <Shortcuts tab={tab} go={selectTab}/>
          <button className="profile-menu" aria-label="Profile and settings" onClick={()=>go('settings')}><Avatar settings={log.settings}/></button>
        </div>
        {draft && <WorkoutBar draft={draft} restSeconds={restSeconds}
          editingRest={editingRest} setEditingRest={setEditingRest}
          controlTimer={controlTimer} showRestActions={tab==='workout'}
          resume={tab!=='workout' && tab!=='home'?()=>go('workout'):undefined}/>}
      </header>
      {store.copyUnavailable && <p className="problem card" role="alert">This browser couldn’t keep a recovery copy. Wait for the account save to finish before closing LiftFolio.</p>}
      {request.interrupted && !request.busy && <div className="card stack" role="alert">
        <p>Account deletion was interrupted. Some social data may have been removed. To finish, choose Delete account in Settings.</p>
        <div className="actions">
          {tab!=='settings' && <button className="button" onClick={()=>go('settings')}>Open Settings</button>}
          <button className="text-link" onClick={()=>request.markCleanup(false)}>Dismiss reminder</button>
        </div>
      </div>}
      {deletion && deletion.undo.datasetId===log.datasetId && <DeletionRecovery {...props} key={deletion.key}
        undo={deletion.undo} dismiss={()=>setDeletion(undefined)} notice={!!notice}/>}
      {/* Keep editors mounted through unrelated updates. Only a replaced log or
          explicit conflict discard resets ordinary forms. */}
      <CalendarProvider>
      <GuidanceContext.Provider value={tutorial.guidance}>
      <TipContext.Provider value={{label,show:tutorial.showTip,...tutorial.entry}}>
      <main key={tab==='cardio'?'cardio':tab==='workout'?'workout:'+workoutVersion:log.datasetId+':'+resetVersion} inert={editingRest} aria-label={label} className="workspace" id="workspace" tabIndex={-1} ref={content}>
        <Suspense fallback={<p role="status">Loading…</p>}>
        <VisitContext.Provider value={visits.current[position.current].controls}>
        {social.scoreSync==='interrupted' && <div className="card row" role="alert">
          <p className="problem">Challenge scores haven’t synced. Your workout log saves separately.</p>
          <button className="text-link" onClick={social.retryScores}>Retry scores</button>
        </div>}
        {tab==='home'?<Home {...props} account={account} social={social}/>:
          tab==='challenges'||tab==='friends'?
            social.error || !social.profile ? <div className="stack">
              <button className="text-link" onClick={back}><ArrowLeft size={18}/>Back</button>
              <PageTitle>{label}</PageTitle>
              {social.error ? <section className="card stack"><p className="problem" role="alert">{social.error}</p>
                <button className="button" onClick={social.retry}>Retry</button></section>
              : setup.failed || request.interrupted ? <section className="card stack">
                  <p className="problem" role="alert">Your social profile is unavailable. Your workouts are saved separately.</p>
                  {!request.interrupted && <button className="button" onClick={setup.retry}>Retry</button>}
                </section> : <p role="status">Loading profile…</p>}
            </div> : tab==='friends' ? <Friends focus={id} social={social} state={log} back={back} challenges={()=>go('challenges')}/>
            : <Challenges social={social} state={log} id={id} back={back} friends={()=>go('friends')}
                open={next=>go('challenges',next,id==='new' && !!next)} workout={()=>go('workout')} cardio={()=>go('cardio')}/> :
          tab==='help'?tutorial.page:
          tab==='settings'?<Settings {...props} account={account} request={request} saving={saving}
            openHelp={tutorial.openHelp} showWelcome={tutorial.welcome}/>:
          tab==='history'||tab==='progress'?<Reports {...props}/>:
          <Training key={tab+':'+(id||'')} {...props} openCardio={setCardio}/>}
        <RouteScroll route={route}/>
        </VisitContext.Provider>
        </Suspense>
        {tutorial.sample}
      </main>
      </TipContext.Provider>
      </GuidanceContext.Provider>
      </CalendarProvider>
    </div>
    <nav className="tabbar" aria-label="Main">{primary.map(nav)}</nav>
    {actions && <Suspense fallback={<span className="toast" role="status">Opening actions…</span>}>
      <ItemActions {...props} target={actions} close={()=>manage(undefined)}/>
    </Suspense>}
    {/* Keep a live session mounted even if another device finishes the parent workout. */}
    {cardio && <Suspense fallback={null}>
      <WorkoutCardio {...props} request={cardio} close={()=>setCardio(undefined)}/>
    </Suspense>}
    <RestAlarm draft={draft} sound={log.settings.sound} vibration={log.settings.vibration}
      keepAwake={tab==='workout' && log.settings.keepAwake} notify={notify}/>
    {tutorial.overlay}
    {notice && <div className="toast" role="status"><CircleCheck size={19}/>{notice}</div>}
  </div></Notifications>
}

function SyncDialog({children}:{children:ReactNode}) {
  const ref=useRef<HTMLDialogElement>(null)
  useEffect(()=>{
    const dialog=ref.current!
    dialog.showModal()
    return ()=>dialog.close()
  },[])
  return <dialog ref={ref} className="modal" aria-label="Sync interrupted" onCancel={event=>event.preventDefault()}>
    <div className="stack">{children}</div>
  </dialog>
}

export default function PrivateApp({account}:{account:Account}) {
  const store=useLog(account.uid)
  const request=useAccountActions(account.uid)
  const setupUid=useRef<string | null>(null)
  const {log,save,failure}=store
  useEffect(()=>{
    const theme=log?.settings.appearance
    if (theme==='dark'||theme==='light') document.documentElement.dataset.theme=theme
    else delete document.documentElement.dataset.theme
    return ()=>{delete document.documentElement.dataset.theme}
  },[log?.settings.appearance])
  const problem=failure && <>
    {!(request.busy && failure.closing) && <header><h1>{failure.closing?'Finish account deletion':failure.conflict?'Your log changed':'Couldn’t sync your log'}</h1><p role="alert">{failure.message}</p></header>}
    <div className="stack">
      {failure.closing?<SecurityForm action="delete" account={account} request={request} done={()=>{}}/>:<>
        {failure.damaged && !log && <Suspense fallback={<p role="status">Loading recovery options…</p>}>
          <RepairLog account={account} damaged={failure.damaged} retry={store.retry}/>
        </Suspense>}
        {log && <button className="button" onClick={()=>exportLog(log)}>Download this copy</button>}
        {failure.conflict?<button className="button primary" onClick={store.reload}>Discard unsynced edits and use cloud copy</button>:
          <button className="button primary" onClick={store.retry}>Retry</button>}
      </>}
      <button className="text-link" disabled={request.busy} onClick={()=>signOut()}>Sign out</button>
    </div>
  </>
  if(failure && (!log?.settings.onboarded || failure.closing || failure.confirmedAction))return <AccessFrame>{problem}</AccessFrame>
  if(!log)return <Launch><span role="status">{store.progress || 'Loading your workouts…'}</span></Launch>
  if(!log.settings.onboarded)return <Welcome account={account} state={log} save={next=>{
    setupUid.current=account.uid
    return save(next)
  }}/>
  return <DraftRecovery uid={account.uid} log={log} save={save} saving={store.saving}>
    <Workspace key={account.uid} account={account} request={request} store={store} log={log} firstSetup={setupUid.current===account.uid}/>
    {problem && <SyncDialog>{problem}</SyncDialog>}
  </DraftRecovery>
}
