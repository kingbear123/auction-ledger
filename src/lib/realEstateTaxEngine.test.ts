import { describe, expect, test } from 'bun:test';
import {
  buildHeldRealEstatePortfolio,
  buildRealEstateTaxAlerts,
  calculateAcquisitionTax,
  calculateComprehensiveTaxPortfolio,
  calculatePropertyTaxPortfolio,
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
});
