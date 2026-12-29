import { describe, expect, test } from 'bun:test';
import type { OfficialNtsFillContext, OfficialNtsFormId } from './ntsOfficialPdfFiller';
import {
  buildDoubleEntryPackage,
  buildNtsTaxAdjustmentForms,
  buildSelfFilingSummary,
  buildStatutorySupplementalForms,
  calculateProgressiveIncomeTax,
  calculateProvisionalFilingDeadline,
  classifyAuctionExpense,
  evaluateBookkeepingObligation,
  normalizeAccountingConfig,
  NTS_BS_CODE_MAP,
  NTS_IS_CODE_MAP,
} from './taxBookkeepingEngine';
import { buildVirtualDemoDataset } from './demoDataset';
import type { AuctionCase, BusinessAccountingConfig, LedgerEntry, UserProfile } from '../types/domain';

describe('Korean Tax Bookkeeping & Double-Entry Accounting Engine', () => {
  const demo = buildVirtualDemoDataset('test-user');
  const biz1Cases = demo.cases.filter((c) => c.businessId === 'demo-biz-1');
  const biz1Entries = demo.entries.filter((e) => e.businessId === 'demo-biz-1');
  const biz1 = demo.businesses.find((b) => b.id === 'demo-biz-1')!;
  const biz1Profile: UserProfile = {
    ownerId: 'test-user',
    businessType: 'general',
    businessName: '한빛부동산매매',
    ownerName: '김한빛',
    bizRegNo: '214-23-54910',
    accountingConfig: biz1.accountingConfig,
    updatedAt: '2026-12-20T00:00:00.000Z',
  };

  test('C-1: Double-entry disposal relieves 259 선수금 & 146 판매용부동산 into 451 매출원가 and balances exactly', () => {
    const pkg = buildDoubleEntryPackage(biz1Entries, biz1Cases, biz1Entries);

    expect(pkg.isBalanced).toBe(true);
    expect(pkg.totalDebit).toBe(pkg.totalCredit);

    // Case 1 sold for 45M advance + 415M balance = 460M; Case 2 rental 4.5M + 3.0M + 0.42M = 7.92M
    expect(pkg.incomeStatement.totalRevenue).toBe(467_920_000);

    // Case 1 cumulative cost basis: 39.8M + 358.2M + 4.378M + 1.1M + 2.0M + 11.0M = 416,478,000
    expect(pkg.incomeStatement.totalCogs).toBe(416_478_000);
    expect(pkg.incomeStatement.grossProfit).toBe(467_920_000 - 416_478_000);

    // Operating expenses: 2.4M repair + 1.8M disposal brokerage = 4.2M
    expect(pkg.incomeStatement.totalOperatingExpense).toBe(4_200_000);
    // Non-operating: +85k refund interest, -3.8M loan interest
    expect(pkg.incomeStatement.totalNonOperatingIncome).toBe(85_000);
    expect(pkg.incomeStatement.totalNonOperatingExpense).toBe(3_800_000);

    // Realistic net income (~43.5M, not inflated 414M!)
    const expectedNet = 467_920_000 - 416_478_000 - 4_200_000 + 85_000 - 3_800_000;
    expect(pkg.incomeStatement.netIncome).toBe(expectedNet);
    expect(expectedNet).toBe(43_527_000);

    // Balance sheet equation: Assets Delta === Liabilities Delta + Equity Delta
    expect(pkg.balanceSheet.totalAssetsDelta).toBe(
      pkg.balanceSheet.totalLiabilitiesDelta + pkg.balanceSheet.totalEquityDelta
    );

    // 259 선수금 must be cleanly relieved to 0
    const advanceBs = pkg.balanceSheet.lines.find((l) => l.accountCode === '259');
    expect(advanceBs?.amount).toBe(0);

    // 295 임대보증금 must be recorded as 20,000,000 liability (not income!)
    const depositBs = pkg.balanceSheet.lines.find((l) => l.accountCode === '295');
    expect(depositBs?.amount).toBe(20_000_000);

    // 146 판매용부동산 must contain ONLY unsold case-3 (29.5M + 265.5M + 3.245M + 1.18M = 299,425,000)
    const invBs = pkg.balanceSheet.lines.find((l) => l.accountCode === '146');
    expect(invBs?.amount).toBe(299_425_000);

    // 202 건물·부동산 must contain case-2 (195M + 8.97M + 5.0M ex-deductible-VAT = 208,970,000)
    const bldgBs = pkg.balanceSheet.lines.find((l) => l.accountCode === '202');
    expect(bldgBs?.amount).toBe(208_970_000);
  });

  test('C-2: Excludes 임대보증금 and evaluates statutory & general 80M / rental 75M / corporate thresholds', () => {
    const summary = buildSelfFilingSummary(biz1Entries, biz1Cases, biz1Entries, biz1Profile);
    // 임대보증금 20M excluded from totalIncomeSupply & obligationSalesAmount
    expect(summary.totalLiabilityDeposits).toBe(20_000_000);
    expect(summary.obligationSalesAmount).toBe(468_005_000); // 460M + 7.92M + 85k

    const generalOver = evaluateBookkeepingObligation(biz1Profile, 85_000_000, 'auto', biz1Cases);
    expect(generalOver.regime).toBe('double_entry');

    const generalUnder = evaluateBookkeepingObligation(biz1Profile, 70_000_000, 'auto', biz1Cases);
    expect(generalUnder.regime).toBe('simplified');

    // Exempt housing rental >= 75M must trigger statutory double-entry!
    const exemptRentalProfile: UserProfile = {
      ...biz1Profile,
      businessType: 'exempt',
      businessName: '김한빛 주택임대',
    };
    const rentalCases = demo.cases.filter((c) => c.businessId === 'demo-biz-2');
    const exemptOver75 = evaluateBookkeepingObligation(exemptRentalProfile, 76_000_000, 'auto', rentalCases);
    expect(exemptOver75.regime).toBe('double_entry');
    expect(exemptOver75.thresholdAmount).toBe(75_000_000);

    const corpProfile: UserProfile = { ...biz1Profile, businessType: 'corporate' };
    const corpZero = evaluateBookkeepingObligation(corpProfile, 0, 'auto', []);
    expect(corpZero.regime).toBe('double_entry');
  });

  test('C-3 & C-4: VAT deductibility denies simplified taxpayer, land, residential rental, and warns on mixed/commercial fees', () => {
    const commercialCase = biz1Cases.find((c) => c.id === 'demo-case-2')!;
    const simplifiedProfile: UserProfile = { ...biz1Profile, businessType: 'simplified' };

    // Simplified taxpayer cannot deduct 100% input VAT
    const simpRes = classifyAuctionExpense(
      {
        auctionCategory: '자본적지출(수리)',
        totalAmount: 5_500_000,
        vatAmount: 500_000,
        evidenceType: 'tax_invoice',
      },
      commercialCase,
      simplifiedProfile
    );
    expect(simpRes.isVatDeductible).toBe(false);
    expect(simpRes.warningFlags.some((w) => w.includes('간이과세자'))).toBe(true);

    // Land is VAT non-deductible even for general taxpayer with taxable flag
    const landCase: AuctionCase = {
      ...commercialCase,
      id: 'land-1',
      taxType: 'taxable',
      metadata: { ...commercialCase.metadata, propertySubtype: 'land', acquisitionPurpose: 'trading' },
    };
    const landRes = classifyAuctionExpense(
      {
        auctionCategory: '법무사·등기비',
        totalAmount: 1_100_000,
        vatAmount: 100_000,
        evidenceType: 'tax_invoice',
      },
      landCase,
      biz1Profile
    );
    expect(landRes.isVatDeductible).toBe(false);
    expect(landRes.warningFlags.some((w) => w.includes('토지'))).toBe(true);

    // Large >85㎡ apartment for residential rental is still VAT-exempt
    const largeRentalApt: AuctionCase = {
      ...commercialCase,
      id: 'apt-large-rental',
      taxType: 'taxable',
      metadata: {
        ...commercialCase.metadata,
        propertySubtype: 'apartment',
        exclusiveAreaSqm: 114.5,
        acquisitionPurpose: 'rental',
      },
    };
    const rentalAptRes = classifyAuctionExpense(
      {
        auctionCategory: '자본적지출(수리)',
        totalAmount: 11_000_000,
        vatAmount: 1_000_000,
        evidenceType: 'tax_invoice',
      },
      largeRentalApt,
      biz1Profile
    );
    expect(rentalAptRes.isVatDeductible).toBe(false);
    expect(rentalAptRes.warningFlags.some((w) => w.includes('주택 임대용'))).toBe(true);

    // Commercial acquisition legal fee warns about land/building common input VAT pro-rata
    const commFeeRes = classifyAuctionExpense(
      {
        auctionCategory: '법무사·등기비',
        totalAmount: 1_100_000,
        vatAmount: 100_000,
        evidenceType: 'tax_invoice',
      },
      commercialCase,
      biz1Profile
    );
    expect(commFeeRes.isVatDeductible).toBe(true);
    expect(commFeeRes.warningFlags.some((w) => w.includes('안분계산'))).toBe(true);
  });

  test('C-5 & H-1: VAT summary tracks exempt sales & non-deductible purchase supply, and capital gains uses ex-VAT & 2-month deadline', () => {
    const summary = buildSelfFilingSummary(biz1Entries, biz1Cases, biz1Entries, biz1Profile);

    // Taxable sales: 4.5M + 3.0M + 0.42M = 7,920,000; VAT = 792,000
    expect(summary.vatSalesSupply).toBe(7_920_000);
    expect(summary.vatSalesTax).toBe(792_000);

    // Exempt sales: 460M apartment + 85k refund interest = 460,085,000
    expect(summary.vatExemptSalesAmount).toBe(460_085_000);

    // Deductible purchase VAT: 500,000 (case-2 interior)
    expect(summary.vatDeductiblePurchaseTax).toBe(500_000);
    expect(summary.estimatedVatPayable).toBe(292_000);

    // Non-deductible purchase supply (with VAT entered): 1M legal + 10M sash = 11M, VAT = 1.1M
    expect(summary.vatNonDeductiblePurchaseSupply).toBe(11_000_000);
    expect(summary.vatNonDeductiblePurchaseTax).toBe(1_100_000);

    // Case 2 capital repair must NOT double-deduct the 500k refunded VAT (uses 5,000,000 net cost)
    const case2Transfer = summary.propertyTransfers.find((t) => t.caseId === 'demo-case-2')!;
    expect(case2Transfer.capitalRepair).toBe(5_000_000);

    // Provisional filing deadline: last day of (month + 2)
    expect(calculateProvisionalFilingDeadline('2026-08-05')).toBe('2026-10-31');
    expect(calculateProvisionalFilingDeadline('2026-12-15')).toBe('2027-02-28');
  });

  test('M-4: Skips 2% penalty warning for non-business individual and transfer_agreement on acquisition price', () => {
    const individualProfile: UserProfile = { ...biz1Profile, businessType: 'individual' };
    const indRes = classifyAuctionExpense(
      {
        auctionCategory: '수익적지출(수선)',
        totalAmount: 500_000,
        vatAmount: 0,
        evidenceType: 'simple_receipt',
      },
      biz1Cases[0],
      individualProfile
    );
    expect(indRes.warningFlags.some((w) => w.includes('가산세 2%'))).toBe(false);

    const acqTransferRes = classifyAuctionExpense(
      {
        auctionCategory: '낙찰가/잔금',
        totalAmount: 29_500_000,
        vatAmount: 0,
        evidenceType: 'transfer_agreement',
      },
      biz1Cases[2],
      biz1Profile
    );
    expect(acqTransferRes.warningFlags.some((w) => w.includes('가산세 2%'))).toBe(false);
  });

  test('Pending advance receipt on unsold property is deferred as liability, not counted in revenue', () => {
    const pendingAdvance: LedgerEntry = {
      ...biz1Entries[9],
      id: 'adv-unsold',
      caseId: 'demo-case-3', // unsold!
      auctionCategory: '계약금·중도금 수령',
      supplyAmount: 30_000_000,
      vatAmount: 0,
      totalAmount: 30_000_000,
    };
    const summary = buildSelfFilingSummary([pendingAdvance], biz1Cases, [pendingAdvance], biz1Profile);
    expect(summary.totalPendingAdvances).toBe(30_000_000);
    expect(summary.totalIncomeSupply).toBe(0);
    expect(summary.obligationSalesAmount).toBe(0);
  });

  test('NTS-1: Opening balances, loans, and owner capital produce balanced ending BS (positive bank) & exact COGS schedule', () => {
    const pkg = buildDoubleEntryPackage(biz1Entries, biz1Cases, biz1Entries, biz1.accountingConfig);

    expect(pkg.isBalanced).toBe(true);
    expect(pkg.balanceSheet.isEndingBsBalanced).toBe(true);
    expect(pkg.balanceSheet.totalEndingAssets).toBe(
      pkg.balanceSheet.totalEndingLiabilities + pkg.balanceSheet.totalEndingEquity
    );

    // Ending 103 보통예금 must be positive 145,004,000원
    const bank = pkg.balanceSheet.lines.find((l) => l.accountCode === '103')!;
    expect(bank.openingAmount).toBe(220_000_000);
    expect(bank.endingAmount).toBe(145_004_000);

    // Ending 293 장기차입금 = 640M borrowed - 300M repaid = 340M
    const loan = pkg.balanceSheet.lines.find((l) => l.accountCode === '293')!;
    expect(loan.endingAmount).toBe(340_000_000);

    // Ending Assets = 653,899,000; Liabilities = 364,372,000; Equity = 289,527,000
    expect(pkg.balanceSheet.totalEndingAssets).toBe(653_899_000);
    expect(pkg.balanceSheet.totalEndingLiabilities).toBe(364_372_000);
    expect(pkg.balanceSheet.totalEndingEquity).toBe(289_527_000);

    // Official COGS formula: 기초재고(0) + 당기매입(715,903,000) - 기말재고(299,425,000) = 416,478,000
    const sch = pkg.incomeStatement.cogsSchedule;
    expect(sch.openingInventory).toBe(0);
    expect(sch.currentInventoryAcquisitions).toBe(715_903_000);
    expect(sch.endingInventory).toBe(299_425_000);
    expect(sch.openingInventory + sch.currentInventoryAcquisitions - sch.endingInventory).toBe(416_478_000);
    expect(sch.totalCogs).toBe(416_478_000);
  });

  test('NTS-2: Form 47, Form 52 (0 KRW diff), 자기/외부조정 (6억/1.5억), and Section 64 comparative tax compute accurately', () => {
    const summary = buildSelfFilingSummary(biz1Entries, biz1Cases, biz1Entries, biz1Profile);
    const customConfig: BusinessAccountingConfig = {
      ...biz1.accountingConfig!,
      taxAdjustments: [
        {
          id: 'adj-1',
          direction: 'addition',
          subject: '업무무관 가사경비 불산입',
          amount: 1_200_000,
          disposal: 'outflow',
          note: '소득세법 제33조',
        },
        {
          id: 'adj-2',
          direction: 'deduction',
          subject: '감가상각비 시인부족액 추인',
          amount: 200_000,
          disposal: 'retained',
          note: '전기 유보 추인',
        },
      ],
    };
    const pkg = buildDoubleEntryPackage(biz1Entries, biz1Cases, biz1Entries, customConfig);
    const forms = buildNtsTaxAdjustmentForms({
      selfSummary: summary,
      doubleEntry: pkg,
      profile: biz1Profile,
      cases: biz1Cases,
      entries: biz1Entries,
      accountingConfig: customConfig,
    });

    // 자기조정(B) since priorYearRevenue 320M < 600M trading threshold
    expect(forms.regimeAssessment.regime).toBe('self_adjustment');
    expect(forms.regimeAssessment.canSelfFileDirectly).toBe(true);

    // 외부조정(A) when priorYearRevenue >= 600M for trading
    const extForms = buildNtsTaxAdjustmentForms({
      selfSummary: summary,
      doubleEntry: pkg,
      profile: biz1Profile,
      cases: biz1Cases,
      entries: biz1Entries,
      accountingConfig: { ...customConfig, priorYearRevenue: 650_000_000 },
    });
    expect(extForms.regimeAssessment.regime).toBe('external_adjustment');
    expect(extForms.regimeAssessment.canSelfFileDirectly).toBe(false);

    // Form 47: 43,527,000 + 1,200,000 - 200,000 = 44,527,000
    expect(forms.form47.bookNetIncome).toBe(43_527_000);
    expect(forms.form47.totalAdditions).toBe(1_200_000);
    expect(forms.form47.totalDeductions).toBe(200_000);
    expect(forms.form47.adjustedTaxableIncome).toBe(44_527_000);

    // Form 52: VAT taxable (7,920,000) + VAT exempt goods (460,000,000) + non-op (85,000) === ledger (468,005,000)
    expect(forms.form52.vatTaxableSupply).toBe(7_920_000);
    expect(forms.form52.vatExemptGoodsSupply).toBe(460_000_000);
    expect(forms.form52.vatReportedTotal).toBe(467_920_000);
    expect(forms.form52.ledgerGrossIncome).toBe(468_005_000);
    expect(forms.form52.reconciliationDiff).toBe(0);
    expect(forms.form52.isReconciled).toBe(true);

    // Section 64: Case 1 held < 1 year (2026-03-26 -> 2026-08-05 = 132 days) => 70% housing short-term rate triggers comparative tax!
    expect(forms.section64.applicable).toBe(true);
    expect(forms.section64.soldPropertyRows.length).toBe(1);
    expect(forms.section64.soldPropertyRows[0].holdingDays).toBe(132);
    expect(forms.section64.soldPropertyRows[0].appliedCapitalGainsRate).toBe(0.7);
    expect(forms.section64.isSection64Triggered).toBe(true);
    expect(forms.section64.finalEstimatedTax).toBe(forms.section64.comparativeMethodTax);

    // Progressive income tax sanity check (소득세법 제55조)
    expect(calculateProgressiveIncomeTax(14_000_000)).toBe(840_000);
    expect(calculateProgressiveIncomeTax(50_000_000)).toBe(6_240_000);
  });

  test('NTS-3: Douzone classified BS, itemized Cost Statement, symmetric Trial Balance, and General Ledger reconcile 1:1', () => {
    const pkg = buildDoubleEntryPackage(biz1Entries, biz1Cases, biz1Entries, biz1.accountingConfig);

    // Classified Balance Sheet subtotals match grand totals
    const cls = pkg.balanceSheet.classified;
    expect(cls.currentAssetsTotal + cls.nonCurrentAssetsTotal).toBe(pkg.balanceSheet.totalEndingAssets);
    expect(cls.currentLiabilitiesTotal + cls.nonCurrentLiabilitiesTotal).toBe(
      pkg.balanceSheet.totalEndingLiabilities
    );
    expect(cls.equityTotal).toBe(pkg.balanceSheet.totalEndingEquity);
    expect(cls.quickAssetsTotal + cls.inventoryAssetsTotal).toBe(cls.currentAssetsTotal);

    // Standard Cost Statement (표준원가명세서) reconciles to Income Statement COGS
    const cs = pkg.costStatement;
    expect(cs.openingInventory).toBe(0);
    expect(cs.totalCurrentCost).toBe(715_903_000);
    expect(cs.totalAvailableCost - cs.endingInventory).toBe(cs.costOfGoodsSold);
    expect(cs.costOfGoodsSold).toBe(pkg.incomeStatement.totalCogs);
    expect(cs.propertyRows.length).toBe(2); // Case 1 (sold) + Case 3 (ending inventory)
    expect(cs.propertyRows.find((r) => r.caseId === 'demo-case-1')?.isSold).toBe(true);
    expect(cs.propertyRows.find((r) => r.caseId === 'demo-case-3')?.isSold).toBe(false);

    // Full Trial Balance (전기이월 포함) balances symmetrically and 103 보통예금 has positive 145,004,000 debit balance
    expect(pkg.fullTrialBalance.isBalanced).toBe(true);
    expect(pkg.fullTrialBalance.totalDebitSum).toBe(pkg.fullTrialBalance.totalCreditSum);
    expect(pkg.fullTrialBalance.totalDebitBalance).toBe(pkg.fullTrialBalance.totalCreditBalance);
    const tbBank = pkg.fullTrialBalance.rows.find((r) => r.accountCode === '103')!;
    expect(tbBank.debitBalance).toBe(145_004_000);
    expect(tbBank.creditBalance).toBe(0);

    // General Ledger (계정별원장) ending balance matches BS ending amount for every BS account
    for (const bsLine of pkg.balanceSheet.lines) {
      if (bsLine.accountCode === '375') continue; // Net income is closing summary
      const gl = pkg.generalLedgerByAccount.find((g) => g.accountCode === bsLine.accountCode);
      expect(gl).toBeTruthy();
      expect(gl!.endingBalance).toBe(bsLine.endingAmount);
    }
  });

  test('NTS-4: Exact 2025/2026 statutory codes (40-6/7/8), Form 16, Form 40-5 (2% penalty), and Form 74 simplified income', () => {
    // 1. Exact official 2-digit NTS statutory codes
    expect(NTS_BS_CODE_MAP['103']).toBe('03'); // 현금및현금성자산
    expect(NTS_BS_CODE_MAP['146']).toBe('26'); // 완성건물 (판매용부동산, 작성방법 제6호)
    expect(NTS_BS_CODE_MAP['202']).toBe('40'); // 건물
    expect(NTS_BS_CODE_MAP['293']).toBe('74'); // 장기차입금
    expect(NTS_BS_CODE_MAP['295']).toBe('81'); // 임대보증금
    expect(NTS_BS_CODE_MAP['331']).toBe('88'); // 자본금
    expect(NTS_BS_CODE_MAP['375']).toBe('89'); // 당기순손익

    expect(NTS_IS_CODE_MAP['401']).toBe('05'); // 분양수입
    expect(NTS_IS_CODE_MAP['411']).toBe('06'); // 임대수입
    expect(NTS_IS_CODE_MAP['451']).toBe('15'); // 제조·공사·분양·기타원가
    expect(NTS_IS_CODE_MAP['820']).toBe('37'); // 수선비
    expect(NTS_IS_CODE_MAP['831']).toBe('47'); // 지급수수료
    expect(NTS_IS_CODE_MAP['901']).toBe('64'); // 이자수익
    expect(NTS_IS_CODE_MAP['931']).toBe('82'); // 이자비용

    const summary = buildSelfFilingSummary(biz1Entries, biz1Cases, biz1Entries, biz1Profile);
    const pkg = buildDoubleEntryPackage(biz1Entries, biz1Cases, biz1Entries, biz1.accountingConfig);
    const ntsForms = buildNtsTaxAdjustmentForms({
      selfSummary: summary,
      doubleEntry: pkg,
      profile: biz1Profile,
      cases: biz1Cases,
      entries: biz1Entries,
      accountingConfig: biz1.accountingConfig,
    });

    // 2. [별지 제40호의8서식] 제3쪽 3. 분양원가 명세서 (01~54) reconciles 1:1 with 표준손익계산서 17번
    const pcs = pkg.costStatement.parcelCostSchedule;
    expect(pcs.materialCost).toBe(pcs.landAcquisitions);
    expect(pcs.materialCost + pcs.laborCost + pcs.outsourcingCost + pcs.overheadTotal).toBe(
      pcs.totalCurrentConstructionCost
    );
    expect(pcs.completedHousingCost).toBe(715_903_000);
    expect(pcs.completedHousingCost).toBe(pkg.incomeStatement.cogsSchedule.currentInventoryAcquisitions);

    // 3. [별지 제16호서식] 토지등 매매차익 예정신고서 (includes 1.8M disposal brokerage fee as 양도비, not double-counted!)
    const extraNonQualified: LedgerEntry = {
      ...biz1Entries[0],
      id: 'test-simple-receipt-1',
      evidenceCode: 'EV2026-999',
      transactionDate: '2026-09-10',
      ledgerSection: 'expense',
      auctionCategory: '기타비용',
      expenditureNature: 'operating',
      evidenceType: 'simple_receipt',
      supplyAmount: 500_000,
      vatAmount: 0,
      totalAmount: 500_000,
      isVatDeductible: false,
      counterpartyName: '소규모청소용역',
      description: '간이영수증 3만원 초과 테스트',
    };
    const entriesWithSimple = [...biz1Entries, extraNonQualified];
    const sup = buildStatutorySupplementalForms({
      entries: entriesWithSimple,
      allEntries: entriesWithSimple,
      cases: biz1Cases,
      selfSummary: summary,
      doubleEntry: pkg,
      ntsForms,
    });

    expect(sup.form16.rows.length).toBe(1);
    const f16Row = sup.form16.rows[0];
    expect(f16Row.caseId).toBe('demo-case-1');
    expect(f16Row.disposalProceeds).toBe(460_000_000);
    expect(f16Row.acquisitionCost + f16Row.capitalExpenditure).toBe(416_478_000);
    expect(f16Row.disposalExpenses).toBe(1_800_000);
    expect(f16Row.totalNecessaryExpenses).toBe(418_278_000);
    expect(f16Row.transferGain).toBe(41_722_000);
    expect(f16Row.basicDeduction).toBe(2_500_000);
    expect(f16Row.taxableBase).toBe(39_222_000);
    expect(f16Row.provisionalDeadline).toBe('2026-10-31');
    expect(f16Row.appliedRate).toBe(0.7);
    expect(f16Row.calculatedIncomeTax).toBe(Math.round(39_222_000 * 0.7));
    expect(f16Row.localIncomeTax).toBe(Math.round(f16Row.calculatedIncomeTax * 0.1));

    // 4. [별지 제40호의5서식] 영수증수취명세서 (⑪ 특례 제외 vs ⑫ 제출대상 2% 가산세)
    expect(sup.form40_5.exemptCount).toBeGreaterThan(0);
    expect(sup.form40_5.reportableCount).toBe(1);
    expect(sup.form40_5.reportableTotal).toBe(500_000);
    expect(sup.form40_5.estimatedPenalty2Pct).toBe(10_000);

    // 5. [별지 제74호서식] 간편장부소득금액계산서 (demo-biz-2 김한빛 주택임대)
    const biz2Cases = demo.cases.filter((c) => c.businessId === 'demo-biz-2');
    const biz2Entries = demo.entries.filter((e) => e.businessId === 'demo-biz-2');
    const biz2Profile: UserProfile = {
      ...biz1Profile,
      businessType: 'exempt',
      businessName: '김한빛 주택임대',
      accountingConfig: demo.businesses.find((b) => b.id === 'demo-biz-2')?.accountingConfig,
    };
    const biz2Summary = buildSelfFilingSummary(biz2Entries, biz2Cases, biz2Entries, biz2Profile);
    const biz2De = buildDoubleEntryPackage(biz2Entries, biz2Cases, biz2Entries, biz2Profile.accountingConfig);
    const biz2Nts = buildNtsTaxAdjustmentForms({
      selfSummary: biz2Summary,
      doubleEntry: biz2De,
      profile: biz2Profile,
      cases: biz2Cases,
      entries: biz2Entries,
      accountingConfig: biz2Profile.accountingConfig,
    });
    const biz2Sup = buildStatutorySupplementalForms({
      entries: biz2Entries,
      allEntries: biz2Entries,
      cases: biz2Cases,
      selfSummary: biz2Summary,
      doubleEntry: biz2De,
      ntsForms: biz2Nts,
    });
    expect(biz2Sup.form74.grossRevenue).toBeGreaterThan(0);
    expect(biz2Sup.form74.grossIncome).toBe(
      biz2Sup.form74.grossRevenue - biz2Sup.form74.totalNecessaryExpenses
    );
    expect(biz2Sup.form74.finalSimplifiedIncome).toBe(
      biz2Sup.form74.grossIncome + biz2Sup.form74.additions - biz2Sup.form74.deductions
    );
  });

  const createOfficialPdfTestContext = async () => {
    const fs = await import('fs');
    const path = await import('path');
    const cache = new Map<string, Uint8Array>();
    const assetLoader = async (publicRelativePath: string) => {
      const hit = cache.get(publicRelativePath);
      if (hit) return hit;
      const bytes = new Uint8Array(fs.readFileSync(path.join(process.cwd(), 'public', publicRelativePath)));
      cache.set(publicRelativePath, bytes);
      return bytes;
    };
    const makeCtx = (bizId: string): OfficialNtsFillContext => {
      const biz = demo.businesses.find((b) => b.id === bizId)!;
      const cases = demo.cases.filter((c) => c.businessId === bizId);
      const entries = demo.entries.filter((e) => e.businessId === bizId);
      const cfg = normalizeAccountingConfig(biz.accountingConfig);
      const selfSummary = buildSelfFilingSummary(entries, cases, entries, biz);
      const obligation = evaluateBookkeepingObligation(biz, selfSummary.obligationSalesAmount, 'auto', cases);
      const doubleEntry = buildDoubleEntryPackage(entries, cases, entries, cfg);
      const ntsForms = buildNtsTaxAdjustmentForms({
        selfSummary,
        doubleEntry,
        profile: biz,
        cases,
        entries,
        accountingConfig: cfg,
      });
      const supplementalForms = buildStatutorySupplementalForms({
        entries,
        allEntries: entries,
        cases,
        selfSummary,
        doubleEntry,
        ntsForms,
      });
      return {
        profile: biz,
        periodStart: '2026-01-01',
        periodEnd: '2026-12-31',
        obligation,
        selfSummary,
        doubleEntry,
        ntsForms,
        supplementalForms,
        assetLoader,
      };
    };
    return { doubleCtx: makeCtx('demo-biz-1'), simpleCtx: makeCtx('demo-biz-2') };
  };

  test('NTS-5a: Official untouched 2026 NTS PDFs (40(1), 40-6, 40-7, 40-8) fill cleanly', async () => {
    const { generateOfficialNtsPdfBytes, OFFICIAL_NTS_FORMS } = await import('./ntsOfficialPdfFiller');
    expect(OFFICIAL_NTS_FORMS.length).toBe(9);
    const { doubleCtx } = await createOfficialPdfTestContext();

    const expectedPages: [OfficialNtsFormId, number][] = [
      ['form_40_1', 5],
      ['form_40_6', 2],
      ['form_40_7', 2],
      ['form_40_8', 1],
    ];
    for (const [formId, pages] of expectedPages) {
      const res = await generateOfficialNtsPdfBytes(formId, doubleCtx);
      expect(res.pageCount).toBe(pages);
      expect(res.bytes.byteLength).toBeGreaterThan(50_000);
      expect(String.fromCharCode(...res.bytes.slice(0, 5))).toBe('%PDF-');
      expect(res.filename.endsWith('.pdf')).toBe(true);
    }
  });

  test('NTS-5b: Official untouched 2026 NTS PDFs (47, 52(2), 16, 40-5, 74) fill cleanly', async () => {
    const { generateOfficialNtsPdfBytes } = await import('./ntsOfficialPdfFiller');
    const { doubleCtx, simpleCtx } = await createOfficialPdfTestContext();

    const expectedPages: [OfficialNtsFormId, OfficialNtsFillContext, number][] = [
      ['form_47', doubleCtx, 1],
      ['form_52', doubleCtx, 2],
      ['form_16', doubleCtx, 5],
      ['form_40_5', doubleCtx, 3],
      ['form_74', simpleCtx, 4],
    ];
    for (const [formId, ctx, pages] of expectedPages) {
      const res = await generateOfficialNtsPdfBytes(formId, ctx);
      expect(res.pageCount).toBe(pages);
      expect(res.bytes.byteLength).toBeGreaterThan(50_000);
      expect(String.fromCharCode(...res.bytes.slice(0, 5))).toBe('%PDF-');
      expect(res.filename.endsWith('.pdf')).toBe(true);
    }
  });

  test('NTS-5c: Official untouched NTS merged double-entry filing package (21 pages)', async () => {
    const { generateOfficialNtsPackagePdfBytes } = await import('./ntsOfficialPdfFiller');
    const { doubleCtx } = await createOfficialPdfTestContext();

    const doublePkg = await generateOfficialNtsPackagePdfBytes(doubleCtx);
    expect(doublePkg.includedForms).toEqual([
      'form_40_1',
      'form_40_6',
      'form_40_7',
      'form_40_8',
      'form_47',
      'form_52',
      'form_16',
      'form_40_5',
    ]);
    expect(doublePkg.pageCount).toBe(5 + 2 + 2 + 1 + 1 + 2 + 5 + 3);
    expect(String.fromCharCode(...doublePkg.bytes.slice(0, 5))).toBe('%PDF-');
  });

  test('NTS-5d: Official untouched NTS merged simplified filing package (12 pages)', async () => {
    const { generateOfficialNtsPackagePdfBytes } = await import('./ntsOfficialPdfFiller');
    const { simpleCtx } = await createOfficialPdfTestContext();

    const simplePkg = await generateOfficialNtsPackagePdfBytes(simpleCtx);
    expect(simplePkg.includedForms).toEqual(['form_40_1', 'form_74', 'form_40_5']);
    expect(simplePkg.pageCount).toBe(5 + 4 + 3);
    expect(String.fromCharCode(...simplePkg.bytes.slice(0, 5))).toBe('%PDF-');
  });

  test('L-1 (장부 사례 1): 동일 비용(샷시 자본적지출·도배 수익적지출·5만 원 간이영수증) — 일반과세자 vs 간이과세자 vs 비사업자 개인 분기 검증', () => {
    const commercialCase: AuctionCase = {
      ...biz1Cases[0],
      id: 'l1-shop',
      taxType: 'taxable',
      status: 'holding',
      metadata: {
        ...biz1Cases[0].metadata,
        propertySubtype: 'commercial',
        exclusiveAreaSqm: 110,
        acquisitionPurpose: 'rental',
      },
    };
    const generalProfile: UserProfile = { ...biz1Profile, businessType: 'general' };
    const simplifiedProfile: UserProfile = { ...biz1Profile, businessType: 'simplified' };
    const individualProfile: UserProfile = { ...biz1Profile, businessType: 'individual' };

    // 1) 일반과세자: 샷시(550만/VAT 50만) 공제 O, 5만 원 간이영수증 2% 가산세 경고 O
    const genSash = classifyAuctionExpense(
      { auctionCategory: '자본적지출(수리)', totalAmount: 5_500_000, vatAmount: 500_000, evidenceType: 'tax_invoice' },
      commercialCase,
      generalProfile
    );
    expect(genSash.isVatDeductible).toBe(true);
    expect(genSash.ledgerSection).toBe('fixed_asset');
    expect(genSash.expenditureNature).toBe('capital');

    const genSimple50k = classifyAuctionExpense(
      { auctionCategory: '기타비용', totalAmount: 50_000, vatAmount: 0, evidenceType: 'simple_receipt' },
      commercialCase,
      generalProfile
    );
    expect(genSimple50k.warningFlags.some((w) => w.includes('가산세 2%'))).toBe(true);

    // 2) 간이과세자: 샷시 전액공제 불가 + 0.5% 세액공제 안내 경고
    const simpSash = classifyAuctionExpense(
      { auctionCategory: '자본적지출(수리)', totalAmount: 5_500_000, vatAmount: 500_000, evidenceType: 'tax_invoice' },
      commercialCase,
      simplifiedProfile
    );
    expect(simpSash.isVatDeductible).toBe(false);
    expect(simpSash.warningFlags.some((w) => w.includes('간이과세자'))).toBe(true);

    // 3) 비사업자 개인(양도세 대비): 5만 원 간이영수증 2% 가산세 경고 없음, 도배(수익적지출) 양도세 불인정 경고 O
    const indSimple50k = classifyAuctionExpense(
      { auctionCategory: '기타비용', totalAmount: 50_000, vatAmount: 0, evidenceType: 'simple_receipt' },
      commercialCase,
      individualProfile
    );
    expect(indSimple50k.warningFlags.some((w) => w.includes('가산세 2%'))).toBe(false);

    const indWallpaper = classifyAuctionExpense(
      { auctionCategory: '수익적지출(수선)', totalAmount: 1_100_000, vatAmount: 100_000, evidenceType: 'credit_card' },
      commercialCase,
      individualProfile
    );
    expect(indWallpaper.isVatDeductible).toBe(false);
    expect(indWallpaper.warningFlags.some((w) => w.includes('양도세 필요경비 불인정'))).toBe(true);
  });

  test('L-2 (장부 사례 2): 미매도 계약금(선수금 3천만) + 임대보증금(5천만) + 위약금(1천만) + 관리비 정산(55만) 혼합 시 부채/수입 완전 분리 & 대차 일치', () => {
    const mixedCase: AuctionCase = {
      ...biz1Cases[0],
      id: 'l2-mixed',
      taxType: 'mixed',
      status: 'holding',
      winningBidAmount: 400_000_000,
      metadata: {
        ...biz1Cases[0].metadata,
        propertySubtype: 'commercial',
        acquisitionPurpose: 'rental',
      },
    };
    const mk = (overrides: Partial<LedgerEntry> & { id: string }): LedgerEntry => ({
      ownerId: 'u',
      businessId: 'b',
      caseId: 'l2-mixed',
      evidenceCode: overrides.id,
      transactionDate: '2026-06-15',
      ledgerSection: 'income',
      auctionCategory: '기타비용',
      description: 'test',
      counterpartyName: '상대방',
      counterpartyBizNo: '',
      supplyAmount: 0,
      vatAmount: 0,
      totalAmount: 0,
      paymentMethod: 'transfer',
      evidenceType: 'transfer_agreement',
      isVatDeductible: false,
      expenditureNature: 'income',
      warningFlags: [],
      isVerified: true,
      memo: '',
      createdAt: '',
      updatedAt: '',
      ...overrides,
    });

    const entries: LedgerEntry[] = [
      mk({
        id: 'L2-1',
        transactionDate: '2026-02-10',
        ledgerSection: 'fixed_asset',
        auctionCategory: '낙찰가/잔금',
        expenditureNature: 'acquisition',
        evidenceType: 'tax_notice',
        paymentMethod: 'court',
        supplyAmount: 400_000_000,
        totalAmount: 400_000_000,
      }),
      mk({
        id: 'L2-2',
        transactionDate: '2026-03-01',
        auctionCategory: '임대보증금 수령',
        supplyAmount: 50_000_000,
        totalAmount: 50_000_000,
      }),
      mk({
        id: 'L2-3',
        transactionDate: '2026-05-10',
        auctionCategory: '계약금·중도금 수령',
        supplyAmount: 30_000_000,
        totalAmount: 30_000_000,
      }),
      mk({
        id: 'L2-4',
        transactionDate: '2026-06-20',
        auctionCategory: '위약금·보상금',
        supplyAmount: 10_000_000,
        totalAmount: 10_000_000,
      }),
      mk({
        id: 'L2-5',
        transactionDate: '2026-07-05',
        auctionCategory: '관리비·공과금 정산수입',
        evidenceType: 'tax_invoice',
        supplyAmount: 500_000,
        vatAmount: 50_000,
        totalAmount: 550_000,
      }),
    ];

    const summary = buildSelfFilingSummary(entries, [mixedCase], entries, biz1Profile);
    expect(summary.totalLiabilityDeposits).toBe(50_000_000); // 보증금 5천만 -> 부채
    expect(summary.totalPendingAdvances).toBe(30_000_000); // 미매도 계약금 3천만 -> 선수금 부채
    expect(summary.totalIncomeSupply).toBe(10_500_000); // 위약금 1천만 + 관리비 공급가 50만만 매출!
    expect(summary.vatSalesTax).toBe(50_000);

    const cfg: BusinessAccountingConfig = {
      ...normalizeAccountingConfig(undefined),
      openingCashBank: 420_000_000,
    };
    const dbl = buildDoubleEntryPackage(entries, [mixedCase], entries, cfg);
    expect(dbl.isBalanced).toBe(true);
    expect(dbl.balanceSheet.isEndingBsBalanced).toBe(true);
    expect(dbl.balanceSheet.lines.find((l) => l.accountCode === '259')?.amount).toBe(30_000_000);
    expect(dbl.balanceSheet.lines.find((l) => l.accountCode === '295')?.amount).toBe(50_000_000);
  });

  test('L-3 (장부 사례 3): 역마진 손실 매도(원가 3억 1,950만 → 매도가 2억 9,500만 · 중개비 150만) — 결손금·대차일치·별지 16호 양도차손 검증', () => {
    const lossCase: AuctionCase = {
      ...biz1Cases[0],
      id: 'l3-loss',
      status: 'sold',
      winningBidAmount: 300_000_000,
      bidDate: '2026-01-10',
      balanceDueDate: '2026-02-10',
      metadata: {
        ...biz1Cases[0].metadata,
        acquisitionPurpose: 'trading',
        propertySubtype: 'apartment',
        exclusiveAreaSqm: 84,
      },
    };
    const mk = (overrides: Partial<LedgerEntry> & { id: string }): LedgerEntry => ({
      ownerId: 'u',
      businessId: 'b',
      caseId: 'l3-loss',
      evidenceCode: overrides.id,
      transactionDate: '2026-02-10',
      ledgerSection: 'fixed_asset',
      auctionCategory: '낙찰가/잔금',
      description: 'loss-test',
      counterpartyName: '거래처',
      counterpartyBizNo: '',
      supplyAmount: 0,
      vatAmount: 0,
      totalAmount: 0,
      paymentMethod: 'transfer',
      evidenceType: 'tax_notice',
      isVatDeductible: false,
      expenditureNature: 'acquisition',
      warningFlags: [],
      isVerified: true,
      memo: '',
      createdAt: '',
      updatedAt: '',
      ...overrides,
    });

    const entries: LedgerEntry[] = [
      mk({ id: 'L3-1', auctionCategory: '낙찰가/잔금', supplyAmount: 300_000_000, totalAmount: 300_000_000 }),
      mk({ id: 'L3-2', auctionCategory: '취득세·등록세', supplyAmount: 3_500_000, totalAmount: 3_500_000 }),
      mk({ id: 'L3-3', auctionCategory: '명도·이사비', evidenceType: 'transfer_agreement', supplyAmount: 4_000_000, totalAmount: 4_000_000 }),
      mk({ id: 'L3-4', auctionCategory: '자본적지출(수리)', expenditureNature: 'capital', evidenceType: 'tax_invoice', supplyAmount: 12_000_000, totalAmount: 12_000_000 }),
      mk({ id: 'L3-5', transactionDate: '2026-08-20', ledgerSection: 'income', auctionCategory: '매도대금(양도/매각)', expenditureNature: 'income', evidenceType: 'transfer_agreement', supplyAmount: 295_000_000, totalAmount: 295_000_000 }),
      mk({ id: 'L3-6', transactionDate: '2026-08-20', ledgerSection: 'expense', auctionCategory: '중개보수', expenditureNature: 'acquisition', evidenceType: 'tax_invoice', supplyAmount: 1_500_000, totalAmount: 1_500_000 }),
    ];

    const summary = buildSelfFilingSummary(entries, [lossCase], entries, biz1Profile);
    expect(summary.soldPropertyCogs).toBe(319_500_000);
    // 매도 중개보수(150만)는 소득세법 제97조 양도비 필요경비 포함 -> 295,000,000 - 321,000,000 = -26,000,000원
    expect(summary.propertyTransfers[0].estimatedTransferGain).toBe(-26_000_000);

    const cfg: BusinessAccountingConfig = {
      ...normalizeAccountingConfig(undefined),
      openingCashBank: 350_000_000,
    };
    const dbl = buildDoubleEntryPackage(entries, [lossCase], entries, cfg);
    expect(dbl.isBalanced).toBe(true);
    expect(dbl.incomeStatement.totalRevenue).toBe(295_000_000);
    expect(dbl.incomeStatement.totalCogs).toBe(319_500_000);
    expect(dbl.incomeStatement.grossProfit).toBe(-24_500_000);
    expect(dbl.incomeStatement.netIncome).toBe(-26_000_000); // 결손금 2,600만 원 정확 반영
    expect(dbl.balanceSheet.isEndingBsBalanced).toBe(true); // 적자 결손금에서도 재무상태표 차변=대변 1원 오차 없이 일치!

    const ntsForms = buildNtsTaxAdjustmentForms({
      entries,
      cases: [lossCase],
      profile: biz1Profile,
      selfSummary: summary,
      doubleEntry: dbl,
      accountingConfig: cfg,
    });
    const sup = buildStatutorySupplementalForms({
      entries,
      allEntries: entries,
      cases: [lossCase],
      selfSummary: summary,
      doubleEntry: dbl,
      ntsForms,
    });
    expect(sup.form16.rows.length).toBe(1);
    expect(sup.form16.rows[0].transferGain).toBe(-26_000_000); // 매도중개비 150만 포함 양도차손 -2,600만
    expect(sup.form16.rows[0].calculatedIncomeTax).toBe(0); // 양도차손이므로 산출세액 0원!
  });

  test('L-4 (장부 사례 4): 3만 원 경계 비적격증빙 & 법정 예외(명도합의금·낙찰잔금) — 별지 제40호의5 영수증수취명세서 2% 가산세 정밀 검증', () => {
    const corpProfile: UserProfile = { ...biz1Profile, businessType: 'corporate', businessName: '(주)테스트법인' };
    const baseCase: AuctionCase = { ...biz1Cases[0], id: 'l4-case', status: 'holding' };
    const mk = (overrides: Partial<LedgerEntry> & { id: string }): LedgerEntry => ({
      ownerId: 'u',
      businessId: 'b',
      caseId: 'l4-case',
      evidenceCode: overrides.id,
      transactionDate: '2026-04-10',
      ledgerSection: 'expense',
      auctionCategory: '기타비용',
      description: 'receipt-test',
      counterpartyName: '상대처',
      counterpartyBizNo: '',
      supplyAmount: overrides.totalAmount || 0,
      vatAmount: 0,
      totalAmount: 0,
      paymentMethod: 'cash',
      evidenceType: 'simple_receipt',
      isVatDeductible: false,
      expenditureNature: 'operating',
      warningFlags: [],
      isVerified: true,
      memo: '',
      createdAt: '',
      updatedAt: '',
      ...overrides,
    });

    const entries: LedgerEntry[] = [
      mk({ id: 'L4-1', totalAmount: 25_000, evidenceType: 'simple_receipt', description: '3만 원 이하 간이영수증 (가산세 제외)' }),
      mk({ id: 'L4-2', totalAmount: 80_000, evidenceType: 'simple_receipt', description: '3만 원 초과 간이영수증 (2% 가산세)' }),
      mk({ id: 'L4-3', totalAmount: 250_000, evidenceType: 'none', description: '3만 원 초과 증빙 미첨부 (2% 가산세)' }),
      mk({ id: 'L4-4', ledgerSection: 'fixed_asset', auctionCategory: '명도·이사비', expenditureNature: 'acquisition', evidenceType: 'transfer_agreement', paymentMethod: 'transfer', totalAmount: 5_000_000, description: '명도 합의금 (예외 제외)' }),
      mk({ id: 'L4-5', ledgerSection: 'fixed_asset', auctionCategory: '낙찰가/잔금', expenditureNature: 'acquisition', evidenceType: 'transfer_agreement', paymentMethod: 'transfer', totalAmount: 150_000_000, description: '낙찰 잔금 (예외 제외)' }),
    ];

    const summary = buildSelfFilingSummary(entries, [baseCase], entries, corpProfile);
    const dbl = buildDoubleEntryPackage(entries, [baseCase], entries, {
      ...normalizeAccountingConfig(undefined),
      openingCashBank: 200_000_000,
    });
    const ntsForms = buildNtsTaxAdjustmentForms({
      entries,
      cases: [baseCase],
      profile: corpProfile,
      selfSummary: summary,
      doubleEntry: dbl,
      accountingConfig: normalizeAccountingConfig(undefined),
    });
    const sup = buildStatutorySupplementalForms({
      entries,
      allEntries: entries,
      cases: [baseCase],
      selfSummary: summary,
      doubleEntry: dbl,
      ntsForms,
    });

    expect(sup.form40_5.reportableCount).toBe(2); // 8만 + 25만 2건만 가산세 대상!
    expect(sup.form40_5.reportableTotal).toBe(330_000);
    expect(sup.form40_5.estimatedPenalty2Pct).toBe(6_600); // 330,000 * 2% = 6,600원
  });

  test('L-5 (장부 사례 5): 업무용 화물차(공제 O) vs 비영업용 승용차(불공제) vs 토지 매입세액 불공제 + 간주임대료 매출부가세 검증', () => {
    const truckCase: AuctionCase = {
      ...biz1Cases[0],
      id: 'l5-truck',
      assetType: 'vehicle',
      taxType: 'taxable',
      metadata: { isNonBusinessPassengerCar: false },
    };
    const sedanCase: AuctionCase = {
      ...biz1Cases[0],
      id: 'l5-sedan',
      assetType: 'vehicle',
      taxType: 'taxable',
      metadata: { isNonBusinessPassengerCar: true },
    };
    const landCase: AuctionCase = {
      ...biz1Cases[0],
      id: 'l5-land',
      assetType: 'real_estate',
      taxType: 'taxable',
      metadata: { propertySubtype: 'land', acquisitionPurpose: 'trading' },
    };

    const truckRepair = classifyAuctionExpense(
      { auctionCategory: '수익적지출(수선)', totalAmount: 1_100_000, vatAmount: 100_000, evidenceType: 'tax_invoice' },
      truckCase,
      biz1Profile
    );
    expect(truckRepair.isVatDeductible).toBe(true);

    const sedanRepair = classifyAuctionExpense(
      { auctionCategory: '수익적지출(수선)', totalAmount: 1_100_000, vatAmount: 100_000, evidenceType: 'tax_invoice' },
      sedanCase,
      biz1Profile
    );
    expect(sedanRepair.isVatDeductible).toBe(false);
    expect(sedanRepair.warningFlags.some((w) => w.includes('비영업용 소형승용차'))).toBe(true);

    const landWork = classifyAuctionExpense(
      { auctionCategory: '자본적지출(수리)', totalAmount: 5_500_000, vatAmount: 500_000, evidenceType: 'tax_invoice' },
      landCase,
      biz1Profile
    );
    expect(landWork.isVatDeductible).toBe(false);
    expect(landWork.warningFlags.some((w) => w.includes('토지 관련 매입세액 불공제'))).toBe(true);

    // 상가 간주임대료 정산 매출부가세 집계 확인
    const deemedEntry: LedgerEntry = {
      id: 'L5-deemed',
      ownerId: 'u',
      businessId: 'b',
      caseId: 'l5-truck',
      evidenceCode: 'EV-DEEMED',
      transactionDate: '2026-06-30',
      ledgerSection: 'income',
      auctionCategory: '간주임대료 정산',
      description: '상가 보증금 1기 간주임대료',
      counterpartyName: '자체정산',
      counterpartyBizNo: '',
      supplyAmount: 1_000_000,
      vatAmount: 100_000,
      totalAmount: 1_100_000,
      paymentMethod: 'other',
      evidenceType: 'tax_notice',
      isVatDeductible: false,
      expenditureNature: 'income',
      warningFlags: [],
      isVerified: true,
      memo: '',
      createdAt: '',
      updatedAt: '',
    };
    const vatSum = buildSelfFilingSummary([deemedEntry], [truckCase], [deemedEntry], biz1Profile);
    expect(vatSum.vatSalesSupply).toBe(1_000_000);
    expect(vatSum.vatSalesTax).toBe(100_000);
  });

  test('L-6 (장부 사례 6): 업종별 복식부기·간편장부·외부조정 경계선 검증 (임대 7,500만 · 일반 8,000만 · 법인 매출 0원)', () => {
    const rentalCase: AuctionCase = {
      ...biz1Cases[0],
      metadata: { ...biz1Cases[0].metadata, acquisitionPurpose: 'rental' },
    };
    const tradingCase: AuctionCase = {
      ...biz1Cases[0],
      metadata: { ...biz1Cases[0].metadata, acquisitionPurpose: 'trading' },
    };

    // 1) 주택임대 개인: 7,400만(간편) vs 7,500만(복식)
    const rentalExemptProfile: UserProfile = {
      ...biz1Profile,
      businessType: 'exempt',
      accountingConfig: { ...normalizeAccountingConfig(undefined), priorYearRevenue: 74_000_000 },
    };
    expect(evaluateBookkeepingObligation(rentalExemptProfile, 74_000_000, 'auto', [rentalCase]).regime).toBe('simplified');

    const rentalOver75Profile: UserProfile = {
      ...rentalExemptProfile,
      accountingConfig: { ...normalizeAccountingConfig(undefined), priorYearRevenue: 75_000_000 },
    };
    expect(evaluateBookkeepingObligation(rentalOver75Profile, 75_000_000, 'auto', [rentalCase]).regime).toBe('double_entry');

    // 2) 일반과세자 8천만 기준: 7,900만(간편) vs 8,100만(복식)
    const generalUnder80: UserProfile = {
      ...biz1Profile,
      businessType: 'general',
      accountingConfig: { ...normalizeAccountingConfig(undefined), priorYearRevenue: 0 },
    };
    expect(evaluateBookkeepingObligation(generalUnder80, 79_000_000, 'auto', [tradingCase]).regime).toBe('simplified');
    expect(evaluateBookkeepingObligation(generalUnder80, 81_000_000, 'auto', [tradingCase]).regime).toBe('double_entry');

    // 3) 신규 법인(매출 0원): 무조건 복식부기 의무자!
    const zeroRevCorp: UserProfile = {
      ...biz1Profile,
      businessType: 'corporate',
      accountingConfig: { ...normalizeAccountingConfig(undefined), priorYearRevenue: 0 },
    };
    expect(evaluateBookkeepingObligation(zeroRevCorp, 0, 'auto', [tradingCase]).regime).toBe('double_entry');
  });

  test('L-7 (장부 사례 7): 보유 건물 감가상각비 체크박스 OFF/ON — 임대건물만 정액법 상각(토지·매매용 제외) 및 Dr 818 / Cr 203 대차 1:1 일치', () => {
    const rentalBldg: AuctionCase = {
      ...biz1Cases[0],
      id: 'l7-rental-bldg',
      caseNumber: '2025타경70001',
      title: '분당 임대 상가 건물',
      status: 'holding',
      balanceDueDate: '2025-05-01',
      winningBidAmount: 400_000_000,
      metadata: {
        ...biz1Cases[0].metadata,
        propertySubtype: 'commercial',
        acquisitionPurpose: 'rental',
      },
    };
    const landPlot: AuctionCase = {
      ...biz1Cases[0],
      id: 'l7-land',
      caseNumber: '2025타경70002',
      title: '용인 나대지 토지',
      status: 'holding',
      balanceDueDate: '2025-03-01',
      winningBidAmount: 200_000_000,
      metadata: {
        ...biz1Cases[0].metadata,
        propertySubtype: 'land',
        acquisitionPurpose: 'rental',
      },
    };
    const tradingApt: AuctionCase = {
      ...biz1Cases[0],
      id: 'l7-trading-apt',
      caseNumber: '2026타경70003',
      title: '수원 매매용 재고 아파트',
      status: 'holding',
      balanceDueDate: '2026-01-15',
      winningBidAmount: 300_000_000,
      metadata: {
        ...biz1Cases[0].metadata,
        propertySubtype: 'apartment',
        acquisitionPurpose: 'trading',
      },
    };

    const sampleEntries: LedgerEntry[] = [
      {
        ...biz1Entries[0],
        id: 'l7-ent-1',
        caseId: rentalBldg.id,
        transactionDate: '2026-01-10',
        ledgerSection: 'fixed_asset',
        auctionCategory: '낙찰가/잔금',
        supplyAmount: 400_000_000,
        vatAmount: 0,
        totalAmount: 400_000_000,
        isVatDeductible: false,
      },
      {
        ...biz1Entries[0],
        id: 'l7-ent-2',
        caseId: rentalBldg.id,
        transactionDate: '2026-06-15',
        ledgerSection: 'income',
        auctionCategory: '월세·임대료 수입',
        supplyAmount: 24_000_000,
        vatAmount: 0,
        totalAmount: 24_000_000,
        isVatDeductible: false,
      },
    ];
    const cases3 = [rentalBldg, landPlot, tradingApt];

    // 1) OFF (default): depreciation = 0
    const offCfg = normalizeAccountingConfig({
      depreciationConfig: { enabled: false, buildingRatioPct: 60, usefulLifeYears: 40 },
    });
    const dblOff = buildDoubleEntryPackage(sampleEntries, cases3, sampleEntries, offCfg);
    expect(dblOff.depreciationSchedule.enabled).toBe(false);
    expect(dblOff.depreciationSchedule.totalDepreciation).toBe(0);
    // Preview still knows 4억 * 60% / 40년 = 6,000,000원!
    expect(dblOff.depreciationSchedule.previewTotalDepreciation).toBe(6_000_000);
    expect(dblOff.depreciationSchedule.items.length).toBe(1); // Only rentalBldg (excludes land & trading!)

    // 2) ON: 4억 * 60% = 2.4억 / 40년 = 6,000,000원 -> Dr 818 / Cr 203 balanced 1:1!
    const onCfg = normalizeAccountingConfig({
      depreciationConfig: { enabled: true, buildingRatioPct: 60, usefulLifeYears: 40 },
    });
    const dblOn = buildDoubleEntryPackage(sampleEntries, cases3, sampleEntries, onCfg);
    expect(dblOn.depreciationSchedule.enabled).toBe(true);
    expect(dblOn.depreciationSchedule.totalDepreciation).toBe(6_000_000);
    expect(dblOn.isBalanced).toBe(true);
    expect(dblOn.totalDebit).toBe(dblOn.totalCredit);
    expect(dblOn.balanceSheet.isEndingBsBalanced).toBe(true);

    // IS has 818 감가상각비 (NTS code 35) and netIncome drops by exactly 6,000,000
    const depIsLine = dblOn.incomeStatement.lines.find((l) => l.accountCode === '818');
    expect(depIsLine).toBeTruthy();
    expect(depIsLine!.ntsCode).toBe('35');
    expect(depIsLine!.amount).toBe(6_000_000);
    expect(dblOn.incomeStatement.netIncome).toBe(dblOff.incomeStatement.netIncome - 6_000_000);

    // BS has 203 감가상각누계액(건물) (-6,000,000 contra-asset under NTS code 40)
    const depBsLine = dblOn.balanceSheet.lines.find((l) => l.accountCode === '203');
    expect(depBsLine).toBeTruthy();
    expect(depBsLine!.ntsCode).toBe('40');
    expect(depBsLine!.endingAmount).toBe(-6_000_000);

    // SelfFilingSummary also reflects 6,000,000 when profile.accountingConfig.depreciationConfig.enabled = true
    const sumOff = buildSelfFilingSummary(sampleEntries, cases3, sampleEntries, {
      ...biz1Profile,
      accountingConfig: offCfg,
    });
    const sumOn = buildSelfFilingSummary(sampleEntries, cases3, sampleEntries, {
      ...biz1Profile,
      accountingConfig: onCfg,
    });
    expect(sumOn.totalExpenseTaxBook).toBe(sumOff.totalExpenseTaxBook + 6_000_000);
    expect(sumOn.operatingNetIncome).toBe(sumOff.operatingNetIncome - 6_000_000);
  });
});



