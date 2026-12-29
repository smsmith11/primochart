import { useMemo, useState } from 'react'
import { Pencil, Plus, Search, Trash2 } from 'lucide-react'
import { Confirm, Reorder, Sheet, exerciseMeasures, moved } from './TrainingControls'
import { useEditGuard } from './EditGuard'
import { deleteGroup, saveGroup } from './groupMembership'
import type { ScreenProps } from './types'

type Group = { id: string, name: string }
type Props = Pick<ScreenProps, 'state' | 'save' | 'notify' | 'guardNavigation'> & {
  close: () => void
  onSaved?: (id: string, created: boolean, members: ReadonlySet<string>) => void
}

function GroupEditor({ state, save, close, group, onSaved, guardNavigation }: Omit<Props, 'notify'> & { group?: Group }) {
  const [name, setName] = useState(group?.name ?? '')
  const [query, setQuery] = useState('')
  const [selectedOnly, setSelectedOnly] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const current = group && state.groups.find(item => item.id === group.id)
  const stale = group && (!current || (current.name !== group.name && current.name !== name.trim()))
  // Apply only choices made in this editor to the latest account memberships.
  const [choices, setChoices] = useState(() => new Map<string, boolean>())
  const members = useMemo(() => new Set<string>(
    group ? state.exercises.filter(item => item.groupIds.includes(group.id)).map(item => item.id) : []
  ), [state.exercises, group])
  const selected = new Set<string>(state.exercises.filter(item =>
    choices.get(item.id) ?? members.has(item.id)).map(item => item.id))
  const dirty = name !== (group?.name ?? '') || selected.size !== members.size ||
    [...selected].some(id => !members.has(id))
  const {requestClose, confirmation} = useEditGuard({dirty, busy, close, guardNavigation})
  const exercises = useMemo(() => [...state.exercises].sort((a,b) =>
    Number(!!a.archived) - Number(!!b.archived) || a.name.localeCompare(b.name)), [state.exercises])
  const term = query.trim().toLocaleLowerCase()
  const visible = exercises.filter(item =>
    (!selectedOnly || selected.has(item.id)) && item.name.toLocaleLowerCase().includes(term))
  const allChecked = visible.length > 0 && visible.every(item => selected.has(item.id))
  const bulkLabel = term ? (allChecked ? 'Clear results' : 'Select results') : (allChecked ? 'Clear all' : 'Select all')

  function choose(ids: string[], checked: boolean) {
    setChoices(current => {
      const next = new Map(current)
      for (const id of ids) {
        if (checked !== members.has(id)) next.set(id, checked)
        else next.delete(id)
      }
      return next
    })
  }
  async function submit(event: React.FormEvent) {
    event.preventDefault()
    if (busy || stale) return
    setError('')
    try {
      const next = saveGroup(state, group?.id, name, selected)
      setBusy(true)
      await save(next, group ? 'Before editing a group' : undefined)
      onSaved?.(group?.id ?? next.groups.at(-1).id, !group, selected)
      close()
    } catch (problem) {
      setBusy(false)
      setError((problem as Error).message)
    }
  }
  return <Sheet title={group ? 'Edit group' : 'New group'} close={() => requestClose()}>
    <form className="group-form" onSubmit={submit}>
      <label>Group name<input value={name} maxLength={60} required disabled={busy} placeholder="e.g. Push day"
        onChange={event => { setName(event.target.value); setError('') }} /></label>
      {stale && <p className="train-error" role="alert">{current
        ? 'Another device renamed this group to ' + current.name + '. Enter that name to keep your selections or reopen the group.'
        : 'This group was deleted on another device. Copy your changes before closing.'}</p>}
      {error && <p className="train-error" role="alert">{error}</p>}
      <label className="train-search"><Search size={18} aria-hidden="true" />
        <input type="search" placeholder="Search exercises" aria-label="Search exercises" value={query}
          onChange={event => setQuery(event.target.value)}
          onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); event.currentTarget.blur() } }} />
      </label>
      <div className="train-title group-actions">
        <div className="train-segment" role="group" aria-label="Show exercises">
          <button type="button" aria-pressed={!selectedOnly} onClick={() => setSelectedOnly(false)}>All</button>
          <button type="button" aria-pressed={selectedOnly} onClick={() => { setQuery(''); setSelectedOnly(true) }}>Selected ({selected.size})</button>
        </div>
        {!!visible.length && <button type="button" className="text-link" disabled={busy}
          onClick={() => choose(visible.map(item => item.id), !allChecked)}>{bulkLabel}</button>}
      </div>
      <div className="train-list group-options" key={term + ':' + selectedOnly} role="group" aria-label="Exercises in group">
        {visible.map(item => <label key={item.id} className="train-line train-check">
          <input type="checkbox" checked={selected.has(item.id)} disabled={busy}
            onChange={event => choose([item.id], event.target.checked)} />
          <span><strong>{item.name}</strong>
            <small>{item.archived && 'Archived · '}{exerciseMeasures(item)}</small></span>
        </label>)}
        {!visible.length && <p className="muted" role="status">
          {term ? 'No matching exercises.' : selectedOnly ? 'Choose exercises from All to add them here.' : 'Your exercise library is empty.'}
        </p>}
      </div>
      <div className="actions">
        <button type="button" className="button" onClick={close} disabled={busy}>Cancel</button>
        <button className="button primary" disabled={busy || stale}>{busy ? 'Saving…' : group ? 'Save changes' : 'Create group'}</button>
      </div>
    </form>
    {confirmation}
  </Sheet>
}

export function ExerciseGroups({ state, save, close, notify, onSaved, guardNavigation }: Props) {
  const [editor, setEditor] = useState<Group | 'new' | null>(null)
  const [remove, setRemove] = useState<Group | null>(null)
  const counts = useMemo(() => {
    const totals = new Map<string, number>()
    for (const item of state.exercises) {
      for (const id of item.groupIds) totals.set(id, (totals.get(id) ?? 0) + 1)
    }
    return totals
  }, [state.exercises])

  return <Sheet title="Groups" close={close}>
    <button className="button primary group-new" onClick={() => setEditor('new')}><Plus />New group</button>
    <div className="train-list">{state.groups.map((group: Group, i: number) => {
      const count = counts.get(group.id) ?? 0
      return <div key={group.id} className="train-line group-row" data-order={i}>
        <button className="train-text group-edit" aria-label={'Edit ' + group.name} onClick={() => setEditor(group)}>
          <span><strong>{group.name}</strong><small>{count} {count === 1 ? 'exercise' : 'exercises'}</small></span>
          <Pencil size={17} aria-hidden="true" />
        </button>
        <Reorder name={group.name} index={i} count={state.groups.length} move={next =>
          void save({ ...state, groups: moved(state.groups, i, next) }).catch(err => notify(err.message))} />
        <button className="icon-button" aria-label={'Delete ' + group.name} onClick={() => setRemove(group)}><Trash2 /></button>
      </div>
    })}</div>
    {editor && <GroupEditor state={state} save={save} onSaved={onSaved} guardNavigation={guardNavigation}
      group={editor === 'new' ? undefined : editor} close={() => setEditor(null)} />}
    {remove && <Confirm title={'Remove ' + remove.name + '?'} action="Delete group" close={() => setRemove(null)}
      accept={() => {
        if (!state.groups.some(group => group.id === remove.id && group.name === remove.name)) {
          throw new Error('This group changed on another device. Close and review it before deleting.')
        }
        return save(deleteGroup(state, remove.id), 'Before deleting a group')
      }}>
      <p>Your exercises and their history will stay in the library.</p>
    </Confirm>}
  </Sheet>
}
