import {Activity, CalendarDays, ChartNoAxesCombined, Dumbbell, FolderClosed, History, Plus, Repeat2, Trophy, Users} from 'lucide-react'

// The tour and the individual page tips use the same destinations and copy.
export const topics = [
  { tab:'home', icon:CalendarDays, title:'Your training calendar', target:'.home-calendar',
    copy:'Pick a date here or in Progress. Use Customize Home to move or hide cards, including this calendar.' },
  { tab:'home', icon:Repeat2, title:'Repeat a workout', target:'.training-hero',
    copy:'Start today’s scheduled routine here. Repeat Workout lets you choose a past session and copy its sets, or start a saved routine.' },
  { tab:'exercises', icon:Dumbbell, title:'Your exercise library', target:'.train-filter',
    copy:'Filter by group, star your favorites or choose a custom order. Duplicate an exercise to track a variation separately.' },
  { tab:'history', icon:History, title:'Past workouts', target:'.home-calendar, .report-line > button:has(.lucide-calendar-days)[aria-pressed=false]',
    copy:'Pick a date to filter your sessions. Search by name or notes and use the pencil to correct a set.' },
  { tab:'progress', icon:ChartNoAxesCombined, title:'Goals and records', target:'.weekly-goals',
    copy:'The rings follow your selected week. Check your personal records, set a longer goal or open Training insights to compare months.' },
  { tab:'challenges', icon:Trophy, title:'Challenges', target:'.challenges > .card, .friend-setup',
    copy:'Invite friends to a challenge and chat with everyone who joins. Play once or repeat weekly or monthly. Check the bell for updates.' },
  { tab:'routines', icon:FolderClosed, title:'Saved routines', target:'.training > .card',
    copy:'Add targets and group exercises into supersets. Choose Schedule routine to put a training day on your calendar.' },
  { tab:'cardio', icon:Activity, title:'Cardio', target:'.training > .card',
    copy:'Save a preset to start your usual activity faster. Use Heart rate zones to import Apple Health readings for a session.' },
  { tab:'friends', icon:Users, title:'Friends', target:'.friends-page > section:not(.friend-profile), .friend-setup',
    copy:'Find a friend by exact username and tap Message once they accept. Share activity sends a summary only to the friends you choose. Your workout log stays private.' },
  { tab:'workout', icon:Plus, title:'Workout shortcuts', target:'.training > .card, .training-hero',
    copy:'Once you open a workout, tap the Rest time at the top to change the countdown. The LiftFolio logo takes you Home while your timers keep running.' }
] as const

export const tour = topics.slice(0, 6)
