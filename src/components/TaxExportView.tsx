import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  ExternalLink,
  FileArchive,
  FileSpreadsheet,
  FileText,
  HardDriveUpload,
} from 'lucide-react';
import type { AuctionCase, ExportBatch, LedgerEntry, UserProfile } from '../types/domain';
import { formatKRW } from '../lib/taxBookkeepingEngine';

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
    filteredEntries: LedgerEntry[];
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
  const [periodStart, setPeriodStart] = useState(`${year}-01-01`);
  const [periodEnd, setPeriodEnd] = useState(`${year}-12-31`);
  const [caseIdFilter, setCaseIdFilter] = useState('all');

  const filteredEntries = useMemo(() => {
    return entries.filter((e) => {
      if (caseIdFilter !== 'all' && e.caseId !== caseIdFilter) return false;
      if (periodStart && e.transactionDate < periodStart) return false;
      if (periodEnd && e.transactionDate > periodEnd) return false;
      return true;
    });
  }, [entries, caseIdFilter, periodStart, periodEnd]);

  const diagnostics = useMemo(() => {
    const missingImage = filteredEntries.filter((e) => !e.documentId).length;
    const warningCount = filteredEntries.filter((e) => e.warningFlags.length > 0).length;
    const unverified = filteredEntries.filter((e) => !e.isVerified).length;
    let totalIncome = 0;
    let totalExpense = 0;
    let totalFixedAsset = 0;
    for (const e of filteredEntries) {
      if (e.ledgerSection === 'income') totalIncome += e.totalAmount;
      else if (e.ledgerSection === 'expense') totalExpense += e.totalAmount;
      else totalFixedAsset += e.totalAmount;
    }
    return { missingImage, warningCount, unverified, totalIncome, totalExpense, totalFixedAsset };
  }, [filteredEntries]);

  const setQuarterPreset = (q: 1 | 2 | 3 | 4 | 'all') => {
    if (q === 'all') {
      setPeriodStart(`${year}-01-01`);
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

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">세무사 전달용 패키지 생성 (간편장부 엑셀 + 증빙 합본 PDF)</h2>
            <p className="card-subtitle">
              엑셀 간편장부의 증빙번호(EV-ID)와 증빙 PDF 목차·페이지 순서가 1:1로 자동 매칭되어 세무사가 즉시 대조할 수 있습니다.
            </p>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 16 }}>
          <button
            type="button"
            className={`chip-btn ${periodStart === `${year}-01-01` && periodEnd === `${year}-12-31` ? 'selected' : ''}`}
            onClick={() => setQuarterPreset('all')}
          >
            {year}년 전체
          </button>
          <button
            type="button"
            className={`chip-btn ${periodStart === `${year}-01-01` && periodEnd === `${year}-03-31` ? 'selected' : ''}`}
            onClick={() => setQuarterPreset(1)}
          >
            1분기 (1~3월)
          </button>
          <button
            type="button"
            className={`chip-btn ${periodStart === `${year}-04-01` && periodEnd === `${year}-06-30` ? 'selected' : ''}`}
            onClick={() => setQuarterPreset(2)}
          >
            2분기 (4~6월)
          </button>
          <button
            type="button"
            className={`chip-btn ${periodStart === `${year}-07-01` && periodEnd === `${year}-09-30` ? 'selected' : ''}`}
            onClick={() => setQuarterPreset(3)}
          >
            3분기 (7~9월)
          </button>
          <button
            type="button"
            className={`chip-btn ${periodStart === `${year}-10-01` && periodEnd === `${year}-12-31` ? 'selected' : ''}`}
            onClick={() => setQuarterPreset(4)}
          >
            4분기 (10~12월)
          </button>
        </div>

        <div className="form-grid" style={{ marginBottom: 18 }}>
          <div className="form-field">
            <label className="form-label" htmlFor="exp-start">
              시작일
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
              종료일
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
              대상 경매 사건
            </label>
            <select
              id="exp-case"
              className="select"
              value={caseIdFilter}
              onChange={(e) => setCaseIdFilter(e.target.value)}
            >
              <option value="all">전체 사건 통합 ({cases.length}건)</option>
              {cases.map((c) => (
                <option key={c.id} value={c.id}>
                  [{c.caseNumber}] {c.title}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Pre-export diagnostic */}
        <div className="kpi-grid" style={{ marginBottom: 16 }}>
          <div className="kpi-card">
            <div className="kpi-label">대상 장부 건수</div>
            <div className="kpi-value tabular">{filteredEntries.length}건</div>
            <div className="kpi-sub">사업자: {profile?.businessName || '설정에서 입력 가능'}</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label">고정자산(취득원가)</div>
            <div className="kpi-value tabular">{formatKRW(diagnostics.totalFixedAsset)}</div>
            <div className="kpi-sub">비용 {formatKRW(diagnostics.totalExpense)}</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label">세무 검토 경고</div>
            <div
              className="kpi-value tabular"
              style={{ color: diagnostics.warningCount > 0 ? 'var(--warning)' : 'var(--success-text)' }}
            >
              {diagnostics.warningCount}건
            </div>
            <div className="kpi-sub">엑셀 4번 시트에 자동 정리</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label">증빙 이미지 미첨부</div>
            <div className="kpi-value tabular">{diagnostics.missingImage}건</div>
            <div className="kpi-sub">미검수 {diagnostics.unverified}건</div>
          </div>
        </div>

        {diagnostics.warningCount > 0 || diagnostics.missingImage > 0 ? (
          <div className="alert alert-warning">
            <AlertTriangle size={17} style={{ flexShrink: 0, marginTop: 2 }} />
            <div>
              사전 점검 결과, <strong>세무 검토 경고 {diagnostics.warningCount}건</strong> 및{' '}
              <strong>사진 미첨부 {diagnostics.missingImage}건</strong>이 있습니다. 그대로 내보내면 엑셀{' '}
              <code>04_세무사_확인요청</code> 시트에 자동 분리되어 세무사님께 전달됩니다.
            </div>
          </div>
        ) : (
          <div className="alert alert-success">
            <CheckCircle2 size={17} style={{ flexShrink: 0, marginTop: 2 }} />
            <div>모든 대상 항목의 증빙과 분류가 깔끔하게 준비되어 있습니다.</div>
          </div>
        )}

        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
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
                filteredEntries,
              })
            }
          >
            <FileArchive size={16} />
            {busy ? '패키지 생성 중...' : '세무사 전달 패키지 일괄 다운로드 (엑셀+PDF ZIP)'}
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
                filteredEntries,
              })
            }
          >
            <FileSpreadsheet size={16} />
            간편장부 엑셀(.xlsx)만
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
                filteredEntries,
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
                filteredEntries,
              })
            }
          >
            <HardDriveUpload size={16} />
            Google Drive에 패키지 저장
          </button>
        </div>
      </div>

      {/* Export Batch History */}
      <div className="card">
        <div className="card-header">
          <div>
            <h3 className="card-title">최근 세무사 전달 패키지 생성 이력</h3>
            <p className="card-subtitle">이전에 생성한 간편장부 엑셀 및 증빙 PDF 내보내기 기록입니다.</p>
          </div>
        </div>

        {batches.length === 0 ? (
          <p style={{ margin: 0, fontSize: 13.5, color: 'var(--text-secondary)' }}>
            아직 생성된 패키지가 없습니다. 위 버튼을 눌러 첫 세무사 전달 패키지를 생성해 보세요.
          </p>
        ) : (
          <div className="table-wrap">
            <table className="ledger-table">
              <thead>
                <tr>
                  <th>생성일시</th>
                  <th>대상 기간</th>
                  <th className="num-col">건수</th>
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
    </div>
  );
};
