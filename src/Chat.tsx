import {memo, useEffect, useRef, useState, type FormEvent} from 'react'
import {ArrowDown, ArrowLeft, MessageCircle, Send, Users} from 'lucide-react'
import {Sheet} from './TrainingControls'
import type {Chat, ChatMessage} from './useChat'
import './chat.css'

type Props = {
  chat:Chat
  uid:string
  roomKey:string
  select:(key:string)=>void
  close:()=>void
  read:(events:string[])=>void
  seen?:ReadonlySet<string>
}

const clock = new Intl.DateTimeFormat(undefined,{hour:'numeric',minute:'2-digit'})
const date = new Intl.DateTimeFormat(undefined,{month:'short',day:'numeric'})

function SentTime({at,compact=false}:{at:number,compact?:boolean}) {
  const sent = new Date(at)
  const today = sent.toDateString()===new Date().toDateString()
  return <time dateTime={sent.toISOString()} title={sent.toLocaleString()}>
    {today ? clock.format(sent) : compact ? date.format(sent) : date.format(sent)+' · '+clock.format(sent)}
  </time>
}

function Conversations({chat,uid,seen,select}:Props) {
  const rooms = [...chat.rooms].sort((a,b)=>
    (b.messages.at(-1)?.at ?? 0)-(a.messages.at(-1)?.at ?? 0) || a.title.localeCompare(b.title))
  if (!rooms.length) return <div className="chat-empty">
    <MessageCircle aria-hidden="true"/>
    <strong>No conversations yet</strong>
    <p>Connect with a friend or join a challenge to start chatting.</p>
  </div>
  return <div className="chat-list">
    {rooms.map(room=>{
      const last = room.messages.at(-1)
      const count = room.messages.filter(m=>m.uid!==uid && !seen?.has(m.id)).length
      const group = room.kind==='challenge'
      const author = last?.uid===uid ? 'You' : group ? last?.name : ''
      return <button key={room.key} className="list-link" onClick={()=>select(room.key)}>
        <span className="avatar" aria-hidden="true">{group ? <Users size={20}/> : Array.from(room.title)[0]?.toUpperCase()}</span>
        <span className="chat-preview">
          <strong dir="auto">{room.title}</strong>
          <small dir="auto">{last ? <>{author && <bdi>{author} · </bdi>}{last.text}</> :
            group ? 'Start a group chat' : 'Send a message'}</small>
        </span>
        <span className="chat-meta">
          <span className="sr-only">{group ? 'Challenge chat' : 'Direct message'}</span>
          {last && <SentTime at={last.at} compact/>}
          {!!count && <span className="chat-count">{count}<span className="sr-only"> unread</span></span>}
        </span>
      </button>
    })}
  </div>
}

const Conversation = memo(function Conversation({messages,uid,seen,read}:{messages:ChatMessage[]} & Pick<Props,'uid'|'seen'|'read'>) {
  const log = useRef<HTMLDivElement>(null)
  const reported = useRef(new Set<string>())
  const [away,setAway] = useState(false)
  const last = messages.at(-1)
  function latest() {
    if (log.current) log.current.scrollTop=log.current.scrollHeight
  }
  useEffect(()=>{
    if (!away) latest()
  },[last?.id,away])
  // Opening a chat must not clear earlier messages above the viewport.
  useEffect(()=>{
    if (!('IntersectionObserver' in window)) return
    const visible = new Set<string>()
    function report() {
      if (document.hidden || !log.current?.isConnected) return
      const ids = [...visible].filter(id=>!reported.current.has(id) && !seen?.has(id))
      if (!ids.length) return
      for (const id of ids) reported.current.add(id)
      read(ids)
    }
    const observer = new IntersectionObserver(entries=>{
      for (const entry of entries) {
        const id = (entry.target as HTMLElement).dataset.incoming!
        if (entry.isIntersecting && entry.intersectionRect.height>0) visible.add(id)
        else visible.delete(id)
      }
      report()
    },{threshold:0.01})
    log.current?.querySelectorAll('[data-incoming]').forEach(node=>observer.observe(node))
    document.addEventListener('visibilitychange',report)
    return ()=>{
      observer.disconnect()
      document.removeEventListener('visibilitychange',report)
    }
  },[messages,seen,read])
  return <div className="chat-scroll">
    <div ref={log} className="chat-log" role="log" tabIndex={0} aria-label="Conversation" onScroll={event=>{
      const el=event.currentTarget
      setAway(el.scrollHeight-el.scrollTop-el.clientHeight>48)
    }}>
      {!messages.length && <div className="chat-empty"><MessageCircle aria-hidden="true"/><strong>Start the conversation</strong></div>}
      {messages.map(m=>{
        const own=m.uid===uid
        return <div className="chat-row" key={m.id} data-own={own} data-incoming={own ? undefined : m.id}>
          <small><bdi>{own?'You':m.name}</bdi> · <SentTime at={m.at}/></small>
          <p dir="auto">{m.text}</p>
        </div>
      })}
    </div>
    {away && <button className="button chat-latest" onClick={latest}><ArrowDown aria-hidden="true"/>Latest</button>}
  </div>
})

function ChatWindow(props:Props) {
  const {chat,roomKey,select,close}=props
  const room = chat.rooms.find(item=>item.key===roomKey)
  // Drafts only live inside this sheet, scoped to the account and recipient.
  const [drafts,setDrafts] = useState(new Map<string,string>())
  const [busy,setBusy] = useState(false)
  const [error,setError] = useState('')
  const input=useRef<HTMLTextAreaElement>(null)
  const draft=drafts.get(roomKey) ?? ''
  function change(value:string) {
    setDrafts(previous=>new Map(previous).set(roomKey,value))
    setError('')
  }
  function navigate(key:string) {
    setError('')
    select(key)
  }
  async function send(event:FormEvent) {
    event.preventDefault()
    if (!room || busy || !draft.trim() || draft.length>800) return
    setBusy(true)
    setError('')
    try {
      await chat.send(room.key,draft.trim())
      change('')
      input.current?.focus()
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'Couldn’t send your message. Try again.')
    } finally { setBusy(false) }
  }
  return <Sheet key={roomKey} title={room?.title || 'Messages'} close={close} busy={busy}>
    <div className="chat-window">
      {roomKey && <div className="row">
        <button className="text-link" disabled={busy} onClick={()=>navigate('')} aria-label="Back to messages">
          <ArrowLeft size={17} aria-hidden="true"/>Messages
        </button>
        {room && <small>{room.kind==='direct' ? 'Direct message' : 'Challenge chat'}</small>}
      </div>}
      {chat.error && <div className="row">
        <p className="problem" role="alert">{chat.error}</p>
        <button className="text-link" disabled={busy} onClick={chat.retry}>Retry</button>
      </div>}
      {!roomKey ? <Conversations {...props} select={navigate}/> : !room ?
        <p className="muted" role="status">This conversation is unavailable.</p> : <>
          <small className="chat-audience">{room.kind==='direct'
            ? 'Only you and this friend can read this chat. It keeps the last 25 messages from each of you.'
            : 'All participants, including people who join later, can read the last 25 messages from each person.'}</small>
          <Conversation messages={room.messages} uid={props.uid} seen={props.seen} read={props.read}/>
          {error && <p className="problem" role="alert">{error}</p>}
          <form className="chat-compose" onSubmit={send}>
            <textarea ref={input} aria-label="Message" placeholder="Write a message…" dir="auto" rows={2} maxLength={800}
              value={draft} readOnly={busy} onChange={event=>change(event.target.value)}
              onKeyDown={event=>{
                if (event.key==='Enter' && (event.metaKey || event.ctrlKey) && !event.nativeEvent.isComposing) {
                  event.preventDefault()
                  event.currentTarget.form?.requestSubmit()
                }
              }}/>
            <button className="button primary" disabled={busy || !draft.trim() || draft.length>800}>
              <Send aria-hidden="true"/>{busy?'Sending…':'Send'}
            </button>
            {draft.length>=700 && <small role="status">{800-draft.length} characters left</small>}
          </form>
        </>}
    </div>
  </Sheet>
}

export function ChatSheet(props:Props) {
  return <ChatWindow key={props.uid} {...props}/>
}
