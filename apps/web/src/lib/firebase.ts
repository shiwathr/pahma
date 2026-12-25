import { initializeApp, type FirebaseApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  getAuth,
  onAuthStateChanged as fbOnAuthStateChanged,
  signInWithPopup,
  signOut,
  type Auth,
  type NextOrObserver,
  type Unsubscribe,
  type User as FirebaseUser,
} from 'firebase/auth';
import { getFirestore, type Firestore } from 'firebase/firestore';

// Firebase Web SDK configuration MUST be supplied via Vite environment variables
// (e.g. Vercel project env vars or untracked local apps/web/.env.local).
// Security is strictly enforced server-side via Firestore Security Rules (pahma-db)
// and Firebase Auth authorized domains. Never commit private keys or credentials.
const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || '',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || '',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || '',
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || '',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '',
  appId: import.meta.env.VITE_FIREBASE_APP_ID || '',
};

export const FIRESTORE_DATABASE_ID = import.meta.env.VITE_FIREBASE_DATABASE_ID || 'pahma-db';
export const OWNER_EMAIL = (import.meta.env.VITE_PAHMA_OWNER_EMAIL || '').trim().toLowerCase();

export const firebaseConfigured = Boolean(
  firebaseConfig.apiKey &&
    firebaseConfig.authDomain &&
    firebaseConfig.projectId &&
    firebaseConfig.appId
);

let app: FirebaseApp | null = null;
export let auth: Auth | null = null;
export let db: Firestore | null = null;

if (firebaseConfigured) {
  app = initializeApp(firebaseConfig);
  auth = getAuth(app);
  db = getFirestore(app, FIRESTORE_DATABASE_ID);
}

export function onAuthStateChanged(
  authInstance: Auth | null,
  nextOrObserver: NextOrObserver<FirebaseUser>
): Unsubscribe {
  if (!authInstance) {
    if (typeof nextOrObserver === 'function') nextOrObserver(null);
    return () => {};
  }
  return fbOnAuthStateChanged(authInstance, nextOrObserver);
}

export function isOwnerUser(user: FirebaseUser | null | undefined): boolean {
  if (!OWNER_EMAIL || !user || !user.email) return false;
  return user.email.trim().toLowerCase() === OWNER_EMAIL && user.emailVerified;
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    providerInfo?: { providerId?: string | null; email?: string | null }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const u = auth?.currentUser ?? null;
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    operationType,
    path,
    authInfo: {
      userId: u?.uid ?? null,
      email: u?.email ?? null,
      emailVerified: u?.emailVerified ?? null,
      isAnonymous: u?.isAnonymous ?? null,
      providerInfo: u?.providerData?.map((p) => ({ providerId: p.providerId, email: p.email })) || [],
    },
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export interface GoogleSignInResult {
  user?: FirebaseUser;
  needsExternalBrowser?: boolean;
  standaloneUrl?: string;
  error?: string;
}

export async function signInWithGooglePopup(): Promise<GoogleSignInResult> {
  if (!auth) {
    return {
      error: 'Firebase Auth is not configured. Set VITE_FIREBASE_* environment variables.',
    };
  }
  const standaloneUrl = new URL(window.location.href);
  if (standaloneUrl.hostname === '127.0.0.1') {
    standaloneUrl.hostname = 'localhost';
    window.location.replace(standaloneUrl.toString());
    return {};
  }

  // Detect embedded IDE webview iframe where popups may be blocked
  const isEmbedded = window.self !== window.top;
  try {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    const cred = await signInWithPopup(auth, provider);
    return { user: cred.user };
  } catch (err: any) {
    const code = err?.code || '';
    if (
      isEmbedded ||
      code === 'auth/popup-blocked' ||
      code === 'auth/popup-closed-by-user' ||
      code === 'auth/cancelled-popup-request' ||
      code === 'auth/unauthorized-domain'
    ) {
      return {
        needsExternalBrowser: true,
        standaloneUrl: standaloneUrl.toString(),
        error:
          code === 'auth/unauthorized-domain'
            ? `Domain not authorized yet for Google Sign-In (${standaloneUrl.hostname}). Try again in 60s or open in browser.`
            : 'Google Sign-In popup was blocked or closed. Open in your browser to complete sign-in.',
      };
    }
    return { error: err?.message || 'Google Sign-In failed' };
  }
}

export async function signOutFirebase(): Promise<void> {
  if (!auth) return;
  await signOut(auth);
}

export { type FirebaseUser };
