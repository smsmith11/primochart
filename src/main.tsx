import '@fontsource-variable/inter'
import './base.css'
import './shell.css'
import {Component, useCallback, useEffect, useRef, useState, type ReactNode} from 'react'
import {createRoot} from 'react-dom/client'
import {Activity, ChartNoAxesCombined, CircleCheck, Clock3, Cloud, Dumbbell, FolderOpen, House, LoaderCircle, Plus, Settings as Gear} from 'lucide-react'
import {AccessFrame, Brand, Launch, SignIn, Verify, Welcome} from './Access'
import {observeAccount, signOut, type Account} from './cloud'
import {exportLog} from './Data'
import {useLog} from './useLog'
import {Home} from './Home'
import {monitor, recordFailure} from './diagnostics'
import {Diagnostics} from './Help'
import {Avatar, SecurityForm, Settings} from './Settings'
import {RestAlarm, Training} from './Training'
import {Reports} from './Reports'
import type {Tab, ScreenProps} from './types'

const primary = [
  ['home','Home',House], ['exercises','Exercises',Dumbbell], ['workout','Workout',Plus],
  ['history','History',Clock3], ['progress','Progress',ChartNoAxesCombined]
] as const
const other = [['routines','Routines',FolderOpen],['cardio','Cardio',Activity],['settings','Settings',Gear]] as const
type Route = {tab:Tab,id?:string}
const first:Route={tab:'home'}

function Workspace({account,log,store}:{account:Account,log:ScreenProps['state'],store:ReturnType<typeof useLog>}) {
  const [route,setRoute]=useState<Route>(first)
  const [notice,setNotice]=useState('')
  const timer=useRef<number>(0)
  const content=useRef<HTMLElement>(null)
  const [session]=useState(()=>crypto.randomUUID())
  const {save,saving,remoteVersion}=store
  const {tab,id}=route
  const hasDraft=useRef(false)
  hasDraft.current=!!log.draft
  const [displayedVersion,setDisplayedVersion]=useState(remoteVersion)
  if(displayedVersion!==remoteVersion){
    setDisplayedVersion(remoteVersion)
    // A remote completion must not start another draft or replay a routine.
    if(tab==='workout')setRoute(log.draft ? {tab:'workout'} : first)
  }
  const notify=useCallback((message:string)=>{
    window.clearTimeout(timer.current)
    setNotice(message)
    timer.current=window.setTimeout(()=>setNotice(''),4000)
  },[])
  useEffect(()=>{
    history.replaceState({session,route:first,depth:0},'')
    function pop(event:PopStateEvent) {
      const next=event.state?.session===session ? event.state.route : first
      // Revisiting a completed workout must never start an empty session.
      setRoute(next.tab==='workout' ? (hasDraft.current ? {tab:'workout'} : first) : next)
    }
    window.addEventListener('popstate',pop)
    return ()=>{window.removeEventListener('popstate',pop);window.clearTimeout(timer.current)}
  },[session])
  useEffect(()=>{
    window.scrollTo(0,0)
    content.current?.focus({preventScroll:true})
    document.title=([...primary,...other].find(([value])=>value===tab)?.[1] || 'Home')+' · PrimoChart'
  },[tab,id])
  useEffect(()=>{
    if(remoteVersion)notify('Workout log updated from another device.')
  },[remoteVersion,notify])
  function go(tab:Tab,id?:string) {
    const next={tab,id}
    const depth=history.state?.session===session ? history.state.depth : 0
    if(tab!==route.tab || id!==route.id) history.pushState({session,route:next,depth:depth+1},'')
    setRoute(next)
  }
  function back() {
    if(history.state?.session===session && history.state.depth)history.back()
    else go('home')
  }
  const props={tab,id,state:log,save,notify,go,back}
  const nav=([key,label,Icon]:typeof primary[number] | typeof other[number])=>
    <button className={'nav-item nav-'+key} key={key} aria-current={tab===key?'page':undefined} onClick={()=>go(key)}>
      <span><Icon size={21}/></span>{label}
    </button>
  const draft=log.draft
  return <div className="app-shell">
    <a className="skip-link" href="#workspace">Skip to content</a>
    <aside className="sidebar">
      <button className="brand-link" onClick={()=>go('home')} aria-label="PrimoChart home"><Brand/></button>
      <nav aria-label="Main">{primary.map(nav)}<hr/>{other.map(nav)}</nav>
      <div className="side-status">{saving?<LoaderCircle className="spin"/>:<Cloud/>}{saving?'Saving…':'Saved to account'}</div>
    </aside>
    <div className="app-body">
      <header className="toolbar">
        <button className="mobile-logo" onClick={()=>go('home')} aria-label="PrimoChart home"><Brand/></button>
        <div className="toolbar-end">
          {saving && <span className="saving" role="status"><LoaderCircle className="spin" size={15}/> Saving…</span>}
          {draft && tab!=='workout' && tab!=='home' && <button className="resume" onClick={()=>go('workout')}>Resume workout</button>}
          <button className="profile-menu" aria-label="Profile and settings" onClick={()=>go('settings')}><Avatar settings={log.settings}/></button>
        </div>
      </header>
      <main key={remoteVersion} className="workspace" id="workspace" tabIndex={-1} ref={content}>
        {tab==='home'?<Home {...props} account={account}/>:
          tab==='settings'?<Settings {...props} account={account} saving={saving}/>:
          tab==='history'||tab==='progress'?<Reports {...props}/>:
          <Training key={tab+':'+(id||'')} {...props}/>}
      </main>
    </div>
    <nav className="tabbar" aria-label="Main">{primary.map(nav)}</nav>
    <RestAlarm draft={draft} sound={log.settings.sound} notify={notify}/>
    {notice && <div className="toast" role="status"><CircleCheck size={19}/>{notice}</div>}
  </div>
}

function PrivateApp({account}:{account:Account}) {
  const store=useLog(account.uid)
  const {log,save,failure}=store
  useEffect(()=>{
    const theme=log?.settings.appearance
    if (theme==='dark'||theme==='light') document.documentElement.dataset.theme=theme
    else delete document.documentElement.dataset.theme
    return ()=>{delete document.documentElement.dataset.theme}
  },[log?.settings.appearance])
  if(failure)return <AccessFrame>
    <header><h1>{failure.closing?'Finish account deletion':failure.conflict?'Your log changed':'Couldn’t sync your log'}</h1><p role="alert">{failure.message}</p></header>
    <div className="stack">
      {failure.closing?<SecurityForm action="delete" account={account} done={()=>{}}/>:<>
        {log && <button className="button" onClick={()=>exportLog(log)}>Download this copy</button>}
        {failure.conflict?<button className="button primary" onClick={store.reload}>Use the latest cloud copy</button>:
          <button className="button primary" onClick={store.retry}>Retry</button>}
      </>}
      <button className="text-link" onClick={()=>signOut()}>Sign out</button>
    </div>
  </AccessFrame>
  if(!log)return <Launch><span role="status">Loading your workouts…</span></Launch>
  if(!log.settings.onboarded)return <Welcome account={account} state={log} save={save}/>
  return <Workspace account={account} store={store} log={log}/>
}

function App() {
  const [account,setAccount]=useState<Account|null>()
  const [slow,setSlow]=useState(false)
  const [failedAddress,setFailedAddress]=useState('')
  useEffect(()=>{
    const stop=observeAccount(user=>{
      if(!user || user.emailVerified)setFailedAddress('')
      setAccount(user)
    })
    const timer=window.setTimeout(()=>setSlow(true),12000)
    return ()=>{stop();window.clearTimeout(timer)}
  },[])
  useEffect(()=>{if(!account)document.title='Sign in · PrimoChart'},[account])
  if(account===undefined)return slow?<Launch><button className="button" onClick={()=>location.reload()}>Retry connection</button></Launch>:<Launch/>
  if(!account)return <SignIn deliveryFailed={setFailedAddress}/>
  if(!account.emailVerified)return <Verify key={account.uid} account={account} onChange={setAccount}
    deliveryFailed={!!failedAddress && account.email.toLowerCase()===failedAddress.toLowerCase()}/>
  return <PrivateApp key={account.uid} account={account}/>
}

class AppBoundary extends Component<{children:ReactNode}> {
  state={failed:false}
  static getDerivedStateFromError() { return {failed:true} }
  componentDidCatch() { recordFailure('screen'); this.forceUpdate() }
  render() {
    if(!this.state.failed)return this.props.children
    return <Launch><span role="alert">PrimoChart couldn’t display this screen.</span>
      <button className="button" onClick={()=>location.reload()}>Reload</button>
      <Diagnostics/>
      <a href="https://github.com/smsmith11/primochart/issues/new" target="_blank" rel="noreferrer">Report a problem</a></Launch>
  }
}
monitor()
createRoot(document.getElementById('root')!).render(<AppBoundary><App/></AppBoundary>)
