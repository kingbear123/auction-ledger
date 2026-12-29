import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  Edit3,
  ExternalLink,
  Eye,
  Scale,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import type { AuctionCase, AuctionDocument, LedgerEntry, LedgerSection, UserProfile } from '../types/domain';
import {
  buildSelfFilingSummary,
  evaluateBookkeepingObligation,
  EVIDENCE_TYPE_LABELS,
  EXPENDITURE_NATURE_LABELS,
  formatKRW,
  LEDGER_SECTION_LABELS,
  type TransactionFlow,
} from '../lib/taxBookkeepingEngine';

interface LedgerViewProps {
  entries: LedgerEntry[];
  cases: AuctionCase[];
  documents: AuctionDocument[];
  profile?: UserProfile | null;
  onOpenCapture: (flow?: TransactionFlow) => void;
  onOpenStatementImport?: () => void;
  onEditEntry: (entry: LedgerEntry) => void;
  onToggleVerified: (entry: LedgerEntry) => void;
  onDeleteEntry: (entryId: string) => void;
  onPreviewDocument: (docItem: AuctionDocument) => void;
  onOpenTaxFiling?: () => void;
}

export const LedgerView: React.FC<LedgerViewProps> = ({
  entries,
  cases,
  documents,
  profile = null,
  onOpenCapture,
  onOpenStatementImport,
  onEditEntry,
  onToggleVerified,
  onDeleteEntry,
  onPreviewDocument,
  onOpenTaxFiling,
}) => {
  const [caseFilter, setCaseFilter] = useState('all');
  const [sectionFilter, setSectionFilter] = useState<'all' | LedgerSection>('all');
  const [onlyWarnings, setOnlyWarnings] = useState(false);
  const [keyword, setKeyword] = useState('');

  const caseMap = useMemo(() => new Map(cases.map((c) => [c.id, c])), [cases]);
  const docMap = useMemo(() => new Map(documents.map((d) => [d.id, d])), [documents]);

  const filtered = useMemo(() => {
    const q = keyword.trim().toLowerCase();
    return entries.filter((e) => {
      if (caseFilter !== 'all' && e.caseId !== caseFilter) return false;
      if (sectionFilter !== 'all' && e.ledgerSection !== sectionFilter) return false;
      if (onlyWarnings && e.warningFlags.length === 0 && e.documentId) return false;
      if (q) {
        const hay = `${e.evidenceCode} ${e.description} ${e.counterpartyName} ${e.auctionCategory} ${caseMap.get(e.caseId)?.caseNumber || ''} ${caseMap.get(e.caseId)?.title || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [entries, caseFilter, sectionFilter, onlyWarnings, keyword, caseMap]);

  const totals = useMemo(() => {
    let income = 0;
    let expense = 0;
    let fixedAsset = 0;
    let deductibleVat = 0;
    for (const e of filtered) {
      if (e.ledgerSection === 'income') income += e.totalAmount;
      else if (e.ledgerSection === 'expense') expense += e.totalAmount;
      else fixedAsset += e.totalAmount;
      if (e.isVatDeductible) deductibleVat += e.vatAmount;
    }
    return { income, expense, fixedAsset, deductibleVat };
  }, [filtered]);

  const summary = useMemo(
    () => buildSelfFilingSummary(entries, cases, entries, profile),
    [entries, cases, profile]
  );

  const obligation = useMemo(
    () => evaluateBookkeepingObligation(profile, summary.obligationSalesAmount, 'auto', cases),
    [profile, summary.obligationSalesAmount, cases]
  );

  return (
    <div>
      {obligation.regime === 'double_entry' && (
        <div className="alert alert-warning" style={{ alignItems: 'center' }}>
          <Scale size={18} style={{ flexShrink: 0 }} />
          <div style={{ flex: 1 }}>
            <strong>{obligation.regimeLabel}:</strong> {obligation.reason}
          </div>
          {onOpenTaxFiling && (
            <button type="button" className="btn btn-primary btn-sm" onClick={onOpenTaxFiling}>
              복식부기 서식 보기
            </button>
          )}
        </div>
      )}

      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-label">조회 수입 (매출 · 유입)</div>
          <div className="kpi-value tabular" style={{ color: 'var(--success-text)' }}>
            {formatKRW(totals.income)}
          </div>
          <div className="kpi-sub">매도·월세·보증금·배당·기타수입</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">조회 비용 (당기 경비)</div>
          <div className="kpi-value tabular">{formatKRW(totals.expense)}</div>
          <div className="kpi-sub">수선·이자·관리비·수수료</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">고정자산 증감 (취득원가)</div>
          <div className="kpi-value tabular">{formatKRW(totals.fixedAsset)}</div>
          <div className="kpi-sub">매입/낙찰가·취득세·자본적지출</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">부가세 매입공제 대상</div>
          <div className="kpi-value tabular" style={{ color: 'var(--secondary-text)' }}>
            {formatKRW(totals.deductibleVat)}
          </div>
          <div className="kpi-sub">과세자산 적격증빙 기준</div>
        </div>
      </div>

      <div className="filter-bar">
        <div style={{ position: 'relative', flex: '1 1 200px', maxWidth: 300 }}>
          <Search
            size={15}
            style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }}
          />
          <input
            className="input"
            style={{ width: '100%', paddingLeft: 32 }}
            placeholder="증빙번호, 적요, 거래처, 물건명 검색"
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
          />
        </div>

        <select className="select" value={caseFilter} onChange={(e) => setCaseFilter(e.target.value)} aria-label="물건 필터">
          <option value="all">전체 물건</option>
          {cases.map((c) => (
            <option key={c.id} value={c.id}>
              [{c.caseNumber}] {c.title}
            </option>
          ))}
        </select>

        <select
          className="select"
          value={sectionFilter}
          onChange={(e) => setSectionFilter(e.target.value as 'all' | LedgerSection)}
          aria-label="장부 구분 필터"
        >
          <option value="all">전체 장부구분</option>
          {(Object.keys(LEDGER_SECTION_LABELS) as LedgerSection[]).map((k) => (
            <option key={k} value={k}>
              {LEDGER_SECTION_LABELS[k]}
            </option>
          ))}
        </select>

        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 600 }}>
          <input
            type="checkbox"
            checked={onlyWarnings}
            onChange={(e) => setOnlyWarnings(e.target.checked)}
          />
          세무 검토 필요 건만
        </label>

        <div style={{ marginLeft: 'auto', display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {onOpenStatementImport && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              style={{ borderColor: '#0284C7', color: '#0369A1', background: '#F0F9FF' }}
              onClick={onOpenStatementImport}
            >
              <Upload size={15} />
              은행·카드 내역 업로드
            </button>
          )}
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            style={{ borderColor: '#16A34A', color: '#15803D' }}
            onClick={() => onOpenCapture('income')}
          >
            <ArrowDownLeft size={15} />
            수입 기장
          </button>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => onOpenCapture('expense')}
          >
            <ArrowUpRight size={15} />
            지출 기장 · 촬영
          </button>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="empty-state">
          <h3>조회된 장부 내역이 없습니다</h3>
          <p>
            은행·카드 거래내역(.xlsx/.csv)을 한 번에 올려 자동 기장하거나, 영수증·고지서를 촬영해 장부에 기록해 보세요.
          </p>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
            {onOpenStatementImport && (
              <button
                type="button"
                className="btn btn-secondary"
                style={{ borderColor: '#0284C7', color: '#0369A1', background: '#F0F9FF' }}
                onClick={onOpenStatementImport}
              >
                <Upload size={16} />
                은행·카드 내역 파일 자동기장
              </button>
            )}
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => onOpenCapture('expense')}
            >
              <ArrowUpRight size={16} />
              지출 기장 · 촬영하기
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              style={{ borderColor: '#16A34A', color: '#15803D' }}
              onClick={() => onOpenCapture('income')}
            >
              <ArrowDownLeft size={16} />
              수입 기장하기
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* Desktop Table View */}
          <div className="table-wrap ledger-desktop-table">
            <table className="ledger-table">
              <thead>
                <tr>
                  <th>증빙번호</th>
                  <th>날짜</th>
                  <th>물건 / 세부항목</th>
                  <th>거래내용(적요) · 거래처</th>
                  <th>증빙 · 성격</th>
                  <th className="num-col">수입</th>
                  <th className="num-col">비용</th>
                  <th className="num-col">고정자산(원가)</th>
                  <th>관리</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((entry) => {
                  const c = caseMap.get(entry.caseId);
                  const docItem = entry.documentId ? docMap.get(entry.documentId) : undefined;
                  return (
                    <tr key={entry.id}>
                      <td>
                        <strong className="tabular">{entry.evidenceCode}</strong>
                      </td>
                      <td className="tabular">{entry.transactionDate}</td>
                      <td>
                        <div style={{ fontSize: 12, fontWeight: 600 }}>{c?.title || c?.caseNumber || '-'}</div>
                        <span
                          className={`tag ${
                            entry.ledgerSection === 'income'
                              ? 'tag-green'
                              : entry.ledgerSection === 'fixed_asset'
                                ? 'tag-blue'
                                : 'tag-neutral'
                          }`}
                          style={{ marginTop: 3 }}
                        >
                          {entry.auctionCategory}
                        </span>
                      </td>
                      <td>
                        <div style={{ fontWeight: 600 }}>{entry.description}</div>
                        <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                          {entry.counterpartyName || '거래처 미입력'}
                          {entry.counterpartyBizNo ? ` (${entry.counterpartyBizNo})` : ''}
                        </div>
                        {entry.warningFlags.length > 0 && (
                          <div style={{ marginTop: 4, display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                            {entry.warningFlags.map((w) => (
                              <span key={w} className="tag tag-amber">
                                <AlertTriangle size={11} />
                                {w}
                              </span>
                            ))}
                          </div>
                        )}
                      </td>
                      <td>
                        <div style={{ fontSize: 12.5, fontWeight: 500 }}>
                          {EVIDENCE_TYPE_LABELS[entry.evidenceType]}
                        </div>
                        <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                          {EXPENDITURE_NATURE_LABELS[entry.expenditureNature]}
                        </div>
                        {entry.isVatDeductible && (
                          <span className="tag tag-green" style={{ marginTop: 3 }}>
                            부가세 공제
                          </span>
                        )}
                      </td>
                      <td className="num-col">
                        {entry.ledgerSection === 'income' ? (
                          <strong style={{ color: 'var(--success-text)' }}>{formatKRW(entry.totalAmount)}</strong>
                        ) : (
                          '-'
                        )}
                      </td>
                      <td className="num-col">
                        {entry.ledgerSection === 'expense' ? <strong>{formatKRW(entry.totalAmount)}</strong> : '-'}
                      </td>
                      <td className="num-col">
                        {entry.ledgerSection === 'fixed_asset' ? (
                          <strong style={{ color: 'var(--secondary-text)' }}>{formatKRW(entry.totalAmount)}</strong>
                        ) : (
                          '-'
                        )}
                      </td>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                          <button
                            type="button"
                            className={`btn btn-sm ${entry.isVerified ? 'btn-ghost' : 'btn-secondary'}`}
                            onClick={() => onToggleVerified(entry)}
                            title={entry.isVerified ? '검수 완료됨' : '검수 완료 표시'}
                            aria-label={entry.isVerified ? '검수 완료 해제' : '검수 완료 표시'}
                          >
                            <CheckCircle2
                              size={15}
                              color={entry.isVerified ? 'var(--success)' : 'var(--text-muted)'}
                            />
                          </button>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() => onEditEntry(entry)}
                            title="항목 수정"
                            aria-label="항목 수정"
                          >
                            <Edit3 size={14} />
                          </button>
                          {(docItem?.blobId || docItem?.driveFileId) && (
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              onClick={() => onPreviewDocument(docItem)}
                              title="영수증 사진 보기"
                              aria-label="영수증 사진 보기"
                            >
                              <Eye size={15} />
                            </button>
                          )}
                          {entry.driveWebUrl && (
                            <a
                              href={entry.driveWebUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="btn btn-ghost btn-sm"
                              title="Google Drive 원본 열기"
                              aria-label="Google Drive 원본 열기"
                            >
                              <ExternalLink size={14} />
                            </a>
                          )}
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() => onDeleteEntry(entry.id)}
                            title="항목 삭제"
                            aria-label="항목 삭제"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile Card List View (<= 768px) */}
          <div className="ledger-mobile-list">
            {filtered.map((entry) => {
              const c = caseMap.get(entry.caseId);
              const docItem = entry.documentId ? docMap.get(entry.documentId) : undefined;
              const isInc = entry.ledgerSection === 'income';
              const isAst = entry.ledgerSection === 'fixed_asset';
              return (
                <article key={`m_${entry.id}`} className="ledger-mobile-card">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }} className="tabular">
                        {entry.transactionDate} · {entry.evidenceCode}
                      </div>
                      <div style={{ fontWeight: 700, fontSize: 14.5, marginTop: 2 }}>{entry.description}</div>
                      <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginTop: 2 }}>
                        {c?.title || c?.caseNumber || '-'} · {entry.counterpartyName || '거래처 미입력'}
                      </div>
                    </div>
                    <div style={{ textAlign: 'right', flexShrink: 0 }}>
                      <div
                        className="tabular"
                        style={{
                          fontWeight: 800,
                          fontSize: 15,
                          color: isInc ? 'var(--success-text)' : isAst ? 'var(--secondary-text)' : 'var(--text-primary)',
                        }}
                      >
                        {isInc ? '+' : '-'}
                        {formatKRW(entry.totalAmount)}
                      </div>
                      <span
                        className={`tag ${isInc ? 'tag-green' : isAst ? 'tag-blue' : 'tag-neutral'}`}
                        style={{ marginTop: 4 }}
                      >
                        {entry.auctionCategory}
                      </span>
                    </div>
                  </div>

                  {entry.warningFlags.length > 0 && (
                    <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                      {entry.warningFlags.map((w) => (
                        <span key={w} className="tag tag-amber" style={{ whiteSpace: 'normal' }}>
                          <AlertTriangle size={11} style={{ flexShrink: 0 }} />
                          {w}
                        </span>
                      ))}
                    </div>
                  )}

                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      paddingTop: 8,
                      borderTop: '1px solid var(--border-hairline)',
                      gap: 6,
                    }}
                  >
                    <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                      {EVIDENCE_TYPE_LABELS[entry.evidenceType]}
                      {entry.isVatDeductible ? ' · 부가세공제' : ''}
                    </span>
                    <div style={{ display: 'flex', gap: 4 }}>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        style={{ padding: '4px 8px' }}
                        onClick={() => onEditEntry(entry)}
                        aria-label="항목 수정"
                      >
                        <Edit3 size={14} /> 수정
                      </button>
                      {(docItem?.blobId || docItem?.driveFileId) && (
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          style={{ padding: '4px 8px' }}
                          onClick={() => onPreviewDocument(docItem)}
                          aria-label="영수증 보기"
                        >
                          <Eye size={14} /> 증빙
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        style={{ padding: '4px 8px' }}
                        onClick={() => onDeleteEntry(entry.id)}
                        aria-label="항목 삭제"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </>
      )}

      <p style={{ marginTop: 14, fontSize: 12, color: 'var(--text-muted)' }}>
        ※ 본 장부는 사용자 기장 및 증빙 인식을 바탕으로 작성된 세무 신고 보조 자료이며, 복식부기 대상(일반과세자 8,000만 원 이상·임대업 7,500만 원·매매업 3억 원·법인)은 [직접 세무신고] 탭에서 표준 재무제표를 확인하실 수 있습니다.
      </p>
    </div>
  );
};
