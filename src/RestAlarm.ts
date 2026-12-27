import {useEffect, useRef} from 'react'
import type {Log} from './types'
import {holdWorkoutScreen} from './workoutWake'

// Prepare audio when rest starts so a tap can unlock playback on mobile.
// A restored countdown may need another tap before the browser allows sound.
function restTone() {
  let audio:AudioContext | undefined
  function prepare() {
    try {
      if (document.hidden) {
        if (audio?.state==='running') void audio.suspend().catch(()=>{})
        return
      }
      audio ??= new AudioContext()
      if (audio.state==='suspended' || audio.state==='interrupted') void audio.resume().catch(()=>{})
    } catch { /* The visible reminder works without audio. */ }
  }
  function detach() {
    document.removeEventListener('click',prepare,true)
    document.removeEventListener('visibilitychange',prepare)
  }
  function close() {
    detach()
    if (audio && audio.state!=='closed') void audio.close().catch(()=>{})
    audio=undefined
  }
  function play() {
    detach()
    if (!audio || audio.state!=='running') return close()
    const oscillator = audio.createOscillator()
    const gain = audio.createGain()
    oscillator.frequency.value = 770
    oscillator.connect(gain).connect(audio.destination)
    gain.gain.value = 0.12
    gain.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + 0.65)
    oscillator.onended = close
    oscillator.start()
    oscillator.stop(audio.currentTime + 0.7)
  }
  prepare()
  document.addEventListener('click',prepare,true)
  document.addEventListener('visibilitychange',prepare)
  return {play,close}
}

export function RestAlarm({ draft, sound = true, vibration = false, keepAwake = false, notify }: {
  draft:Log | null, sound?:boolean, vibration?:boolean, keepAwake?:boolean, notify:(text:string)=>void
}) {
  const until = draft?.restUntil
  const awakeUntil = !keepAwake ? 0 : draft?.startedAt ? Infinity : until
  useEffect(() => {
    if (!(awakeUntil>Date.now()) || !navigator.wakeLock?.request) return
    const release=holdWorkoutScreen(navigator.wakeLock,document,window)
    const timeout=Number.isFinite(awakeUntil) ? window.setTimeout(release,awakeUntil-Date.now()) : undefined
    return () => { window.clearTimeout(timeout); release() }
  },[awakeUntil])

  const announced = useRef<number>(0)
  useEffect(() => {
    if (!until || until <= Date.now() || announced.current === until) return
    const tone=sound ? restTone() : undefined
    const alarm = setTimeout(() => {
      announced.current = until
      notify('Rest complete. Ready for your next set.')
      if (document.hidden) return tone?.close()
      try { tone?.play() } catch { tone?.close() }
      if (vibration) {
        try { navigator.vibrate?.([160,80,160]) } catch { /* Optional on supported devices. */ }
      }
    }, until - Date.now())
    return () => { clearTimeout(alarm); tone?.close() }
  }, [until, sound, vibration, notify])
  return null
}
