import { useId, useState } from 'react'
import { ClipboardPaste, ExternalLink } from 'lucide-react'
import { localWorkoutTime, readStepResult, stepShortcutUrl, stepWindow, type StepWindow } from './healthSteps'

type Props = {
  workoutDate: string
  suggestedDuration: number
  apply: (steps: number, window: StepWindow) => void
}

export function HealthStepsImport({ workoutDate, suggestedDuration, apply }: Props) {
  const resultId = useId()
  const [initialEnd] = useState(() => new Date(Math.floor(Date.now() / 60_000) * 60_000))
  const [end, setEnd] = useState(() => {
    const now = localWorkoutTime(initialEnd)
    return workoutDate === now.slice(0, 10) ? now : ''
  })
  const [start, setStart] = useState(() => end && suggestedDuration >= 60
    ? localWorkoutTime(new Date(initialEnd.getTime() - suggestedDuration * 1000)) : '')
  const [result, setResult] = useState('')
  const [reviewed, setReviewed] = useState<number | null>(null)
  const [problem, setProblem] = useState('')
  let window: StepWindow | undefined
  let timeProblem = ''
  if (start && end) {
    try { window = stepWindow(start, end) }
    catch (error) { timeProblem = (error as Error).message }
  }

  function clearReview() {
    setReviewed(null)
    setProblem('')
  }

  function review(value = result) {
    clearReview()
    if (!window) {
      setProblem(timeProblem || 'Choose both workout times.')
      return
    }
    try { setReviewed(readStepResult(value, window)) }
    catch (error) { setProblem((error as Error).message) }
  }

  async function paste() {
    try {
      const value = await navigator.clipboard.readText()
      setResult(value.slice(0, 513))
      // Review the current fields after paste. Permission prompts can take
      // time, so people can confirm the window before applying the count.
      clearReview()
    } catch {
      setProblem('Use Paste in the Shortcut result field.')
    }
  }

  return <div className="stack">
    <p>Choose the workout times and run the shortcut on the iPhone that recorded the steps. If Apple Health asks, allow the shortcut to read Steps.</p>
    <div className="train-columns">
      <label>Workout start<input type="datetime-local" value={start} onChange={event => {
        setStart(event.target.value)
        clearReview()
      }} /></label>
      <label>Workout end<input type="datetime-local" value={end} onChange={event => {
        setEnd(event.target.value)
        clearReview()
      }} /></label>
    </div>
    {timeProblem && <p className="train-error" role="alert">{timeProblem}</p>}
    <div className="actions">
      {window
        ? <a className="button primary" href={stepShortcutUrl(window)} onClick={clearReview}><ExternalLink size={16} />Run Shortcut</a>
        : <button className="button primary" type="button" disabled>Run Shortcut</button>}
      <a className="text-link" href="./shortcuts/setup.html" target="_blank" rel="noreferrer">Set up on iPhone</a>
    </div>
    <p className="muted">After the shortcut copies its result, return to Liftfolio and paste it below.</p>
    <div className="stack">
      <label htmlFor={resultId}>Shortcut result</label>
      <textarea id={resultId} rows={3} maxLength={512} value={result} placeholder="Paste the shortcut result here" onChange={event => {
        setResult(event.target.value)
        clearReview()
      }} />
    </div>
    <div className="actions">
      {!!navigator.clipboard?.readText && <button className="button" type="button" onClick={paste}><ClipboardPaste size={17} />Paste result</button>}
      <button className="button" type="button" onClick={() => review()} disabled={!result.trim()}>Review steps</button>
    </div>
    {problem && <p className="train-error" role="alert">{problem}</p>}
    {reviewed !== null && window && <>
      <p role="status"><strong>{reviewed.toLocaleString()} steps</strong> from Apple Health for the times shown.</p>
      <button className="button primary" type="button" onClick={() => {
        if (window) apply(reviewed, window)
      }}>Use imported steps</button>
    </>}
  </div>
}
