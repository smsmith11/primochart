import { initializeApp } from 'firebase/app'
import {
  GoogleAuthProvider, EmailAuthProvider, browserLocalPersistence, browserPopupRedirectResolver,
  connectAuthEmulator, createUserWithEmailAndPassword, deleteUser, getIdTokenResult, indexedDBLocalPersistence,
  initializeAuth, onIdTokenChanged, reauthenticateWithCredential, reauthenticateWithPopup, reload,
  sendEmailVerification, sendPasswordResetEmail, signInWithEmailAndPassword, signInWithPopup,
  signOut as firebaseSignOut, updatePassword, verifyBeforeUpdateEmail, type User,
} from 'firebase/auth'
import {
  collection, connectFirestoreEmulator, doc, getDocFromServer, getDocsFromServer, getFirestore,
  onSnapshot, runTransaction,
} from 'firebase/firestore'
import { firebaseConfig } from '../firebase-config.js'
import { createState, exportBackup, importBackup } from '../domain.js'
import { packLog, readManifest, unpackLog } from './log-parts'
import * as local from './account-recovery'
import type { Log } from './types'

const emulate = import.meta.env.VITE_USE_EMULATORS === 'true'
if (emulate && !['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)) {
  throw new Error('Use localhost for Firebase emulators.')
}
const config = emulate
  ? { ...firebaseConfig, projectId: 'demo-primochart', apiKey: 'demo-key', authDomain: 'localhost' }
  : firebaseConfig
// Retain the name used by earlier releases so existing sign-ins can be restored.
const app = initializeApp(config, 'PrimoChart')
const auth = initializeAuth(app, { persistence: [indexedDBLocalPersistence, browserLocalPersistence] })
const db = getFirestore(app)
if (emulate) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true })
  connectFirestoreEmulator(db, '127.0.0.1', 8080)
}

export type Account = {
  uid: string, email: string, name: string, photoURL: string, emailVerified: boolean,
  provider: 'google' | 'password'
}

function account(user: User | null): Account | null {
  if (!user) return null
  return {
    uid: user.uid, email: user.email ?? '', name: user.displayName ?? '', photoURL: user.photoURL ?? '',
    emailVerified: user.emailVerified,
    provider: user.providerData.some(profile => profile.providerId === 'password') ? 'password' : 'google',
  }
}

function failure(code: string) {
  return Object.assign(new Error(code), { code })
}

function active(uid?: string) {
  const user = auth.currentUser
  if (!user || (uid !== undefined && uid !== user.uid)) throw failure('auth/no-current-user')
  if (uid !== undefined && !user.emailVerified) throw failure('permission-denied')
  return user
}

export function observeAccount(callback: (user: Account | null) => void) {
  let version=0
  const stop=onIdTokenChanged(auth, async user => {
    const current=++version
    for (const uid of confirmed.keys()) {
      if (uid !== user?.uid) confirmed.delete(uid)
    }
    const identity=account(user)
    if(user && identity?.emailVerified) {
      // reload() can announce a verified profile while the old token still
      // says unverified. Only the claim on the token grants Firestore access.
      const token=await getIdTokenResult(user).catch(()=>null)
      if(current!==version || user!==auth.currentUser)return
      identity.emailVerified=token?.claims.email_verified===true
    }
    callback(identity)
  })
  return ()=>{version++;stop()}
}

export async function signIn(email: string, password: string) {
  await signInWithEmailAndPassword(auth, email.trim(), password)
}

export async function signInGoogle() {
  const provider = new GoogleAuthProvider()
  provider.setCustomParameters({ prompt: 'select_account' })
  await signInWithPopup(auth, provider, browserPopupRedirectResolver)
}

export async function createAccount(email: string, password: string) {
  const { user } = await createUserWithEmailAndPassword(auth, email.trim(), password)
  try {
    await sendEmailVerification(user)
  } catch {
    throw failure('auth/verification-delivery')
  }
}

export async function resetPassword(email: string) {
  try {
    await sendPasswordResetEmail(auth, email.trim())
  } catch (error) {
    if ((error as { code?: string }).code !== 'auth/user-not-found') throw error
  }
}

export const sendVerification = () => sendEmailVerification(active())
export const signOut = () => firebaseSignOut(auth)

export async function refreshAccount() {
  const user = auth.currentUser
  if (!user) return null
  await reload(user)
  const token = await getIdTokenResult(user, true)
  if (auth.currentUser !== user) throw failure('auth/no-current-user')
  const identity = account(user)!
  identity.emailVerified = user.emailVerified && token.claims.email_verified === true
  return identity
}

async function reauthenticate(password: string) {
  const user = active()
  if (account(user)?.provider === 'google') {
    await reauthenticateWithPopup(user, new GoogleAuthProvider(), browserPopupRedirectResolver)
  } else {
    if (!user.email || !password) throw failure('auth/missing-password')
    await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, password))
  }
  return active(user.uid)
}

export async function changePassword(current: string, next: string) {
  await updatePassword(await reauthenticate(current), next)
}

export async function changeEmail(email: string, currentPassword: string) {
  await verifyBeforeUpdateEmail(await reauthenticate(currentPassword), email.trim())
}

const logRef = (uid: string) => collection(db, 'users', uid, 'log')
type Confirmed = { log: Log, revision: string }
const confirmed = new Map<string, Confirmed>()
const ownWrites = new Set<string>()

export function watchLog(
  uid: string, receive: (data: Log, revision: string) => void, report: (error: unknown) => void,
) {
  active(uid)
  let disposed = false
  let sequence = 0
  let lastSeen: string | undefined
  const visible = () => !disposed && auth.currentUser?.uid === uid
  const stop = onSnapshot(logRef(uid), { includeMetadataChanges: true }, async snapshot => {
    if (!visible() || snapshot.metadata.hasPendingWrites || snapshot.metadata.fromCache) return
    const current = ++sequence
    try {
      let revision = ''
      let log: Log
      if (snapshot.empty) {
        log = createState()
      } else {
        const record = snapshot.docs.find(item => item.id === 'manifest')
        const manifest = readManifest(record?.data())
        revision = manifest.revision
        if (revision === lastSeen) return
        if (lastSeen !== undefined && ownWrites.has(revision)) {
          lastSeen = revision
          ownWrites.delete(revision)
          return
        }
        const parts = snapshot.docs.filter(item => item.id !== 'manifest')
          .map(item => [item.id, item.get('payload')] as const)
        log = await unpackLog(manifest, new Map(parts))
      }
      if (!visible() || current !== sequence || revision === lastSeen) return
      lastSeen = revision
      confirmed.set(uid, { log, revision })
      receive(log, revision)
    } catch (error) {
      if (visible() && current === sequence) report(error)
    }
  }, async error => {
    if (!visible()) return
    if (error.code === 'permission-denied') {
      // If the network failed between log removal and deletion of the Auth
      // account, the original operation can finish after reauthentication.
      const marker = await getDocFromServer(doc(db, 'users', uid)).catch(() => null)
      if (marker?.get('closed') === true) {
        if (visible()) report(failure('log/delete-incomplete'))
        return
      }
    }
    if (visible()) report(error)
  })
  return () => {
    disposed = true
    stop()
    confirmed.delete(uid)
  }
}

export async function saveLog(uid: string, next: Log, expectedRevision: string, recoveryReason?: string, before?: Log) {
  active(uid)
  const previous = confirmed.get(uid)
  if (previous && previous.revision !== expectedRevision) throw failure('log/conflict')
  const log = importBackup(exportBackup(next))
  const { hashes, parts } = await packLog(log)
  if (parts.size > 450) throw failure('log/large')
  const revision = crypto.randomUUID()
  ownWrites.add(revision)
  try {
    const records = logRef(uid)
    const header = doc(records, 'manifest')
    await runTransaction(db, async tx => {
      const snapshot = await tx.get(header)
      active(uid)
      const remote = snapshot.exists() ? readManifest(snapshot.data()) : { revision: '', hashes: {} }
      if (remote.revision === revision) return
      if (remote.revision !== expectedRevision) throw failure('log/conflict')
      for (const [id, payload] of parts) {
        if (hashes[id] !== remote.hashes[id]) tx.set(doc(records, id), { payload })
      }
      for (const id of Object.keys(remote.hashes)) {
        if (!parts.has(id)) tx.delete(doc(records, id))
      }
      tx.set(header, { revision, hashes })
    })
  } catch (error) {
    ownWrites.delete(revision)
    throw error
  }
  // A listener may have been closed or missed the event during reconnection.
  setTimeout(() => ownWrites.delete(revision), 60_000)
  active(uid)
  if (confirmed.get(uid) === previous) confirmed.set(uid, { log, revision })
  if (recoveryReason) {
    const copy = recoveryReason === 'Completed workout' ? log : before ?? previous?.log
    // A browser storage failure must never undo a successful cloud save.
    if (copy) await local.writeRecovery(uid, copy, recoveryReason).catch(() => undefined)
  }
  return revision
}

async function forOwner<T>(uid: string, task: () => Promise<T>): Promise<T> {
  active(uid)
  const result = await task()
  active(uid)
  return result
}

export const hasLegacy = (uid: string) => forOwner(uid, () => local.hasLegacy(uid))
export const loadLegacy = (uid: string) => forOwner(uid, () => local.loadLegacy(uid))
export const markLegacyImported = (uid: string) => forOwner(uid, () => local.markLegacyImported(uid))
export const listRecoveries = (uid: string) => forOwner(uid, () => local.listRecoveries(uid))
export const loadRecovery = (uid: string, id: string) => forOwner(uid, () => local.loadRecovery(uid, id))

export async function deleteAccount(currentPassword: string) {
  const user = await reauthenticate(currentPassword)
  const uid = user.uid
  if (user.emailVerified) {
    const marker = doc(db, 'users', uid)
    const header = doc(logRef(uid), 'manifest')
    await runTransaction(db, async tx => {
      if ((await tx.get(marker)).exists()) return
      await tx.get(header)
      // Include old and orphaned parts. Any concurrent application save must
      // change the manifest and will force Firestore to retry the whole deletion.
      const records = await getDocsFromServer(logRef(uid))
      active(uid)
      for (const item of records.docs) tx.delete(item.ref)
      tx.set(marker, { closed: true })
    })
  }
  try {
    await local.clearDeviceData(uid)
    await deleteUser(active(uid))
  } catch {
    throw failure('log/delete-incomplete')
  }
}

export function errorMessage(error: unknown): string {
  switch ((error as {code?: string})?.code) {
    case 'auth/invalid-email': return 'Enter a valid email address.'
    case 'auth/invalid-credential':
    case 'auth/invalid-login-credentials':
    case 'auth/user-not-found':
    case 'auth/user-disabled':
    case 'auth/wrong-password': return 'The email or password is incorrect.'
    case 'auth/missing-password': return 'Enter your current password.'
    case 'auth/email-already-in-use': return 'Try signing in or resetting your password.'
    case 'auth/weak-password':
    case 'auth/password-does-not-meet-requirements': return 'Choose a stronger password with at least six characters.'
    case 'auth/too-many-requests': return 'Too many attempts. Wait a moment and try again.'
    case 'auth/verification-delivery': return 'Account created. Please request another verification email.'
    case 'auth/popup-blocked': return 'Allow pop-ups for PrimoChart to continue with Google.'
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request': return 'Google sign-in was canceled.'
    case 'auth/account-exists-with-different-credential': return 'Use the sign-in method you originally chose.'
    case 'auth/operation-not-allowed':
    case 'auth/unauthorized-domain': return 'This sign-in method needs to be enabled for this site in Firebase.'
    case 'auth/no-current-user':
    case 'auth/user-token-expired':
    case 'auth/requires-recent-login': return 'Please sign in again to continue.'
    case 'auth/network-request-failed':
    case 'unavailable':
    case 'deadline-exceeded': return 'Check your internet connection and try again.'
    case 'permission-denied':
    case 'failed-precondition':
    case 'not-found': return 'Cloud access is unavailable. Check your email verification, Firestore database and account rules.'
    case 'resource-exhausted': return 'Cloud usage limits have been reached. Please retry later.'
    case 'log/conflict': return 'Your log changed on another device. Review the latest copy before continuing.'
    case 'log/invalid': return 'The cloud log is incomplete or damaged. Retry or restore a saved backup.'
    case 'log/large': return 'This log exceeds the size limit. Export a backup before continuing.'
    case 'log/delete-incomplete': return 'Your cloud log was removed. Retry account deletion to finish removing your sign-in and local copies.'
    default: return 'Couldn’t complete that request. Please try again.'
  }
}
