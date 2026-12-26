// Legacy backup formats and workout records are normalized by domain.js.
export type Log = Record<string, any>
export type Tab = 'home' | 'exercises' | 'workout' | 'history' | 'progress' | 'cardio' | 'routines' | 'settings' | 'friends' | 'challenges' | 'help'
export type ActionTarget = {kind: 'routine' | 'workout' | 'activity', item: Log}

export interface ScreenProps {
  state: Log
  save: (next: Log, recoveryReason?: string) => Promise<void>
  saveDeletion: (next: Log, recoveryReason: string) => Promise<void>
  manage: (target: ActionTarget) => void
  tab: Tab
  id?: string
  go: (tab: Tab, id?: string, replace?: boolean) => void
  guardNavigation?: {current: null | ((leave: () => void) => void)}
  back: () => void
  notify: (text: string) => void
}
