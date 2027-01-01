import {expect, test} from '@playwright/test'
import {createState} from '../domain.js'
import {legacyState} from './legacy-state.mjs'

test.beforeEach(async ({page}) => {
  // Exercise the real IndexedDB adapter in isolation from any signed-in app.
  await page.route('**/recovery-check', route => route.fulfill({contentType:'text/html', body:'<!doctype html><title>Recovery</title>'}))
  await page.goto('/recovery-check')
})

test('new defaults leave empty guest logs quiet and edited libraries recoverable', async ({page}) => {
  const result = await page.evaluate(async ({guest, current}) => {
    const {hasLegacy} = await import('/src/account-recovery.ts')
    const {updateState} = await import('/storage.js')
    await updateState(() => current)
    const newLog = await hasLegacy('owner')
    await updateState(() => guest)
    const oldLog = await hasLegacy('owner')
    guest.exercises[1].name = 'Standing calf raise'
    await updateState(() => guest)
    return {newLog, oldLog, edited: await hasLegacy('owner')}
  }, {guest: legacyState(), current: createState()})
  expect(result).toEqual({newLog: false, oldLog: false, edited: true})
})

test('listing 30 snapshots reads no logs and selecting one loads just that log', async ({page}) => {
  const result = await page.evaluate(async data => {
    const {writeRecovery, listRecoveries, loadRecovery, clearDeviceData} = await import('/src/account-recovery.ts')
    const {database} = await import('/storage.js')
    const db: IDBDatabase = await database()
    const keys = () => new Promise<IDBValidKey[]>((resolve, reject) => {
      const request = db.transaction('data').objectStore('data').getAllKeys()
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    for (let i = 0; i < 32; i++) await writeRecovery('owner', data, 'Workout ' + i)
    const retained = await keys()
    const reads: string[] = []
    const store = IDBObjectStore.prototype
    const get = store.get
    store.get = function (key) {
      if (String(key).startsWith('account:')) reads.push(String(key))
      return get.call(this, key)
    }
    store.openCursor = store.getAll = () => { throw Error('Listing must not scan full snapshots') }
    const {copies} = await listRecoveries('owner')
    const before = reads.length
    const restored = await loadRecovery('owner', copies[0].id)
    const crossAccount = await loadRecovery('owner:other', copies[0].id)
    await clearDeviceData('owner')
    return {count: copies.length, retained: retained.length, before, reads, chosen: copies[0].id,
      restored: restored.datasetId, crossAccount, remaining: await keys()}
  }, createState())
  expect(result).toEqual({count:30, retained:60, before:0, reads:[result.chosen], chosen:expect.any(String),
    restored:expect.any(String), crossAccount:null, remaining:[]})
})

test('old and claimed guest copies get summaries once, and account deletion removes only owned data', async ({page}) => {
  const result = await page.evaluate(async data => {
    const {listRecoveries, loadRecovery, clearDeviceData} = await import('/src/account-recovery.ts')
    const {database} = await import('/storage.js')
    const db: IDBDatabase = await database()
    const tx = db.transaction('data','readwrite')
    const store = tx.objectStore('data')
    const old = {savedAt:'2025-01-01T00:00:00Z', data, reason:'Old account copy'}
    store.put({legacyOwner:'owner'}, 'state')
    store.put(old, 'account:owner:a')
    store.put({...old, reason:'Other account'}, 'account:other:b')
    store.put({...old, reason:'Guest copy',savedAt:'2025-02-01T00:00:00Z'}, 'recovery:guest')
    store.put({id:'account:other:b'}, 'summary:account:owner:a')
    const names = async (uid: string) => (await listRecoveries(uid)).copies.map(item => item.reason)
    const first = await names('owner')
    const other = await names('other')
    const denied = await loadRecovery('other','recovery:guest')
    const restored = await loadRecovery('owner','recovery:guest')
    const reads: string[] = []
    const get = IDBObjectStore.prototype.get
    IDBObjectStore.prototype.get = function (key) {
      if (/^(account|recovery):/.test(String(key))) reads.push(String(key))
      return get.call(this, key)
    }
    const second = await names('owner')
    await clearDeviceData('owner')
    const request = db.transaction('data').objectStore('data').getAllKeys()
    const remaining = await new Promise(resolve => {request.onsuccess = () => resolve(request.result)})
    return {first, second, other, denied, restored:restored.datasetId, reads, remaining}
  }, createState())
  expect(result.first).toEqual(['Guest copy','Old account copy'])
  expect(result.second).toEqual(result.first)
  expect(result.other).toEqual(['Other account'])
  expect(result.denied).toBeNull()
  expect(result.restored).toBeTruthy()
  expect(result.reads).toEqual([])
  expect(result.remaining).toEqual(['account:other:b','summary:account:other:b'])
})
