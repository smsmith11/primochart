import {useLayoutEffect, useState, useRef, type FormEvent} from 'react'
import {BookOpen, ChevronLeft, ChevronRight, CircleCheck, House, LogOut, Settings2, ShieldCheck, Sparkles, UserRound} from 'lucide-react'
import {type Account, changeEmail, changePassword, errorMessage, signOut} from './auth'
import {deleteAccount} from './cloud'
import {Data, download, exportLog} from './Data'
import {Help, LegalLinks, Modal} from './Help'
import {PageTitle} from './PageTitle'
import {TutorialPreferences, WhatsNew} from './TutorialPreferences'
import {PasswordField} from './Access'
import type {ScreenProps, Log} from './types'

export function Avatar({settings}:{settings:Log}) {
  const name = String(settings.name || '').trim()
  const initials = name.split(/\s+/).slice(0,2).map(word=>word[0]).join('').toUpperCase()
  return <span className="avatar">{typeof settings.avatar==='string' && settings.avatar.startsWith('data:image/jpeg;base64,')
    ? <img src={settings.avatar} alt=""/> : initials || <UserRound/>}</span>
}

async function avatarData(file:File) {
  const bitmap=await createImageBitmap(file)
  const side=Math.min(bitmap.width,bitmap.height)
  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=160
  canvas.getContext('2d')!.drawImage(bitmap,(bitmap.width-side)/2,(bitmap.height-side)/2,side,side,0,0,160,160)
  bitmap.close()
  return canvas.toDataURL('image/jpeg',0.82)
}

type Action='password'|'email'|'delete'
// Keep the request above both the Settings dialog and the closing-account
// screen. A Firestore update may switch screens before Auth finishes.
export function useAccountActions(uid:string) {
  const key='liftfolio:deletion:'+encodeURIComponent(uid)
  const [busy,setBusy]=useState(false)
  const [interrupted,setInterrupted]=useState(()=>{
    try {return localStorage.getItem(key)==='1'} catch {return false}
  })
  function markCleanup(pending:boolean) {
    setInterrupted(pending)
    try {
      if(pending) localStorage.setItem(key,'1')
      else localStorage.removeItem(key)
    } catch { /* The in-memory reminder still works if browser storage is unavailable. */ }
  }
  useLayoutEffect(()=>{
    if(!busy)return
    function warn(event:BeforeUnloadEvent) {
      event.preventDefault()
      event.returnValue=true
    }
    window.addEventListener('beforeunload',warn)
    return ()=>window.removeEventListener('beforeunload',warn)
  },[busy])
  return {busy,setBusy,interrupted,markCleanup}
}
type AccountActions=ReturnType<typeof useAccountActions>

export function SecurityForm({action,account,done,request}:{action:Action,account:Account,done:(message:string)=>void,request:AccountActions}) {
  const [error,setError]=useState('')
  const {busy,setBusy,markCleanup}=request
  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if(busy)return
    const data=new FormData(event.currentTarget)
    const current=String(data.get('password') || '')
    setError('')
    setBusy(true)
    try {
      if(action==='delete') await deleteAccount(current,markCleanup)
      else if(action==='password') {
        await changePassword(current,String(data.get('newPassword')))
        done('Password changed.')
      } else {
        await changeEmail(String(data.get('email')),current)
        done('Open the verification link at your new address, then sign in again.')
      }
    } catch(e) {setError(errorMessage(e))}
    finally {setBusy(false)}
  }
  return <form method="post" onSubmit={submit} className="stack">
    <fieldset className="stack" disabled={busy} style={{border:0,padding:0,margin:0,minWidth:0}}>
    {action==='delete' && <>
      <p>This permanently deletes the sign-in for <strong>{account.email}</strong>, the online workout log, and recovery copies in this browser.</p>
      <p>It also removes your social profile, connections, scores and any challenges you host for everyone involved.</p>
      <label className="check"><input type="checkbox" required/>I understand that this cannot be undone.</label>
    </>}
    {action==='email' && <label>New email address<input type="email" name="email" required autoComplete="email"/></label>}
    {account.provider==='password' && <PasswordField label="Current password"/>}
    {action==='password' && <PasswordField create name="newPassword" label="New password"/>}
    </fieldset>
    {busy && <p role="status">{action==='delete'?'Deleting your account…':'Updating your account…'} Keep LiftFolio open until this finishes.</p>}
    {!busy && action==='delete' && request.interrupted && <p className="problem">Some social data may have been removed. Confirm deletion again to finish.</p>}
    {error && <p className="problem" role="alert">{error}</p>}
    <button className={'button '+(action==='delete'?'danger':'primary')} disabled={busy}>
      {busy?'Working…':action==='delete'?'Delete account':action==='email'?'Verify new email':'Update password'}
    </button>
  </form>
}

// A weekly calendar alarm works when the web app is closed on iPhone and Mac.
function Reminder() {
  const [time,setTime]=useState('08:00')
  const [day,setDay]=useState(1)
  function add(event:FormEvent) {
    event.preventDefault()
    const now=new Date()
    const start=new Date()
    const [hours,minutes]=time.split(':').map(Number)
    start.setHours(hours,minutes,0,0)
    start.setDate(start.getDate()+(7+day-start.getDay())%7)
    if(start<=now) start.setDate(start.getDate()+7)
    const date=(d:Date)=>d.toISOString().replace(/[-:]/g,'').slice(0,15)
    const localStart = date(new Date(start.getTime()-start.getTimezoneOffset()*60000))
    const lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Liftfolio//Workouts//EN','BEGIN:VEVENT',
      'UID:'+crypto.randomUUID()+'@liftfolio','DTSTAMP:'+date(now)+'Z','DTSTART:'+localStart,
      'DURATION:PT1H','RRULE:FREQ=WEEKLY','SUMMARY:LiftFolio workout','URL:'+new URL('./',location.href).href,
      'BEGIN:VALARM','ACTION:DISPLAY','DESCRIPTION:Time for your workout','TRIGGER:PT0M','END:VALARM','END:VEVENT','END:VCALENDAR','']
    download('LiftFolio-workout.ics',lines.join('\r\n'),'text/calendar;charset=utf-8')
  }
  return <form onSubmit={add} className="stack">
    <p>Add a weekly reminder with an alert to your calendar. Open the downloaded event to confirm it. Edit or remove it in Calendar.</p>
    <div className="pair"><label>Day<select value={day} onChange={e=>setDay(Number(e.target.value))}>
      {['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'].map((label,i)=><option key={label} value={i}>{label}</option>)}
    </select></label><label>Time<input type="time" required value={time} onChange={e=>setTime(e.target.value)}/></label></div>
    <button className="button primary">Download reminder</button>
  </form>
}

const preferenceLabels = {
  name:'Display name', avatar:'Photo', appearance:'Appearance', weightUnit:'Default weight', maxBpm:'Maximum heart rate',
  distanceUnit:'Default distance', restSeconds:'Rest timer', autoRest:'Automatic rest', sound:'Timer sound',
  vibration:'Rest vibration', keepAwake:'Keep screen awake'
}
type Preference = keyof typeof preferenceLabels
function profileValues(settings:Log):Log {
  return {
    name:settings.name || '', avatar:settings.avatar || '', appearance:settings.appearance ?? 'system',
    weightUnit:settings.weightUnit, distanceUnit:settings.distanceUnit ?? 'mi', restSeconds:settings.restSeconds ?? 90,
    autoRest:settings.autoRest !== false, sound:settings.sound !== false, maxBpm:settings.maxBpm ?? null,
    vibration:settings.vibration === true, keepAwake:settings.keepAwake === true
  }
}

type Props=ScreenProps & {account:Account,request:AccountActions,saving:boolean,openHelp:()=>void,showWelcome:()=>void}
export function Settings(props:Props) {
  const {state,save,account,notify,saving,request,guardNavigation}=props
  const settings=state.settings
  const canVibrate=typeof navigator.vibrate==='function'
  const canStayAwake=typeof navigator.wakeLock?.request==='function'
  const [modal,setModal]=useState<Action|'preferences'|'reminder'|'help'|''>('')
  const [avatar,setAvatar]=useState(settings.avatar||'')
  const [opened,setOpened]=useState(()=>profileValues(settings))
  const [conflicts,setConflicts]=useState<Preference[]>([])
  const [problem,setProblem]=useState('')
  const [working,setWorking]=useState(false)
  const busy=working || request.busy
  useLayoutEffect(()=>{
    if(!busy || !guardNavigation)return
    const block=()=>{}
    guardNavigation.current=block
    return ()=>{if(guardNavigation.current===block)guardNavigation.current=null}
  },[busy,guardNavigation])
  const photo=useRef<HTMLInputElement>(null)
  async function preferences(event:FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if(working)return
    const inputs=new FormData(event.currentTarget)
    const name=String(inputs.get('name')).trim()
    if(!name){setProblem('Enter a display name.');return}
    const draft={name,avatar,appearance:inputs.get('appearance'),weightUnit:inputs.get('weightUnit'),
      distanceUnit:inputs.get('distanceUnit'),restSeconds:Number(inputs.get('restSeconds')),
      maxBpm:inputs.get('maxBpm') ? Number(inputs.get('maxBpm')) : null,
      autoRest:inputs.has('autoRest'),sound:inputs.has('sound'),
      // A disabled control is absent from FormData. Keep its setting for other devices.
      vibration:canVibrate ? inputs.has('vibration') : opened.vibration,
      keepAwake:canStayAwake ? inputs.has('keepAwake') : opened.keepAwake}
    const current=profileValues(settings)
    const changes=(Object.keys(draft) as Preference[]).filter(key=>draft[key]!==opened[key])
    const overlap=changes.filter(key=>current[key]!==opened[key] && current[key]!==draft[key])
    if(overlap.length){
      setConflicts(overlap)
      setProblem('')
      return
    }
    // Keep unrelated updates from another device even if the form was already open.
    const next={...settings}
    for(const key of changes)next[key]=draft[key]
    setWorking(true)
    try {
      await save({...state,settings:next})
      setModal('')
      notify('Preferences saved.')
    } catch(e) {setProblem((e as Error).message)}
    finally {setWorking(false)}
  }
  const titles={email:'Change email',password:'Change password',delete:'Delete account',preferences:'Profile and preferences',reminder:'Workout reminder',help:'Help and feedback'}
  const item=(key:keyof typeof titles)=><button className={'list-link '+(key==='delete'?'danger':'')} disabled={saving && key==='delete'} onClick={()=>{
    setProblem('')
    setConflicts([])
    setOpened(profileValues(settings))
    setAvatar(settings.avatar||'')
    setModal(key)
  }}>{titles[key]}<ChevronRight size={18}/></button>
  return <div className="stack preferences">
    <PageTitle leading={
      <button className="settings-back" onClick={props.back} aria-label="Back"><ChevronLeft size={22}/></button>
    }>Settings</PageTitle>
    <section className="card"><div className="profile-row"><Avatar settings={settings}/><span><h2>{settings.name}</h2><small>{account.email}</small></span>
      <button className="button" disabled={saving} onClick={()=>signOut().catch(e=>notify(errorMessage(e)))}><LogOut/>Sign out</button></div>
      {item('preferences')}
      {item('reminder')}
    </section>
    <section className="card settings-tutorials">
      <button className="list-link" onClick={props.openHelp} aria-label="Help & Tutorials" aria-describedby="help-description">
        <BookOpen size={20}/><span>Help &amp; Tutorials<small id="help-description">Mini tutorials, quick tips and the welcome tour</small></span><ChevronRight size={18}/>
      </button>
      <TutorialPreferences/>
      <WhatsNew/>
      <button className="list-link" onClick={props.showWelcome}><Sparkles size={20}/><span>Welcome screen</span><ChevronRight size={18}/></button>
      <button className="list-link" onClick={()=>props.go('home')}><House size={20}/><span>Back to Home</span><ChevronRight size={18}/></button>
    </section>
    <section className="card"><h2><ShieldCheck/>Account security</h2>
      <p className="verified"><CircleCheck size={16}/> Email verified</p>
      {account.provider==='password' && <>{item('email')}{item('password')}</>}
      {item('delete')}
    </section>
    <Data {...props}/>
    <section className="card"><h2>About LiftFolio</h2>{item('help')}</section>
    <LegalLinks/>
    {modal && <Modal busy={busy} close={()=>setModal('')} title={titles[modal]}>
      {modal==='help' ? <Help/> : modal==='reminder' ? <Reminder/> : modal==='preferences' ?
      <form className="stack" onSubmit={preferences}>
        <fieldset disabled={working} className="stack" style={{border:0,padding:0,margin:0}}>
        <div className="actions"><Avatar settings={{...settings,avatar}}/>
          <input ref={photo} hidden type="file" accept="image/jpeg,image/png,image/webp" onChange={async e=>{
            const file=e.currentTarget.files?.[0]
            if(!file)return
            setWorking(true)
            try {setAvatar(await avatarData(file));setProblem('')}
            catch {setProblem('Choose a readable JPG, PNG or WebP image.')}
            finally {setWorking(false)}
          }}/>
          <button className="button" type="button" onClick={()=>photo.current?.click()}>Choose photo</button>
          {avatar && <button className="text-link" type="button" onClick={()=>setAvatar('')}>Remove</button>}</div>
        <label>Display name<input name="name" defaultValue={opened.name} maxLength={48} required/></label>
        <label>Appearance<select name="appearance" defaultValue={opened.appearance}><option value="system">Match device</option><option value="light">Light</option><option value="dark">Dark</option></select></label>
        <div className="pair">
          <label>Default weight<select name="weightUnit" defaultValue={opened.weightUnit}><option value="lb">Pounds (lb)</option><option value="kg">Kilograms (kg)</option></select></label>
          <label>Default distance<select name="distanceUnit" defaultValue={opened.distanceUnit}><option value="mi">Miles (mi)</option><option value="km">Kilometers (km)</option></select></label>
        </div>
        <small>Defaults apply to new exercises. Edit an existing exercise to change its units.</small>
        <label>Maximum heart rate (bpm)<input type="number" name="maxBpm" min="1" max="300" step="1"
          placeholder="Optional" defaultValue={opened.maxBpm ?? ''}/></label>
        <small>Used for new heart rate zones. Your previous activities keep their original maximum.</small>
        <label>Rest timer (seconds)<input type="number" name="restSeconds" min="5" max="3600" required defaultValue={opened.restSeconds}/></label>
        <label className="check"><input name="autoRest" type="checkbox" defaultChecked={opened.autoRest}/>Start rest after each set</label>
        <label className="check"><input name="sound" type="checkbox" defaultChecked={opened.sound}/>Play timer sound</label>
        <label className="check"><input name="vibration" type="checkbox" disabled={!canVibrate}
          defaultChecked={opened.vibration}/>Vibrate when rest ends</label>
        <small>{canVibrate ? 'Keep LiftFolio visible for rest alerts. Vibration depends on your device.' :
          'This browser can’t vibrate. Rest reminders still appear on screen.'}</small>
        <label className="check"><input name="keepAwake" type="checkbox" disabled={!canStayAwake}
          defaultChecked={opened.keepAwake}/>Keep screen awake during workouts</label>
        <small>{canStayAwake ? 'Applies while the Workout screen is visible and either timer is running. Power saving may override it.' :
          'This browser can’t keep the screen awake.'}</small>
        {conflicts.length>0 && <div role="alert" className="problem">
          Another device changed these preferences. Review the saved values before replacing them.
          {conflicts.map(key=><p key={key}>{preferenceLabels[key]} · {key==='avatar' ? <Avatar settings={settings}/> : String(profileValues(settings)[key])}</p>)}
          <button type="button" className="button" onClick={()=>{
            const current=profileValues(settings)
            setOpened(values=>({...values,...Object.fromEntries(conflicts.map(key=>[key,current[key]]))}))
            setConflicts([])
          }}>Keep my edits and review</button>
        </div>}
        {problem && <p role="alert" className="problem">{problem}</p>}
        <button className="button primary" disabled={working}><Settings2/>Save preferences</button>
        </fieldset>
      </form> :
      <>{modal==='delete' && <button className="button" disabled={busy} onClick={()=>exportLog(state)}>Export backup first</button>}
        <SecurityForm action={modal} account={account} request={request} done={message=>{setModal('');notify(message)}}/></>}
    </Modal>}
  </div>
}
