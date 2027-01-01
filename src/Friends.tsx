import {PageTitle} from './PageTitle'
import { useEffect, useId, useState, type FormEvent } from 'react'
import { ArrowLeft, Ellipsis, LockKeyhole, Search, Trophy, UserRound, UserRoundPlus, MessageCircle } from 'lucide-react'
import { Confirm, Sheet } from './TrainingControls'
import type { Contact, Profile, Social } from './socialTypes'
import type { Log } from './types'
import { FriendActivity } from './FriendActivity'
import {useCommunication} from './Notifications'
import './friends.css'

const usernameHint = 'Use 3–20 lowercase letters, numbers or underscores.'
const validUsername = (text:string) => /^[a-z0-9_]{3,20}$/.test(text)
const username = (text:string) => text.trim().replace(/^@/, '').toLowerCase()
const message = (error:unknown) => error instanceof Error && error.message ? error.message : 'Something went wrong. Please try again.'

function Identity({person}:{person:Pick<Profile,'name'|'handle'>}) {
  const initials = person.name.trim().split(/\s+/).slice(0,2).map(word=>Array.from(word)[0]).join('').toUpperCase()
  return <div className="friend-identity">
    <span className="avatar" aria-hidden="true">{initials || <UserRound size={19}/>}</span>
    <div><strong dir="auto">{person.name}</strong>{person.handle && <small>@{person.handle}</small>}</div>
  </div>
}

function ProfileForm({social,close}:{social:Social,close:()=>void}) {
  const hint = useId()
  const [initial] = useState(social.profile)
  const [name,setName] = useState(initial?.name ?? '')
  const [handle,setHandle] = useState(initial?.handle ?? '')
  const [allow,setAllow] = useState(initial?.discoverable ?? false)
  const [error,setError] = useState('')
  const [saving,setSaving] = useState(false)
  const changed = initial?.name !== social.profile?.name || initial?.handle !== social.profile?.handle ||
    initial?.discoverable !== social.profile?.discoverable
  async function save(event:FormEvent) {
    event.preventDefault()
    if (saving || changed) return
    if (!name.trim() || name.trim().length > 32) return setError('Enter a display name of up to 32 characters.')
    if (!validUsername(username(handle))) return setError(usernameHint)
    setSaving(true)
    setError('')
    try {
      await social.saveProfile({name:name.trim(), handle:username(handle), discoverable:allow})
      close()
    } catch (problem) { setError(message(problem)) }
    finally { setSaving(false) }
  }
  const form = <form className="stack friend-form" onSubmit={save} autoComplete="off">
    <label>Display name<input required value={name} maxLength={32} disabled={saving}
      onChange={event=>setName(event.target.value)} placeholder="A name your friends know"/></label>
    <label>Username<input required value={handle} disabled={saving} aria-describedby={hint}
      autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder="Choose a unique username"
      onChange={event=>setHandle(event.target.value.toLowerCase())} onBlur={()=>setHandle(username(handle))}/></label>
    <small id={hint}>{usernameHint}</small>
    <div className="friend-privacy">
      <label className="check"><input type="checkbox" checked={allow} disabled={saving}
        onChange={event=>setAllow(event.target.checked)} aria-describedby={hint+'-privacy'}/>Allow friend requests</label>
      <p id={hint+'-privacy'}>When this is on, people who enter your exact username can find you and send requests.
        {initial && ' Turning it off keeps your friends and pending invitations.'}</p>
    </div>
    <p className="friend-note"><LockKeyhole size={17} aria-hidden="true"/>Your email and workout log stay private.
      There’s no public directory. Challenge participants can see your display name and shared scores.</p>
    {changed && !saving && <p className="problem" role="alert">Your profile changed elsewhere. Reopen the editor to see the latest version.</p>}
    {error && <p className="problem" role="alert">{error}</p>}
    <div className="actions">
      <button className="button primary" disabled={saving || changed}>{saving?'Saving…':'Save changes'}</button>
      <button type="button" className="button" disabled={saving} onClick={close}>Cancel</button>
    </div>
  </form>
  return <Sheet title="Edit profile" close={()=>{if (!saving) close()}}>{form}</Sheet>
}

const statusText = {
  friends:'You’re already friends.', received:'You have a request from this person.',
  sent:'Your request is pending.', blocked:'You blocked this person.'
}

export function FindFriends({social,close}:{social:Social,close:()=>void}) {
  const hint = useId()
  const [query,setQuery] = useState('')
  const [result,setResult] = useState<Profile|null>()
  const [busy,setBusy] = useState<'search'|'send'|null>(null)
  const [error,setError] = useState('')
  const existing = social.contacts.find(contact=>contact.uid===result?.uid)
  async function search(event:FormEvent) {
    event.preventDefault()
    if (busy) return
    const handle = username(query)
    if (!validUsername(handle)) return setError(usernameHint)
    if (handle===social.profile?.handle) return setError('That’s your own username.')
    setBusy('search')
    setResult(undefined)
    setError('')
    try { setResult(await social.lookup(handle)) }
    catch (problem) { setError(message(problem)) }
    finally { setBusy(null) }
  }
  async function send() {
    if (!result || busy || existing) return
    setBusy('send')
    setError('')
    try { await social.connect(result.uid,'send'); close() }
    catch (problem) { setError(message(problem)); setBusy(null) }
  }
  return <Sheet title="Find friends" close={()=>{if (busy!=='send') close()}}>
    <div className="stack">
      <form onSubmit={search} className="stack friend-form" autoComplete="off">
        <label>Find by username<input type="search" value={query} required autoCapitalize="none" autoCorrect="off"
          spellCheck={false} placeholder="@username" disabled={!!busy} aria-describedby={hint}
          onChange={event=>{setQuery(event.target.value); setResult(undefined); setError('')}}/></label>
        <small id={hint}>Enter their exact username. They’ll need to allow friend requests.</small>
        <button className="button primary" disabled={!!busy}><Search aria-hidden="true"/>{busy==='search'?'Searching…':'Search'}</button>
      </form>
      {error && <p className="problem" role="alert">{error}</p>}
      <div role="status" className="friend-result">
        {result===null && <p className="muted">No match found. Check the username and ask your friend to turn on friend requests.</p>}
        {result && <>
          <Identity person={result}/>
          {existing ? <p className="muted">{statusText[existing.status]}</p> :
            <button className="button" disabled={!!busy} onClick={send}>{busy==='send'?'Sending…':'Send request'}</button>}
        </>}
      </div>
    </div>
  </Sheet>
}

const confirmations = {
  decline: {action:'Decline request', cancel:'Keep request', detail:'This removes the request. They can send a new one if you allow friend requests.'},
  cancel: {action:'Cancel request', cancel:'Keep request', detail:'This withdraws your friend request.'},
  remove: {action:'Remove friend', cancel:'Keep friend', detail:'You won’t be able to invite each other to new challenges until you’re friends again.'},
  block: {action:'Block', cancel:'Cancel', detail:'This ends your connection and stops new friend requests and challenge invites from this person.'}
}
type Confirmation = keyof typeof confirmations
type Panel = 'find'|'edit'|{person:Contact,action:'manage'|Confirmation}

export function Friends({social,state,back,challenges,focus}:{focus?:string,social:Social,state:Log,back:()=>void,challenges:()=>void}) {
  const {messages}=useCommunication()
  useEffect(()=>{
    if (focus) document.getElementById('friends-'+focus)?.scrollIntoView({block:'start'})
  },[focus])
  const [panel,setPanel] = useState<Panel|null>(null)
  const [pending,setPending] = useState('')
  const [error,setError] = useState('')
  const close = () => setPanel(null)
  const profile = social.profile
  const contacts = [...social.contacts].sort((a,b)=>a.name.localeCompare(b.name))
  const friends = contacts.filter(person=>person.status==='friends')
  const received = contacts.filter(person=>person.status==='received')
  const sent = contacts.filter(person=>person.status==='sent')
  const blocked = contacts.filter(person=>person.status==='blocked')
  async function update(person:Contact,action:'accept'|'unblock') {
    if (pending) return
    setPending(person.uid)
    setError('')
    try { await social.connect(person.uid,action) }
    catch (problem) { setError(message(problem)) }
    finally { setPending('') }
  }
  function list(people:Contact[]) {
    return <ul className="friend-list">{people.map(person=><li key={person.uid}>
      <Identity person={person}/>
      <div className="actions" role="group" aria-label={person.name}>
        {person.status==='received' && <>
          <button className="button primary" disabled={!!pending} onClick={()=>update(person,'accept')}>
            {pending===person.uid?'Accepting…':'Accept'}</button>
          <button className="button" disabled={!!pending} onClick={()=>setPanel({person,action:'decline'})}>Decline</button>
        </>}
        {person.status==='sent' && <button className="button" disabled={!!pending}
          onClick={()=>setPanel({person,action:'cancel'})}>Cancel request</button>}
        {person.status==='blocked' && <button className="button" disabled={!!pending}
          onClick={()=>update(person,'unblock')}>{pending===person.uid?'Unblocking…':'Unblock'}</button>}
        {person.status==='friends' && <button className="button" aria-label={'Message '+person.name}
          aria-haspopup="dialog" onClick={()=>messages('direct:'+person.uid)}><MessageCircle size={17}/>Message</button>}
        {(person.status==='friends'||person.status==='received') && <button className="icon-button"
          aria-label={'Manage '+person.name} aria-haspopup="dialog" disabled={!!pending}
          onClick={()=>setPanel({person,action:'manage'})}><Ellipsis aria-hidden="true"/></button>}
      </div>
    </li>)}</ul>
  }
  const selection = panel && typeof panel==='object' ? panel : null
  const confirm = selection && selection.action!=='manage' ? confirmations[selection.action] : null
  return <div className="friends-page stack">
    <div className="row">
      <button className="text-link" onClick={back}><ArrowLeft size={18} aria-hidden="true"/>Back</button>
      <button className="text-link" onClick={challenges}><Trophy size={18} aria-hidden="true"/>Challenges</button>
    </div>
    <div className="train-title">
      <PageTitle>Friends</PageTitle>
      <button className="button primary" onClick={()=>setPanel('find')} aria-haspopup="dialog">
        <UserRoundPlus aria-hidden="true"/>Find friends</button>
    </div>
    {profile && <section className="card stack friend-profile" aria-label="Your social profile">
      <div className="row">
        <Identity person={profile}/>
        <button className="button" aria-haspopup="dialog" onClick={()=>setPanel('edit')}>Edit profile</button>
      </div>
      <p className="muted">{profile.discoverable ? 'Friends can find you by your exact username.' :
        'Friend requests are off. You can still send requests.'}</p>
    </section>}
    {error && <p className="problem" role="alert">{error}</p>}
    {received.length>0 && <section id="friends-requests" className="card"><h2>Friend requests ({received.length})</h2>{list(received)}</section>}
    {friends.length>0 && <FriendActivity key={social.uid} focus={focus} uid={social.uid} friends={friends} state={state}/>}
    <section id="friends-list" className="card">
      <h2>Your friends ({friends.length})</h2>
      {friends.length ? list(friends) : <p className="muted">Find a friend by username to invite them to a challenge once they accept.</p>}
    </section>
    {sent.length>0 && <section className="card"><h2>Sent requests ({sent.length})</h2>{list(sent)}</section>}
    {blocked.length>0 && <details className="card"><summary>Blocked ({blocked.length})</summary>{list(blocked)}</details>}
    {panel==='edit' && <ProfileForm social={social} close={close}/>}
    {panel==='find' && <FindFriends social={social} close={close}/>}
    {selection?.action==='manage' && <Sheet title="Manage connection" close={close}>
      <div className="stack">
        <Identity person={selection.person}/>
        {selection.person.status==='friends' && <button className="button"
          onClick={()=>setPanel({...selection,action:'remove'})}>Remove friend</button>}
        <button className="button danger" onClick={()=>setPanel({...selection,action:'block'})}>Block</button>
      </div>
    </Sheet>}
    {selection && confirm && <Confirm title={confirm.action+'?'} action={confirm.action} cancelLabel={confirm.cancel} close={close}
      accept={()=>{
        if (selection.action==='manage' || !contacts.some(c=>c.uid===selection.person.uid && c.status===selection.person.status))
          throw new Error('This connection changed. Close this window to check its status.')
        return social.connect(selection.person.uid, selection.action)
      }}>
      <Identity person={selection.person}/>
      <p>{confirm.detail}</p>
      {(selection.action==='block'||selection.action==='remove') &&
        <p className="muted">This clears direct messages, activity posts and reactions between you. Blocking also hides each other’s messages in shared challenges. You can still see each other’s scores in shared challenges, including in History. Use Leave challenge to withdraw your scores from rounds you joined by invitation. Organizers can’t withdraw their scores separately.</p>}
    </Confirm>}
  </div>
}
