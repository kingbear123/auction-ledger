import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  ExternalLink,
  Eye,
  Search,
  Trash2,
} from 'lucide-react';
import type { AuctionCase, AuctionDocument, LedgerEntry, LedgerSection } from '../types/domain';
import {
  EVIDENCE_TYPE_LABELS,
  EXPENDITURE_NATURE_LABELS,
  formatKRW,
  LEDGER_SECTION_LABELS,
} from '../lib/taxBookkeepingEngine';

interface LedgerViewProps {
  entries: LedgerEntry[];
  cases: AuctionCase[];
  documents: AuctionDocument[];
  onOpenCapture: () => void;
  onToggleVerified: (entry: LedgerEntry) => void;
  onDeleteEntry: (entryId: string) => void;
  onPreviewDocument: (docItem: AuctionDocument) => void;
}

export const LedgerView: React.FC<LedgerViewProps> = ({
  entries,
  cases,
  documents,
  onOpenCapture,
  onToggleVerified,
  onDeleteEntry,
  onPreviewDocument,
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
        const hay = `${e.evidenceCode} ${e.description} ${e.counterpartyName} ${e.auctionCategory} ${caseMap.get(e.caseId)?.caseNumber || ''}`.toLowerCase();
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

  return (
    <div>
      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-label">수입 (매출)</div>
          <div className="kpi-value tabular">{formatKRW(totals.income)}</div>
          <div className="kpi-sub">조회 기간·필터 합계</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">비용 (당기 경비)</div>
          <div className="kpi-value tabular">{formatKRW(totals.expense)}</div>
          <div className="kpi-sub">수선·이자·관리비·수수료</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">고정자산 증감 (취득원가)</div>
          <div className="kpi-value tabular">{formatKRW(totals.fixedAsset)}</div>
          <div className="kpi-sub">낙찰가·취득세·자본적지출</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">부가세 매입공제 대상</div>
          <div className="kpi-value tabular" style={{ color: 'var(--success-text)' }}>
            {formatKRW(totals.deductibleVat)}
          </div>
          <div className="kpi-sub">과세자산 적격증빙 기준</div>
        </div>
      </div>

      <div className="filter-bar">
        <div style={{ position: 'relative', flex: '1 1 220px', maxWidth: 320 }}>
          <Search
            size={15}
            style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }}
          />
          <input
            className="input"
            style={{ width: '100%', paddingLeft: 32 }}
            placeholder="증빙번호, 적요, 거래처, 사건번호 검색"
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
          />
        </div>

        <select className="select" value={caseFilter} onChange={(e) => setCaseFilter(e.target.value)}>
          <option value="all">전체 사건</option>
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
          세무 검토 필요 건만 보기
        </label>

        <button
          type="button"
          className="btn btn-primary btn-sm"
          style={{ marginLeft: 'auto' }}
          onClick={onOpenCapture}
        >
          <Camera size={15} />
          증빙 촬영·기장
        </button>
      </div>

      {filtered.length === 0 ? (
        <div className="empty-state">
          <h3>조회된 간편장부 내역이 없습니다</h3>
          <p>
            현장에서 영수증이나 고지서를 촬영하면 자동으로 거래일자·거래처·금액·세무 분류가 채워져 간편장부에 기장됩니다.
          </p>
          <button type="button" className="btn btn-primary" onClick={onOpenCapture}>
            <Camera size={16} />
            증빙 촬영하고 자동 기장하기
          </button>
        </div>
      ) : (
        <div className="table-wrap">
          <table className="ledger-table">
            <thead>
              <tr>
                <th>증빙번호</th>
                <th>날짜</th>
                <th>사건 / 구분</th>
                <th>거래내용(적요) · 거래처</th>
                <th>증빙 · 성격</th>
                <th className="num-col">수입</th>
                <th className="num-col">비용</th>
                <th className="num-col">고정자산(원가)</th>
                <th>검수 / 원본</th>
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
                      <div style={{ fontSize: 12, fontWeight: 600 }}>{c?.caseNumber || '-'}</div>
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
                        >
                          <CheckCircle2
                            size={15}
                            color={entry.isVerified ? 'var(--success)' : 'var(--text-muted)'}
                          />
                        </button>
                        {docItem?.blobId && (
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() => onPreviewDocument(docItem)}
                            title="영수증 사진 보기"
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
                          >
                            <ExternalLink size={14} />
                          </a>
                        )}
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => onDeleteEntry(entry.id)}
                          title="항목 삭제"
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
      )}

      <p style={{ marginTop: 14, fontSize: 12, color: 'var(--text-muted)' }}>
        ※ 본 간편장부는 자동 인식 및 사용자 검수를 바탕으로 작성된 참고용 초안이며, 최종 세무서 신고 전 세무 전문가의 검토를 권장합니다.
      </p>
    </div>
  );
};
