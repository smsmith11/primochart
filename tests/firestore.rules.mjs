import { after, before, test } from 'node:test'
import { readFile } from 'node:fs/promises'
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing'
import { doc, collection, setDoc, getDoc, getDocs, deleteDoc, writeBatch } from 'firebase/firestore'
import { createState } from '../domain.js'
import { packLog } from '../src/log-parts.ts'

let env
const uid = 'rules-' + crypto.randomUUID()
const logPath = 'users/' + uid + '/log'
const part = logPath + '/current-0'
const payload = { payload: 'local fixture' }
const signedIn = (id, verified) => env.authenticatedContext(id, {
  email_verified: verified, auth_time: Math.floor(Date.now() / 1000),
}).firestore()

before(async () => {
  const rules = await readFile(new URL('../firestore.rules', import.meta.url), 'utf8')
  env = await initializeTestEnvironment({
    projectId: 'demo-primochart', firestore: { host: '127.0.0.1', port: 8080, rules },
  })
})
after(async () => { await env?.cleanup() })

test('only the verified owner can read, list, change or delete log records', async () => {
  const owner = signedIn(uid, true)
  const { parts, hashes } = await packLog(createState())
  const batch = writeBatch(owner)
  batch.set(doc(owner, logPath + '/manifest'), { revision: crypto.randomUUID(), hashes })
  for (const [id, payload] of parts) batch.set(doc(owner, logPath, id), { payload })
  await assertSucceeds(batch.commit())
  await assertSucceeds(getDoc(doc(owner, part)))
  await assertSucceeds(getDocs(collection(owner, logPath)))
  await assertSucceeds(setDoc(doc(owner, part), payload))
  for (const db of [env.unauthenticatedContext().firestore(), signedIn(uid, false), signedIn('stranger', true)]) {
    await assertFails(getDoc(doc(db, part)))
    await assertFails(getDocs(collection(db, logPath)))
    await assertFails(setDoc(doc(db, part), payload))
    await assertFails(deleteDoc(doc(db, part)))
    await assertFails(setDoc(doc(db, 'users', uid), { closed: true }))
  }
  await assertFails(setDoc(doc(owner, logPath, 'anything'), payload))
  await assertFails(setDoc(doc(owner, part), { ...payload, extra: true }))
  await assertFails(setDoc(doc(owner, logPath, 'manifest'), { revision: 'bad' }))
})

test('account removal closes the account to outstanding sessions and cannot be reversed by a stale tab', async () => {
  const owner = signedIn(uid, true)
  const batch = writeBatch(owner)
  const all = await getDocs(collection(owner, logPath))
  for (const item of all.docs) batch.delete(item.ref)
  batch.set(doc(owner, 'users', uid), { closed: true })
  await assertSucceeds(batch.commit())
  await assertFails(setDoc(doc(owner, part), payload))
  await assertFails(getDoc(doc(owner, part)))
  await assertFails(deleteDoc(doc(owner, 'users', uid)))
})
