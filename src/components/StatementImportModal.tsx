import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  CreditCard,
  Download,
  FileSpreadsheet,
  Landmark,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import type { AuctionCase, LedgerEntry, UserProfile } from '../types/domain';
import {
  generateLargeSampleStatementCsv,
  generateSampleStatementCsv,
  parseBankCardStatementFile,
  reclassifyStatementRow,
  type ParsedStatementRow,
  type StatementKind,
  type StatementParseResult,
} from '../lib/bankCardStatementImporter';
import {
  EXPENSE_CATEGORIES,
  formatKRW,
  INCOME_CATEGORIES,
  LEDGER_SECTION_LABELS,
} from '../lib/taxBookkeepingEngine';

interface StatementImportModalProps {
  open: boolean;
  cases: AuctionCase[];
  existingEntries: LedgerEntry[];
  profile: UserProfile | null;
  onClose: () => void;
  onConfirmImport: (rows: ParsedStatementRow[]) => Promise<void>;
}

export const StatementImportModal: React.FC<StatementImportModalProps> = ({
  open,
  cases,
  existingEntries,
  profile,
  onClose,
  onConfirmImport,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [defaultCaseId, setDefaultCaseId] = useState<string>(cases[0]?.id || '');
  const [parsing, setParsing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<StatementParseResult | null>(null);
  const [rows, setRows] = useState<ParsedStatementRow[]>([]);
  const [relevanceFilter, setRelevanceFilter] = useState<'all' | 'high' | 'review' | 'excluded'>('all');

  useEffect(() => {
    if (!open) return;
    if (!defaultCaseId && cases[0]?.id) {
      setDefaultCaseId(cases[0].id);
    }
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [open, cases, defaultCaseId, saving, onClose]);

  const handleReset = () => {
    setResult(null);
    setRows([]);
    setRelevanceFilter('all');
    setErrorMsg(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const processFile = async (file: { name: string; arrayBuffer: () => Promise<ArrayBuffer> }) => {
    setErrorMsg(null);
    setParsing(true);
    try {
      const targetCaseId = defaultCaseId || cases[0]?.id || '';
      const parsed = await parseBankCardStatementFile(file, {
        existingEntries,
        cases,
        profile,
        defaultCaseId: targetCaseId,
      });
      setResult(parsed);
      setRows(parsed.rows);
      setRelevanceFilter('all');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '파일을 해석하는 중 오류가 발생했습니다.');
    } finally {
      setParsing(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      void processFile(file);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void processFile(file);
    }
  };

  const handleDownloadSample = (kind: StatementKind, large = false) => {
    const csv = '\uFEFF' + (large ? generateLargeSampleStatementCsv(kind, 60) : generateSampleStatementCsv(kind));
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download =
      kind === 'bank'
        ? large
          ? '대용량60건_은행거래내역.csv'
          : '샘플_은행거래내역.csv'
        : large
          ? '대용량60건_카드이용내역.csv'
          : '샘플_카드이용내역.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleRunSampleImmediately = async (kind: StatementKind, large = false) => {
    const csv = large ? generateLargeSampleStatementCsv(kind, 60) : generateSampleStatementCsv(kind);
    const bytes = new TextEncoder().encode(csv);
    const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    await processFile({
      name:
        kind === 'bank'
          ? large
            ? '대용량60건_은행거래내역.csv'
            : '샘플_은행거래내역.csv'
          : large
            ? '대용량60건_카드이용내역.csv'
            : '샘플_카드이용내역.csv',
      arrayBuffer: async () => buffer,
    });
  };

  const toggleRow = (rowId: string) => {
    setRows((prev) => prev.map((r) => (r.rowId === rowId ? { ...r, selected: !r.selected } : r)));
  };

  const handleUpdateRowCategory = (rowId: string, auctionCategory: string) => {
    setRows((prev) =>
      prev.map((r) =>
        r.rowId === rowId ? reclassifyStatementRow(r, { auctionCategory }, cases, profile) : r
      )
    );
  };

  const handleUpdateRowCase = (rowId: string, caseId: string) => {
    setRows((prev) =>
      prev.map((r) => (r.rowId === rowId ? reclassifyStatementRow(r, { caseId }, cases, profile) : r))
    );
  };

  const handleUpdateRowVat = (rowId: string, rawVal: string) => {
    const vat = Math.max(0, Number(rawVal.replace(/\D/g, '')) || 0);
    setRows((prev) =>
      prev.map((r) => (r.rowId === rowId ? reclassifyStatementRow(r, { vatAmount: vat }, cases, profile) : r))
    );
  };

  const handleApplyDefaultCaseToAll = (nextCaseId: string) => {
    setDefaultCaseId(nextCaseId);
    if (rows.length === 0) return;
    setRows((prev) =>
      prev.map((r) => reclassifyStatementRow(r, { caseId: nextCaseId }, cases, profile))
    );
  };

  const stats = useMemo(() => {
    let selectedCount = 0;
    let incomeTotal = 0;
    let expenseTotal = 0;
    let excludedAutoCount = 0;
    let highCount = 0;
    let reviewCount = 0;
    let personalCount = 0;

    for (const r of rows) {
      const isExcluded = r.isCancelled || r.isDuplicate || r.businessRelevance === 'personal_likely';
      if (isExcluded) excludedAutoCount++;
      if (!r.isCancelled && !r.isDuplicate && r.businessRelevance === 'high') highCount++;
      if (!r.isCancelled && !r.isDuplicate && r.businessRelevance === 'review') reviewCount++;
      if (!r.isCancelled && !r.isDuplicate && r.businessRelevance === 'personal_likely') personalCount++;

      if (!r.selected) continue;
      selectedCount++;
      if (r.flow === 'income') incomeTotal += r.totalAmount;
      else expenseTotal += r.totalAmount;
    }

    return {
      selectedCount,
      incomeTotal,
      expenseTotal,
      excludedAutoCount,
      highCount,
      reviewCount,
      personalCount,
    };
  }, [rows]);

  const visibleRows = useMemo(() => {
    if (relevanceFilter === 'all') return rows;
    if (relevanceFilter === 'high') {
      return rows.filter((r) => !r.isCancelled && !r.isDuplicate && r.businessRelevance === 'high');
    }
    if (relevanceFilter === 'review') {
      return rows.filter((r) => !r.isCancelled && !r.isDuplicate && r.businessRelevance === 'review');
    }
    return rows.filter((r) => r.isCancelled || r.isDuplicate || r.businessRelevance === 'personal_likely');
  }, [rows, relevanceFilter]);

  const handleCommit = async () => {
    const selectedRows = rows.filter((r) => r.selected);
    if (selectedRows.length === 0) {
      setErrorMsg('장부에 반영할 거래내역을 1건 이상 선택해 주세요.');
      return;
    }
    if (cases.length === 0) {
      setErrorMsg('거래내역을 연결할 물건이 없습니다. 먼저 [물건 선택]에서 물건을 1건 이상 등록해 주세요.');
      return;
    }
    setSaving(true);
    setErrorMsg(null);
    try {
      await onConfirmImport(selectedRows);
      handleReset();
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '장부 일괄 반영 중 오류가 발생했습니다.');
    } finally {
      setSaving(false);
    }
  };

  if (!open) return null;

  return (
    <div className="modal-backdrop" role="presentation" onClick={() => !saving && onClose()}>
      <div
        className="modal-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="stmt-import-title"
        style={{ maxWidth: 1200, width: '97vw' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div
              style={{
                width: 36,
                height: 36,
                borderRadius: 10,
                background: 'var(--primary-soft)',
                color: 'var(--primary)',
                display: 'grid',
                placeItems: 'center',
              }}
            >
              <FileSpreadsheet size={18} />
            </div>
            <div>
              <h2 id="stmt-import-title" style={{ margin: 0, fontSize: 18 }}>
                은행 · 카드 거래내역 파일 자동인식 일괄 기장
              </h2>
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                사업자 관련 거래 자동 선별 + 개인지출/중복/취소 자동 제외 + 실시간 복식부기 차변·대변 분개 미리보기
              </div>
            </div>
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            disabled={saving}
            onClick={onClose}
            aria-label="닫기"
          >
            <X size={18} />
          </button>
        </div>

        <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {cases.length === 0 && (
            <div className="alert alert-warning" style={{ marginBottom: 0 }}>
              <AlertTriangle size={16} style={{ flexShrink: 0 }} />
              <span>
                현재 사업자에 등록된 물건이 없습니다. 먼저 <strong>[물건 선택 → 새 물건 등록]</strong>에서 물건을 1건 이상 등록하신 뒤 거래내역을 일괄 반영해 주세요.
              </span>
            </div>
          )}

          {errorMsg && (
            <div className="alert alert-danger" style={{ marginBottom: 0 }}>
              <AlertTriangle size={16} style={{ flexShrink: 0 }} />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Default Case Picker */}
          <div
            style={{
              display: 'flex',
              gap: 12,
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '10px 14px',
              background: 'var(--bg-subtle)',
              borderRadius: 'var(--radius-md)',
              border: '1px solid var(--border-hairline)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', flex: 1 }}>
              <Building2 size={16} color="var(--primary)" />
              <label htmlFor="stmt-default-case" style={{ fontSize: 13, fontWeight: 700 }}>
                기본 연결 물건:
              </label>
              <select
                id="stmt-default-case"
                className="select"
                style={{ minWidth: 220, flex: '1 1 220px', maxWidth: 420 }}
                value={defaultCaseId}
                onChange={(e) => handleApplyDefaultCaseToAll(e.target.value)}
              >
                {cases.length === 0 ? (
                  <option value="">등록된 물건 없음</option>
                ) : (
                  cases.map((c) => (
                    <option key={c.id} value={c.id}>
                      [{c.caseNumber}] {c.title}
                    </option>
                  ))
                )}
              </select>
            </div>
            {result && (
              <button type="button" className="btn btn-secondary btn-sm" onClick={handleReset}>
                다른 파일 올리기
              </button>
            )}
          </div>

          {/* Step 1: Dropzone when no file parsed yet */}
          {!result ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOver(true);
                }}
                onDragLeave={() => setDragOver(false)}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    fileInputRef.current?.click();
                  }
                }}
                style={{
                  border: `2px dashed ${dragOver ? 'var(--primary)' : 'var(--border-strong)'}`,
                  background: dragOver ? 'var(--primary-soft)' : 'var(--bg-surface)',
                  borderRadius: 'var(--radius-lg)',
                  padding: '32px 20px',
                  textAlign: 'center',
                  cursor: 'pointer',
                  transition: 'all 150ms ease',
                }}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".xlsx,.csv,.tsv,.txt"
                  style={{ display: 'none' }}
                  onChange={handleFileChange}
                />
                <div
                  style={{
                    width: 54,
                    height: 54,
                    borderRadius: 16,
                    background: 'var(--primary-soft)',
                    color: 'var(--primary)',
                    display: 'grid',
                    placeItems: 'center',
                    margin: '0 auto 12px',
                  }}
                >
                  <Upload size={26} />
                </div>
                <div style={{ fontSize: 16, fontWeight: 800, marginBottom: 6 }}>
                  {parsing ? '거래내역 파일을 분석하고 있습니다...' : '여기를 클릭하거나 은행 · 카드 거래내역 파일을 끌어다 놓으세요'}
                </div>
                <div style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.6 }}>
                  지원 형식: <strong>.xlsx (엑셀) · .csv · .txt</strong> (UTF-8 및 한국 은행 EUC-KR 한글 인코딩 자동 인식)
                  <br />
                  KB국민·신한·우리·하나·농협·기업·카카오뱅크·토스뱅크 / 신한·삼성·현대·KB·롯데·하나·우리·BC카드·홈택스 지원
                </div>
              </div>

              {/* Supported workflow info + instant sample buttons */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
                  gap: 12,
                }}
              >
                <div className="card" style={{ padding: 14, background: 'var(--bg-subtle)' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, fontSize: 13.5, marginBottom: 6 }}>
                    <Landmark size={15} color="var(--primary)" />
                    은행 뱅킹 거래내역 테스트
                  </div>
                  <p style={{ margin: '0 0 10px', fontSize: 12.5, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                    입금액·출금액을 자동 구분하고 취득세·법무사·대출이자·월세수입 등을 차변/대변으로 자동 분개합니다.
                  </p>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={parsing}
                      onClick={() => void handleRunSampleImmediately('bank', false)}
                    >
                      <Sparkles size={13} />
                      기본 5건
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={parsing}
                      onClick={() => void handleRunSampleImmediately('bank', true)}
                    >
                      <Sparkles size={13} />
                      대용량 60건 바로 인식
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => handleDownloadSample('bank', true)}
                    >
                      <Download size={13} />
                      60건 CSV 저장
                    </button>
                  </div>
                </div>

                <div className="card" style={{ padding: 14, background: 'var(--bg-subtle)' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, fontSize: 13.5, marginBottom: 6 }}>
                    <CreditCard size={15} color="var(--secondary-text)" />
                    카드 이용내역서 테스트
                  </div>
                  <p style={{ margin: '0 0 10px', fontSize: 12.5, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                    가맹점·취소·개인지출을 판별하고 자본적지출(샷시)·수선비(도배·청소)를 자동 분개합니다.
                  </p>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={parsing}
                      onClick={() => void handleRunSampleImmediately('card', false)}
                    >
                      <Sparkles size={13} />
                      기본 5건
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={parsing}
                      onClick={() => void handleRunSampleImmediately('card', true)}
                    >
                      <Sparkles size={13} />
                      대용량 60건 바로 인식
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => handleDownloadSample('card', true)}
                    >
                      <Download size={13} />
                      60건 CSV 저장
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            /* Step 2: Parsed Preview & Editing Table */
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {/* Summary Strip */}
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: 10,
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '12px 14px',
                  borderRadius: 'var(--radius-md)',
                  background: '#F0FDF4',
                  border: '1px solid #BBF7D0',
                }}
              >
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', fontSize: 13 }}>
                  <span className="tag tag-green">
                    <CheckCircle2 size={12} />
                    {result.statementKind === 'card' ? '카드 이용내역' : '은행 거래내역'} ·{' '}
                    {result.detectedEncoding.toUpperCase()}
                  </span>
                  <strong>{result.fileName}</strong>
                  <span style={{ color: 'var(--text-secondary)' }}>
                    (총 {rows.length}건 인식 · 선택 <strong>{stats.selectedCount}건</strong>
                    {stats.excludedAutoCount > 0
                      ? ` · 비업무/중복/취소 자동제외 ${stats.excludedAutoCount}건`
                      : ''}
                    )
                  </span>
                </div>
                <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', fontSize: 13 }}>
                  <span>
                    선택 수입:{' '}
                    <strong className="tabular" style={{ color: 'var(--success-text)' }}>
                      +{formatKRW(stats.incomeTotal)}
                    </strong>
                  </span>
                  <span>
                    선택 지출:{' '}
                    <strong className="tabular" style={{ color: 'var(--primary)' }}>
                      -{formatKRW(stats.expenseTotal)}
                    </strong>
                  </span>
                </div>
              </div>

              {result.warnings.map((w, idx) => (
                <div key={idx} className="alert alert-info" style={{ marginBottom: 0, padding: '8px 12px', fontSize: 12.5 }}>
                  <span>{w}</span>
                </div>
              ))}

              {/* Business Relevance Filter Tabs + Selection Controls */}
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className={`chip-btn ${relevanceFilter === 'all' ? 'selected' : ''}`}
                    onClick={() => setRelevanceFilter('all')}
                  >
                    전체 ({rows.length})
                  </button>
                  <button
                    type="button"
                    className={`chip-btn ${relevanceFilter === 'high' ? 'selected' : ''}`}
                    onClick={() => setRelevanceFilter('high')}
                  >
                    사업 관련 ({stats.highCount})
                  </button>
                  <button
                    type="button"
                    className={`chip-btn ${relevanceFilter === 'review' ? 'selected' : ''}`}
                    onClick={() => setRelevanceFilter('review')}
                  >
                    확인 필요 ({stats.reviewCount})
                  </button>
                  <button
                    type="button"
                    className={`chip-btn ${relevanceFilter === 'excluded' ? 'selected' : ''}`}
                    onClick={() => setRelevanceFilter('excluded')}
                  >
                    비업무·취소·중복 제외 ({stats.excludedAutoCount})
                  </button>
                </div>

                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() =>
                      setRows((prev) =>
                        prev.map((r) => ({
                          ...r,
                          selected: !r.isCancelled && !r.isDuplicate && r.businessRelevance === 'high',
                        }))
                      )
                    }
                  >
                    사업 관련 확실 건만 선택
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() =>
                      setRows((prev) =>
                        prev.map((r) => ({
                          ...r,
                          selected: !r.isCancelled && !r.isDuplicate && r.businessRelevance !== 'personal_likely',
                        }))
                      )
                    }
                  >
                    비업무 제외 전체 선택
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => setRows((prev) => prev.map((r) => ({ ...r, selected: false })))}
                  >
                    선택 해제
                  </button>
                </div>
              </div>

              {/* Scrollable Table */}
              <div
                style={{
                  overflowX: 'auto',
                  maxHeight: '44vh',
                  border: '1px solid var(--border-hairline)',
                  borderRadius: 'var(--radius-md)',
                }}
              >
                <table className="data-table" style={{ minWidth: 1060 }}>
                  <thead>
                    <tr>
                      <th style={{ width: 40, textAlign: 'center' }}>선택</th>
                      <th style={{ width: 96 }}>거래일</th>
                      <th style={{ width: 64 }}>구분</th>
                      <th>거래처 / 적요 · 사업관련성</th>
                      <th style={{ width: 112, textAlign: 'right' }}>총 금액</th>
                      <th style={{ width: 88, textAlign: 'right' }}>부가세(수동)</th>
                      <th style={{ width: 185 }}>세무항목</th>
                      <th style={{ width: 220 }}>복식 분개 미리보기 (차변 / 대변)</th>
                      <th style={{ width: 155 }}>연결 물건</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleRows.length === 0 ? (
                      <tr>
                        <td colSpan={9} style={{ textAlign: 'center', padding: 24, color: 'var(--text-muted)' }}>
                          선택한 필터에 해당하는 거래내역이 없습니다.
                        </td>
                      </tr>
                    ) : (
                      visibleRows.map((r) => {
                        const catOptions = r.flow === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
                        return (
                          <tr
                            key={r.rowId}
                            style={{
                              opacity: r.selected ? 1 : 0.58,
                              background: r.isCancelled
                                ? '#FEF2F2'
                                : r.isDuplicate
                                  ? '#FFFBEB'
                                  : r.businessRelevance === 'personal_likely'
                                    ? '#F8FAFC'
                                    : undefined,
                            }}
                          >
                            <td style={{ textAlign: 'center' }}>
                              <input
                                type="checkbox"
                                checked={r.selected}
                                onChange={() => toggleRow(r.rowId)}
                                aria-label={`${r.counterpartyName} 선택`}
                              />
                            </td>
                            <td className="tabular" style={{ fontSize: 12 }}>
                              {r.transactionDate}
                            </td>
                            <td>
                              <span
                                className={`tag ${r.flow === 'income' ? 'tag-green' : 'tag-blue'}`}
                                style={{ fontSize: 11 }}
                              >
                                {r.flow === 'income' ? '수입' : '지출'}
                              </span>
                            </td>
                            <td>
                              <div style={{ fontWeight: 700, fontSize: 12.5 }}>{r.counterpartyName}</div>
                              {r.description !== r.counterpartyName && (
                                <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>{r.description}</div>
                              )}
                              <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginTop: 3 }}>
                                {r.isCancelled && (
                                  <span className="tag tag-danger" style={{ fontSize: 10 }}>
                                    취소·환불 (자동제외)
                                  </span>
                                )}
                                {r.isDuplicate && (
                                  <span className="tag tag-amber" style={{ fontSize: 10 }} title={r.duplicateReason}>
                                    중복 의심 (자동제외)
                                  </span>
                                )}
                                {!r.isCancelled && !r.isDuplicate && r.businessRelevance === 'high' && (
                                  <span className="tag tag-green" style={{ fontSize: 10 }} title={r.relevanceReason}>
                                    사업 관련
                                  </span>
                                )}
                                {!r.isCancelled && !r.isDuplicate && r.businessRelevance === 'review' && (
                                  <span className="tag tag-amber" style={{ fontSize: 10 }} title={r.relevanceReason}>
                                    사업 관련성 확인 필요
                                  </span>
                                )}
                                {!r.isCancelled && !r.isDuplicate && r.businessRelevance === 'personal_likely' && (
                                  <span className="tag tag-neutral" style={{ fontSize: 10 }} title={r.relevanceReason}>
                                    개인·비업무 의심 (자동제외)
                                  </span>
                                )}
                                {!r.isCancelled && !r.isDuplicate && r.confidenceNote && (
                                  <span style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>{r.confidenceNote}</span>
                                )}
                              </div>
                            </td>
                            <td className="tabular" style={{ textAlign: 'right', fontWeight: 700, fontSize: 12.5 }}>
                              {formatKRW(r.totalAmount)}
                              <div style={{ fontSize: 10, fontWeight: 500, color: 'var(--text-muted)' }}>
                                {LEDGER_SECTION_LABELS[r.ledgerSection]}
                              </div>
                            </td>
                            <td style={{ textAlign: 'right' }}>
                              <input
                                type="text"
                                inputMode="numeric"
                                className="input tabular"
                                style={{ width: 80, height: 30, padding: '0 6px', fontSize: 11.5, textAlign: 'right' }}
                                value={r.vatAmount === 0 ? '0' : String(r.vatAmount)}
                                onChange={(e) => handleUpdateRowVat(r.rowId, e.target.value)}
                                aria-label={`${r.counterpartyName} 부가세`}
                              />
                            </td>
                            <td>
                              <select
                                className="select"
                                style={{ width: '100%', height: 32, fontSize: 11.5 }}
                                value={r.auctionCategory}
                                onChange={(e) => handleUpdateRowCategory(r.rowId, e.target.value)}
                                aria-label={`${r.counterpartyName} 세무항목`}
                              >
                                <optgroup label={r.flow === 'income' ? '수입 항목' : '지출 항목'}>
                                  {catOptions.map((c) => (
                                    <option key={c.id} value={c.id}>
                                      {c.id}
                                    </option>
                                  ))}
                                </optgroup>
                                <optgroup label={r.flow === 'income' ? '지출로 변경' : '수입으로 변경'}>
                                  {(r.flow === 'income' ? EXPENSE_CATEGORIES : INCOME_CATEGORIES).map((c) => (
                                    <option key={c.id} value={c.id}>
                                      {c.id}
                                    </option>
                                  ))}
                                </optgroup>
                              </select>
                            </td>
                            <td>
                              <div style={{ fontSize: 11, lineHeight: 1.45 }}>
                                <div style={{ color: '#0F766E', fontWeight: 600 }}>
                                  차) {r.debitAccountLabel}
                                </div>
                                {r.vatAccountLabel && r.vatAccountLabel.startsWith('차변') && (
                                  <div style={{ color: '#0369A1', fontSize: 10.5 }}>
                                    차) {r.vatAccountLabel.replace(/^차변\s*/, '')}
                                  </div>
                                )}
                                <div style={{ color: '#7E22CE', fontWeight: 600 }}>
                                  대) {r.creditAccountLabel}
                                </div>
                                {r.vatAccountLabel && r.vatAccountLabel.startsWith('대변') && (
                                  <div style={{ color: '#9333EA', fontSize: 10.5 }}>
                                    대) {r.vatAccountLabel.replace(/^대변\s*/, '')}
                                  </div>
                                )}
                              </div>
                            </td>
                            <td>
                              <select
                                className="select"
                                style={{ width: '100%', height: 32, fontSize: 11.5 }}
                                value={r.caseId}
                                onChange={(e) => handleUpdateRowCase(r.rowId, e.target.value)}
                                aria-label={`${r.counterpartyName} 연결물건`}
                              >
                                {cases.map((c) => (
                                  <option key={c.id} value={c.id}>
                                    {c.title}
                                  </option>
                                ))}
                              </select>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Compact Classification Disclaimer */}
          <div
            style={{
              padding: '9px 12px',
              borderRadius: 10,
              background: '#F8FAFC',
              border: '1px solid var(--border-hairline)',
              fontSize: 11.5,
              color: 'var(--text-secondary)',
              lineHeight: 1.5,
            }}
          >
            ⚖️ <strong>검수 안내:</strong> 사업 관련성 자동 선별과 복식부기 차변·대변 자동 분개는 참고용 추정치입니다. 가사경비 혼입·부가세 공제 여부·연결 물건을 반드시 직접 확인한 뒤 장부에 반영해 주세요.
          </div>
        </div>

        <div className="modal-footer">
          <button type="button" className="btn btn-ghost" disabled={saving} onClick={onClose}>
            취소
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={saving || stats.selectedCount === 0 || cases.length === 0}
            onClick={() => void handleCommit()}
          >
            <CheckCircle2 size={16} />
            {saving
              ? '장부에 저장 중...'
              : `선택 내역 ${stats.selectedCount}건 장부에 일괄 기장`}
          </button>
        </div>
      </div>
    </div>
  );
};
