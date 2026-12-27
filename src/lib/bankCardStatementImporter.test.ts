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

  test('BS-4: KakaoBank/TossBank single-amount bank .xlsx detects kind=bank, signed withdrawals as normal expenses, and deposits as income', async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('카카오뱅크');
    ws.addRow(['카카오뱅크 거래내역서']);
    ws.addRow(['거래일시', '구분', '거래금액', '거래 후 잔액', '거래구분', '내용', '메모']);
    ws.addRow(['2026.05.05 11:20:00', '출금', '-320,000', '14,680,000', '자동이체', '강남구청 재산세 납부', '보유세']);
    ws.addRow(['2026.05.15 09:05:00', '입금', '1,400,000', '15,915,000', '타행이체', '박임차 5월 월세 임대료', '101호']);
    ws.addRow(['2026.05.16 10:00:00', '입금', '120,000', '16,035,000', '타행이체', '박임차 관리비 공과금 정산', '5월분']);

    const rawBuf = await wb.xlsx.writeBuffer();
    const u8 = new Uint8Array(rawBuf as ArrayBuffer);
    const arrayBuffer = new ArrayBuffer(u8.byteLength);
    new Uint8Array(arrayBuffer).set(u8);

    const res = await parseBankCardStatementFile(
      { name: '카카오뱅크_202605.xlsx', arrayBuffer: async () => arrayBuffer },
      { existingEntries: [], cases: biz1Cases, profile: demo.profile, defaultCaseId }
    );

    expect(res.statementKind).toBe('bank');
    expect(res.rows.length).toBe(3);

    const propTax = res.rows[0];
    expect(propTax.flow).toBe('expense');
    expect(propTax.isCancelled).toBe(false);
    expect(propTax.selected).toBe(true);
    expect(propTax.auctionCategory).toBe('보유관리·보험');

    const rent = res.rows[1];
    expect(rent.flow).toBe('income');
    expect(rent.auctionCategory).toBe('월세·임대료 수입');
    expect(rent.totalAmount).toBe(1_400_000);

    const maint = res.rows[2];
    expect(maint.flow).toBe('income');
    expect(maint.auctionCategory).toBe('관리비·공과금 정산수입');
  });

  test('BS-5: Hyundai Card CSV without VAT column keeps vatAmount=0 and detects 매출구분=취소', async () => {
    const csv = [
      '현대카드 이용내역서',
      '이용일,가맹점,이용금액,할부개월,매출구분',
      '26.05.03,해피입주청소,"420,000",일시불,정상',
      '26.05.12,스타벅스 강남역점,"12,500",일시불,취소',
    ].join('\n');

    const res = await parseBankCardStatementFile(makeFileFromText('현대카드_202605.csv', csv), {
      existingEntries: [],
      cases: biz1Cases,
      profile: demo.profile,
      defaultCaseId,
    });

    expect(res.statementKind).toBe('card');
    expect(res.rows.length).toBe(2);
    expect(res.rows[0].vatAmount).toBe(0);
    expect(res.rows[0].selected).toBe(true);
    expect(res.rows[1].isCancelled).toBe(true);
    expect(res.rows[1].selected).toBe(false);
  });

  test('BS-6: Hometax business credit card .xlsx and Shinhan 기재내용/매도 계약금 classification', async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('신용카드매입내역');
    ws.addRow(['국세청 홈택스 사업용신용카드 매입내역']);
    ws.addRow(['거래일자', '카드사', '가맹점명', '가맹점사업자등록번호', '공급가액', '부가세', '합계금액', '공제여부']);
    ws.addRow(['2026-04-12', '신한카드', '대한배관방수설비', '301-12-44556', 2_500_000, 250_000, 2_750_000, '공제']);
    ws.addRow(['2026-04-22', '삼성카드', 'DB손해보험 화재보험', '201-81-00991', 190_000, 19_000, 209_000, '불공제']);

    const rawBuf = await wb.xlsx.writeBuffer();
    const u8 = new Uint8Array(rawBuf as ArrayBuffer);
    const arrayBuffer = new ArrayBuffer(u8.byteLength);
    new Uint8Array(arrayBuffer).set(u8);

    const hometaxRes = await parseBankCardStatementFile(
      { name: '홈택스_사업용신용카드.xlsx', arrayBuffer: async () => arrayBuffer },
      { existingEntries: [], cases: biz1Cases, profile: demo.profile, defaultCaseId }
    );

    expect(hometaxRes.statementKind).toBe('card');
    expect(hometaxRes.rows[0].counterpartyBizNo).toBe('301-12-44556');
    expect(hometaxRes.rows[0].auctionCategory).toBe('자본적지출(수리)');
    expect(hometaxRes.rows[0].vatAmount).toBe(250_000);
    expect(hometaxRes.rows[1].isVatDeductible).toBe(false); // 불공제 respected!

    // Shinhan Bank style 적요 + 기재내용 + 매도 계약금 (must be 계약금·중도금 수령, NOT 매도대금!)
    const shinhanCsv = [
      '거래일자,적요,기재내용,출금(원),입금(원)',
      '2026.05.20,타행입금,"김매수 매도 계약금 수령",0,"25,000,000"',
    ].join('\n');

    const shinhanRes = await parseBankCardStatementFile(makeFileFromText('신한은행_202605.csv', shinhanCsv), {
      existingEntries: [],
      cases: biz1Cases,
      profile: demo.profile,
      defaultCaseId,
    });
    expect(shinhanRes.rows[0].counterpartyName).toBe('김매수 매도 계약금 수령');
    expect(shinhanRes.rows[0].auctionCategory).toBe('계약금·중도금 수령');
  });

  test('BS-7: Rejects legacy .xls and password-protected/corrupt .xlsx with helpful Korean messages', async () => {
    let xlsErr = '';
    try {
      await parseBankCardStatementFile(makeFileFromText('국민은행_구버전.xls', 'dummy'), {
        existingEntries: [],
        cases: biz1Cases,
        profile: demo.profile,
        defaultCaseId,
      });
    } catch (e) {
      xlsErr = e instanceof Error ? e.message : String(e);
    }
    expect(xlsErr).toContain('.xlsx');

    let corruptErr = '';
    try {
      await parseBankCardStatementFile(makeFileFromText('암호걸린파일.xlsx', 'not-a-valid-zip'), {
        existingEntries: [],
        cases: biz1Cases,
        profile: demo.profile,
        defaultCaseId,
      });
    } catch (e) {
      corruptErr = e instanceof Error ? e.message : String(e);
    }
    expect(corruptErr).toContain('비밀번호');
  });
});
