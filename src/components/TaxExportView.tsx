import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpenCheck,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileArchive,
  FileSpreadsheet,
  FileText,
  HardDriveUpload,
  Printer,
  Scale,
} from 'lucide-react';
import type { AuctionCase, ExportBatch, LedgerEntry, UserProfile } from '../types/domain';
import {
  buildDoubleEntryPackage,
  buildSelfFilingSummary,
  BUSINESS_TYPE_LABELS,
  evaluateBookkeepingObligation,
  formatKRW,
  type BookkeepingModeChoice,
} from '../lib/taxBookkeepingEngine';

interface TaxExportViewProps {
  entries: LedgerEntry[];
  cases: AuctionCase[];
  batches: ExportBatch[];
  profile: UserProfile | null;
  busy: boolean;
  onGenerateExport: (params: {
    periodStart: string;
    periodEnd: string;
    caseIdFilter: string;
    mode: 'excel' | 'pdf' | 'zip' | 'drive';
    bookkeepingMode: BookkeepingModeChoice;
    filteredEntries: LedgerEntry[];
    allEntries: LedgerEntry[];
  }) => Promise<void>;
}

export const TaxExportView: React.FC<TaxExportViewProps> = ({
  entries,
  cases,
  batches,
  profile,
  busy,
  onGenerateExport,
}) => {
  const year = new Date().getFullYear();
  const [viewMode, setViewMode] = useState<'self_filing' | 'accountant_package'>('self_filing');
  const [selfSubTab, setSelfSubTab] = useState<'income_tax' | 'double_entry' | 'vat' | 'capital_gains'>('income_tax');
  const [bookkeepingMode, setBookkeepingMode] = useState<BookkeepingModeChoice>('auto');
  const [periodStart, setPeriodStart] = useState(`${year}-01-01`);
  const [periodEnd, setPeriodEnd] = useState(`${year}-12-31`);
  const [caseIdFilter, setCaseIdFilter] = useState('all');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [copyError, setCopyError] = useState<string | null>(null);

  const filteredEntries = useMemo(() => {
    return entries.filter((e) => {
      if (caseIdFilter !== 'all' && e.caseId !== caseIdFilter) return false;
      if (periodStart && e.transactionDate < periodStart) return false;
      if (periodEnd && e.transactionDate > periodEnd) return false;
      return true;
    });
  }, [entries, caseIdFilter, periodStart, periodEnd]);

  const selfSummary = useMemo(
    () => buildSelfFilingSummary(filteredEntries, cases, entries, profile),
    [filteredEntries, cases, entries, profile]
  );

  const obligation = useMemo(
    () => evaluateBookkeepingObligation(profile, selfSummary.obligationSalesAmount, bookkeepingMode, cases),
    [profile, selfSummary.obligationSalesAmount, bookkeepingMode, cases]
  );

  const isDoubleEntry = obligation.regime === 'double_entry';
  const isVatTaxpayer = profile?.businessType === 'general' || profile?.businessType === 'corporate';
  const isIndividual = profile?.businessType === 'individual';

  const doubleEntry = useMemo(
    () => buildDoubleEntryPackage(filteredEntries, cases, entries),
    [filteredEntries, cases, entries]
  );

  const tbBalanceSums = useMemo(() => {
    let debitBal = 0;
    let creditBal = 0;
    for (const row of doubleEntry.trialBalance) {
      debitBal += row.debitBalance;
      creditBal += row.creditBalance;
    }
    return { debitBal, creditBal };
  }, [doubleEntry.trialBalance]);

  const diagnostics = useMemo(() => {
    const missingImage = filteredEntries.filter((e) => !e.documentId).length;
    const warningCount = filteredEntries.filter((e) => e.warningFlags.length > 0).length;
    const unverified = filteredEntries.filter((e) => !e.isVerified).length;
    return {
      missingImage,
      warningCount,
      unverified,
      totalIncome: selfSummary.totalIncome,
      totalExpense: selfSummary.totalExpense,
      totalFixedAsset: selfSummary.totalFixedAsset,
    };
  }, [filteredEntries, selfSummary]);

  const copyAmount = async (key: string, amount: number) => {
    const plain = String(Math.round(amount));
    try {
      if (!navigator.clipboard) throw new Error('Clipboard API unavailable');
      await navigator.clipboard.writeText(plain);
      setCopyError(null);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1500);
    } catch {
      setCopyError('브라우저 클립보드 복사에 실패했습니다. 금액을 직접 선택해 복사해 주세요.');
      setTimeout(() => setCopyError(null), 3000);
    }
  };

  const setQuarterPreset = (q: 1 | 2 | 3 | 4 | 'h1' | 'h2' | 'all') => {
    if (q === 'all') {
      setPeriodStart(`${year}-01-01`);
      setPeriodEnd(`${year}-12-31`);
    } else if (q === 'h1') {
      setPeriodStart(`${year}-01-01`);
      setPeriodEnd(`${year}-06-30`);
    } else if (q === 'h2') {
      setPeriodStart(`${year}-07-01`);
      setPeriodEnd(`${year}-12-31`);
    } else if (q === 1) {
      setPeriodStart(`${year}-01-01`);
      setPeriodEnd(`${year}-03-31`);
    } else if (q === 2) {
      setPeriodStart(`${year}-04-01`);
      setPeriodEnd(`${year}-06-30`);
    } else if (q === 3) {
      setPeriodStart(`${year}-07-01`);
      setPeriodEnd(`${year}-09-30`);
    } else {
      setPeriodStart(`${year}-10-01`);
      setPeriodEnd(`${year}-12-31`);
    }
  };

  const thresholdDenom = obligation.thresholdAmount > 0 ? obligation.thresholdAmount : 80_000_000;
  const thresholdRatio = Math.min(
    100,
    Math.round((selfSummary.obligationSalesAmount / thresholdDenom) * 100)
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* Print-only document header */}
      <div className="print-header">
        <h2 style={{ margin: '0 0 4px', fontSize: 18 }}>
          낙찰장부 — {isDoubleEntry ? '복식부기 표준 세무신고 서식' : '간편장부 세무신고 서식'}
        </h2>
        <div style={{ fontSize: 12.5, color: '#334155' }}>
          사업자: {profile?.businessName || '미입력'} ({profile?.bizRegNo || '사업자번호 미입력'}) · 유형:{' '}
          {profile ? BUSINESS_TYPE_LABELS[profile.businessType] : '미설정'} · 조회기간: {periodStart} ~ {periodEnd}
        </div>
      </div>

      {copyError && (
        <div className="alert alert-warning no-print" role="status">
          <AlertTriangle size={16} />
          <span>{copyError}</span>
        </div>
      )}

      {/* Shared Period & Obligation Filter Header */}
      <div className="card">
        <div className="card-header" style={{ flexWrap: 'wrap', gap: 12 }}>
          <div>
            <h2 className="card-title">세무신고 · 직접 기장 (홈택스 셀프신고 & 세무사 전달)</h2>
            <p className="card-subtitle">
              일반과세자 매출 8,000만 원 이상 · 법인사업자 · 업종별 법정 기준 초과 시 자동으로{' '}
              <strong>복식부기 표준 서식 (매출원가·선수금 대체 포함)</strong>으로 전환됩니다.
            </p>
          </div>
          <div className="no-print" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              className={`chip-btn ${viewMode === 'self_filing' ? 'selected' : ''}`}
              onClick={() => setViewMode('self_filing')}
            >
              <BookOpenCheck size={14} />
              직접 세무신고 (홈택스)
            </button>
            <button
              type="button"
              className={`chip-btn ${viewMode === 'accountant_package' ? 'selected' : ''}`}
              onClick={() => setViewMode('accountant_package')}
            >
              <FileArchive size={14} />
              세무사 전달 패키지 (ZIP · PDF)
            </button>
          </div>
        </div>

        {/* Automatic Double-Entry Obligation Banner */}
        <div
          className={`alert ${isDoubleEntry ? 'alert-warning' : 'alert-info'}`}
          style={{ marginBottom: 16, flexDirection: 'column', alignItems: 'stretch', gap: 10 }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <Scale size={18} style={{ flexShrink: 0 }} />
              <strong>기장의무 판정: {obligation.regimeLabel}</strong>
              <span className="tag tag-neutral">
                {profile ? BUSINESS_TYPE_LABELS[profile.businessType] : '과세유형 미설정'}
              </span>
            </div>
            <div className="no-print" style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {(
                [
                  { id: 'auto', label: '자동 판정' },
                  { id: 'simplified', label: '간편장부 서식' },
                  { id: 'double_entry', label: '복식부기 서식' },
                ] as { id: BookkeepingModeChoice; label: string }[]
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  className={`chip-btn ${bookkeepingMode === m.id ? 'selected' : ''}`}
                  style={{ height: 28, padding: '0 10px', fontSize: 12 }}
                  onClick={() => setBookkeepingMode(m.id)}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          <div style={{ fontSize: 13 }}>{obligation.reason}</div>

          {!obligation.isCorporate && !isIndividual && obligation.thresholdAmount > 0 && (
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 4, flexWrap: 'wrap', gap: 6 }}>
                <span>
                  복식부기 기준 ({formatKRW(obligation.thresholdAmount)} · 공급가액, 보증금/미완료 선수금 제외)
                </span>
                <strong className="tabular">
                  {formatKRW(selfSummary.obligationSalesAmount)} / {formatKRW(obligation.thresholdAmount)} ({thresholdRatio}%)
                </strong>
              </div>
              <div className="progress-track">
                <div
                  className="progress-fill"
                  style={{
                    width: `${thresholdRatio}%`,
                    background: isDoubleEntry ? '#D97706' : '#0891B2',
                  }}
                />
              </div>
            </div>
          )}

          {obligation.guidanceNotes.length > 0 && (
            <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12.5, lineHeight: 1.55 }}>
              {obligation.guidanceNotes.map((n) => (
                <li key={n}>{n}</li>
              ))}
            </ul>
          )}
        </div>

        {/* Period Presets */}
        <div className="no-print" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 14 }}>
          <button
            type="button"
            className={`chip-btn ${periodStart === `${year}-01-01` && periodEnd === `${year}-12-31` ? 'selected' : ''}`}
            onClick={() => setQuarterPreset('all')}
          >
            {year}년 전체 (종소세·법인세)
          </button>
          <button
            type="button"
            className={`chip-btn ${periodStart === `${year}-01-01` && periodEnd === `${year}-06-30` ? 'selected' : ''}`}
            onClick={() => setQuarterPreset('h1')}
          >
            상반기 1기 (1~6월 부가세)
          </button>
          <button
            type="button"
            className={`chip-btn ${periodStart === `${year}-07-01` && periodEnd === `${year}-12-31` ? 'selected' : ''}`}
            onClick={() => setQuarterPreset('h2')}
          >
            하반기 2기 (7~12월 부가세)
          </button>
          <button
            type="button"
            className={`chip-btn ${periodStart === `${year}-01-01` && periodEnd === `${year}-03-31` ? 'selected' : ''}`}
            onClick={() => setQuarterPreset(1)}
          >
            1분기
          </button>
          <button
            type="button"
            className={`chip-btn ${periodStart === `${year}-04-01` && periodEnd === `${year}-06-30` ? 'selected' : ''}`}
            onClick={() => setQuarterPreset(2)}
          >
            2분기
          </button>
          <button
            type="button"
            className={`chip-btn ${periodStart === `${year}-07-01` && periodEnd === `${year}-09-30` ? 'selected' : ''}`}
            onClick={() => setQuarterPreset(3)}
          >
            3분기
          </button>
          <button
            type="button"
            className={`chip-btn ${periodStart === `${year}-10-01` && periodEnd === `${year}-12-31` ? 'selected' : ''}`}
            onClick={() => setQuarterPreset(4)}
          >
            4분기
          </button>
        </div>

        <div className="form-grid no-print" style={{ marginBottom: 16 }}>
          <div className="form-field">
            <label className="form-label" htmlFor="exp-start">
              신고 조회 시작일
            </label>
            <input
              id="exp-start"
              type="date"
              className="input"
              value={periodStart}
              onChange={(e) => setPeriodStart(e.target.value)}
            />
          </div>
          <div className="form-field">
            <label className="form-label" htmlFor="exp-end">
              신고 조회 종료일
            </label>
            <input
              id="exp-end"
              type="date"
              className="input"
              value={periodEnd}
              onChange={(e) => setPeriodEnd(e.target.value)}
            />
          </div>
          <div className="form-field full">
            <label className="form-label" htmlFor="exp-case">
              대상 물건
            </label>
            <select
              id="exp-case"
              className="select"
              value={caseIdFilter}
              onChange={(e) => setCaseIdFilter(e.target.value)}
            >
              <option value="all">전체 물건 통합 ({cases.length}건)</option>
              {cases.map((c) => (
                <option key={c.id} value={c.id}>
                  [{c.caseNumber}] {c.title}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Summary KPI Strip */}
        <div className="kpi-grid" style={{ marginBottom: 4 }}>
          <div className="kpi-card">
            <div className="kpi-label">총수입금액 (공급가 · 매출)</div>
            <div className="kpi-value tabular" style={{ color: 'var(--success-text)' }}>
              {formatKRW(selfSummary.totalIncomeSupply)}
            </div>
            <div className="kpi-sub">
              부가세 포함 {formatKRW(selfSummary.totalIncome)}
              {selfSummary.totalLiabilityDeposits > 0 && ` · 보증금(부채) ${formatKRW(selfSummary.totalLiabilityDeposits)} 제외`}
            </div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label">매출원가 + 당기 필요경비</div>
            <div className="kpi-value tabular">
              {formatKRW(selfSummary.soldPropertyCogs + selfSummary.totalExpenseTaxBook)}
            </div>
            <div className="kpi-sub">
              매도원가 {formatKRW(selfSummary.soldPropertyCogs)} · 경비 {formatKRW(selfSummary.totalExpenseTaxBook)}
            </div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label">{isDoubleEntry ? '당기순이익 (복식부기)' : '세무상 차감소득금액'}</div>
            <div className="kpi-value tabular" style={{ color: 'var(--secondary-text)' }}>
              {formatKRW(isDoubleEntry ? doubleEntry.incomeStatement.netIncome : selfSummary.operatingNetIncome)}
            </div>
            <div className="kpi-sub">
              {isDoubleEntry ? '표준손익계산서 (매출원가 반영)' : '총수입 - 매출원가 - 당기경비'}
            </div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label">예상 납부(환급) 부가세</div>
            <div
              className="kpi-value tabular"
              style={{ color: selfSummary.estimatedVatPayable < 0 ? 'var(--success-text)' : 'var(--text-primary)' }}
            >
              {formatKRW(selfSummary.estimatedVatPayable)}
            </div>
            <div className="kpi-sub">
              매출세 {formatKRW(selfSummary.vatSalesTax)} / 공제 {formatKRW(selfSummary.vatDeductiblePurchaseTax)}
            </div>
          </div>
        </div>
      </div>

      {/* MODE 1: DIRECT HOMETAX SELF-FILING VIEW */}
      {viewMode === 'self_filing' && (
        <div className="card">
          <div className="card-header" style={{ flexWrap: 'wrap', gap: 10 }}>
            <div>
              <h3 className="card-title">
                홈택스 직접 신고용 서식 ({isDoubleEntry ? '복식부기 표준 서식 적용' : '간편장부 서식 적용'})
              </h3>
              <p className="card-subtitle">
                금액 옆 [복사] 버튼으로 숫자를 복사해 홈택스 신고 화면에 바로 붙여넣고, 엑셀 서식으로 보관하세요.
              </p>
            </div>
            <div className="no-print" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={busy || filteredEntries.length === 0}
                onClick={() =>
                  onGenerateExport({
                    periodStart,
                    periodEnd,
                    caseIdFilter,
                    mode: 'excel',
                    bookkeepingMode,
                    filteredEntries,
                    allEntries: entries,
                  })
                }
              >
                <FileSpreadsheet size={15} />
                {isDoubleEntry ? '복식부기 서식 엑셀(.xlsx)' : '간편장부 서식 엑셀(.xlsx)'}
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => window.print()}
              >
                <Printer size={15} />
                현재 서식 인쇄 / PDF
              </button>
            </div>
          </div>

          <div className="tabs no-print" role="tablist" style={{ marginBottom: 16 }}>
            <button
              type="button"
              role="tab"
              aria-selected={selfSubTab === 'income_tax'}
              className={`tab-btn ${selfSubTab === 'income_tax' ? 'active' : ''}`}
              onClick={() => setSelfSubTab('income_tax')}
            >
              {isDoubleEntry ? '표준손익계산서 (종소세·법인세)' : '간편장부 소득금액계산서'}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={selfSubTab === 'double_entry'}
              className={`tab-btn ${selfSubTab === 'double_entry' ? 'active' : ''}`}
              onClick={() => setSelfSubTab('double_entry')}
            >
              복식부기 분개장 · 재무상태표 · 시산표 {isDoubleEntry ? '(필수)' : ''}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={selfSubTab === 'vat'}
              className={`tab-btn ${selfSubTab === 'vat' ? 'active' : ''}`}
              onClick={() => setSelfSubTab('vat')}
            >
              부가가치세 신고 요약
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={selfSubTab === 'capital_gains'}
              className={`tab-btn ${selfSubTab === 'capital_gains' ? 'active' : ''}`}
              onClick={() => setSelfSubTab('capital_gains')}
            >
              물건별 매매·양도차익 명세
            </button>
          </div>

          {filteredEntries.length === 0 ? (
            <div className="empty-state">
              <h3>선택한 기간에 기장된 내역이 없습니다</h3>
              <p>수입 또는 지출을 기장하면 홈택스 직접 신고용 서식과 복식부기 재무제표가 자동으로 집계됩니다.</p>
            </div>
          ) : (
            <>
              {/* Subtab 1: Income Tax (Simplified OR Standard Income Statement) */}
              {selfSubTab === 'income_tax' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
                  {isDoubleEntry ? (
                    <>
                      <div className="alert alert-warning" style={{ marginBottom: 0 }}>
                        <Scale size={17} style={{ flexShrink: 0, marginTop: 2 }} />
                        <div>
                          <strong>복식부기 표준손익계산서 (홈택스 입력 기준)</strong> — 매도 완료 물건의 계약금 선수금 대체와 누적 취득원가·자본적지출(451 매출원가)이 자동 반영되었습니다. 아래 계정과목별 금액을 홈택스 <em>표준손익계산서</em>에 입력하고, [복식부기 분개장·재무상태표·시산표] 탭을 함께 확인하세요.
                        </div>
                      </div>
                      <div className="table-wrap">
                        <table className="ledger-table">
                          <thead>
                            <tr>
                              <th>항목 구분</th>
                              <th>계정코드</th>
                              <th>표준 계정과목</th>
                              <th className="num-col">금액 (원)</th>
                              <th className="no-print">홈택스 복사</th>
                            </tr>
                          </thead>
                          <tbody>
                            {doubleEntry.incomeStatement.lines.map((l) => (
                              <tr key={`${l.section}_${l.accountCode}`}>
                                <td>
                                  <span
                                    className={`tag ${
                                      l.section === '매출액' || l.section === '영업외수익'
                                        ? 'tag-green'
                                        : l.section === '매출원가'
                                          ? 'tag-amber'
                                          : 'tag-neutral'
                                    }`}
                                  >
                                    {l.section}
                                  </span>
                                </td>
                                <td className="tabular">{l.accountCode}</td>
                                <td><strong>{l.accountName}</strong></td>
                                <td className="num-col tabular">{formatKRW(l.amount)}</td>
                                <td className="no-print">
                                  <button
                                    type="button"
                                    className="btn btn-ghost btn-sm"
                                    onClick={() => copyAmount(`is_${l.accountCode}`, l.amount)}
                                  >
                                    {copiedKey === `is_${l.accountCode}` ? <Check size={14} /> : <Copy size={14} />}
                                    {copiedKey === `is_${l.accountCode}` ? '복사됨' : '복사'}
                                  </button>
                                </td>
                              </tr>
                            ))}
                            <tr style={{ background: 'var(--bg-subtle)' }}>
                              <td colSpan={3}><strong>① 매출액 합계</strong></td>
                              <td className="num-col tabular"><strong>{formatKRW(doubleEntry.incomeStatement.totalRevenue)}</strong></td>
                              <td className="no-print">
                                <button
                                  type="button"
                                  className="btn btn-ghost btn-sm"
                                  onClick={() => copyAmount('is_rev', doubleEntry.incomeStatement.totalRevenue)}
                                >
                                  {copiedKey === 'is_rev' ? <Check size={14} /> : <Copy size={14} />} 복사
                                </button>
                              </td>
                            </tr>
                            <tr>
                              <td colSpan={3}><strong>② 매출원가 합계 (매도물건 취득원가·자본적지출)</strong></td>
                              <td className="num-col tabular"><strong>{formatKRW(doubleEntry.incomeStatement.totalCogs)}</strong></td>
                              <td className="no-print">
                                <button
                                  type="button"
                                  className="btn btn-ghost btn-sm"
                                  onClick={() => copyAmount('is_cogs', doubleEntry.incomeStatement.totalCogs)}
                                >
                                  {copiedKey === 'is_cogs' ? <Check size={14} /> : <Copy size={14} />} 복사
                                </button>
                              </td>
                            </tr>
                            <tr style={{ background: 'var(--bg-subtle)' }}>
                              <td colSpan={3}><strong>③ 매출총이익 (① - ②)</strong></td>
                              <td className="num-col tabular"><strong>{formatKRW(doubleEntry.incomeStatement.grossProfit)}</strong></td>
                              <td className="no-print">
                                <button
                                  type="button"
                                  className="btn btn-ghost btn-sm"
                                  onClick={() => copyAmount('is_gp', doubleEntry.incomeStatement.grossProfit)}
                                >
                                  {copiedKey === 'is_gp' ? <Check size={14} /> : <Copy size={14} />} 복사
                                </button>
                              </td>
                            </tr>
                            <tr>
                              <td colSpan={3}><strong>④ 판매비와관리비 합계</strong></td>
                              <td className="num-col tabular"><strong>{formatKRW(doubleEntry.incomeStatement.totalOperatingExpense)}</strong></td>
                              <td className="no-print">
                                <button
                                  type="button"
                                  className="btn btn-ghost btn-sm"
                                  onClick={() => copyAmount('is_opex', doubleEntry.incomeStatement.totalOperatingExpense)}
                                >
                                  {copiedKey === 'is_opex' ? <Check size={14} /> : <Copy size={14} />} 복사
                                </button>
                              </td>
                            </tr>
                            <tr>
                              <td colSpan={3}><strong>⑤ 영업이익 (③ - ④)</strong></td>
                              <td className="num-col tabular"><strong>{formatKRW(doubleEntry.incomeStatement.operatingProfit)}</strong></td>
                              <td className="no-print">
                                <button
                                  type="button"
                                  className="btn btn-ghost btn-sm"
                                  onClick={() => copyAmount('is_op', doubleEntry.incomeStatement.operatingProfit)}
                                >
                                  {copiedKey === 'is_op' ? <Check size={14} /> : <Copy size={14} />} 복사
                                </button>
                              </td>
                            </tr>
                            <tr>
                              <td colSpan={3}><strong>⑥ 영업외수익 / ⑦ 영업외비용 (이자비용 등)</strong></td>
                              <td className="num-col tabular">
                                +{formatKRW(doubleEntry.incomeStatement.totalNonOperatingIncome)} / -
                                {formatKRW(doubleEntry.incomeStatement.totalNonOperatingExpense)}
                              </td>
                              <td className="no-print">-</td>
                            </tr>
                            <tr style={{ background: 'var(--secondary-soft)' }}>
                              <td colSpan={3}><strong>⑧ 당기순이익 (과세표준 산출 기초)</strong></td>
                              <td className="num-col tabular">
                                <strong style={{ color: 'var(--text-primary)', fontSize: 15 }}>
                                  {formatKRW(doubleEntry.incomeStatement.netIncome)}
                                </strong>
                              </td>
                              <td className="no-print">
                                <button
                                  type="button"
                                  className="btn btn-secondary btn-sm"
                                  onClick={() => copyAmount('is_net', doubleEntry.incomeStatement.netIncome)}
                                >
                                  {copiedKey === 'is_net' ? <Check size={14} /> : <Copy size={14} />} 복사
                                </button>
                              </td>
                            </tr>
                          </tbody>
                        </table>
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="alert alert-info" style={{ marginBottom: 0 }}>
                        <div>
                          <strong>국세청 간편장부 소득금액계산서 (홈택스 종합소득세 직접 신고용)</strong> —{' '}
                          {isVatTaxpayer
                            ? '일반/법인 과세사업자는 수입은 부가세 제외 공급가액, 경비는 공제받는 매입부가세를 제외한 순비용으로 기장합니다.'
                            : '면세·간이·비사업자는 부가세 포함 실제 지급·수령액 기준으로 기장합니다.'}{' '}
                          임대보증금 및 미완료 선수금은 부채이므로 총수입금액에서 자동 제외됩니다.
                        </div>
                      </div>
                      <div className="table-wrap">
                        <table className="ledger-table">
                          <thead>
                            <tr>
                              <th>장부 구분</th>
                              <th>세무 계정과목</th>
                              <th className="num-col">건수</th>
                              <th className="num-col">공급가액</th>
                              <th className="num-col">부가세</th>
                              <th className="num-col">세무장부 기입액</th>
                              <th className="no-print">복사</th>
                            </tr>
                          </thead>
                          <tbody>
                            {selfSummary.incomeBuckets.map((b) => (
                              <tr key={`inc_${b.accountName}`}>
                                <td><span className="tag tag-green">총수입금액</span></td>
                                <td><strong>{b.accountName}</strong></td>
                                <td className="num-col">{b.count}건</td>
                                <td className="num-col tabular">{formatKRW(b.supplyAmount)}</td>
                                <td className="num-col tabular">{formatKRW(b.vatAmount)}</td>
                                <td className="num-col tabular"><strong style={{ color: 'var(--success-text)' }}>{formatKRW(b.taxBookAmount)}</strong></td>
                                <td className="no-print">
                                  <button
                                    type="button"
                                    className="btn btn-ghost btn-sm"
                                    onClick={() => copyAmount(`inc_${b.accountName}`, b.taxBookAmount)}
                                  >
                                    {copiedKey === `inc_${b.accountName}` ? <Check size={14} /> : <Copy size={14} />} 복사
                                  </button>
                                </td>
                              </tr>
                            ))}
                            {selfSummary.soldPropertyCogs > 0 && (
                              <tr>
                                <td><span className="tag tag-amber">매출원가</span></td>
                                <td><strong>매도완료 물건 취득원가·자본적지출 (누적)</strong></td>
                                <td className="num-col">-</td>
                                <td className="num-col tabular">-</td>
                                <td className="num-col tabular">-</td>
                                <td className="num-col tabular"><strong>{formatKRW(selfSummary.soldPropertyCogs)}</strong></td>
                                <td className="no-print">
                                  <button
                                    type="button"
                                    className="btn btn-ghost btn-sm"
                                    onClick={() => copyAmount('simp_cogs', selfSummary.soldPropertyCogs)}
                                  >
                                    {copiedKey === 'simp_cogs' ? <Check size={14} /> : <Copy size={14} />} 복사
                                  </button>
                                </td>
                              </tr>
                            )}
                            {selfSummary.expenseBuckets.map((b) => (
                              <tr key={`exp_${b.accountName}`}>
                                <td><span className="tag tag-neutral">당기 필요경비</span></td>
                                <td><strong>{b.accountName}</strong></td>
                                <td className="num-col">{b.count}건</td>
                                <td className="num-col tabular">{formatKRW(b.supplyAmount)}</td>
                                <td className="num-col tabular">{formatKRW(b.vatAmount)}</td>
                                <td className="num-col tabular"><strong>{formatKRW(b.taxBookAmount)}</strong></td>
                                <td className="no-print">
                                  <button
                                    type="button"
                                    className="btn btn-ghost btn-sm"
                                    onClick={() => copyAmount(`exp_${b.accountName}`, b.taxBookAmount)}
                                  >
                                    {copiedKey === `exp_${b.accountName}` ? <Check size={14} /> : <Copy size={14} />} 복사
                                  </button>
                                </td>
                              </tr>
                            ))}
                            {selfSummary.fixedAssetBuckets.map((b) => (
                              <tr key={`ast_${b.accountName}`}>
                                <td><span className="tag tag-blue">고정자산·취득원가</span></td>
                                <td><strong>{b.accountName}</strong></td>
                                <td className="num-col">{b.count}건</td>
                                <td className="num-col tabular">{formatKRW(b.supplyAmount)}</td>
                                <td className="num-col tabular">{formatKRW(b.vatAmount)}</td>
                                <td className="num-col tabular"><strong style={{ color: 'var(--secondary-text)' }}>{formatKRW(b.taxBookAmount)}</strong></td>
                                <td className="no-print">
                                  <button
                                    type="button"
                                    className="btn btn-ghost btn-sm"
                                    onClick={() => copyAmount(`ast_${b.accountName}`, b.taxBookAmount)}
                                  >
                                    {copiedKey === `ast_${b.accountName}` ? <Check size={14} /> : <Copy size={14} />} 복사
                                  </button>
                                </td>
                              </tr>
                            ))}
                            <tr style={{ background: 'var(--secondary-soft)' }}>
                              <td colSpan={5}><strong>간편장부 당기 차감소득금액 (총수입 - 매출원가 - 당기 필요경비)</strong></td>
                              <td className="num-col tabular">
                                <strong style={{ color: 'var(--text-primary)', fontSize: 15 }}>
                                  {formatKRW(selfSummary.operatingNetIncome)}
                                </strong>
                              </td>
                              <td className="no-print">
                                <button
                                  type="button"
                                  className="btn btn-secondary btn-sm"
                                  onClick={() => copyAmount('simp_net', selfSummary.operatingNetIncome)}
                                >
                                  {copiedKey === 'simp_net' ? <Check size={14} /> : <Copy size={14} />} 복사
                                </button>
                              </td>
                            </tr>
                          </tbody>
                        </table>
                      </div>
                    </>
                  )}
                </div>
              )}

              {/* Subtab 2: Double-Entry Journal + Balance Sheet + Trial Balance */}
              {selfSubTab === 'double_entry' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
                  <div className={`alert ${doubleEntry.isBalanced ? 'alert-success' : 'alert-danger'}`} style={{ marginBottom: 0 }}>
                    <CheckCircle2 size={17} style={{ flexShrink: 0, marginTop: 2 }} />
                    <div>
                      <strong>대차평균 검증: {doubleEntry.isBalanced ? '차변 = 대변 완벽 일치' : '차변/대변 불일치 확인 필요'}</strong>{' '}
                      (차변 총계 <span className="tabular">{formatKRW(doubleEntry.totalDebit)}</span> · 대변 총계{' '}
                      <span className="tabular">{formatKRW(doubleEntry.totalCredit)}</span> · 총 분개{' '}
                      {doubleEntry.journalLines.length}줄)
                    </div>
                  </div>

                  <div className="tax-section-block">
                    <h4 style={{ margin: '0 0 10px', fontSize: 15 }}>① 표준재무상태표 당기 증감 요약</h4>
                    <div className="table-wrap">
                      <table className="ledger-table">
                        <thead>
                          <tr>
                            <th>구분</th>
                            <th>계정코드</th>
                            <th>표준 계정과목</th>
                            <th className="num-col">당기 증감액 (원)</th>
                            <th className="no-print">복사</th>
                          </tr>
                        </thead>
                        <tbody>
                          {doubleEntry.balanceSheet.lines.map((l) => (
                            <tr key={`bs_${l.section}_${l.accountCode}_${l.accountName}`}>
                              <td>
                                <span
                                  className={`tag ${
                                    l.section === '자산'
                                      ? 'tag-blue'
                                      : l.section === '부채'
                                        ? 'tag-amber'
                                        : 'tag-green'
                                  }`}
                                >
                                  {l.section}
                                </span>
                              </td>
                              <td className="tabular">{l.accountCode}</td>
                              <td><strong>{l.accountName}</strong></td>
                              <td className="num-col tabular">{formatKRW(l.amount)}</td>
                              <td className="no-print">
                                <button
                                  type="button"
                                  className="btn btn-ghost btn-sm"
                                  onClick={() => copyAmount(`bs_${l.accountCode}`, l.amount)}
                                >
                                  {copiedKey === `bs_${l.accountCode}` ? <Check size={14} /> : <Copy size={14} />} 복사
                                </button>
                              </td>
                            </tr>
                          ))}
                          <tr style={{ background: 'var(--bg-subtle)' }}>
                            <td colSpan={3}><strong>자산 변동 총계</strong></td>
                            <td className="num-col tabular"><strong>{formatKRW(doubleEntry.balanceSheet.totalAssetsDelta)}</strong></td>
                            <td className="no-print">-</td>
                          </tr>
                          <tr style={{ background: 'var(--secondary-soft)' }}>
                            <td colSpan={3}><strong>부채 + 자본 변동 총계 (자산 변동과 일치)</strong></td>
                            <td className="num-col tabular">
                              <strong>
                                {formatKRW(
                                  doubleEntry.balanceSheet.totalLiabilitiesDelta +
                                    doubleEntry.balanceSheet.totalEquityDelta
                                )}
                              </strong>
                            </td>
                            <td className="no-print">-</td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  </div>

                  <div className="tax-section-block">
                    <h4 style={{ margin: '0 0 10px', fontSize: 15 }}>② 합계잔액시산표</h4>
                    <div className="table-wrap">
                      <table className="ledger-table">
                        <thead>
                          <tr>
                            <th>분류</th>
                            <th>코드</th>
                            <th>계정과목</th>
                            <th className="num-col">차변합계</th>
                            <th className="num-col">대변합계</th>
                            <th className="num-col">차변잔액</th>
                            <th className="num-col">대변잔액</th>
                          </tr>
                        </thead>
                        <tbody>
                          {doubleEntry.trialBalance.map((tb) => (
                            <tr key={`tb_${tb.accountCode}_${tb.accountName}`}>
                              <td><span className="tag tag-neutral">{tb.accountClass}</span></td>
                              <td className="tabular">{tb.accountCode}</td>
                              <td><strong>{tb.accountName}</strong></td>
                              <td className="num-col tabular">{tb.debitTotal ? formatKRW(tb.debitTotal) : '-'}</td>
                              <td className="num-col tabular">{tb.creditTotal ? formatKRW(tb.creditTotal) : '-'}</td>
                              <td className="num-col tabular">{tb.debitBalance ? formatKRW(tb.debitBalance) : '-'}</td>
                              <td className="num-col tabular">{tb.creditBalance ? formatKRW(tb.creditBalance) : '-'}</td>
                            </tr>
                          ))}
                          <tr style={{ background: 'var(--secondary-soft)' }}>
                            <td colSpan={3}><strong>합계잔액시산표 총계</strong></td>
                            <td className="num-col tabular"><strong>{formatKRW(doubleEntry.totalDebit)}</strong></td>
                            <td className="num-col tabular"><strong>{formatKRW(doubleEntry.totalCredit)}</strong></td>
                            <td className="num-col tabular"><strong>{formatKRW(tbBalanceSums.debitBal)}</strong></td>
                            <td className="num-col tabular"><strong>{formatKRW(tbBalanceSums.creditBal)}</strong></td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  </div>

                  <div className="tax-section-block">
                    <h4 style={{ margin: '0 0 10px', fontSize: 15 }}>
                      ③ 복식부기 자동 분개장 (최근 {Math.min(doubleEntry.journalLines.length, 60)}줄 미리보기 · 전체는 엑셀 출력)
                    </h4>
                    <div className="table-wrap">
                      <table className="ledger-table">
                        <thead>
                          <tr>
                            <th>증빙번호</th>
                            <th>일자</th>
                            <th>차/대</th>
                            <th>계정과목</th>
                            <th className="num-col">차변</th>
                            <th className="num-col">대변</th>
                            <th>적요</th>
                          </tr>
                        </thead>
                        <tbody>
                          {doubleEntry.journalLines.slice(0, 60).map((jl, idx) => (
                            <tr key={`${jl.entryId}_${jl.side}_${idx}`}>
                              <td className="tabular">{jl.evidenceCode}</td>
                              <td className="tabular">{jl.transactionDate}</td>
                              <td>
                                <span className={`tag ${jl.side === '차변' ? 'tag-blue' : 'tag-green'}`}>
                                  {jl.side}
                                </span>
                              </td>
                              <td>
                                <span className="tabular" style={{ color: 'var(--text-muted)', marginRight: 6 }}>
                                  {jl.accountCode}
                                </span>
                                <strong>{jl.accountName}</strong>
                              </td>
                              <td className="num-col tabular">{jl.debit > 0 ? formatKRW(jl.debit) : '-'}</td>
                              <td className="num-col tabular">{jl.credit > 0 ? formatKRW(jl.credit) : '-'}</td>
                              <td style={{ fontSize: 12.5 }}>{jl.description}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

              {/* Subtab 3: VAT Direct Filing Summary */}
              {selfSubTab === 'vat' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                  <div className="alert alert-info" style={{ marginBottom: 0 }}>
                    <div>
                      <strong>홈택스 부가가치세 직접 신고 요약</strong> — 수동 입력된 매출 부가세, 면세수입(과세표준명세), 적격증빙 공제·불공제 매입세액을 구분 집계했습니다. 면세사업자·개인 비사업자는 부가세 신고 대상이 아니며, 간이과세자는 매입세액 전액 공제·환급이 불가합니다(공급대가 0.5% 세액공제만 적용).
                    </div>
                  </div>
                  <div className="table-wrap">
                    <table className="ledger-table">
                      <thead>
                        <tr>
                          <th>부가세 신고 항목</th>
                          <th className="num-col">공급가액</th>
                          <th className="num-col">세액 (부가세)</th>
                          <th className="no-print">복사</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr>
                          <td><strong>① 과세 매출 (매출세액)</strong></td>
                          <td className="num-col tabular">{formatKRW(selfSummary.vatSalesSupply)}</td>
                          <td className="num-col tabular"><strong>{formatKRW(selfSummary.vatSalesTax)}</strong></td>
                          <td className="no-print">
                            <button type="button" className="btn btn-ghost btn-sm" onClick={() => copyAmount('vat_s', selfSummary.vatSalesTax)}>
                              {copiedKey === 'vat_s' ? <Check size={14} /> : <Copy size={14} />} 세액 복사
                            </button>
                          </td>
                        </tr>
                        <tr>
                          <td><strong>② 면세 매출액 (과세표준명세 면세수입금액)</strong></td>
                          <td className="num-col tabular">{formatKRW(selfSummary.vatExemptSalesAmount)}</td>
                          <td className="num-col tabular">0원</td>
                          <td className="no-print">
                            <button type="button" className="btn btn-ghost btn-sm" onClick={() => copyAmount('vat_ex', selfSummary.vatExemptSalesAmount)}>
                              {copiedKey === 'vat_ex' ? <Check size={14} /> : <Copy size={14} />} 금액 복사
                            </button>
                          </td>
                        </tr>
                        <tr>
                          <td><strong>③ 매입세액 공제 가능분</strong></td>
                          <td className="num-col tabular">{formatKRW(selfSummary.vatDeductiblePurchaseSupply)}</td>
                          <td className="num-col tabular" style={{ color: 'var(--success-text)' }}>
                            <strong>-{formatKRW(selfSummary.vatDeductiblePurchaseTax)}</strong>
                          </td>
                          <td className="no-print">
                            <button type="button" className="btn btn-ghost btn-sm" onClick={() => copyAmount('vat_p', selfSummary.vatDeductiblePurchaseTax)}>
                              {copiedKey === 'vat_p' ? <Check size={14} /> : <Copy size={14} />} 세액 복사
                            </button>
                          </td>
                        </tr>
                        <tr>
                          <td>④ 매입세액 불공제분 (부가세 기재건 · 공제받지 못할 매입세액 명세)</td>
                          <td className="num-col tabular">{formatKRW(selfSummary.vatNonDeductiblePurchaseSupply)}</td>
                          <td className="num-col tabular">{formatKRW(selfSummary.vatNonDeductiblePurchaseTax)}</td>
                          <td className="no-print">-</td>
                        </tr>
                        <tr style={{ background: 'var(--secondary-soft)' }}>
                          <td><strong>예상 납부 (음수 시 환급) 세액 (① - ③)</strong></td>
                          <td className="num-col">-</td>
                          <td className="num-col tabular">
                            <strong style={{ color: 'var(--text-primary)', fontSize: 15 }}>
                              {formatKRW(selfSummary.estimatedVatPayable)}
                            </strong>
                          </td>
                          <td className="no-print">
                            <button type="button" className="btn btn-secondary btn-sm" onClick={() => copyAmount('vat_net', selfSummary.estimatedVatPayable)}>
                              {copiedKey === 'vat_net' ? <Check size={14} /> : <Copy size={14} />} 복사
                            </button>
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>

                  <div className="tax-section-block">
                    <h4 style={{ margin: '0 0 10px', fontSize: 15 }}>증빙유형별 집계 (세금계산서 · 카드 · 현금영수증 대조용)</h4>
                    <div className="table-wrap">
                      <table className="ledger-table">
                        <thead>
                          <tr>
                            <th>증빙 유형</th>
                            <th className="num-col">수입 건수 / 금액</th>
                            <th className="num-col">지출·취득 건수 / 금액</th>
                            <th className="num-col">매입 공제 부가세</th>
                          </tr>
                        </thead>
                        <tbody>
                          {selfSummary.evidenceBreakdown.map((ev) => (
                            <tr key={ev.evidenceType}>
                              <td><strong>{ev.label}</strong></td>
                              <td className="num-col tabular">
                                {ev.incomeCount}건 · {formatKRW(ev.incomeTotal)}
                              </td>
                              <td className="num-col tabular">
                                {ev.expenseCount}건 · {formatKRW(ev.expenseTotal)}
                              </td>
                              <td className="num-col tabular">{formatKRW(ev.deductibleVat)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

              {/* Subtab 4: Capital Gains / Property Trading Breakdown */}
              {selfSubTab === 'capital_gains' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                  <div className="alert alert-info" style={{ marginBottom: 0 }}>
                    <div>
                      <strong>
                        {isIndividual
                          ? '양도소득세 직접 신고용 물건별 필요경비 명세'
                          : '부동산 매매차익 예정신고 · 물건별 취득원가 명세 (누적 원가 기준)'}
                      </strong>{' '}
                      — 다년도에 걸친 취득가액·자본적지출을 물건별로 누적 집계하며(공제받은 매입부가세 제외), 매도 완료 물건은{' '}
                      <strong>양도일이 속하는 달의 말일로부터 2개월 이내 예정신고</strong> 대상입니다.
                      {!isIndividual &&
                        ' 부동산매매사업자는 소득세법 제64조(비교과세)에 따라 종합소득세율과 양도소득세율(단기매매 중과 포함) 중 큰 세액이 적용될 수 있으므로 예정신고 시 반드시 확인하세요.'}
                    </div>
                  </div>
                  <div className="table-wrap">
                    <table className="ledger-table">
                      <thead>
                        <tr>
                          <th>물건 (거래방식 · 예정신고기한)</th>
                          <th className="num-col">취득가·부대비용(누적)</th>
                          <th className="num-col">자본적지출(인정)</th>
                          <th className="num-col">수익적지출(참고)</th>
                          <th className="num-col">매도대금(공급가)</th>
                          <th className="num-col">예상 매매·양도차익</th>
                        </tr>
                      </thead>
                      <tbody>
                        {selfSummary.propertyTransfers.map((pt) => (
                          <tr key={pt.caseId}>
                            <td>
                              <div style={{ fontWeight: 700 }}>{pt.title}</div>
                              <div style={{ fontSize: 12, color: 'var(--text-muted)', display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 2 }}>
                                <span>{pt.caseNumber} · {pt.saleTypeLabel}</span>
                                {pt.provisionalFilingDeadline && (
                                  <span className="tag tag-amber">
                                    예정신고 기한: {pt.provisionalFilingDeadline}
                                  </span>
                                )}
                                {pt.unqualifiedCapitalRepair > 0 && (
                                  <span className="tag tag-red">
                                    적격증빙 미비 자본적지출 {formatKRW(pt.unqualifiedCapitalRepair)}
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="num-col tabular">{formatKRW(pt.acquisitionPrice)}</td>
                            <td className="num-col tabular">{formatKRW(pt.capitalRepair)}</td>
                            <td className="num-col tabular" style={{ color: 'var(--text-muted)' }}>
                              {formatKRW(pt.nonDeductibleRevenueRepair)}
                            </td>
                            <td className="num-col tabular" style={{ color: 'var(--success-text)' }}>
                              <strong>{formatKRW(pt.disposalProceeds)}</strong>
                            </td>
                            <td className="num-col tabular">
                              {pt.disposalProceeds > 0 ? (
                                <strong style={{ color: 'var(--text-primary)' }}>
                                  {formatKRW(pt.estimatedTransferGain)}
                                </strong>
                              ) : (
                                <span style={{ color: 'var(--text-muted)' }}>보유중</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* MODE 2: ACCOUNTANT DELIVERY PACKAGE */}
      {viewMode === 'accountant_package' && (
        <>
          <div className="card">
            <div className="card-header">
              <div>
                <h3 className="card-title">
                  세무사 전달 · 보관용 패키지 ({isDoubleEntry ? '복식부기 7시트 엑셀' : '간편장부 5시트 엑셀'} + 증빙 합본 PDF)
                </h3>
                <p className="card-subtitle">
                  엑셀 장부의 증빙번호(EV-ID)와 증빙 PDF 목차·페이지 순서가 1:1로 자동 매칭됩니다.
                </p>
              </div>
            </div>

            {diagnostics.warningCount > 0 || diagnostics.missingImage > 0 ? (
              <div className="alert alert-warning">
                <AlertTriangle size={17} style={{ flexShrink: 0, marginTop: 2 }} />
                <div>
                  사전 점검 결과, <strong>세무 검토 경고 {diagnostics.warningCount}건</strong> 및{' '}
                  <strong>사진 미첨부 {diagnostics.missingImage}건</strong>이 있습니다. 내보내기 시 마지막 확인요청 시트에 자동 정리됩니다.
                </div>
              </div>
            ) : (
              <div className="alert alert-success">
                <CheckCircle2 size={17} style={{ flexShrink: 0, marginTop: 2 }} />
                <div>모든 대상 항목의 증빙과 세무 분류가 깔끔하게 준비되어 있습니다.</div>
              </div>
            )}

            <div className="no-print" style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn btn-primary"
                disabled={busy || filteredEntries.length === 0}
                onClick={() =>
                  onGenerateExport({
                    periodStart,
                    periodEnd,
                    caseIdFilter,
                    mode: 'zip',
                    bookkeepingMode,
                    filteredEntries,
                    allEntries: entries,
                  })
                }
              >
                <FileArchive size={16} />
                {busy
                  ? '패키지 생성 중...'
                  : `${isDoubleEntry ? '복식부기' : '간편장부'} 일괄 패키지 다운로드 (엑셀+PDF ZIP)`}
              </button>

              <button
                type="button"
                className="btn btn-secondary"
                disabled={busy || filteredEntries.length === 0}
                onClick={() =>
                  onGenerateExport({
                    periodStart,
                    periodEnd,
                    caseIdFilter,
                    mode: 'excel',
                    bookkeepingMode,
                    filteredEntries,
                    allEntries: entries,
                  })
                }
              >
                <FileSpreadsheet size={16} />
                {isDoubleEntry ? '복식부기 엑셀(.xlsx)만' : '간편장부 엑셀(.xlsx)만'}
              </button>

              <button
                type="button"
                className="btn btn-secondary"
                disabled={busy || filteredEntries.length === 0}
                onClick={() =>
                  onGenerateExport({
                    periodStart,
                    periodEnd,
                    caseIdFilter,
                    mode: 'pdf',
                    bookkeepingMode,
                    filteredEntries,
                    allEntries: entries,
                  })
                }
              >
                <FileText size={16} />
                증빙 합본(.pdf)만
              </button>

              <button
                type="button"
                className="btn btn-secondary"
                disabled={busy || filteredEntries.length === 0}
                onClick={() =>
                  onGenerateExport({
                    periodStart,
                    periodEnd,
                    caseIdFilter,
                    mode: 'drive',
                    bookkeepingMode,
                    filteredEntries,
                    allEntries: entries,
                  })
                }
              >
                <HardDriveUpload size={16} />
                Google Drive에 패키지 저장
              </button>
            </div>
          </div>

          <div className="card">
            <div className="card-header">
              <div>
                <h3 className="card-title">최근 세무 패키지 생성 이력</h3>
                <p className="card-subtitle">이전에 생성한 세무 장부 엑셀 및 증빙 PDF 내보내기 기록입니다.</p>
              </div>
            </div>

            {batches.length === 0 ? (
              <p style={{ margin: 0, fontSize: 13.5, color: 'var(--text-secondary)' }}>
                아직 생성된 패키지가 없습니다. 위 버튼을 눌러 첫 세무 패키지를 생성해 보세요.
              </p>
            ) : (
              <div className="table-wrap">
                <table className="ledger-table">
                  <thead>
                    <tr>
                      <th>생성일시</th>
                      <th>대상 기간</th>
                      <th className="num-col">건수</th>
                      <th className="num-col">수입</th>
                      <th className="num-col">고정자산(원가)</th>
                      <th className="num-col">당기비용</th>
                      <th>Drive 보관 링크</th>
                    </tr>
                  </thead>
                  <tbody>
                    {batches.map((b) => (
                      <tr key={b.id}>
                        <td className="tabular">{b.createdAt.slice(0, 16).replace('T', ' ')}</td>
                        <td className="tabular">
                          {b.periodStart} ~ {b.periodEnd}
                        </td>
                        <td className="num-col">{b.entryCount}건</td>
                        <td className="num-col">{formatKRW(b.totalIncome)}</td>
                        <td className="num-col">{formatKRW(b.totalFixedAsset)}</td>
                        <td className="num-col">{formatKRW(b.totalExpense)}</td>
                        <td>
                          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                            {b.excelDriveUrl ? (
                              <a href={b.excelDriveUrl} target="_blank" rel="noopener noreferrer" className="tag tag-green">
                                <ExternalLink size={11} /> 엑셀 Drive
                              </a>
                            ) : (
                              <span className="tag tag-neutral">
                                <Download size={11} /> 로컬 다운로드
                              </span>
                            )}
                            {b.pdfDriveUrl && (
                              <a href={b.pdfDriveUrl} target="_blank" rel="noopener noreferrer" className="tag tag-blue">
                                <ExternalLink size={11} /> 증빙 PDF Drive
                              </a>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
};
