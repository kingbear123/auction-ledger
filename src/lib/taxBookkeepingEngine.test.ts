import { describe, expect, test } from 'bun:test';
import {
  buildDoubleEntryPackage,
  buildSelfFilingSummary,
  calculateProvisionalFilingDeadline,
  classifyAuctionExpense,
  evaluateBookkeepingObligation,
} from './taxBookkeepingEngine';
import { buildVirtualDemoDataset } from './demoDataset';
import type { AuctionCase, LedgerEntry, UserProfile } from '../types/domain';

describe('Korean Tax Bookkeeping & Double-Entry Accounting Engine', () => {
  const demo = buildVirtualDemoDataset('test-user');
  const biz1Cases = demo.cases.filter((c) => c.businessId === 'demo-biz-1');
  const biz1Entries = demo.entries.filter((e) => e.businessId === 'demo-biz-1');
  const biz1Profile: UserProfile = {
    ownerId: 'test-user',
    businessType: 'general',
    businessName: '한빛부동산매매',
    ownerName: '김한빛',
    bizRegNo: '214-23-54910',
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
});
