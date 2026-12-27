import React, { useMemo, useState } from 'react';
import { Download, ExternalLink, FileCheck2, FileSpreadsheet, Loader2, Printer } from 'lucide-react';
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

const OFFICIAL_FORM_QUICK_LIST: { id: OfficialNtsFormId; shortLabel: string; formNo: string }[] = [
  { id: 'form_40_6', shortLabel: '표준재무상태표', formNo: '별지 40의6' },
  { id: 'form_40_7', shortLabel: '표준손익계산서', formNo: '별지 40의7' },
  { id: 'form_40_8', shortLabel: '분양원가명세서', formNo: '별지 40의8' },
  { id: 'form_47', shortLabel: '소득금액조정합계표', formNo: '별지 47호' },
  { id: 'form_52', shortLabel: '조정후총수입금액', formNo: '별지 52호(2)' },
  { id: 'form_16', shortLabel: '토지등매매차익', formNo: '별지 16호' },
  { id: 'form_40_5', shortLabel: '영수증수취명세서', formNo: '별지 40의5' },
  { id: 'form_74', shortLabel: '간편장부계산서', formNo: '별지 74호' },
];

const DOC_KEY_TO_OFFICIAL_FORMS: Partial<Record<DouzoneDocKey, OfficialNtsFormId[]>> = {
  balance_sheet: ['form_40_6'],
  income_statement: ['form_40_7'],
  cost_statement: ['form_40_8'],
  tax_adjustment: ['form_47', 'form_52'],
  form16: ['form_16'],
  form40_5: ['form_40_5'],
  form74: ['form_74'],
};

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
    // Fallback to direct download if popup blocked on mobile browsers
    triggerPdfDownload(bytes, filename);
  }
  setTimeout(() => URL.revokeObjectURL(url), 120_000);
}

export type DouzoneDocKey =
  | 'all'
  | 'filing_cover'
  | 'balance_sheet'
  | 'income_statement'
  | 'cost_statement'
  | 'trial_balance'
  | 'tax_adjustment'
  | 'form16'
  | 'form40_5'
  | 'form74'
  | 'general_ledger';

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
  const [selectedDoc, setSelectedDoc] = useState<DouzoneDocKey>('all');
  const [selectedLedgerAccount, setSelectedLedgerAccount] = useState<string>('all');
  const [pdfBusyKey, setPdfBusyKey] = useState<string | null>(null);
  const [pdfFeedback, setPdfFeedback] = useState<{ kind: 'success' | 'error'; message: string } | null>(null);

  const isCorporate = profile?.businessType === 'corporate' || profile?.businessType === 'corporate_exempt';
  const isSimplifiedRegime = obligation.regime === 'simplified';
  const companyName = profile?.businessName || '미입력 사업자';
  const ownerName = profile?.ownerName || '미입력';
  const bizRegNo = profile?.bizRegNo || '000-00-00000';
  const periodYear = (periodEnd || periodStart || String(new Date().getFullYear())).slice(0, 4);
  const printDate = new Date().toISOString().slice(0, 10);

  const buildPdfFillContext = (): OfficialNtsFillContext => ({
    profile,
    periodStart,
    periodEnd,
    obligation,
    selfSummary,
    doubleEntry,
    ntsForms,
    supplementalForms,
  });

  const handleGenerateOfficialPdf = async (opts: {
    key: string;
    mode: 'download' | 'preview';
    formId?: OfficialNtsFormId;
    formIds?: OfficialNtsFormId[];
  }) => {
    if (pdfBusyKey) return;
    setPdfBusyKey(opts.key);
    setPdfFeedback(null);
    try {
      const filler = await import('../lib/ntsOfficialPdfFiller');
      const ctx = buildPdfFillContext();
      const result = opts.formId
        ? await filler.generateOfficialNtsPdfBytes(opts.formId, ctx)
        : await filler.generateOfficialNtsPackagePdfBytes(ctx, opts.formIds);

      if (opts.mode === 'preview') {
        openPdfInNewTab(result.bytes, result.filename);
        setPdfFeedback({
          kind: 'success',
          message: `국세청 원본 공식 서식 PDF(${result.pageCount}쪽)를 새 탭으로 열었습니다. 바로 검토·인쇄하실 수 있습니다.`,
        });
      } else {
        triggerPdfDownload(result.bytes, result.filename);
        setPdfFeedback({
          kind: 'success',
          message: `국세청 원본 공식 서식 PDF 저장 완료: ${result.filename} (${result.pageCount}쪽)`,
        });
      }
    } catch (err) {
      console.error('Failed to generate official NTS PDF:', err);
      setPdfFeedback({
        kind: 'error',
        message: '국세청 원본 서식 PDF 생성 중 오류가 발생했습니다. 네트워크 상태를 확인한 뒤 다시 시도해 주세요.',
      });
    } finally {
      setPdfBusyKey(null);
    }
  };

  const activeOfficialForms = DOC_KEY_TO_OFFICIAL_FORMS[selectedDoc];

  const shouldShow = (key: Exclude<DouzoneDocKey, 'all'>) => {
    if (selectedDoc !== 'all') return selectedDoc === key;
    if (key === 'general_ledger') return false; // 계정별원장은 분량이 커서 개별 선택 시 출력 (필요시 탭 선택)
    if (key === 'form74') return isSimplifiedRegime;
    if (key === 'form16') return supplementalForms.form16.rows.length > 0;
    return true;
  };

  // Side-by-side rows for official [별지 제40호의6서식] 표준재무상태표 (01~91)
  const tBalanceSheetRows = useMemo(() => {
    const cls = doubleEntry.balanceSheet.classified;
    type SideRow = {
      kind: 'major' | 'minor' | 'item' | 'subtotal' | 'blank';
      code?: string;
      label: string;
      detail?: number;
      total?: number;
    };

    const left: SideRow[] = [];
    left.push({ kind: 'major', code: '01', label: 'Ⅰ. 유 동 자 산', total: cls.currentAssetsTotal });
    left.push({ kind: 'minor', code: '02', label: '  1. 당 좌 자 산', total: cls.quickAssetsTotal });
    for (const l of cls.quickAssets) {
      left.push({ kind: 'item', code: l.ntsCode, label: `    ${l.accountName}`, detail: l.endingAmount });
    }
    if (cls.inventoryAssets.length > 0) {
      left.push({ kind: 'minor', code: '18', label: '  2. 재 고 자 산', total: cls.inventoryAssetsTotal });
      for (const l of cls.inventoryAssets) {
        const officialSuffix = l.accountCode === '146' ? ' [완성건물]' : '';
        left.push({
          kind: 'item',
          code: l.ntsCode,
          label: `    ${l.accountName}${officialSuffix}`,
          detail: l.endingAmount,
        });
      }
    }
    left.push({ kind: 'major', code: '29', label: 'Ⅱ. 비 유 동 자 산', total: cls.nonCurrentAssetsTotal });
    if (cls.tangibleAssets.length > 0) {
      left.push({ kind: 'minor', code: '38', label: '  2. 유 형 자 산', total: cls.nonCurrentAssetsTotal });
      for (const l of cls.tangibleAssets) {
        left.push({ kind: 'item', code: l.ntsCode, label: `    ${l.accountName}`, detail: l.endingAmount });
      }
    } else {
      left.push({ kind: 'item', code: '-', label: '    (보유 비유동자산 없음)', detail: 0 });
    }

    const right: SideRow[] = [];
    right.push({ kind: 'major', code: '63', label: 'Ⅰ. 유 동 부 채', total: cls.currentLiabilitiesTotal });
    if (cls.currentLiabilities.length > 0) {
      for (const l of cls.currentLiabilities) {
        right.push({ kind: 'item', code: l.ntsCode, label: `    ${l.accountName}`, detail: l.endingAmount });
      }
    } else {
      right.push({ kind: 'item', code: '-', label: '    (기말 유동부채 없음)', detail: 0 });
    }
    right.push({ kind: 'major', code: '73', label: 'Ⅱ. 비 유 동 부 채', total: cls.nonCurrentLiabilitiesTotal });
    if (cls.nonCurrentLiabilities.length > 0) {
      for (const l of cls.nonCurrentLiabilities) {
        right.push({ kind: 'item', code: l.ntsCode, label: `    ${l.accountName}`, detail: l.endingAmount });
      }
    } else {
      right.push({ kind: 'item', code: '-', label: '    (기말 비유동부채 없음)', detail: 0 });
    }
    right.push({
      kind: 'subtotal',
      code: '87',
      label: '부 채 총 계 (Ⅰ+Ⅱ)',
      total: doubleEntry.balanceSheet.totalEndingLiabilities,
    });
    const pureCapitalTotal = cls.equityItems
      .filter((l) => l.accountCode !== '375')
      .reduce((s, l) => s + l.endingAmount, 0);
    const netIncomeItem = cls.equityItems.find((l) => l.accountCode === '375');
    right.push({ kind: 'major', code: '88', label: 'Ⅲ. 자 본 금 (순자본금)', total: pureCapitalTotal });
    for (const l of cls.equityItems.filter((x) => x.accountCode !== '375')) {
      right.push({ kind: 'item', code: l.ntsCode, label: `    ${l.accountName}`, detail: l.endingAmount });
    }
    right.push({
      kind: 'major',
      code: '89',
      label: 'Ⅳ. 당 기 순 손 익',
      total: netIncomeItem ? netIncomeItem.endingAmount : doubleEntry.incomeStatement.netIncome,
    });
    right.push({
      kind: 'subtotal',
      code: '90',
      label: '자 본 총 계 (Ⅲ+Ⅳ)',
      total: doubleEntry.balanceSheet.totalEndingEquity,
    });

    const maxLen = Math.max(left.length, right.length);
    const pairs: { left: SideRow; right: SideRow }[] = [];
    for (let i = 0; i < maxLen; i++) {
      pairs.push({
        left: left[i] || { kind: 'blank', label: '' },
        right: right[i] || { kind: 'blank', label: '' },
      });
    }
    return pairs;
  }, [doubleEntry.balanceSheet, doubleEntry.incomeStatement.netIncome]);

  const filteredLedgerGroups = useMemo(() => {
    if (selectedLedgerAccount === 'all') return doubleEntry.generalLedgerByAccount;
    return doubleEntry.generalLedgerByAccount.filter((g) => g.accountCode === selectedLedgerAccount);
  }, [doubleEntry.generalLedgerByAccount, selectedLedgerAccount]);

  const localIncomeTaxEstimate = Math.round(ntsForms.section64.finalEstimatedTax * 0.1);
  const totalTaxWithLocal = ntsForms.section64.finalEstimatedTax + localIncomeTaxEstimate;

  const docTabs: { id: DouzoneDocKey; label: string }[] = [
    { id: 'all', label: '전체 제출서류 일괄' },
    { id: 'filing_cover', label: isCorporate ? '1. 법인세 신고서' : '1. 종소세 [별지40호]' },
    { id: 'balance_sheet', label: '2. 표준재무상태표 [40의6]' },
    { id: 'income_statement', label: '3. 표준손익계산서 [40의7]' },
    { id: 'cost_statement', label: '4. 분양원가명세서 [40의8]' },
    { id: 'trial_balance', label: '5. 합계잔액시산표' },
    { id: 'tax_adjustment', label: '6. 세무조정 [47·52호]' },
    {
      id: 'form16',
      label: `7. 토지등매매차익 [별지16호]${supplementalForms.form16.rows.length > 0 ? ` (${supplementalForms.form16.rows.length})` : ''}`,
    },
    {
      id: 'form40_5',
      label: `8. 영수증수취 [40의5]${supplementalForms.form40_5.reportableCount > 0 ? ` (${supplementalForms.form40_5.reportableCount})` : ''}`,
    },
    { id: 'form74', label: '9. 간편장부 [별지74호]' },
    { id: 'general_ledger', label: '10. 계정별원장' },
  ];

  const renderDocHeader = (params: {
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
      {/* Control Toolbar (hidden when printing) */}
      <div className="card no-print" style={{ marginBottom: 16 }}>
        <div className="card-header" style={{ flexWrap: 'wrap', gap: 12 }}>
          <div>
            <h3 className="card-title">국세청 원본 공식 서식 PDF & 더존 스타일 제출서류 출력</h3>
            <p className="card-subtitle">
              법제처·국세청 <strong>소득세법 시행규칙 원본 PDF 8종을 양식 변경 없이 그대로</strong> 사용하여 장부 금액·사업자정보를 정확한 칸에 자동 기입합니다.
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => window.print()}
            >
              <Printer size={15} />
              {selectedDoc === 'all' ? '화면 서식 A4 인쇄' : '선택 서식 A4 인쇄'}
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={busy}
              onClick={onDownloadExcel}
            >
              <FileSpreadsheet size={15} />
              국세청 법정서식 엑셀(.xlsx)
            </button>
          </div>
        </div>

        {/* Prominent Official Untouched NTS PDF Overlay Panel */}
        <div
          style={{
            background: '#FDF4FF',
            border: '1.5px solid #F0ABFC',
            borderRadius: 14,
            padding: '14px 16px',
            marginBottom: 14,
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: 10,
              marginBottom: 10,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <FileCheck2 size={18} style={{ color: '#A21CAF', flexShrink: 0 }} />
              <strong style={{ fontSize: 14.5, color: '#701A75' }}>
                국세청 원본 공식 서식 PDF 그대로 작성 (서식 100% 원본 유지)
              </strong>
              <span className="tag" style={{ background: '#FFFFFF', color: '#A21CAF', border: '1px solid #F0ABFC' }}>
                2025/2026 법정 시행규칙 PDF
              </span>
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={Boolean(pdfBusyKey)}
                onClick={() =>
                  handleGenerateOfficialPdf({
                    key: 'pkg_download',
                    mode: 'download',
                  })
                }
              >
                {pdfBusyKey === 'pkg_download' ? <Loader2 size={15} className="spin" /> : <Download size={15} />}
                {isSimplifiedRegime
                  ? '국세청 원본 서식 일괄 PDF 저장 (간편장부)'
                  : '국세청 원본 서식 일괄 PDF 저장 (복식부기)'}
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={Boolean(pdfBusyKey)}
                onClick={() =>
                  handleGenerateOfficialPdf({
                    key: 'pkg_preview',
                    mode: 'preview',
                    formIds: activeOfficialForms,
                  })
                }
              >
                {pdfBusyKey === 'pkg_preview' ? <Loader2 size={15} className="spin" /> : <ExternalLink size={15} />}
                {activeOfficialForms ? '현재 서식 원본 PDF 미리보기' : '원본 PDF 새 탭 미리보기 · 인쇄'}
              </button>
              {activeOfficialForms && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={Boolean(pdfBusyKey)}
                  onClick={() =>
                    handleGenerateOfficialPdf({
                      key: 'active_download',
                      mode: 'download',
                      formId: activeOfficialForms.length === 1 ? activeOfficialForms[0] : undefined,
                      formIds: activeOfficialForms.length > 1 ? activeOfficialForms : undefined,
                    })
                  }
                >
                  {pdfBusyKey === 'active_download' ? <Loader2 size={15} className="spin" /> : <Download size={15} />}
                  현재 선택 서식 원본 PDF 저장
                </button>
              )}
            </div>
          </div>

          <div style={{ fontSize: 12.5, color: '#6B21A8', marginBottom: 10 }}>
            국세청·법제처에서 배포한 실제 PDF 서식의 선·제목·서식번호를 단 1픽셀도 바꾸지 않고, 장부 계산값만 정확한 빈칸 좌표에 자동 기입해 드립니다. 개별 서식만 따로 받으시려면 아래 버튼을 누르세요.
          </div>

          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {OFFICIAL_FORM_QUICK_LIST.map((item) => {
              const isLoading = pdfBusyKey === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  disabled={Boolean(pdfBusyKey)}
                  onClick={() =>
                    handleGenerateOfficialPdf({
                      key: item.id,
                      mode: 'download',
                      formId: item.id,
                    })
                  }
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 5,
                    height: 30,
                    padding: '0 10px',
                    borderRadius: 9999,
                    border: '1px solid #E9D5FF',
                    background: '#FFFFFF',
                    color: '#581C87',
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: pdfBusyKey ? 'not-allowed' : 'pointer',
                    opacity: pdfBusyKey && !isLoading ? 0.55 : 1,
                  }}
                >
                  {isLoading ? <Loader2 size={12} className="spin" /> : <Download size={12} />}
                  <span>
                    {item.formNo} {item.shortLabel}
                  </span>
                </button>
              );
            })}
          </div>

          {pdfFeedback && (
            <div
              className={`alert ${pdfFeedback.kind === 'error' ? 'alert-error' : 'alert-success'}`}
              style={{ marginTop: 10, marginBottom: 0, fontSize: 12.5 }}
            >
              <div>{pdfFeedback.message}</div>
            </div>
          )}
        </div>

        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 10 }}>
          {docTabs.map((t) => (
            <button
              key={t.id}
              type="button"
              className={`chip-btn ${selectedDoc === t.id ? 'selected' : ''}`}
              style={{ height: 32, padding: '0 12px', fontSize: 12.5 }}
              onClick={() => setSelectedDoc(t.id)}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="alert alert-info" style={{ marginBottom: 0, fontSize: 12.5 }}>
          <div>
            <strong>국세청 공식 서식 기준 반영:</strong> 표준재무상태표(<code>01~91</code>), 표준손익계산서(<code>01~99</code>), 3. 분양원가명세서(<code>01~54</code>)가 <strong>국세청 2025/2026 개정 원본 서식</strong>과 1:1 일치합니다. 상단 <strong>[국세청 원본 서식 일괄 PDF 저장]</strong>으로 세무서 제출용 원본 PDF를 즉시 생성하거나, 아래 화면 미리보기를 확인하세요.
          </div>
        </div>
      </div>

      {/* ===================================================================== */}
      {/* 1. 종합소득세 과세표준확정신고서(요약) [별지 제40호서식(1)]           */}
      {/* ===================================================================== */}
      {shouldShow('filing_cover') && (
        <section className="dz-sheet-scroll">
          <article className="dz-sheet dz-page-break">
            {renderDocHeader({
              formBadge: isCorporate
                ? '[법인세법 시행규칙 별지 제1호서식 준용]'
                : '[소득세법 시행규칙 별지 제40호서식(1) 준용]',
              title: isCorporate
                ? '법 인 세 과 세 표 준 및 세 액 신 고 서 (요 약)'
                : '종 합 소 득 세 과 세 표 준 확 정 신 고 서 (요 약)',
              periodLine: `과세기간 : ${fmtDateKorean(periodStart)} ~ ${fmtDateKorean(periodEnd)} (${periodYear}년 귀속)`,
              showApprovalBox: true,
            })}

            <div className="dz-section-title">1. 신고 유형 및 기장·조정 구분</div>
            <table className="dz-table">
              <tbody>
                <tr>
                  <th style={{ width: '22%' }}>신고 구분</th>
                  <td style={{ width: '28%' }}>정기 확정신고 ({periodYear}년 귀속)</td>
                  <th style={{ width: '22%' }}>기장의무 구분</th>
                  <td style={{ width: '28%' }}><strong>{obligation.regimeLabel}</strong></td>
                </tr>
                <tr>
                  <th>세무조정 유형</th>
                  <td colSpan={3}>
                    <strong>{ntsForms.regimeAssessment.badgeLabel}</strong> ({ntsForms.regimeAssessment.industryGroupLabel})
                  </td>
                </tr>
              </tbody>
            </table>

            <div className="dz-section-title">2. 사업소득명세서 (표준손익계산서 및 별지 제47호·52호 연동)</div>
            <table className="dz-table">
              <thead>
                <tr>
                  <th style={{ width: '8%' }}>구분</th>
                  <th style={{ width: '44%' }}>신고 항목 (국세청 홈택스 입력란)</th>
                  <th style={{ width: '24%' }}>금액 (원)</th>
                  <th style={{ width: '24%' }}>연동 서식</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className="dz-center">①</td>
                  <td>총수입금액 (매출액 + 영업외수익 · 보증금 제외)</td>
                  <td className="dz-num tabular"><strong>{fmtNum(ntsForms.form52.ledgerGrossIncome)}</strong></td>
                  <td>별지 제52호서식(2) 일치</td>
                </tr>
                <tr>
                  <td className="dz-center">②</td>
                  <td>필요경비 — 매출원가 (매도 부동산 취득·공사원가)</td>
                  <td className="dz-num tabular">{fmtNum(doubleEntry.incomeStatement.totalCogs)}</td>
                  <td>표준원가명세서</td>
                </tr>
                <tr>
                  <td className="dz-center">③</td>
                  <td>필요경비 — 판매비와관리비 및 영업외비용</td>
                  <td className="dz-num tabular">
                    {fmtNum(
                      doubleEntry.incomeStatement.totalOperatingExpense +
                        doubleEntry.incomeStatement.totalNonOperatingExpense
                    )}
                  </td>
                  <td>표준손익계산서</td>
                </tr>
                <tr className="dz-subrow">
                  <td className="dz-center">④</td>
                  <td><strong>결산서상 당기순이익 (① - ② - ③)</strong></td>
                  <td className="dz-num tabular"><strong>{fmtNum(doubleEntry.incomeStatement.netIncome)}</strong></td>
                  <td>표준손익계산서 Ⅷ</td>
                </tr>
                <tr>
                  <td className="dz-center">⑤</td>
                  <td>(+) 세무조정 가산 (총수입금액 산입 · 필요경비 불산입)</td>
                  <td className="dz-num tabular">{fmtNum(ntsForms.form47.totalAdditions)}</td>
                  <td>별지 제47호서식</td>
                </tr>
                <tr>
                  <td className="dz-center">⑥</td>
                  <td>(-) 세무조정 차감 (필요경비 산입 · 총수입금액 불산입)</td>
                  <td className="dz-num tabular">{fmtNum(ntsForms.form47.totalDeductions)}</td>
                  <td>별지 제47호서식</td>
                </tr>
                <tr className="dz-totalrow">
                  <td className="dz-center">⑦</td>
                  <td><strong>최종 세무상 사업소득금액 (④ + ⑤ - ⑥)</strong></td>
                  <td className="dz-num tabular dz-double-underline">
                    <strong>{fmtNum(ntsForms.form47.adjustedTaxableIncome)}</strong>
                  </td>
                  <td><strong>별지 제40호 사업소득란</strong></td>
                </tr>
              </tbody>
            </table>

            <div className="dz-section-title">3. 과세표준 및 예상 산출세액 계산 (소득세법 제55조 · 제64조 비교과세 포함)</div>
            <table className="dz-table">
              <thead>
                <tr>
                  <th style={{ width: '52%' }}>세액 계산 항목</th>
                  <th style={{ width: '24%' }}>산출 금액 (원)</th>
                  <th style={{ width: '24%' }}>비고</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>종합소득 과세표준 (사업소득금액 - 본인기본공제 150만 원 참고)</td>
                  <td className="dz-num tabular">{fmtNum(ntsForms.section64.progressiveTaxBase)}</td>
                  <td>타소득·추가공제 별도</td>
                </tr>
                <tr>
                  <td>① 기본세율 적용 산출세액 (누진세율 6%~45%)</td>
                  <td className="dz-num tabular">{fmtNum(ntsForms.section64.progressiveIncomeTax)}</td>
                  <td>소득세법 제55조</td>
                </tr>
                <tr>
                  <td>② 부동산매매업 비교과세 산출세액 (단기매매 양도세율 반영)</td>
                  <td className="dz-num tabular">{fmtNum(ntsForms.section64.comparativeMethodTax)}</td>
                  <td>소득세법 제64조</td>
                </tr>
                <tr className="dz-subrow">
                  <td><strong>③ 결정 산출세액 = Max(①, ②) (국세)</strong></td>
                  <td className="dz-num tabular"><strong>{fmtNum(ntsForms.section64.finalEstimatedTax)}</strong></td>
                  <td>{ntsForms.section64.isSection64Triggered ? '비교과세 적용' : '기본세율 적용'}</td>
                </tr>
                <tr>
                  <td>④ 개인지방소득세 (국세 산출세액의 10%)</td>
                  <td className="dz-num tabular">{fmtNum(localIncomeTaxEstimate)}</td>
                  <td>위택스/지자체 별도 신고</td>
                </tr>
                <tr className="dz-totalrow">
                  <td><strong>⑤ 합계 예상 세액 (기납부 예정신고세액 차감 전)</strong></td>
                  <td className="dz-num tabular dz-double-underline"><strong>{fmtNum(totalTaxWithLocal)}</strong></td>
                  <td>부가세 예상 {fmtNum(selfSummary.estimatedVatPayable)}원 별도</td>
                </tr>
              </tbody>
            </table>

            <div className="dz-section-title">4. 법정 첨부서류 편철 목록 (국세청 2025/2026 개정 서식)</div>
            <div className="dz-checklist-grid">
              <span>☑ 표준재무상태표 [별지 제40호의6]</span>
              <span>☑ 표준손익계산서 [별지 제40호의7]</span>
              <span>☑ 분양원가명세서 [별지 제40호의8 3쪽]</span>
              <span>☑ 합계잔액시산표</span>
              <span>☑ 소득금액조정합계표 [별지 제47호]</span>
              <span>☑ 조정후 총수입금액명세서 [별지 제52호(2)]</span>
              <span>{supplementalForms.form16.rows.length > 0 ? '☑' : '☐'} 토지등 매매차익 예정신고서 [별지 제16호]</span>
              <span>☑ 영수증수취명세서 [별지 제40호의5]</span>
              <span>{isSimplifiedRegime ? '☑' : '☐'} 간편장부소득금액계산서 [별지 제74호]</span>
            </div>

            <div className="dz-sign-footer">
              <p>
                「소득세법」 제70조 및 같은 법 시행령 제130조에 따라 위와 같이 재무제표 및 세무조정계산서를 첨부하여 신고합니다.
              </p>
              <div className="dz-sign-date">{fmtDateKorean(printDate)}</div>
              <div className="dz-sign-row">
                <span>신고인(대표자) : <strong>{ownerName}</strong> (서명 또는 인)</span>
                <span><strong>관할 세무서장 귀하</strong></span>
              </div>
            </div>
          </article>
        </section>
      )}

      {/* ===================================================================== */}
      {/* 2. 표준재무상태표 [별지 제40호의6서식] (01~91 · 계정식 좌우 2단 T자형) */}
      {/* ===================================================================== */}
      {shouldShow('balance_sheet') && (
        <section className="dz-sheet-scroll">
          <article className="dz-sheet dz-page-break">
            {renderDocHeader({
              formBadge: isCorporate
                ? '[법인세법 시행규칙 별지 제3호의2서식(1) · 표준재무상태표]'
                : '[소득세법 시행규칙 별지 제40호의6서식 · 표준재무상태표 (일반법인 외)]',
              title: '표 준 재 무 상 태 표 (표 준 대 차 대 조 표)',
              periodLine: `${fmtDateKorean(periodEnd)} 현재 (국세청 법정 코드 01~91 · 자산 = 부채 + 자본)`,
              showApprovalBox: true,
            })}

            <table className="dz-table dz-t-bs">
              <thead>
                <tr>
                  <th colSpan={4} style={{ width: '50%' }}>자 산 (앞쪽 · 01~62)</th>
                  <th colSpan={4} style={{ width: '50%' }}>부 채 및 자 본 (뒤쪽 · 63~91)</th>
                </tr>
                <tr>
                  <th style={{ width: '6%' }}>코드</th>
                  <th style={{ width: '20%' }}>계 정 과 목</th>
                  <th style={{ width: '12%' }}>세부금액</th>
                  <th style={{ width: '12%' }}>합계금액</th>
                  <th style={{ width: '6%' }}>코드</th>
                  <th style={{ width: '20%' }}>계 정 과 목</th>
                  <th style={{ width: '12%' }}>세부금액</th>
                  <th style={{ width: '12%' }}>합계금액</th>
                </tr>
              </thead>
              <tbody>
                {tBalanceSheetRows.map((pair, idx) => (
                  <tr key={`tbs_${idx}`}>
                    {/* Left: Assets */}
                    <td className="dz-center tabular">{pair.left.code || ''}</td>
                    <td className={pair.left.kind === 'major' || pair.left.kind === 'subtotal' ? 'dz-bold' : ''}>
                      <span style={{ whiteSpace: 'pre-wrap' }}>{pair.left.label}</span>
                    </td>
                    <td className="dz-num tabular">
                      {pair.left.detail !== undefined ? fmtNum(pair.left.detail) : ''}
                    </td>
                    <td className={`dz-num tabular ${pair.left.kind === 'major' || pair.left.kind === 'subtotal' ? 'dz-bold' : ''}`}>
                      {pair.left.total !== undefined ? fmtNum(pair.left.total) : ''}
                    </td>

                    {/* Right: Liabilities & Equity */}
                    <td className="dz-center tabular dz-mid-border">{pair.right.code || ''}</td>
                    <td className={pair.right.kind === 'major' || pair.right.kind === 'subtotal' ? 'dz-bold' : ''}>
                      <span style={{ whiteSpace: 'pre-wrap' }}>{pair.right.label}</span>
                    </td>
                    <td className="dz-num tabular">
                      {pair.right.detail !== undefined ? fmtNum(pair.right.detail) : ''}
                    </td>
                    <td className={`dz-num tabular ${pair.right.kind === 'major' || pair.right.kind === 'subtotal' ? 'dz-bold' : ''}`}>
                      {pair.right.total !== undefined ? fmtNum(pair.right.total) : ''}
                    </td>
                  </tr>
                ))}

                {/* Grand Total Row with Double Underline (Official codes 62 & 91) */}
                <tr className="dz-totalrow">
                  <td className="dz-center tabular">62</td>
                  <td className="dz-bold">자 산 총 계 (Ⅰ+Ⅱ)</td>
                  <td />
                  <td className="dz-num tabular dz-bold dz-double-underline">
                    {fmtNum(doubleEntry.balanceSheet.totalEndingAssets)}
                  </td>
                  <td className="dz-center tabular dz-mid-border">91</td>
                  <td className="dz-bold">부 채 및 자 본 총 계</td>
                  <td />
                  <td className="dz-num tabular dz-bold dz-double-underline">
                    {fmtNum(
                      doubleEntry.balanceSheet.totalEndingLiabilities +
                        doubleEntry.balanceSheet.totalEndingEquity
                    )}
                  </td>
                </tr>
              </tbody>
            </table>

            <div className="dz-footnote">
              ※ [별지 제40호의6서식] 작성방법 제6호에 따라 판매용 주거용·비주거용 부동산(재고자산)은 <strong>26번 「완성건물」</strong>에 기재합니다. | 기초 자산 {fmtNum(doubleEntry.balanceSheet.totalOpeningAssets)}원 · 기초 부채{' '}
              {fmtNum(doubleEntry.balanceSheet.totalOpeningLiabilities)}원 · 기초 자본{' '}
              {fmtNum(doubleEntry.balanceSheet.totalOpeningEquity)}원 | 대차 검증:{' '}
              <strong>{doubleEntry.balanceSheet.isEndingBsBalanced ? '일치 (차액 0원)' : '검토 필요'}</strong>
            </div>
          </article>
        </section>
      )}

      {/* ===================================================================== */}
      {/* 3. 표준손익계산서 [별지 제40호의7서식] <개정 2025. 3. 21.> (01~99)     */}
      {/* ===================================================================== */}
      {shouldShow('income_statement') && (
        <section className="dz-sheet-scroll">
          <article className="dz-sheet dz-page-break">
            {renderDocHeader({
              formBadge: isCorporate
                ? '[법인세법 시행규칙 별지 제3호의2서식(2) · 표준손익계산서]'
                : '[소득세법 시행규칙 별지 제40호의7서식 <개정 2025. 3. 21.> · 표준손익계산서]',
              title: '표 준 손 익 계 산 서',
              periodLine: `당기 : ${fmtDateKorean(periodStart)} ~ ${fmtDateKorean(periodEnd)} (국세청 법정 코드 01~99)`,
              showApprovalBox: true,
            })}

            <table className="dz-table">
              <thead>
                <tr>
                  <th style={{ width: '9%' }}>국세청코드</th>
                  <th style={{ width: '9%' }}>계정코드</th>
                  <th style={{ width: '42%' }}>과 목</th>
                  <th style={{ width: '20%' }}>세부 금액 (원)</th>
                  <th style={{ width: '20%' }}>합계 금액 (원)</th>
                </tr>
              </thead>
              <tbody>
                {/* 01 Ⅰ. 매출액 */}
                <tr className="dz-subrow">
                  <td className="dz-center tabular">01</td>
                  <td />
                  <td className="dz-bold">Ⅰ. 매 출 액</td>
                  <td />
                  <td className="dz-num tabular dz-bold">{fmtNum(doubleEntry.incomeStatement.totalRevenue)}</td>
                </tr>
                {doubleEntry.incomeStatement.lines
                  .filter((l) => l.section === '매출액')
                  .map((l) => (
                    <tr key={`dz_is_rev_${l.accountCode}`}>
                      <td className="dz-center tabular">{l.ntsCode}</td>
                      <td className="dz-center tabular">{l.accountCode}</td>
                      <td>
                        &nbsp;&nbsp;&nbsp;&nbsp;
                        {l.ntsCode === '05' ? '4. 분양수입 — ' : l.ntsCode === '06' ? '5. 임대수입 — ' : ''}
                        {l.accountName}
                      </td>
                      <td className="dz-num tabular">{fmtNum(l.amount)}</td>
                      <td />
                    </tr>
                  ))}

                {/* 09 Ⅱ. 매출원가 -> 15 2. 제조·공사·분양·기타원가 (16~18) */}
                <tr className="dz-subrow">
                  <td className="dz-center tabular">09</td>
                  <td className="dz-center tabular">451</td>
                  <td className="dz-bold">Ⅱ. 매 출 원 가</td>
                  <td />
                  <td className="dz-num tabular dz-bold">{fmtNum(doubleEntry.incomeStatement.totalCogs)}</td>
                </tr>
                <tr className="dz-subrow">
                  <td className="dz-center tabular">15</td>
                  <td />
                  <td className="dz-bold">&nbsp;&nbsp;2. 제조 · 공사 · 분양 · 기타원가</td>
                  <td />
                  <td className="dz-num tabular dz-bold">{fmtNum(doubleEntry.incomeStatement.totalCogs)}</td>
                </tr>
                <tr>
                  <td className="dz-center tabular">16</td>
                  <td />
                  <td>&nbsp;&nbsp;&nbsp;&nbsp;① 기초재고액 (기초 판매용부동산 · 완성건물)</td>
                  <td className="dz-num tabular">{fmtNum(doubleEntry.incomeStatement.cogsSchedule.openingInventory)}</td>
                  <td />
                </tr>
                <tr>
                  <td className="dz-center tabular">17</td>
                  <td />
                  <td>&nbsp;&nbsp;&nbsp;&nbsp;② 당기총원가 (별지 제40호의8 3.분양원가명세서 54번 연동)</td>
                  <td className="dz-num tabular">
                    {fmtNum(doubleEntry.incomeStatement.cogsSchedule.currentInventoryAcquisitions)}
                  </td>
                  <td />
                </tr>
                <tr>
                  <td className="dz-center tabular">18</td>
                  <td />
                  <td>&nbsp;&nbsp;&nbsp;&nbsp;③ 기말재고액 (미매도 완성건물 재고) (-)</td>
                  <td className="dz-num tabular">
                    ({fmtNum(doubleEntry.incomeStatement.cogsSchedule.endingInventory)})
                  </td>
                  <td />
                </tr>
                {doubleEntry.incomeStatement.cogsSchedule.otherDisposedAssetCost > 0 && (
                  <tr>
                    <td className="dz-center tabular">19</td>
                    <td />
                    <td>&nbsp;&nbsp;&nbsp;&nbsp;④ 타계정대체액 (고정자산 처분원가 포함)</td>
                    <td className="dz-num tabular">
                      {fmtNum(doubleEntry.incomeStatement.cogsSchedule.otherDisposedAssetCost)}
                    </td>
                    <td />
                  </tr>
                )}

                {/* 20 Ⅲ. 매출총이익 */}
                <tr className="dz-subrow">
                  <td className="dz-center tabular">20</td>
                  <td />
                  <td className="dz-bold">Ⅲ. 매 출 총 이 익 (Ⅰ － Ⅱ)</td>
                  <td />
                  <td className="dz-num tabular dz-bold">{fmtNum(doubleEntry.incomeStatement.grossProfit)}</td>
                </tr>

                {/* 21 Ⅳ. 판매비와관리비 */}
                <tr className="dz-subrow">
                  <td className="dz-center tabular">21</td>
                  <td />
                  <td className="dz-bold">Ⅳ. 판 매 비 와 관 리 비</td>
                  <td />
                  <td className="dz-num tabular dz-bold">{fmtNum(doubleEntry.incomeStatement.totalOperatingExpense)}</td>
                </tr>
                {doubleEntry.incomeStatement.lines
                  .filter((l) => l.section === '판매비와관리비')
                  .map((l) => (
                    <tr key={`dz_is_opex_${l.accountCode}`}>
                      <td className="dz-center tabular">{l.ntsCode}</td>
                      <td className="dz-center tabular">{l.accountCode}</td>
                      <td>&nbsp;&nbsp;&nbsp;&nbsp;{l.accountName}</td>
                      <td className="dz-num tabular">{fmtNum(l.amount)}</td>
                      <td />
                    </tr>
                  ))}

                {/* 62 Ⅴ. 영업손익 */}
                <tr className="dz-subrow">
                  <td className="dz-center tabular">62</td>
                  <td />
                  <td className="dz-bold">Ⅴ. 영 업 손 익 (Ⅲ － Ⅳ)</td>
                  <td />
                  <td className="dz-num tabular dz-bold">{fmtNum(doubleEntry.incomeStatement.operatingProfit)}</td>
                </tr>

                {/* 63 Ⅵ. 영업외수익 */}
                <tr className="dz-subrow">
                  <td className="dz-center tabular">63</td>
                  <td />
                  <td className="dz-bold">Ⅵ. 영 업 외 수 익</td>
                  <td />
                  <td className="dz-num tabular dz-bold">
                    {fmtNum(doubleEntry.incomeStatement.totalNonOperatingIncome)}
                  </td>
                </tr>
                {doubleEntry.incomeStatement.lines
                  .filter((l) => l.section === '영업외수익')
                  .map((l) => (
                    <tr key={`dz_is_noi_${l.accountCode}`}>
                      <td className="dz-center tabular">{l.ntsCode}</td>
                      <td className="dz-center tabular">{l.accountCode}</td>
                      <td>&nbsp;&nbsp;&nbsp;&nbsp;{l.accountName}</td>
                      <td className="dz-num tabular">{fmtNum(l.amount)}</td>
                      <td />
                    </tr>
                  ))}

                {/* 81 Ⅶ. 영업외비용 */}
                <tr className="dz-subrow">
                  <td className="dz-center tabular">81</td>
                  <td />
                  <td className="dz-bold">Ⅶ. 영 업 외 비 용</td>
                  <td />
                  <td className="dz-num tabular dz-bold">
                    {fmtNum(doubleEntry.incomeStatement.totalNonOperatingExpense)}
                  </td>
                </tr>
                {doubleEntry.incomeStatement.lines
                  .filter((l) => l.section === '영업외비용')
                  .map((l) => (
                    <tr key={`dz_is_noe_${l.accountCode}`}>
                      <td className="dz-center tabular">{l.ntsCode}</td>
                      <td className="dz-center tabular">{l.accountCode}</td>
                      <td>&nbsp;&nbsp;&nbsp;&nbsp;{l.accountName}</td>
                      <td className="dz-num tabular">{fmtNum(l.amount)}</td>
                      <td />
                    </tr>
                  ))}

                {/* 99 Ⅷ. 당기순손익 */}
                <tr className="dz-totalrow">
                  <td className="dz-center tabular">99</td>
                  <td className="dz-center tabular">375</td>
                  <td className="dz-bold">Ⅷ. 당 기 순 손 익 (Ⅴ ＋ Ⅵ － Ⅶ)</td>
                  <td />
                  <td className="dz-num tabular dz-bold dz-double-underline">
                    {fmtNum(doubleEntry.incomeStatement.netIncome)}
                  </td>
                </tr>
              </tbody>
            </table>
            <div className="dz-footnote">
              ※ [별지 제40호의7서식] 작성방법 제9호에 따라 <strong>17번 ② 당기총원가</strong>는 [별지 제40호의8서식] 제3쪽 3. 분양원가명세서의 <strong>54번 Ⅺ. 당기완성주택 등 공사비</strong> 금액과 일치합니다.
            </div>
          </article>
        </section>
      )}

      {/* ===================================================================== */}
      {/* 4. 표준원가명세서 — 제3쪽 3. 분양원가 명세서 [별지 제40호의8서식]       */}
      {/* ===================================================================== */}
      {shouldShow('cost_statement') && (() => {
        const pcs = doubleEntry.costStatement.parcelCostSchedule;
        return (
          <section className="dz-sheet-scroll">
            <article className="dz-sheet dz-page-break">
              {renderDocHeader({
                formBadge: '[소득세법 시행규칙 별지 제40호의8서식 <개정 2025. 3. 21.> 제3쪽]',
                title: '3. 분 양 원 가 명 세 서 (건설업 및 부동산매매업)',
                periodLine: `당기 : ${fmtDateKorean(periodStart)} ~ ${fmtDateKorean(periodEnd)} (국세청 법정 코드 01~54)`,
                showApprovalBox: true,
              })}

              <table className="dz-table">
                <thead>
                  <tr>
                    <th style={{ width: '9%' }}>코드번호</th>
                    <th style={{ width: '43%' }}>계 정 과 목</th>
                    <th style={{ width: '18%' }}>세부 금액 (원)</th>
                    <th style={{ width: '18%' }}>합계 금액 (원)</th>
                    <th style={{ width: '12%' }}>매핑 내역</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="dz-subrow">
                    <td className="dz-center tabular">01</td>
                    <td className="dz-bold">Ⅰ. 재 료 비</td>
                    <td />
                    <td className="dz-num tabular dz-bold">{fmtNum(pcs.materialCost)}</td>
                    <td>건설용지·매입</td>
                  </tr>
                  <tr>
                    <td className="dz-center tabular">02</td>
                    <td className="dz-bold">&nbsp;&nbsp;1. 건설용지비 (부동산 매입원가)</td>
                    <td />
                    <td className="dz-num tabular">{fmtNum(pcs.materialCost)}</td>
                    <td />
                  </tr>
                  <tr>
                    <td className="dz-center tabular">03</td>
                    <td>&nbsp;&nbsp;&nbsp;&nbsp;① 기초재고액</td>
                    <td className="dz-num tabular">{fmtNum(pcs.landOpening)}</td>
                    <td />
                    <td />
                  </tr>
                  <tr>
                    <td className="dz-center tabular">04</td>
                    <td>&nbsp;&nbsp;&nbsp;&nbsp;② 당기매입액 (경매 낙찰가 · 공매 · 일반매매 대금)</td>
                    <td className="dz-num tabular">{fmtNum(pcs.landAcquisitions)}</td>
                    <td />
                    <td>낙찰가/잔금</td>
                  </tr>
                  <tr>
                    <td className="dz-center tabular">05</td>
                    <td>&nbsp;&nbsp;&nbsp;&nbsp;③ 기말재고액 (-)</td>
                    <td className="dz-num tabular">{fmtNum(pcs.landEnding)}</td>
                    <td />
                    <td />
                  </tr>
                  <tr className="dz-subrow">
                    <td className="dz-center tabular">11</td>
                    <td className="dz-bold">Ⅱ. 노 무 비</td>
                    <td />
                    <td className="dz-num tabular dz-bold">{fmtNum(pcs.laborCost)}</td>
                    <td>해당 시 기재</td>
                  </tr>
                  <tr className="dz-subrow">
                    <td className="dz-center tabular">16</td>
                    <td className="dz-bold">Ⅲ. 외 주 비 (자본적지출 · 리모델링 공사비)</td>
                    <td />
                    <td className="dz-num tabular dz-bold">{fmtNum(pcs.outsourcingCost)}</td>
                    <td>자본적지출</td>
                  </tr>
                  <tr className="dz-subrow">
                    <td className="dz-center tabular">17</td>
                    <td className="dz-bold">Ⅳ. 경 비</td>
                    <td />
                    <td className="dz-num tabular dz-bold">{fmtNum(pcs.overheadTotal)}</td>
                    <td>취득부대비용</td>
                  </tr>
                  <tr>
                    <td className="dz-center tabular">25</td>
                    <td>&nbsp;&nbsp;&nbsp;&nbsp;8. 세금과공과 (취득세·등록면허세·교육세·채권할인료)</td>
                    <td className="dz-num tabular">{fmtNum(pcs.overheadTaxAndDues)}</td>
                    <td />
                    <td>취득세·채권</td>
                  </tr>
                  <tr>
                    <td className="dz-center tabular">34</td>
                    <td>&nbsp;&nbsp;&nbsp;&nbsp;17. 지급수수료 (법무사 보수 · 등기비 · 취득중개보수)</td>
                    <td className="dz-num tabular">{fmtNum(pcs.overheadCommissions)}</td>
                    <td />
                    <td>등기·매수복비</td>
                  </tr>
                  <tr>
                    <td className="dz-center tabular">41</td>
                    <td>&nbsp;&nbsp;&nbsp;&nbsp;24. 보상비 (명도 합의금 · 이사비 · 강제집행비)</td>
                    <td className="dz-num tabular">{fmtNum(pcs.overheadCompensation)}</td>
                    <td />
                    <td>명도·이사비</td>
                  </tr>
                  {pcs.overheadOther > 0 && (
                    <tr>
                      <td className="dz-center tabular">43</td>
                      <td>&nbsp;&nbsp;&nbsp;&nbsp;26. 기타 경비 소계 (기타 취득부대원가)</td>
                      <td className="dz-num tabular">{fmtNum(pcs.overheadOther)}</td>
                      <td />
                      <td>기타 원가</td>
                    </tr>
                  )}
                  <tr className="dz-subrow">
                    <td className="dz-center tabular">48</td>
                    <td className="dz-bold">Ⅴ. 당 기 총 공 사 비 용 (Ⅰ ＋ Ⅱ ＋ Ⅲ ＋ Ⅳ)</td>
                    <td />
                    <td className="dz-num tabular dz-bold">{fmtNum(pcs.totalCurrentConstructionCost)}</td>
                    <td>당기 취득총계</td>
                  </tr>
                  <tr>
                    <td className="dz-center tabular">50</td>
                    <td>Ⅶ. 기 초 미 완 성 주 택 등</td>
                    <td />
                    <td className="dz-num tabular">{fmtNum(pcs.openingWip)}</td>
                    <td />
                  </tr>
                  <tr className="dz-subrow">
                    <td className="dz-center tabular">51</td>
                    <td className="dz-bold">Ⅷ. 합 계 (Ⅴ ＋ Ⅵ ＋ Ⅶ)</td>
                    <td />
                    <td className="dz-num tabular dz-bold">{fmtNum(pcs.subtotalWip)}</td>
                    <td />
                  </tr>
                  <tr>
                    <td className="dz-center tabular">52</td>
                    <td>Ⅸ. 기 말 미 완 성 주 택 등 (-)</td>
                    <td />
                    <td className="dz-num tabular">{fmtNum(pcs.endingWip)}</td>
                    <td />
                  </tr>
                  <tr className="dz-totalrow">
                    <td className="dz-center tabular">54</td>
                    <td className="dz-bold">Ⅺ. 당 기 완 성 주 택 등 공 사 비 (Ⅷ － Ⅸ － Ⅹ)</td>
                    <td />
                    <td className="dz-num tabular dz-bold dz-double-underline">
                      {fmtNum(pcs.completedHousingCost)}
                    </td>
                    <td><strong>손익 17번 연동</strong></td>
                  </tr>
                </tbody>
              </table>

              <div className="dz-footnote">
                ※ 표준손익계산서 [별지 제40호의7] 연결 검증: 기초완성건물(16번 {fmtNum(doubleEntry.costStatement.openingInventory)}원) ＋ 당기총원가(17번·54번 {fmtNum(pcs.completedHousingCost)}원) － 기말완성건물(18번 {fmtNum(doubleEntry.costStatement.endingInventory)}원) ＝ <strong>매출원가(15번 {fmtNum(doubleEntry.costStatement.costOfGoodsSold)}원)</strong>
              </div>

              {doubleEntry.costStatement.propertyRows.length > 0 && (
                <>
                  <div className="dz-section-title">부속명세 : 판매용부동산 물건별 취득·공사원가 현황</div>
                  <table className="dz-table">
                    <thead>
                      <tr>
                        <th style={{ width: '16%' }}>사건/관리번호</th>
                        <th style={{ width: '26%' }}>물건명</th>
                        <th style={{ width: '12%' }}>구분</th>
                        <th style={{ width: '13%' }}>매입·낙찰가</th>
                        <th style={{ width: '11%' }}>취득부대비</th>
                        <th style={{ width: '11%' }}>자본적지출</th>
                        <th style={{ width: '11%' }}>원가 합계</th>
                      </tr>
                    </thead>
                    <tbody>
                      {doubleEntry.costStatement.propertyRows.map((pr) => (
                        <tr key={`csp_${pr.caseId}`}>
                          <td className="tabular">{pr.caseNumber}</td>
                          <td>{pr.title}</td>
                          <td className="dz-center">
                            <strong>{pr.isSold ? '매출원가' : '기말재고(26)'}</strong>
                          </td>
                          <td className="dz-num tabular">{fmtNum(pr.purchasePrice)}</td>
                          <td className="dz-num tabular">{fmtNum(pr.acquisitionFees)}</td>
                          <td className="dz-num tabular">{fmtNum(pr.capitalRepair)}</td>
                          <td className="dz-num tabular dz-bold">{fmtNum(pr.totalCost)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </>
              )}
            </article>
          </section>
        );
      })()}

      {/* ===================================================================== */}
      {/* 5. 합계잔액시산표 (더존 정통 5열 대칭형: 차변잔액|차변합계|과목|대변합계|대변잔액) */}
      {/* ===================================================================== */}
      {shouldShow('trial_balance') && (
        <section className="dz-sheet-scroll">
          <article className="dz-sheet dz-page-break">
            {renderDocHeader({
              formBadge: '[회계장부 공식 부속서류 · 더존 Smart A 표준 5열 대칭형]',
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

      {/* ===================================================================== */}
      {/* 6. 법정 세무조정 서식 2종 (별지 제47호서식 + 별지 제52호서식(2))        */}
      {/* ===================================================================== */}
      {shouldShow('tax_adjustment') && (
        <section className="dz-sheet-scroll">
          <article className="dz-sheet dz-page-break">
            {renderDocHeader({
              formBadge: '[소득세법 시행규칙 별지 제47호서식 · 별지 제52호서식(2)]',
              title: '세 무 조 정 계 산 서 (소득금액조정 · 총수입금액 대사)',
              periodLine: `과세기간 : ${fmtDateKorean(periodStart)} ~ ${fmtDateKorean(periodEnd)} · ${ntsForms.regimeAssessment.badgeLabel}`,
              showApprovalBox: false,
            })}

            <div className="dz-section-title">1. 소득금액조정합계표 [별지 제47호서식]</div>
            <table className="dz-table">
              <thead>
                <tr>
                  <th colSpan={3} style={{ width: '50%' }}>① 총수입금액 산입 및 필요경비 불산입 (가산)</th>
                  <th colSpan={3} style={{ width: '50%' }}>② 필요경비 산입 및 총수입금액 불산입 (차감)</th>
                </tr>
                <tr>
                  <th style={{ width: '24%' }}>과목</th>
                  <th style={{ width: '15%' }}>금액</th>
                  <th style={{ width: '11%' }}>처분</th>
                  <th style={{ width: '24%' }}>과목</th>
                  <th style={{ width: '15%' }}>금액</th>
                  <th style={{ width: '11%' }}>처분</th>
                </tr>
              </thead>
              <tbody>
                {(() => {
                  const maxRows = Math.max(2, ntsForms.form47.additions.length, ntsForms.form47.deductions.length);
                  const rows = [];
                  for (let i = 0; i < maxRows; i++) {
                    const add = ntsForms.form47.additions[i];
                    const ded = ntsForms.form47.deductions[i];
                    rows.push(
                      <tr key={`dz_f47_${i}`}>
                        <td>{add ? add.subject : i === 0 && ntsForms.form47.additions.length === 0 ? '(해당 사항 없음)' : ''}</td>
                        <td className="dz-num tabular">{add ? fmtNum(add.amount) : ''}</td>
                        <td className="dz-center">
                          {add ? (add.disposal === 'retained' ? '유보' : add.disposal === 'outflow' ? '사외유출' : '기타') : ''}
                        </td>
                        <td className="dz-mid-border">
                          {ded ? ded.subject : i === 0 && ntsForms.form47.deductions.length === 0 ? '(해당 사항 없음)' : ''}
                        </td>
                        <td className="dz-num tabular">{ded ? fmtNum(ded.amount) : ''}</td>
                        <td className="dz-center">
                          {ded ? (ded.disposal === 'retained' ? '유보' : ded.disposal === 'outflow' ? '사외유출' : '기타') : ''}
                        </td>
                      </tr>
                    );
                  }
                  return rows;
                })()}
                <tr className="dz-subrow">
                  <td className="dz-bold">가산 조정 합계</td>
                  <td className="dz-num tabular dz-bold">{fmtNum(ntsForms.form47.totalAdditions)}</td>
                  <td />
                  <td className="dz-mid-border dz-bold">차감 조정 합계</td>
                  <td className="dz-num tabular dz-bold">{fmtNum(ntsForms.form47.totalDeductions)}</td>
                  <td />
                </tr>
                <tr className="dz-totalrow">
                  <td colSpan={4} className="dz-bold">
                    결산서상 당기순이익 ({fmtNum(ntsForms.form47.bookNetIncome)}) + 가산 ({fmtNum(ntsForms.form47.totalAdditions)}) - 차감 ({fmtNum(ntsForms.form47.totalDeductions)}) = 최종 사업소득금액
                  </td>
                  <td colSpan={2} className="dz-num tabular dz-bold dz-double-underline">
                    {fmtNum(ntsForms.form47.adjustedTaxableIncome)}
                  </td>
                </tr>
              </tbody>
            </table>

            <div className="dz-section-title" style={{ marginTop: 18 }}>
              2. 조정후 총수입금액 명세서 [별지 제52호서식(2) · 부가가치세 과세표준 대사]
            </div>
            <table className="dz-table">
              <thead>
                <tr>
                  <th style={{ width: '36%' }}>항목 구분</th>
                  <th style={{ width: '40%' }}>내용 / 조정 사유</th>
                  <th style={{ width: '24%' }}>금액 (원)</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>① 부가가치세 과세표준 (과세 공급가액)</td>
                  <td>과세 세금계산서 · 카드 · 현금영수증 매출</td>
                  <td className="dz-num tabular">{fmtNum(ntsForms.form52.vatTaxableSupply)}</td>
                </tr>
                <tr>
                  <td>② 부가가치세 면세수입금액</td>
                  <td>국민주택 매매 · 주택임대 등 면세 재화·용역 공급</td>
                  <td className="dz-num tabular">{fmtNum(ntsForms.form52.vatExemptGoodsSupply)}</td>
                </tr>
                <tr className="dz-subrow">
                  <td className="dz-bold">③ 부가가치세 신고 매출 합계 (① + ②)</td>
                  <td>부가가치세 과세표준명세 합계</td>
                  <td className="dz-num tabular dz-bold">{fmtNum(ntsForms.form52.vatReportedTotal)}</td>
                </tr>
                {ntsForms.form52.reconcilingItems.map((ri, idx) => (
                  <tr key={`dz_f52_${idx}`}>
                    <td>④ 차액 조정 (+)</td>
                    <td>{ri.label}</td>
                    <td className="dz-num tabular">{fmtNum(ri.amount)}</td>
                  </tr>
                ))}
                <tr>
                  <td className="dz-bold">⑤ 조정후 총수입금액 (③ + ④)</td>
                  <td>소득세 총수입금액 기준 조정 계</td>
                  <td className="dz-num tabular dz-bold">{fmtNum(ntsForms.form52.adjustedGrossRevenue)}</td>
                </tr>
                <tr>
                  <td className="dz-bold">⑥ 장부상 총수입금액 (표준손익계산서)</td>
                  <td>매출액 + 영업외수익 (임대보증금 {fmtNum(ntsForms.form52.excludedLiabilityDeposits)}원 부채 제외)</td>
                  <td className="dz-num tabular dz-bold">{fmtNum(ntsForms.form52.ledgerGrossIncome)}</td>
                </tr>
                <tr className="dz-totalrow">
                  <td className="dz-bold">⑦ 대사 차액 (⑤ - ⑥)</td>
                  <td><strong>{ntsForms.form52.isReconciled ? '일치 (차액 0원 검증 완료)' : '차액 검토 필요'}</strong></td>
                  <td className="dz-num tabular dz-bold dz-double-underline">
                    {fmtNum(ntsForms.form52.reconciliationDiff)}
                  </td>
                </tr>
              </tbody>
            </table>
          </article>
        </section>
      )}

      {/* ===================================================================== */}
      {/* 7. 토지등 매매차익 예정신고서 및 납부계산서 [별지 제16호서식]          */}
      {/* ===================================================================== */}
      {shouldShow('form16') && (
        <section className="dz-sheet-scroll">
          <article className="dz-sheet dz-page-break">
            {renderDocHeader({
              formBadge: '[소득세법 시행규칙 별지 제16호서식 · 부동산매매업자 예정신고]',
              title: '토지등 매매차익 예정신고서 및 납부계산서',
              periodLine: `신고대상 : ${fmtDateKorean(periodStart)} ~ ${fmtDateKorean(periodEnd)} 매도 부동산 (양도월 말일 + 2개월 이내 신고)`,
              showApprovalBox: true,
            })}

            {supplementalForms.form16.rows.length === 0 ? (
              <div className="dz-footnote" style={{ padding: '16px 12px', textAlign: 'center' }}>
                조회 기간 내 매도 완료(매도대금 수령)된 부동산 물건이 없어 [별지 제16호서식] 예정신고 대상이 없습니다.
              </div>
            ) : (
              <>
                <div className="dz-section-title">1. 토지등 매매차익 계산명세서 (물건별)</div>
                <table className="dz-table">
                  <thead>
                    <tr>
                      <th style={{ width: '21%' }}>소재지 / 사건번호</th>
                      <th style={{ width: '11%' }}>취득일 / 매도일</th>
                      <th style={{ width: '10%' }}>보유 / 기한</th>
                      <th style={{ width: '12%' }}>⑧ 양도가액</th>
                      <th style={{ width: '12%' }}>⑨ 취득가액</th>
                      <th style={{ width: '11%' }}>⑩ 자본적지출</th>
                      <th style={{ width: '10%' }}>⑪ 양도비</th>
                      <th style={{ width: '13%' }}>⑫ 매매차익</th>
                    </tr>
                  </thead>
                  <tbody>
                    {supplementalForms.form16.rows.map((r) => (
                      <tr key={`f16_${r.caseId}`}>
                        <td>
                          <strong>{r.title}</strong>
                          <div style={{ fontSize: 10.5, color: '#4B5563' }}>
                            {r.caseNumber} · {r.propertyTypeLabel}
                          </div>
                        </td>
                        <td className="dz-center tabular" style={{ fontSize: 11 }}>
                          <div>{r.acquisitionDate || '-'}</div>
                          <div>~ {r.soldDate || '-'}</div>
                        </td>
                        <td className="dz-center tabular" style={{ fontSize: 11 }}>
                          <div>{r.holdingDays > 0 ? `${r.holdingDays}일` : '-'}</div>
                          <strong style={{ color: '#991B1B' }}>{r.provisionalDeadline || '-'}</strong>
                        </td>
                        <td className="dz-num tabular">{fmtNum(r.disposalProceeds)}</td>
                        <td className="dz-num tabular">{fmtNum(r.acquisitionCost)}</td>
                        <td className="dz-num tabular">{fmtNum(r.capitalExpenditure)}</td>
                        <td className="dz-num tabular">{fmtNum(r.disposalExpenses)}</td>
                        <td className="dz-num tabular dz-bold">{fmtNum(r.transferGain)}</td>
                      </tr>
                    ))}
                    <tr className="dz-subrow">
                      <td colSpan={3} className="dz-center dz-bold">합 계 ({supplementalForms.form16.rows.length}건)</td>
                      <td className="dz-num tabular dz-bold">{fmtNum(supplementalForms.form16.totalDisposalProceeds)}</td>
                      <td colSpan={3} className="dz-num tabular dz-bold">
                        필요경비 계 {fmtNum(supplementalForms.form16.totalNecessaryExpenses)}
                      </td>
                      <td className="dz-num tabular dz-bold">{fmtNum(supplementalForms.form16.totalTransferGain)}</td>
                    </tr>
                  </tbody>
                </table>

                <div className="dz-section-title" style={{ marginTop: 14 }}>2. 예정신고 세액 계산 및 납부계산서</div>
                <table className="dz-table">
                  <thead>
                    <tr>
                      <th style={{ width: '24%' }}>물건명</th>
                      <th style={{ width: '13%' }}>⑫ 매매차익</th>
                      <th style={{ width: '11%' }}>⑬ 기본공제</th>
                      <th style={{ width: '13%' }}>⑭ 과세표준</th>
                      <th style={{ width: '15%' }}>⑮ 적용세율</th>
                      <th style={{ width: '12%' }}>⑯ 산출세액</th>
                      <th style={{ width: '12%' }}>지방소득세(10%)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {supplementalForms.form16.rows.map((r) => (
                      <tr key={`f16t_${r.caseId}`}>
                        <td><strong>{r.title}</strong></td>
                        <td className="dz-num tabular">{fmtNum(r.transferGain)}</td>
                        <td className="dz-num tabular">{fmtNum(r.basicDeduction)}</td>
                        <td className="dz-num tabular">{fmtNum(r.taxableBase)}</td>
                        <td className="dz-center" style={{ fontSize: 11 }}>{r.appliedRateLabel}</td>
                        <td className="dz-num tabular dz-bold">{fmtNum(r.calculatedIncomeTax)}</td>
                        <td className="dz-num tabular">{fmtNum(r.localIncomeTax)}</td>
                      </tr>
                    ))}
                    <tr className="dz-totalrow">
                      <td colSpan={5} className="dz-bold">
                        예정신고 자진납부세액 합계 (소득세 {fmtNum(supplementalForms.form16.totalCalculatedIncomeTax)}원 + 지방소득세 {fmtNum(supplementalForms.form16.totalLocalIncomeTax)}원)
                      </td>
                      <td colSpan={2} className="dz-num tabular dz-bold dz-double-underline">
                        {fmtNum(supplementalForms.form16.totalPayableTax)}
                      </td>
                    </tr>
                  </tbody>
                </table>

                <div className="dz-footnote">
                  ※ 소득세법 제69조: 부동산매매업자는 토지 또는 건물 매매일이 속하는 달의 말일부터 2개월 이내에 매매차익 예정신고·납부를 이행해야 하며(무신고 시 가산세), 기납부한 예정신고세액은 익년 5월 종합소득세 확정신고 시 전액 기납부세액으로 차감됩니다.
                </div>
              </>
            )}
          </article>
        </section>
      )}

      {/* ===================================================================== */}
      {/* 8. 영수증수취명세서 [별지 제40호의5서식]                               */}
      {/* ===================================================================== */}
      {shouldShow('form40_5') && (
        <section className="dz-sheet-scroll">
          <article className="dz-sheet dz-page-break">
            {renderDocHeader({
              formBadge: '[소득세법 시행규칙 별지 제40호의5서식 · 복식부기의무자 제출]',
              title: '영 수 증 수 취 명 세 서 (건당 3만 원 초과 지출 검토)',
              periodLine: `과세기간 : ${fmtDateKorean(periodStart)} ~ ${fmtDateKorean(periodEnd)} (소득세법 제160조의2 · 제81조의6)`,
              showApprovalBox: true,
            })}

            <div className="dz-section-title">1. 지출증빙 수취 구분 요약 (전체 지출 · 자산취득 대사)</div>
            <table className="dz-table">
              <thead>
                <tr>
                  <th style={{ width: '40%' }}>증빙 수취 구분</th>
                  <th style={{ width: '12%' }}>건수</th>
                  <th style={{ width: '22%' }}>합계 금액 (원)</th>
                  <th style={{ width: '26%' }}>세법상 처리</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>법정 적격증빙 (세금계산서 · 계산서 · 신용카드 · 현금영수증)</td>
                  <td className="dz-center tabular">{supplementalForms.form40_5.qualifiedCount}건</td>
                  <td className="dz-num tabular">{fmtNum(supplementalForms.form40_5.qualifiedTotal)}</td>
                  <td>명세서 제출 제외 (정상)</td>
                </tr>
                <tr>
                  <td>건당 3만 원 이하 소액 거래</td>
                  <td className="dz-center tabular">{supplementalForms.form40_5.underThresholdCount}건</td>
                  <td className="dz-num tabular">{fmtNum(supplementalForms.form40_5.underThresholdTotal)}</td>
                  <td>명세서 작성 제외</td>
                </tr>
                <tr className="dz-subrow">
                  <td className="dz-bold">⑪ 명세서제출제외대상 (고지서·법원납부·부동산취득대금·금융이자·명도합의 등)</td>
                  <td className="dz-center tabular dz-bold">{supplementalForms.form40_5.exemptCount}건</td>
                  <td className="dz-num tabular dz-bold">{fmtNum(supplementalForms.form40_5.exemptTotal)}</td>
                  <td>시행령 §208의2 특례 (가산세 없음)</td>
                </tr>
                <tr className="dz-subrow">
                  <td className="dz-bold">⑫ 명세서제출대상 (3만 원 초과 간이영수증 · 증빙미첨부 · 비특례 이체)</td>
                  <td className="dz-center tabular dz-bold">{supplementalForms.form40_5.reportableCount}건</td>
                  <td className="dz-num tabular dz-bold">{fmtNum(supplementalForms.form40_5.reportableTotal)}</td>
                  <td>
                    <strong style={{ color: supplementalForms.form40_5.reportableCount > 0 ? '#991B1B' : '#166534' }}>
                      예상 가산세(2%): {fmtNum(supplementalForms.form40_5.estimatedPenalty2Pct)}원
                    </strong>
                  </td>
                </tr>
                <tr className="dz-totalrow">
                  <td className="dz-bold">⑬ 영수증수취명세서 합계 (⑪ ＋ ⑫)</td>
                  <td className="dz-center tabular dz-bold">
                    {supplementalForms.form40_5.exemptCount + supplementalForms.form40_5.reportableCount}건
                  </td>
                  <td className="dz-num tabular dz-bold dz-double-underline">
                    {fmtNum(supplementalForms.form40_5.totalNonQualifiedOver30k)}
                  </td>
                  <td>별지 제40호의5 합계</td>
                </tr>
              </tbody>
            </table>

            <div className="dz-section-title" style={{ marginTop: 14 }}>
              2. ⑫ 명세서제출대상 거래 명세 (가산세 2% 검토 대상)
            </div>
            <table className="dz-table">
              <thead>
                <tr>
                  <th style={{ width: '12%' }}>거래일자</th>
                  <th style={{ width: '17%' }}>거래처(상호)</th>
                  <th style={{ width: '13%' }}>사업자번호</th>
                  <th style={{ width: '14%' }}>증빙유형</th>
                  <th style={{ width: '14%' }}>거래금액</th>
                  <th style={{ width: '30%' }}>검토 사유</th>
                </tr>
              </thead>
              <tbody>
                {supplementalForms.form40_5.reportableRows.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="dz-center" style={{ padding: 12, color: '#166534', fontWeight: 700 }}>
                      명세서제출대상(가산세 2% 대상) 거래가 0건입니다 — 모든 3만 원 초과 지출이 적격증빙 또는 특례 대상입니다.
                    </td>
                  </tr>
                ) : (
                  supplementalForms.form40_5.reportableRows.map((r) => (
                    <tr key={`f405_rep_${r.entryId}`}>
                      <td className="dz-center tabular">{r.transactionDate}</td>
                      <td>{r.counterpartyName}</td>
                      <td className="dz-center tabular">{r.counterpartyBizNo}</td>
                      <td className="dz-center">{r.evidenceLabel}</td>
                      <td className="dz-num tabular dz-bold">{fmtNum(r.amount)}</td>
                      <td style={{ fontSize: 11 }}>{r.reason}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>

            {supplementalForms.form40_5.exemptRows.length > 0 && (
              <>
                <div className="dz-section-title" style={{ marginTop: 14 }}>
                  3. ⑪ 명세서제출제외대상 내역 (시행령 §208의2 수취특례 확인)
                </div>
                <table className="dz-table">
                  <thead>
                    <tr>
                      <th style={{ width: '12%' }}>거래일자</th>
                      <th style={{ width: '18%' }}>거래처 / 기관</th>
                      <th style={{ width: '16%' }}>항목 구분</th>
                      <th style={{ width: '14%' }}>거래금액</th>
                      <th style={{ width: '40%' }}>특례 제외 근거</th>
                    </tr>
                  </thead>
                  <tbody>
                    {supplementalForms.form40_5.exemptRows.map((r) => (
                      <tr key={`f405_ex_${r.entryId}`}>
                        <td className="dz-center tabular">{r.transactionDate}</td>
                        <td>{r.counterpartyName}</td>
                        <td className="dz-center">{r.auctionCategory}</td>
                        <td className="dz-num tabular">{fmtNum(r.amount)}</td>
                        <td style={{ fontSize: 11 }}>{r.reason}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </>
            )}
          </article>
        </section>
      )}

      {/* ===================================================================== */}
      {/* 9. 간편장부소득금액계산서 [별지 제74호서식] & 부표 필요경비명세서       */}
      {/* ===================================================================== */}
      {shouldShow('form74') && (
        <section className="dz-sheet-scroll">
          <article className="dz-sheet dz-page-break">
            {renderDocHeader({
              formBadge: '[소득세법 시행규칙 별지 제74호서식 · 간편장부대상자 전용]',
              title: '간 편 장 부 소 득 금 액 계 산 서 (총수입금액 및 필요경비명세서)',
              periodLine: `과세기간 : ${fmtDateKorean(periodStart)} ~ ${fmtDateKorean(periodEnd)}`,
              showApprovalBox: true,
            })}

            <div className="dz-section-title">1. 간편장부소득금액계산서 요약 [별지 제74호서식]</div>
            <table className="dz-table">
              <thead>
                <tr>
                  <th style={{ width: '9%' }}>항목</th>
                  <th style={{ width: '47%' }}>구 분</th>
                  <th style={{ width: '22%' }}>금액 (원)</th>
                  <th style={{ width: '22%' }}>비고</th>
                </tr>
              </thead>
              <tbody>
                <tr className="dz-subrow">
                  <td className="dz-center">①</td>
                  <td className="dz-bold">총 수 입 금 액 (매출액 + 기타사업수입 · 보증금 제외)</td>
                  <td className="dz-num tabular dz-bold">{fmtNum(supplementalForms.form74.grossRevenue)}</td>
                  <td>부표 ① 합계</td>
                </tr>
                <tr>
                  <td className="dz-center">②-1</td>
                  <td>&nbsp;&nbsp;필요경비 — 매출원가 (기초재고 + 당기매입 - 기말재고)</td>
                  <td className="dz-num tabular">{fmtNum(supplementalForms.form74.cogs)}</td>
                  <td>매도 완료 물건 원가</td>
                </tr>
                <tr>
                  <td className="dz-center">②-2</td>
                  <td>&nbsp;&nbsp;필요경비 — 일반관리비 (제세공과·수선·이자·수수료 등)</td>
                  <td className="dz-num tabular">{fmtNum(supplementalForms.form74.generalExpenses)}</td>
                  <td>부표 ② 합계</td>
                </tr>
                <tr className="dz-subrow">
                  <td className="dz-center">②</td>
                  <td className="dz-bold">필 요 경 비 합 계 (②-1 ＋ ②-2)</td>
                  <td className="dz-num tabular dz-bold">{fmtNum(supplementalForms.form74.totalNecessaryExpenses)}</td>
                  <td>공제 부가세 제외 순액</td>
                </tr>
                <tr>
                  <td className="dz-center">③</td>
                  <td className="dz-bold">차 감 소 득 금 액 (① － ②)</td>
                  <td className="dz-num tabular dz-bold">{fmtNum(supplementalForms.form74.grossIncome)}</td>
                  <td>장부상 소득</td>
                </tr>
                <tr>
                  <td className="dz-center">④</td>
                  <td>(+) 총수입금액 산입 · 필요경비 불산입 (세무조정 가산)</td>
                  <td className="dz-num tabular">{fmtNum(supplementalForms.form74.additions)}</td>
                  <td>별지 제47호 연동</td>
                </tr>
                <tr>
                  <td className="dz-center">⑤</td>
                  <td>(-) 총수입금액 불산입 · 필요경비 산입 (세무조정 차감)</td>
                  <td className="dz-num tabular">{fmtNum(supplementalForms.form74.deductions)}</td>
                  <td>별지 제47호 연동</td>
                </tr>
                <tr className="dz-totalrow">
                  <td className="dz-center">⑥</td>
                  <td className="dz-bold">해 당 과 세 기 간 소 득 금 액 (③ ＋ ④ － ⑤)</td>
                  <td className="dz-num tabular dz-bold dz-double-underline">
                    {fmtNum(supplementalForms.form74.finalSimplifiedIncome)}
                  </td>
                  <td><strong>종소세 사업소득란 기재</strong></td>
                </tr>
              </tbody>
            </table>

            <div className="dz-section-title" style={{ marginTop: 14 }}>
              2. [별지 제74호 부표] 총수입금액 및 필요경비명세서
            </div>
            <table className="dz-table">
              <thead>
                <tr>
                  <th style={{ width: '10%' }}>항목코드</th>
                  <th style={{ width: '38%' }}>수입 · 필요경비 항목</th>
                  <th style={{ width: '10%' }}>건수</th>
                  <th style={{ width: '18%' }}>금액 (원)</th>
                  <th style={{ width: '24%' }}>내용</th>
                </tr>
              </thead>
              <tbody>
                {supplementalForms.form74.incomeLines.map((il, idx) => (
                  <tr key={`f74_inc_${idx}`}>
                    <td className="dz-center tabular">수입</td>
                    <td><strong>{il.label}</strong></td>
                    <td className="dz-center tabular">{il.count}건</td>
                    <td className="dz-num tabular">{fmtNum(il.amount)}</td>
                    <td>총수입금액 산입</td>
                  </tr>
                ))}
                {supplementalForms.form74.generalExpenseLines.map((gl) => (
                  <tr key={`f74_exp_${gl.itemCode}`}>
                    <td className="dz-center tabular">{gl.itemCode}</td>
                    <td>{gl.label}</td>
                    <td className="dz-center tabular">{gl.count}건</td>
                    <td className="dz-num tabular">{fmtNum(gl.amount)}</td>
                    <td style={{ fontSize: 11 }}>{gl.note}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="dz-footnote">
              ※ 절세 팁 (조세특례제한법 / 소득세법 제56조의2): 간편장부 대상자가 복식부기로 기장하여 신고하면 산출세액의 <strong>20% (연 100만 원 한도)</strong> 기장세액공제를 받을 수 있습니다. (현재 예상 기장세액공제 절세액: <strong>약 {fmtNum(supplementalForms.form74.doubleEntryCreditHint)}원</strong>)
            </div>
          </article>
        </section>
      )}

      {/* ===================================================================== */}
      {/* 10. 계정별원장 (전기이월 · 일자 · 전표번호 · 적요 · 차변 · 대변 · 잔액) */}
      {/* ===================================================================== */}
      {shouldShow('general_ledger') && (
        <section className="dz-sheet-scroll">
          <article className="dz-sheet">
            {renderDocHeader({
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
