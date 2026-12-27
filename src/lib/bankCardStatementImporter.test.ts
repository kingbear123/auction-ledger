import { describe, expect, test } from 'bun:test';
import ExcelJS from 'exceljs';
import {
  generateSampleStatementCsv,
  parseBankCardStatementFile,
  reclassifyStatementRow,
} from './bankCardStatementImporter';
import { buildVirtualDemoDataset } from './demoDataset';

function makeFileFromText(name: string, text: string) {
  const bytes = new TextEncoder().encode(text);
  const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  return {
    name,
    arrayBuffer: async () => buffer,
  };
}

describe('Bank & Card Statement Auto-Import Engine', () => {
  const demo = buildVirtualDemoDataset('test-stmt');
  const biz1Cases = demo.cases.filter((c) => c.businessId === 'demo-biz-1');
  const defaultCaseId = biz1Cases[0].id;

  test('BS-1: Parses Korean bank CSV with account preamble rows, classifies income/expense, and never auto-guesses VAT', async () => {
    const csv = generateSampleStatementCsv('bank');
    const res = await parseBankCardStatementFile(makeFileFromText('KB_거래내역_202604.csv', csv), {
      existingEntries: [],
      cases: biz1Cases,
      profile: demo.profile,
      defaultCaseId,
    });

    expect(res.statementKind).toBe('bank');
    expect(res.detectedEncoding).toBe('utf-8');
    expect(res.rows.length).toBe(5); // 합계 footer row skipped

    const acqTax = res.rows.find((r) => r.description.includes('취득세'))!;
    expect(acqTax.flow).toBe('expense');
    expect(acqTax.auctionCategory).toBe('취득세·등록세');
    expect(acqTax.ledgerSection).toBe('fixed_asset');
    expect(acqTax.totalAmount).toBe(4_620_000);
    expect(acqTax.vatAmount).toBe(0); // Never auto-guessed!
    expect(acqTax.supplyAmount).toBe(4_620_000);

    const rentIncome = res.rows.find((r) => r.description.includes('월세'))!;
    expect(rentIncome.flow).toBe('income');
    expect(rentIncome.auctionCategory).toBe('월세·임대료 수입');
    expect(rentIncome.ledgerSection).toBe('income');
    expect(rentIncome.totalAmount).toBe(1_650_000);

    const loanInterest = res.rows.find((r) => r.description.includes('대출이자'))!;
    expect(loanInterest.auctionCategory).toBe('대출이자');
    expect(loanInterest.ledgerSection).toBe('expense');
  });

  test('BS-2: Parses Korean credit card CSV, flags cancellations unchecked, and preserves explicit VAT column', async () => {
    const csv = generateSampleStatementCsv('card');
    const res = await parseBankCardStatementFile(makeFileFromText('신한카드_이용내역.csv', csv), {
      existingEntries: [],
      cases: biz1Cases,
      profile: demo.profile,
      defaultCaseId,
    });

    expect(res.statementKind).toBe('card');
    expect(res.rows.length).toBe(5);

    const sash = res.rows.find((r) => r.counterpartyName.includes('KCC창호'))!;
    expect(sash.auctionCategory).toBe('자본적지출(수리)');
    expect(sash.ledgerSection).toBe('fixed_asset');
    expect(sash.totalAmount).toBe(3_300_000);
    expect(sash.vatAmount).toBe(300_000); // Explicit VAT column honored
    expect(sash.supplyAmount).toBe(3_000_000);
    expect(sash.hasExplicitVat).toBe(true);
    expect(sash.selected).toBe(true);

    const cancelled = res.rows.find((r) => r.isCancelled)!;
    expect(cancelled.isCancelled).toBe(true);
    expect(cancelled.selected).toBe(false); // Auto-unchecked!
    expect(cancelled.counterpartyName).toContain('깔끔도배장판');

    const insurance = res.rows.find((r) => r.counterpartyName.includes('삼성화재'))!;
    expect(insurance.auctionCategory).toBe('보유관리·보험');
    expect(insurance.vatAmount).toBe(0);
  });

  test('BS-3: Parses real Excel .xlsx workbook via ExcelJS and detects duplicates against existing ledger entries', async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('거래내역');
    ws.addRow(['신한은행 기업인터넷뱅킹 거래내역']);
    ws.addRow(['거래일자', '거래처', '적요', '출금액', '입금액']);
    ws.addRow(['2026-05-02', '서울중앙지방법원', '매각대금 납부', 210_000_000, 0]);
    ws.addRow(['2026-05-05', '김철수', '임대보증금 수령', 0, 20_000_000]);

    const rawBuf = await wb.xlsx.writeBuffer();
    const u8 = new Uint8Array(rawBuf as ArrayBuffer);
    const arrayBuffer = new ArrayBuffer(u8.byteLength);
    new Uint8Array(arrayBuffer).set(u8);

    const existingEntries = [
      {
        ...demo.entries[0],
        evidenceCode: 'EV-20260502-001',
        transactionDate: '2026-05-02',
        ledgerSection: 'fixed_asset' as const,
        counterpartyName: '서울중앙지방법원',
        description: '매각대금 납부',
        totalAmount: 210_000_000,
      },
    ];

    const res = await parseBankCardStatementFile(
      {
        name: '신한은행_202605.xlsx',
        arrayBuffer: async () => arrayBuffer,
      },
      {
        existingEntries,
        cases: biz1Cases,
        profile: demo.profile,
        defaultCaseId,
      }
    );

    expect(res.detectedEncoding).toBe('xlsx');
    expect(res.rows.length).toBe(2);

    const courtRow = res.rows[0];
    expect(courtRow.isDuplicate).toBe(true);
    expect(courtRow.selected).toBe(false); // Duplicate auto-unchecked!

    const depositRow = res.rows[1];
    expect(depositRow.isDuplicate).toBe(false);
    expect(depositRow.selected).toBe(true);
    expect(depositRow.flow).toBe('income');
    expect(depositRow.auctionCategory).toBe('임대보증금 수령');

    // Verify user inline reclassification updates ledgerSection & VAT safely
    const reclassified = reclassifyStatementRow(
      depositRow,
      { auctionCategory: '월세·임대료 수입', vatAmount: 0 },
      biz1Cases,
      demo.profile
    );
    expect(reclassified.auctionCategory).toBe('월세·임대료 수입');
    expect(reclassified.ledgerSection).toBe('income');
  });
});
