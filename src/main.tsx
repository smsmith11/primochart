import '@fontsource-variable/inter'
import './base.css'
import {Component, lazy, Suspense, useEffect, useState, type ReactNode} from 'react'
import {createRoot} from 'react-dom/client'
import {AccessFrame, Launch, SignIn, Verify} from './Access'
import {app, emulate, errorMessage, observeAccount, refreshAccount, verifyEmailLink, type Account} from './auth'
import {emailAction, verificationChannel} from './emailAction'
import {monitor, recordFailure} from './diagnostics'
import {Diagnostics} from './Help'

const PrivateApp = lazy(() => import('./PrivateApp'))

function App({initialNotice=''}:{initialNotice?:string}) {
  const [account,setAccount]=useState<Account|null>()
  const [notice,setNotice]=useState(initialNotice)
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
  useEffect(()=>{if(!account)document.title='Sign in · Liftfolio'},[account])
  useEffect(()=>{if(account!==undefined)setNotice('')},[account])
  if(account===undefined)return slow?<Launch><button className="button" onClick={()=>location.reload()}>Retry connection</button></Launch>:<Launch/>
  if(!account)return <SignIn initialNotice={notice} deliveryFailed={setFailedAddress}/>
  if(!account.emailVerified)return <Verify key={account.uid} account={account} onChange={setAccount} initialNotice={notice}
    deliveryFailed={!!failedAddress && account.email.toLowerCase()===failedAddress.toLowerCase()}/>
  return <Suspense fallback={<Launch/>}><PrivateApp key={account.uid} account={account}/></Suspense>
}

class AppBoundary extends Component<{children:ReactNode}> {
  state={failed:false}
  static getDerivedStateFromError() { return {failed:true} }
  componentDidCatch() { recordFailure('screen'); this.forceUpdate() }
  render() {
    if(!this.state.failed)return this.props.children
    return <Launch><span role="alert">Liftfolio couldn’t display this screen.</span>
      <button className="button" onClick={()=>location.reload()}>Reload</button>
      <Diagnostics/>
      <a href="https://github.com/smsmith11/primochart/issues/new" target="_blank" rel="noreferrer">Report a problem</a></Launch>
  }
}
const root = createRoot(document.getElementById('root')!)
const show = (screen:ReactNode) => root.render(<AppBoundary>{screen}</AppBoundary>)
const invalidLink = 'This email link is invalid, expired or already used. Sign in or request a new link if needed.'

function notifySignupTab() {
  const channel = verificationChannel()
  channel?.postMessage('verified')
  channel?.close()
}

// The return URL is public. Only the restored session and its refreshed
// Firebase token can confirm verification and unlock setup.
async function resumeSignup() {
  show(<Launch><span role="status">Checking your account…</span></Launch>)
  try {
    const current = await refreshAccount()
    if (current?.emailVerified) {
      notifySignupTab()
      return show(<App/>)
    }
    const message = current
      ? 'This account is still unverified. Open the link sent to this account, then try again.'
      : 'Sign in with the account you created to finish setup, or return to your signup tab.'
    show(<App initialNotice={message}/>)
  } catch (error) {
    show(<App initialNotice={errorMessage(error)}/>)
  }
}

// Run once per navigation, before mounting the account observer. Never put an
// action code in storage, diagnostics, React state or a return URL.
async function openVerification(code:string) {
  show(<Launch><span role="status">Verifying your email…</span></Launch>)
  let verified = false
  try {
    if (await verifyEmailLink(code) === 'different') {
      show(<AccessFrame>
        <header><h1>Different account</h1><p>This link belongs to another account. Open it in the browser where you signed up, or sign out here and reopen the email link.</p></header>
        <button className="button primary" onClick={()=>show(<App/>)}>Return to Liftfolio</button>
      </AccessFrame>)
      return
    }
    verified = true
    notifySignupTab()
  } catch (error) {
    const reason = (error as {code?:string}).code
    if (reason !== 'auth/invalid-action-code' && reason !== 'auth/expired-action-code') {
      show(<AccessFrame>
        <header><h1>Couldn’t verify your email</h1><p role="alert">{errorMessage(error)}</p></header>
        <div className="access-form">
          <button className="button primary" onClick={()=>void openVerification(code)}>Try again</button>
          <button className="button" onClick={()=>show(<App/>)}>Return to Liftfolio</button>
        </div>
      </AccessFrame>)
      return
    }
  }
  // A second opening may find a used link but a newly verified session.
  // A failed refresh leaves the normal verification controls available.
  const current = await refreshAccount().catch(()=>null)
  const message = !verified ? invalidLink : current?.emailVerified ? '' :
    'Email verified. Return to the tab where you signed up, or sign in here to finish setup.'
  show(<App initialNotice={message}/>)
}

function start() {
  const action = emailAction(location.search, app.options.apiKey!, emulate
    ? 'http://127.0.0.1:9099/emulator/action'
    : 'https://' + app.options.authDomain + '/__/auth/action')
  if (!action) return show(<App/>)
  history.replaceState(history.state, '', location.pathname)
  if (action.kind === 'continue') return void resumeSignup()
  if (action.kind === 'hosted') return location.replace(action.url)
  if (action.kind === 'verify') return void openVerification(action.code)
  show(<App initialNotice={invalidLink}/>)
}
monitor()
start()
