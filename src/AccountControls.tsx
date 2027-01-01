import {useLayoutEffect, useState, type FormEvent} from 'react'
import {UserRound} from 'lucide-react'
import {type Account, changeEmail, changePassword, errorMessage} from './auth'
import {deleteAccount} from './cloud'
import {PasswordField} from './Access'
import type {Log} from './types'

export function Avatar({settings}:{settings:Log}) {
  const name = String(settings.name || '').trim()
  const initials = name.split(/\s+/).slice(0,2).map(word=>word[0]).join('').toUpperCase()
  return <span className="avatar">{typeof settings.avatar==='string' && settings.avatar.startsWith('data:image/jpeg;base64,')
    ? <img src={settings.avatar} alt=""/> : initials || <UserRound/>}</span>
}

export type Action='password'|'email'|'delete'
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
export type AccountActions=ReturnType<typeof useAccountActions>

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
      <p>It also removes your social profile, messages, connections, scores and any challenges you host for everyone involved.</p>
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
