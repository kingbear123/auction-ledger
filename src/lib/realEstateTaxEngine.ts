import type { AuctionCase, LedgerEntry, UserProfile } from '../types/domain';

export type RealEstateTaxKind = 'housing' | 'commercial_officetel' | 'land_separate' | 'land_general' | 'farmland';

export type JuneFirstTaxStatus =
  | 'taxable_holding'
  | 'taxable_sold_after'
  | 'exempt_acquired_after'
  | 'exempt_sold_before';

export interface HeldPropertyTaxItem {
  caseId: string;
  caseNumber: string;
  title: string;
  address: string;
  kind: RealEstateTaxKind;
  acquisitionPrice: number;
  officialPrice: number;
  isEstimatedOfficialPrice: boolean;
  exclusiveAreaSqm: number;
  isRegulatedArea: boolean;
  zongbuExcluded: boolean;
  /** 공동명의 내 지분율 (1~100%, 기본 100%) */
  ownershipSharePct: number;
  acquisitionDate?: string;
  soldDate?: string;
  status: AuctionCase['status'];
}

export interface JuneFirstEvaluatedHolding extends HeldPropertyTaxItem {
  taxYear: number;
  cutoffDate: string;
  juneFirstStatus: JuneFirstTaxStatus;
  isTaxableOnJuneFirst: boolean;
  juneFirstBadgeLabel: string;
  juneFirstReason: string;
}

export interface AcquisitionTaxInput {
  propertyKind: RealEstateTaxKind;
  acquisitionPrice: number;
  exclusiveAreaSqm: number;
  isCorporate: boolean;
  /** 취득 전 이미 보유 중인 주택 수 (신규 주택 취득 시 합산 판정) */
  ownedHousingCountBefore: number;
  isRegulatedArea: boolean;
  /** 공시가격 1억 원 이하 지방/저가주택 중과 제외 특례 */
  isLowPriceUnder100M: boolean;
  /** 생애최초 주택 취득 감면 (최대 200만 원 / 청년·확대 300만 원) */
  firstTimeReliefLimit?: number;
  /** 공동명의 내 지분율 (1~100%, 기본 100%) */
  ownershipSharePct?: number;
  acquisitionDate?: string;
}

export interface AcquisitionTaxResult {
  taxableBase: number;
  ownershipSharePct: number;
  resultingHousingCount: number;
  baseTaxRate: number;
  localEducationTaxRate: number;
  ruralSpecialTaxRate: number;
  acquisitionTax: number;
  localEducationTax: number;
  ruralSpecialTax: number;
  firstTimeDiscount: number;
  totalTax: number;
  effectiveRate: number;
  ruleLabel: string;
  advisoryNotes: string[];
  filingDeadline?: string;
}

export interface PropertyTaxRowResult {
  caseId: string;
  title: string;
  kind: RealEstateTaxKind;
  officialPrice: number;
  ownershipSharePct: number;
  myOfficialPriceShare: number;
  isEstimatedOfficialPrice: boolean;
  fairMarketRatio: number;
  taxBase: number;
  basePropertyTax: number;
  urbanAreaTax: number;
  localEducationTax: number;
  totalPropertyTax: number;
  julyDue: number;
  septemberDue: number;
  isOneHouseSpecial: boolean;
  isJulyLumpSum: boolean;
}

export interface PropertyTaxPortfolioSummary {
  totalOfficialPrice: number;
  housingCount: number;
  isOneHouseSpecialApplied: boolean;
  rows: PropertyTaxRowResult[];
  totalBasePropertyTax: number;
  totalUrbanAreaTax: number;
  totalLocalEducationTax: number;
  totalAnnualPropertyTax: number;
  totalJulyDue: number;
  totalSeptemberDue: number;
}

export interface ComprehensiveTaxOptions {
  isCorporate: boolean;
  /** 개인 1세대 1주택 단독명의 여부 (기본공제 12억 + 연령/장기보유 세액공제) */
  isSingleHouseholdOneHouse: boolean;
  /** 1세대 1주택 고령자 연령 (60세 미만 0%, 60~64 20%, 65~69 30%, 70+ 40%) */
  ownerAge: number;
  /** 1세대 1주택 보유기간(년) (5년 미만 0%, 5~9 20%, 10~14 40%, 15+ 50%) */
  holdingYears: number;
  /** 주택 공정시장가액비율 (현행 0.60, 시뮬레이션 0.70 / 0.80 선택 가능) */
  housingFairMarketRatio: number;
  /** 앱에 미등록된 본인 명의 추가 보유 주택 수 */
  extraOwnedHousingCount: number;
  /** 앱에 미등록된 본인 명의 추가 주택 공시가격 합계 */
  extraHousingOfficialPrice: number;
}

export interface ComprehensiveTaxSummary {
  taxableHousingCount: number;
  excludedHousingCount: number;
  totalHousingOfficialPrice: number;
  housingBasicDeduction: number;
  housingFairMarketRatio: number;
  housingTaxBase: number;
  housingGrossTax: number;
  housingPropertyTaxCredit: number;
  housingAgeCreditRate: number;
  housingHoldingCreditRate: number;
  housingCombinedCreditRate: number;
  housingSpecialTaxCredit: number;
  housingNetZongbuTax: number;
  // Land portion
  generalLandOfficialPrice: number;
  generalLandTaxBase: number;
  generalLandZongbuTax: number;
  separateLandOfficialPrice: number;
  separateLandTaxBase: number;
  separateLandZongbuTax: number;
  // Final totals
  totalZongbuBaseTax: number;
  ruralSpecialTax: number;
  totalZongbuDue: number;
  isTaxable: boolean;
  canInstallment: boolean;
  installmentNote: string;
  rateRegimeLabel: string;
}

export interface RealEstateTaxAlertItem {
  id: string;
  category: 'acquisition' | 'property' | 'zongbu' | 'cutoff';
  urgency: 'urgent' | 'upcoming' | 'scheduled';
  title: string;
  dueDate: string;
  dDay: number;
  dDayLabel: string;
  estimatedAmount?: number;
  description: string;
  actionTip: string;
}

export const REAL_ESTATE_TAX_KIND_LABELS: Record<RealEstateTaxKind, string> = {
  housing: '주택 (아파트·빌라·단독·주거용오피스텔)',
  commercial_officetel: '상가 · 업무용 오피스텔 · 건축물',
  land_separate: '토지 (사업용·별도합산)',
  land_general: '토지 (나대지·비사업용·종합합산)',
  farmland: '농지 (전·답·과수원)',
};

const REGULATED_KEYWORDS = ['강남구', '서초구', '송파구', '용산구'];

function roundWon(v: number): number {
  return Math.max(0, Math.round(Number.isFinite(v) ? v : 0));
}

function addDaysISO(isoDate: string, days: number): string | undefined {
  if (!isoDate || isoDate.length < 10) return undefined;
  const dt = new Date(`${isoDate.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(dt.getTime())) return undefined;
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

function diffDaysFromISO(fromISO: string, toISO: string): number {
  const a = new Date(`${fromISO.slice(0, 10)}T00:00:00Z`).getTime();
  const b = new Date(`${toISO.slice(0, 10)}T00:00:00Z`).getTime();
  if (Number.isNaN(a) || Number.isNaN(b)) return 0;
  return Math.round((b - a) / 86_400_000);
}

export function inferRealEstateTaxKind(c: AuctionCase): RealEstateTaxKind {
  const sub = c.metadata?.propertySubtype;
  const text = `${c.title} ${c.metadata?.address || ''}`;
  if (sub === 'apartment' || sub === 'villa') return 'housing';
  if (sub === 'commercial') return 'commercial_officetel';
  if (sub === 'officetel') {
    if (text.includes('주거') || c.metadata?.acquisitionPurpose === 'self_use') return 'housing';
    return 'commercial_officetel';
  }
  if (sub === 'land') {
    if (text.includes('농지') || text.includes('전 ') || text.includes('답 ') || text.includes('과수원')) {
      return 'farmland';
    }
    return 'land_general';
  }
  if (/(아파트|빌라|다세대|다가구|단독주택|연립|주택|오피스텔\(주거\))/.test(text)) return 'housing';
  if (/(상가|근린|지식산업|사무실|오피스텔|빌딩|공장)/.test(text)) return 'commercial_officetel';
  if (/(토지|임야|대지|잡종지)/.test(text)) return 'land_general';
  return 'housing';
}

function clampSharePct(raw?: number): number {
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return 100;
  return Math.min(100, Math.max(1, Math.round(n * 100) / 100));
}

function mapCaseToTaxItem(c: AuctionCase, soldDate?: string): HeldPropertyTaxItem {
  const kind = inferRealEstateTaxKind(c);
  const acqPrice = Math.max(0, Number(c.winningBidAmount || c.metadata?.appraisalAmount || 0));
  const explicitOfficial = Number(c.metadata?.officialPrice || 0);
  const officialPrice = explicitOfficial > 0 ? Math.round(explicitOfficial) : Math.round(acqPrice * 0.7);
  const address = c.metadata?.address || '';
  const inferredRegulated =
    typeof c.metadata?.isRegulatedArea === 'boolean'
      ? c.metadata.isRegulatedArea
      : REGULATED_KEYWORDS.some((kw) => address.includes(kw));

  return {
    caseId: c.id,
    caseNumber: c.caseNumber,
    title: c.title,
    address,
    kind,
    acquisitionPrice: acqPrice,
    officialPrice,
    isEstimatedOfficialPrice: explicitOfficial <= 0,
    exclusiveAreaSqm: Number(c.metadata?.exclusiveAreaSqm || 84),
    isRegulatedArea: inferredRegulated,
    zongbuExcluded: Boolean(c.metadata?.zongbuExcluded),
    ownershipSharePct: clampSharePct(c.metadata?.ownershipSharePct),
    acquisitionDate: c.balanceDueDate || c.bidDate || undefined,
    soldDate,
    status: c.status,
  };
}

/** Extract active (non-sold) real-estate holdings from registered cases */
export function buildHeldRealEstatePortfolio(cases: AuctionCase[]): HeldPropertyTaxItem[] {
  return cases
    .filter((c) => c.assetType === 'real_estate' && c.status !== 'sold')
    .map((c) => mapCaseToTaxItem(c));
}

/**
 * Evaluate ALL registered real-estate cases against the statutory June 1 (6월 1일)
 * Property Tax & Comprehensive Real Estate Tax ownership cutoff date
 * (지방세법 제114조 · 종합부동산세법 제3조).
 *
 * - 취득일(잔금일) > 기준연도-06-01 -> 올해 비과세 (다음 해 6월 1일부터 과세)
 * - 매도완료 & 매도잔금일 > 기준연도-06-01 -> 6월 1일 당시 보유분이므로 올해 과세 대상!
 * - 매도완료 & 매도잔금일 <= 기준연도-06-01 -> 올해 비과세 (매수인 부담)
 * - 미매도 & 취득일 <= 기준연도-06-01 -> 올해 과세 대상
 */
export function evaluateJuneFirstHoldings(
  cases: AuctionCase[],
  entries: LedgerEntry[] = [],
  taxYear: number = new Date().getFullYear()
): JuneFirstEvaluatedHolding[] {
  const cutoffDate = `${taxYear}-06-01`;

  // Extract latest disposal (매도잔금) date per case from ledger entries
  const soldDateByCase = new Map<string, string>();
  for (const e of entries) {
    if (e.auctionCategory === '매도대금(양도/매각)' && e.transactionDate) {
      const prev = soldDateByCase.get(e.caseId);
      if (!prev || e.transactionDate > prev) {
        soldDateByCase.set(e.caseId, e.transactionDate);
      }
    }
  }

  return cases
    .filter((c) => c.assetType === 'real_estate')
    .map((c) => {
      const soldDate = soldDateByCase.get(c.id);
      const base = mapCaseToTaxItem(c, soldDate);
      const acqDate = base.acquisitionDate || '';

      let juneFirstStatus: JuneFirstTaxStatus = 'taxable_holding';
      let isTaxableOnJuneFirst = true;
      let juneFirstBadgeLabel = '6.1 보유 (과세)';
      let juneFirstReason = acqDate
        ? `${acqDate} 취득 · ${taxYear}년 6월 1일 보유 중 → ${taxYear}년 과세 대상`
        : `${taxYear}년 6월 1일 보유 중 → ${taxYear}년 과세 대상`;

      if (acqDate && acqDate > cutoffDate) {
        juneFirstStatus = 'exempt_acquired_after';
        isTaxableOnJuneFirst = false;
        const nextTaxYear =
          Number(acqDate.slice(0, 4)) + (acqDate.slice(5, 10) > '06-01' ? 1 : 0);
        juneFirstBadgeLabel = '6.2 이후 취득 (올해 비과세)';
        juneFirstReason = `${acqDate} 취득(잔금) → ${taxYear}.06.01 이후 취득으로 ${taxYear}년 비과세 (${nextTaxYear}년부터 과세)`;
      } else if (c.status === 'sold' || Boolean(soldDate)) {
        if (soldDate && soldDate > cutoffDate) {
          juneFirstStatus = 'taxable_sold_after';
          isTaxableOnJuneFirst = true;
          juneFirstBadgeLabel = '6.1 이후 매도 (올해 과세)';
          juneFirstReason = `${soldDate} 매도 완료 — ${taxYear}.06.01 당시 소유자이므로 ${taxYear}년 재산세·종부세는 본인 부담`;
        } else if (soldDate && soldDate <= cutoffDate) {
          juneFirstStatus = 'exempt_sold_before';
          isTaxableOnJuneFirst = false;
          const isExactCutoff = soldDate === cutoffDate;
          juneFirstBadgeLabel = isExactCutoff ? '6.1 당일 매도 (비과세)' : '6.1 이전 매도 (비과세)';
          juneFirstReason = isExactCutoff
            ? `${soldDate} 잔금 매도(과세기준일 당일 매수인 귀속) → ${taxYear}년 비과세 (매수인 부담)`
            : `${soldDate} 매도 완료 (${taxYear}.06.01 이전 매도) → ${taxYear}년 비과세 (매수인 부담)`;
        } else {
          juneFirstStatus = 'exempt_sold_before';
          isTaxableOnJuneFirst = false;
          juneFirstBadgeLabel = '매도 완료 (기본 제외)';
          juneFirstReason = `매도 완료 물건 (매도잔금일 장부 미기재 — 6월 2일 이후 매도라면 체크해 과세에 포함하세요)`;
        }
      }

      return {
        ...base,
        taxYear,
        cutoffDate,
        juneFirstStatus,
        isTaxableOnJuneFirst,
        juneFirstBadgeLabel,
        juneFirstReason,
      };
    });
}

// ============================================================================
// 1. 보유부동산에 따른 취득세 계산 (지방세법 제11조 · 제13조의2 · 제13조의3)
// ============================================================================
export function calculateAcquisitionTax(input: AcquisitionTaxInput): AcquisitionTaxResult {
  const wholePrice = Math.max(0, Math.round(input.acquisitionPrice || 0));
  const ownershipSharePct = clampSharePct(input.ownershipSharePct);
  const price = roundWon(wholePrice * (ownershipSharePct / 100));
  const area = Math.max(0, Number(input.exclusiveAreaSqm || 84));
  const isOver85 = area > 85;
  const ownedBefore = Math.max(0, Math.floor(input.ownedHousingCountBefore || 0));
  const resultingHousingCount = input.propertyKind === 'housing' ? ownedBefore + 1 : ownedBefore;
  const advisoryNotes: string[] = [];
  if (ownershipSharePct < 100) {
    advisoryNotes.push(
      `공동명의 내 지분율 ${ownershipSharePct}% 기준 취득가액 ${price.toLocaleString('ko-KR')}원(전체 ${wholePrice.toLocaleString('ko-KR')}원)으로 안분 산출했습니다. (주택 6~9억 비례세율은 전체 주택가액 기준 적용)`
    );
  }

  let baseTaxRate = 0.04;
  let localEducationTaxRate = 0.004;
  let ruralSpecialTaxRate = 0.002;
  let ruleLabel = '주택 외 부동산(상가·오피스텔·토지) 유상취득 표준세율 4.6%';
  let firstTimeDiscount = 0;

  if (input.propertyKind === 'farmland') {
    baseTaxRate = 0.03;
    localEducationTaxRate = 0.002;
    ruralSpecialTaxRate = 0.002;
    ruleLabel = '농지 신규 유상취득 표준세율 3.4% (2년 이상 자경농민은 50% 감면 가능)';
  } else if (input.propertyKind === 'housing') {
    const computeGeneralHousingRate = (p: number) => {
      if (p <= 600_000_000) return 0.01;
      if (p > 900_000_000) return 0.03;
      // 지방세법 제11조 제1항 제8호: (취득당시가액 × 2 / 3억원 - 3) × 1/100 (소수점 5자리 반올림)
      const pct = (p * 2) / 300_000_000 - 3;
      return Math.round(pct * 100) / 10000;
    };

    const isCorporateHeavy = input.isCorporate && !input.isLowPriceUnder100M;
    const isPersonal12Pct =
      !input.isCorporate &&
      !input.isLowPriceUnder100M &&
      ((input.isRegulatedArea && resultingHousingCount >= 3) ||
        (!input.isRegulatedArea && resultingHousingCount >= 4));
    const isPersonal8Pct =
      !input.isCorporate &&
      !input.isLowPriceUnder100M &&
      !isPersonal12Pct &&
      ((input.isRegulatedArea && resultingHousingCount === 2) ||
        (!input.isRegulatedArea && resultingHousingCount === 3));

    if (isCorporateHeavy) {
      baseTaxRate = 0.12;
      localEducationTaxRate = 0.004;
      ruralSpecialTaxRate = isOver85 ? 0.01 : 0.006;
      ruleLabel = '법인 주택 유상취득 중과세율 (취득세 12% + 부가세)';
      advisoryNotes.push('법인의 주택 취득은 보유 수·지역과 무관하게 12% 중과됩니다(공시가격 1억 원 이하 등 예외 시 일반세율).');
    } else if (isPersonal12Pct) {
      baseTaxRate = 0.12;
      localEducationTaxRate = 0.004;
      ruralSpecialTaxRate = isOver85 ? 0.01 : 0.006;
      ruleLabel = input.isRegulatedArea
        ? `조정대상지역 ${resultingHousingCount}주택 중과세율 (12%)`
        : `비조정대상지역 ${resultingHousingCount}주택 중과세율 (12%)`;
    } else if (isPersonal8Pct) {
      baseTaxRate = 0.08;
      localEducationTaxRate = 0.004;
      ruralSpecialTaxRate = isOver85 ? 0.01 : 0.006;
      ruleLabel = input.isRegulatedArea
        ? '조정대상지역 2주택 중과세율 (8%)'
        : '비조정대상지역 3주택 중과세율 (8%)';
      advisoryNotes.push('일시적 2주택(종전주택 3년 이내 처분) 요건 충족 시 일반세율(1~3%) 적용이 가능합니다.');
    } else {
      baseTaxRate = computeGeneralHousingRate(wholePrice);
      localEducationTaxRate = Math.round(baseTaxRate * 0.1 * 100000) / 100000;
      ruralSpecialTaxRate = isOver85 ? 0.002 : 0;
      ruleLabel = input.isLowPriceUnder100M
        ? `공시가격 1억 이하 중과 제외 → 일반 주택세율 (${(baseTaxRate * 100).toFixed(2)}%)`
        : `${input.isRegulatedArea ? '조정대상지역' : '비조정대상지역'} ${resultingHousingCount}주택 일반세율 (${(baseTaxRate * 100).toFixed(2)}%)`;
      if (!isOver85) {
        advisoryNotes.push('전용면적 85㎡ 이하 일반세율 주택은 농어촌특별세가 비과세(0원)됩니다.');
      }
      if (
        !input.isCorporate &&
        resultingHousingCount === 1 &&
        wholePrice <= 1_200_000_000 &&
        (input.firstTimeReliefLimit || 0) > 0
      ) {
        firstTimeDiscount = Math.min(roundWon(price * baseTaxRate), Math.round(input.firstTimeReliefLimit || 0));
        advisoryNotes.push(`생애최초 주택 취득세 감면(${firstTimeDiscount.toLocaleString('ko-KR')}원 한도)이 반영되었습니다.`);
      }
    }
  } else {
    if (input.isCorporate) {
      advisoryNotes.push('수도권 과밀억제권역 내 설립 5년 이내 법인의 본점/사업용 부동산 취득 시 중과세율(최대 9.4%) 여부를 별도 확인하세요.');
    }
    advisoryNotes.push('상가·오피스텔·토지는 보유 주택 수와 무관하게 표준세율 4.6%(취득세 4% + 지방교육세 0.4% + 농특세 0.2%)가 적용됩니다.');
  }

  const rawAcquisitionTax = roundWon(price * baseTaxRate);
  const acquisitionTax = Math.max(0, rawAcquisitionTax - firstTimeDiscount);
  const localEducationTax = roundWon(price * localEducationTaxRate);
  const ruralSpecialTax = roundWon(price * ruralSpecialTaxRate);
  const totalTax = acquisitionTax + localEducationTax + ruralSpecialTax;
  const effectiveRate = price > 0 ? totalTax / price : 0;
  const filingDeadline = input.acquisitionDate ? addDaysISO(input.acquisitionDate, 60) : undefined;

  if (filingDeadline) {
    advisoryNotes.push(`취득일(${input.acquisitionDate})로부터 60일 이내(${filingDeadline}) 위택스(Wetax) 또는 시·군·구청에 신고·납부해야 무신고가산세(20%)를 피할 수 있습니다.`);
  }

  return {
    taxableBase: price,
    ownershipSharePct,
    resultingHousingCount,
    baseTaxRate,
    localEducationTaxRate,
    ruralSpecialTaxRate,
    acquisitionTax,
    localEducationTax,
    ruralSpecialTax,
    firstTimeDiscount,
    totalTax,
    effectiveRate,
    ruleLabel,
    advisoryNotes,
    filingDeadline,
  };
}

// ============================================================================
// 2. 보유부동산에 따른 재산세 계산 (2026년 지방세법 · 1세대1주택 특례 반영)
// ============================================================================
function calcHousingPropertyBaseTax(taxBase: number, isSpecialUnder900M: boolean): number {
  const b = Math.max(0, taxBase);
  if (isSpecialUnder900M) {
    // 1세대 1주택 공시가격 9억 이하 특례세율 (-0.05%p)
    if (b <= 60_000_000) return roundWon(b * 0.0005);
    if (b <= 150_000_000) return roundWon(30_000 + (b - 60_000_000) * 0.001);
    if (b <= 300_000_000) return roundWon(120_000 + (b - 150_000_000) * 0.002);
    return roundWon(420_000 + (b - 300_000_000) * 0.0035);
  }
  // 일반 주택 표준세율 (지방세법 제111조)
  if (b <= 60_000_000) return roundWon(b * 0.001);
  if (b <= 150_000_000) return roundWon(b * 0.0015 - 30_000);
  if (b <= 300_000_000) return roundWon(b * 0.0025 - 180_000);
  return roundWon(b * 0.004 - 630_000);
}

function calcSeparateLandPropertyBaseTax(taxBase: number): number {
  const b = Math.max(0, taxBase);
  if (b <= 200_000_000) return roundWon(b * 0.002);
  if (b <= 1_000_000_000) return roundWon(400_000 + (b - 200_000_000) * 0.003);
  return roundWon(2_800_000 + (b - 1_000_000_000) * 0.004);
}

function calcGeneralLandPropertyBaseTax(taxBase: number): number {
  const b = Math.max(0, taxBase);
  if (b <= 50_000_000) return roundWon(b * 0.002);
  if (b <= 100_000_000) return roundWon(100_000 + (b - 50_000_000) * 0.003);
  return roundWon(250_000 + (b - 100_000_000) * 0.005);
}

export function calculatePropertyTaxPortfolio(
  holdings: HeldPropertyTaxItem[],
  options: {
    isCorporate: boolean;
    isSingleHouseholdOneHouse: boolean;
    includeUrbanAreaTax?: boolean;
  }
): PropertyTaxPortfolioSummary {
  const includeUrban = options.includeUrbanAreaTax ?? true;
  const housingHoldings = holdings.filter((h) => h.kind === 'housing');
  const oneHouseEligible =
    !options.isCorporate && options.isSingleHouseholdOneHouse && housingHoldings.length === 1;

  const rows: PropertyTaxRowResult[] = holdings.map((h) => {
    let fairMarketRatio = 0.7;
    let isOneHouseSpecial = false;

    if (h.kind === 'housing') {
      if (oneHouseEligible) {
        // 2026년 지방세법 시행령 제109조: 1세대 1주택 공정시장가액비율 43% / 44% / 45%
        fairMarketRatio =
          h.officialPrice <= 300_000_000 ? 0.43 : h.officialPrice <= 600_000_000 ? 0.44 : 0.45;
        isOneHouseSpecial = h.officialPrice <= 900_000_000;
      } else {
        fairMarketRatio = 0.6;
      }
    }

    const sharePct = clampSharePct(h.ownershipSharePct);
    const shareRatio = sharePct / 100;
    const myOfficialPriceShare = roundWon(h.officialPrice * shareRatio);
    const wholeTaxBase = roundWon(h.officialPrice * fairMarketRatio);
    let wholeBasePropertyTax = 0;

    if (h.kind === 'housing') {
      wholeBasePropertyTax = calcHousingPropertyBaseTax(wholeTaxBase, isOneHouseSpecial);
    } else if (h.kind === 'commercial_officetel') {
      wholeBasePropertyTax = roundWon(wholeTaxBase * 0.0025);
    } else if (h.kind === 'land_separate') {
      wholeBasePropertyTax = calcSeparateLandPropertyBaseTax(wholeTaxBase);
    } else if (h.kind === 'farmland') {
      wholeBasePropertyTax = roundWon(wholeTaxBase * 0.0007); // 분리과세 농지 0.07%
    } else {
      wholeBasePropertyTax = calcGeneralLandPropertyBaseTax(wholeTaxBase);
    }

    const wholeUrbanAreaTax =
      includeUrban && h.kind !== 'farmland' ? roundWon(wholeTaxBase * 0.0014) : 0;

    // 지방세법상 재산세는 물건 전체 과표로 산출한 뒤 공유지분 비율대로 각 공유자에게 안분 부과
    const taxBase = roundWon(wholeTaxBase * shareRatio);
    const basePropertyTax = roundWon(wholeBasePropertyTax * shareRatio);
    const urbanAreaTax = roundWon(wholeUrbanAreaTax * shareRatio);
    const localEducationTax = roundWon(basePropertyTax * 0.2);
    const totalPropertyTax = basePropertyTax + urbanAreaTax + localEducationTax;

    let julyDue = 0;
    let septemberDue = 0;
    let isJulyLumpSum = false;

    if (h.kind === 'housing') {
      if (basePropertyTax <= 200_000) {
        julyDue = totalPropertyTax;
        septemberDue = 0;
        isJulyLumpSum = true;
      } else {
        julyDue = Math.floor(totalPropertyTax / 2);
        septemberDue = totalPropertyTax - julyDue;
      }
    } else if (h.kind === 'commercial_officetel') {
      julyDue = totalPropertyTax;
      septemberDue = 0;
    } else {
      julyDue = 0;
      septemberDue = totalPropertyTax;
    }

    return {
      caseId: h.caseId,
      title: h.title,
      kind: h.kind,
      officialPrice: h.officialPrice,
      ownershipSharePct: sharePct,
      myOfficialPriceShare,
      isEstimatedOfficialPrice: h.isEstimatedOfficialPrice,
      fairMarketRatio,
      taxBase,
      basePropertyTax,
      urbanAreaTax,
      localEducationTax,
      totalPropertyTax,
      julyDue,
      septemberDue,
      isOneHouseSpecial,
      isJulyLumpSum,
    };
  });

  return {
    totalOfficialPrice: rows.reduce((s, r) => s + r.myOfficialPriceShare, 0),
    housingCount: housingHoldings.length,
    isOneHouseSpecialApplied: oneHouseEligible,
    rows,
    totalBasePropertyTax: rows.reduce((s, r) => s + r.basePropertyTax, 0),
    totalUrbanAreaTax: rows.reduce((s, r) => s + r.urbanAreaTax, 0),
    totalLocalEducationTax: rows.reduce((s, r) => s + r.localEducationTax, 0),
    totalAnnualPropertyTax: rows.reduce((s, r) => s + r.totalPropertyTax, 0),
    totalJulyDue: rows.reduce((s, r) => s + r.julyDue, 0),
    totalSeptemberDue: rows.reduce((s, r) => s + r.septemberDue, 0),
  };
}

// ============================================================================
// 3. 보유부동산에 따른 종합부동산세 계산 (2026년 국세청 종부세 요약표 기준)
// ============================================================================
function calcZongbuHousing2OrLess(taxBase: number): number {
  const b = Math.max(0, taxBase);
  if (b <= 300_000_000) return roundWon(b * 0.005);
  if (b <= 600_000_000) return roundWon(b * 0.007 - 600_000);
  if (b <= 1_200_000_000) return roundWon(b * 0.01 - 2_400_000);
  if (b <= 2_500_000_000) return roundWon(b * 0.013 - 6_000_000);
  if (b <= 5_000_000_000) return roundWon(b * 0.015 - 11_000_000);
  if (b <= 9_400_000_000) return roundWon(b * 0.02 - 36_000_000);
  return roundWon(b * 0.027 - 101_800_000);
}

function calcZongbuHousing3OrMore(taxBase: number): number {
  const b = Math.max(0, taxBase);
  if (b <= 300_000_000) return roundWon(b * 0.005);
  if (b <= 600_000_000) return roundWon(b * 0.007 - 600_000);
  if (b <= 1_200_000_000) return roundWon(b * 0.01 - 2_400_000);
  if (b <= 2_500_000_000) return roundWon(b * 0.02 - 14_400_000);
  if (b <= 5_000_000_000) return roundWon(b * 0.03 - 39_400_000);
  if (b <= 9_400_000_000) return roundWon(b * 0.04 - 89_400_000);
  return roundWon(b * 0.05 - 183_400_000);
}

function calcZongbuGeneralLand(taxBase: number): number {
  const b = Math.max(0, taxBase);
  if (b <= 1_500_000_000) return roundWon(b * 0.01);
  if (b <= 4_500_000_000) return roundWon(b * 0.02 - 15_000_000);
  return roundWon(b * 0.03 - 60_000_000);
}

function calcZongbuSeparateLand(taxBase: number): number {
  const b = Math.max(0, taxBase);
  if (b <= 20_000_000_000) return roundWon(b * 0.005);
  if (b <= 40_000_000_000) return roundWon(b * 0.006 - 20_000_000);
  return roundWon(b * 0.007 - 60_000_000);
}

export function calculateComprehensiveTaxPortfolio(
  holdings: HeldPropertyTaxItem[],
  options: ComprehensiveTaxOptions
): ComprehensiveTaxSummary {
  const allHousing = holdings.filter((h) => h.kind === 'housing');
  const taxableHousing = allHousing.filter((h) => !h.zongbuExcluded);
  const excludedHousingCount = allHousing.length - taxableHousing.length;

  const extraCount = Math.max(0, Math.floor(options.extraOwnedHousingCount || 0));
  const extraPrice = Math.max(0, Math.round(options.extraHousingOfficialPrice || 0));
  const taxableHousingCount = taxableHousing.length + extraCount;
  // 종부세는 인별 합산 과세: 공동명의 시 내 지분율에 해당하는 공시가격만 합산
  const totalHousingOfficialPrice =
    taxableHousing.reduce(
      (s, h) => s + roundWon(h.officialPrice * (clampSharePct(h.ownershipSharePct) / 100)),
      0
    ) + extraPrice;

  const isOneHouse =
    !options.isCorporate && options.isSingleHouseholdOneHouse && taxableHousingCount === 1;
  const housingBasicDeduction = options.isCorporate
    ? 0
    : isOneHouse
      ? 1_200_000_000
      : 900_000_000;
  const housingFairMarketRatio = Math.min(1, Math.max(0.4, options.housingFairMarketRatio || 0.6));

  const excessHousing = Math.max(0, totalHousingOfficialPrice - housingBasicDeduction);
  const housingTaxBase = roundWon(excessHousing * housingFairMarketRatio);

  let housingGrossTax = 0;
  let rateRegimeLabel = '개인 2주택 이하 일반세율 (0.5%~2.7%)';

  if (options.isCorporate) {
    if (taxableHousingCount >= 3) {
      housingGrossTax = roundWon(housingTaxBase * 0.05);
      rateRegimeLabel = '법인 3주택 이상 단일세율 5.0% (기본공제 0원)';
    } else {
      housingGrossTax = roundWon(housingTaxBase * 0.027);
      rateRegimeLabel = '법인 2주택 이하 단일세율 2.7% (기본공제 0원)';
    }
  } else if (taxableHousingCount >= 3 && housingTaxBase > 1_200_000_000) {
    housingGrossTax = calcZongbuHousing3OrMore(housingTaxBase);
    rateRegimeLabel = '개인 3주택 이상 중과세율 (과표 12억 초과 2.0%~5.0%)';
  } else {
    housingGrossTax = calcZongbuHousing2OrLess(housingTaxBase);
    rateRegimeLabel = isOneHouse
      ? '개인 1세대 1주택 (12억 공제 · 0.5%~2.7% + 연령·보유 공제)'
      : '개인 2주택 이하 일반세율 (인별 9억 공제 · 0.5%~2.7%)';
  }

  // 공제할 재산세액 (중복분 재산세액 표준 근사 산식: 종부세 과표 × 재산세 공정비율 × 주택 표준세율 0.4% 비례)
  const propFairRatioForCredit = isOneHouse ? 0.45 : 0.6;
  const housingPropertyTaxCredit =
    housingTaxBase > 0
      ? Math.min(housingGrossTax, roundWon(housingTaxBase * propFairRatioForCredit * 0.004))
      : 0;
  const afterPropCredit = Math.max(0, housingGrossTax - housingPropertyTaxCredit);

  // 1세대 1주택 고령자·장기보유 세액공제 (합산 한도 80%)
  const housingAgeCreditRate = !isOneHouse
    ? 0
    : options.ownerAge >= 70
      ? 0.4
      : options.ownerAge >= 65
        ? 0.3
        : options.ownerAge >= 60
          ? 0.2
          : 0;
  const housingHoldingCreditRate = !isOneHouse
    ? 0
    : options.holdingYears >= 15
      ? 0.5
      : options.holdingYears >= 10
        ? 0.4
        : options.holdingYears >= 5
          ? 0.2
          : 0;
  const housingCombinedCreditRate = Math.min(0.8, housingAgeCreditRate + housingHoldingCreditRate);
  const housingSpecialTaxCredit = roundWon(afterPropCredit * housingCombinedCreditRate);
  const housingNetZongbuTax = Math.max(0, afterPropCredit - housingSpecialTaxCredit);

  // Land Zongbu (종합합산 5억 공제 / 별도합산 80억 공제, 공정시장가액비율 100%, 내 지분 합산)
  const generalLandOfficialPrice = holdings
    .filter((h) => h.kind === 'land_general' && !h.zongbuExcluded)
    .reduce((s, h) => s + roundWon(h.officialPrice * (clampSharePct(h.ownershipSharePct) / 100)), 0);
  const generalLandTaxBase = Math.max(0, generalLandOfficialPrice - 500_000_000);
  const generalLandGross = generalLandTaxBase > 0 ? calcZongbuGeneralLand(generalLandTaxBase) : 0;
  const generalLandPropCredit = generalLandTaxBase > 0 ? roundWon(generalLandTaxBase * 0.7 * 0.005) : 0;
  const generalLandZongbuTax = Math.max(0, generalLandGross - generalLandPropCredit);

  const separateLandOfficialPrice = holdings
    .filter((h) => h.kind === 'land_separate' && !h.zongbuExcluded)
    .reduce((s, h) => s + roundWon(h.officialPrice * (clampSharePct(h.ownershipSharePct) / 100)), 0);
  const separateLandTaxBase = Math.max(0, separateLandOfficialPrice - 8_000_000_000);
  const separateLandGross = separateLandTaxBase > 0 ? calcZongbuSeparateLand(separateLandTaxBase) : 0;
  const separateLandPropCredit = separateLandTaxBase > 0 ? roundWon(separateLandTaxBase * 0.7 * 0.004) : 0;
  const separateLandZongbuTax = Math.max(0, separateLandGross - separateLandPropCredit);

  const totalZongbuBaseTax = housingNetZongbuTax + generalLandZongbuTax + separateLandZongbuTax;
  const ruralSpecialTax = roundWon(totalZongbuBaseTax * 0.2);
  const totalZongbuDue = totalZongbuBaseTax + ruralSpecialTax;
  const canInstallment = totalZongbuBaseTax > 2_500_000;
  const installmentNote = canInstallment
    ? totalZongbuBaseTax <= 5_000_000
      ? `납부세액 250만 원 초과로 ${(totalZongbuBaseTax - 2_500_000).toLocaleString('ko-KR')}원까지 6개월 이내 무이자 분납 가능`
      : `납부세액 500만 원 초과로 50%(${Math.round(totalZongbuBaseTax * 0.5).toLocaleString('ko-KR')}원)까지 6개월 이내 무이자 분납 가능`
    : '납부할 종부세 본세가 250만 원 이하이므로 12월 15일까지 일시 납부 대상입니다.';

  return {
    taxableHousingCount,
    excludedHousingCount,
    totalHousingOfficialPrice,
    housingBasicDeduction,
    housingFairMarketRatio,
    housingTaxBase,
    housingGrossTax,
    housingPropertyTaxCredit,
    housingAgeCreditRate,
    housingHoldingCreditRate,
    housingCombinedCreditRate,
    housingSpecialTaxCredit,
    housingNetZongbuTax,
    generalLandOfficialPrice,
    generalLandTaxBase,
    generalLandZongbuTax,
    separateLandOfficialPrice,
    separateLandTaxBase,
    separateLandZongbuTax,
    totalZongbuBaseTax,
    ruralSpecialTax,
    totalZongbuDue,
    isTaxable: totalZongbuDue > 0,
    canInstallment,
    installmentNote,
    rateRegimeLabel,
  };
}

// ============================================================================
// 4. 취득세 · 재산세 · 종부세 연간 알림 스케줄 및 .ics 캘린더 생성
// ============================================================================
function nextAnnualDate(todayISO: string, month: number, day: number): string {
  const year = Number(todayISO.slice(0, 4)) || new Date().getFullYear();
  const mm = String(month).padStart(2, '0');
  const dd = String(day).padStart(2, '0');
  const candidate = `${year}-${mm}-${dd}`;
  if (diffDaysFromISO(todayISO, candidate) >= 0) return candidate;
  return `${year + 1}-${mm}-${dd}`;
}

function classifyUrgency(dDay: number): 'urgent' | 'upcoming' | 'scheduled' {
  if (dDay <= 14) return 'urgent';
  if (dDay <= 45) return 'upcoming';
  return 'scheduled';
}

function formatDDay(dDay: number): string {
  if (dDay === 0) return 'D-Day';
  if (dDay < 0) return `D+${Math.abs(dDay)} (기한경과)`;
  return `D-${dDay}`;
}

export function buildRealEstateTaxAlerts(params: {
  holdings: HeldPropertyTaxItem[];
  cases: AuctionCase[];
  profile: UserProfile | null;
  propertyTax: PropertyTaxPortfolioSummary;
  zongbu: ComprehensiveTaxSummary;
  todayISO: string;
}): RealEstateTaxAlertItem[] {
  const { holdings, cases, profile, propertyTax, zongbu, todayISO } = params;
  const alerts: RealEstateTaxAlertItem[] = [];
  const isCorporate = profile?.businessType === 'corporate' || profile?.businessType === 'corporate_exempt';

  // A) Acquisition tax 60-day deadlines for recently acquired real-estate cases
  const realEstateCases = cases.filter((c) => c.assetType === 'real_estate' && c.status !== 'sold');
  for (const c of realEstateCases) {
    const baseDate = c.balanceDueDate || c.bidDate;
    if (!baseDate) continue;
    const deadline = addDaysISO(baseDate, 60);
    if (!deadline) continue;
    const dDay = diffDaysFromISO(todayISO, deadline);
    if (dDay >= -14 && dDay <= 75) {
      const est = calculateAcquisitionTax({
        propertyKind: inferRealEstateTaxKind(c),
        acquisitionPrice: Number(c.winningBidAmount || c.metadata?.appraisalAmount || 0),
        exclusiveAreaSqm: Number(c.metadata?.exclusiveAreaSqm || 84),
        isCorporate,
        ownedHousingCountBefore: Math.max(0, holdings.filter((h) => h.kind === 'housing').length - 1),
        isRegulatedArea: Boolean(c.metadata?.isRegulatedArea),
        isLowPriceUnder100M: false,
        acquisitionDate: baseDate,
      });
      alerts.push({
        id: `alert_acq_${c.id}`,
        category: 'acquisition',
        urgency: classifyUrgency(dDay),
        title: `[취득세 60일 기한] ${c.title}`,
        dueDate: deadline,
        dDay,
        dDayLabel: formatDDay(dDay),
        estimatedAmount: est.totalTax,
        description: `취득(잔금)일 ${baseDate} 기준 60일 이내 위택스(Wetax) 또는 관할 시·군·구청 취득세 신고·납부 마감일입니다.`,
        actionTip: `예상 취득세 합계 약 ${est.totalTax.toLocaleString('ko-KR')}원 (${est.ruleLabel})`,
      });
    }
  }

  if (holdings.length > 0) {
    // B) June 1 annual tax ownership cutoff alert
    const june1 = nextAnnualDate(todayISO, 6, 1);
    const dJune1 = diffDaysFromISO(todayISO, june1);
    alerts.push({
      id: `alert_cutoff_${june1}`,
      category: 'cutoff',
      urgency: classifyUrgency(dJune1),
      title: '재산세·종부세 과세기준일 (매년 6월 1일)',
      dueDate: june1,
      dDay: dJune1,
      dDayLabel: formatDDay(dJune1),
      description: `현재 보유 부동산 ${holdings.length}건 기준, 6월 1일 소유자에게 당해 연도 재산세 및 종합부동산세가 부과됩니다.`,
      actionTip: '매도 예정 물건은 5월 31일 이전 잔금 청산(또는 등기 이전) 시 당해 연도 보유세를 절감할 수 있습니다.',
    });

    // C) July Property Tax (7/16 ~ 7/31)
    if (propertyTax.totalJulyDue > 0) {
      const july31 = nextAnnualDate(todayISO, 7, 31);
      const dJuly = diffDaysFromISO(todayISO, july31);
      alerts.push({
        id: `alert_prop_july_${july31}`,
        category: 'property',
        urgency: classifyUrgency(dJuly),
        title: '7월 재산세 정기분 납부 마감 (주택 1/2 · 건축물 전액)',
        dueDate: july31,
        dDay: dJuly,
        dDayLabel: formatDDay(dJuly),
        estimatedAmount: propertyTax.totalJulyDue,
        description: `납부기간 ${july31.slice(0, 4)}.07.16 ~ 07.31 · 주택 본세 20만 원 이하 물건은 7월 일시납 대상입니다.`,
        actionTip: '위택스(Wetax) 또는 서울시 ETAX에서 고지서 확인 후 납부하고 영수증을 [세무장부 > 세금과공과]에 기장하세요.',
      });
    }

    // D) September Property Tax (9/16 ~ 9/30)
    if (propertyTax.totalSeptemberDue > 0) {
      const sep30 = nextAnnualDate(todayISO, 9, 30);
      const dSep = diffDaysFromISO(todayISO, sep30);
      alerts.push({
        id: `alert_prop_sep_${sep30}`,
        category: 'property',
        urgency: classifyUrgency(dSep),
        title: '9월 재산세 정기분 납부 마감 (주택 나머지 1/2 · 토지 전액)',
        dueDate: sep30,
        dDay: dSep,
        dDayLabel: formatDDay(dSep),
        estimatedAmount: propertyTax.totalSeptemberDue,
        description: `납부기간 ${sep30.slice(0, 4)}.09.16 ~ 09.30 · 보유 주택 2기분 및 토지 재산세 납부 기한입니다.`,
        actionTip: '납부 완료 후 영수증을 촬영해 [세금과공과] 필요경비로 기장하세요.',
      });
    }

    // E) September Zongbu Exclusion Filing (9/16 ~ 9/30)
    const sep30Excl = nextAnnualDate(todayISO, 9, 30);
    const dExcl = diffDaysFromISO(todayISO, sep30Excl);
    alerts.push({
      id: `alert_zongbu_excl_${sep30Excl}`,
      category: 'zongbu',
      urgency: classifyUrgency(dExcl),
      title: '종부세 합산배제 · 과세특례 신고 마감 (9/16 ~ 9/30)',
      dueDate: sep30Excl,
      dDay: dExcl,
      dDayLabel: formatDDay(dExcl),
      description: '등록 임대주택, 사원용 주택, 주택신축판매업 재고주택 등은 9월 30일까지 홈택스에서 합산배제 신고 시 종부세가 면제됩니다.',
      actionTip: '최초 1회 신고 후 변동이 없으면 자동 유지되지만, 신규 취득·매도 물건은 반드시 추가/제외 신고하세요.',
    });

    // F) December Comprehensive Real Estate Tax (12/1 ~ 12/15)
    const dec15 = nextAnnualDate(todayISO, 12, 15);
    const dDec = diffDaysFromISO(todayISO, dec15);
    alerts.push({
      id: `alert_zongbu_due_${dec15}`,
      category: 'zongbu',
      urgency: zongbu.isTaxable ? classifyUrgency(dDec) : 'scheduled',
      title: zongbu.isTaxable
        ? '종합부동산세 정기분 납부 마감 (12/1 ~ 12/15)'
        : '종합부동산세 과세 여부 확인 기간 (12/1 ~ 12/15)',
      dueDate: dec15,
      dDay: dDec,
      dDayLabel: formatDDay(dDec),
      estimatedAmount: zongbu.totalZongbuDue,
      description: zongbu.isTaxable
        ? `납부기간 ${dec15.slice(0, 4)}.12.01 ~ 12.15 · 예상 종부세(농특세 포함) ${zongbu.totalZongbuDue.toLocaleString('ko-KR')}원`
        : '현재 입력된 공시가격 기준 기본공제 범위 이내로 종부세 비과세(0원) 예상입니다.',
      actionTip: zongbu.isTaxable ? zongbu.installmentNote : '타인 명의 외 본인 명의 미등록 주택이 있다면 상단 추가 주택란에 입력해 합산 검증하세요.',
    });
  }

  return alerts.sort((a, b) => a.dDay - b.dDay);
}

/** Generate standard RFC 5545 .ics calendar file for 1-click Google / Apple Calendar reminders */
export function generateTaxAlertsIcs(alerts: RealEstateTaxAlertItem[], businessName: string): string {
  const safeBiz = (businessName || '부동산 장부').replace(/[\r\n,;]/g, ' ');
  const nowStamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Budongsan Ledger//Korean Real Estate Tax Alerts//KO',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${safeBiz} 세금 납부 알림`,
  ];

  for (const a of alerts) {
    const dt = a.dueDate.replace(/-/g, '');
    const amtText =
      typeof a.estimatedAmount === 'number' && a.estimatedAmount > 0
        ? ` (예상 ${a.estimatedAmount.toLocaleString('ko-KR')}원)`
        : '';
    const summary = `[부동산 장부] ${a.title}${amtText}`.replace(/[\r\n]/g, ' ');
    const desc = `${a.description}\\n${a.actionTip}`.replace(/[\r\n]/g, ' ');
    lines.push(
      'BEGIN:VEVENT',
      `UID:${a.id}@budongsan-ledger`,
      `DTSTAMP:${nowStamp}`,
      `DTSTART;VALUE=DATE:${dt}`,
      `SUMMARY:${summary}`,
      `DESCRIPTION:${desc}`,
      'BEGIN:VALARM',
      'TRIGGER:-P7D',
      'ACTION:DISPLAY',
      `DESCRIPTION:${summary} (7일 전 알림)`,
      'END:VALARM',
      'BEGIN:VALARM',
      'TRIGGER:-P1D',
      'ACTION:DISPLAY',
      `DESCRIPTION:${summary} (내일 마감)`,
      'END:VALARM',
      'END:VEVENT'
    );
  }

  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}
