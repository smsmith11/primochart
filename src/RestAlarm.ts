import {useEffect, useRef} from 'react'
import type {Log} from './types'

function soundAlarm() {
  try {
    const audio = new AudioContext()
    const oscillator = audio.createOscillator()
    const gain = audio.createGain()
    oscillator.frequency.value = 770
    oscillator.connect(gain).connect(audio.destination)
    gain.gain.value = 0.12
    gain.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + 0.65)
    oscillator.start()
    oscillator.stop(audio.currentTime + 0.7)
    oscillator.onended = () => void audio.close()
  } catch { /* The visible reminder is available when the browser cannot play audio. */ }
}

export function RestAlarm({ draft, sound = true, notify }: {
  draft: Log | null, sound?: boolean, notify: (text: string) => void
}) {
  const until = draft?.restUntil
  const announced = useRef<number>(0)
  useEffect(() => {
    if (!until || until <= Date.now() || announced.current === until) return
    const alarm = setTimeout(() => {
      announced.current = until
      notify('Rest complete. Ready for your next set.')
      if (sound) soundAlarm()
    }, until - Date.now())
    return () => clearTimeout(alarm)
  }, [until, sound, notify])
  return null
}
