import { initializeApp } from 'firebase/app';
import {
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  signInWithPopup,
  signOut as firebaseSignOut,
  type User,
} from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { clearAccessToken, setAccessToken, verifyDriveTokenHasScope } from '../services/googleAuth';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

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
    authenticated: boolean;
    uidPrefix?: string;
  };
}

export function formatFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): Error {
  const u = auth.currentUser;
  const rawMessage = error instanceof Error ? error.message : String(error);
  const errInfo: FirestoreErrorInfo = {
    error: rawMessage,
    operationType,
    path,
    authInfo: {
      authenticated: Boolean(u),
      uidPrefix: u?.uid ? `${u.uid.slice(0, 6)}...` : undefined,
    },
  };
  console.error('Firestore Error:', errInfo);
  const friendly = rawMessage.includes('permission-denied')
    ? '데이터 접근 권한이 없습니다. 다시 로그인해 주세요.'
    : rawMessage.includes('unavailable') || rawMessage.includes('network')
      ? '네트워크 연결이 불안정합니다. 잠시 후 다시 시도해 주세요.'
      : `데이터 처리 중 오류가 발생했습니다 (${operationType}).`;
  return new Error(friendly);
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  throw formatFirestoreError(error, operationType, path);
}

export async function consumePendingRedirectAuth(): Promise<boolean> {
  try {
    const result = await getRedirectResult(auth);
    if (!result) return false;
    const cred = GoogleAuthProvider.credentialFromResult(result);
    if (cred?.accessToken) {
      setAccessToken(cred.accessToken);
      return true;
    }
  } catch {
    // Ignore stale redirect errors
  }
  return false;
}

export function getStandaloneAuthUrl(): string {
  const url = new URL(window.location.href);
  if (url.hostname === '127.0.0.1') {
    url.hostname = 'localhost';
  }
  return url.toString();
}

export function isEmbeddedPreview(): boolean {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export interface SignInOutcome {
  user: User | null;
  driveConnected: boolean;
  driveScopeMissing?: boolean;
  needsExternalBrowser?: boolean;
  errorMessage?: string;
}

export async function signInWithGoogle(options?: { requestDriveScope?: boolean }): Promise<SignInOutcome> {
  const standaloneUrl = new URL(window.location.href);
  if (standaloneUrl.hostname === '127.0.0.1') {
    standaloneUrl.hostname = 'localhost';
    window.location.replace(standaloneUrl.toString());
    return { user: null, driveConnected: false };
  }

  const provider = new GoogleAuthProvider();
  provider.addScope('https://www.googleapis.com/auth/drive.file');
  if (options?.requestDriveScope) {
    provider.setCustomParameters({ prompt: 'consent', include_granted_scopes: 'true' });
  }

  try {
    const result = await signInWithPopup(auth, provider);
    const cred = GoogleAuthProvider.credentialFromResult(result);
    if (cred?.accessToken) {
      const hasDriveScope = await verifyDriveTokenHasScope(cred.accessToken);
      if (hasDriveScope) {
        setAccessToken(cred.accessToken);
        return {
          user: result.user,
          driveConnected: true,
        };
      }
      // User signed in but left the granular "Google Drive" checkbox unchecked
      clearAccessToken();
      return {
        user: result.user,
        driveConnected: false,
        driveScopeMissing: true,
      };
    }
    return {
      user: result.user,
      driveConnected: false,
      driveScopeMissing: Boolean(options?.requestDriveScope),
    };
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code || '';
    const message = err instanceof Error ? err.message : String(err);
    const popupFallbackCodes = [
      'auth/popup-blocked',
      'auth/popup-closed-by-user',
      'auth/cancelled-popup-request',
      'auth/unauthorized-domain',
    ];
    return {
      user: null,
      driveConnected: false,
      needsExternalBrowser: popupFallbackCodes.includes(code) || isEmbeddedPreview(),
      errorMessage:
        code === 'auth/unauthorized-domain'
          ? '인증 도메인 반영 중입니다. 약 60초 후 새로고침하거나 새 브라우저 탭에서 다시 시도해 주세요.'
          : code === 'auth/popup-closed-by-user'
            ? '로그인 팝업이 닫혔습니다. 다시 시도해 주세요.'
            : message,
    };
  }
}

export async function signOutUser(): Promise<void> {
  clearAccessToken();
  await firebaseSignOut(auth);
}
