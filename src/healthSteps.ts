export type StepWindow = { start: string; end: string }
export const stepShortcutName = 'Liftfolio Import Steps'

const localPattern = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/

export function localWorkoutTime(date: Date) {
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function parseLocalTime(value: string) {
  const date = new Date(value)
  if (!localPattern.test(value) || !Number.isFinite(date.getTime()) || localWorkoutTime(date) !== value) {
    throw new Error('Choose a valid workout start and end time.')
  }
  return date
}

export function stepWindow(startLocal: string, endLocal: string, now = Date.now()): StepWindow {
  const start = parseLocalTime(startLocal)
  const end = parseLocalTime(endLocal)
  if (start >= end) throw new Error('Workout end must be after the start time.')
  if (end.getTime() > now) throw new Error('Choose an end time at or before now.')
  return { start: start.toISOString(), end: end.toISOString() }
}

export function stepShortcutUrl(window: StepWindow) {
  const args = new URLSearchParams({ name: stepShortcutName, input: 'text', text: JSON.stringify(window) })
  return 'shortcuts://run-shortcut?' + args.toString().replaceAll('+', '%20')
}

export function readStepResult(input: string, window: StepWindow): number {
  const invalid = 'Paste the result copied by the Liftfolio Import Steps shortcut.'
  if (input.length > 512) throw new Error(invalid)
  let result: unknown
  try { result = JSON.parse(input) }
  catch { throw new Error(invalid) }
  if (!result || typeof result !== 'object' || Array.isArray(result)) throw new Error(invalid)
  const { start, end, steps } = result as Record<string, unknown>
  if (Object.keys(result).length !== 3 || typeof start !== 'string' || typeof end !== 'string' ||
      typeof steps !== 'number' || !Number.isSafeInteger(steps) || steps < 0) throw new Error(invalid)
  if (start !== window.start || end !== window.end) {
    throw new Error('These steps are for a different workout window. Run the shortcut again for the times shown.')
  }
  return steps
}
