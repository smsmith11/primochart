import {createContext, lazy, Suspense, useCallback, useContext, useEffect, useId, useMemo, useRef, useState, type ReactNode} from 'react'
import {Bell, BellOff, ChevronRight, Heart, MessageCircle, MessagesSquare, Settings, Trophy, Users, X} from 'lucide-react'
import {today} from '../domain.js'
import {rankings} from './challengeScores'
import {challengeNotices, noticeStore, type Preferences} from './challengeNotices'
import {inboxRows, topics, updatesFor, type Delivery, type Topic, type Update} from './notificationData'
import {shortDate} from './reportData'
import {useChat} from './useChat'
import type {Social} from './socialTypes'
import type {ScreenProps} from './types'
import './notifications.css'

const Sheet=lazy(()=>import('./TrainingControls').then(module=>({default:module.Sheet})))
const ChatSheet=lazy(()=>import('./Chat').then(module=>({default:module.ChatSheet})))
const icons={direct:MessageCircle, groups:MessagesSquare, activity:Heart, friends:Users, challenges:Trophy}
type Panel='inbox'|'settings'|'chat'|null
type Controls={
  messages:(room?:string)=>void, preferences:()=>void, inbox:()=>void,
  count:number, muted:boolean, open:boolean, status:string
}
const Communication=createContext<Controls|null>(null)
export const useCommunication=()=>useContext(Communication)!

export function NotificationBell() {
  const {count,muted,open,status,inbox}=useCommunication()
  const description=useId()
  const Icon=muted?BellOff:Bell
  return <button className="icon-button notification-bell" aria-label="Notifications" title="Notifications"
    aria-expanded={open} aria-haspopup="dialog" aria-describedby={description}
    data-unread={!muted && !!count} onClick={inbox}>
    <Icon aria-hidden="true"/>
    <span id={description} hidden>{muted?'Muted':status}</span>
  </button>
}

const supportsAlerts=()=>typeof window.Notification==='function' && typeof Notification.requestPermission==='function'
function browserAlert(message:string) {
  const alert=new Notification('LiftFolio',{body:message,tag:'liftfolio-update'})
  alert.onclick=()=>{window.focus();alert.close()}
  return alert
}

function Options({prefs,configure,mute,temporary,problem,setProblem}:{
  prefs:Preferences,configure:(changes:Delivery)=>void,mute:()=>void,temporary:boolean,
  problem:string,setProblem:(message:string)=>void
}) {
  const [asking,setAsking]=useState(false)
  const available=supportsAlerts()
  const allowed=available && Notification.permission==='granted'
  const enabled=prefs.browser && allowed
  const denied=available && Notification.permission==='denied'
  const disabled=prefs.disabled??[]
  async function toggleBrowser() {
    setProblem('')
    if (enabled) return configure({browser:false})
    setAsking(true)
    try {
      // Only ask in direct response to a user action. Some mobile browsers
      // expose the API but cannot display a page-created notification.
      const permission=allowed?'granted':await Notification.requestPermission()
      if (permission!=='granted') {
        setProblem('Alerts are off. Allow notifications in your browser settings to try again.')
        return
      }
      const test=browserAlert('Browser alerts are on while LiftFolio is open.')
      window.setTimeout(()=>test.close(),5000)
      configure({browser:true})
    } catch {
      setProblem('This browser can’t show alerts. You can use in-app banners instead.')
    } finally { setAsking(false) }
  }
  return <div className="stack notification-options">
    <div><h3>Delivery</h3>
      <p className="muted">Selected updates appear in your inbox. These choices apply to your account in this browser.</p>
      <label className="check"><input type="checkbox" checked={!prefs.muted} onChange={mute}/>Unread dot on the bell</label>
      <label className="check"><input type="checkbox" checked={!!prefs.banners}
        onChange={event=>configure({banners:event.target.checked})}/>In-app banners</label>
      <label className="check"><input type="checkbox" disabled={!available || denied || asking}
        checked={!!enabled} onChange={toggleBrowser}/>Browser alerts</label>
      <small>{!available?'This browser doesn’t support alerts. Use in-app banners here.':
        denied?'Alerts are blocked. You can allow them in your browser settings.':
        'While LiftFolio is open, this browser can show a private alert without names or message text.'}</small>
      {problem && <p role="status" className="problem">{problem}</p>}
    </div>
    <div><h3>Notify me about</h3>
      {(Object.keys(topics) as Topic[]).map(topic=><label className="check" key={topic}>
        <input type="checkbox" checked={!disabled.includes(topic)} onChange={event=>configure({
          disabled:event.target.checked ? disabled.filter(item=>item!==topic) : [...disabled,topic]
        })}/>{topics[topic]}
      </label>)}
      <small>Turning off an update hides it from Notifications. Your messages and activity stay available in the app.</small>
    </div>
    {temporary && <p role="status" className="problem">Storage is unavailable. Changes will last for this session only.</p>}
  </div>
}

type Props={social:Social,go:ScreenProps['go'],children:ReactNode}

export function Notifications({social,go,children}:Props) {
  const {uid,challenges,contacts,loading,error}=social
  const chat=useChat(social)
  const [store]=useState(()=>noticeStore(uid))
  const [prefs,setPrefs]=useState(store.read)
  const [panel,setPanel]=useState<Panel>(null)
  const [fromInbox,setFromInbox]=useState(false)
  const [room,setRoom]=useState('')
  const [unreadOnly,setUnreadOnly]=useState(false)
  const [day,setDay]=useState(()=>today())
  const [problem,setProblem]=useState('')
  const [banner,setBanner]=useState<string>()
  const [started]=useState(Date.now)
  const prior=useRef<Set<string>|null>(null)
  const alert=useRef<Notification|null>(null)
  const read=useCallback((events:string[])=>setPrefs(store.update(events)),[store])
  const mute=()=>setPrefs(store.update([],!prefs.muted))
  const configure=(changes:Delivery)=>setPrefs(store.configure(changes))
  const openInbox=()=>{setDay(today());setBanner(undefined);setUnreadOnly(false);setPanel('inbox')}
  function messages(key='') {setRoom(key);setPanel('chat');setBanner(undefined)}
  function preferences() {setFromInbox(panel==='inbox');setPanel('settings')}
  function close() {setPanel(null)}
  useEffect(()=>{
    const refresh=()=>setDay(today())
    const sync=(event:StorageEvent)=>{
      if (event.key===store.key || event.key===null) setPrefs(store.read())
    }
    const timer=window.setInterval(refresh,60000)
    window.addEventListener('focus',refresh)
    window.addEventListener('storage',sync)
    return ()=>{
      window.clearInterval(timer)
      window.removeEventListener('focus',refresh)
      window.removeEventListener('storage',sync)
      alert.current?.close()
    }
  },[store])
  useEffect(()=>{
    if (loading || error || !social.profile) return
    const results=store.rememberResults(challenges,day)
    const peers=store.connections(contacts)
    if (peers || results) setPrefs((peers || results)!)
  },[challenges,contacts,day,loading,error,store,social.profile])
  const items=useMemo(()=>error ? [] : updatesFor(uid,contacts,prefs.sent??[],chat.rooms,
    challengeNotices(challenges,uid,day,rankings,prefs.early)),
    [challenges,contacts,uid,day,error,prefs.early,prefs.sent,chat.rooms])
  const seen=useMemo(()=>new Set(prefs.read),[prefs.read])
  const rows=useMemo(()=>inboxRows(items,seen,prefs.disabled),[items,seen,prefs.disabled])
  const count=rows.filter(row=>row.unread).length
  const status=count?count+' unread':'All caught up'
  const visibleBanner=rows.find(row=>row.key===banner && row.unread)
  useEffect(()=>{
    if (error || !social.profile) {prior.current=null; return}
    if (loading) return
    const old=prior.current
    prior.current=new Set(items.flatMap(item=>item.events))
    if (!old) return
    const fresh=rows.find(row=>row.unread && row.events.some(id=>!old.has(id) && !seen.has(id)) &&
      (!row.room || (row.at??0)>=started) && (document.hidden || panel!=='chat' || room!==row.room))
    if (!fresh || (!document.hidden && panel==='inbox')) return
    if (prefs.banners && !document.hidden && !panel) setBanner(fresh.key)
    if (prefs.browser && supportsAlerts() && Notification.permission==='granted') {
      try {
        alert.current?.close()
        alert.current=browserAlert(fresh.room?'You have a new message.':'You have a new notification.')
        alert.current.onclick=()=>{
          window.focus()
          alert.current?.close()
          if (!document.querySelector('dialog[open]')) openInbox()
        }
      } catch {
        setPrefs(store.configure({browser:false}))
        setProblem('Browser alerts were unavailable. You can still use in-app banners.')
      }
    }
  },[items,rows,seen,loading,error,social.profile,room,panel,prefs.banners,prefs.browser,started,store])
  useEffect(()=>{
    if (!banner) return
    const timer=window.setTimeout(()=>setBanner(undefined),5000)
    return ()=>window.clearTimeout(timer)
  },[banner])
  function visit(row:Update) {
    if (row.room) return messages(row.room)
    read(row.events)
    close()
    if (row.challenge) return go('challenges',row.challenge)
    go('friends',row.topic==='activity' ? row.shared?'shared':'received' : row.key.startsWith('request:')?'requests':'list')
  }
  const controls={messages,preferences,inbox:openInbox,count,muted:prefs.muted,open:panel==='inbox',
    status:error?'Unavailable':loading?'Checking for updates':status}
  return <Communication.Provider value={controls}>
    {children}
    {visibleBanner && prefs.banners && !panel && <div role="status" className="notification-banner">
      <button onClick={openInbox}><Bell size={18}/> {visibleBanner.room?'New message':'New notification'}</button>
      <button className="icon-button" aria-label="Dismiss notification" onClick={()=>setBanner(undefined)}><X size={16}/></button>
    </div>}
    {panel && <Suspense fallback={<span role="status" className="toast">Opening…</span>}>
      {panel==='chat' ? <ChatSheet chat={chat} uid={uid} roomKey={room} read={read} seen={seen} select={setRoom} close={close}/> :
        panel==='settings' ? <Sheet title="Notification settings" close={()=>fromInbox?openInbox():close()}>
          <Options prefs={prefs} configure={configure} mute={mute} temporary={store.temporary()} problem={problem} setProblem={setProblem}/>
          <button className="button primary notification-done" onClick={()=>fromInbox?openInbox():close()}>Done</button>
        </Sheet> :
        <Sheet title="Notifications" close={close}>
          <div className="stack notification-inbox">
            <div className="row notification-tools">
              <button className="button" onClick={()=>messages()}><MessageCircle size={17}/>Messages</button>
              <button className="icon-button" aria-label="Notification settings" title="Notification settings" onClick={preferences}><Settings size={20}/></button>
            </div>
            {error ? <p className="problem" role="alert">{error} <button className="text-link" onClick={social.retry}>Retry</button></p> :
              loading && !rows.length ? <p role="status">Checking for updates…</p> : <>
                <div className="row">
                  <strong aria-live="polite">{status}</strong>
                  <button className="text-link" disabled={!count} onClick={()=>read(rows.flatMap(row=>row.events))}>Mark all read</button>
                </div>
                {rows.length>0 && <div className="train-segment" role="group" aria-label="Show notifications">
                  <button aria-pressed={!unreadOnly} onClick={()=>setUnreadOnly(false)}>All</button>
                  <button aria-pressed={unreadOnly} onClick={()=>setUnreadOnly(true)}>Unread</button>
                </div>}
                {!rows.length ? <p className="muted">{prefs.disabled?.length===Object.keys(topics).length ?
                  'All notification categories are off.' : 'Messages, friend requests, shared activities and challenge updates will appear here.'}</p> :
                  unreadOnly && !count ? <p className="muted">No unread notifications.</p> :
                  <div className="notice-list">
                    {rows.filter(row=>!unreadOnly || row.unread).map(row=>{
                      const Icon=icons[row.topic]
                      return <button className="list-link" key={row.key} data-unread={row.unread} onClick={()=>visit(row)}>
                        <Icon size={20} aria-hidden="true"/>
                        <span><strong dir="auto">{row.title}</strong>
                          <span>{row.unread && <b>New · </b>}{row.message}</span>
                          {row.dates && <small>{shortDate(row.dates[0])} – {shortDate(row.dates[1])}</small>}
                          {row.at && <small>{new Date(row.at).toLocaleString(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})}</small>}
                        </span><ChevronRight size={17} aria-hidden="true"/>
                      </button>
                    })}
                  </div>}
              </>}
            {chat.error && <p role="status">{chat.error} <button className="text-link" onClick={chat.retry}>Retry</button></p>}
            <div className="row">
              <label className="check"><input type="checkbox" checked={prefs.muted} onChange={mute}/>Mute notification dot</label>
              <button className="text-link" onClick={()=>{close();go('challenges')}}>All challenges</button>
            </div>
            {store.temporary() && <p role="status" className="problem">Storage is unavailable. Changes will last for this session only.</p>}
          </div>
        </Sheet>}
    </Suspense>}
  </Communication.Provider>
}
