import { useState } from 'react'
import { HOME_CARDS } from '../domain.js'
import { moved, Reorder, Sheet } from './TrainingControls'
import type { ScreenProps } from './types'

const labels = {
  calendar: 'Workout calendar',
  shortcuts: 'Phone shortcuts',
  recent: 'Recent activity',
  routines: 'Saved routines',
  records: 'Personal records',
  favorites: 'Favorite exercises',
  challenges: 'Active challenges',
  milestones: 'Milestones'
}
type Card = keyof typeof labels
const choices = HOME_CARDS as Card[]
const defaults: Card[] = choices.filter(id => id !== 'milestones')
const same = (a: Card[], b: Card[]) => a.length === b.length && a.every((id, i) => id === b[i])

type Props = Pick<ScreenProps,'state'|'save'> & {close: () => void}

export default function HomeLayout({state, save, close}: Props) {
  const current: Card[] = state.settings.homeLayout ?? defaults
  const [original, setOriginal] = useState(current)
  const [visible, setVisible] = useState(current)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const changedElsewhere = !busy && !same(current, original)
  const hidden = choices.filter(id => !visible.includes(id))

  async function apply() {
    if (busy || changedElsewhere) return
    if (same(visible, current)) return close()
    setBusy(true)
    // Merge with the latest log in case a workout or another preference changed.
    const settings = {...state.settings}
    if (same(visible, defaults)) delete settings.homeLayout
    else settings.homeLayout = visible
    try {
      await save({...state, settings})
      close()
    } catch (problem) {
      setError((problem as Error).message)
      setBusy(false)
    }
  }

  return <Sheet title="Customize Home" close={() => { if (!busy) close() }}>
    <div className="stack home-editor">
      <p>Choose your cards and drag them or use the arrows to change their order. Workout controls always stay at the top.</p>
      <fieldset disabled={busy || changedElsewhere} aria-label="Home cards">
        {[...visible, ...hidden].map((id, index) => {
          const checked = index < visible.length
          return <div key={id} className="home-choice" data-order={checked ? index : undefined}>
            <label className="check">
              <input type="checkbox" checked={checked} onChange={() =>
                setVisible(checked ? visible.filter(item => item !== id) : [...visible, id])}/>
              {labels[id]}
            </label>
            {checked && <Reorder name={labels[id]} index={index} count={visible.length}
              move={to => setVisible(moved(visible, index, to))}/>}
          </div>
        })}
      </fieldset>
      <small>Records and favorites appear when you have them. Active challenges appear with a social profile.</small>
      {changedElsewhere && <div role="alert">
        <p>Your Home layout changed on another device. Load that layout before making more changes.</p>
        <button className="text-link" onClick={() => {
          setOriginal(current)
          setVisible(current)
          setError('')
        }}>Load latest layout</button>
      </div>}
      {error && <p className="train-error" role="alert">{error}</p>}
      <div className="actions">
        <button className="text-link" disabled={busy || changedElsewhere} onClick={() => setVisible(defaults)}>Restore defaults</button>
        <button className="button" disabled={busy} onClick={close}>Cancel</button>
        <button className="button primary" disabled={busy || changedElsewhere} onClick={apply}>{busy ? 'Saving…' : 'Save layout'}</button>
      </div>
    </div>
  </Sheet>
}
