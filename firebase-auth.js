import { firebaseConfig } from "./firebase-config.js";

const APP_NAME = "PrimoChart";
const APP_SDK = "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";
const AUTH_SDK = "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
const REQUIRED_CONFIG_FIELDS = ["apiKey", "authDomain", "projectId", "appId"];
let connection;

export const firebaseIsConfigured = REQUIRED_CONFIG_FIELDS.every(
  field => typeof firebaseConfig?.[field] === "string" && Boolean(firebaseConfig[field].trim())
);

function accountError(code) {
  return Object.assign(new Error(code), { code });
}

function accountUser(user) {
  return user ? { email: user.email, emailVerified: user.emailVerified } : null;
}

async function loadAccount() {
  let appSDK;
  let authSDK;
  try {
    [appSDK, authSDK] = await Promise.all([import(APP_SDK), import(AUTH_SDK)]);
  } catch {
    throw accountError("auth/sdk-unavailable");
  }

  const existingApp = appSDK.getApps().find(app => app.name === APP_NAME);
  const app = existingApp ?? appSDK.initializeApp(firebaseConfig, APP_NAME);
  const auth = existingApp ? authSDK.getAuth(app) : authSDK.initializeAuth(app, {
    persistence: [authSDK.indexedDBLocalPersistence, authSDK.browserLocalPersistence],
  });
  await auth.authStateReady();

  return {
    getUser: () => accountUser(auth.currentUser),
    observeUser: callback => authSDK.onAuthStateChanged(auth, user => callback(accountUser(user))),
    async signIn(email, password) {
      const result = await authSDK.signInWithEmailAndPassword(auth, email.trim(), password);
      return accountUser(result.user);
    },
    async createAccount(email, password) {
      const result = await authSDK.createUserWithEmailAndPassword(auth, email.trim(), password);
      return accountUser(result.user);
    },
    async resetPassword(email) {
      try {
        await authSDK.sendPasswordResetEmail(auth, email.trim());
      } catch (error) {
        // Keep the same UI response for existing and unknown addresses.
        if (error?.code !== "auth/user-not-found") throw error;
      }
    },
    signOut: () => authSDK.signOut(auth),
    async sendVerification() {
      if (!auth.currentUser) throw accountError("auth/no-current-user");
      await authSDK.sendEmailVerification(auth.currentUser);
    },
    async refreshUser() {
      if (auth.currentUser) await authSDK.reload(auth.currentUser);
      return accountUser(auth.currentUser);
    },
  };
}

export function connectAccount() {
  if (!firebaseIsConfigured) return Promise.reject(accountError("auth/not-configured"));
  connection ??= loadAccount().catch(error => {
    connection = undefined;
    throw error;
  });
  return connection;
}

export function accountErrorMessage(error) {
  switch (error?.code) {
    case "auth/not-configured":
      return "Account sign-in is still being set up.";
    case "auth/sdk-unavailable":
    case "auth/network-request-failed":
      return "Unable to connect to sign-in. Check your internet connection and try again.";
    case "auth/invalid-email":
      return "Enter a valid email address.";
    case "auth/invalid-credential":
    case "auth/invalid-login-credentials":
    case "auth/wrong-password":
    case "auth/user-not-found":
    case "auth/user-disabled":
      return "The email or password is incorrect.";
    case "auth/email-already-in-use":
      return "Unable to create an account. Try signing in or resetting your password.";
    case "auth/weak-password":
    case "auth/password-does-not-meet-requirements":
      return "Choose a stronger password and try again.";
    case "auth/too-many-requests":
      return "Too many attempts. Wait a moment and try again.";
    case "auth/invalid-api-key":
    case "auth/unauthorized-domain":
    case "auth/app-not-authorized":
    case "auth/configuration-not-found":
    case "auth/operation-not-allowed":
      return "Account sign-in is unavailable because Firebase setup is incomplete.";
    case "auth/no-current-user":
    case "auth/user-token-expired":
      return "Your session has ended. Sign in again to continue.";
    default:
      return "Unable to complete that account action. Try again.";
  }
}
