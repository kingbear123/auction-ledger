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

  test('RT-7 (사례 1): 6월 1일 당일 매도(비과세) vs 6월 1일 당일 취득(과세) vs 6월 2일 취득(올해 비과세) 경계일 정밀 검증', () => {
    const baseMeta = {
      saleType: 'auction' as const,
      address: '서울특별시 마포구 아현동',
      propertySubtype: 'apartment' as const,
      exclusiveAreaSqm: 84,
      officialPrice: 700_000_000,
    };
    const cases = [
      {
        id: 'b-sold-june1',
        ownerId: 'u',
        assetType: 'real_estate' as const,
        caseNumber: '1',
        courtName: '서울서부지법',
        title: '6월 1일 당일 매도 아파트',
        taxType: 'exempt' as const,
        winningBidAmount: 900_000_000,
        depositAmount: 90_000_000,
        bidDate: '2025-02-01',
        balanceDueDate: '2025-03-10',
        status: 'holding' as const, // 매도 상태 미변경이어도 장부 매도잔금일로 자동 감지!
        metadata: baseMeta,
        checklist: [],
        createdAt: '',
        updatedAt: '',
      },
      {
        id: 'b-acq-june1',
        ownerId: 'u',
        assetType: 'real_estate' as const,
        caseNumber: '2',
        courtName: '서울서부지법',
        title: '6월 1일 당일 잔금 취득 아파트',
        taxType: 'exempt' as const,
        winningBidAmount: 850_000_000,
        depositAmount: 85_000_000,
        bidDate: '2026-04-20',
        balanceDueDate: '2026-06-01',
        status: 'holding' as const,
        metadata: baseMeta,
        checklist: [],
        createdAt: '',
        updatedAt: '',
      },
      {
        id: 'b-acq-june2',
        ownerId: 'u',
        assetType: 'real_estate' as const,
        caseNumber: '3',
        courtName: '일반매매',
        title: '6월 2일 잔금 취득 아파트 (하루 차이 절세)',
        taxType: 'exempt' as const,
        winningBidAmount: 850_000_000,
        depositAmount: 85_000_000,
        bidDate: '2026-04-25',
        balanceDueDate: '2026-06-02',
        status: 'holding' as const,
        metadata: baseMeta,
        checklist: [],
        createdAt: '',
        updatedAt: '',
      },
    ];
    const entries = [
      // 계약금은 5월 15일이지만 잔금이 6월 1일 -> 6월 1일 매수인 귀속이므로 매도인(본인) 비과세!
      {
        id: 'e-adv',
        ownerId: 'u',
        caseId: 'b-sold-june1',
        evidenceCode: 'EV-1',
        transactionDate: '2026-05-15',
        ledgerSection: 'income' as const,
        auctionCategory: '계약금·중도금 수령',
        description: '매도 계약금',
        counterpartyName: '매수인',
        counterpartyBizNo: '',
        supplyAmount: 100_000_000,
        vatAmount: 0,
        totalAmount: 100_000_000,
        paymentMethod: 'transfer' as const,
        evidenceType: 'transfer_agreement' as const,
        isVatDeductible: false,
        expenditureNature: 'income' as const,
        warningFlags: [],
        isVerified: true,
        memo: '',
        createdAt: '',
        updatedAt: '',
      },
      {
        id: 'e-bal',
        ownerId: 'u',
        caseId: 'b-sold-june1',
        evidenceCode: 'EV-2',
        transactionDate: '2026-06-01',
        ledgerSection: 'income' as const,
        auctionCategory: '매도대금(양도/매각)',
        description: '6월 1일 매도 잔금 완료',
        counterpartyName: '매수인',
        counterpartyBizNo: '',
        supplyAmount: 950_000_000,
        vatAmount: 0,
        totalAmount: 950_000_000,
        paymentMethod: 'transfer' as const,
        evidenceType: 'transfer_agreement' as const,
        isVatDeductible: false,
        expenditureNature: 'income' as const,
        warningFlags: [],
        isVerified: true,
        memo: '',
        createdAt: '',
        updatedAt: '',
      },
    ];

    const res2026 = evaluateJuneFirstHoldings(cases, entries, 2026);
    const soldJune1 = res2026.find((x) => x.caseId === 'b-sold-june1')!;
    const acqJune1 = res2026.find((x) => x.caseId === 'b-acq-june1')!;
    const acqJune2 = res2026.find((x) => x.caseId === 'b-acq-june2')!;

    expect(soldJune1.juneFirstStatus).toBe('exempt_sold_before');
    expect(soldJune1.isTaxableOnJuneFirst).toBe(false);
    expect(soldJune1.juneFirstBadgeLabel).toContain('6.1 당일 매도');

    expect(acqJune1.juneFirstStatus).toBe('taxable_holding');
    expect(acqJune1.isTaxableOnJuneFirst).toBe(true);

    expect(acqJune2.juneFirstStatus).toBe('exempt_acquired_after');
    expect(acqJune2.isTaxableOnJuneFirst).toBe(false);

    // 2027년에는 6월 2일 취득 물건이 과세 대상에 자동 편입!
    const res2027 = evaluateJuneFirstHoldings(cases, entries, 2027);
    expect(res2027.find((x) => x.caseId === 'b-acq-june2')!.isTaxableOnJuneFirst).toBe(true);
  });

  test('RT-8 (사례 2): 공시가격 15억 1주택 — 고령(66세)·장기보유(12년) 단독명의 70% 공제 vs 부부 50:50 공동명의 종부세 0원 비교', () => {
    const soleApt: HeldPropertyTaxItem[] = [
      {
        caseId: 'apt-15',
        caseNumber: '1',
        title: '서초 15억 아파트',
        address: '서울특별시 서초구',
        kind: 'housing',
        acquisitionPrice: 2_100_000_000,
        officialPrice: 1_500_000_000,
        isEstimatedOfficialPrice: false,
        exclusiveAreaSqm: 84,
        isRegulatedArea: true,
        zongbuExcluded: false,
        ownershipSharePct: 100,
        status: 'holding',
      },
    ];
    const jointApt: HeldPropertyTaxItem[] = [{ ...soleApt[0], ownershipSharePct: 50 }];

    // 단독명의: 12억 공제 + 65~69세(30%) + 10~14년(40%) = 70% 세액공제
    const soleZb = calculateComprehensiveTaxPortfolio(soleApt, {
      isCorporate: false,
      isSingleHouseholdOneHouse: true,
      ownerAge: 66,
      holdingYears: 12,
      housingFairMarketRatio: 0.6,
      extraOwnedHousingCount: 0,
      extraHousingOfficialPrice: 0,
    });
    expect(soleZb.housingBasicDeduction).toBe(1_200_000_000);
    expect(soleZb.housingAgeCreditRate).toBe(0.3);
    expect(soleZb.housingHoldingCreditRate).toBe(0.4);
    expect(soleZb.housingCombinedCreditRate).toBe(0.7);
    expect(soleZb.isTaxable).toBe(true);
    expect(soleZb.totalZongbuDue).toBeGreaterThan(0);

    // 부부 50:50 공동명의: 각 7.5억 <= 인별 9억 공제 -> 종부세 완전 0원!
    const jointZb = calculateComprehensiveTaxPortfolio(jointApt, {
      isCorporate: false,
      isSingleHouseholdOneHouse: false,
      ownerAge: 66,
      holdingYears: 12,
      housingFairMarketRatio: 0.6,
      extraOwnedHousingCount: 0,
      extraHousingOfficialPrice: 0,
    });
    expect(jointZb.totalHousingOfficialPrice).toBe(750_000_000);
    expect(jointZb.isTaxable).toBe(false);
    expect(jointZb.totalZongbuDue).toBe(0);
  });

  test('RT-9 (사례 3): 공시가격 9,000만 원 지방 저가주택 — 다주택/법인 취득세 중과 제외(1.1%) & 재산세 20만 원 이하 7월 일시납부', () => {
    // 3주택 보유 개인 또는 법인이 공시가격 1억 이하 저가주택(취득가 1.1억, 59㎡) 경매 취득
    const lowPriceAcq = calculateAcquisitionTax({
      propertyKind: 'housing',
      acquisitionPrice: 110_000_000,
      exclusiveAreaSqm: 59,
      isCorporate: true,
      ownedHousingCountBefore: 3,
      isRegulatedArea: false,
      isLowPriceUnder100M: true,
      ownershipSharePct: 100,
    });
    expect(lowPriceAcq.baseTaxRate).toBe(0.01); // 12% 중과 제외 -> 1% 일반세율!
    expect(lowPriceAcq.ruralSpecialTax).toBe(0);
    expect(lowPriceAcq.totalTax).toBe(1_210_000); // 1.1% 정확히 121만 원

    // 공시가격 9,000만 원 주택 재산세: 과표 5,400만 원 -> 본세 54,000원(<=20만) -> 7월 전액 일시납부!
    const lowPriceProp = calculatePropertyTaxPortfolio(
      [
        {
          caseId: 'low-1',
          caseNumber: '1',
          title: '지방 소형 아파트',
          address: '충청북도 청주시',
          kind: 'housing',
          acquisitionPrice: 110_000_000,
          officialPrice: 90_000_000,
          isEstimatedOfficialPrice: false,
          exclusiveAreaSqm: 59,
          isRegulatedArea: false,
          zongbuExcluded: false,
          ownershipSharePct: 100,
          status: 'holding',
        },
      ],
      { isCorporate: true, isSingleHouseholdOneHouse: false, includeUrbanAreaTax: true }
    );
    expect(lowPriceProp.rows[0].isJulyLumpSum).toBe(true);
    expect(lowPriceProp.totalSeptemberDue).toBe(0);
    expect(lowPriceProp.totalJulyDue).toBe(lowPriceProp.totalAnnualPropertyTax);
  });

  test('RT-10 (사례 4): 생애최초 무주택자 11억 아파트(200만 원 감면 적용) vs 12.5억 아파트(12억 초과 감면 불가)', () => {
    const eligible = calculateAcquisitionTax({
      propertyKind: 'housing',
      acquisitionPrice: 1_100_000_000,
      exclusiveAreaSqm: 84,
      isCorporate: false,
      ownedHousingCountBefore: 0,
      isRegulatedArea: true,
      isLowPriceUnder100M: false,
      firstTimeReliefLimit: 2_000_000,
      ownershipSharePct: 100,
    });
    expect(eligible.baseTaxRate).toBe(0.03);
    expect(eligible.firstTimeDiscount).toBe(2_000_000);
    expect(eligible.acquisitionTax).toBe(31_000_000); // 3,300만 - 200만 감면
    expect(eligible.ruralSpecialTax).toBe(0); // 84㎡ 비과세

    const overCap = calculateAcquisitionTax({
      propertyKind: 'housing',
      acquisitionPrice: 1_250_000_000,
      exclusiveAreaSqm: 84,
      isCorporate: false,
      ownedHousingCountBefore: 0,
      isRegulatedArea: true,
      isLowPriceUnder100M: false,
      firstTimeReliefLimit: 2_000_000,
      ownershipSharePct: 100,
    });
    expect(overCap.firstTimeDiscount).toBe(0); // 12억 초과 감면 제외!
    expect(overCap.acquisitionTax).toBe(37_500_000);
  });

  test('RT-11 (사례 5): 다주택자 3채(공시가 합계 24억) — 합산배제 미적용(종부세 발생·분납 가능) vs 임대등록 2채 합산배제(종부세 0원) & 조정지역 3주택 12% 중과', () => {
    const threeHomes: HeldPropertyTaxItem[] = [
      {
        caseId: 'm1',
        caseNumber: '1',
        title: '강남 실거주 아파트',
        address: '서울특별시 강남구',
        kind: 'housing',
        acquisitionPrice: 1_300_000_000,
        officialPrice: 900_000_000,
        isEstimatedOfficialPrice: false,
        exclusiveAreaSqm: 84,
        isRegulatedArea: true,
        zongbuExcluded: false,
        ownershipSharePct: 100,
        status: 'holding',
      },
      {
        caseId: 'm2',
        caseNumber: '2',
        title: '송파 임대주택 1',
        address: '서울특별시 송파구',
        kind: 'housing',
        acquisitionPrice: 1_100_000_000,
        officialPrice: 800_000_000,
        isEstimatedOfficialPrice: false,
        exclusiveAreaSqm: 74,
        isRegulatedArea: true,
        zongbuExcluded: false,
        ownershipSharePct: 100,
        status: 'holding',
      },
      {
        caseId: 'm3',
        caseNumber: '3',
        title: '용산 임대주택 2',
        address: '서울특별시 용산구',
        kind: 'housing',
        acquisitionPrice: 950_000_000,
        officialPrice: 700_000_000,
        isEstimatedOfficialPrice: false,
        exclusiveAreaSqm: 59,
        isRegulatedArea: true,
        zongbuExcluded: false,
        ownershipSharePct: 100,
        status: 'holding',
      },
    ];

    // A. 합산배제 미적용 3주택 (총 공시가 24억, 과표 9억 -> 종부세 + 20% 농특세 발생 + 250만 초과 분납 가능)
    const zbAll = calculateComprehensiveTaxPortfolio(threeHomes, {
      isCorporate: false,
      isSingleHouseholdOneHouse: false,
      ownerAge: 50,
      holdingYears: 4,
      housingFairMarketRatio: 0.6,
      extraOwnedHousingCount: 0,
      extraHousingOfficialPrice: 0,
    });
    expect(zbAll.taxableHousingCount).toBe(3);
    expect(zbAll.housingTaxBase).toBe(900_000_000); // (24억 - 9억) * 60% = 9억
    expect(zbAll.isTaxable).toBe(true);
    expect(zbAll.totalZongbuDue).toBeGreaterThan(2_500_000);
    expect(zbAll.canInstallment).toBe(true);

    // B. 임대등록 2채 합산배제 적용 -> 과세 대상 1주택(9억)만 남아 종부세 0원!
    const withExcl = threeHomes.map((h, i) => (i > 0 ? { ...h, zongbuExcluded: true } : h));
    const zbExcl = calculateComprehensiveTaxPortfolio(withExcl, {
      isCorporate: false,
      isSingleHouseholdOneHouse: true,
      ownerAge: 50,
      holdingYears: 4,
      housingFairMarketRatio: 0.6,
      extraOwnedHousingCount: 0,
      extraHousingOfficialPrice: 0,
    });
    expect(zbExcl.taxableHousingCount).toBe(1);
    expect(zbExcl.excludedHousingCount).toBe(2);
    expect(zbExcl.totalZongbuDue).toBe(0);

    // C. 조정대상지역 2주택 보유자가 105㎡(85㎡ 초과) 3번째 주택(10억) 취득 -> 취득세 12% + 교육세 0.4% + 농특세 1.0% = 13.4%
    const acq3rd = calculateAcquisitionTax({
      propertyKind: 'housing',
      acquisitionPrice: 1_000_000_000,
      exclusiveAreaSqm: 105,
      isCorporate: false,
      ownedHousingCountBefore: 2,
      isRegulatedArea: true,
      isLowPriceUnder100M: false,
      ownershipSharePct: 100,
    });
    expect(acq3rd.baseTaxRate).toBe(0.12);
    expect(acq3rd.ruralSpecialTaxRate).toBe(0.01);
    expect(acq3rd.totalTax).toBe(134_000_000); // 13.4% 정확히 1억 3,400만 원
  });
});
