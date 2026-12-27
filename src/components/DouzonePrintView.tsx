import React, { useEffect, useMemo, useState } from 'react';
import { BookOpen, Download, FileCheck2, FileSpreadsheet, Loader2, Printer } from 'lucide-react';
import type { UserProfile } from '../types/domain';
import type { OfficialNtsFillContext, OfficialNtsFormId } from '../lib/ntsOfficialPdfFiller';
import {
  BUSINESS_TYPE_LABELS,
  type BookkeepingObligationAssessment,
  type DoubleEntryPackage,
  type NtsTaxAdjustmentFormsPackage,
  type SelfFilingSummary,
  type StatutorySupplementalFormsPackage,
} from '../lib/taxBookkeepingEngine';
import { recordAppError } from '../lib/errorTracker';
import { OfficialNtsPdfViewer } from './OfficialNtsPdfViewer';

export type DouzoneDocKey =
  | 'official_all'
  | OfficialNtsFormId
  | 'trial_balance'
  | 'general_ledger';

interface OfficialTabSpec {
  id: 'official_all' | OfficialNtsFormId;
  label: string;
  officialBadge: string;
  description: string;
}

const OFFICIAL_TABS: OfficialTabSpec[] = [
  {
    id: 'form_40_1',
    label: '1. 종소세 신고서 [40호(1)]',
    officialBadge: '소득세법 시행규칙 [별지 제40호서식(1)] <개정 2026. 3. 20.>',
    description: '종합소득세·농어촌특별세 과세표준확정신고 및 납부계산서 원본 (핵심 5쪽)',
  },
  {
    id: 'form_40_6',
    label: '2. 표준재무상태표 [40의6]',
    officialBadge: '소득세법 시행규칙 [별지 제40호의6서식] 원본',
    description: '표준재무상태표 법정 코드 01~91 원본 서식 (2쪽)',
  },
  {
    id: 'form_40_7',
    label: '3. 표준손익계산서 [40의7]',
    officialBadge: '소득세법 시행규칙 [별지 제40호의7서식] <개정 2025. 3. 21.>',
    description: '표준손익계산서 법정 코드 01~99 원본 서식 (2쪽)',
  },
  {
    id: 'form_40_8',
    label: '4. 분양원가명세서 [40의8]',
    officialBadge: '소득세법 시행규칙 [별지 제40호의8서식] 제3쪽 <개정 2025. 3. 21.>',
    description: '3. 분양원가 명세서 법정 코드 01~54 원본 서식 (제3쪽)',
  },
  {
    id: 'form_47',
    label: '5. 소득금액조정합계표 [47호]',
    officialBadge: '소득세법 시행규칙 [별지 제47호서식] 원본',
    description: '세무조정 가산·차감 및 소득처분 합계표 원본 서식 (1쪽)',
  },
  {
    id: 'form_52',
    label: '6. 조정후총수입금액 [52호(2)]',
    officialBadge: '소득세법 시행규칙 [별지 제52호서식(2)] 원본',
    description: '부가세 과세표준과 총수입금액 차액 검토 원본 서식 (2쪽)',
  },
  {
    id: 'form_16',
    label: '7. 토지등매매차익 [16호]',
    officialBadge: '소득세법 시행규칙 [별지 제16호서식 + 부표 1] <개정 2025. 3. 21.>',
    description: '부동산매매업자 토지등 매매차익 예정신고서 및 계산명세서 원본 (5쪽)',
  },
  {
    id: 'form_40_5',
    label: '8. 영수증수취명세서 [40의5]',
    officialBadge: '소득세법 시행규칙 [별지 제40호의5서식] 원본',
    description: '3만원 초과 적격증빙 미수취 및 제외대상 명세서 원본 (3쪽)',
  },
  {
    id: 'form_74',
    label: '9. 간편장부계산서 [74호]',
    officialBadge: '소득세법 시행규칙 [별지 제74호서식 + 부표] <개정 2025. 3. 21.>',
    description: '간편장부소득금액계산서 및 총수입금액·필요경비명세서 원본 (4쪽)',
  },
  {
    id: 'official_all',
    label: '전체 국세청 원본 서식 일괄 (합본)',
    officialBadge: '국세청·법제처 2025/2026 법정 시행규칙 원본 PDF 합본',
    description: '현재 사업자의 기장의무에 해당하는 모든 국세청 원본 서식을 한 PDF로 합본',
  },
];

function isInternalLedgerTab(tab: DouzoneDocKey): tab is 'trial_balance' | 'general_ledger' {
  return tab === 'trial_balance' || tab === 'general_ledger';
}

function triggerPdfDownload(bytes: Uint8Array, filename: string) {
  const safeBytes = new Uint8Array(bytes.byteLength);
  safeBytes.set(bytes);
  const blob = new Blob([safeBytes], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

function openPdfInNewTab(bytes: Uint8Array, filename: string) {
  const safeBytes = new Uint8Array(bytes.byteLength);
  safeBytes.set(bytes);
  const blob = new Blob([safeBytes], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const popup = window.open(url, '_blank', 'noopener,noreferrer');
  if (!popup) {
    triggerPdfDownload(bytes, filename);
  }
  setTimeout(() => URL.revokeObjectURL(url), 120_000);
}

function printOfficialPdfBytes(bytes: Uint8Array, filename: string) {
  const safeBytes = new Uint8Array(bytes.byteLength);
  safeBytes.set(bytes);
  const blob = new Blob([safeBytes], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);

  // Mobile browsers do not support printing inside hidden PDF iframes — open directly instead
  const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  if (isMobile) {
    openPdfInNewTab(bytes, filename);
    setTimeout(() => URL.revokeObjectURL(url), 120_000);
    return;
  }

  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '1px';
  iframe.style.height = '1px';
  iframe.style.border = '0';
  iframe.style.opacity = '0';
  iframe.src = url;
  iframe.onload = () => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } catch {
      openPdfInNewTab(bytes, filename);
    }
    setTimeout(() => {
      iframe.remove();
      URL.revokeObjectURL(url);
    }, 60_000);
  };
  document.body.appendChild(iframe);
}

interface DouzonePrintViewProps {
  profile: UserProfile | null;
  periodStart: string;
  periodEnd: string;
  obligation: BookkeepingObligationAssessment;
  selfSummary: SelfFilingSummary;
  doubleEntry: DoubleEntryPackage;
  ntsForms: NtsTaxAdjustmentFormsPackage;
  supplementalForms: StatutorySupplementalFormsPackage;
  busy: boolean;
  onDownloadExcel: () => void;
}

function fmtNum(val: number): string {
  const safe = Number.isFinite(val) ? Math.round(val) : 0;
  return safe.toLocaleString('ko-KR');
}

function fmtDateKorean(iso: string): string {
  if (!iso || iso.length < 10) return iso || '-';
  const [y, m, d] = iso.slice(0, 10).split('-');
  return `${y}년 ${m}월 ${d}일`;
}

export const DouzonePrintView: React.FC<DouzonePrintViewProps> = ({
  profile,
  periodStart,
  periodEnd,
  obligation,
  selfSummary,
  doubleEntry,
  ntsForms,
  supplementalForms,
  busy,
  onDownloadExcel,
}) => {
  const [selectedDoc, setSelectedDoc] = useState<DouzoneDocKey>('form_40_1');
  const [selectedLedgerAccount, setSelectedLedgerAccount] = useState<string>('all');

  // Live official PDF preview state (real untouched NTS PDF bytes rendered via pdfjs-dist)
  const [previewPdf, setPreviewPdf] = useState<{
    bytes: Uint8Array;
    filename: string;
    pageCount: number;
  } | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [packageBusy, setPackageBusy] = useState(false);

  const isSimplifiedRegime = obligation.regime === 'simplified';
  const companyName = profile?.businessName || '미입력 사업자';
  const ownerName = profile?.ownerName || '미입력';
  const bizRegNo = profile?.bizRegNo || '000-00-00000';
  const printDate = new Date().toISOString().slice(0, 10);

  const pdfFillContext: OfficialNtsFillContext = useMemo(
    () => ({
      profile,
      periodStart,
      periodEnd,
      obligation,
      selfSummary,
      doubleEntry,
      ntsForms,
      supplementalForms,
    }),
    [profile, periodStart, periodEnd, obligation, selfSummary, doubleEntry, ntsForms, supplementalForms]
  );

  // Automatically generate & display the REAL untouched official NTS PDF whenever tab or ledger data changes
  useEffect(() => {
    if (isInternalLedgerTab(selectedDoc)) return;
    let cancelled = false;

    const loadOfficialPdf = async () => {
      setPreviewLoading(true);
      setPreviewError(null);
      try {
        const filler = await import('../lib/ntsOfficialPdfFiller');
        const res =
          selectedDoc === 'official_all'
            ? await filler.generateOfficialNtsPackagePdfBytes(pdfFillContext)
            : await filler.generateOfficialNtsPdfBytes(selectedDoc, pdfFillContext);
        if (!cancelled) {
          setPreviewPdf({
            bytes: res.bytes,
            filename: res.filename,
            pageCount: res.pageCount,
          });
        }
      } catch (err) {
        if (!cancelled) {
          console.error('Failed to build official NTS PDF:', err);
          recordAppError({
            source: 'pdf',
            message: err instanceof Error ? err.message : '국세청 원본 공식 서식 PDF 생성 실패',
            tab: 'export',
          });
          setPreviewError(
            '국세청 원본 공식 서식 PDF를 불러오지 못했습니다. 새로고침 후 다시 시도해 주세요.'
          );
          setPreviewPdf(null);
        }
      } finally {
        if (!cancelled) setPreviewLoading(false);
      }
    };

    void loadOfficialPdf();
    return () => {
      cancelled = true;
    };
  }, [selectedDoc, pdfFillContext]);

  const handleDownloadFullPackage = async () => {
    if (packageBusy) return;
    setPackageBusy(true);
    try {
      const filler = await import('../lib/ntsOfficialPdfFiller');
      const res = await filler.generateOfficialNtsPackagePdfBytes(pdfFillContext);
      triggerPdfDownload(res.bytes, res.filename);
    } finally {
      setPackageBusy(false);
    }
  };

  const filteredLedgerGroups = useMemo(() => {
    if (selectedLedgerAccount === 'all') return doubleEntry.generalLedgerByAccount;
    return doubleEntry.generalLedgerByAccount.filter((g) => g.accountCode === selectedLedgerAccount);
  }, [doubleEntry.generalLedgerByAccount, selectedLedgerAccount]);

  const activeOfficialSpec = useMemo(
    () => OFFICIAL_TABS.find((t) => t.id === selectedDoc) ?? OFFICIAL_TABS[0],
    [selectedDoc]
  );

  const renderInternalHeader = (params: {
    formBadge: string;
    title: string;
    periodLine: string;
    showApprovalBox?: boolean;
  }) => (
    <div className="dz-doc-header">
      <div className="dz-doc-header-top">
        <span className="dz-form-tag">{params.formBadge}</span>
        <span className="dz-print-meta">출력일: {printDate} · 단위: 원</span>
      </div>
      <div className="dz-title-row">
        <div className="dz-title-block">
          <h2 className="dz-title">{params.title}</h2>
          <div className="dz-subtitle">{params.periodLine}</div>
        </div>
        {params.showApprovalBox && (
          <table className="dz-approval-box" aria-label="결재란">
            <tbody>
              <tr>
                <th rowSpan={2} className="dz-approval-vert">결<br />재</th>
                <th>담 당</th>
                <th>검 토</th>
                <th>대표자</th>
              </tr>
              <tr>
                <td className="dz-approval-sign" />
                <td className="dz-approval-sign" />
                <td className="dz-approval-sign" />
              </tr>
            </tbody>
          </table>
        )}
      </div>
      <table className="dz-meta-table">
        <tbody>
          <tr>
            <th>상호(법인명)</th>
            <td><strong>{companyName}</strong></td>
            <th>사업자등록번호</th>
            <td className="tabular">{bizRegNo}</td>
          </tr>
          <tr>
            <th>성명(대표자)</th>
            <td>{ownerName}</td>
            <th>과세유형 / 기장의무</th>
            <td>
              {profile ? BUSINESS_TYPE_LABELS[profile.businessType] : '-'} · {obligation.regimeLabel}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  );

  return (
    <div className="dz-container">
      {/* Control Toolbar */}
      <div className="card no-print" style={{ marginBottom: 16 }}>
        <div className="card-header" style={{ flexWrap: 'wrap', gap: 12 }}>
          <div>
            <h3 className="card-title" style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <FileCheck2 size={18} style={{ color: '#A21CAF', flexShrink: 0 }} />
              <span>국세청 원본 공식 서식 PDF (양식 100% 원본 유지 · 자동 기입)</span>
            </h3>
            <p className="card-subtitle">
              법제처·국세청 <strong>소득세법 시행규칙 원본 PDF 9종</strong>을 선·제목·서식번호 변경 없이 그대로 띄우고, 장부 계산값을 정확한 칸에 자동 기입합니다.
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={packageBusy}
              onClick={handleDownloadFullPackage}
            >
              {packageBusy ? <Loader2 size={15} className="spin" /> : <Download size={15} />}
              {isSimplifiedRegime
                ? '국세청 원본 서식 일괄 PDF 저장 (간편장부)'
                : '국세청 원본 서식 일괄 PDF 저장 (복식부기)'}
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={busy}
              onClick={onDownloadExcel}
            >
              <FileSpreadsheet size={15} />
              엑셀 장부(.xlsx) 저장
            </button>
          </div>
        </div>

        {/* Official Untouched NTS PDF Form Tabs */}
        <div style={{ marginBottom: 10 }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: '#701A75', marginBottom: 6 }}>
            국세청 법정 원본 서식 PDF 선택 (클릭 시 실제 원본 PDF가 아래 화면에 바로 표시됩니다)
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {OFFICIAL_TABS.map((t) => {
              const badgeCount =
                t.id === 'form_16' && supplementalForms.form16.rows.length > 0
                  ? ` (${supplementalForms.form16.rows.length})`
                  : t.id === 'form_40_5' && supplementalForms.form40_5.reportableCount > 0
                    ? ` (${supplementalForms.form40_5.reportableCount})`
                    : '';
              return (
                <button
                  key={t.id}
                  type="button"
                  className={`chip-btn ${selectedDoc === t.id ? 'selected' : ''}`}
                  style={{ height: 32, padding: '0 12px', fontSize: 12.5 }}
                  onClick={() => setSelectedDoc(t.id)}
                >
                  {t.label}
                  {badgeCount}
                </button>
              );
            })}
          </div>
        </div>

        {/* Secondary Internal Accounting Books (Non-Statutory) */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            flexWrap: 'wrap',
            paddingTop: 10,
            borderTop: '1px dashed #E2E8F0',
          }}
        >
          <span style={{ fontSize: 12, fontWeight: 700, color: '#64748B', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <BookOpen size={13} />
            내부 보조장부 (법정 신고서 외 보관용):
          </span>
          <button
            type="button"
            className={`chip-btn ${selectedDoc === 'trial_balance' ? 'selected' : ''}`}
            style={{ height: 28, padding: '0 10px', fontSize: 12 }}
            onClick={() => setSelectedDoc('trial_balance')}
          >
            합계잔액시산표
          </button>
          <button
            type="button"
            className={`chip-btn ${selectedDoc === 'general_ledger' ? 'selected' : ''}`}
            style={{ height: 28, padding: '0 10px', fontSize: 12 }}
            onClick={() => setSelectedDoc('general_ledger')}
          >
            계정별원장
          </button>
          {isInternalLedgerTab(selectedDoc) && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              style={{ marginLeft: 'auto', height: 28, padding: '0 10px', fontSize: 12 }}
              onClick={() => window.print()}
            >
              <Printer size={13} />
              보조장부 인쇄
            </button>
          )}
        </div>
      </div>

      {/* LIVE OFFICIAL UNTOUCHED NTS PDF VIEWER (ALL 9 STATUTORY FORMS & MERGED PACKAGE) */}
      {!isInternalLedgerTab(selectedDoc) && (
        <OfficialNtsPdfViewer
          pdfBytes={previewPdf?.bytes ?? null}
          loading={previewLoading}
          error={previewError}
          title={activeOfficialSpec.officialBadge}
          subtitle={activeOfficialSpec.description}
          filename={previewPdf?.filename ?? ''}
          onDownload={() => {
            if (previewPdf) triggerPdfDownload(previewPdf.bytes, previewPdf.filename);
          }}
          onOpenNewTab={() => {
            if (previewPdf) openPdfInNewTab(previewPdf.bytes, previewPdf.filename);
          }}
          onPrintPdf={() => {
            if (previewPdf) printOfficialPdfBytes(previewPdf.bytes, previewPdf.filename);
          }}
        />
      )}

      {/* INTERNAL ACCOUNTING BOOK 1: 합계잔액시산표 (법정 서식 외 내부 참고장부) */}
      {selectedDoc === 'trial_balance' && (
        <section className="dz-sheet-scroll">
          <article className="dz-sheet dz-page-break">
            {renderInternalHeader({
              formBadge: '[내부 회계장부 부속서류 · 5열 대칭형 합계잔액시산표]',
              title: '합 계 잔 액 시 산 표',
              periodLine: `${fmtDateKorean(periodEnd)} 현재 (전기이월 포함 · 기말잔액 기준)`,
              showApprovalBox: true,
            })}

            <table className="dz-table">
              <thead>
                <tr>
                  <th colSpan={2} style={{ width: '36%' }}>차 변</th>
                  <th rowSpan={2} style={{ width: '28%' }}>계 정 과 목 (코드)</th>
                  <th colSpan={2} style={{ width: '36%' }}>대 변</th>
                </tr>
                <tr>
                  <th style={{ width: '18%' }}>잔 액</th>
                  <th style={{ width: '18%' }}>합 계</th>
                  <th style={{ width: '18%' }}>합 계</th>
                  <th style={{ width: '18%' }}>잔 액</th>
                </tr>
              </thead>
              <tbody>
                {doubleEntry.fullTrialBalance.rows.map((row) => (
                  <tr key={`dz_tb_${row.accountCode}`}>
                    <td className="dz-num tabular">{row.debitBalance > 0 ? fmtNum(row.debitBalance) : ''}</td>
                    <td className="dz-num tabular">{row.debitTotal > 0 ? fmtNum(row.debitTotal) : ''}</td>
                    <td className="dz-center">
                      <span className="tabular" style={{ color: '#4B5563', marginRight: 5 }}>
                        [{row.accountCode}]
                      </span>
                      <strong>{row.accountName}</strong>
                    </td>
                    <td className="dz-num tabular">{row.creditTotal > 0 ? fmtNum(row.creditTotal) : ''}</td>
                    <td className="dz-num tabular">{row.creditBalance > 0 ? fmtNum(row.creditBalance) : ''}</td>
                  </tr>
                ))}
                <tr className="dz-totalrow">
                  <td className="dz-num tabular dz-bold dz-double-underline">
                    {fmtNum(doubleEntry.fullTrialBalance.totalDebitBalance)}
                  </td>
                  <td className="dz-num tabular dz-bold dz-double-underline">
                    {fmtNum(doubleEntry.fullTrialBalance.totalDebitSum)}
                  </td>
                  <td className="dz-center dz-bold">합 계</td>
                  <td className="dz-num tabular dz-bold dz-double-underline">
                    {fmtNum(doubleEntry.fullTrialBalance.totalCreditSum)}
                  </td>
                  <td className="dz-num tabular dz-bold dz-double-underline">
                    {fmtNum(doubleEntry.fullTrialBalance.totalCreditBalance)}
                  </td>
                </tr>
              </tbody>
            </table>

            <div className="dz-footnote">
              ※ 차변·대변 합계 및 잔액 대차평균 검증:{' '}
              <strong>{doubleEntry.fullTrialBalance.isBalanced ? '완벽 일치 (차액 0원)' : '불일치 확인 필요'}</strong>
            </div>
          </article>
        </section>
      )}

      {/* INTERNAL ACCOUNTING BOOK 2: 계정별원장 (법정 보관 장부) */}
      {selectedDoc === 'general_ledger' && (
        <section className="dz-sheet-scroll">
          <article className="dz-sheet">
            {renderInternalHeader({
              formBadge: '[국세기본법 제85조의3 법정 보관 회계장부 · 계정별원장]',
              title: '계 정 별 원 장',
              periodLine: `기간 : ${fmtDateKorean(periodStart)} ~ ${fmtDateKorean(periodEnd)}`,
              showApprovalBox: false,
            })}

            <div className="no-print" style={{ marginBottom: 12, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <label htmlFor="dz-gl-acct" style={{ fontSize: 12.5, fontWeight: 700 }}>계정과목 필터:</label>
              <select
                id="dz-gl-acct"
                className="select"
                style={{ width: 'auto', minWidth: 220, height: 34, fontSize: 13 }}
                value={selectedLedgerAccount}
                onChange={(e) => setSelectedLedgerAccount(e.target.value)}
              >
                <option value="all">전체 계정과목 ({doubleEntry.generalLedgerByAccount.length}개)</option>
                {doubleEntry.generalLedgerByAccount.map((g) => (
                  <option key={g.accountCode} value={g.accountCode}>
                    [{g.accountCode}] {g.accountName} (기말 {fmtNum(g.endingBalance)}원)
                  </option>
                ))}
              </select>
            </div>

            {filteredLedgerGroups.map((grp) => (
              <div key={`dz_gl_${grp.accountCode}`} className="dz-gl-block">
                <div className="dz-gl-header">
                  <span>
                    계정과목 : <strong>[{grp.accountCode}] {grp.accountName}</strong> ({grp.accountClass})
                  </span>
                  <span className="tabular">
                    전기이월 {fmtNum(grp.openingBalance)}원 · 기말잔액 <strong>{fmtNum(grp.endingBalance)}원</strong>
                  </span>
                </div>
                <table className="dz-table">
                  <thead>
                    <tr>
                      <th style={{ width: '11%' }}>일자</th>
                      <th style={{ width: '8%' }}>전표</th>
                      <th style={{ width: '28%' }}>적요</th>
                      <th style={{ width: '15%' }}>거래처</th>
                      <th style={{ width: '12%' }}>차변</th>
                      <th style={{ width: '12%' }}>대변</th>
                      <th style={{ width: '14%' }}>잔액</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr className="dz-subrow">
                      <td className="dz-center tabular">{periodStart}</td>
                      <td className="dz-center">이월</td>
                      <td className="dz-bold">[전기이월] 기초잔액</td>
                      <td>-</td>
                      <td className="dz-num tabular">
                        {grp.openingBalance > 0 && (grp.accountClass === '자산' || grp.accountClass === '비용')
                          ? fmtNum(grp.openingBalance)
                          : ''}
                      </td>
                      <td className="dz-num tabular">
                        {grp.openingBalance > 0 && !(grp.accountClass === '자산' || grp.accountClass === '비용')
                          ? fmtNum(grp.openingBalance)
                          : ''}
                      </td>
                      <td className="dz-num tabular dz-bold">{fmtNum(grp.openingBalance)}</td>
                    </tr>
                    {grp.rows.map((r, idx) => (
                      <tr key={`glr_${grp.accountCode}_${idx}`}>
                        <td className="dz-center tabular">{r.transactionDate}</td>
                        <td className="dz-center tabular">{r.slipNo}</td>
                        <td>{r.description}</td>
                        <td>{r.counterpartyName}</td>
                        <td className="dz-num tabular">{r.debit > 0 ? fmtNum(r.debit) : ''}</td>
                        <td className="dz-num tabular">{r.credit > 0 ? fmtNum(r.credit) : ''}</td>
                        <td className="dz-num tabular">{fmtNum(r.runningBalance)}</td>
                      </tr>
                    ))}
                    <tr className="dz-totalrow">
                      <td colSpan={4} className="dz-center dz-bold">계정 합계 / 기말잔액</td>
                      <td className="dz-num tabular dz-bold">{fmtNum(grp.totalDebit)}</td>
                      <td className="dz-num tabular dz-bold">{fmtNum(grp.totalCredit)}</td>
                      <td className="dz-num tabular dz-bold dz-double-underline">{fmtNum(grp.endingBalance)}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            ))}
          </article>
        </section>
      )}
    </div>
  );
};
