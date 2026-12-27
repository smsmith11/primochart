import type {Tab} from './types'
import {Activity, ChartNoAxesCombined, Dumbbell, FolderClosed, History, Settings, Trophy, Users} from 'lucide-react'

export const miniTutorials = {
  exercises:{label:'Exercises', icon:Dumbbell, tone:'blue', blurb:'Measurements, groups and favorites', steps:[
    ['Choose an exercise','Search your library before adding a lift. If it’s missing, New exercise opens the setup form.'],
    ['Choose what you measure','For assisted dips, choose Assisted weight + reps. At the same reps, less assistance means you’re lifting more of your own weight.'],
    ['Organize your library','Select all the groups that fit. Use Create/Edit Groups for several exercises at once. Star your favorites in the library.']
  ]},
  routines:{label:'Routines', icon:FolderClosed, tone:'violet', blurb:'Create, edit and repeat a routine', steps:[
    ['Save a training day','Choose New routine, name it and add exercises. Set optional targets for sets, reps, weight and rest.'],
    ['Set your exercise order','Drag the handles or use the arrows to put exercises in order. Choose Superset or circuit to group them into rounds.'],
    ['Use it again','Save your routine and choose Schedule routine for a single date or a weekly plan. Start it from Home and check off each set you finish.']
  ]},
  history:{label:'History', icon:History, tone:'green', blurb:'Find and correct past workouts', steps:[
    ['Find a training day','History opens in Month view. Blue dots mark strength sessions and green dots mark cardio. Choose a date to narrow the list.'],
    ['Correct a workout','Open a session and choose Edit workout to change its name, date, duration or notes. Then save your changes.'],
    ['Remove the right entry','Open the three-dot menu and choose Delete workout. Check the name before you confirm. If you make a mistake, choose Undo.']
  ]},
  cardio:{label:'Cardio', icon:Activity, tone:'coral', blurb:'GPS, distance and heart rate', steps:[
    ['Pick your activity','Start with an activity such as Running. Choose Outdoors to track a route, or enter a treadmill session manually.'],
    ['Measure distance','Track outdoors uses GPS with your permission. Keep LiftFolio visible while tracking, then review the time and distance before saving.'],
    ['Include heart rate','Connect a compatible monitor where supported, or enter minutes per zone. Averages alone can’t show time in each zone.']
  ]},
  progress:{label:'Progress', icon:ChartNoAxesCombined, tone:'blue', blurb:'Weekly goals, charts and records', steps:[
    ['Set weekly goals','Choose Edit goals to set workout, set and cardio targets. The rings follow the week you select on the calendar.'],
    ['Compare two exercises','Choose two exercises and a measurement. The dots show your weekly results. Change the time range to see a longer trend.'],
    ['Read a personal record','The gold medal marks your best performances. Open an exercise to see the sets behind the record and compare earlier results.']
  ]},
  challenges:{label:'Challenges', icon:Trophy, tone:'gold', blurb:'Individual and team competitions', steps:[
    ['Choose a challenge','Open New challenge to compete individually, support a shared goal or play Team vs. Team.'],
    ['Choose what counts','Pick a metric and dates. For Heart rate, set each zone’s points per minute before starting. The point values stay fixed during the challenge.'],
    ['Invite your teams','Assign friends to teams and review the challenge before sending invitations. The standings show scores while your workout logs stay private.']
  ]},
  friends:{label:'Friends', icon:Users, tone:'violet', blurb:'Social profile, requests and privacy', steps:[
    ['Choose how friends see you','Set up an optional social profile with a display name and username. Turn on Allow friend requests when you want to be found.'],
    ['Find a training partner','Use Find friends and enter their exact username. Check the profile before sending a request.'],
    ['Control your connections','Accept or decline requests. Use a friend’s menu to remove or block them. Friends can’t see your workout log.']
  ]},
  settings:{label:'Settings', icon:Settings, tone:'slate', blurb:'Preferences, backups and security', steps:[
    ['Make LiftFolio yours','Open Profile and preferences from your avatar to choose units, appearance and your default rest time.'],
    ['Keep a backup','Export a copy of your log before importing another. Check the dates and workout counts before you confirm a replacement.'],
    ['Manage account access','Use Account security to update your email or password. Sign out when you finish on a shared device.']
  ]}
} as const

export type MiniTab = keyof typeof miniTutorials
export const miniTabs = Object.keys(miniTutorials) as MiniTab[]
export function isMiniTab(tab:Tab): tab is MiniTab {
  return Object.hasOwn(miniTutorials, tab)
}

export type MiniStatus = { step?:number, done?:boolean, muted?:boolean }
export type MiniProgress = Partial<Record<MiniTab, MiniStatus>>

// Keep bookmarks separate from the workout log, the welcome tour and other
// accounts. Each topic gets its own key so two tabs can update different guides.
export function readMiniProgress(prefix:string, read = (key:string) => localStorage.getItem(key)) {
  const result:MiniProgress = {}
  for (const tab of miniTabs) {
    try {
      const raw = read(prefix + tab)
      if (!raw) continue
      const status = JSON.parse(raw)
      const step = status?.step
      result[tab] = {
        done:status?.done === true, muted:status?.muted === true,
        step:Number.isInteger(step) && step >= 0 && step < miniTutorials[tab].steps.length ? step : undefined
      }
    } catch { /* A bad or unavailable bookmark doesn't block the other guides. */ }
  }
  return result
}
