import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpenCheck,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  ExternalLink,
  FileArchive,
  FileCheck2,
  FileSpreadsheet,
  FileText,
  HardDriveUpload,
  Loader2,
  Plus,
  Printer,
  Save,
  Scale,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import type {
  AuctionCase,
  BusinessAccountingConfig,
  ExportBatch,
  LedgerEntry,
  TaxAdjustmentDirection,
  TaxAdjustmentDisposal,
  TaxAdjustmentItem,
  UserProfile,
} from '../types/domain';
import {
  buildDoubleEntryPackage,
  buildNtsTaxAdjustmentForms,
  buildSelfFilingSummary,
  buildStatutorySupplementalForms,
  BUSINESS_TYPE_LABELS,
  evaluateBookkeepingObligation,
  formatKRW,
  normalizeAccountingConfig,
  type BookkeepingModeChoice,
} from '../lib/taxBookkeepingEngine';
import { DouzonePrintView } from './DouzonePrintView';

interface TaxExportViewProps {
  entries: LedgerEntry[];
  cases: AuctionCase[];
  batches: ExportBatch[];
  profile: UserProfile | null;
  busy: boolean;
  onSaveAccountingConfig?: (config: BusinessAccountingConfig) => Promise<void>;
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
  onSaveAccountingConfig,
  onGenerateExport,
}) => {
  const year = new Date().getFullYear();
  const [viewMode, setViewMode] = useState<'douzone_forms' | 'self_filing' | 'accountant_package'>('douzone_forms');
  const [selfSubTab, setSelfSubTab] = useState<
    'income_tax' | 'double_entry' | 'tax_adjustment' | 'vat' | 'capital_gains'
  >('income_tax');
  const [bookkeepingMode, setBookkeepingMode] = useState<BookkeepingModeChoice>('auto');
  const [periodStart, setPeriodStart] = useState(`${year}-01-01`);
  const [periodEnd, setPeriodEnd] = useState(`${year}-12-31`);
  const [caseIdFilter, setCaseIdFilter] = useState('all');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [copyError, setCopyError] = useState<string | null>(null);
  const [officialPdfBusy, setOfficialPdfBusy] = useState(false);
  const [exportDisclaimerAgreed, setExportDisclaimerAgreed] = useState(false);

  // Opening balance / financing / prior-year revenue config draft
  const [showConfigPanel, setShowConfigPanel] = useState(false);
  const [savingConfig, setSavingConfig] = useState(false);
  const [configDraft, setConfigDraft] = useState<BusinessAccountingConfig>(() =>
    normalizeAccountingConfig(profile?.accountingConfig)
  );

  // Form 47 new tax adjustment row inputs
  const [adjDirection, setAdjDirection] = useState<TaxAdjustmentDirection>('addition');
  const [adjSubject, setAdjSubject] = useState('');
  const [adjAmount, setAdjAmount] = useState('');
  const [adjDisposal, setAdjDisposal] = useState<TaxAdjustmentDisposal>('outflow');
  const [adjNote, setAdjNote] = useState('');

  useEffect(() => {
    setConfigDraft(normalizeAccountingConfig(profile?.accountingConfig));
  }, [profile?.accountingConfig, profile?.businessName]);

  const filteredEntries = useMemo(() => {
    return entries.filter((e) => {
      if (caseIdFilter !== 'all' && e.caseId !== caseIdFilter) return false;
      if (periodStart && e.transactionDate < periodStart) return false;
      if (periodEnd && e.transactionDate > periodEnd) return false;
      return true;
    });
  }, [entries, caseIdFilter, periodStart, periodEnd]);

  const effectiveProfile = useMemo<UserProfile | null>(
    () => (profile ? { ...profile, accountingConfig: configDraft } : null),
    [profile, configDraft]
  );

  const selfSummary = useMemo(
    () => buildSelfFilingSummary(filteredEntries, cases, entries, effectiveProfile),
    [filteredEntries, cases, entries, effectiveProfile]
  );

  const obligation = useMemo(
    () => evaluateBookkeepingObligation(effectiveProfile, selfSummary.obligationSalesAmount, bookkeepingMode, cases),
    [effectiveProfile, selfSummary.obligationSalesAmount, bookkeepingMode, cases]
  );

  const isDoubleEntry = obligation.regime === 'double_entry';
  const isVatTaxpayer = profile?.businessType === 'general' || profile?.businessType === 'corporate';
  const isIndividual = profile?.businessType === 'individual';

  const doubleEntry = useMemo(
    () => buildDoubleEntryPackage(filteredEntries, cases, entries, configDraft),
    [filteredEntries, cases, entries, configDraft]
  );

  const ntsForms = useMemo(
    () =>
      buildNtsTaxAdjustmentForms({
        selfSummary,
        doubleEntry,
        profile: effectiveProfile,
        cases,
        entries: filteredEntries,
        accountingConfig: configDraft,
      }),
    [selfSummary, doubleEntry, effectiveProfile, cases, filteredEntries, configDraft]
  );

  const supplementalForms = useMemo(
    () =>
      buildStatutorySupplementalForms({
        entries: filteredEntries,
        allEntries: entries,
        cases,
        selfSummary,
        doubleEntry,
        ntsForms,
      }),
    [filteredEntries, entries, cases, selfSummary, doubleEntry, ntsForms]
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

  const persistAccountingConfig = async (nextCfg: BusinessAccountingConfig) => {
    const normalized = normalizeAccountingConfig(nextCfg);
    setConfigDraft(normalized);
    if (!onSaveAccountingConfig) return;
    setSavingConfig(true);
    try {
      await onSaveAccountingConfig(normalized);
    } finally {
      setSavingConfig(false);
    }
  };

  const updateConfigField = (
    field: keyof Omit<BusinessAccountingConfig, 'taxAdjustments' | 'depreciationConfig'>,
    raw: string
  ) => {
    const cleaned = Number(raw.replace(/[^\d]/g, '')) || 0;
    setConfigDraft((prev) => ({ ...prev, [field]: Math.max(0, cleaned) }));
  };

  const depCfg = configDraft.depreciationConfig || {
    enabled: false,
    buildingRatioPct: 60,
    usefulLifeYears: 40,
  };

  const handleUpdateDepreciation = async (
    patch: Partial<{ enabled: boolean; buildingRatioPct: number; usefulLifeYears: number }>,
    saveImmediately = false
  ) => {
    const nextCfg: BusinessAccountingConfig = {
      ...configDraft,
      depreciationConfig: {
        ...depCfg,
        ...patch,
      },
    };
    setConfigDraft(normalizeAccountingConfig(nextCfg));
    if (saveImmediately) {
      await persistAccountingConfig(nextCfg);
    }
  };

  const handleAddTaxAdjustment = async (itemOverride?: Omit<TaxAdjustmentItem, 'id'>) => {
    const subject = (itemOverride?.subject ?? adjSubject).trim();
    const amount = itemOverride ? itemOverride.amount : Number(adjAmount.replace(/[^\d]/g, '')) || 0;
    if (!subject || amount <= 0) return;
    const nextItem: TaxAdjustmentItem = {
      id: `adj-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      direction: itemOverride?.direction ?? adjDirection,
      subject: subject.slice(0, 80),
      amount: Math.round(amount),
      disposal: itemOverride?.disposal ?? adjDisposal,
      note: (itemOverride?.note ?? adjNote).trim().slice(0, 160),
    };
    const nextCfg: BusinessAccountingConfig = {
      ...configDraft,
      taxAdjustments: [...configDraft.taxAdjustments, nextItem].slice(0, 30),
    };
    if (!itemOverride) {
      setAdjSubject('');
      setAdjAmount('');
      setAdjNote('');
    }
    await persistAccountingConfig(nextCfg);
  };

  const handleDeleteTaxAdjustment = async (id: string) => {
    const nextCfg: BusinessAccountingConfig = {
      ...configDraft,
      taxAdjustments: configDraft.taxAdjustments.filter((a) => a.id !== id),
    };
    await persistAccountingConfig(nextCfg);
  };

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
      {/* Print-only document header (hidden when printing full Douzone A4 sheets which carry their own official headers) */}
      <div className={`print-header ${viewMode === 'douzone_forms' ? 'print-hide-when-dz' : ''}`}>
        <h2 style={{ margin: '0 0 4px', fontSize: 18 }}>
          부동산 장부 — {isDoubleEntry ? '복식부기 표준 세무신고 서식' : '간편장부 세무신고 서식'}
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
      <div className={`card ${viewMode === 'douzone_forms' ? 'print-hide-when-dz' : ''}`}>
        <div className="card-header" style={{ flexWrap: 'wrap', gap: 12 }}>
          <div>
            <h2 className="card-title">세무신고 · 국세청 원본 서식 PDF & 더존 양식 출력</h2>
            <p className="card-subtitle">
              법제처·국세청 <strong>소득세법 시행규칙 원본 PDF 8종을 서식 변경 없이 그대로 작성</strong>하고, 더존 스타일 제출서류·엑셀·홈택스 항목 복사를 한 번에 제공합니다.
            </p>
          </div>
          <div className="no-print" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              className={`chip-btn ${viewMode === 'douzone_forms' ? 'selected' : ''}`}
              onClick={() => setViewMode('douzone_forms')}
            >
              <FileCheck2 size={14} />
              국세청 원본 PDF · 제출서류
            </button>
            <button
              type="button"
              className={`chip-btn ${viewMode === 'self_filing' ? 'selected' : ''}`}
              onClick={() => setViewMode('self_filing')}
            >
              <BookOpenCheck size={14} />
              홈택스 항목 복사 · 세무조정 편집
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
          style={{ marginBottom: 14, flexDirection: 'column', alignItems: 'stretch', gap: 10 }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <Scale size={18} style={{ flexShrink: 0 }} />
              <strong>기장의무 판정: {obligation.regimeLabel}</strong>
              <span className="tag tag-neutral">
                {profile ? BUSINESS_TYPE_LABELS[profile.businessType] : '과세유형 미설정'}
              </span>
              {isDoubleEntry && (
                <span
                  className={`tag ${
                    ntsForms.regimeAssessment.canSelfFileDirectly ? 'tag-green' : 'tag-red'
                  }`}
                >
                  {ntsForms.regimeAssessment.badgeLabel}
                </span>
              )}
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

        {/* Collapsible Opening Balance, Loan Principal, Capital & Prior-Year Revenue Settings */}
        <div
          className="no-print"
          style={{
            border: '1px solid var(--border)',
            borderRadius: 12,
            padding: '12px 14px',
            marginBottom: 16,
            background: 'var(--bg-subtle)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0, flex: '1 1 220px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                <SlidersHorizontal size={15} style={{ color: 'var(--secondary-text)', flexShrink: 0 }} />
                <strong style={{ fontSize: 13.5 }}>표준재무상태표 기초잔액 · 대출원금 · 자본금 · 직전연도 매출</strong>
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.45, wordBreak: 'keep-all' }}>
                기초예금 <strong className="tabular">{formatKRW(configDraft.openingCashBank)}</strong> · 대출차입{' '}
                <strong className="tabular">{formatKRW(configDraft.loanBorrowings)}</strong> / 상환{' '}
                <strong className="tabular">{formatKRW(configDraft.loanRepayments)}</strong> · 직전매출{' '}
                <strong className="tabular">{formatKRW(configDraft.priorYearRevenue)}</strong>
              </div>
            </div>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              style={{ flexShrink: 0 }}
              onClick={() => setShowConfigPanel((v) => !v)}
            >
              {showConfigPanel ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
              {showConfigPanel ? '설정 접기' : '기초잔액 · 대출 설정'}
            </button>
          </div>

          {showConfigPanel && (
            <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
                표준재무상태표의 <strong>기말 보통예금·차입금·자본금</strong>과 <strong>자기조정(B)/외부조정(A)</strong> 판정에 실시간 반영됩니다. (기초자본금은 <code>기초자산 - 기초부채</code>로 자동 산출되어 대차가 100% 일치합니다.)
              </div>
              <div className="form-grid">
                <div className="form-field">
                  <label className="form-label" htmlFor="cfg-prior-rev">직전연도 수입금액 (자기/외부조정 판정)</label>
                  <input
                    id="cfg-prior-rev"
                    type="text"
                    inputMode="numeric"
                    className="input tabular"
                    value={configDraft.priorYearRevenue ? configDraft.priorYearRevenue.toLocaleString('ko-KR') : ''}
                    placeholder="예: 320,000,000"
                    onChange={(e) => updateConfigField('priorYearRevenue', e.target.value)}
                  />
                </div>
                <div className="form-field">
                  <label className="form-label" htmlFor="cfg-open-cash">기초 현금·보통예금 (103)</label>
                  <input
                    id="cfg-open-cash"
                    type="text"
                    inputMode="numeric"
                    className="input tabular"
                    value={configDraft.openingCashBank ? configDraft.openingCashBank.toLocaleString('ko-KR') : ''}
                    placeholder="예: 220,000,000"
                    onChange={(e) => updateConfigField('openingCashBank', e.target.value)}
                  />
                </div>
                <div className="form-field">
                  <label className="form-label" htmlFor="cfg-open-inv">기초 판매용부동산 재고 (146)</label>
                  <input
                    id="cfg-open-inv"
                    type="text"
                    inputMode="numeric"
                    className="input tabular"
                    value={configDraft.openingInventory ? configDraft.openingInventory.toLocaleString('ko-KR') : ''}
                    placeholder="0"
                    onChange={(e) => updateConfigField('openingInventory', e.target.value)}
                  />
                </div>
                <div className="form-field">
                  <label className="form-label" htmlFor="cfg-open-re">기초 보유 건물·부동산 (202)</label>
                  <input
                    id="cfg-open-re"
                    type="text"
                    inputMode="numeric"
                    className="input tabular"
                    value={configDraft.openingRealEstate ? configDraft.openingRealEstate.toLocaleString('ko-KR') : ''}
                    placeholder="0"
                    onChange={(e) => updateConfigField('openingRealEstate', e.target.value)}
                  />
                </div>
                <div className="form-field">
                  <label className="form-label" htmlFor="cfg-open-loan">기초 차입금 잔액 (293)</label>
                  <input
                    id="cfg-open-loan"
                    type="text"
                    inputMode="numeric"
                    className="input tabular"
                    value={configDraft.openingLoans ? configDraft.openingLoans.toLocaleString('ko-KR') : ''}
                    placeholder="0"
                    onChange={(e) => updateConfigField('openingLoans', e.target.value)}
                  />
                </div>
                <div className="form-field">
                  <label className="form-label" htmlFor="cfg-open-dep">기초 임대보증금 (295)</label>
                  <input
                    id="cfg-open-dep"
                    type="text"
                    inputMode="numeric"
                    className="input tabular"
                    value={configDraft.openingDeposits ? configDraft.openingDeposits.toLocaleString('ko-KR') : ''}
                    placeholder="0"
                    onChange={(e) => updateConfigField('openingDeposits', e.target.value)}
                  />
                </div>
                <div className="form-field">
                  <label className="form-label" htmlFor="cfg-loan-in">당기 경락잔금대출 신규 차입 (원금)</label>
                  <input
                    id="cfg-loan-in"
                    type="text"
                    inputMode="numeric"
                    className="input tabular"
                    value={configDraft.loanBorrowings ? configDraft.loanBorrowings.toLocaleString('ko-KR') : ''}
                    placeholder="예: 640,000,000"
                    onChange={(e) => updateConfigField('loanBorrowings', e.target.value)}
                  />
                </div>
                <div className="form-field">
                  <label className="form-label" htmlFor="cfg-loan-out">당기 대출 원금 상환액</label>
                  <input
                    id="cfg-loan-out"
                    type="text"
                    inputMode="numeric"
                    className="input tabular"
                    value={configDraft.loanRepayments ? configDraft.loanRepayments.toLocaleString('ko-KR') : ''}
                    placeholder="예: 300,000,000"
                    onChange={(e) => updateConfigField('loanRepayments', e.target.value)}
                  />
                </div>
                <div className="form-field">
                  <label className="form-label" htmlFor="cfg-cap-in">당기 대표자 추가 출자금 (331)</label>
                  <input
                    id="cfg-cap-in"
                    type="text"
                    inputMode="numeric"
                    className="input tabular"
                    value={configDraft.ownerContributions ? configDraft.ownerContributions.toLocaleString('ko-KR') : ''}
                    placeholder="예: 50,000,000"
                    onChange={(e) => updateConfigField('ownerContributions', e.target.value)}
                  />
                </div>
                <div className="form-field">
                  <label className="form-label" htmlFor="cfg-cap-out">당기 대표자 가사 인출금 (336)</label>
                  <input
                    id="cfg-cap-out"
                    type="text"
                    inputMode="numeric"
                    className="input tabular"
                    value={configDraft.ownerDrawings ? configDraft.ownerDrawings.toLocaleString('ko-KR') : ''}
                    placeholder="예: 24,000,000"
                    onChange={(e) => updateConfigField('ownerDrawings', e.target.value)}
                  />
                </div>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                <span style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
                  자동 산출 기초자본금:{' '}
                  <strong className="tabular">{formatKRW(doubleEntry.balanceSheet.totalOpeningEquity)}</strong> · 기말 자산총계:{' '}
                  <strong className="tabular">{formatKRW(doubleEntry.balanceSheet.totalEndingAssets)}</strong>
                </span>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={savingConfig}
                  onClick={() => persistAccountingConfig(configDraft)}
                >
                  <Save size={14} />
                  {savingConfig ? '저장 중...' : '기초잔액 · 대출 설정 저장'}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Building Depreciation Checkbox Card (Optional Straight-Line Closing Entry) */}
        <div
          className="no-print"
          style={{
            marginBottom: 14,
            padding: '12px 14px',
            borderRadius: 12,
            background: depCfg.enabled ? '#F0FDF4' : '#FAFAFA',
            border: `1px solid ${depCfg.enabled ? '#86EFAC' : 'var(--border-hairline)'}`,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                fontSize: 13.5,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              <input
                type="checkbox"
                checked={depCfg.enabled}
                disabled={savingConfig}
                onChange={(e) => void handleUpdateDepreciation({ enabled: e.target.checked }, true)}
              />
              <span>보유 건물 감가상각비 결산 반영 (정액법 · Dr 818 감가상각비 / Cr 203 감가상각누계액)</span>
            </label>

            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', fontSize: 12.5 }}>
              <span className={`tag ${depCfg.enabled ? 'tag-green' : 'tag-neutral'}`}>
                {depCfg.enabled
                  ? `적용 중: 연간 ${formatKRW(doubleEntry.depreciationSchedule.totalDepreciation)}`
                  : `미적용 (체크 시 예상 ${formatKRW(doubleEntry.depreciationSchedule.previewTotalDepreciation)})`}
              </span>
            </div>
          </div>

          <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 6, lineHeight: 1.55 }}>
            보유 중인 <strong>임대·자가사용 건물(202 건물·부동산)</strong>만 정액법으로 상각하며, <strong>토지·매매용 재고자산(146 판매용부동산)·매도완료 물건은 세법상 자동 제외</strong>됩니다. 체크 시 표준손익계산서(코드 35)·표준재무상태표(코드 40)·간편장부·국세청 원본 PDF에 즉시 반영됩니다.
          </div>

          {depCfg.enabled && (
            <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-end' }}>
                <div>
                  <label className="form-label" htmlFor="dep-building-ratio" style={{ fontSize: 12 }}>
                    취득가 중 건물분 비율 (%)
                  </label>
                  <input
                    id="dep-building-ratio"
                    type="number"
                    min={10}
                    max={100}
                    className="input tabular"
                    style={{ width: 96, height: 34, fontSize: 13 }}
                    value={depCfg.buildingRatioPct}
                    onChange={(e) =>
                      void handleUpdateDepreciation({
                        buildingRatioPct: Math.min(100, Math.max(10, Number(e.target.value) || 60)),
                      })
                    }
                  />
                </div>
                <div>
                  <label className="form-label" htmlFor="dep-useful-life" style={{ fontSize: 12 }}>
                    건물 기준내용연수
                  </label>
                  <select
                    id="dep-useful-life"
                    className="select"
                    style={{ height: 34, fontSize: 13, minWidth: 210 }}
                    value={depCfg.usefulLifeYears}
                    onChange={(e) =>
                      void handleUpdateDepreciation({ usefulLifeYears: Number(e.target.value) || 40 }, true)
                    }
                  >
                    <option value={40}>40년 (철근콘크리트·철골조 표준)</option>
                    <option value={20}>20년 (연와·블록·목조·기타구조)</option>
                    <option value={30}>30년 (신고조정 25% 단축)</option>
                    <option value={50}>50년 (신고조정 25% 연장)</option>
                  </select>
                </div>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={savingConfig}
                  onClick={() => void persistAccountingConfig(configDraft)}
                >
                  <Save size={13} />
                  상각 비율 저장
                </button>
              </div>

              {doubleEntry.depreciationSchedule.items.length > 0 ? (
                <div style={{ overflowX: 'auto', border: '1px solid #BBF7D0', borderRadius: 8, background: '#FFFFFF' }}>
                  <table className="data-table" style={{ fontSize: 12 }}>
                    <thead>
                      <tr>
                        <th>대상 보유 건물</th>
                        <th style={{ textAlign: 'right' }}>취득원가</th>
                        <th style={{ textAlign: 'right' }}>건물가액 ({depCfg.buildingRatioPct}%)</th>
                        <th style={{ textAlign: 'center' }}>보유월수</th>
                        <th style={{ textAlign: 'right' }}>당기 감가상각비 (818)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {doubleEntry.depreciationSchedule.items.map((item) => (
                        <tr key={item.caseId}>
                          <td>
                            <strong>{item.title}</strong>
                            <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{item.note}</div>
                          </td>
                          <td className="tabular" style={{ textAlign: 'right' }}>{formatKRW(item.costBasis)}</td>
                          <td className="tabular" style={{ textAlign: 'right' }}>{formatKRW(item.buildingValue)}</td>
                          <td className="tabular" style={{ textAlign: 'center' }}>{item.monthsHeld}개월</td>
                          <td className="tabular" style={{ textAlign: 'right', fontWeight: 700, color: '#15803D' }}>
                            {formatKRW(item.annualDepreciation)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div style={{ fontSize: 12, color: '#92400E', background: '#FFFBEB', padding: '8px 10px', borderRadius: 8 }}>
                  현재 감가상각 대상 보유 건물(임대·자가사용)이 없습니다. (토지·매매용 판매용부동산·매도완료 물건은 세법상 제외)
                </div>
              )}

              {doubleEntry.depreciationSchedule.excludedNotes.length > 0 && (
                <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                  제외 물건: {doubleEntry.depreciationSchedule.excludedNotes.join(' · ')}
                </div>
              )}
            </div>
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
              표준재무상태표 · 시산표 · 분개장 {isDoubleEntry ? '(필수)' : ''}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={selfSubTab === 'tax_adjustment'}
              className={`tab-btn ${selfSubTab === 'tax_adjustment' ? 'active' : ''}`}
              onClick={() => setSelfSubTab('tax_adjustment')}
            >
              세무조정 (별지 47호 · 52호 · 비교과세) {isDoubleEntry ? '(필수)' : ''}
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
              {/* Subtab 1: Income Tax (Simplified OR Official NTS Standard Income Statement) */}
              {selfSubTab === 'income_tax' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
                  {isDoubleEntry ? (
                    <>
                      <div className="alert alert-warning" style={{ marginBottom: 0 }}>
                        <Scale size={17} style={{ flexShrink: 0, marginTop: 2 }} />
                        <div>
                          <strong>국세청 표준손익계산서 (홈택스 1:1 입력 서식)</strong> — 국세청 표준 항목번호와 매출원가 산식(<code>기초재고 + 당기매입 - 기말재고</code>)이 자동 산출되었습니다. 아래 당기순이익은 <strong>[세무조정 (별지 47호·52호)]</strong> 탭으로 자동 연동됩니다.
                        </div>
                      </div>

                      {/* Official COGS Formula Breakdown */}
                      <div
                        style={{
                          border: '1px solid var(--border)',
                          borderRadius: 12,
                          padding: '12px 14px',
                          background: 'var(--bg-subtle)',
                        }}
                      >
                        <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 8 }}>
                          국세청 표준손익계산서 [별지 제40호의7] — 매출원가 명세 (코드 15 · 16~18)
                        </div>
                        <div
                          style={{
                            display: 'grid',
                            gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
                            gap: 10,
                            fontSize: 13,
                          }}
                        >
                          <div>
                            <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>16 ① 기초재고액 (완성건물)</div>
                            <strong className="tabular">{formatKRW(doubleEntry.incomeStatement.cogsSchedule.openingInventory)}</strong>
                          </div>
                          <div>
                            <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>17 ② (+) 당기총원가 (40의8 54번)</div>
                            <strong className="tabular">{formatKRW(doubleEntry.incomeStatement.cogsSchedule.currentInventoryAcquisitions)}</strong>
                          </div>
                          <div>
                            <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>18 ③ (-) 기말재고액 (완성건물)</div>
                            <strong className="tabular">{formatKRW(doubleEntry.incomeStatement.cogsSchedule.endingInventory)}</strong>
                          </div>
                          <div>
                            <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>= 15 매출원가 (①+②-③)</div>
                            <strong className="tabular" style={{ color: 'var(--secondary-text)' }}>
                              {formatKRW(doubleEntry.incomeStatement.cogsSchedule.totalCogs)}
                            </strong>
                          </div>
                        </div>
                      </div>

                      <div className="table-wrap">
                        <table className="ledger-table">
                          <thead>
                            <tr>
                              <th>항목 구분</th>
                              <th>국세청코드</th>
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
                                <td className="tabular"><strong>{l.ntsCode}</strong></td>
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
                              <td colSpan={4}><strong>Ⅰ. 매출액 합계 (국세청 01 · 05 분양 / 06 임대)</strong></td>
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
                              <td colSpan={4}><strong>Ⅱ. 매출원가 합계 (국세청 09 · 15 분양원가)</strong></td>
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
                              <td colSpan={4}><strong>Ⅲ. 매출총이익 (국세청 20 · Ⅰ - Ⅱ)</strong></td>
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
                              <td colSpan={4}><strong>Ⅳ. 판매비와관리비 합계 (국세청 21)</strong></td>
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
                              <td colSpan={4}><strong>Ⅴ. 영업손익 (국세청 62 · Ⅲ - Ⅳ)</strong></td>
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
                              <td colSpan={4}><strong>Ⅵ. 영업외수익 (국세청 63) / Ⅶ. 영업외비용 (국세청 81)</strong></td>
                              <td className="num-col tabular">
                                +{formatKRW(doubleEntry.incomeStatement.totalNonOperatingIncome)} / -
                                {formatKRW(doubleEntry.incomeStatement.totalNonOperatingExpense)}
                              </td>
                              <td className="no-print">-</td>
                            </tr>
                            <tr style={{ background: 'var(--secondary-soft)' }}>
                              <td colSpan={4}><strong>Ⅷ. 당기순손익 (국세청 99 · 별지 제47호 세무조정 기초)</strong></td>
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
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 10 }}>
                      <h4 style={{ margin: 0, fontSize: 15 }}>
                        ① 국세청 표준재무상태표 (기초잔액 + 당기증감 = 기말잔액)
                      </h4>
                      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                        <span className={`tag ${doubleEntry.balanceSheet.isEndingBsBalanced ? 'tag-green' : 'tag-red'}`}>
                          {doubleEntry.balanceSheet.isEndingBsBalanced
                            ? '자산총계 = 부채+자본총계 완벽 일치'
                            : '대차 검증 필요'}
                        </span>
                        {!doubleEntry.balanceSheet.hasOpeningOrFinancingConfig && (
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm no-print"
                            onClick={() => setShowConfigPanel(true)}
                          >
                            기초잔액·대출원금 입력하기
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="table-wrap">
                      <table className="ledger-table">
                        <thead>
                          <tr>
                            <th>구분</th>
                            <th>국세청코드</th>
                            <th>계정코드</th>
                            <th>표준 계정과목</th>
                            <th className="num-col">기초잔액</th>
                            <th className="num-col">당기증감</th>
                            <th className="num-col">기말잔액 (홈택스)</th>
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
                              <td className="tabular"><strong>{l.ntsCode}</strong></td>
                              <td className="tabular">{l.accountCode}</td>
                              <td><strong>{l.accountName}</strong></td>
                              <td className="num-col tabular" style={{ color: 'var(--text-secondary)' }}>
                                {formatKRW(l.openingAmount)}
                              </td>
                              <td className="num-col tabular" style={{ color: 'var(--text-secondary)' }}>
                                {l.amount > 0 ? `+${formatKRW(l.amount)}` : formatKRW(l.amount)}
                              </td>
                              <td className="num-col tabular">
                                <strong style={{ color: l.endingAmount < 0 && l.section === '자산' ? 'var(--danger-text)' : 'var(--text-primary)' }}>
                                  {formatKRW(l.endingAmount)}
                                </strong>
                              </td>
                              <td className="no-print">
                                <button
                                  type="button"
                                  className="btn btn-ghost btn-sm"
                                  onClick={() => copyAmount(`bs_${l.accountCode}`, l.endingAmount)}
                                >
                                  {copiedKey === `bs_${l.accountCode}` ? <Check size={14} /> : <Copy size={14} />} 복사
                                </button>
                              </td>
                            </tr>
                          ))}
                          <tr style={{ background: 'var(--bg-subtle)' }}>
                            <td colSpan={4}><strong>자산총계 (별지 40호의6 코드 62)</strong></td>
                            <td className="num-col tabular"><strong>{formatKRW(doubleEntry.balanceSheet.totalOpeningAssets)}</strong></td>
                            <td className="num-col tabular"><strong>{formatKRW(doubleEntry.balanceSheet.totalAssetsDelta)}</strong></td>
                            <td className="num-col tabular"><strong>{formatKRW(doubleEntry.balanceSheet.totalEndingAssets)}</strong></td>
                            <td className="no-print">
                              <button
                                type="button"
                                className="btn btn-ghost btn-sm"
                                onClick={() => copyAmount('bs_assets', doubleEntry.balanceSheet.totalEndingAssets)}
                              >
                                {copiedKey === 'bs_assets' ? <Check size={14} /> : <Copy size={14} />} 복사
                              </button>
                            </td>
                          </tr>
                          <tr>
                            <td colSpan={4}><strong>부채총계 (별지 40호의6 코드 87)</strong></td>
                            <td className="num-col tabular">{formatKRW(doubleEntry.balanceSheet.totalOpeningLiabilities)}</td>
                            <td className="num-col tabular">{formatKRW(doubleEntry.balanceSheet.totalLiabilitiesDelta)}</td>
                            <td className="num-col tabular"><strong>{formatKRW(doubleEntry.balanceSheet.totalEndingLiabilities)}</strong></td>
                            <td className="no-print">-</td>
                          </tr>
                          <tr>
                            <td colSpan={4}><strong>자본총계 (별지 40호의6 코드 90)</strong></td>
                            <td className="num-col tabular">{formatKRW(doubleEntry.balanceSheet.totalOpeningEquity)}</td>
                            <td className="num-col tabular">{formatKRW(doubleEntry.balanceSheet.totalEquityDelta)}</td>
                            <td className="num-col tabular"><strong>{formatKRW(doubleEntry.balanceSheet.totalEndingEquity)}</strong></td>
                            <td className="no-print">-</td>
                          </tr>
                          <tr style={{ background: 'var(--secondary-soft)' }}>
                            <td colSpan={4}><strong>부채 및 자본총계 (별지 40호의6 코드 91 · 자산총계와 일치)</strong></td>
                            <td className="num-col tabular">
                              <strong>
                                {formatKRW(
                                  doubleEntry.balanceSheet.totalOpeningLiabilities +
                                    doubleEntry.balanceSheet.totalOpeningEquity
                                )}
                              </strong>
                            </td>
                            <td className="num-col tabular">
                              <strong>
                                {formatKRW(
                                  doubleEntry.balanceSheet.totalLiabilitiesDelta +
                                    doubleEntry.balanceSheet.totalEquityDelta
                                )}
                              </strong>
                            </td>
                            <td className="num-col tabular">
                              <strong style={{ fontSize: 15 }}>
                                {formatKRW(
                                  doubleEntry.balanceSheet.totalEndingLiabilities +
                                    doubleEntry.balanceSheet.totalEndingEquity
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

              {/* Subtab 2.5: Tax Adjustments (자기/외부조정 · 별지 47호 · 별지 52호 · 소득세법 64조 비교과세) */}
              {selfSubTab === 'tax_adjustment' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
                  {/* 1. 자기조정(B) vs 외부조정(A) 판정 */}
                  <div
                    className={`alert ${
                      ntsForms.regimeAssessment.canSelfFileDirectly ? 'alert-success' : 'alert-warning'
                    }`}
                    style={{ marginBottom: 0, flexDirection: 'column', alignItems: 'stretch', gap: 6 }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                      <strong>① 세무조정 유형 판정: {ntsForms.regimeAssessment.badgeLabel}</strong>
                      <span className="tag tag-neutral">{ntsForms.regimeAssessment.industryGroupLabel}</span>
                    </div>
                    <div style={{ fontSize: 13 }}>{ntsForms.regimeAssessment.explanation}</div>
                    <div className="no-print" style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', fontSize: 12.5 }}>
                      <span>
                        판정 기준 수입금액({ntsForms.regimeAssessment.isPriorYearBasis ? '직전연도 입력값' : '당기 매출 예측'}):{' '}
                        <strong className="tabular">{formatKRW(ntsForms.regimeAssessment.basisRevenue)}</strong>
                      </span>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => setShowConfigPanel(true)}
                      >
                        직전연도 매출 수정
                      </button>
                    </div>
                  </div>

                  {/* 2. 별지 제47호서식: 소득금액조정합계표 */}
                  <div className="tax-section-block">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
                      <h4 style={{ margin: 0, fontSize: 15 }}>
                        ② 소득금액조정합계표 (소득세법 시행규칙 별지 제47호서식)
                      </h4>
                      <span className="tag tag-blue">
                        최종 세무상 사업소득금액: {formatKRW(ntsForms.form47.adjustedTaxableIncome)}
                      </span>
                    </div>

                    <div className="table-wrap" style={{ marginBottom: 12 }}>
                      <table className="ledger-table">
                        <thead>
                          <tr>
                            <th>조정 구분</th>
                            <th>과목 / 세무조정 항목</th>
                            <th>소득처분</th>
                            <th className="num-col">금액 (원)</th>
                            <th>사유 · 비고</th>
                            <th className="no-print">관리</th>
                          </tr>
                        </thead>
                        <tbody>
                          <tr style={{ background: 'var(--bg-subtle)' }}>
                            <td><span className="tag tag-neutral">결산서 기준</span></td>
                            <td><strong>① 결산서상 당기순이익 (표준손익계산서)</strong></td>
                            <td>-</td>
                            <td className="num-col tabular"><strong>{formatKRW(ntsForms.form47.bookNetIncome)}</strong></td>
                            <td style={{ fontSize: 12.5 }}>표준손익계산서 Ⅷ. 당기순이익 자동 연동</td>
                            <td className="no-print">-</td>
                          </tr>
                          {ntsForms.form47.additions.map((item) => (
                            <tr key={item.id}>
                              <td><span className="tag tag-amber">가산 (필요경비 불산입)</span></td>
                              <td><strong>{item.subject}</strong></td>
                              <td>{item.disposal === 'retained' ? '유보' : item.disposal === 'outflow' ? '사외유출' : '기타'}</td>
                              <td className="num-col tabular" style={{ color: 'var(--danger-text)' }}>
                                +{formatKRW(item.amount)}
                              </td>
                              <td style={{ fontSize: 12.5 }}>{item.note || '-'}</td>
                              <td className="no-print">
                                <button
                                  type="button"
                                  className="btn btn-ghost btn-sm"
                                  aria-label="세무조정 삭제"
                                  onClick={() => handleDeleteTaxAdjustment(item.id)}
                                >
                                  <Trash2 size={14} />
                                </button>
                              </td>
                            </tr>
                          ))}
                          {ntsForms.form47.deductions.map((item) => (
                            <tr key={item.id}>
                              <td><span className="tag tag-green">차감 (필요경비 산입)</span></td>
                              <td><strong>{item.subject}</strong></td>
                              <td>{item.disposal === 'retained' ? '유보' : item.disposal === 'outflow' ? '사외유출' : '기타'}</td>
                              <td className="num-col tabular" style={{ color: 'var(--success-text)' }}>
                                -{formatKRW(item.amount)}
                              </td>
                              <td style={{ fontSize: 12.5 }}>{item.note || '-'}</td>
                              <td className="no-print">
                                <button
                                  type="button"
                                  className="btn btn-ghost btn-sm"
                                  aria-label="세무조정 삭제"
                                  onClick={() => handleDeleteTaxAdjustment(item.id)}
                                >
                                  <Trash2 size={14} />
                                </button>
                              </td>
                            </tr>
                          ))}
                          {ntsForms.form47.additions.length === 0 && ntsForms.form47.deductions.length === 0 && (
                            <tr>
                              <td colSpan={6} style={{ fontSize: 12.5, color: 'var(--text-muted)', textAlign: 'center' }}>
                                등록된 세무조정 항목이 없습니다 (결산서상 당기순이익 = 최종 세무상 사업소득금액). 불산입할 비적격증빙·가산세·업무무관 경비가 있으면 아래에서 추가하세요.
                              </td>
                            </tr>
                          )}
                          <tr style={{ background: 'var(--secondary-soft)' }}>
                            <td colSpan={3}><strong>④ 차가감 소득금액 (최종 세무상 사업소득금액 · 별지 40호 입력값)</strong></td>
                            <td className="num-col tabular">
                              <strong style={{ fontSize: 15, color: 'var(--text-primary)' }}>
                                {formatKRW(ntsForms.form47.adjustedTaxableIncome)}
                              </strong>
                            </td>
                            <td style={{ fontSize: 12.5 }}>
                              가산 +{formatKRW(ntsForms.form47.totalAdditions)} / 차감 -{formatKRW(ntsForms.form47.totalDeductions)}
                            </td>
                            <td className="no-print">
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                onClick={() => copyAmount('form47_net', ntsForms.form47.adjustedTaxableIncome)}
                              >
                                {copiedKey === 'form47_net' ? <Check size={14} /> : <Copy size={14} />} 복사
                              </button>
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    </div>

                    {/* Auto-detected warning entries suggestion */}
                    {ntsForms.form47.autoSuggestions.length > 0 && (
                      <div
                        className="no-print"
                        style={{
                          border: '1px dashed var(--warning-border, #F59E0B)',
                          borderRadius: 10,
                          padding: '10px 12px',
                          marginBottom: 12,
                          background: 'var(--bg-subtle)',
                        }}
                      >
                        <div style={{ fontSize: 12.5, fontWeight: 700, marginBottom: 6 }}>
                          세무조정 검토 추천 항목 (장부 경고 항목 자동 탐지)
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                          {ntsForms.form47.autoSuggestions.map((sug) => (
                            <div
                              key={sug.id}
                              style={{
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                                gap: 8,
                                flexWrap: 'wrap',
                                fontSize: 12.5,
                              }}
                            >
                              <span>
                                <strong>{sug.subject}</strong> · <span className="tabular">{formatKRW(sug.amount)}</span>{' '}
                                <span style={{ color: 'var(--text-muted)' }}>({sug.reason})</span>
                              </span>
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                onClick={() =>
                                  handleAddTaxAdjustment({
                                    direction: 'addition',
                                    subject: sug.subject,
                                    amount: sug.amount,
                                    disposal: 'outflow',
                                    note: sug.reason,
                                  })
                                }
                              >
                                <Plus size={13} /> 필요경비 불산입 추가
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Manual Add Form 47 Row */}
                    <div
                      className="no-print"
                      style={{
                        border: '1px solid var(--border)',
                        borderRadius: 12,
                        padding: 12,
                        background: 'var(--surface)',
                      }}
                    >
                      <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 8 }}>세무조정 항목 직접 추가</div>
                      <div className="form-grid" style={{ marginBottom: 10 }}>
                        <div className="form-field">
                          <label className="form-label" htmlFor="adj-dir">조정 구분</label>
                          <select
                            id="adj-dir"
                            className="select"
                            value={adjDirection}
                            onChange={(e) => setAdjDirection(e.target.value as TaxAdjustmentDirection)}
                          >
                            <option value="addition">가산 (총수입금액 산입 · 필요경비 불산입)</option>
                            <option value="deduction">차감 (필요경비 산입 · 총수입금액 불산입)</option>
                          </select>
                        </div>
                        <div className="form-field">
                          <label className="form-label" htmlFor="adj-subj">조정 과목명</label>
                          <input
                            id="adj-subj"
                            type="text"
                            className="input"
                            placeholder="예: 업무무관 경비 · 가산세 · 과태료 불산입"
                            value={adjSubject}
                            onChange={(e) => setAdjSubject(e.target.value)}
                          />
                        </div>
                        <div className="form-field">
                          <label className="form-label" htmlFor="adj-amt">조정 금액 (원)</label>
                          <input
                            id="adj-amt"
                            type="text"
                            inputMode="numeric"
                            className="input tabular"
                            placeholder="예: 500,000"
                            value={adjAmount}
                            onChange={(e) => setAdjAmount(e.target.value.replace(/[^\d]/g, ''))}
                          />
                        </div>
                        <div className="form-field">
                          <label className="form-label" htmlFor="adj-disp">소득처분</label>
                          <select
                            id="adj-disp"
                            className="select"
                            value={adjDisposal}
                            onChange={(e) => setAdjDisposal(e.target.value as TaxAdjustmentDisposal)}
                          >
                            <option value="outflow">사외유출 (대표자·기타사외유출)</option>
                            <option value="retained">유보 (자산·부채 일시적 차이)</option>
                            <option value="other">기타</option>
                          </select>
                        </div>
                        <div className="form-field full">
                          <label className="form-label" htmlFor="adj-note">사유 / 법적 근거</label>
                          <input
                            id="adj-note"
                            type="text"
                            className="input"
                            placeholder="예: 소득세법 제33조 필요경비 불산입 (가사경비·벌금·과태료 등)"
                            value={adjNote}
                            onChange={(e) => setAdjNote(e.target.value)}
                          />
                        </div>
                      </div>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={savingConfig || !adjSubject.trim() || !Number(adjAmount)}
                        onClick={() => handleAddTaxAdjustment()}
                      >
                        <Plus size={14} /> 별지 제47호 조정 항목 추가
                      </button>
                    </div>
                  </div>

                  {/* 3. 별지 제52호서식(2): 조정후 총수입금액 명세서 */}
                  <div className="tax-section-block">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
                      <h4 style={{ margin: 0, fontSize: 15 }}>
                        ③ 조정후 총수입금액 명세서 (별지 제52호서식(2) · 부가세 과세표준 대사)
                      </h4>
                      <span className={`tag ${ntsForms.form52.isReconciled ? 'tag-green' : 'tag-red'}`}>
                        {ntsForms.form52.isReconciled
                          ? '장부 총수입 vs 부가세 대사 차액 0원 (일치)'
                          : `차액 ${formatKRW(ntsForms.form52.reconciliationDiff)} 확인 필요`}
                      </span>
                    </div>
                    <div className="table-wrap">
                      <table className="ledger-table">
                        <thead>
                          <tr>
                            <th>서식 항목</th>
                            <th>산출 내역</th>
                            <th className="num-col">금액 (원)</th>
                            <th className="no-print">복사</th>
                          </tr>
                        </thead>
                        <tbody>
                          <tr>
                            <td><strong>① 부가세 신고 과세표준 (과세 매출)</strong></td>
                            <td style={{ fontSize: 12.5 }}>세금계산서·카드 등 부가세 과세 공급가액</td>
                            <td className="num-col tabular">{formatKRW(ntsForms.form52.vatTaxableSupply)}</td>
                            <td className="no-print">
                              <button type="button" className="btn btn-ghost btn-sm" onClick={() => copyAmount('f52_tax', ntsForms.form52.vatTaxableSupply)}>
                                {copiedKey === 'f52_tax' ? <Check size={14} /> : <Copy size={14} />} 복사
                              </button>
                            </td>
                          </tr>
                          <tr>
                            <td><strong>② 부가세 면세수입금액 (재화·용역 공급)</strong></td>
                            <td style={{ fontSize: 12.5 }}>국민주택 매매·주택임대 등 부가세 면세 공급가액</td>
                            <td className="num-col tabular">{formatKRW(ntsForms.form52.vatExemptGoodsSupply)}</td>
                            <td className="no-print">
                              <button type="button" className="btn btn-ghost btn-sm" onClick={() => copyAmount('f52_ex', ntsForms.form52.vatExemptGoodsSupply)}>
                                {copiedKey === 'f52_ex' ? <Check size={14} /> : <Copy size={14} />} 복사
                              </button>
                            </td>
                          </tr>
                          <tr style={{ background: 'var(--bg-subtle)' }}>
                            <td><strong>③ 부가세 신고 매출 합계 (① + ②)</strong></td>
                            <td style={{ fontSize: 12.5 }}>부가가치세 과세표준 + 면세수입금액 계</td>
                            <td className="num-col tabular"><strong>{formatKRW(ntsForms.form52.vatReportedTotal)}</strong></td>
                            <td className="no-print">-</td>
                          </tr>
                          {ntsForms.form52.reconcilingItems.map((ri, idx) => (
                            <tr key={`f52_ri_${idx}`}>
                              <td><span className="tag tag-amber">차액 조정 (+)</span></td>
                              <td>
                                <strong>{ri.label}</strong>
                                <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{ri.note}</div>
                              </td>
                              <td className="num-col tabular">
                                {ri.amount >= 0 ? `+${formatKRW(ri.amount)}` : formatKRW(ri.amount)}
                              </td>
                              <td className="no-print">-</td>
                            </tr>
                          ))}
                          <tr>
                            <td><strong>④ 조정후 총수입금액 (③ + 차액조정)</strong></td>
                            <td style={{ fontSize: 12.5 }}>부가세 신고 기준에서 소득세 총수입으로 조정한 금액</td>
                            <td className="num-col tabular"><strong>{formatKRW(ntsForms.form52.adjustedGrossRevenue)}</strong></td>
                            <td className="no-print">
                              <button type="button" className="btn btn-ghost btn-sm" onClick={() => copyAmount('f52_adj', ntsForms.form52.adjustedGrossRevenue)}>
                                {copiedKey === 'f52_adj' ? <Check size={14} /> : <Copy size={14} />} 복사
                              </button>
                            </td>
                          </tr>
                          <tr>
                            <td><strong>⑤ 장부상 총수입금액 (표준손익계산서)</strong></td>
                            <td style={{ fontSize: 12.5 }}>
                              매출액 + 영업외수익 (임대보증금 {formatKRW(ntsForms.form52.excludedLiabilityDeposits)} 부채 제외)
                            </td>
                            <td className="num-col tabular"><strong>{formatKRW(ntsForms.form52.ledgerGrossIncome)}</strong></td>
                            <td className="no-print">-</td>
                          </tr>
                          <tr style={{ background: 'var(--secondary-soft)' }}>
                            <td><strong>⑥ 대사 차액 (④ - ⑤)</strong></td>
                            <td style={{ fontSize: 12.5 }}>0원이면 부가세·종소세 총수입금액이 정확히 일치합니다</td>
                            <td className="num-col tabular">
                              <strong style={{ color: ntsForms.form52.isReconciled ? 'var(--success-text)' : 'var(--danger-text)', fontSize: 15 }}>
                                {formatKRW(ntsForms.form52.reconciliationDiff)}
                              </strong>
                            </td>
                            <td className="no-print">-</td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* 4. 소득세법 제64조 부동산매매사업자 비교과세 참고 계산표 */}
                  <div className="tax-section-block">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
                      <h4 style={{ margin: 0, fontSize: 15 }}>
                        ④ 부동산매매사업자 비교과세 참고 계산표 (소득세법 제64조)
                      </h4>
                      <span className={`tag ${ntsForms.section64.isSection64Triggered ? 'tag-red' : 'tag-green'}`}>
                        {ntsForms.section64.isSection64Triggered
                          ? `단기매매 비교과세 주의 (+${formatKRW(ntsForms.section64.extraTaxFromSection64)})`
                          : '기본 종합소득세율 적용 범위'}
                      </span>
                    </div>

                    <div
                      className={`alert ${ntsForms.section64.isSection64Triggered ? 'alert-warning' : 'alert-info'}`}
                      style={{ marginBottom: 12 }}
                    >
                      <div>{ntsForms.section64.advisoryNote}</div>
                    </div>

                    {ntsForms.section64.soldPropertyRows.length > 0 && (
                      <div className="table-wrap" style={{ marginBottom: 12 }}>
                        <table className="ledger-table">
                          <thead>
                            <tr>
                              <th>매도 부동산</th>
                              <th>보유기간 (취득→매도)</th>
                              <th>적용 양도세율 구간</th>
                              <th className="num-col">매매차익</th>
                              <th className="num-col">비교 양도산출세액 (참고)</th>
                            </tr>
                          </thead>
                          <tbody>
                            {ntsForms.section64.soldPropertyRows.map((row) => (
                              <tr key={row.caseId}>
                                <td>
                                  <strong>{row.title}</strong>
                                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{row.caseNumber}</div>
                                </td>
                                <td className="tabular">
                                  <strong>{row.holdingDays}일</strong>
                                  <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                                    {row.acquisitionDate} → {row.soldDate}
                                  </div>
                                </td>
                                <td>
                                  <span className={`tag ${row.appliedCapitalGainsRate >= 0.6 ? 'tag-red' : 'tag-amber'}`}>
                                    {row.holdingBandLabel}
                                  </span>
                                </td>
                                <td className="num-col tabular">{formatKRW(row.transferGain)}</td>
                                <td className="num-col tabular"><strong>{formatKRW(row.capitalGainsTaxOnProperty)}</strong></td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}

                    <div className="table-wrap">
                      <table className="ledger-table">
                        <thead>
                          <tr>
                            <th>산출 방식 (소득세법 제64조)</th>
                            <th>계산 기준 (참고 시뮬레이션)</th>
                            <th className="num-col">예상 산출세액 (국세)</th>
                          </tr>
                        </thead>
                        <tbody>
                          <tr>
                            <td><strong>① 종합소득세 기본세율 (누진 6%~45%)</strong></td>
                            <td style={{ fontSize: 12.5 }}>
                              과세표준 {formatKRW(ntsForms.section64.progressiveTaxBase)} (세무상 소득금액 - 본인기본공제 150만 참고)
                            </td>
                            <td className="num-col tabular">{formatKRW(ntsForms.section64.progressiveIncomeTax)}</td>
                          </tr>
                          <tr>
                            <td><strong>② 주택등 매매차익 비교과세 (양도세율)</strong></td>
                            <td style={{ fontSize: 12.5 }}>
                              매도차익(기본공제 250만 반영) × 단기/기본 양도세율 + 기타소득 기본세율
                            </td>
                            <td className="num-col tabular">{formatKRW(ntsForms.section64.comparativeMethodTax)}</td>
                          </tr>
                          <tr style={{ background: 'var(--secondary-soft)' }}>
                            <td><strong>예상 최종 산출세액 = Max(①, ②)</strong></td>
                            <td style={{ fontSize: 12.5 }}>지방소득세(10%) 별도 · 기납부 예정신고세액은 차감 후 정산</td>
                            <td className="num-col tabular">
                              <strong style={{ fontSize: 15 }}>{formatKRW(ntsForms.section64.finalEstimatedTax)}</strong>
                            </td>
                          </tr>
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

      {/* MODE 0: DOUZONE SMART A OFFICIAL TAX OFFICE SUBMISSION PRINT FORMS */}
      {viewMode === 'douzone_forms' && (
        filteredEntries.length === 0 ? (
          <div className="card">
            <div className="empty-state">
              <h3>선택한 기간에 기장된 내역이 없습니다</h3>
              <p>수입 또는 지출을 기장하면 세무서 제출용 표준대차대조표·표준손익계산서·표준원가명세서가 자동 생성됩니다.</p>
            </div>
          </div>
        ) : (
          <>
            <div
              className="no-print"
              style={{
                padding: '11px 14px',
                borderRadius: 12,
                background: '#FFFBEB',
                border: '1px solid #FDE68A',
                fontSize: 12.5,
                color: '#92400E',
                lineHeight: 1.55,
              }}
            >
              ⚖️ <strong>신고 서식 면책 안내:</strong> 아래 국세청 원본 서식 PDF는 입력된 장부 데이터로 자동 기입한 <strong>셀프 신고 보조 초안</strong>입니다. 세무대리가 아니므로 모든 금액·공제·세무조정 항목을 직접 최종 검수한 뒤 홈택스/세무서에 직접 제출해 주세요.
            </div>
            <DouzonePrintView
              profile={profile}
              periodStart={periodStart}
              periodEnd={periodEnd}
              obligation={obligation}
              selfSummary={selfSummary}
              doubleEntry={doubleEntry}
              ntsForms={ntsForms}
              supplementalForms={supplementalForms}
              busy={busy}
              onDownloadExcel={() =>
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
            />
          </>
        )
      )}

      {/* MODE 2: ACCOUNTANT DELIVERY PACKAGE */}
      {viewMode === 'accountant_package' && (
        <>
          <div className="card">
            <div className="card-header">
              <div>
                <h3 className="card-title">
                  세무사 전달 · 보관용 패키지 (국세청 원본 공식 서식 PDF + {isDoubleEntry ? '복식부기 엑셀' : '간편장부 엑셀'} + 증빙 합본 PDF)
                </h3>
                <p className="card-subtitle">
                  ZIP 패키지 안에 <strong>국세청 원본 공식 서식 일괄 PDF</strong>, 엑셀 장부, 증빙번호(EV-ID) 매칭 영수증 합본 PDF가 모두 자동 포함됩니다.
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

            {/* Required Pre-Export Tax Responsibility Confirmation */}
            <div
              className="no-print"
              style={{
                padding: '12px 14px',
                borderRadius: 12,
                background: '#FFFBEB',
                border: '1px solid #FDE68A',
                marginBottom: 12,
              }}
            >
              <label
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 10,
                  fontSize: 13,
                  color: '#78350F',
                  lineHeight: 1.55,
                  cursor: 'pointer',
                }}
              >
                <input
                  type="checkbox"
                  checked={exportDisclaimerAgreed}
                  onChange={(e) => setExportDisclaimerAgreed(e.target.checked)}
                  style={{ marginTop: 3, flexShrink: 0 }}
                />
                <span>
                  <strong>[필수 확인]</strong> 본 출력물(국세청 원본 서식 PDF · 엑셀 · ZIP)은 무료 배포 자가 기장 보조 초안이며, 세무대리가 아님을 이해합니다. 모든 수치·부가세·감가상각·증빙을 직접 최종 확인한 후 홈택스/세무서에 직접 제출하며 그 책임은 납세자 본인에게 있음을 확인합니다.
                </span>
              </label>
            </div>

            <div className="no-print" style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn btn-primary"
                disabled={busy || officialPdfBusy || filteredEntries.length === 0 || !exportDisclaimerAgreed}
                onClick={async () => {
                  setOfficialPdfBusy(true);
                  try {
                    const filler = await import('../lib/ntsOfficialPdfFiller');
                    const res = await filler.generateOfficialNtsPackagePdfBytes({
                      profile,
                      periodStart,
                      periodEnd,
                      obligation,
                      selfSummary,
                      doubleEntry,
                      ntsForms,
                      supplementalForms,
                    });
                    const safeBytes = new Uint8Array(res.bytes.byteLength);
                    safeBytes.set(res.bytes);
                    const blob = new Blob([safeBytes], { type: 'application/pdf' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = res.filename;
                    document.body.appendChild(a);
                    a.click();
                    a.remove();
                    setTimeout(() => URL.revokeObjectURL(url), 60_000);
                  } finally {
                    setOfficialPdfBusy(false);
                  }
                }}
              >
                {officialPdfBusy ? <Loader2 size={16} className="spin" /> : <FileCheck2 size={16} />}
                {officialPdfBusy ? '국세청 원본 PDF 생성 중...' : '국세청 원본 공식 서식 일괄 PDF'}
              </button>

              <button
                type="button"
                className="btn btn-secondary"
                disabled={busy || filteredEntries.length === 0 || !exportDisclaimerAgreed}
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
                disabled={busy || filteredEntries.length === 0 || !exportDisclaimerAgreed}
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
                disabled={busy || filteredEntries.length === 0 || !exportDisclaimerAgreed}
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
                disabled={busy || filteredEntries.length === 0 || !exportDisclaimerAgreed}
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
