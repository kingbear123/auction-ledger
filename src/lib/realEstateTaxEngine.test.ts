import { describe, expect, test } from 'bun:test';
import {
  buildHeldRealEstatePortfolio,
  buildRealEstateTaxAlerts,
  calculateAcquisitionTax,
  calculateComprehensiveTaxPortfolio,
  calculatePropertyTaxPortfolio,
  evaluateJuneFirstHoldings,
  generateTaxAlertsIcs,
  type HeldPropertyTaxItem,
} from './realEstateTaxEngine';
import { buildVirtualDemoDataset } from './demoDataset';

describe('2026 Korean Real-Estate Tax Engine (취득세 · 재산세 · 종부세 · 알림)', () => {
  test('RT-1: Acquisition tax computes 1-house (1~3%), regulated 2-house (8%), 3-house/corp (12%), and commercial (4.6%) accurately', () => {
    // 1주택 5억 84㎡ (비조정) -> 1% + 교육세 0.1% + 농특세 0% = 550만 원
    const oneHouse = calculateAcquisitionTax({
      propertyKind: 'housing',
      acquisitionPrice: 500_000_000,
      exclusiveAreaSqm: 84,
      isCorporate: false,
      ownedHousingCountBefore: 0,
      isRegulatedArea: false,
      isLowPriceUnder100M: false,
      acquisitionDate: '2026-06-01',
    });
    expect(oneHouse.baseTaxRate).toBe(0.01);
    expect(oneHouse.acquisitionTax).toBe(5_000_000);
    expect(oneHouse.localEducationTax).toBe(500_000);
    expect(oneHouse.ruralSpecialTax).toBe(0);
    expect(oneHouse.totalTax).toBe(5_500_000);
    expect(oneHouse.filingDeadline).toBe('2026-07-31');

    // 1주택 7.5억 84㎡ -> 비례구간 정확히 2.00%
    const midHouse = calculateAcquisitionTax({
      propertyKind: 'housing',
      acquisitionPrice: 750_000_000,
      exclusiveAreaSqm: 84,
      isCorporate: false,
      ownedHousingCountBefore: 0,
      isRegulatedArea: false,
      isLowPriceUnder100M: false,
    });
    expect(midHouse.baseTaxRate).toBe(0.02);
    expect(midHouse.acquisitionTax).toBe(15_000_000);

    // 조정대상지역 2주택 (보유 1채 + 신규 1채) -> 8% 중과
    const regTwoHouse = calculateAcquisitionTax({
      propertyKind: 'housing',
      acquisitionPrice: 800_000_000,
      exclusiveAreaSqm: 84,
      isCorporate: false,
      ownedHousingCountBefore: 1,
      isRegulatedArea: true,
      isLowPriceUnder100M: false,
    });
    expect(regTwoHouse.baseTaxRate).toBe(0.08);
    expect(regTwoHouse.totalTax).toBe(72_000_000); // 8% + 0.4% + 0.6% = 9.0%

    // 법인 주택 취득 -> 12% 중과
    const corpHouse = calculateAcquisitionTax({
      propertyKind: 'housing',
      acquisitionPrice: 400_000_000,
      exclusiveAreaSqm: 84,
      isCorporate: true,
      ownedHousingCountBefore: 0,
      isRegulatedArea: false,
      isLowPriceUnder100M: false,
    });
    expect(corpHouse.baseTaxRate).toBe(0.12);
    expect(corpHouse.totalTax).toBe(52_000_000); // 12% + 0.4% + 0.6% = 13.0%

    // 상가/오피스텔 -> 4.6%
    const commercial = calculateAcquisitionTax({
      propertyKind: 'commercial_officetel',
      acquisitionPrice: 300_000_000,
      exclusiveAreaSqm: 60,
      isCorporate: false,
      ownedHousingCountBefore: 3,
      isRegulatedArea: true,
      isLowPriceUnder100M: false,
    });
    expect(commercial.totalTax).toBe(13_800_000);
  });

  test('RT-2: Property tax applies 2026 1-house fair market ratio (43~45% & -0.05%p) vs multi-house 60% and July/Sep split', () => {
    const singleItem: HeldPropertyTaxItem[] = [
      {
        caseId: 'c1',
        caseNumber: '2026타경100',
        title: '서울 아파트',
        address: '서울특별시 마포구',
        kind: 'housing',
        acquisitionPrice: 700_000_000,
        officialPrice: 500_000_000,
        isEstimatedOfficialPrice: false,
        exclusiveAreaSqm: 84,
        isRegulatedArea: false,
        zongbuExcluded: false,
        ownershipSharePct: 100,
        status: 'holding',
      },
    ];

    const oneHouseProp = calculatePropertyTaxPortfolio(singleItem, {
      isCorporate: false,
      isSingleHouseholdOneHouse: true,
      includeUrbanAreaTax: true,
    });
    expect(oneHouseProp.rows[0].fairMarketRatio).toBe(0.44); // 3억~6억 1주택 44%
    expect(oneHouseProp.rows[0].isOneHouseSpecial).toBe(true);
    expect(oneHouseProp.totalJulyDue + oneHouseProp.totalSeptemberDue).toBe(
      oneHouseProp.totalAnnualPropertyTax
    );

    const generalProp = calculatePropertyTaxPortfolio(singleItem, {
      isCorporate: false,
      isSingleHouseholdOneHouse: false,
      includeUrbanAreaTax: true,
    });
    expect(generalProp.rows[0].fairMarketRatio).toBe(0.6);
    expect(generalProp.totalAnnualPropertyTax).toBeGreaterThan(oneHouseProp.totalAnnualPropertyTax);
  });

  test('RT-3: Comprehensive Real Estate Tax (종부세) enforces 9억/12억/법인0원 deductions, 합산배제, and 20% 농특세', () => {
    const twoHomes: HeldPropertyTaxItem[] = [
      {
        caseId: 'h1',
        caseNumber: '1',
        title: '강남 아파트',
        address: '서울특별시 강남구',
        kind: 'housing',
        acquisitionPrice: 1_500_000_000,
        officialPrice: 1_100_000_000,
        isEstimatedOfficialPrice: false,
        exclusiveAreaSqm: 84,
        isRegulatedArea: true,
        zongbuExcluded: false,
        ownershipSharePct: 100,
        status: 'holding',
      },
      {
        caseId: 'h2',
        caseNumber: '2',
        title: '임대 등록 빌라',
        address: '경기도 성남시',
        kind: 'housing',
        acquisitionPrice: 400_000_000,
        officialPrice: 300_000_000,
        isEstimatedOfficialPrice: false,
        exclusiveAreaSqm: 59,
        isRegulatedArea: false,
        zongbuExcluded: true,
        ownershipSharePct: 100,
        status: 'holding',
      },
    ];

    // 합산배제 1건 제외 -> 1주택 단독 12억 공제 -> 공시가격 11억이므로 비과세!
    const excludedRes = calculateComprehensiveTaxPortfolio(twoHomes, {
      isCorporate: false,
      isSingleHouseholdOneHouse: true,
      ownerAge: 45,
      holdingYears: 5,
      housingFairMarketRatio: 0.6,
      extraOwnedHousingCount: 0,
      extraHousingOfficialPrice: 0,
    });
    expect(excludedRes.taxableHousingCount).toBe(1);
    expect(excludedRes.excludedHousingCount).toBe(1);
    expect(excludedRes.housingBasicDeduction).toBe(1_200_000_000);
    expect(excludedRes.totalZongbuDue).toBe(0);

    // 법인은 기본공제 0원 + 단일 2.7% 과세 -> 종부세 및 20% 농특세 발생
    const corpRes = calculateComprehensiveTaxPortfolio(twoHomes, {
      isCorporate: true,
      isSingleHouseholdOneHouse: false,
      ownerAge: 45,
      holdingYears: 5,
      housingFairMarketRatio: 0.6,
      extraOwnedHousingCount: 0,
      extraHousingOfficialPrice: 0,
    });
    expect(corpRes.housingBasicDeduction).toBe(0);
    expect(corpRes.isTaxable).toBe(true);
    expect(corpRes.ruralSpecialTax).toBe(Math.round(corpRes.totalZongbuBaseTax * 0.2));
    expect(corpRes.totalZongbuDue).toBe(corpRes.totalZongbuBaseTax + corpRes.ruralSpecialTax);
    expect(corpRes.canInstallment).toBe(true);
  });

  test('RT-4: Tax alerts and .ics calendar generation produce valid scheduled reminders for held portfolio', () => {
    const demo = buildVirtualDemoDataset('test-rt');
    const biz1 = demo.businesses.find((b) => b.id === 'demo-biz-1')!;
    const biz1Cases = demo.cases.filter((c) => c.businessId === 'demo-biz-1');
    const holdings = buildHeldRealEstatePortfolio(biz1Cases);
    expect(holdings.length).toBeGreaterThan(0);

    const propSummary = calculatePropertyTaxPortfolio(holdings, {
      isCorporate: false,
      isSingleHouseholdOneHouse: false,
      includeUrbanAreaTax: true,
    });
    const zongbuSummary = calculateComprehensiveTaxPortfolio(holdings, {
      isCorporate: false,
      isSingleHouseholdOneHouse: false,
      ownerAge: 45,
      holdingYears: 3,
      housingFairMarketRatio: 0.6,
      extraOwnedHousingCount: 0,
      extraHousingOfficialPrice: 0,
    });
    const alerts = buildRealEstateTaxAlerts({
      holdings,
      cases: biz1Cases,
      profile: biz1,
      propertyTax: propSummary,
      zongbu: zongbuSummary,
      todayISO: '2026-05-20',
    });

    expect(alerts.length).toBeGreaterThan(3);
    expect(alerts.some((a) => a.category === 'cutoff')).toBe(true);
    expect(alerts.some((a) => a.category === 'property')).toBe(true);
    expect(alerts.some((a) => a.category === 'zongbu')).toBe(true);

    const ics = generateTaxAlertsIcs(alerts, biz1.businessName);
    expect(ics).toContain('BEGIN:VCALENDAR');
    expect(ics).toContain('BEGIN:VEVENT');
    expect(ics).toContain('TRIGGER:-P7D');
    expect(ics).toContain('END:VCALENDAR');
  });

  test('RT-5: Joint ownership (공동명의 50:50) apportions 취득세/재산세 accurately and applies per-person 9억 종부세 deduction', () => {
    // 1) 취득세: 8억원 주택 50:50 공동명의 -> 세율은 전체 8억원 구간(2.33%), 과세표준은 본인 지분 4억원!
    const fullAcq = calculateAcquisitionTax({
      propertyKind: 'housing',
      acquisitionPrice: 800_000_000,
      exclusiveAreaSqm: 84,
      isCorporate: false,
      ownedHousingCountBefore: 0,
      isRegulatedArea: false,
      isLowPriceUnder100M: false,
      ownershipSharePct: 100,
    });
    const halfAcq = calculateAcquisitionTax({
      propertyKind: 'housing',
      acquisitionPrice: 800_000_000,
      exclusiveAreaSqm: 84,
      isCorporate: false,
      ownedHousingCountBefore: 0,
      isRegulatedArea: false,
      isLowPriceUnder100M: false,
      ownershipSharePct: 50,
    });
    expect(Math.abs(halfAcq.baseTaxRate - fullAcq.baseTaxRate)).toBeLessThan(0.0001);
    expect(halfAcq.taxableBase).toBe(400_000_000);
    expect(Math.abs(halfAcq.totalTax - Math.round(fullAcq.totalTax / 2))).toBeLessThan(25);

    // 2) 재산세 & 종부세: 공시가격 16억원 주택 1채 부부 50:50 공동명의
    //    - 재산세: 물건 전체 산출 후 50% 안분
    //    - 종부세: 본인 지분 공시가격 8억원 <= 인별 기본공제 9억원 -> 종부세 0원!
    const soleItem: HeldPropertyTaxItem[] = [
      {
        caseId: 'joint-1',
        caseNumber: '1',
        title: '반포 아파트',
        address: '서울특별시 서초구',
        kind: 'housing',
        acquisitionPrice: 2_200_000_000,
        officialPrice: 1_600_000_000,
        isEstimatedOfficialPrice: false,
        exclusiveAreaSqm: 84,
        isRegulatedArea: true,
        zongbuExcluded: false,
        ownershipSharePct: 100,
        status: 'holding',
      },
    ];
    const jointHalfItem: HeldPropertyTaxItem[] = [
      { ...soleItem[0], ownershipSharePct: 50 },
    ];

    const soleProp = calculatePropertyTaxPortfolio(soleItem, {
      isCorporate: false,
      isSingleHouseholdOneHouse: true,
      includeUrbanAreaTax: true,
    });
    const halfProp = calculatePropertyTaxPortfolio(jointHalfItem, {
      isCorporate: false,
      isSingleHouseholdOneHouse: true,
      includeUrbanAreaTax: true,
    });
    expect(halfProp.rows[0].ownershipSharePct).toBe(50);
    expect(Math.abs(halfProp.totalAnnualPropertyTax - Math.round(soleProp.totalAnnualPropertyTax / 2))).toBeLessThan(35);

    // 단독명의(16억) 1세대1주택(12억 공제) -> 4억 초과분 과세 발생!
    const soleZongbu = calculateComprehensiveTaxPortfolio(soleItem, {
      isCorporate: false,
      isSingleHouseholdOneHouse: true,
      ownerAge: 45,
      holdingYears: 3,
      housingFairMarketRatio: 0.6,
      extraOwnedHousingCount: 0,
      extraHousingOfficialPrice: 0,
    });
    expect(soleZongbu.isTaxable).toBe(true);
    expect(soleZongbu.totalZongbuDue).toBeGreaterThan(0);

    // 공동명의 50%(본인 지분 8억) 인별 9억 공제 -> 종부세 0원!
    const halfZongbu = calculateComprehensiveTaxPortfolio(jointHalfItem, {
      isCorporate: false,
      isSingleHouseholdOneHouse: false,
      ownerAge: 45,
      holdingYears: 3,
      housingFairMarketRatio: 0.6,
      extraOwnedHousingCount: 0,
      extraHousingOfficialPrice: 0,
    });
    expect(halfZongbu.totalHousingOfficialPrice).toBe(800_000_000);
    expect(halfZongbu.housingBasicDeduction).toBe(900_000_000);
    expect(halfZongbu.isTaxable).toBe(false);
    expect(halfZongbu.totalZongbuDue).toBe(0);
  });

  test('RT-6: Statutory June 1 cutoff includes post-June-1 sales in current year, excludes post-June-1 acquisitions until next year', () => {
    const demo = buildVirtualDemoDataset('test-june1');
    const corpCases = demo.cases.filter((c) => c.businessId === 'demo-biz-3');
    const corpEntries = demo.entries.filter((e) => e.businessId === 'demo-biz-3');
    const year = new Date().getFullYear();

    // 1) 올해(year년 6월 1일 기준):
    //    - 대치동(2월 취득 -> 8월 매도완료) & 해운대(4월 취득 -> 10월 매도완료): 6.1 보유였으므로 올해 과세 포함!
    //    - 연남동(7월 20일 취득): 6.2 이후 취득이므로 올해 비과세!
    //    - 분당/송도/잠실/용인(6.1 전 취득 보유): 올해 과세 포함!
    const evalCurrent = evaluateJuneFirstHoldings(corpCases, corpEntries, year);
    expect(evalCurrent.length).toBe(7); // 차량 제외 부동산 7건 전체

    const daechiCur = evalCurrent.find((h) => h.caseId === 'demo-corp-case-1')!;
    expect(daechiCur.juneFirstStatus).toBe('taxable_sold_after');
    expect(daechiCur.isTaxableOnJuneFirst).toBe(true);

    const yeonnamCur = evalCurrent.find((h) => h.caseId === 'demo-corp-case-7')!;
    expect(yeonnamCur.juneFirstStatus).toBe('exempt_acquired_after');
    expect(yeonnamCur.isTaxableOnJuneFirst).toBe(false);

    expect(evalCurrent.filter((h) => h.isTaxableOnJuneFirst).length).toBe(6);

    // 2) 내년(year+1년 6월 1일 기준):
    //    - 대치동/해운대(작년 매도완료) -> 비과세 제외!
    //    - 연남동(작년 7월 취득) -> 내년부터 과세 포함!
    const evalNext = evaluateJuneFirstHoldings(corpCases, corpEntries, year + 1);
    const daechiNext = evalNext.find((h) => h.caseId === 'demo-corp-case-1')!;
    expect(daechiNext.juneFirstStatus).toBe('exempt_sold_before');
    expect(daechiNext.isTaxableOnJuneFirst).toBe(false);

    const yeonnamNext = evalNext.find((h) => h.caseId === 'demo-corp-case-7')!;
    expect(yeonnamNext.juneFirstStatus).toBe('taxable_holding');
    expect(yeonnamNext.isTaxableOnJuneFirst).toBe(true);

    expect(evalNext.filter((h) => h.isTaxableOnJuneFirst).length).toBe(5);
  });
});
