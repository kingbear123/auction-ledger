import React, { useState } from 'react';
import {
  ArrowDownLeft,
  ArrowLeft,
  ArrowUpRight,
  CalendarClock,
  Camera,
  CheckSquare,
  Edit3,
  ExternalLink,
  Eye,
  FilePlus2,
  FileText,
  Receipt,
  Square,
  Trash2,
} from 'lucide-react';
import type { AuctionCase, AuctionDocument, LedgerEntry } from '../types/domain';
import {
  ASSET_TYPE_LABELS,
  calculateBalanceDDay,
  calculateBidRatio,
  CASE_STATUS_LABELS,
  DOC_CATEGORY_LABELS,
  EVIDENCE_TYPE_LABELS,
  formatKRW,
  getCaseSaleType,
  LEDGER_SECTION_LABELS,
  SALE_TYPE_LABELS,
  TAX_TYPE_LABELS,
  type TransactionFlow,
} from '../lib/taxBookkeepingEngine';

interface CaseDetailViewProps {
  auctionCase: AuctionCase;
  documents: AuctionDocument[];
  entries: LedgerEntry[];
  onBack: () => void;
  onEditCase: (c: AuctionCase) => void;
  onDeleteCase: (c: AuctionCase) => void;
  onToggleChecklist: (c: AuctionCase, itemId: string) => void;
  onOpenCapture: (caseId: string, flow?: TransactionFlow) => void;
  onEditEntry: (entry: LedgerEntry) => void;
  onQuickPostAcquisition: (c: AuctionCase) => Promise<void>;
  onPreviewDocument: (docItem: AuctionDocument) => void;
  onDeleteDocument: (docItem: AuctionDocument) => void;
  onDeleteEntry: (entryId: string) => void;
}

export const CaseDetailView: React.FC<CaseDetailViewProps> = ({
  auctionCase,
  documents,
  entries,
  onBack,
  onEditCase,
  onDeleteCase,
  onToggleChecklist,
  onOpenCapture,
  onEditEntry,
  onQuickPostAcquisition,
  onPreviewDocument,
  onDeleteDocument,
  onDeleteEntry,
}) => {
  const [tab, setTab] = useState<'ledger' | 'docs' | 'checklist'>('ledger');
  const [postingBid, setPostingBid] = useState(false);

  const saleType = getCaseSaleType(auctionCase);
  const isGeneralSale = saleType === 'general_sale';

  const totalCapital = entries
    .filter((e) => e.ledgerSection === 'fixed_asset')
    .reduce((sum, e) => sum + e.totalAmount, 0);
  const totalExpense = entries
    .filter((e) => e.ledgerSection === 'expense')
    .reduce((sum, e) => sum + e.totalAmount, 0);
  const totalIncome = entries
    .filter((e) => e.ledgerSection === 'income')
    .reduce((sum, e) => sum + e.totalAmount, 0);
  const completedSteps = auctionCase.checklist.filter((i) => i.done).length;

  const dDay = calculateBalanceDDay(auctionCase.balanceDueDate, auctionCase.status);
  const bidRatio = calculateBidRatio(auctionCase.winningBidAmount, auctionCase.metadata.appraisalAmount);
  const remainingBalance = Math.max(0, auctionCase.winningBidAmount - (auctionCase.depositAmount || 0));
  const hasBidLedgerEntry = entries.some((e) => e.auctionCategory === '낙찰가/잔금');

  const handleQuickPost = async () => {
    setPostingBid(true);
    try {
      await onQuickPostAcquisition(auctionCase);
    } finally {
      setPostingBid(false);
    }
  };

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, marginBottom: 16 }}>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onBack}>
          <ArrowLeft size={16} />
          물건 목록으로
        </button>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => onOpenCapture(auctionCase.id, 'expense')}
          >
            <ArrowUpRight size={15} />
            지출 기장 · 촬영
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            style={{ borderColor: '#16A34A', color: '#15803D' }}
            onClick={() => onOpenCapture(auctionCase.id, 'income')}
          >
            <ArrowDownLeft size={15} />
            수입 기장
          </button>
          {auctionCase.winningBidAmount > 0 && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={postingBid}
              onClick={handleQuickPost}
            >
              <FilePlus2 size={15} />
              {postingBid
                ? '기장 중...'
                : isGeneralSale
                  ? hasBidLedgerEntry
                    ? '매매가·잔금 추가 기장'
                    : '매매가·잔금 원클릭 기장'
                  : hasBidLedgerEntry
                    ? '낙찰가·잔금 추가 기장'
                    : '낙찰가·잔금 원클릭 기장'}
            </button>
          )}
          <button type="button" className="btn btn-neutral btn-sm" onClick={() => onEditCase(auctionCase)}>
            <Edit3 size={15} />
            기본정보 수정
          </button>
          <button type="button" className="btn btn-danger btn-sm" onClick={() => onDeleteCase(auctionCase)}>
            <Trash2 size={15} />
            삭제
          </button>
        </div>
      </div>

      <div className="card" style={{ marginBottom: 18 }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 6 }}>
              <span
                className={`tag ${
                  saleType === 'general_sale'
                    ? 'tag-green'
                    : saleType === 'public_sale'
                      ? 'tag-yellow'
                      : 'tag-cyan'
                }`}
              >
                {SALE_TYPE_LABELS[saleType]}
              </span>
              <span className="tag tag-blue">{ASSET_TYPE_LABELS[auctionCase.assetType]}</span>
              <span className="tag tag-green">{CASE_STATUS_LABELS[auctionCase.status]}</span>
              {dDay && (
                <span
                  className={`tag ${
                    dDay.severity === 'urgent'
                      ? 'tag-danger'
                      : dDay.severity === 'soon'
                        ? 'tag-amber'
                        : 'tag-cyan'
                  }`}
                >
                  <CalendarClock size={12} />
                  {dDay.label}
                </span>
              )}
              {bidRatio !== null && (
                <span className="tag tag-neutral">
                  {isGeneralSale ? `시세 대비 ${bidRatio}%` : `낙찰가율 ${bidRatio}%`}
                </span>
              )}
              <span className="tag tag-neutral">부가세 {TAX_TYPE_LABELS[auctionCase.taxType]}</span>
              <span className="case-number">
                {auctionCase.caseNumber}
                {auctionCase.courtName ? ` · ${auctionCase.courtName}` : ''}
              </span>
            </div>
            <h2 style={{ margin: '0 0 8px', fontSize: 21 }}>{auctionCase.title}</h2>
            <div style={{ fontSize: 13.5, color: 'var(--text-secondary)', display: 'flex', gap: 16, flexWrap: 'wrap' }}>
              {auctionCase.metadata.appraisalAmount ? (
                <span>
                  {isGeneralSale ? '시세:' : '감정가:'}{' '}
                  <strong className="tabular">{formatKRW(auctionCase.metadata.appraisalAmount)}</strong>
                </span>
              ) : null}
              <span>
                {isGeneralSale ? '매매가:' : '낙찰가:'}{' '}
                <strong className="tabular">{formatKRW(auctionCase.winningBidAmount)}</strong>
              </span>
              {auctionCase.depositAmount > 0 && (
                <span>
                  {isGeneralSale ? '계약금:' : '보증금:'}{' '}
                  <strong className="tabular">{formatKRW(auctionCase.depositAmount)}</strong> (잔금{' '}
                  <strong className="tabular">{formatKRW(remainingBalance)}</strong>)
                </span>
              )}
              {auctionCase.bidDate && (
                <span>
                  {isGeneralSale ? '계약일:' : '낙찰일:'} <span className="tabular">{auctionCase.bidDate}</span>
                </span>
              )}
              {auctionCase.balanceDueDate && (
                <span>
                  {isGeneralSale ? '잔금일:' : '잔금기한:'}{' '}
                  <strong className="tabular">{auctionCase.balanceDueDate}</strong>
                </span>
              )}
              {auctionCase.metadata.address && <span>소재지: {auctionCase.metadata.address}</span>}
              {auctionCase.metadata.exclusiveAreaSqm && <span>전용 {auctionCase.metadata.exclusiveAreaSqm}㎡</span>}
              {auctionCase.metadata.plateNumber && <span>차량번호: {auctionCase.metadata.plateNumber}</span>}
            </div>
          </div>
        </div>
      </div>

      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-label">기장 취득원가·자본적지출</div>
          <div className="kpi-value tabular">{formatKRW(totalCapital)}</div>
          <div className="kpi-sub">취득가·취득세·법무사·자본적 수리</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">기장 당기비용</div>
          <div className="kpi-value tabular">{formatKRW(totalExpense)}</div>
          <div className="kpi-sub">이자·관리비·수선비·중개보수</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">기장 수입(매출)</div>
          <div className="kpi-value tabular" style={{ color: 'var(--success-text)' }}>
            {formatKRW(totalIncome)}
          </div>
          <div className="kpi-sub">매도대금·월세·보증금·배당금 등</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">보관 서류 / 진행률</div>
          <div className="kpi-value tabular">
            {documents.length}건 · {completedSteps}/{auctionCase.checklist.length}
          </div>
          <div className="kpi-sub">증빙 사진 및 단계 체크</div>
        </div>
      </div>

      <div className="tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'ledger'}
          className={`tab-btn ${tab === 'ledger' ? 'active' : ''}`}
          onClick={() => setTab('ledger')}
        >
          <Receipt size={15} style={{ verticalAlign: -2, marginRight: 6 }} />
          사건별 간편장부 ({entries.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'docs'}
          className={`tab-btn ${tab === 'docs' ? 'active' : ''}`}
          onClick={() => setTab('docs')}
        >
          <FileText size={15} style={{ verticalAlign: -2, marginRight: 6 }} />
          보관 서류함 ({documents.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'checklist'}
          className={`tab-btn ${tab === 'checklist' ? 'active' : ''}`}
          onClick={() => setTab('checklist')}
        >
          <CheckSquare size={15} style={{ verticalAlign: -2, marginRight: 6 }} />
          진행 체크리스트 ({completedSteps}/{auctionCase.checklist.length})
        </button>
      </div>

      {tab === 'ledger' && (
        entries.length === 0 ? (
          <div className="empty-state">
            <h3>아직 기장된 비용·수입 내역이 없습니다</h3>
            <p>지출 영수증을 촬영하거나 수입·지출을 직접 입력해 세무 장부에 기장해 보세요.</p>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => onOpenCapture(auctionCase.id, 'expense')}
              >
                <ArrowUpRight size={16} />
                지출 기장 · 촬영
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                style={{ borderColor: '#16A34A', color: '#15803D' }}
                onClick={() => onOpenCapture(auctionCase.id, 'income')}
              >
                <ArrowDownLeft size={16} />
                수입 기장
              </button>
            </div>
          </div>
        ) : (
          <div className="table-wrap">
            <table className="ledger-table">
              <thead>
                <tr>
                  <th>증빙번호</th>
                  <th>일자</th>
                  <th>장부구분</th>
                  <th>항목 / 적요</th>
                  <th>거래처</th>
                  <th>증빙유형</th>
                  <th className="num-col">합계금액</th>
                  <th>관리</th>
                </tr>
              </thead>
              <tbody>
                {entries.map((entry) => (
                  <tr key={entry.id}>
                    <td>
                      <strong className="tabular">{entry.evidenceCode}</strong>
                    </td>
                    <td className="tabular">{entry.transactionDate}</td>
                    <td>
                      <span
                        className={`tag ${
                          entry.ledgerSection === 'income'
                            ? 'tag-green'
                            : entry.ledgerSection === 'fixed_asset'
                              ? 'tag-blue'
                              : 'tag-neutral'
                        }`}
                      >
                        {LEDGER_SECTION_LABELS[entry.ledgerSection]}
                      </span>
                    </td>
                    <td>
                      <div style={{ fontWeight: 600 }}>{entry.auctionCategory}</div>
                      <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{entry.description}</div>
                      {entry.warningFlags.length > 0 && (
                        <div style={{ marginTop: 4, display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                          {entry.warningFlags.map((w) => (
                            <span key={w} className="tag tag-amber">
                              {w}
                            </span>
                          ))}
                        </div>
                      )}
                    </td>
                    <td>{entry.counterpartyName || '-'}</td>
                    <td>{EVIDENCE_TYPE_LABELS[entry.evidenceType]}</td>
                    <td className="num-col">
                      <strong
                        style={entry.ledgerSection === 'income' ? { color: 'var(--success-text)' } : undefined}
                      >
                        {formatKRW(entry.totalAmount)}
                      </strong>
                      {entry.vatAmount > 0 && (
                        <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                          부가세 {formatKRW(entry.vatAmount)}
                        </div>
                      )}
                    </td>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => onEditEntry(entry)}
                          title="수정"
                        >
                          <Edit3 size={14} />
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => onDeleteEntry(entry.id)}
                          title="삭제"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      )}

      {tab === 'docs' && (
        documents.length === 0 ? (
          <div className="empty-state">
            <h3>보관된 서류 사진이 없습니다</h3>
            <p>매각허가결정문, 취득세 고지서, 영수증을 촬영해 사건별 서류함과 Google Drive에 정리하세요.</p>
            <button type="button" className="btn btn-primary" onClick={() => onOpenCapture(auctionCase.id)}>
              <Camera size={16} />
              서류 촬영하기
            </button>
          </div>
        ) : (
          <div className="doc-grid">
            {documents.map((d) => (
              <div key={d.id} className="doc-card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span className="tag tag-neutral">{DOC_CATEGORY_LABELS[d.docCategory]}</span>
                  <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                    {d.createdAt.slice(0, 10)}
                  </span>
                </div>
                <div style={{ fontWeight: 600, fontSize: 14, wordBreak: 'break-all' }}>
                  {d.originalFilename}
                </div>
                {d.ocrSummary && (
                  <div style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.4 }}>
                    {d.ocrSummary.slice(0, 90)}
                  </div>
                )}
                <div style={{ display: 'flex', gap: 6, marginTop: 'auto', paddingTop: 8 }}>
                  {(d.blobId || d.driveFileId) && (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => onPreviewDocument(d)}
                    >
                      <Eye size={14} />
                      보기
                    </button>
                  )}
                  {d.driveWebUrl && (
                    <a
                      href={d.driveWebUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn btn-secondary btn-sm"
                    >
                      <ExternalLink size={14} />
                      Drive
                    </a>
                  )}
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    style={{ marginLeft: 'auto' }}
                    onClick={() => onDeleteDocument(d)}
                    title="서류 삭제"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )
      )}

      {tab === 'checklist' && (
        <div className="card">
          <div className="card-header">
            <div>
              <h3 className="card-title">낙찰 후 단계별 진행 체크리스트</h3>
              <p className="card-subtitle">항목을 클릭하여 완료 상태를 기록하세요.</p>
            </div>
          </div>
          <div className="checklist">
            {auctionCase.checklist.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`checklist-item ${item.done ? 'done' : ''}`}
                onClick={() => onToggleChecklist(auctionCase, item.id)}
              >
                {item.done ? (
                  <CheckSquare size={18} color="var(--accent-primary)" />
                ) : (
                  <Square size={18} color="var(--text-muted)" />
                )}
                <span>{item.label}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
