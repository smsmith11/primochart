// Increment a tip's revision when the workflow changes. A member who chose
// “Don’t show again” stays opted out even if that particular tip is revised.
export const featureTips = {
  calendar: {title:'Calendar', revision:1, text:'Tap the year to jump to an earlier one, then pick a month. Progress follows your selection.'},
  repeat: {title:'Repeat workout', revision:1, text:'Search by exercise to find a workout or routine. You can also search past workouts by date.'},
  groups: {title:'Exercise groups', revision:1, text:'Select as many groups as you like. A group you create here is selected automatically.'},
  zones: {title:'Heart rate', revision:1, text:'Use your watch’s time in each zone. An average heart rate can’t tell you how long you spent in a zone.'},
  comparison: {title:'Exercise comparison', revision:1, text:'Tap or drag across the chart to compare weeks. A gap means there’s no matching entry for that week.'},
  scoring: {title:'Heart rate scoring', revision:1, text:'Check the 30-minute example before creating your challenge. Everyone uses the same rates, and they lock when you create it.'}
} as const

export type Feature = keyof typeof featureTips
export const release = 'contextual-guidance-1'
export type Preferences = { suggestions:boolean, tips:boolean, updates:boolean }
type StorageAccess = Pick<Storage, 'getItem'|'setItem'|'removeItem'>

export function guidanceStore(uid:string, storage?:StorageAccess) {
  const id = encodeURIComponent(uid)
  const prefix = 'liftfolio:guidance:v1:' + id + ':'
  const tourKey = 'liftfolio:tour:v1:' + id
  const miniPrefix = 'liftfolio:mini:v1:' + id + ':'
  const fallback = new Map<string, string|null>()
  function get(name:string) {
    const key = prefix + name
    if (fallback.has(key)) return fallback.get(key)
    try { return (storage ?? localStorage).getItem(key) }
    catch { return null }
  }
  function write(key:string, value:string|null) {
    try {
      const target = storage ?? localStorage
      if (value === null) target.removeItem(key)
      else target.setItem(key, value)
      fallback.delete(key)
      return true
    } catch {
      fallback.set(key,value)
      return false
    }
  }
  return {
    tourKey, miniPrefix,
    preferences():Preferences {
      return {suggestions:get('suggestions') !== 'off', tips:get('tips') !== 'off', updates:get('updates') !== 'off'}
    },
    setOption(option:keyof Preferences, on:boolean) {
      return write(prefix + option, on ? null : 'off')
    },
    unread:() => get('release') !== release,
    readRelease:() => write(prefix + 'release', release),
    shouldShow(topic:Feature) {
      const value = get('tip:' + topic)
      return value !== 'never' && value !== String(featureTips[topic].revision)
    },
    seen(topic:Feature, permanent = false) {
      if (permanent || this.shouldShow(topic)) {
        write(prefix + 'tip:' + topic, permanent ? 'never' : String(featureTips[topic].revision))
      }
    },
    reset(tabs:readonly string[]) {
      // Clear only the current account's tutorial history. Preferences, release
      // notices, workouts, unsynced drafts and other accounts are independent.
      const keys = [tourKey, ...tabs.map(tab => miniPrefix + tab),
        ...Object.keys(featureTips).map(topic => prefix + 'tip:' + topic)]
      let saved = true
      for (const key of keys) if (!write(key, null)) saved = false
      return saved
    }
  }
}
