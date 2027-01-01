import {useEffect, useRef, useState} from 'react'
import {automaticProfile} from './profileDefaults'
import type {Social} from './socialTypes'

// Workspace mounts after verified sign-in and onboarding, keyed by uid.
// A missing profile must come from a confirmed snapshot. Never recreate one
// that disappeared during deletion on this or another signed-in device.
export function useProfileSetup(social:Social,displayName:string,paused:boolean) {
  const [failed,setFailed]=useState(false)
  const started=useRef(false)
  const existed=useRef(false)
  const {loading,error,profile,saveProfile}=social
  useEffect(()=>{
    if (profile) { existed.current=true; return }
    if (loading || error || paused || started.current || existed.current) return
    started.current=true
    // saveProfile reads the profile in a transaction and refuses to overwrite
    // a concurrent setup or a privacy choice made on another device.
    saveProfile(automaticProfile(displayName)).catch(()=>setFailed(true))
  },[loading,error,profile,paused,saveProfile,displayName])
  function retry() {
    if (paused) return
    existed.current=false
    started.current=false
    setFailed(false)
    social.retry()
  }
  return {failed:failed || (existed.current && !profile && !loading),retry}
}
