export type AppErrorSource =
  | 'runtime'
  | 'promise'
  | 'boundary'
  | 'banner'
  | 'pdf'
  | 'ocr'
  | 'auth'
  | 'drive'
  | 'firestore';

export interface RecordedAppError {
  id: string;
  timestamp: string;
  source: AppErrorSource;
  message: string;
  code?: string;
  tab?: string;
}

const MAX_ERRORS = 15;
const STORAGE_KEY = 'auction_ledger_recent_errors_v1';

let errorList: RecordedAppError[] = [];
const listeners = new Set<() => void>();
let globalInstalled = false;

/** Redact personal identifiers (주민번호, 사업자번호, 이메일, 토큰) before storing or exporting error logs */
export function sanitizeErrorText(raw: string): string {
  return String(raw || '')
    .replace(/\b\d{6}[-\s]?\d{7}\b/g, '[주민번호-숨김]')
    .replace(/\b\d{3}-\d{2}-\d{5}\b/g, '[사업자번호-숨김]')
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[이메일-숨김]')
    .replace(/(Bearer\s+|ya29\.)[A-Za-z0-9._-]+/gi, '[토큰-숨김]')
    .slice(0, 400);
}

function loadInitialErrors(): RecordedAppError[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, MAX_ERRORS) : [];
  } catch {
    return [];
  }
}

function persistErrors() {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(errorList.slice(0, MAX_ERRORS)));
  } catch {
    // Ignore private-mode storage restrictions
  }
}

function emit() {
  for (const fn of listeners) {
    try {
      fn();
    } catch {
      // Never let a listener break error tracking
    }
  }
}

errorList = loadInitialErrors();

export function recordAppError(params: {
  source: AppErrorSource;
  message: string;
  code?: string;
  tab?: string;
}): RecordedAppError {
  const cleanMessage = sanitizeErrorText(params.message || '알 수 없는 오류가 발생했습니다.');
  const now = new Date().toISOString();

  // Deduplicate identical consecutive error within 4 seconds
  const latest = errorList[0];
  if (
    latest &&
    latest.message === cleanMessage &&
    latest.source === params.source &&
    Date.now() - Date.parse(latest.timestamp) < 4000
  ) {
    return latest;
  }

  const entry: RecordedAppError = {
    id: `err_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    timestamp: now,
    source: params.source,
    message: cleanMessage,
    code: params.code ? sanitizeErrorText(params.code).slice(0, 60) : undefined,
    tab: params.tab,
  };
  errorList = [entry, ...errorList].slice(0, MAX_ERRORS);
  persistErrors();
  emit();
  return entry;
}

export function getRecordedAppErrors(): RecordedAppError[] {
  return errorList;
}

export function clearRecordedAppErrors(): void {
  errorList = [];
  persistErrors();
  emit();
}

export function subscribeAppErrors(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function installGlobalErrorListeners(): void {
  if (typeof window === 'undefined' || globalInstalled) return;
  globalInstalled = true;

  window.addEventListener('error', (event) => {
    const msg = event.message || (event.error instanceof Error ? event.error.message : '');
    if (!msg) return;
    // Ignore benign ResizeObserver browser quirk
    if (msg.includes('ResizeObserver loop')) return;
    recordAppError({
      source: 'runtime',
      message: msg,
    });
  });

  window.addEventListener('unhandledrejection', (event) => {
    const reason = event.reason;
    const msg =
      reason instanceof Error
        ? reason.message
        : typeof reason === 'string'
          ? reason
          : reason?.message || '';
    if (!msg) return;
    const code = typeof reason?.code === 'string' ? reason.code : undefined;
    recordAppError({
      source: code?.startsWith('auth/') ? 'auth' : 'promise',
      message: msg,
      code,
    });
  });
}

/** Clear PWA caches & service worker registrations and reload fresh */
export async function clearCacheAndReload(): Promise<void> {
  if (typeof window === 'undefined') return;
  try {
    if ('caches' in window) {
      const keys = await window.caches.keys();
      await Promise.all(keys.map((k) => window.caches.delete(k)));
    }
    if ('serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map((r) => r.unregister()));
    }
  } catch {
    // Proceed with reload even if cache API is restricted
  }
  window.location.reload();
}

/** Build a privacy-safe diagnostic report (excludes amounts, names, bizRegNo, resident numbers) */
export function buildDiagnosticReport(params: {
  activeTab: string;
  demoMode: boolean;
  regimeLabel?: string;
  businessTypeLabel?: string;
  caseCount: number;
  entryCount: number;
  errors: RecordedAppError[];
}): string {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : 'unknown';
  const online = typeof navigator !== 'undefined' ? (navigator.onLine ? '온라인' : '오프라인') : '확인불가';
  const viewport =
    typeof window !== 'undefined' ? `${window.innerWidth}x${window.innerHeight}` : 'unknown';
  const lines = [
    '[부동산 장부 오류 진단 리포트 (개인정보·금액 제외)]',
    `- 작성시각: ${new Date().toISOString()}`,
    `- 실행모드: ${params.demoMode ? '체험(데모) 모드' : '실사용(로그인) 모드'}`,
    `- 현재화면: ${params.activeTab}`,
    `- 기장/과세유형: ${params.businessTypeLabel || '미설정'} / ${params.regimeLabel || '미판정'}`,
    `- 데이터 건수: 물건 ${params.caseCount}건, 장부 ${params.entryCount}건`,
    `- 네트워크/화면: ${online} / ${viewport}`,
    `- 브라우저: ${ua}`,
    `- 최근 감지 오류 (${params.errors.length}건):`,
  ];

  if (params.errors.length === 0) {
    lines.push('  (감지된 시스템 오류 없음)');
  } else {
    params.errors.slice(0, 8).forEach((e, i) => {
      lines.push(
        `  ${i + 1}. [${e.source}${e.code ? `:${e.code}` : ''}] ${e.timestamp.slice(11, 19)} — ${e.message}`
      );
    });
  }
  return lines.join('\n');
}
