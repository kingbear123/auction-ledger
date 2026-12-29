declare global {
  interface ImportMeta {
    readonly env?: Record<string, string>;
  }
  interface Window {
    google?: {
      accounts: {
        oauth2: {
          initTokenClient: (config: {
            client_id: string;
            scope: string;
            callback: (res: {
              access_token?: string;
              expires_in?: number;
              error?: string;
              error_description?: string;
            }) => void;
            error_callback?: (err: { type: string; message?: string }) => void;
          }) => { requestAccessToken: (cfg?: { prompt?: string }) => void };
          revoke: (token: string, done?: () => void) => void;
        };
      };
    };
  }
}

export const SCOPES: string[] = ['https://www.googleapis.com/auth/drive.file'];

const DEFAULT_EXPIRY_S = 3599;
const EXPIRY_BUFFER_S = 300;
const AUTH_TIMEOUT_MS = 60_000;

let tokenClient: { requestAccessToken: (cfg?: { prompt?: string }) => void } | null = null;
let inFlightRequest: Promise<string> | null = null;
let authInitialized = false;
// In-memory only: NEVER localStorage, sessionStorage, or IndexedDB.
let cachedAccessToken: string | null = null;
let tokenExpiryTime: number | null = null;
let pendingResolve: ((token: string) => void) | null = null;
let pendingReject: ((err: Error) => void) | null = null;

function resolveClientId(): string {
  const id =
    import.meta.env?.VITE_GOOGLE_CLIENT_ID ||
    (typeof process !== 'undefined' ? process.env?.GOOGLE_CLIENT_ID : '') ||
    '';
  if (!id || id.startsWith('YOUR_CLIENT_ID')) return '';
  return id;
}

export function isGsiClientConfigured(): boolean {
  return Boolean(resolveClientId());
}

export function setAccessToken(token: string | null | undefined, expiresInSeconds = DEFAULT_EXPIRY_S): void {
  if (!token) return;
  cachedAccessToken = token;
  tokenExpiryTime = Date.now() + (expiresInSeconds - EXPIRY_BUFFER_S) * 1000;
}

export function initGoogleAuth(clientId = resolveClientId()): void {
  if (authInitialized || typeof window === 'undefined' || !window.google?.accounts?.oauth2) return;
  if (!clientId) return;

  tokenClient = window.google.accounts.oauth2.initTokenClient({
    client_id: clientId,
    scope: SCOPES.join(' '),
    callback: (res) => {
      const [resolve, reject] = [pendingResolve, pendingReject];
      pendingResolve = pendingReject = null;
      if (res.error) return reject?.(new Error(res.error_description || res.error));
      if (!res.access_token) return reject?.(new Error('No access_token returned by GSI.'));
      if (!resolve) return;
      setAccessToken(res.access_token, res.expires_in || DEFAULT_EXPIRY_S);
      resolve(res.access_token);
    },
    error_callback: (err) => {
      const reject = pendingReject;
      pendingResolve = pendingReject = null;
      reject?.(new Error(err.message || err.type || 'popup_closed_or_blocked'));
    },
  });
  authInitialized = true;
}

export function hasValidAccessToken(): boolean {
  return Boolean(cachedAccessToken && tokenExpiryTime && Date.now() < tokenExpiryTime);
}

export function clearAccessToken(): void {
  cachedAccessToken = tokenExpiryTime = null;
  const reject = pendingReject;
  pendingResolve = pendingReject = inFlightRequest = null;
  reject?.(new Error('Authentication cleared'));
}

export function revokeAccessToken(): void {
  const token = cachedAccessToken;
  clearAccessToken();
  if (token && typeof window !== 'undefined' && window.google?.accounts?.oauth2) {
    window.google.accounts.oauth2.revoke(token, () => {});
  }
}

export async function getAccessToken(
  options: { interactive?: boolean; prompt?: string } = { interactive: true }
): Promise<string> {
  if (hasValidAccessToken() && cachedAccessToken) return cachedAccessToken;
  if (!options.interactive) throw new Error('Not authenticated');
  if (!authInitialized) initGoogleAuth();
  if (!tokenClient) {
    throw new Error(
      'Google Drive 세션이 만료되었거나 연결되지 않았습니다. 상단에서 Google 계정으로 다시 로그인(Drive 권한 허용)해 주세요.'
    );
  }
  if (inFlightRequest) return inFlightRequest;

  const client = tokenClient;
  inFlightRequest = new Promise<string>((resolve, reject) => {
    const tid = window.setTimeout(() => {
      if (!pendingReject) return;
      pendingResolve = pendingReject = inFlightRequest = null;
      reject(new Error('timeout: Google Drive 권한 팝업 시간이 초과되었습니다.'));
    }, AUTH_TIMEOUT_MS);

    pendingResolve = (t) => {
      window.clearTimeout(tid);
      inFlightRequest = null;
      resolve(t);
    };
    pendingReject = (e) => {
      window.clearTimeout(tid);
      inFlightRequest = null;
      reject(e);
    };
    try {
      client.requestAccessToken(options.prompt !== undefined ? { prompt: options.prompt } : {});
    } catch (err) {
      window.clearTimeout(tid);
      pendingResolve = pendingReject = inFlightRequest = null;
      reject(err instanceof Error ? err : new Error(String(err)));
    }
  });
  return inFlightRequest;
}

/** Verify via Google tokeninfo whether an access token actually includes the drive.file scope */
export async function verifyDriveTokenHasScope(token: string): Promise<boolean> {
  if (!token) return false;
  try {
    const res = await fetch(
      `https://oauth2.googleapis.com/tokeninfo?access_token=${encodeURIComponent(token)}`
    );
    if (!res.ok) return false;
    const data = (await res.json()) as { scope?: string };
    const scopes = String(data.scope || '').split(/\s+/);
    return (
      scopes.includes('https://www.googleapis.com/auth/drive.file') ||
      scopes.includes('https://www.googleapis.com/auth/drive')
    );
  } catch {
    // Network/CORS fallback: allow caller to proceed and let Drive API validate
    return true;
  }
}

export function isInsufficientDriveScopeError(status: number, bodyText: string): boolean {
  if (status !== 403) return false;
  const hay = (bodyText || '').toLowerCase();
  return (
    hay.includes('insufficientpermissions') ||
    hay.includes('insufficient authentication scopes') ||
    hay.includes('access_token_scope_insufficient')
  );
}

export const DRIVE_SCOPE_MISSING_MESSAGE =
  'Google Drive 세부 권한이 허용되지 않았습니다 (403). [사업자 · 설정]에서 [Google Drive 연결 및 권한 허용]을 다시 누른 뒤, Google 동의 화면의 "Google Drive 파일 보기, 수정, 생성 및 삭제" 체크박스(☑)를 반드시 체크하고 [계속]을 눌러 주세요.';

export async function fetchWorkspaceApi<T = unknown>(
  url: string,
  init: RequestInit = {},
  options: { interactive?: boolean } = { interactive: true }
): Promise<T> {
  const token = await getAccessToken({ interactive: options.interactive });
  const headers = new Headers(init.headers || {});
  headers.set('Authorization', `Bearer ${token}`);
  if (init.body && !headers.has('Content-Type') && !(init.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(url, { ...init, headers });
  if (res.status === 401) {
    clearAccessToken();
    throw new Error('401 Unauthorized: Google Drive 인증이 만료되었습니다. 다시 연결해 주세요.');
  }
  if (!res.ok) {
    const errText = (await res.text()) || res.statusText;
    if (isInsufficientDriveScopeError(res.status, errText)) {
      clearAccessToken();
      throw new Error(DRIVE_SCOPE_MISSING_MESSAGE);
    }
    throw new Error(`Google Drive API 오류 (${res.status}): ${errText}`);
  }
  return res.status === 204 ? (undefined as T) : ((await res.json()) as T);
}
