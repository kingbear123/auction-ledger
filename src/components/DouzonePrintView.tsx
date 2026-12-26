import React, { useMemo, useState } from 'react';
import { FileSpreadsheet, Printer } from 'lucide-react';
import type { UserProfile } from '../types/domain';
import {
  BUSINESS_TYPE_LABELS,
  type BookkeepingObligationAssessment,
  type DoubleEntryPackage,
  type NtsTaxAdjustmentFormsPackage,
  type SelfFilingSummary,
} from '../lib/taxBookkeepingEngine';

export type DouzoneDocKey =
  | 'all'
  | 'filing_cover'
  | 'balance_sheet'
  | 'income_statement'
  | 'cost_statement'
  | 'trial_balance'
  | 'tax_adjustment'
  | 'general_ledger';

interface DouzonePrintViewProps {
  profile: UserProfile | null;
  periodStart: string;
  periodEnd: string;
  obligation: BookkeepingObligationAssessment;
  selfSummary: SelfFilingSummary;
  doubleEntry: DoubleEntryPackage;
  ntsForms: NtsTaxAdjustmentFormsPackage;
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
  busy,
  onDownloadExcel,
}) => {
  const [selectedDoc, setSelectedDoc] = useState<DouzoneDocKey>('all');
  const [selectedLedgerAccount, setSelectedLedgerAccount] = useState<string>('all');

  const isCorporate = profile?.businessType === 'corporate' || profile?.businessType === 'corporate_exempt';
  const companyName = profile?.businessName || '미입력 사업자';
  const ownerName = profile?.ownerName || '미입력';
  const bizRegNo = profile?.bizRegNo || '000-00-00000';
  const periodYear = (periodEnd || periodStart || String(new Date().getFullYear())).slice(0, 4);
  const printDate = new Date().toISOString().slice(0, 10);

  const shouldShow = (key: Exclude<DouzoneDocKey, 'all'>) =>
    selectedDoc === 'all' || selectedDoc === key;

  // Side-by-side rows for authentic Douzone T-Account Balance Sheet (계정식 표준대차대조표)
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
    left.push({ kind: 'major', label: 'Ⅰ. 유 동 자 산', total: cls.currentAssetsTotal });
    left.push({ kind: 'minor', label: '  (1) 당 좌 자 산', total: cls.quickAssetsTotal });
    for (const l of cls.quickAssets) {
      left.push({ kind: 'item', code: l.ntsCode, label: `    ${l.accountName}`, detail: l.endingAmount });
    }
    if (cls.inventoryAssets.length > 0) {
      left.push({ kind: 'minor', label: '  (2) 재 고 자 산', total: cls.inventoryAssetsTotal });
      for (const l of cls.inventoryAssets) {
        left.push({ kind: 'item', code: l.ntsCode, label: `    ${l.accountName}`, detail: l.endingAmount });
      }
    }
    left.push({ kind: 'major', label: 'Ⅱ. 비 유 동 자 산', total: cls.nonCurrentAssetsTotal });
    if (cls.tangibleAssets.length > 0) {
      left.push({ kind: 'minor', label: '  (1) 유 형 자 산', total: cls.nonCurrentAssetsTotal });
      for (const l of cls.tangibleAssets) {
        left.push({ kind: 'item', code: l.ntsCode, label: `    ${l.accountName}`, detail: l.endingAmount });
      }
    } else {
      left.push({ kind: 'item', code: '-', label: '    (보유 비유동자산 없음)', detail: 0 });
    }

    const right: SideRow[] = [];
    right.push({ kind: 'major', label: 'Ⅰ. 유 동 부 채', total: cls.currentLiabilitiesTotal });
    if (cls.currentLiabilities.length > 0) {
      for (const l of cls.currentLiabilities) {
        right.push({ kind: 'item', code: l.ntsCode, label: `    ${l.accountName}`, detail: l.endingAmount });
      }
    } else {
      right.push({ kind: 'item', code: '-', label: '    (기말 유동부채 없음)', detail: 0 });
    }
    right.push({ kind: 'major', label: 'Ⅱ. 비 유 동 부 채', total: cls.nonCurrentLiabilitiesTotal });
    if (cls.nonCurrentLiabilities.length > 0) {
      for (const l of cls.nonCurrentLiabilities) {
        right.push({ kind: 'item', code: l.ntsCode, label: `    ${l.accountName}`, detail: l.endingAmount });
      }
    } else {
      right.push({ kind: 'item', code: '-', label: '    (기말 비유동부채 없음)', detail: 0 });
    }
    right.push({
      kind: 'subtotal',
      code: '130',
      label: '부 채 총 계',
      total: doubleEntry.balanceSheet.totalEndingLiabilities,
    });
    right.push({ kind: 'major', label: 'Ⅲ. 자 본', total: cls.equityTotal });
    for (const l of cls.equityItems) {
      right.push({ kind: 'item', code: l.ntsCode, label: `    ${l.accountName}`, detail: l.endingAmount });
    }
    right.push({
      kind: 'subtotal',
      code: '150',
      label: '자 본 총 계',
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
  }, [doubleEntry.balanceSheet]);

  const filteredLedgerGroups = useMemo(() => {
    if (selectedLedgerAccount === 'all') return doubleEntry.generalLedgerByAccount;
    return doubleEntry.generalLedgerByAccount.filter((g) => g.accountCode === selectedLedgerAccount);
  }, [doubleEntry.generalLedgerByAccount, selectedLedgerAccount]);

  const localIncomeTaxEstimate = Math.round(ntsForms.section64.finalEstimatedTax * 0.1);
  const totalTaxWithLocal = ntsForms.section64.finalEstimatedTax + localIncomeTaxEstimate;

  const docTabs: { id: DouzoneDocKey; label: string }[] = [
    { id: 'all', label: '전체 제출서류 일괄 (6종)' },
    { id: 'filing_cover', label: isCorporate ? '1. 법인세 신고서 요약' : '1. 종소세 신고서(별지40호)' },
    { id: 'balance_sheet', label: '2. 표준대차대조표(T자형)' },
    { id: 'income_statement', label: '3. 표준손익계산서' },
    { id: 'cost_statement', label: '4. 표준원가명세서' },
    { id: 'trial_balance', label: '5. 합계잔액시산표' },
    { id: 'tax_adjustment', label: '6. 세무조정(별지47·52호)' },
    { id: 'general_ledger', label: '7. 계정별원장' },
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
            <h3 className="card-title">더존 Smart A 스타일 — 세무서 제출용 공식 신고서류 출력</h3>
            <p className="card-subtitle">
              세무서 제출 및 홈택스 첨부용 법정 서식(<strong>표준대차대조표 · 표준손익계산서 · 표준원가명세서 · 합계잔액시산표 · 별지 47/52호 · 신고서 요약 · 계정별원장</strong>)을 A4 인쇄/PDF 및 서식 엑셀로 출력합니다.
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => window.print()}
            >
              <Printer size={15} />
              {selectedDoc === 'all' ? '세무서 제출서류 전체 A4 인쇄 / PDF' : '선택 서식 A4 인쇄 / PDF'}
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={busy}
              onClick={onDownloadExcel}
            >
              <FileSpreadsheet size={15} />
              더존 양식 엑셀(.xlsx) 일괄 저장
            </button>
          </div>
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
            <strong>PDF 저장 안내:</strong> 위 <strong>[A4 인쇄 / PDF]</strong> 버튼을 누른 뒤 인쇄 대상에서 <strong>&ldquo;PDF로 저장&rdquo;</strong>, 옵션에서 <strong>&ldquo;배경 그래픽&rdquo;</strong>을 켜면 더존 회계프로그램과 동일한 A4 공식 서식 PDF가 페이지별로 깔끔하게 저장됩니다.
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

            <div className="dz-section-title">4. 법정 첨부서류 편철 목록</div>
            <div className="dz-checklist-grid">
              <span>☑ 표준대차대조표 (표준재무상태표)</span>
              <span>☑ 표준손익계산서</span>
              <span>☑ 표준원가명세서 (부동산 취득·공사원가)</span>
              <span>☑ 합계잔액시산표</span>
              <span>☑ 소득금액조정합계표 (별지 제47호)</span>
              <span>☑ 조정후 총수입금액 명세서 (별지 제52호)</span>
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
      {/* 2. 표준대차대조표 (계정식 좌우 2단 T자형 · 더존 Smart A 정통 양식)     */}
      {/* ===================================================================== */}
      {shouldShow('balance_sheet') && (
        <section className="dz-sheet-scroll">
          <article className="dz-sheet dz-page-break">
            {renderDocHeader({
              formBadge: isCorporate
                ? '[법인세법 시행규칙 별지 제3호의2서식(1)]'
                : '[소득세법 시행규칙 별지 제40호서식 부표 · 표준대차대조표]',
              title: '표 준 대 차 대 조 표 (표 준 재 무 상 태 표)',
              periodLine: `${fmtDateKorean(periodEnd)} 현재 (계정식 · 자산 = 부채 + 자본)`,
              showApprovalBox: true,
            })}

            <table className="dz-table dz-t-bs">
              <thead>
                <tr>
                  <th colSpan={4} style={{ width: '50%' }}>자 산 (차 변)</th>
                  <th colSpan={4} style={{ width: '50%' }}>부 채 및 자 본 (대 변)</th>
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

                {/* Grand Total Row with Double Underline */}
                <tr className="dz-totalrow">
                  <td className="dz-center tabular">090</td>
                  <td className="dz-bold">자 산 총 계</td>
                  <td />
                  <td className="dz-num tabular dz-bold dz-double-underline">
                    {fmtNum(doubleEntry.balanceSheet.totalEndingAssets)}
                  </td>
                  <td className="dz-center tabular dz-mid-border">155</td>
                  <td className="dz-bold">부 채 와 자 본 총 계</td>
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
              ※ 기초 자산총계 {fmtNum(doubleEntry.balanceSheet.totalOpeningAssets)}원 · 기초 부채총계{' '}
              {fmtNum(doubleEntry.balanceSheet.totalOpeningLiabilities)}원 · 기초 자본총계{' '}
              {fmtNum(doubleEntry.balanceSheet.totalOpeningEquity)}원 | 대차 검증:{' '}
              <strong>{doubleEntry.balanceSheet.isEndingBsBalanced ? '일치 (차액 0원)' : '검토 필요'}</strong>
            </div>
          </article>
        </section>
      )}

      {/* ===================================================================== */}
      {/* 3. 표준손익계산서 (보고식 다단계 · 2열 금액란 · 더존 Smart A 양식)     */}
      {/* ===================================================================== */}
      {shouldShow('income_statement') && (
        <section className="dz-sheet-scroll">
          <article className="dz-sheet dz-page-break">
            {renderDocHeader({
              formBadge: isCorporate
                ? '[법인세법 시행규칙 별지 제3호의2서식(2)]'
                : '[소득세법 시행규칙 별지 제40호서식 부표 · 표준손익계산서]',
              title: '표 준 손 익 계 산 서',
              periodLine: `당기 : ${fmtDateKorean(periodStart)} ~ ${fmtDateKorean(periodEnd)}`,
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
                {/* Ⅰ. 매출액 */}
                <tr className="dz-subrow">
                  <td className="dz-center tabular">01~04</td>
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
                      <td>&nbsp;&nbsp;&nbsp;&nbsp;{l.accountName}</td>
                      <td className="dz-num tabular">{fmtNum(l.amount)}</td>
                      <td />
                    </tr>
                  ))}

                {/* Ⅱ. 매출원가 (기초재고 + 당기매입 - 기말재고 내장) */}
                <tr className="dz-subrow">
                  <td className="dz-center tabular">10</td>
                  <td className="dz-center tabular">451</td>
                  <td className="dz-bold">Ⅱ. 매 출 원 가 (표준원가명세서 연동)</td>
                  <td />
                  <td className="dz-num tabular dz-bold">{fmtNum(doubleEntry.incomeStatement.totalCogs)}</td>
                </tr>
                <tr>
                  <td className="dz-center tabular">10-1</td>
                  <td />
                  <td>&nbsp;&nbsp;&nbsp;&nbsp;1. 기초 상품(판매용부동산) 재고액</td>
                  <td className="dz-num tabular">{fmtNum(doubleEntry.incomeStatement.cogsSchedule.openingInventory)}</td>
                  <td />
                </tr>
                <tr>
                  <td className="dz-center tabular">10-2</td>
                  <td />
                  <td>&nbsp;&nbsp;&nbsp;&nbsp;2. 당기 매입 · 취득 및 공사원가</td>
                  <td className="dz-num tabular">
                    {fmtNum(doubleEntry.incomeStatement.cogsSchedule.currentInventoryAcquisitions)}
                  </td>
                  <td />
                </tr>
                <tr>
                  <td className="dz-center tabular">10-3</td>
                  <td />
                  <td>&nbsp;&nbsp;&nbsp;&nbsp;3. 기말 상품(판매용부동산) 재고액 (-)</td>
                  <td className="dz-num tabular">
                    ({fmtNum(doubleEntry.incomeStatement.cogsSchedule.endingInventory)})
                  </td>
                  <td />
                </tr>

                {/* Ⅲ. 매출총이익 */}
                <tr className="dz-subrow">
                  <td className="dz-center tabular">20</td>
                  <td />
                  <td className="dz-bold">Ⅲ. 매 출 총 이 익 (Ⅰ - Ⅱ)</td>
                  <td />
                  <td className="dz-num tabular dz-bold">{fmtNum(doubleEntry.incomeStatement.grossProfit)}</td>
                </tr>

                {/* Ⅳ. 판매비와관리비 */}
                <tr className="dz-subrow">
                  <td className="dz-center tabular">30~59</td>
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

                {/* Ⅴ. 영업이익 */}
                <tr className="dz-subrow">
                  <td className="dz-center tabular">60</td>
                  <td />
                  <td className="dz-bold">Ⅴ. 영 업 이 익 (Ⅲ - Ⅳ)</td>
                  <td />
                  <td className="dz-num tabular dz-bold">{fmtNum(doubleEntry.incomeStatement.operatingProfit)}</td>
                </tr>

                {/* Ⅵ. 영업외수익 */}
                <tr className="dz-subrow">
                  <td className="dz-center tabular">61~69</td>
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

                {/* Ⅶ. 영업외비용 */}
                <tr className="dz-subrow">
                  <td className="dz-center tabular">71~79</td>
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

                {/* Ⅷ. 당기순이익 */}
                <tr className="dz-totalrow">
                  <td className="dz-center tabular">99</td>
                  <td className="dz-center tabular">375</td>
                  <td className="dz-bold">Ⅷ. 당 기 순 이 익 (Ⅴ + Ⅵ - Ⅶ)</td>
                  <td />
                  <td className="dz-num tabular dz-bold dz-double-underline">
                    {fmtNum(doubleEntry.incomeStatement.netIncome)}
                  </td>
                </tr>
              </tbody>
            </table>
          </article>
        </section>
      )}

      {/* ===================================================================== */}
      {/* 4. 표준원가명세서 (부동산매매 · 취득 · 공사원가명세서)                 */}
      {/* ===================================================================== */}
      {shouldShow('cost_statement') && (
        <section className="dz-sheet-scroll">
          <article className="dz-sheet dz-page-break">
            {renderDocHeader({
              formBadge: '[소득세법 시행규칙 별지 제40호서식 부속 · 표준원가명세서]',
              title: '표 준 원 가 명 세 서 (부동산 매매 · 취득 · 공사원가)',
              periodLine: `당기 : ${fmtDateKorean(periodStart)} ~ ${fmtDateKorean(periodEnd)}`,
              showApprovalBox: true,
            })}

            <table className="dz-table">
              <thead>
                <tr>
                  <th style={{ width: '9%' }}>항목번호</th>
                  <th style={{ width: '43%' }}>원 가 과 목</th>
                  <th style={{ width: '18%' }}>세부 금액 (원)</th>
                  <th style={{ width: '18%' }}>합계 금액 (원)</th>
                  <th style={{ width: '12%' }}>비고</th>
                </tr>
              </thead>
              <tbody>
                <tr className="dz-subrow">
                  <td className="dz-center tabular">Ⅰ</td>
                  <td className="dz-bold">기초 판매용부동산(재고자산) 원가</td>
                  <td />
                  <td className="dz-num tabular dz-bold">{fmtNum(doubleEntry.costStatement.openingInventory)}</td>
                  <td>전기 이월</td>
                </tr>
                <tr className="dz-subrow">
                  <td className="dz-center tabular">Ⅱ</td>
                  <td className="dz-bold">당기 취득 및 상품화(공사) 총원가</td>
                  <td />
                  <td className="dz-num tabular dz-bold">{fmtNum(doubleEntry.costStatement.totalCurrentCost)}</td>
                  <td>당기 발생</td>
                </tr>
                {doubleEntry.costStatement.currentCostLines.map((cl) => (
                  <tr key={`cs_${cl.itemNo}`}>
                    <td className="dz-center tabular">{cl.itemNo}</td>
                    <td>&nbsp;&nbsp;&nbsp;&nbsp;{cl.label}</td>
                    <td className="dz-num tabular">{fmtNum(cl.amount)}</td>
                    <td />
                    <td style={{ fontSize: 11 }}>{cl.note}</td>
                  </tr>
                ))}
                <tr className="dz-subrow">
                  <td className="dz-center tabular">Ⅲ</td>
                  <td className="dz-bold">합 계 (Ⅰ + Ⅱ)</td>
                  <td />
                  <td className="dz-num tabular dz-bold">{fmtNum(doubleEntry.costStatement.totalAvailableCost)}</td>
                  <td>판매가능원가</td>
                </tr>
                <tr>
                  <td className="dz-center tabular">Ⅳ</td>
                  <td className="dz-bold">기말 판매용부동산(재고자산) 원가 (-)</td>
                  <td />
                  <td className="dz-num tabular dz-bold">({fmtNum(doubleEntry.costStatement.endingInventory)})</td>
                  <td>미매도 보유분</td>
                </tr>
                {doubleEntry.costStatement.otherDisposedAssetCost > 0 && (
                  <tr>
                    <td className="dz-center tabular">Ⅳ-2</td>
                    <td>기타 처분 고정자산 원가 (+)</td>
                    <td />
                    <td className="dz-num tabular">{fmtNum(doubleEntry.costStatement.otherDisposedAssetCost)}</td>
                    <td>건물·토지 처분</td>
                  </tr>
                )}
                <tr className="dz-totalrow">
                  <td className="dz-center tabular">Ⅴ</td>
                  <td className="dz-bold">당 기 매 출 원 가 (Ⅲ - Ⅳ · 표준손익계산서 Ⅱ와 일치)</td>
                  <td />
                  <td className="dz-num tabular dz-bold dz-double-underline">
                    {fmtNum(doubleEntry.costStatement.costOfGoodsSold)}
                  </td>
                  <td><strong>손익계산서 연동</strong></td>
                </tr>
              </tbody>
            </table>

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
                          <strong>{pr.isSold ? '매출원가' : '기말재고'}</strong>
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
      )}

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
      {/* 7. 계정별원장 (전기이월 · 일자 · 전표번호 · 적요 · 차변 · 대변 · 잔액)  */}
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
