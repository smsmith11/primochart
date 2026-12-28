// Increment a tip's revision when the workflow changes. A member who chose
// “Don’t show again” stays opted out even if that particular tip is revised.
export const featureTips = {
  calendar: {title:'Calendar', revision:1, text:'Tap the year to jump to an earlier one, then pick a month. Progress follows your selection.'},
  repeat: {title:'Repeat workout', revision:2, text:'Search by exercise or date. For a past strength workout, turn on Copy previous sets to bring back editable, unchecked sets.'},
  groupedSets: {title:'Grouped sets', revision:1, text:'For four identical sets of 25, enter 4 in Matching sets and 25 in Reps. Choose Edit by set to change just one.'},
  warmups: {title:'Warm-ups', revision:1, text:'Warm-ups count toward workout totals. Only working sets count toward records and comparisons. You can change the set type in History.'},
  scheduled: {title:'Scheduled workouts', revision:1, text:'Start a scheduled workout from Home on its training day. You can reschedule one date without moving the rest of a weekly plan.'},
  progression: {title:'Progression ideas', revision:1, text:'Turn on Show progression ideas for suggestions based on recent working sets. Your targets stay the same.'},
  sharing: {title:'Activity sharing', revision:1, text:'Friends you select can react to this summary. Your notes, body measurements and photos stay private.'},
  groups: {title:'Exercise groups', revision:1, text:'Select as many groups as you like. A group you create here is selected automatically.'},
  zones: {title:'Heart rate', revision:1, text:'Use your watch’s time in each zone. An average heart rate can’t tell you how long you spent in a zone.'},
  comparison: {title:'Exercise comparison', revision:1, text:'Tap or drag across the chart to compare weeks. A gap means there’s no matching entry for that week.'},
  scoring: {title:'Heart rate scoring', revision:1, text:'Check the 30-minute example before creating your challenge. Everyone uses the same rates, and they lock when you create it.'}
} as const

export type Feature = keyof typeof featureTips
export const release = 'expanded-tutorials-1'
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
