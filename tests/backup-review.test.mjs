import test from 'node:test'
import assert from 'node:assert/strict'
import {createState, newDraft, newEffort, exportBackup, importBackup} from '../domain.js'
import {readBackupFile, reviewSnapshot, draftSummary} from '../src/backupReview.ts'
import {workoutSeconds, remainingRestMs} from '../src/workoutTimers.ts'

test('a week in a backup does not become elapsed training time', () => {
  const state = createState()
  const savedAt = '2025-02-01T12:10:00Z'
  const now = Date.parse('2025-02-08T12:10:00Z')
  state.draft = {...newDraft(['bench-press']),startedAt:'2025-02-01T12:00:00Z',
    workoutElapsedMs:2000, restUntil:Date.parse(savedAt)+54000}
  const file = readBackupFile(JSON.stringify({...JSON.parse(exportBackup(state)),savedAt}))
  const review = reviewSnapshot(file.data,file.savedAt,now)
  assert.equal(review.savedAt, Date.parse(savedAt))
  assert.equal(file.data.draft.startedAt,state.draft.startedAt)
  const restored = importBackup(exportBackup(review.data)).draft
  assert.equal(workoutSeconds(restored,now),602)
  assert.equal(workoutSeconds(restored,now+100000),602)
  assert.equal(remainingRestMs(restored,now),54000)
  assert.equal(restored.startedAt,null)
  assert.equal(restored.restUntil,null)
  assert.equal(reviewSnapshot(review.data,savedAt,now).data,review.data)
  for (const time of [undefined,'invalid','2050-02-01T12:00:00Z']) {
    const unknown = reviewSnapshot(file.data,time,now)
    assert.equal(unknown.savedAt,null)
    assert.equal(workoutSeconds(unknown.data.draft,now),2)
    assert.equal(remainingRestMs(unknown.data.draft,now),0)
  }
  assert.throws(()=>readBackupFile('{"data":{}}'))
})

test('recovery counts completed matching sets separately from blank and unfinished rows',()=>{
  const log=createState()
  const draft=newDraft(['bench-press','calf-raise'])
  const [entry] = draft.entries
  Object.assign(entry.efforts[0],{count:'4',values:{weight:'60',reps:'25'}})
  entry.efforts.push({...newEffort(),values:{weight:'60'}})
  assert.equal(draftSummary(draft,log.exercises),'Workout · 4 sets · 1 incomplete · 1 blank row')
  entry.efforts[0].count = '1'
  assert.equal(draftSummary(draft,log.exercises),'Workout · 1 set · 1 incomplete · 1 blank row')
})
