import { describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { buildVirtualDemoDataset } from './demoDataset';
import {
  generateLargeSampleStatementCsv,
  parseBankCardStatementFile,
} from './bankCardStatementImporter';
import {
  buildDoubleEntryPackage,
  buildNtsTaxAdjustmentForms,
  buildSelfFilingSummary,
  buildStatutorySupplementalForms,
  evaluateBookkeepingObligation,
  generateNextEvidenceCode,
  normalizeAccountingConfig,
} from './taxBookkeepingEngine';
import {
  buildHeldRealEstatePortfolio,
  buildRealEstateTaxAlerts,
  calculateComprehensiveTaxPortfolio,
  calculatePropertyTaxPortfolio,
} from './realEstateTaxEngine';
import { runLiveLedgerDiagnostics } from './helpBotEngine';
import { generateOfficialNtsPackagePdfBytes } from './ntsOfficialPdfFiller';
import type { LedgerEntry } from '../types/domain';

function makeCsvFile(name: string, csv: string) {
  const bytes = new TextEncoder().encode(csv);
  const ab = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(ab).set(bytes);
  return {
    name,
    arrayBuffer: async () => ab,
  };
}

describe('High-Volume Full-Year Stress Test (8 Properties · 100~220+ Entries · Corporate NTS PDF & Holding Tax)', () => {
  const demo = buildVirtualDemoDataset('stress-user');
  const corpBiz = demo.businesses.find((b) => b.id === 'demo-biz-3')!;
  const corpCases = demo.cases.filter((c) => c.businessId === 'demo-biz-3');
  const corpEntries = demo.entries.filter((e) => e.businessId === 'demo-biz-3');

  test('HV-1: Corporate high-volume dataset spans 8 diverse assets, 100+ entries across all 12 months, and balances double-entry 1:1', () => {
    expect(corpBiz.businessType).toBe('corporate');
    expect(corpCases.length).toBe(8);
    expect(corpEntries.length).toBeGreaterThan(100);

    // Every single month (01..12) should have transactions
    const monthsCovered = new Set(corpEntries.map((e) => e.transactionDate.slice(5, 7)));
    expect(monthsCovered.size).toBe(12);

    const selfSummary = buildSelfFilingSummary(corpEntries, corpCases, corpEntries, corpBiz);
    const obligation = evaluateBookkeepingObligation(corpBiz, selfSummary.obligationSalesAmount, 'auto', corpCases);
    expect(obligation.regime).toBe('double_entry');

    const dbl = buildDoubleEntryPackage(corpEntries, corpCases, corpEntries, corpBiz.accountingConfig);
    expect(dbl.isBalanced).toBe(true);
    expect(dbl.totalDebit).toBe(dbl.totalCredit);
    expect(dbl.journalLines.length).toBeGreaterThan(200);
    expect(dbl.balanceSheet.isEndingBsBalanced).toBe(true);

    // Ending cash/bank (기초잔액 + 당기증감) must stay positive with realistic corporate opening cash + loans
    const bankRow = dbl.balanceSheet.lines.find((r) => r.accountCode === '103');
    expect(bankRow).toBeTruthy();
    expect(bankRow!.endingAmount).toBeGreaterThan(0);

    // Both sold properties (대치동 + 해운대) should produce COGS relief (> 1.8B KRW)
    expect(selfSummary.soldPropertyCogs).toBeGreaterThan(1_800_000_000);
    expect(selfSummary.propertyTransfers.filter((p) => p.disposalProceeds > 0).length).toBe(2);

    // Live HelpBot diagnostics should run cleanly without crashing on 100+ entries
    const diags = runLiveLedgerDiagnostics({
      profile: corpBiz,
      cases: corpCases,
      entries: corpEntries,
      pendingInboxCount: 2,
    });
    expect(diags.length).toBeGreaterThan(0);
  });

  test('HV-2: Corporate holding tax (취득세·재산세·종부세) accurately reflects 7 real-estate assets, 50% joint share, 합산배제, and corporate 0-won deduction', () => {
    const holdings = buildHeldRealEstatePortfolio(corpCases);
    // 7 real estate total -> 2 sold excluded from active holding tax -> 5 active real estate holdings!
    expect(holdings.length).toBe(5);

    const jointOfficetel = holdings.find((h) => h.caseId === 'demo-corp-case-3')!;
    expect(jointOfficetel.ownershipSharePct).toBe(50);

    const excludedVilla = holdings.find((h) => h.caseId === 'demo-corp-case-4')!;
    expect(excludedVilla.zongbuExcluded).toBe(true);

    const propSummary = calculatePropertyTaxPortfolio(holdings, {
      isCorporate: true,
      isSingleHouseholdOneHouse: false,
      includeUrbanAreaTax: true,
    });
    expect(propSummary.rows.length).toBe(5);
    expect(propSummary.totalAnnualPropertyTax).toBeGreaterThan(0);
    expect(propSummary.totalJulyDue + propSummary.totalSeptemberDue).toBe(propSummary.totalAnnualPropertyTax);

    const zongbuSummary = calculateComprehensiveTaxPortfolio(holdings, {
      isCorporate: true,
      isSingleHouseholdOneHouse: false,
      ownerAge: 45,
      holdingYears: 2,
      housingFairMarketRatio: 0.6,
      extraOwnedHousingCount: 0,
      extraHousingOfficialPrice: 0,
    });
    expect(zongbuSummary.housingBasicDeduction).toBe(0); // 법인 기본공제 0원
    expect(zongbuSummary.excludedHousingCount).toBe(1); // 잠실 빌라 합산배제

    const alerts = buildRealEstateTaxAlerts({
      holdings,
      cases: corpCases,
      profile: corpBiz,
      propertyTax: propSummary,
      zongbu: zongbuSummary,
      todayISO: '2026-05-15',
    });
    expect(alerts.length).toBeGreaterThan(3);
  });

  test('HV-3: Official untouched 2026 NTS merged PDF package generates cleanly for 100+ entry corporate portfolio', async () => {
    const assetLoader = async (relUrl: string) => {
      const cleanRel = relUrl.replace(/^\/+/, '');
      const fullPath = path.join(process.cwd(), 'public', cleanRel);
      const buf = fs.readFileSync(fullPath);
      return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
    };

    const selfSummary = buildSelfFilingSummary(corpEntries, corpCases, corpEntries, corpBiz);
    const obligation = evaluateBookkeepingObligation(corpBiz, selfSummary.obligationSalesAmount, 'auto', corpCases);
    const doubleEntry = buildDoubleEntryPackage(corpEntries, corpCases, corpEntries, corpBiz.accountingConfig);
    const ntsForms = buildNtsTaxAdjustmentForms({
      entries: corpEntries,
      cases: corpCases,
      profile: corpBiz,
      selfSummary,
      doubleEntry,
      accountingConfig: normalizeAccountingConfig(corpBiz.accountingConfig),
    });
    const supplementalForms = buildStatutorySupplementalForms({
      entries: corpEntries,
      allEntries: corpEntries,
      cases: corpCases,
      selfSummary,
      doubleEntry,
      ntsForms,
    });

    const t0 = performance.now();
    const pkg = await generateOfficialNtsPackagePdfBytes({
      profile: corpBiz,
      periodStart: '2026-01-01',
      periodEnd: '2026-12-31',
      obligation,
      selfSummary,
      doubleEntry,
      ntsForms,
      supplementalForms,
      assetLoader,
    });
    const elapsedMs = performance.now() - t0;

    expect(pkg.pageCount).toBe(21);
    expect(pkg.bytes.byteLength).toBeGreaterThan(200_000);
    expect(String.fromCharCode(...pkg.bytes.slice(0, 5))).toBe('%PDF-');
    expect(elapsedMs).toBeLessThan(15_000);
  });

  test('HV-4: Bulk 120-row Bank(60) + Card(60) import stacks cleanly onto 100+ corporate entries (220+ total) and keeps double-entry balanced 1:1', async () => {
    const bankCsv = generateLargeSampleStatementCsv('bank', 60);
    const cardCsv = generateLargeSampleStatementCsv('card', 60);

    const t0 = performance.now();
    const bankRes = await parseBankCardStatementFile(makeCsvFile('대용량60건_은행거래내역.csv', bankCsv), {
      existingEntries: corpEntries,
      cases: corpCases,
      profile: corpBiz,
      defaultCaseId: corpCases[1].id,
    });
    const cardRes = await parseBankCardStatementFile(makeCsvFile('대용량60건_카드이용내역.csv', cardCsv), {
      existingEntries: corpEntries,
      cases: corpCases,
      profile: corpBiz,
      defaultCaseId: corpCases[6].id,
    });
    const parseMs = performance.now() - t0;

    expect(bankRes.rows.length).toBe(60);
    expect(cardRes.rows.length).toBe(60);
    expect(parseMs).toBeLessThan(1_000); // Fast sub-second bulk parsing!

    // Card sample has 3 intentional cancellations (indices 15, 30, 45) -> auto-unchecked!
    const cancelledCards = cardRes.rows.filter((r) => r.isCancelled);
    expect(cancelledCards.length).toBe(3);
    expect(cancelledCards.every((r) => !r.selected)).toBe(true);

    // Append all selected bank + card rows to corporate entries (220+ total entries!)
    const combined: LedgerEntry[] = [...corpEntries];
    for (const r of [...bankRes.rows, ...cardRes.rows].filter((x) => x.selected)) {
      const evCode = generateNextEvidenceCode(combined, r.transactionDate);
      combined.push({
        id: `hv-imp-${evCode}`,
        ownerId: 'stress-user',
        businessId: corpBiz.id,
        caseId: r.caseId,
        evidenceCode: evCode,
        transactionDate: r.transactionDate,
        ledgerSection: r.ledgerSection,
        auctionCategory: r.auctionCategory,
        description: r.description,
        counterpartyName: r.counterpartyName,
        counterpartyBizNo: r.counterpartyBizNo,
        supplyAmount: r.supplyAmount,
        vatAmount: r.vatAmount,
        totalAmount: r.totalAmount,
        paymentMethod: r.paymentMethod,
        evidenceType: r.evidenceType,
        isVatDeductible: r.isVatDeductible,
        expenditureNature: r.expenditureNature,
        warningFlags: r.warningFlags,
        isVerified: false,
        memo: r.memo,
        createdAt: '',
        updatedAt: '',
      });
    }

    expect(combined.length).toBeGreaterThan(215);

    // Re-uploading the exact same 60-row bank & card files must select 0 rows (100% duplicate/cancel exclusion!)
    const reBank = await parseBankCardStatementFile(makeCsvFile('대용량60건_은행거래내역.csv', bankCsv), {
      existingEntries: combined,
      cases: corpCases,
      profile: corpBiz,
      defaultCaseId: corpCases[1].id,
    });
    const reCard = await parseBankCardStatementFile(makeCsvFile('대용량60건_카드이용내역.csv', cardCsv), {
      existingEntries: combined,
      cases: corpCases,
      profile: corpBiz,
      defaultCaseId: corpCases[6].id,
    });
    expect(reBank.rows.filter((r) => r.selected).length).toBe(0);
    expect(reCard.rows.filter((r) => r.selected).length).toBe(0);

    // Double-entry bookkeeping must STILL balance to the exact won across 220+ entries!
    const dblCombined = buildDoubleEntryPackage(combined, corpCases, combined, corpBiz.accountingConfig);
    expect(dblCombined.isBalanced).toBe(true);
    expect(dblCombined.totalDebit).toBe(dblCombined.totalCredit);
    expect(dblCombined.balanceSheet.isEndingBsBalanced).toBe(true);
  });
});
