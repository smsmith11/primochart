import type {Tab} from './types'
import {
  Activity, CalendarDays, ChartNoAxesCombined, ChartSpline, Dumbbell, FolderClosed, History,
  Ruler, Settings, SlidersHorizontal, Target, Timer, Trophy, Users
} from 'lucide-react'

export const miniTutorials = {
  exercises:{label:'Exercises', icon:Dumbbell, tone:'blue', blurb:'Variations, favorites and custom order', steps:[
    ['Choose an exercise','For a variation, open Exercise settings and choose Duplicate exercise. It starts with an empty history. Set rest time for each lift during a workout.'],
    ['Choose what you measure','For assisted dips, choose Assisted Weight + reps. At the same reps, less assistance means you’re lifting more of your own weight.'],
    ['Organize your library','Star favorites and choose Sort → Custom to reorder lifts. Use Create/Edit Groups to put several exercises in a group at once.']
  ]},
  routines:{label:'Routines', icon:FolderClosed, tone:'violet', blurb:'Set targets, group lifts and schedule', steps:[
    ['Save a training day','Choose New routine, name it and add exercises. Set targets for sets, reps, weight and rest. Leave any target blank to decide later.'],
    ['Set your exercise order','Drag the handles or use the arrows. Choose Superset or circuit to group lifts into rounds. Automatic rest waits until each round ends.'],
    ['Use it again','Save the routine. Choose Schedule routine for a single date or a weekly plan. Start it from Home and check off each set you finish.']
  ]},
  history:{label:'History', icon:History, tone:'green', blurb:'Search, filter and correct workouts', steps:[
    ['Find a training day','History opens in Month view. Pick a date or choose Show all dates. Search names or notes and filter by Lifting or Cardio.'],
    ['Correct a workout','Open a session and choose Edit workout to change its name, date, duration or notes. Use the pencil beside a lift to edit sets.'],
    ['Recover a deleted workout','Check the workout name before you confirm Delete workout. Use Undo to bring it back. Older recovery copies are in Settings.']
  ]},
  cardio:{label:'Cardio', icon:Activity, tone:'coral', blurb:'Presets, GPS and Apple Health', steps:[
    ['Save a favorite activity','Pick Running and choose Outdoor or Treadmill. Save preset remembers the activity and location type. Each session starts fresh.'],
    ['Measure distance','Choose Outdoor and tap Track outdoors to use GPS. Keep LiftFolio visible. Choose Use tracked totals and review the entry before saving.'],
    ['Include heart rate','Open Heart rate zones. Import readings from Apple Health, use a compatible monitor or enter minutes per zone. An average alone won’t work.']
  ]},
  progress:{label:'Progress', icon:ChartNoAxesCombined, tone:'blue', blurb:'Weekly goals, charts and records', steps:[
    ['Set weekly goals','Choose Edit goals for workout, set and cardio targets. The rings follow the selected week. Use Personal goals for longer targets.'],
    ['Compare two exercises','Select two exercises and a measurement. Tap a week to compare results. Training insights also shows monthly trends by exercise.'],
    ['Read a personal record','Tap a record by the gold medal to compare earlier results. Milestones shows streaks and badges. Body measurements tracks private changes.']
  ]},
  challenges:{label:'Challenges', icon:Trophy, tone:'gold', blurb:'Team play, repeat rounds and results', steps:[
    ['Choose a challenge','In New challenge, play individually or Team vs. Team. For weekly or monthly rounds, set Repeat. Each round has its own invitation.'],
    ['Choose what counts','Pick a metric and dates. For Heart rate, set points per minute for each zone. Everyone uses the same rates throughout the challenge.'],
    ['Follow your teams','Assign friends and review the teams before inviting them. Open Group chat after joining. Open Challenges → History for lifetime stats.']
  ]},
  friends:{label:'Friends', icon:Users, tone:'violet', blurb:'Requests, private sharing and reactions', steps:[
    ['Choose how friends see you','Your profile is ready. Edit your username in Friends and turn on Allow friend requests when you want people to find you.'],
    ['Find a training partner','Enter their exact username in Find friends. Check the profile before sending a request. Tap Message to chat once they accept. Use their menu to remove or block them.'],
    ['Share on your terms','Choose Share activity to send a summary to selected friends. They can react. Your log stays private. Use Shared by me → Retract to remove a post.']
  ]},
  settings:{label:'Settings', icon:Settings, tone:'slate', blurb:'Preferences, backups and security', steps:[
    ['Make LiftFolio yours','Open Profile and preferences from your avatar to choose units, appearance and rest time. Notification settings controls your alerts.'],
    ['Protect your latest edits','Export a backup before restoring a log. If another device saves changes during review, recheck the counts and current draft before replacing it.'],
    ['Manage account access','If you sign in with a password, use Account security to change it or your email. On shared devices, choose Sign out beside your profile.']
  ]},
  tools:{label:'Workout tools', icon:Timer, tone:'blue', blurb:'Timers, grouped sets and warm-ups', steps:[
    ['Start on your time','Start the workout clock when you’re ready. Tap the Rest time to adjust the countdown. Full screen keeps both timers in view.'],
    ['Log matching sets together','For four sets of 25, enter 4 in Sets and 25 in Reps. If the last set differs, choose Edit by set to adjust it separately.'],
    ['Mark a warm-up','Tap Working set to mark a warm-up. It counts toward totals but stays out of records. Tap Rest by a lift to save its own rest time.']
  ]},
  planning:{label:'Workout planning', icon:CalendarDays, tone:'green', blurb:'Schedule, repeat or move a session', steps:[
    ['Put a routine on the calendar','Choose Schedule routine on a saved routine or on the Home or Progress calendar. Pick a start date for the session.'],
    ['Build a weekly plan','Turn on Repeat weekly, choose the days and select Save schedule. Leave the end date blank to keep repeating until you stop it.'],
    ['Move a missed workout','Open Missed workouts on Home and choose Reschedule. Pick a new date and save changes. The rest of your schedule stays the same.']
  ]},
  insights:{label:'Training insights', icon:ChartSpline, tone:'violet', blurb:'Compare periods and spot plateaus', steps:[
    ['Compare training periods','In Progress → Training insights, choose Weekly or Monthly. During a week or month, totals compare matching days so far.'],
    ['Look for a pattern','Open a lift in Exercise trends. The same result on three consecutive dates for that lift can signal a plateau. It can also be intentional.'],
    ['Explore next steps','Group frequency shows days and sets by group. For the current period, turn on Show progression ideas. Your targets stay unchanged.']
  ]},
  goals:{label:'Personal goals', icon:Target, tone:'gold', blurb:'Targets, weekly streaks and badges', steps:[
    ['Set a personal target','In Progress → Personal goals, choose New goal. Name it, choose what counts and set a target. Add a deadline if you like.'],
    ['Follow your progress','Finished workouts and cardio count from the start date through today or your deadline, whichever comes first. Tap the pencil to edit.'],
    ['Keep a weekly streak','In Milestones, choose Edit streak to set training days per week. Each date counts once. Open View badges to see what you’ve earned.']
  ]},
  measurements:{label:'Body measurements', icon:Ruler, tone:'slate', blurb:'Private measurements, trends and photos', steps:[
    ['Log a measurement','In Progress → Body measurements, choose Log measurements. Pick a date and enter the measurements you want to track.'],
    ['Add a private photo','Add photo is optional. Save measurements syncs a smaller image to your private log. Backups can retain photos after you remove them.'],
    ['Review changes over time','Open Measurement history. Pick a measurement to see its trend or tap a date to edit the entry. Photos stay hidden until you choose View photo.']
  ]},
  customize:{label:'Customize Home', icon:SlidersHorizontal, tone:'coral', blurb:'Show, reorder and restore cards', steps:[
    ['Choose your Home cards','Tap the sliders at the top of Home. Check the cards you want to see, such as Milestones. Hiding a card keeps its data intact.'],
    ['Put favorites first','Drag the handles or use the arrows to move cards. Workout controls always stay at the top. Choose Save layout to apply your order.'],
    ['Bring a card back','Recheck a hidden card to show it again. For the original layout, choose Restore defaults and then Save layout.']
  ]}
} as const

export type MiniTab = keyof typeof miniTutorials
export const miniTabs = Object.keys(miniTutorials) as MiniTab[]
// A topic without its own page plays in Help. In particular the Workout
// tools sample must never open the editor and start an actual workout.
export const guideSections = [
  {title:'Workouts and routines', guides:['tools','exercises','routines','planning','cardio','history']},
  {title:'Progress and goals', guides:['progress','insights','goals','measurements']},
  {title:'Friends and challenges', guides:['friends','challenges']},
  {title:'Home and settings', guides:['customize','settings']},
] as const satisfies readonly {title:string, guides:readonly MiniTab[]}[]

export function isMiniTab(tab:Tab | MiniTab): tab is Extract<MiniTab,Tab> {
  return ['exercises','routines','history','cardio','progress','challenges','friends','settings'].includes(tab)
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
