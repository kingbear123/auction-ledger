import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  BellRing,
  Building2,
  Calculator,
  CalendarPlus,
  Check,
  CheckCircle2,
  ExternalLink,
  Home,
  Info,
  Landmark,
  Save,
} from 'lucide-react';
import type { AuctionCase, LedgerEntry, UserProfile } from '../types/domain';
import { formatKRW, todayISO } from '../lib/taxBookkeepingEngine';
import {
  buildHeldRealEstatePortfolio,
  buildRealEstateTaxAlerts,
  calculateAcquisitionTax,
  calculateComprehensiveTaxPortfolio,
  calculatePropertyTaxPortfolio,
  evaluateJuneFirstHoldings,
  generateTaxAlertsIcs,
  REAL_ESTATE_TAX_KIND_LABELS,
  type JuneFirstTaxStatus,
  type RealEstateTaxKind,
} from '../lib/realEstateTaxEngine';

interface PropertyTaxViewProps {
  cases: AuctionCase[];
  entries?: LedgerEntry[];
  profile: UserProfile | null;
  onUpdateCaseTaxMeta?: (
    caseId: string,
    patch: {
      officialPrice?: number;
      isRegulatedArea?: boolean;
      zongbuExcluded?: boolean;
      ownershipSharePct?: number;
    }
  ) => Promise<void>;
}

type SubTab = 'alerts' | 'acquisition' | 'property' | 'zongbu';

const REALTY_PRICE_URL = 'https://www.realtyprice.kr/';

function juneFirstTagClass(status: JuneFirstTaxStatus): string {
  switch (status) {
    case 'taxable_holding':
      return 'tag-green';
    case 'taxable_sold_after':
      return 'tag-amber';
    case 'exempt_acquired_after':
      return 'tag-cyan';
    case 'exempt_sold_before':
    default:
      return 'tag-neutral';
  }
}

function parseWonInput(raw: string): number {
  const digits = raw.replace(/[^\d]/g, '');
  return digits ? Number(digits) : 0;
}

export const PropertyTaxView: React.FC<PropertyTaxViewProps> = ({
  cases,
  entries = [],
  profile,
  onUpdateCaseTaxMeta,
}) => {
  const currentYear = new Date().getFullYear();
  const [taxYear, setTaxYear] = useState<number>(currentYear);
  const [subTab, setSubTab] = useState<SubTab>('alerts');
  const isCorporate =
    profile?.businessType === 'corporate' || profile?.businessType === 'corporate_exempt';

  // Local inline overrides for 공시가격 / 합산배제 / 공동명의 지분율 / 6.1 포함 시뮬레이션
  const [officialPriceDrafts, setOfficialPriceDrafts] = useState<Record<string, number>>({});
  const [zongbuExcludedDrafts, setZongbuExcludedDrafts] = useState<Record<string, boolean>>({});
  const [sharePctDrafts, setSharePctDrafts] = useState<Record<string, number>>({});
  const [includeOverrides, setIncludeOverrides] = useState<Record<string, boolean>>({});
  const [savingCaseId, setSavingCaseId] = useState<string | null>(null);
  const [savedCaseId, setSavedCaseId] = useState<string | null>(null);

  // Browser notification state
  const [notifStatus, setNotifStatus] = useState<string>(() =>
    typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'unsupported'
  );
  const [notifFeedback, setNotifFeedback] = useState<string | null>(null);

  // Evaluate ALL real-estate assets against statutory June 1 cutoff date of taxYear
  const evaluatedHoldings = useMemo(
    () =>
      evaluateJuneFirstHoldings(cases, entries, taxYear).map((h) => {
        const draftPrice = officialPriceDrafts[h.caseId];
        const draftExcl = zongbuExcludedDrafts[h.caseId];
        const draftShare = sharePctDrafts[h.caseId];
        return {
          ...h,
          officialPrice: typeof draftPrice === 'number' ? draftPrice : h.officialPrice,
          isEstimatedOfficialPrice:
            typeof draftPrice === 'number' ? false : h.isEstimatedOfficialPrice,
          zongbuExcluded: typeof draftExcl === 'boolean' ? draftExcl : h.zongbuExcluded,
          ownershipSharePct: typeof draftShare === 'number' ? draftShare : h.ownershipSharePct,
        };
      }),
    [cases, entries, taxYear, officialPriceDrafts, zongbuExcludedDrafts, sharePctDrafts]
  );

  // Active taxable portfolio for Property Tax & Comprehensive Tax (June 1 rule + user simulation toggles)
  const holdings = useMemo(
    () =>
      evaluatedHoldings.filter((h) =>
        typeof includeOverrides[h.caseId] === 'boolean'
          ? includeOverrides[h.caseId]
          : h.isTaxableOnJuneFirst
      ),
    [evaluatedHoldings, includeOverrides]
  );

  const excludedHoldings = useMemo(
    () =>
      evaluatedHoldings.filter((h) =>
        !(typeof includeOverrides[h.caseId] === 'boolean'
          ? includeOverrides[h.caseId]
          : h.isTaxableOnJuneFirst)
      ),
    [evaluatedHoldings, includeOverrides]
  );

  const hasSimulationOverrides = Object.keys(includeOverrides).length > 0;

  // Acquisition tax housing count is based on CURRENT non-sold owned housing (not June 1 next year)
  const heldHousingCount = useMemo(
    () => buildHeldRealEstatePortfolio(cases).filter((h) => h.kind === 'housing').length,
    [cases]
  );

  const juneFirstEvalMap = useMemo(
    () => new Map(evaluatedHoldings.map((h) => [h.caseId, h])),
    [evaluatedHoldings]
  );

  // Shared portfolio options for Property Tax & Comprehensive Real Estate Tax
  const [isSingleHouseholdOneHouse, setIsSingleHouseholdOneHouse] = useState<boolean>(
    () => !isCorporate && holdings.filter((h) => h.kind === 'housing').length === 1
  );
  const [includeUrbanAreaTax, setIncludeUrbanAreaTax] = useState<boolean>(true);
  const [ownerAge, setOwnerAge] = useState<number>(45);
  const [holdingYears, setHoldingYears] = useState<number>(3);
  const [housingFairMarketRatio, setHousingFairMarketRatio] = useState<number>(0.6);
  const [extraOwnedHousingCount, setExtraOwnedHousingCount] = useState<number>(0);
  const [extraHousingOfficialPrice, setExtraHousingOfficialPrice] = useState<number>(0);

  // Acquisition Tax Calculator State
  const [acqKind, setAcqKind] = useState<RealEstateTaxKind>('housing');
  const [acqPrice, setAcqPrice] = useState<number>(450_000_000);
  const [acqAreaSqm, setAcqAreaSqm] = useState<number>(84);
  const [acqSharePct, setAcqSharePct] = useState<number>(100);
  const [acqExtraOwnedBefore, setAcqExtraOwnedBefore] = useState<number>(0);
  const [acqUseHeldCount, setAcqUseHeldCount] = useState<boolean>(true);
  const [acqRegulated, setAcqRegulated] = useState<boolean>(false);
  const [acqLowPriceUnder100M, setAcqLowPriceUnder100M] = useState<boolean>(false);
  const [acqFirstTimeRelief, setAcqFirstTimeRelief] = useState<number>(0);
  const [acqDate, setAcqDate] = useState<string>(() => todayISO());

  const ownedHousingBeforeForAcq = (acqUseHeldCount ? heldHousingCount : 0) + acqExtraOwnedBefore;

  const acquisitionResult = useMemo(
    () =>
      calculateAcquisitionTax({
        propertyKind: acqKind,
        acquisitionPrice: acqPrice,
        exclusiveAreaSqm: acqAreaSqm,
        isCorporate,
        ownedHousingCountBefore: ownedHousingBeforeForAcq,
        isRegulatedArea: acqRegulated,
        isLowPriceUnder100M: acqLowPriceUnder100M,
        firstTimeReliefLimit: acqFirstTimeRelief,
        ownershipSharePct: acqSharePct,
        acquisitionDate: acqDate,
      }),
    [
      acqKind,
      acqPrice,
      acqAreaSqm,
      isCorporate,
      ownedHousingBeforeForAcq,
      acqRegulated,
      acqLowPriceUnder100M,
      acqFirstTimeRelief,
      acqSharePct,
      acqDate,
    ]
  );

  const propertyTaxSummary = useMemo(
    () =>
      calculatePropertyTaxPortfolio(holdings, {
        isCorporate,
        isSingleHouseholdOneHouse,
        includeUrbanAreaTax,
      }),
    [holdings, isCorporate, isSingleHouseholdOneHouse, includeUrbanAreaTax]
  );

  const zongbuSummary = useMemo(
    () =>
      calculateComprehensiveTaxPortfolio(holdings, {
        isCorporate,
        isSingleHouseholdOneHouse,
        ownerAge,
        holdingYears,
        housingFairMarketRatio,
        extraOwnedHousingCount,
        extraHousingOfficialPrice,
      }),
    [
      holdings,
      isCorporate,
      isSingleHouseholdOneHouse,
      ownerAge,
      holdingYears,
      housingFairMarketRatio,
      extraOwnedHousingCount,
      extraHousingOfficialPrice,
    ]
  );

  const today = useMemo(() => todayISO(), []);
  const alerts = useMemo(
    () =>
      buildRealEstateTaxAlerts({
        holdings,
        cases,
        profile,
        propertyTax: propertyTaxSummary,
        zongbu: zongbuSummary,
        todayISO: today,
      }),
    [holdings, cases, profile, propertyTaxSummary, zongbuSummary, today]
  );

  const urgentAlertCount = useMemo(
    () => alerts.filter((a) => a.urgency === 'urgent' || a.urgency === 'upcoming').length,
    [alerts]
  );

  const handleSaveHoldingMeta = async (caseId: string) => {
    if (!onUpdateCaseTaxMeta) return;
    const h = evaluatedHoldings.find((item) => item.caseId === caseId);
    if (!h) return;
    setSavingCaseId(caseId);
    try {
      await onUpdateCaseTaxMeta(caseId, {
        officialPrice: h.officialPrice,
        zongbuExcluded: h.zongbuExcluded,
        ownershipSharePct: h.ownershipSharePct,
      });
      setSavedCaseId(caseId);
      setTimeout(() => setSavedCaseId((prev) => (prev === caseId ? null : prev)), 2000);
    } finally {
      setSavingCaseId(null);
    }
  };

  const handleDownloadIcsCalendar = () => {
    const ics = generateTaxAlertsIcs(alerts, profile?.businessName || '부동산 장부');
    const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const safeBiz = (profile?.businessName || '부동산장부').replace(/[^\w가-힣-]/g, '_');
    a.download = `${safeBiz}_보유세_취득세_납부알림.ics`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
    setNotifFeedback('캘린더 알림 파일(.ics)을 저장했습니다. 파일을 열면 구글·애플 캘린더에 7일 전 / 1일 전 알림이 자동 등록됩니다.');
  };

  const handleEnableBrowserNotifications = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setNotifFeedback('현재 브라우저에서는 웹 푸시 알림이 지원되지 않습니다. 대신 [캘린더(.ics) 알림 등록]을 이용해 주세요.');
      return;
    }
    try {
      const perm = await Notification.requestPermission();
      setNotifStatus(perm);
      if (perm === 'granted') {
        const top = alerts[0];
        new Notification('부동산 장부 — 세금 납부 알림 활성화', {
          body: top
            ? `가장 가까운 일정: ${top.title} (${top.dueDate}, ${top.dDayLabel})`
            : '보유 부동산 취득세·재산세·종부세 일정 알림이 활성화되었습니다.',
          icon: '/icons/icon-192.png',
        });
        setNotifFeedback('브라우저 알림이 켜졌습니다! 테스트 알림을 발송했습니다.');
      } else {
        setNotifFeedback('브라우저 알림 권한이 거부되어 있습니다. 주소창 왼쪽 자물쇠 메뉴에서 허용하거나 [캘린더(.ics)]를 이용해 주세요.');
      }
    } catch {
      setNotifFeedback('알림 권한 요청 중 문제가 발생했습니다. [캘린더(.ics) 알림 등록]을 이용해 주세요.');
    }
  };

  const applyCaseToAcqCalculator = (h: (typeof evaluatedHoldings)[number]) => {
    setAcqKind(h.kind);
    setAcqPrice(h.acquisitionPrice || h.officialPrice);
    setAcqAreaSqm(h.exclusiveAreaSqm || 84);
    setAcqSharePct(h.ownershipSharePct || 100);
    setAcqRegulated(h.isRegulatedArea);
    setAcqLowPriceUnder100M(h.officialPrice > 0 && h.officialPrice <= 100_000_000);
    if (h.acquisitionDate) setAcqDate(h.acquisitionDate);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Header & Top KPI Summary */}
      <div className="card">
        <div className="card-header" style={{ flexWrap: 'wrap', gap: 12 }}>
          <div>
            <h2 className="card-title" style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <Landmark size={20} style={{ color: 'var(--primary)', flexShrink: 0 }} />
              <span>보유부동산 취득세 · 재산세 · 종부세 계산 & 납부 알림</span>
            </h2>
            <p className="card-subtitle">
              현재 사업자(<strong>{profile?.businessName || '미설정'}</strong> ·{' '}
              {isCorporate ? '법인사업자' : '개인/개인사업자'})의 전체 부동산 {evaluatedHoldings.length}건 중{' '}
              <strong>{taxYear}년 6월 1일 과세 대상 {holdings.length}건</strong>
              {excludedHoldings.length > 0 ? ` (비과세·제외 ${excludedHoldings.length}건)` : ''}을 자동 판정해 계산합니다.
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <a
              href={REALTY_PRICE_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-secondary btn-sm"
            >
              <ExternalLink size={14} />
              국토부 공시가격 조회
            </a>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={alerts.length === 0}
              onClick={handleDownloadIcsCalendar}
            >
              <CalendarPlus size={15} />
              캘린더(.ics) 알림 일괄 등록
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => void handleEnableBrowserNotifications()}
            >
              {notifStatus === 'granted' ? <BellRing size={15} /> : <Bell size={15} />}
              {notifStatus === 'granted' ? '브라우저 알림 켜짐' : '브라우저 알림 켜기'}
            </button>
          </div>
        </div>

        {/* Statutory June 1 Ownership Cutoff Selector Bar */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 10,
            padding: '10px 14px',
            marginBottom: 14,
            borderRadius: 12,
            background: '#F0F9FF',
            border: '1px solid #BAE6FD',
            fontSize: 12.5,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <strong style={{ color: '#0369A1' }}>과세기준일 선택:</strong>
            {[currentYear, currentYear + 1].map((yr) => (
              <button
                key={yr}
                type="button"
                className={`chip-btn ${taxYear === yr ? 'selected' : ''}`}
                style={{ height: 30, fontSize: 12, padding: '0 12px' }}
                onClick={() => {
                  setTaxYear(yr);
                  setIncludeOverrides({});
                }}
              >
                {yr}년 6월 1일 기준 ({yr === currentYear ? '올해' : '내년 예상'})
              </button>
            ))}
            {hasSimulationOverrides && (
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                style={{ height: 28, fontSize: 11.5, padding: '0 8px' }}
                onClick={() => setIncludeOverrides({})}
              >
                6.1 자동판정 초기화
              </button>
            )}
          </div>
          <div style={{ color: '#0C4A6E', lineHeight: 1.45 }}>
            <Info size={13} style={{ verticalAlign: -2, marginRight: 4 }} />
            <strong>재산세(7·9월 분할납부)·종부세(12월)</strong> 모두 <strong>매년 6월 1일 소유자</strong> 기준 · 6.1 이후 매도분은 올해 과세, 6.2 이후 취득분은 내년부터 과세
          </div>
        </div>

        {notifFeedback && (
          <div className="alert alert-info" style={{ marginBottom: 14, fontSize: 13 }}>
            <Info size={16} style={{ flexShrink: 0, marginTop: 2 }} />
            <div>{notifFeedback}</div>
          </div>
        )}

        {/* 4 KPI Summary Cards */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
            gap: 12,
            marginBottom: 14,
          }}
        >
          <div className="kpi-card">
            <div className="kpi-label">현재 보유 부동산 (미매도)</div>
            <div className="kpi-value tabular">
              {holdings.length}건 <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-secondary)' }}>(주택 {heldHousingCount}채)</span>
            </div>
            <div className="kpi-meta tabular">
              공시가격 합계 {formatKRW(propertyTaxSummary.totalOfficialPrice)}
            </div>
          </div>

          <div className="kpi-card">
            <div className="kpi-label">연간 예상 재산세 (7월·9월)</div>
            <div className="kpi-value tabular" style={{ color: '#0369A1' }}>
              {formatKRW(propertyTaxSummary.totalAnnualPropertyTax)}
            </div>
            <div className="kpi-meta tabular">
              7월 {formatKRW(propertyTaxSummary.totalJulyDue)} · 9월 {formatKRW(propertyTaxSummary.totalSeptemberDue)}
            </div>
          </div>

          <div className="kpi-card">
            <div className="kpi-label">연간 예상 종합부동산세 (12월)</div>
            <div
              className="kpi-value tabular"
              style={{ color: zongbuSummary.isTaxable ? '#B91C1C' : '#15803D' }}
            >
              {formatKRW(zongbuSummary.totalZongbuDue)}
            </div>
            <div className="kpi-meta">
              {zongbuSummary.isTaxable
                ? `농특세 20% 포함 · ${zongbuSummary.canInstallment ? '6개월 분납 가능' : '12/15 일시납'}`
                : '공제 범위 이내 (비과세 예상)'}
            </div>
          </div>

          <div className="kpi-card">
            <div className="kpi-label">가장 가까운 세금 납부 일정</div>
            <div className="kpi-value tabular" style={{ fontSize: 18 }}>
              {alerts[0] ? `${alerts[0].dDayLabel} (${alerts[0].dueDate.slice(5)})` : '일정 없음'}
            </div>
            <div className="kpi-meta" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {alerts[0] ? alerts[0].title : '부동산 물건을 등록하면 알림이 생성됩니다'}
            </div>
          </div>
        </div>

        {/* 4 Sub-Tab Switcher */}
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            className={`chip-btn ${subTab === 'alerts' ? 'selected' : ''}`}
            onClick={() => setSubTab('alerts')}
          >
            <BellRing size={14} />
            납부 알림 · 캘린더 ({alerts.length})
            {urgentAlertCount > 0 && (
              <span
                style={{
                  marginLeft: 4,
                  background: '#EF4444',
                  color: '#fff',
                  borderRadius: 999,
                  fontSize: 11,
                  padding: '0 6px',
                  fontWeight: 700,
                }}
              >
                {urgentAlertCount}
              </span>
            )}
          </button>
          <button
            type="button"
            className={`chip-btn ${subTab === 'acquisition' ? 'selected' : ''}`}
            onClick={() => setSubTab('acquisition')}
          >
            <Calculator size={14} />
            1. 취득세 계산기 (보유주택 연동)
          </button>
          <button
            type="button"
            className={`chip-btn ${subTab === 'property' ? 'selected' : ''}`}
            onClick={() => setSubTab('property')}
          >
            <Home size={14} />
            2. 보유 재산세 (7월·9월)
          </button>
          <button
            type="button"
            className={`chip-btn ${subTab === 'zongbu' ? 'selected' : ''}`}
            onClick={() => setSubTab('zongbu')}
          >
            <Building2 size={14} />
            3. 보유 종부세 (12월)
          </button>
        </div>
      </div>

      {/* ===================================================================== */}
      {/* SUB-TAB 0: 납부·신고 알림 및 연간 캘린더                                */}
      {/* ===================================================================== */}
      {subTab === 'alerts' && (
        <div className="card">
          <div className="card-header" style={{ flexWrap: 'wrap', gap: 8 }}>
            <div>
              <h3 className="card-title">연간 보유부동산 세금 신고·납부 알림 타임라인</h3>
              <p className="card-subtitle">
                취득세 60일 기한, 6월 1일 과세기준일, 7월·9월 재산세, 9월 종부세 합산배제, 12월 종부세 납부 일정을 D-Day 순으로 자동 안내합니다.
              </p>
            </div>
          </div>

          {alerts.length === 0 ? (
            <div className="empty-state">
              <h3>등록된 보유 부동산 물건이 없습니다</h3>
              <p>물건선택 탭에서 부동산을 등록하면 취득세·재산세·종부세 계산과 납부 알림이 자동으로 생성됩니다.</p>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {alerts.map((a) => {
                const borderColor =
                  a.urgency === 'urgent'
                    ? '#EF4444'
                    : a.urgency === 'upcoming'
                      ? '#F59E0B'
                      : '#3B82F6';
                const badgeClass =
                  a.urgency === 'urgent'
                    ? 'tag tag-red'
                    : a.urgency === 'upcoming'
                      ? 'tag tag-amber'
                      : 'tag tag-cyan';
                return (
                  <div
                    key={a.id}
                    style={{
                      border: '1px solid var(--border-hairline)',
                      borderLeft: `4px solid ${borderColor}`,
                      borderRadius: 12,
                      padding: '13px 15px',
                      background: '#FFFFFF',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 6,
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        flexWrap: 'wrap',
                        gap: 8,
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <span className={badgeClass}>{a.dDayLabel}</span>
                        <strong style={{ fontSize: 14.5 }}>{a.title}</strong>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                        <span className="tabular" style={{ fontSize: 13, color: 'var(--text-secondary)', fontWeight: 600 }}>
                          마감일: {a.dueDate}
                        </span>
                        {typeof a.estimatedAmount === 'number' && a.estimatedAmount > 0 && (
                          <span className="tag tag-primary tabular" style={{ fontWeight: 700 }}>
                            예상 {formatKRW(a.estimatedAmount)}
                          </span>
                        )}
                      </div>
                    </div>
                    <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>{a.description}</div>
                    <div style={{ fontSize: 12.5, color: '#0F766E', fontWeight: 600 }}>
                      💡 {a.actionTip}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* SUB-TAB 1: 보유부동산에 따른 취득세 계산기                              */}
      {/* ===================================================================== */}
      {subTab === 'acquisition' && (
        <div className="card">
          <div className="card-header" style={{ flexWrap: 'wrap', gap: 10 }}>
            <div>
              <h3 className="card-title">1. 보유부동산 연동 취득세 계산기 (2026 지방세법 기준)</h3>
              <p className="card-subtitle">
                현재 보유 중인 주택 수(<strong>{heldHousingCount}채</strong>)와 조정대상지역·법인 여부를 자동 반영해 신규 취득 또는 보유 물건의 취득세·지방교육세·농어촌특별세를 계산합니다.
              </p>
            </div>
          </div>

          {/* 1-click preset from registered real-estate cases */}
          {holdings.length > 0 && (
            <div style={{ marginBottom: 14 }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)', marginBottom: 6 }}>
                등록된 물건 불러와 바로 계산하기:
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {holdings.map((h) => (
                  <button
                    key={h.caseId}
                    type="button"
                    className="chip-btn"
                    style={{ height: 30, fontSize: 12, padding: '0 10px' }}
                    onClick={() => applyCaseToAcqCalculator(h)}
                  >
                    {h.title} ({formatKRW(h.acquisitionPrice)})
                  </button>
                ))}
              </div>
            </div>
          )}

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
              gap: 16,
            }}
          >
            {/* Left: Inputs */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div>
                <label className="field-label" htmlFor="acq-kind">취득 부동산 유형</label>
                <select
                  id="acq-kind"
                  className="select"
                  value={acqKind}
                  onChange={(e) => setAcqKind(e.target.value as RealEstateTaxKind)}
                >
                  {(Object.keys(REAL_ESTATE_TAX_KIND_LABELS) as RealEstateTaxKind[]).map((k) => (
                    <option key={k} value={k}>
                      {REAL_ESTATE_TAX_KIND_LABELS[k]}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="field-label" htmlFor="acq-price">취득가액 (낙찰가 / 매매가, 원)</label>
                <input
                  id="acq-price"
                  type="text"
                  inputMode="numeric"
                  className="input tabular"
                  value={acqPrice.toLocaleString('ko-KR')}
                  onChange={(e) => setAcqPrice(parseWonInput(e.target.value))}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <div>
                  <label className="field-label" htmlFor="acq-area">전용면적 (㎡)</label>
                  <input
                    id="acq-area"
                    type="number"
                    min={1}
                    max={2000}
                    className="input tabular"
                    value={acqAreaSqm}
                    onChange={(e) => setAcqAreaSqm(Math.max(1, Number(e.target.value) || 84))}
                  />
                  <span className="field-hint">{acqAreaSqm > 85 ? '85㎡ 초과 (농특세 과세)' : '85㎡ 이하 (국민주택규모)'}</span>
                </div>
                <div>
                  <label className="field-label" htmlFor="acq-date">취득(잔금) 예정일</label>
                  <input
                    id="acq-date"
                    type="date"
                    className="input"
                    value={acqDate}
                    onChange={(e) => setAcqDate(e.target.value)}
                  />
                  <span className="field-hint">취득일 + 60일 기한 계산</span>
                </div>
              </div>

              <div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
                  <label className="field-label" htmlFor="acq-share" style={{ marginBottom: 0 }}>
                    공동명의 내 지분율 (%)
                  </label>
                  <div style={{ display: 'flex', gap: 4 }}>
                    {[100, 50, 30].map((pct) => (
                      <button
                        key={pct}
                        type="button"
                        className={`chip-btn ${acqSharePct === pct ? 'selected' : ''}`}
                        style={{ height: 24, padding: '0 8px', fontSize: 11 }}
                        onClick={() => setAcqSharePct(pct)}
                      >
                        {pct === 100 ? '단독 100%' : `${pct}%`}
                      </button>
                    ))}
                  </div>
                </div>
                <input
                  id="acq-share"
                  type="number"
                  min={1}
                  max={100}
                  className="input tabular"
                  value={acqSharePct}
                  onChange={(e) => setAcqSharePct(Math.min(100, Math.max(1, Number(e.target.value) || 100)))}
                />
                <span className="field-hint">부부 공동명의(50:50) 등 내 지분 부담 취득세만 안분 계산합니다.</span>
              </div>

              {acqKind === 'housing' && (
                <div
                  style={{
                    background: '#F8FAFC',
                    border: '1px solid #E2E8F0',
                    borderRadius: 12,
                    padding: 12,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                  }}
                >
                  <div style={{ fontSize: 12.5, fontWeight: 700, color: '#0F172A' }}>
                    주택 수 · 지역 중과 조건 ({isCorporate ? '법인사업자 자동 적용' : '개인/개인사업자'})
                  </div>

                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
                    <input
                      type="checkbox"
                      checked={acqUseHeldCount}
                      onChange={(e) => setAcqUseHeldCount(e.target.checked)}
                    />
                    <span>앱 등록 보유 주택 수 자동 합산 ({heldHousingCount}채)</span>
                  </label>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <label htmlFor="acq-extra-housing" style={{ fontSize: 12.5, fontWeight: 600 }}>
                      앱 외 기존 보유 주택 수:
                    </label>
                    <input
                      id="acq-extra-housing"
                      type="number"
                      min={0}
                      max={20}
                      className="input tabular"
                      style={{ width: 78, height: 34 }}
                      value={acqExtraOwnedBefore}
                      onChange={(e) => setAcqExtraOwnedBefore(Math.max(0, Number(e.target.value) || 0))}
                    />
                    <span className="tag tag-neutral">
                      취득 후 총 {acquisitionResult.resultingHousingCount}주택
                    </span>
                  </div>

                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
                    <input
                      type="checkbox"
                      checked={acqRegulated}
                      onChange={(e) => setAcqRegulated(e.target.checked)}
                    />
                    <span>조정대상지역 소재 (강남·서초·송파·용산 등)</span>
                  </label>

                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
                    <input
                      type="checkbox"
                      checked={acqLowPriceUnder100M}
                      onChange={(e) => setAcqLowPriceUnder100M(e.target.checked)}
                    />
                    <span>공시가격 1억 원 이하 저가주택 (중과 제외 특례)</span>
                  </label>

                  {!isCorporate && acquisitionResult.resultingHousingCount === 1 && (
                    <div>
                      <label className="field-label" htmlFor="acq-first-time">생애최초 주택 취득세 감면</label>
                      <select
                        id="acq-first-time"
                        className="select"
                        style={{ height: 36, fontSize: 13 }}
                        value={acqFirstTimeRelief}
                        onChange={(e) => setAcqFirstTimeRelief(Number(e.target.value))}
                      >
                        <option value={0}>해당 없음</option>
                        <option value={2_000_000}>생애최초 감면 적용 (최대 200만 원)</option>
                        <option value={3_000_000}>생애최초 확대·지방/출산 감면 (최대 300만 원)</option>
                      </select>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Right: Result Breakdown */}
            <div
              style={{
                background: '#FDF4FF',
                border: '1.5px solid #F0ABFC',
                borderRadius: 16,
                padding: 18,
                display: 'flex',
                flexDirection: 'column',
                gap: 12,
              }}
            >
              <div>
                <div style={{ fontSize: 12, fontWeight: 700, color: '#86198F' }}>예상 취득세 합계</div>
                <div
                  className="tabular"
                  style={{ fontSize: 30, fontWeight: 800, color: '#701A75', lineHeight: 1.2, marginTop: 4 }}
                >
                  {formatKRW(acquisitionResult.totalTax)}
                </div>
                <div style={{ fontSize: 13, color: '#86198F', marginTop: 4, fontWeight: 600 }}>
                  실효 세율 {(acquisitionResult.effectiveRate * 100).toFixed(2)}% · {acquisitionResult.ruleLabel}
                </div>
              </div>

              <div
                style={{
                  background: '#FFFFFF',
                  borderRadius: 12,
                  padding: 12,
                  border: '1px solid #F5D0FE',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                  fontSize: 13.5,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>취득세 본세 ({(acquisitionResult.baseTaxRate * 100).toFixed(2)}%)</span>
                  <strong className="tabular">{formatKRW(acquisitionResult.acquisitionTax)}</strong>
                </div>
                {acquisitionResult.firstTimeDiscount > 0 && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', color: '#15803D' }}>
                    <span>(-) 생애최초 취득세 감면</span>
                    <strong className="tabular">-{formatKRW(acquisitionResult.firstTimeDiscount)}</strong>
                  </div>
                )}
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>지방교육세 ({(acquisitionResult.localEducationTaxRate * 100).toFixed(2)}%)</span>
                  <strong className="tabular">{formatKRW(acquisitionResult.localEducationTax)}</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>농어촌특별세 ({(acquisitionResult.ruralSpecialTaxRate * 100).toFixed(2)}%)</span>
                  <strong className="tabular">{formatKRW(acquisitionResult.ruralSpecialTax)}</strong>
                </div>
                {acquisitionResult.filingDeadline && (
                  <div
                    style={{
                      borderTop: '1px dashed #E9D5FF',
                      paddingTop: 8,
                      display: 'flex',
                      justifyContent: 'space-between',
                      color: '#A21CAF',
                      fontWeight: 700,
                    }}
                  >
                    <span>신고·납부 마감일 (60일)</span>
                    <span className="tabular">{acquisitionResult.filingDeadline}</span>
                  </div>
                )}
              </div>

              <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12.5, color: '#581C87', lineHeight: 1.6 }}>
                {acquisitionResult.advisoryNotes.map((n, i) => (
                  <li key={i}>{n}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* SUB-TAB 2: 보유부동산 재산세 계산 (7월·9월)                             */}
      {/* ===================================================================== */}
      {subTab === 'property' && (
        <div className="card">
          <div className="card-header" style={{ flexWrap: 'wrap', gap: 10 }}>
            <div>
              <h3 className="card-title">2. 보유부동산 재산세 계산 ({taxYear}년 6월 1일 과세기준일 · 7월/9월 분할납부)</h3>
              <p className="card-subtitle">
                {taxYear}년 6월 1일 당시 소유 물건을 자동 선별합니다. 체크박스로 물건을 넣거나 빼며 &ldquo;6월 1일 전 매도 / 6월 2일 이후 취득&rdquo; 절세 시뮬레이션도 바로 해볼 수 있습니다.
              </p>
            </div>
          </div>

          <div
            style={{
              display: 'flex',
              gap: 16,
              flexWrap: 'wrap',
              marginBottom: 14,
              padding: '10px 14px',
              borderRadius: 12,
              background: '#F8FAFC',
              border: '1px solid #E2E8F0',
              fontSize: 13,
            }}
          >
            {!isCorporate && (
              <label style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                <input
                  type="checkbox"
                  checked={isSingleHouseholdOneHouse}
                  onChange={(e) => setIsSingleHouseholdOneHouse(e.target.checked)}
                />
                <span>
                  <strong>1세대 1주택 특례 적용</strong> (공정비율 43~45%, 9억 이하 세율 -0.05%p)
                </span>
              </label>
            )}
            <label style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
              <input
                type="checkbox"
                checked={includeUrbanAreaTax}
                onChange={(e) => setIncludeUrbanAreaTax(e.target.checked)}
              />
              <span>재산세 도시지역분(0.14%) 포함</span>
            </label>
            <a
              href={REALTY_PRICE_URL}
              target="_blank"
              rel="noopener noreferrer"
              style={{ marginLeft: 'auto', display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 12.5, fontWeight: 700 }}
            >
              <ExternalLink size={13} />
              국토부 부동산공시가격알리미에서 공시가격 확인
            </a>
          </div>

          {evaluatedHoldings.length === 0 ? (
            <div className="empty-state">
              <h3>계산할 보유 부동산이 없습니다</h3>
              <p>물건선택 탭에서 부동산을 등록해 주세요.</p>
            </div>
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th style={{ width: 44, textAlign: 'center' }}>포함</th>
                    <th>부동산 물건 · {taxYear}.06.01 판정</th>
                    <th>공시가격 (원)</th>
                    <th>내 지분율 (%)</th>
                    <th style={{ textAlign: 'right' }}>과세표준(지분)</th>
                    <th style={{ textAlign: 'right' }}>재산세 본세</th>
                    <th style={{ textAlign: 'right' }}>도시·교육세</th>
                    <th style={{ textAlign: 'right' }}>7월 납부액</th>
                    <th style={{ textAlign: 'right' }}>9월 납부액</th>
                    <th style={{ textAlign: 'right' }}>연간 합계</th>
                  </tr>
                </thead>
                <tbody>
                  {propertyTaxSummary.rows.map((row) => {
                    const evalInfo = juneFirstEvalMap.get(row.caseId);
                    return (
                      <tr key={row.caseId}>
                        <td style={{ textAlign: 'center' }}>
                          <input
                            type="checkbox"
                            checked
                            aria-label={`${row.title} ${taxYear}년 과세 포함`}
                            onChange={(e) =>
                              setIncludeOverrides((prev) => ({
                                ...prev,
                                [row.caseId]: e.target.checked,
                              }))
                            }
                          />
                        </td>
                        <td>
                          <div style={{ fontWeight: 700 }}>{row.title}</div>
                          <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', alignItems: 'center', marginTop: 3 }}>
                            {evalInfo && (
                              <span
                                className={`tag ${juneFirstTagClass(evalInfo.juneFirstStatus)}`}
                                style={{ fontSize: 10.5 }}
                                title={evalInfo.juneFirstReason}
                              >
                                {evalInfo.juneFirstBadgeLabel}
                              </span>
                            )}
                            <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                              {REAL_ESTATE_TAX_KIND_LABELS[row.kind].split(' ')[0]} · 공정비율 {Math.round(row.fairMarketRatio * 100)}%
                              {row.isOneHouseSpecial && ' · 1주택 특례'}
                              {row.isJulyLumpSum && ' · 7월 일시납'}
                            </span>
                          </div>
                        </td>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            <input
                              type="text"
                              inputMode="numeric"
                              className="input tabular"
                              style={{ width: 132, height: 32, fontSize: 13, padding: '0 8px' }}
                              value={row.officialPrice.toLocaleString('ko-KR')}
                              aria-label={`${row.title} 공시가격`}
                              onChange={(e) =>
                                setOfficialPriceDrafts((prev) => ({
                                  ...prev,
                                  [row.caseId]: parseWonInput(e.target.value),
                                }))
                              }
                            />
                            {onUpdateCaseTaxMeta && (
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                style={{ height: 32, padding: '0 8px' }}
                                disabled={savingCaseId === row.caseId}
                                onClick={() => void handleSaveHoldingMeta(row.caseId)}
                                title="공시가격·지분율 저장"
                              >
                                {savedCaseId === row.caseId ? <Check size={13} /> : <Save size={13} />}
                              </button>
                            )}
                          </div>
                          {row.isEstimatedOfficialPrice && (
                            <div style={{ fontSize: 11, color: '#B45309', marginTop: 2 }}>
                              ※ 취득가 70% 추정 (실제 공시가격 입력 권장)
                            </div>
                          )}
                        </td>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                            <input
                              type="number"
                              min={1}
                              max={100}
                              className="input tabular"
                              style={{ width: 62, height: 32, fontSize: 13, padding: '0 6px' }}
                              value={row.ownershipSharePct}
                              aria-label={`${row.title} 지분율`}
                              onChange={(e) =>
                                setSharePctDrafts((prev) => ({
                                  ...prev,
                                  [row.caseId]: Math.min(100, Math.max(1, Number(e.target.value) || 100)),
                                }))
                              }
                            />
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              style={{ height: 28, padding: '0 6px', fontSize: 11 }}
                              onClick={() =>
                                setSharePctDrafts((prev) => ({
                                  ...prev,
                                  [row.caseId]: row.ownershipSharePct === 50 ? 100 : 50,
                                }))
                              }
                            >
                              {row.ownershipSharePct === 50 ? '100%' : '50:50'}
                            </button>
                          </div>
                          {row.ownershipSharePct < 100 && (
                            <div style={{ fontSize: 11, color: '#7C3AED', marginTop: 2 }}>
                              내 지분 {formatKRW(row.myOfficialPriceShare)}
                            </div>
                          )}
                        </td>
                        <td className="tabular" style={{ textAlign: 'right' }}>{formatKRW(row.taxBase)}</td>
                        <td className="tabular" style={{ textAlign: 'right' }}>{formatKRW(row.basePropertyTax)}</td>
                        <td className="tabular" style={{ textAlign: 'right' }}>
                          {formatKRW(row.urbanAreaTax + row.localEducationTax)}
                        </td>
                        <td className="tabular" style={{ textAlign: 'right', fontWeight: 700, color: '#0369A1' }}>
                          {formatKRW(row.julyDue)}
                        </td>
                        <td className="tabular" style={{ textAlign: 'right', fontWeight: 700, color: '#0F766E' }}>
                          {formatKRW(row.septemberDue)}
                        </td>
                        <td className="tabular" style={{ textAlign: 'right', fontWeight: 800 }}>
                          {formatKRW(row.totalPropertyTax)}
                        </td>
                      </tr>
                    );
                  })}

                  {/* Non-taxable / Excluded by June 1 Cutoff (available for 1-click simulation) */}
                  {excludedHoldings.map((ex) => (
                    <tr key={ex.caseId} style={{ opacity: 0.62, background: '#FAFAFA' }}>
                      <td style={{ textAlign: 'center' }}>
                        <input
                          type="checkbox"
                          checked={false}
                          aria-label={`${ex.title} ${taxYear}년 시뮬레이션 포함`}
                          onChange={(e) =>
                            setIncludeOverrides((prev) => ({
                              ...prev,
                              [ex.caseId]: e.target.checked,
                            }))
                          }
                        />
                      </td>
                      <td colSpan={3}>
                        <div style={{ fontWeight: 700 }}>{ex.title}</div>
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', marginTop: 3 }}>
                          <span className={`tag ${juneFirstTagClass(ex.juneFirstStatus)}`} style={{ fontSize: 10.5 }}>
                            {ex.juneFirstBadgeLabel}
                          </span>
                          <span style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                            {ex.juneFirstReason}
                          </span>
                        </div>
                      </td>
                      <td colSpan={6} style={{ textAlign: 'right', fontSize: 12, color: 'var(--text-muted)' }}>
                        {taxYear}년 과세 제외 (체크 시 절세 시뮬레이션에 임시 포함)
                      </td>
                    </tr>
                  ))}

                  <tr style={{ background: '#F8FAFC', fontWeight: 800 }}>
                    <td />
                    <td>합 계 ({propertyTaxSummary.rows.length}건 과세)</td>
                    <td colSpan={2} className="tabular">내 지분 공시가 합계 {formatKRW(propertyTaxSummary.totalOfficialPrice)}</td>
                    <td />
                    <td className="tabular" style={{ textAlign: 'right' }}>{formatKRW(propertyTaxSummary.totalBasePropertyTax)}</td>
                    <td className="tabular" style={{ textAlign: 'right' }}>
                      {formatKRW(propertyTaxSummary.totalUrbanAreaTax + propertyTaxSummary.totalLocalEducationTax)}
                    </td>
                    <td className="tabular" style={{ textAlign: 'right', color: '#0369A1' }}>
                      {formatKRW(propertyTaxSummary.totalJulyDue)}
                    </td>
                    <td className="tabular" style={{ textAlign: 'right', color: '#0F766E' }}>
                      {formatKRW(propertyTaxSummary.totalSeptemberDue)}
                    </td>
                    <td className="tabular" style={{ textAlign: 'right' }}>
                      {formatKRW(propertyTaxSummary.totalAnnualPropertyTax)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* SUB-TAB 3: 보유부동산 종합부동산세 계산 (12월)                           */}
      {/* ===================================================================== */}
      {subTab === 'zongbu' && (
        <div className="card">
          <div className="card-header" style={{ flexWrap: 'wrap', gap: 10 }}>
            <div>
              <h3 className="card-title">3. 보유부동산 종합부동산세 계산 ({taxYear}년 6월 1일 기준 · 12월 1~15일 납부)</h3>
              <p className="card-subtitle">
                {taxYear}년 6월 1일 과세 대상 {holdings.length}건의 공시가격 합계에서 기본공제({isCorporate ? '법인 0원' : '개인 9억 / 1세대1주택 12억'})와 공정시장가액비율, 재산세 중복분을 공제해 예상 종부세와 농어촌특별세(20%)를 산출합니다.
              </p>
            </div>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(270px, 1fr))',
              gap: 16,
            }}
          >
            {/* Left: Options + Exclusion toggles */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div
                style={{
                  background: '#F8FAFC',
                  border: '1px solid #E2E8F0',
                  borderRadius: 12,
                  padding: 12,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                }}
              >
                <div style={{ fontSize: 13, fontWeight: 700 }}>과세 조건 설정</div>

                <div>
                  <label className="field-label" htmlFor="zb-fair-ratio">주택 공정시장가액비율 (시뮬레이션 가능)</label>
                  <select
                    id="zb-fair-ratio"
                    className="select"
                    style={{ height: 36, fontSize: 13 }}
                    value={housingFairMarketRatio}
                    onChange={(e) => setHousingFairMarketRatio(Number(e.target.value))}
                  >
                    <option value={0.6}>60% (현행 기본 기준)</option>
                    <option value={0.7}>70% (상향 시뮬레이션)</option>
                    <option value={0.8}>80% (다주택 상향 시뮬레이션)</option>
                  </select>
                </div>

                {!isCorporate && (
                  <>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
                      <input
                        type="checkbox"
                        checked={isSingleHouseholdOneHouse}
                        onChange={(e) => setIsSingleHouseholdOneHouse(e.target.checked)}
                      />
                      <span>1세대 1주택 단독명의 (12억 공제 + 연령·장기보유 공제)</span>
                    </label>
                    {isSingleHouseholdOneHouse && zongbuSummary.taxableHousingCount === 1 && (
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                        <div>
                          <label className="field-label" htmlFor="zb-age">소유자 만 나이</label>
                          <input
                            id="zb-age"
                            type="number"
                            min={19}
                            max={100}
                            className="input tabular"
                            style={{ height: 34 }}
                            value={ownerAge}
                            onChange={(e) => setOwnerAge(Number(e.target.value) || 40)}
                          />
                        </div>
                        <div>
                          <label className="field-label" htmlFor="zb-years">주택 보유기간(년)</label>
                          <input
                            id="zb-years"
                            type="number"
                            min={0}
                            max={60}
                            className="input tabular"
                            style={{ height: 34 }}
                            value={holdingYears}
                            onChange={(e) => setHoldingYears(Number(e.target.value) || 0)}
                          />
                        </div>
                      </div>
                    )}
                  </>
                )}

                <div style={{ borderTop: '1px dashed #CBD5E1', paddingTop: 10 }}>
                  <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-secondary)', marginBottom: 6 }}>
                    앱 미등록 본인 명의 추가 보유 주택 합산 (선택)
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '90px 1fr', gap: 8 }}>
                    <div>
                      <label className="field-label" htmlFor="zb-extra-cnt">추가 주택수</label>
                      <input
                        id="zb-extra-cnt"
                        type="number"
                        min={0}
                        max={20}
                        className="input tabular"
                        style={{ height: 34 }}
                        value={extraOwnedHousingCount}
                        onChange={(e) => setExtraOwnedHousingCount(Math.max(0, Number(e.target.value) || 0))}
                      />
                    </div>
                    <div>
                      <label className="field-label" htmlFor="zb-extra-price">추가 주택 공시가격 합계 (원)</label>
                      <input
                        id="zb-extra-price"
                        type="text"
                        inputMode="numeric"
                        className="input tabular"
                        style={{ height: 34 }}
                        value={extraHousingOfficialPrice.toLocaleString('ko-KR')}
                        onChange={(e) => setExtraHousingOfficialPrice(parseWonInput(e.target.value))}
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Per-property 합산배제 toggle list */}
              {holdings.length > 0 && (
                <div
                  style={{
                    border: '1px solid var(--border-hairline)',
                    borderRadius: 12,
                    padding: 12,
                  }}
                >
                  <div style={{ fontSize: 12.5, fontWeight: 700, marginBottom: 8 }}>
                    보유 물건별 종부세 합산배제 설정 (9월 16~30일 신고 대상)
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {holdings.map((h) => (
                      <div
                        key={h.caseId}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 8,
                          fontSize: 12.5,
                          paddingBottom: 6,
                          borderBottom: '1px solid #F1F5F9',
                        }}
                      >
                        <label style={{ display: 'flex', alignItems: 'center', gap: 7, flex: 1 }}>
                          <input
                            type="checkbox"
                            checked={h.zongbuExcluded}
                            onChange={(e) =>
                              setZongbuExcludedDrafts((prev) => ({
                                ...prev,
                                [h.caseId]: e.target.checked,
                              }))
                            }
                          />
                          <span>
                            <strong>{h.title}</strong> (지분 {h.ownershipSharePct}% · 내 공시가{' '}
                            {formatKRW(Math.round(h.officialPrice * (h.ownershipSharePct / 100)))})
                            {h.zongbuExcluded && (
                              <span className="tag tag-green" style={{ marginLeft: 6 }}>합산배제</span>
                            )}
                          </span>
                        </label>
                        {onUpdateCaseTaxMeta && (
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            style={{ height: 26, padding: '0 8px', fontSize: 11.5 }}
                            disabled={savingCaseId === h.caseId}
                            onClick={() => void handleSaveHoldingMeta(h.caseId)}
                          >
                            {savedCaseId === h.caseId ? '저장됨' : '저장'}
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Right: Zongbu Calculation Summary */}
            <div
              style={{
                background: zongbuSummary.isTaxable ? '#FEF2F2' : '#F0FDF4',
                border: `1.5px solid ${zongbuSummary.isTaxable ? '#FECACA' : '#BBF7D0'}`,
                borderRadius: 16,
                padding: 18,
                display: 'flex',
                flexDirection: 'column',
                gap: 12,
              }}
            >
              <div>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    fontSize: 12.5,
                    fontWeight: 700,
                    color: zongbuSummary.isTaxable ? '#991B1B' : '#166534',
                  }}
                >
                  {zongbuSummary.isTaxable ? <AlertTriangle size={15} /> : <CheckCircle2 size={15} />}
                  <span>{zongbuSummary.isTaxable ? '종합부동산세 과세 대상 예상' : '종합부동산세 비과세 예상'}</span>
                </div>
                <div
                  className="tabular"
                  style={{
                    fontSize: 30,
                    fontWeight: 800,
                    color: zongbuSummary.isTaxable ? '#991B1B' : '#166534',
                    marginTop: 4,
                  }}
                >
                  {formatKRW(zongbuSummary.totalZongbuDue)}
                </div>
                <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginTop: 4 }}>
                  {zongbuSummary.rateRegimeLabel}
                </div>
              </div>

              <div
                style={{
                  background: '#FFFFFF',
                  borderRadius: 12,
                  padding: 12,
                  border: '1px solid var(--border-hairline)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 7,
                  fontSize: 13,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>과세대상 주택 공시가격 합계 ({zongbuSummary.taxableHousingCount}채)</span>
                  <strong className="tabular">{formatKRW(zongbuSummary.totalHousingOfficialPrice)}</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>(-) 주택 기본공제</span>
                  <span className="tabular">-{formatKRW(zongbuSummary.housingBasicDeduction)}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>주택 종부세 과세표준 (×{Math.round(zongbuSummary.housingFairMarketRatio * 100)}%)</span>
                  <strong className="tabular">{formatKRW(zongbuSummary.housingTaxBase)}</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>주택 종부세 산출세액</span>
                  <span className="tabular">{formatKRW(zongbuSummary.housingGrossTax)}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', color: '#0F766E' }}>
                  <span>(-) 재산세 중복분 공제</span>
                  <span className="tabular">-{formatKRW(zongbuSummary.housingPropertyTaxCredit)}</span>
                </div>
                {zongbuSummary.housingSpecialTaxCredit > 0 && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', color: '#15803D' }}>
                    <span>
                      (-) 1주택 세액공제 ({Math.round(zongbuSummary.housingCombinedCreditRate * 100)}%)
                    </span>
                    <span className="tabular">-{formatKRW(zongbuSummary.housingSpecialTaxCredit)}</span>
                  </div>
                )}
                {(zongbuSummary.generalLandZongbuTax > 0 || zongbuSummary.separateLandZongbuTax > 0) && (
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span>(+) 토지분 종합부동산세</span>
                    <span className="tabular">
                      {formatKRW(zongbuSummary.generalLandZongbuTax + zongbuSummary.separateLandZongbuTax)}
                    </span>
                  </div>
                )}
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>종부세 납부 본세</span>
                  <strong className="tabular">{formatKRW(zongbuSummary.totalZongbuBaseTax)}</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>(+) 농어촌특별세 (본세의 20%)</span>
                  <strong className="tabular">{formatKRW(zongbuSummary.ruralSpecialTax)}</strong>
                </div>
              </div>

              <div style={{ fontSize: 12.5, color: '#334155', lineHeight: 1.55 }}>
                📅 <strong>납부기간:</strong> 매년 12월 1일 ~ 12월 15일 · {zongbuSummary.installmentNote}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Compact Tax Estimation Legal Disclaimer */}
      <div
        style={{
          padding: '12px 14px',
          borderRadius: 12,
          background: '#F8FAFC',
          border: '1px solid var(--border-hairline)',
          fontSize: 12,
          color: 'var(--text-secondary)',
          lineHeight: 1.6,
        }}
      >
        ⚖️ <strong>면책 안내 (무료 배포 버전):</strong> 본 화면의 취득세·재산세·종합부동산세 산출액과 6월 1일 과세기준일 판정·납부 D-Day 알림은 2026년 일반 법령 기준 참고용 추정치입니다. 지자체 감면·생애최초·임대주택 합산배제 특례·실제 공시가격에 따라 과세관청 고지세액과 차이가 날 수 있으므로, 최종 납부는 반드시 <strong>위택스·홈택스 공식 고지서</strong>를 확인하시기 바랍니다.
      </div>
    </div>
  );
};
