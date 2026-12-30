import { initializeApp } from 'firebase/app'
import {
  ActionCodeOperation, GoogleAuthProvider, EmailAuthProvider, applyActionCode, checkActionCode,
  browserLocalPersistence, browserPopupRedirectResolver,
  connectAuthEmulator, createUserWithEmailAndPassword, getIdTokenResult, indexedDBLocalPersistence,
  initializeAuth, onIdTokenChanged, reauthenticateWithCredential, reauthenticateWithPopup, reload,
  sendEmailVerification, sendPasswordResetEmail, signInWithEmailAndPassword, signInWithPopup,
  signOut as firebaseSignOut, updatePassword, verifyBeforeUpdateEmail, type User,
} from 'firebase/auth'
import { firebaseConfig } from '../firebase-config.js'

export const emulate = import.meta.env.VITE_USE_EMULATORS === 'true'
if (emulate && !['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)) {
  throw new Error('Use localhost for Firebase emulators.')
}
const config = emulate
  ? { ...firebaseConfig, projectId: 'demo-primochart', apiKey: 'demo-key', authDomain: 'localhost' }
  : firebaseConfig
// Retain the name used by earlier releases so existing sign-ins can be restored.
export const app = initializeApp(config, 'PrimoChart')
export const auth = initializeAuth(app, { persistence: [indexedDBLocalPersistence, browserLocalPersistence] })
if (emulate) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true })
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

export function failure(code: string) {
  return Object.assign(new Error(code), { code })
}

export function active(uid?: string) {
  const user = auth.currentUser
  if (!user || (uid !== undefined && uid !== user.uid)) throw failure('auth/no-current-user')
  if (uid !== undefined && !user.emailVerified) throw failure('permission-denied')
  return user
}

export function observeAccount(callback: (user: Account | null) => void) {
  let version=0
  const stop=onIdTokenChanged(auth, async user => {
    const current=++version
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

// Let Firebase verify the code on its hosted page and offer Continue there.
// Keep the return address independent of the current page, query and account.
export function sendVerification(user: User = active()) {
  const url = emulate ? location.origin + '/?verified=1' : 'https://smsmith11.github.io/primochart/?verified=1'
  return sendEmailVerification(user, {url, handleCodeInApp:false})
}

export async function createAccount(email: string, password: string) {
  const { user } = await createUserWithEmailAndPassword(auth, email.trim(), password)
  try {
    await sendVerification(user)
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

export const signOut = () => firebaseSignOut(auth)

export async function verifyEmailLink(code: string) {
  await auth.authStateReady()
  const info = await checkActionCode(auth, code)
  if (info.operation !== ActionCodeOperation.VERIFY_EMAIL || !info.data.email) {
    throw failure('auth/invalid-action-code')
  }
  const user = auth.currentUser
  if (user && user.email?.toLowerCase() !== info.data.email.toLowerCase()) return 'different'
  await applyActionCode(auth, code)
  return 'verified'
}

export async function refreshAccount() {
  await auth.authStateReady()
  const user = auth.currentUser
  if (!user) return null
  await reload(user)
  if (auth.currentUser !== user) throw failure('auth/no-current-user')
  if (!user.emailVerified) return account(user)
  const token = await getIdTokenResult(user, true)
  if (auth.currentUser !== user) throw failure('auth/no-current-user')
  const identity = account(user)!
  identity.emailVerified = user.emailVerified && token.claims.email_verified === true
  return identity
}

export async function reauthenticate(password: string) {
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
    case 'auth/popup-blocked': return 'Allow pop-ups for LiftFolio to continue with Google.'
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
    case 'log/busy': return 'A large transfer is still in progress. Keep that device connected and try again once it finishes.'
    case 'log/delete-incomplete': return 'Account deletion was interrupted. Confirm again to finish removing your cloud log, sign-in and local copies.'
    default: return 'Couldn’t complete that request. Please try again.'
  }
}
