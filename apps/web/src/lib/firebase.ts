import { initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  getAuth,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User as FirebaseUser,
} from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';

// Public Firebase Web SDK config for Starter Tier project triple-element-86t0w.
// Security is strictly enforced via Firestore Security Rules (pahma-db) and authorized domains.
const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || 'AIzaSyCGgG-gFi7Bwypx9EEjnyzpr76xu7u-MNk',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || 'triple-element-86t0w.firebaseapp.com',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || 'triple-element-86t0w',
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || 'triple-element-86t0w.firebasestorage.app',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '931005182467',
  appId: import.meta.env.VITE_FIREBASE_APP_ID || '1:931005182467:web:92cc0c09c0c3b0fa231436',
};

export const FIRESTORE_DATABASE_ID = import.meta.env.VITE_FIREBASE_DATABASE_ID || 'pahma-db';
export const OWNER_EMAIL = (import.meta.env.VITE_PAHMA_OWNER_EMAIL || 'shiwathr@gmail.com').trim().toLowerCase();

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app, FIRESTORE_DATABASE_ID);

export function isOwnerUser(user: FirebaseUser | null | undefined): boolean {
  if (!user || !user.email) return false;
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
  const u = auth.currentUser;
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
  await signOut(auth);
}

export { onAuthStateChanged, type FirebaseUser };
