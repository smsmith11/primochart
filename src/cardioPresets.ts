import type {ScreenProps} from './types'

export type CardioPreset = {activityId: string, environment: string}

export function cardioPresets({state, save, notify}: Pick<ScreenProps, 'state' | 'save' | 'notify'>) {
  const items: CardioPreset[] = state.settings.cardioPresets ?? []
  const find = (choice: CardioPreset) => items.findIndex(item =>
    item.activityId === choice.activityId && item.environment === choice.environment)

  function set(choice: CardioPreset, enabled: boolean) {
    const index = find(choice)
    if (enabled === (index >= 0)) return
    // Store only the activity and environment, never measurements, notes or dates.
    const {activityId, environment} = choice
    const next = enabled ? [...items, {activityId, environment}] : items.filter((_, i) => i !== index)
    const settings = {...state.settings, cardioPresets: next}
    void save({...state, settings}).catch(error => notify(error.message))
  }

  return {items, has: (choice: CardioPreset) => find(choice) >= 0, set}
}

export type CardioPresets = ReturnType<typeof cardioPresets>
