import {lazy, Suspense, useRef, useState, type ReactNode, useLayoutEffect} from 'react'
import {CircleHelp, Copy, ExternalLink, Share, X} from 'lucide-react'
import {diagnostics} from './diagnostics'

export function Modal({title,close,children,busy=false}:{title:string,close:()=>void,children:ReactNode,busy?:boolean}) {
  const ref=useRef<HTMLDialogElement>(null)
  useLayoutEffect(()=>{
    const node=ref.current!
    node.showModal()
    return ()=>node.close()
  },[])
  return <dialog ref={ref} aria-label={title} className="modal" onCancel={event=>{event.preventDefault();if(!busy)close()}}>
    <header className="row"><h2>{title}</h2><button type="button" className="icon-button" onClick={close} disabled={busy} aria-label="Close"><X/></button></header>
    <div className="stack">{children}</div>
  </dialog>
}

export function LegalLinks() {
  const [page,setPage] = useState('')
  return <div className="legal">
    <button onClick={()=>setPage('Privacy')}>Privacy</button>
    <button onClick={()=>setPage('Terms of use')}>Terms of use</button>
    <button onClick={()=>setPage('Help')}>Help</button>
    {page && <Modal title={page} close={()=>setPage('')}>
      {page==='Privacy' && <>
        <p>LiftFolio uses Google Firebase Authentication for your sign-in and email verification. It stores your profile, workout log, routines and settings in Cloud Firestore under your account. Your log syncs to devices signed in to that account.</p>
        <p>LiftFolio accesses location or motion only when you choose live cardio tracking and grant permission. It processes coordinates and motion readings on your device. Of that sensor data, only the totals you review are saved with your workout.</p>
        <p>When you import Apple Health steps, Shortcuts reads samples on your iPhone with your permission. LiftFolio uses the count you paste for the selected workout times. Saving the cardio entry stores the reviewed count with the rest of the entry.</p>
        <p>LiftFolio reads selected health files and Bluetooth heart rate samples on your device. Your account stores the daily totals you save and each saved activity’s zone times, source type, maximum and optional average heart rate. Raw samples, device names and original files stay out of your account. Your JSON backup includes these private totals.</p>
        <p>This browser remembers your session, tutorial preferences, progress and which tips and updates you’ve seen. It keeps recent recovery copies and temporarily stores unsent workout drafts for your account until they sync or you discard them. Sign out on shared devices. Downloads, tutorial settings, progress and device recovery copies may remain after you sign out.</p>
        <p>LiftFolio automatically creates a social profile with an editable name and username. Only friends and pending contacts see it by default. Friend requests start off. Allow friend requests to let verified users find you by exact username. Invitations share the challenge rules and selected exercise names. Creating or joining a challenge shares your display name, daily scores and totals with participants, including people who join later. Your email and workout log stay private.</p>
        <p>Participants can see scores in History after a challenge ends or is cancelled, even if you remove or block a friend. If you joined by invitation, choose Leave challenge to remove your scores from that round. Organizers can stop scoring for everyone but can’t leave or withdraw just their own scores.</p>
        <p>Firestore stores the last 25 messages per sender in each conversation. Direct chats are for confirmed friends. Removing or blocking a friend clears your direct chat. Participants who join a challenge can read its group messages, including earlier messages. Blocking hides each other’s group messages. Leaving or being removed deletes your messages in that round. When a challenge ends, its chat closes. Stored messages can remain until the sender leaves or the organizer deletes their account.</p>
        <p>This browser remembers notification settings and read status for each account. Browser alerts require your permission, use generic text and work while LiftFolio is open. Your workout backup excludes chats and notification settings.</p>
        <p>Activity sharing starts off. When you share a session, only the friends you select see its date, activity type and any set or cardio totals you choose to include. They can react to the summary. Your notes, photos and measurements stay private.</p>
        <p>Use Settings to export your log or delete your account. Deletion removes your social profile, messages, connections, scores, challenges you host, online log, sign-in and recovery copies on this device. A closed-account marker prevents old sessions from restoring your log. Backups you exported and copies on other devices are separate.</p>
        <p>GitHub Pages hosts the app. This tab keeps the time and type of up to ten recent errors for troubleshooting. A support report is shared only if you submit it. Keep personal information out of public reports.</p>
        <a href="https://firebase.google.com/support/privacy" target="_blank" rel="noreferrer">Firebase privacy information</a>
      </>}
      {page==='Terms of use' && <>
        <p>Use LiftFolio to record your own training. Keep your login private, use only accounts and data you control, and respect the availability of the service for others.</p>
        <p>You retain your workout records. LiftFolio processes them to save your log, show your progress, and synchronize your devices. Charts describe the information you enter.</p>
        <p>Availability depends on your internet connection and service limits. You can keep independent copies with Export backup and stop using the service by deleting your account.</p>
      </>}
      {page==='Help' && <Help/>}
    </Modal>}
  </div>
}

export function InstallHelp({compact=false}:{compact?:boolean}) {
  const chrome = /CriOS\//.test(navigator.userAgent)
  const iphone = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform==='MacIntel' && navigator.maxTouchPoints>1)
  const standalone = window.matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone
  const install = new URL('./?install=home-screen',location.href)
  const requested = new URL(location.href).searchParams.get('install')==='home-screen'
  const [closed,setClosed]=useState(false)
  const [copy,setCopy]=useState('')
  if(standalone || closed || (compact && (!iphone || (!chrome && !requested)))) return null
  return <section className="card stack install">
    <div className="row"><h2><Share size={17}/> {iphone?'Add to Home Screen':'Install LiftFolio'}</h2>
      {compact && <button className="icon-button" aria-label="Dismiss install help" onClick={()=>setClosed(true)}><X/></button>}</div>
    <p>{iphone ? 'Open Share, choose Add to Home Screen, then tap Add.' : 'In Safari on Mac, choose File → Add to Dock. On iPhone, use Share → Add to Home Screen.'}</p>
    {chrome && location.protocol==='https:' && <div className="actions">
      <a className="button primary" href={install.href.replace(/^https:/,'x-safari-https:')}>Open in Safari</a>
      <button className="button" onClick={async()=>{
        try { await navigator.clipboard.writeText(install.href); setCopy('Link copied. Paste it in Safari.') }
        catch { setCopy(install.href) }
      }}><Copy size={16}/>Copy link</button>
      {copy && <span role="status">{copy}</span>}
    </div>}
  </section>
}

export function Diagnostics() {
  const [status,setStatus]=useState('')
  const items=diagnostics()
  if(!items.length)return null
  const report=['LiftFolio 2.0',...items].join('\n')
  return <details><summary>Recent errors on this tab</summary>
    <p>This report stays on this device. It contains the app version, times in UTC and types of errors.</p>
    <pre className="diagnostics">{report}</pre>
    <button className="button" onClick={async()=>{
      try {await navigator.clipboard.writeText(report);setStatus('Report copied.')}
      catch {setStatus('Select and copy the text above.')}
    }}><Copy/>Copy report</button>
    {status && <p role="status">{status}</p>}
  </details>
}

const HelpArticles = lazy(() => import('./HelpArticles'))

export function Help() {
  return <>
    <Suspense fallback={<p role="status">Loading help articles…</p>}><HelpArticles/></Suspense>
    <InstallHelp/>
    <Diagnostics/>
    <div className="stack"><h3><CircleHelp size={17}/> Feedback and support</h3><p>Reports on GitHub are public. Leave out account details, workout data and passwords.</p>
      <a className="button" href="https://github.com/smsmith11/primochart/issues/new" target="_blank" rel="noreferrer">Report an issue or suggest a feature <ExternalLink size={16}/></a></div>
  </>
}
