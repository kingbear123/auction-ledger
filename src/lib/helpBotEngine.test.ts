import { describe, expect, test } from 'bun:test';
import {
  buildDiagnosticReport,
  clearRecordedAppErrors,
  getRecordedAppErrors,
  recordAppError,
  sanitizeErrorText,
} from './errorTracker';
import {
  answerHelpQuestion,
  diagnoseAppError,
  getContextualQuickPrompts,
  runLiveLedgerDiagnostics,
} from './helpBotEngine';
import { buildVirtualDemoDataset } from './demoDataset';

describe('HelpBot Error Tracker & Smart Diagnostic Engine', () => {
  test('PII sanitization redacts resident ID, bizRegNo, email, and bearer tokens', () => {
    const raw =
      'Auth failed for user@example.com (biz 214-23-54910, rrn 850101-1234567) token Bearer ya29.abcXYZ123';
    const clean = sanitizeErrorText(raw);
    expect(clean.includes('user@example.com')).toBe(false);
    expect(clean.includes('214-23-54910')).toBe(false);
    expect(clean.includes('850101-1234567')).toBe(false);
    expect(clean.includes('ya29.abcXYZ123')).toBe(false);
    expect(clean).toContain('[이메일-숨김]');
    expect(clean).toContain('[사업자번호-숨김]');
    expect(clean).toContain('[주민번호-숨김]');
    expect(clean).toContain('[토큰-숨김]');
  });

  test('diagnoseAppError maps PDF, popup, Drive, OCR, and network errors to actionable Korean guides', () => {
    const pdfDiag = diagnoseAppError({ source: 'pdf', message: '공식 서식 리소스 로드 실패 (/nts-forms/form_40_6.pdf)' });
    expect(pdfDiag.title).toContain('PDF');
    expect(pdfDiag.actions.some((a) => a.type === 'reload_clear_cache')).toBe(true);

    const popupDiag = diagnoseAppError({ source: 'auth', code: 'auth/popup-blocked', message: 'popup-blocked' });
    expect(popupDiag.title).toContain('팝업');

    const driveScopeDiag = diagnoseAppError({
      source: 'banner',
      message: 'Google Drive API 오류 (403): Request had insufficient authentication scopes. insufficientPermissions',
    });
    expect(driveScopeDiag.title).toContain('체크박스');
    expect(driveScopeDiag.steps.some((s) => s.includes('체크박스'))).toBe(true);

    const driveDiag = diagnoseAppError({ source: 'drive', message: 'Google Drive HTTP 401 unauthorized' });
    expect(driveDiag.title).toContain('Drive');
    expect(driveDiag.actions.some((a) => a.type === 'navigate' && a.tab === 'settings')).toBe(true);

    const ocrDiag = diagnoseAppError({ source: 'ocr', message: 'Tesseract OCR 이미지 인식 실패' });
    expect(ocrDiag.title).toContain('OCR');

    const netDiag = diagnoseAppError({ source: 'runtime', message: 'TypeError: Failed to fetch' });
    expect(netDiag.title).toContain('인터넷');
  });

  test('runLiveLedgerDiagnostics evaluates real demo business ledger and flags Form 16 / pending inbox cleanly', () => {
    const demo = buildVirtualDemoDataset('test-helpbot');
    const biz1 = demo.businesses.find((b) => b.id === 'demo-biz-1')!;
    const biz1Cases = demo.cases.filter((c) => c.businessId === 'demo-biz-1');
    const biz1Entries = demo.entries.filter((e) => e.businessId === 'demo-biz-1');

    const items = runLiveLedgerDiagnostics({
      profile: biz1,
      cases: biz1Cases,
      entries: biz1Entries,
      pendingInboxCount: 2,
    });

    expect(items.length).toBeGreaterThan(0);
    expect(items.some((i) => i.id === 'diag_pending_inbox')).toBe(true);
    expect(items.some((i) => i.id === 'diag_form16_deadline')).toBe(true);
    // Balanced demo biz should NOT raise trial balance imbalance
    expect(items.some((i) => i.id === 'diag_tb_unbalanced')).toBe(false);
  });

  test('answerHelpQuestion answers key Korean tax, PDF, and usage queries and exposes contextual prompts', () => {
    const a1 = answerHelpQuestion('취득세랑 법무사 비용은 어디에 넣나요?');
    expect(a1.id).toBe('kb_acquisition_tax');
    expect(a1.bullets && a1.bullets.length).toBeGreaterThan(1);

    const a2 = answerHelpQuestion('국세청 원본 PDF가 안 열려요');
    expect(a2.id).toBe('kb_official_pdf');

    const a3 = answerHelpQuestion('부가세가 왜 자동입력 안되나요?');
    expect(a3.id).toBe('kb_vat_manual');

    const a4 = answerHelpQuestion('복식부기 8천만원 기준 알려줘');
    expect(a4.id).toBe('kb_double_entry');

    const prompts = getContextualQuickPrompts('export');
    expect(prompts.length).toBe(4);
  });

  test('recordAppError & buildDiagnosticReport store sanitized errors and produce privacy-safe text', () => {
    clearRecordedAppErrors();
    recordAppError({
      source: 'pdf',
      message: 'Failed loading /nts-forms/form_40_1.pdf for test@example.com',
      tab: 'export',
    });
    const list = getRecordedAppErrors();
    expect(list.length).toBe(1);
    expect(list[0].message).toContain('[이메일-숨김]');

    const report = buildDiagnosticReport({
      activeTab: '직접신고·원본PDF',
      demoMode: true,
      regimeLabel: '복식부기의무자',
      businessTypeLabel: '개인 일반과세자',
      caseCount: 3,
      entryCount: 15,
      errors: list,
    });
    expect(report).toContain('개인정보·금액 제외');
    expect(report).toContain('[pdf]');
    expect(report.includes('test@example.com')).toBe(false);
    clearRecordedAppErrors();
  });
});
