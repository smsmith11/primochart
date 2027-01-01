import { useEffect, useRef, useState, type ReactNode, type FormEvent } from 'react'
import { ArrowLeft, ArrowRight, Eye, EyeOff, KeyRound, LockKeyhole, Mail, MailCheck, RotateCw, UserRound } from 'lucide-react'
import {
  createAccount, errorMessage, refreshAccount, resetPassword, sendVerification, signIn,
  signInGoogle, signOut, type Account
} from './auth'
import type { Log } from './types'
import { verificationChannel } from './emailAction'
import { LegalLinks } from './Help'
import icon from '../icons/liftfolio-12a.svg'

export function Brand() {
  return <span className="brand">
    <img alt="" src={icon} width="35" height="35" />
    <span className="brand-name">LiftFolio</span>
  </span>
}

export function Launch({children}: {children?: ReactNode}) {
  return <main className="launch"><Brand/>
    {children || <span role="status">Opening your account…</span>}</main>
}

export function AccessFrame({children}: {children:ReactNode}) {
  return <main className="access">
    <div className="access-art">
      <Brand />
      <div className="tagline">Log your workouts.<br/><span>See your progress.</span></div>
    </div>
    <div className="access-panel">
      <div className="access-inner">{children}</div>
      <LegalLinks />
    </div>
  </main>
}

export function PasswordField({name='password', label='Password', create=false, errorId}: {
  name?:string, label?:string, create?:boolean, errorId?:string
}) {
  const [visible,setVisible] = useState(false)
  return <div className="pass-field">
    <label htmlFor={name}>{label}</label>
    <div className="input-icon"><LockKeyhole size={18}/>
      <input id={name} name={name} type={visible ? 'text' : 'password'} placeholder={create ? 'At least 6 characters' : 'Enter your password'}
        aria-invalid={errorId ? true : undefined} aria-describedby={errorId}
        autoComplete={create ? 'new-password' : 'current-password'} required minLength={create ? 6 : undefined} />
      <button type="button" className="icon-button" aria-label={(visible?'Hide ':'Show ') + label.toLowerCase()}
        onClick={()=>setVisible(!visible)}>{visible ? <EyeOff/> : <Eye/>}</button>
    </div>
  </div>
}

const accessModes = {
  signin: ['Welcome back', 'Sign in to your LiftFolio account.', 'Sign in'],
  register: ['Create an account', 'Start tracking your workouts and progress.', 'Create account'],
  reset: ['Reset your password', 'Enter your email and we’ll send you a reset link.', 'Send reset email']
} as const

export function SignIn({deliveryFailed,initialNotice=''}:{deliveryFailed:(email:string)=>void,initialNotice?:string}) {
  const [mode,setMode] = useState<keyof typeof accessModes>('signin')
  const [busy,setBusy] = useState(false)
  const [email,setEmail] = useState('')
  const [error,setError] = useState<{message:string,field?:'confirm'}>()
  const [notice,setNotice] = useState(initialNotice)
  const [title,description,action] = accessModes[mode]
  const heading=useRef<HTMLHeadingElement>(null)
  const previousMode=useRef(mode)
  useEffect(()=>{
    // The link that changed forms may have disappeared. Announce the new
    // heading and let the next Tab reach the first field without opening a keyboard.
    if (previousMode.current!==mode) heading.current?.focus()
    previousMode.current=mode
  },[mode])
  useEffect(()=>{
    if (error?.field) document.getElementById(error.field)?.focus()
  },[error])
  function switchMode(next:typeof mode) {
    setMode(next)
    setError(undefined)
    setNotice('')
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const data = new FormData(event.currentTarget)
    const password = String(data.get('password') || '')
    if (mode==='register' && password !== data.get('confirm')) {
      setError({message:'Enter the same password in both fields.',field:'confirm'})
      return
    }
    setBusy(true)
    setError(undefined)
    setNotice('')
    try {
      if (mode === 'reset') {
        await resetPassword(email.trim())
        switchMode('signin')
        setNotice('If an account exists for that address, a password reset email is on its way.')
      } else if (mode === 'register') {
        await createAccount(email.trim(),password)
      } else await signIn(email.trim(),password)
    } catch (error) {
      // Firebase can sign a new user in before the verification email fails.
      if ((error as {code?:string}).code==='auth/verification-delivery') deliveryFailed(email.trim())
      else setError({message:errorMessage(error)})
    }
    finally { setBusy(false) }
  }
  async function google() {
    setBusy(true)
    setError(undefined)
    try { await signInGoogle() }
    catch (error) { setError({message:errorMessage(error)}) }
    finally { setBusy(false) }
  }
  return <AccessFrame>
    <header><h1 ref={heading} tabIndex={-1}>{title}</h1><p>{description}</p>
      {import.meta.env.VITE_USE_EMULATORS==='true' && <p className="demo-label">Local demo · Use test credentials only</p>}
    </header>
    <form key={mode} onSubmit={submit} method="post" className="access-form" onInput={event=>{
      if (error?.field && event.target instanceof HTMLInputElement && event.target.name!=='email') setError(undefined)
    }}>
      <label>Email address
        <span className="input-icon"><Mail size={18}/><input type="email" name="email" placeholder="you@example.com"
          autoComplete="username" autoCapitalize="none" spellCheck={false} required value={email} onChange={e=>setEmail(e.target.value)} /></span>
      </label>
      {mode !== 'reset' && <PasswordField create={mode === 'register'}/>}
      {mode === 'register' && <PasswordField name="confirm" label="Confirm password" create
        errorId={error?.field==='confirm'?'access-error':undefined}/>}
      {mode === 'signin' && <button type="button" className="text-link forgot" disabled={busy} onClick={()=>switchMode('reset')}>Forgot password?</button>}
      {error && <p id="access-error" role="alert" className="problem">{error.message}</p>}
      {notice && <p role="status" className="notice-inline">{notice}</p>}
      <button type="submit" className="button primary" disabled={busy}>{busy?'Please wait…':action}<ArrowRight size={19}/></button>
    </form>
    {mode!=='reset' && import.meta.env.VITE_GOOGLE_SIGN_IN === 'true' && <>
      <div className="or-rule">or</div>
      <button className="button google-button" onClick={google} disabled={busy}><KeyRound size={19}/>Continue with Google</button>
    </>}
    <div className="access-switch">{mode === 'signin' ? <>New to LiftFolio? <button className="text-link" disabled={busy} onClick={()=>switchMode('register')}>Create an account</button></> :
      <button className="text-link" disabled={busy} onClick={()=>switchMode('signin')}><ArrowLeft size={16}/>Back to sign in</button>}</div>
  </AccessFrame>
}

export function Verify({account,onChange,deliveryFailed,initialNotice=''}:{
  account:Account,onChange:(value:Account|null)=>void,deliveryFailed:boolean,initialNotice?:string
}) {
  const [message,setMessage] = useState(initialNotice)
  const [busy,setBusy] = useState(false)
  async function check(resend=false) {
    if (busy) return
    setBusy(true)
    try {
      if (resend) {
        await sendVerification()
        setMessage('Verification email sent. Check your inbox and spam folder.')
      } else {
        const next = await refreshAccount()
        if (!next || next.emailVerified) onChange(next)
        else setMessage('Your email is still unverified. Open the link in your inbox, then try again.')
      }
    } catch (error) { setMessage(errorMessage(error)) }
    finally { setBusy(false) }
  }
  useEffect(()=>{
    let stopped=false
    let checking=false
    async function checkOnReturn() {
      if (document.hidden || checking || stopped) return
      checking=true
      try {
        const next=await refreshAccount()
        if (!stopped && next?.uid===account.uid && next.emailVerified) onChange(next)
      } catch { /* Silent checks should not replace the resend status. */ }
      finally { checking=false }
    }
    const channel=verificationChannel()
    if (channel) channel.onmessage=event=>{if(event.data==='verified')void checkOnReturn()}
    // A link opened on another device cannot signal this tab. Check briefly
    // while visible, then rely on returning to the tab or the manual button.
    const timers=[8,20,40,80,160].map(seconds=>window.setTimeout(checkOnReturn,seconds*1000))
    document.addEventListener('visibilitychange',checkOnReturn)
    window.addEventListener('focus',checkOnReturn)
    window.addEventListener('pageshow',checkOnReturn)
    return ()=>{
      stopped=true
      channel?.close()
      timers.forEach(timer=>window.clearTimeout(timer))
      document.removeEventListener('visibilitychange',checkOnReturn)
      window.removeEventListener('focus',checkOnReturn)
      window.removeEventListener('pageshow',checkOnReturn)
    }
  },[account.uid,onChange])
  return <AccessFrame>
    <MailCheck className="access-symbol" size={36}/>
    <header><h1>Check your email</h1>
      <p>Open the link sent to <strong>{account.email}</strong>. Once verified, tap <strong>Continue</strong> or return to this tab to finish setup.</p></header>
    <div className="access-form">
      {deliveryFailed && !message && <p role="alert" className="problem">We couldn’t send the verification email. Try sending it again.</p>}
      {message && <p role="status">{message}</p>}
      <button className="button primary" disabled={busy} onClick={()=>check()}>I verified my email <ArrowRight/></button>
      <button className="button" disabled={busy} onClick={()=>check(true)}><RotateCw/>Resend verification email</button>
      <button className="text-link" onClick={()=>signOut().catch(error=>setMessage(errorMessage(error)))}>Sign out</button>
    </div>
  </AccessFrame>
}

export function Welcome({account,state,save}:{account: Account,state: Log,save:(next:Log)=>Promise<void>}) {
  const [error,setError] = useState('')
  const [busy,setBusy] = useState(false)
  async function complete(event:FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const data = new FormData(event.currentTarget)
    const name = String(data.get('name')).trim()
    if (!name) { setError('Enter a display name.'); return }
    const settings = {...state.settings, name, weightUnit:data.get('weight'), distanceUnit:data.get('distance'),
      appearance:data.get('appearance'), restSeconds:90, sound:true, autoRest:true, onboarded:true}
    const exercises = state.exercises.map(item=>({...item,unit:settings.weightUnit,distanceUnit:settings.distanceUnit}))
    setBusy(true)
    try { await save({...state,settings,exercises}) }
    catch (error) { setError(errorMessage(error)) }
    finally { setBusy(false) }
  }
  return <AccessFrame>
    <header><h1>Make it yours</h1><p>Choose how you’d like to track your workouts. You can change these preferences anytime.</p></header>
    <form className="access-form" onSubmit={complete}>
      <label>Display name<span className="input-icon"><UserRound size={18}/><input name="name" autoComplete="nickname" required maxLength={48} defaultValue={account.name || ''} placeholder="Your first name"/></span></label>
      <small>Friends and Challenges use this name. You can edit your social profile in Friends. Friend requests and activity sharing start off.</small>
      <div className="pair"><label>Weight<select name="weight"><option value="lb">Pounds (lb)</option><option value="kg">Kilograms (kg)</option></select></label>
        <label>Distance<select name="distance"><option value="mi">Miles (mi)</option><option value="km">Kilometers (km)</option></select></label></div>
      <label>Appearance<select name="appearance"><option value="system">Match device</option><option value="light">Light</option><option value="dark">Dark</option></select></label>
      {error && <p className="problem" role="alert">{error}</p>}
      <button className="button primary" disabled={busy}>{busy ? 'Saving…' : 'Continue'} <ArrowRight/></button>
      <button type="button" className="text-link" onClick={()=>signOut().catch(e=>setError(errorMessage(e)))}>Sign out</button>
    </form>
  </AccessFrame>
}
