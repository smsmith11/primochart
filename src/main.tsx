import '@fontsource-variable/inter'
import './base.css'
import {Component, lazy, Suspense, useEffect, useState, type ReactNode} from 'react'
import {createRoot} from 'react-dom/client'
import {Launch, SignIn, Verify} from './Access'
import {observeAccount, type Account} from './auth'
import {monitor, recordFailure} from './diagnostics'
import {Diagnostics} from './Help'

const PrivateApp = lazy(() => import('./PrivateApp'))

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
  useEffect(()=>{if(!account)document.title='Sign in · Liftfolio'},[account])
  if(account===undefined)return slow?<Launch><button className="button" onClick={()=>location.reload()}>Retry connection</button></Launch>:<Launch/>
  if(!account)return <SignIn deliveryFailed={setFailedAddress}/>
  if(!account.emailVerified)return <Verify key={account.uid} account={account} onChange={setAccount}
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
monitor()
createRoot(document.getElementById('root')!).render(<AppBoundary><App/></AppBoundary>)
