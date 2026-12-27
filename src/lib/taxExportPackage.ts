import type ExcelJS from 'exceljs';
import type { AuctionCase, DocumentBlob, LedgerEntry, UserProfile } from '../types/domain';
import {
  ASSET_TYPE_LABELS,
  buildDoubleEntryPackage,
  buildNtsTaxAdjustmentForms,
  buildSelfFilingSummary,
  buildStatutorySupplementalForms,
  BUSINESS_TYPE_LABELS,
  evaluateBookkeepingObligation,
  EVIDENCE_TYPE_LABELS,
  EXPENDITURE_NATURE_LABELS,
  formatKRW,
  getCaseSaleType,
  normalizeAccountingConfig,
  PAYMENT_METHOD_LABELS,
  SALE_TYPE_LABELS,
  type BookkeepingModeChoice,
} from './taxBookkeepingEngine';

export interface ExportPackageResult {
  excelBlob: Blob;
  excelFilename: string;
  pdfBlob: Blob;
  pdfFilename: string;
  zipBlob: Blob;
  zipFilename: string;
  totals: {
    income: number;
    expense: number;
    fixedAsset: number;
  };
}

export async function generateSimplifiedLedgerExcel(params: {
  entries: LedgerEntry[];
  allEntries?: LedgerEntry[];
  cases: AuctionCase[];
  profile: UserProfile | null;
  periodStart: string;
  periodEnd: string;
  bookkeepingMode?: BookkeepingModeChoice;
}): Promise<{ blob: Blob; filename: string; totals: { income: number; expense: number; fixedAsset: number } }> {
  const { entries, allEntries, cases, profile, periodStart, periodEnd, bookkeepingMode = 'auto' } = params;
  const ExcelJSModule = (await import('exceljs')).default;
  const caseMap = new Map(cases.map((c) => [c.id, c]));
  const sorted = [...entries].sort((a, b) => {
    const d = a.transactionDate.localeCompare(b.transactionDate);
    return d !== 0 ? d : a.evidenceCode.localeCompare(b.evidenceCode);
  });

  const wb = new ExcelJSModule.Workbook();
  wb.creator = '부동산장부';
  wb.created = new Date();

  const headerFill: ExcelJS.Fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF14212B' },
  };
  const subHeaderFill: ExcelJS.Fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FFECEAE4' },
  };
  const accentFill: ExcelJS.Fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FFECFEFF' },
  };
  const headerFont: Partial<ExcelJS.Font> = { bold: true, color: { argb: 'FFFFFFFF' }, size: 10 };
  const numFmt = '#,##0';

  const selfSummary = buildSelfFilingSummary(sorted, cases, allEntries ?? sorted, profile);
  const totalIncome = selfSummary.totalIncome;
  const totalExpense = selfSummary.totalExpense;
  const totalFixedAsset = selfSummary.totalFixedAsset;
  const obligation = evaluateBookkeepingObligation(
    profile,
    selfSummary.obligationSalesAmount,
    bookkeepingMode,
    cases
  );
  const isDoubleEntry = obligation.regime === 'double_entry';
  const doubleEntryAll = buildDoubleEntryPackage(sorted, cases, allEntries ?? sorted, profile?.accountingConfig);
  const ntsFormsAll = buildNtsTaxAdjustmentForms({
    selfSummary,
    doubleEntry: doubleEntryAll,
    profile,
    cases,
    entries: sorted,
    accountingConfig: profile?.accountingConfig,
  });
  const supplementalForms = buildStatutorySupplementalForms({
    entries: sorted,
    allEntries: allEntries ?? sorted,
    cases,
    selfSummary,
    doubleEntry: doubleEntryAll,
    ntsForms: ntsFormsAll,
  });
  const doubleEntry = isDoubleEntry ? doubleEntryAll : null;
  const ntsForms = isDoubleEntry ? ntsFormsAll : null;

  // Sheet 1: 요약 및 기장의무 판정
  const s1 = wb.addWorksheet('01_요약_기장의무');
  s1.columns = [
    { width: 26 },
    { width: 34 },
    { width: 22 },
    { width: 34 },
  ];
  s1.mergeCells('A1:D1');
  const titleCell = s1.getCell('A1');
  titleCell.value = isDoubleEntry
    ? '부동산장부 — 복식부기 국세청 표준 세무신고 요약표'
    : '부동산장부 — 간편장부 세무신고 요약표';
  titleCell.font = { bold: true, size: 14, color: { argb: 'FFFFFFFF' } };
  titleCell.fill = headerFill;
  titleCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  s1.getRow(1).height = 30;

  const infoRows: [string, string, string, string | number][] = [
    ['상호 / 사업자명', profile?.businessName || '미입력', '조회 기간', `${periodStart} ~ ${periodEnd}`],
    ['대표자명', profile?.ownerName || '미입력', '총 기장 건수', sorted.length],
    [
      '과세 유형',
      profile ? BUSINESS_TYPE_LABELS[profile.businessType] : '미설정',
      '사업자등록번호',
      profile?.bizRegNo || '미입력',
    ],
    [
      '적용 세무 기장 서식',
      obligation.regimeLabel,
      '조정 유형 판정',
      ntsForms ? ntsForms.regimeAssessment.badgeLabel : obligation.reason,
    ],
  ];
  infoRows.forEach((r, idx) => {
    const row = s1.getRow(idx + 3);
    row.values = r;
    row.getCell(1).font = { bold: true };
    row.getCell(3).font = { bold: true };
    row.getCell(1).fill = subHeaderFill;
    row.getCell(3).fill = subHeaderFill;
  });

  s1.getRow(8).values = ['구분', '합계 금액 (원)', '건수', '비고'];
  s1.getRow(8).eachCell((c) => {
    c.fill = headerFill;
    c.font = headerFont;
  });

  const summaryData: [string, number, number | string, string][] = [
    [
      '총수입금액 (공급가액 · 보증금/미완료선수금 제외)',
      selfSummary.totalIncomeSupply,
      sorted.filter((e) => e.ledgerSection === 'income').length,
      `부가세 포함 ${formatKRW(totalIncome)} / 임대보증금(부채) ${formatKRW(selfSummary.totalLiabilityDeposits)}`,
    ],
    [
      '매출원가 (당기 매도완료 물건 취득원가+자본적지출)',
      selfSummary.soldPropertyCogs,
      '-',
      '매도완료 물건 누적 원가 대체 (공제부가세 제외)',
    ],
    [
      '당기 필요경비 (공제부가세 제외 순비용)',
      selfSummary.totalExpenseTaxBook,
      sorted.filter((e) => e.ledgerSection === 'expense').length,
      '당기 수선·이자·관리비·매도중개보수 등',
    ],
    [
      '고정자산·재고자산 취득 (당기)',
      totalFixedAsset,
      sorted.filter((e) => e.ledgerSection === 'fixed_asset').length,
      '매입/낙찰가·취득세·법무사·취득중개·자본적지출',
    ],
    [
      isDoubleEntry ? '세무조정 후 사업소득금액 (별지 47호)' : '간편장부 차감소득금액',
      isDoubleEntry && ntsForms ? ntsForms.form47.adjustedTaxableIncome : selfSummary.operatingNetIncome,
      '-',
      isDoubleEntry && doubleEntry && ntsForms
        ? `결산서 당기순이익 ${formatKRW(doubleEntry.incomeStatement.netIncome)} + 가산 ${formatKRW(ntsForms.form47.totalAdditions)} - 차감 ${formatKRW(ntsForms.form47.totalDeductions)}`
        : '매출액 - 매출원가 - 당기경비',
    ],
    [
      '예상 납부(환급) 부가가치세',
      selfSummary.estimatedVatPayable,
      sorted.filter((e) => e.vatAmount > 0).length,
      `매출세액 ${formatKRW(selfSummary.vatSalesTax)} - 공제매입세액 ${formatKRW(selfSummary.vatDeductiblePurchaseTax)}`,
    ],
  ];
  summaryData.forEach((d, idx) => {
    const row = s1.getRow(9 + idx);
    row.values = d;
    row.getCell(2).numFmt = numFmt;
  });

  s1.getCell('A17').value =
    '※ 본 장부는 사용자 기장 및 증빙 인식을 바탕으로 작성된 국세청 표준 서식 보조 자료입니다. 최종 홈택스 신고 전 사업자별 업종 코드·비교과세(소득세법 제64조)·외부조정 해당 여부를 반드시 확인하시기 바랍니다.';
  s1.getCell('A17').font = { italic: true, color: { argb: 'FF555555' }, size: 9 };

  const thinBorder: Partial<ExcelJS.Borders> = {
    top: { style: 'thin', color: { argb: 'FF334155' } },
    bottom: { style: 'thin', color: { argb: 'FF334155' } },
    left: { style: 'thin', color: { argb: 'FF334155' } },
    right: { style: 'thin', color: { argb: 'FF334155' } },
  };
  const totalBorder: Partial<ExcelJS.Borders> = {
    top: { style: 'thin', color: { argb: 'FF111827' } },
    bottom: { style: 'double', color: { argb: 'FF111827' } },
    left: { style: 'thin', color: { argb: 'FF334155' } },
    right: { style: 'thin', color: { argb: 'FF334155' } },
  };
  const softRowFill: ExcelJS.Fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FFF8FAFC' },
  };
  const setupA4Sheet = (ws: ExcelJS.Worksheet, title: string, subtitle: string, colCount: number) => {
    ws.pageSetup = {
      paperSize: 9, // A4
      orientation: 'portrait',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      margins: { left: 0.35, right: 0.35, top: 0.45, bottom: 0.45, header: 0.2, footer: 0.2 },
    };
    const lastCol = String.fromCharCode(64 + colCount);
    ws.mergeCells(`A1:${lastCol}1`);
    ws.getCell('A1').value = title;
    ws.getCell('A1').font = { bold: true, size: 14, color: { argb: 'FF111827' } };
    ws.getCell('A1').alignment = { vertical: 'middle', horizontal: 'center' };
    ws.getRow(1).height = 28;

    ws.mergeCells(`A2:${lastCol}2`);
    ws.getCell('A2').value = `${subtitle}   |   상호: ${profile?.businessName || '미입력'} (${profile?.bizRegNo || '미입력'})   |   단위: 원`;
    ws.getCell('A2').font = { size: 10, color: { argb: 'FF374151' } };
    ws.getCell('A2').alignment = { vertical: 'middle', horizontal: 'center' };
    ws.getRow(2).height = 20;
  };
  const styleGridRow = (row: ExcelJS.Row, colCount: number, isTotal = false) => {
    for (let c = 1; c <= colCount; c++) {
      row.getCell(c).border = isTotal ? totalBorder : thinBorder;
    }
  };

  // If Double-Entry regime: add full Douzone Smart A print-ready official NTS sheets
  if (isDoubleEntry && doubleEntry && ntsForms) {
    // Sheet 2: 표준재무상태표 [별지 제40호의6서식] (01~91 · 계정식 좌우 2단 T자형)
    const sBs = wb.addWorksheet('02_표준재무상태표_40의6');
    sBs.columns = [
      { width: 8 },
      { width: 26 },
      { width: 15 },
      { width: 15 },
      { width: 8 },
      { width: 26 },
      { width: 15 },
      { width: 15 },
    ];
    setupA4Sheet(
      sBs,
      '표 준 재 무 상 태 표 [별지 제40호의6서식]',
      `${periodEnd} 현재 (소득세법 시행규칙 별지 제40호의6서식 · 법정 코드 01~91)`,
      8
    );
    sBs.mergeCells('A4:D4');
    sBs.mergeCells('E4:H4');
    sBs.getCell('A4').value = '자 산 (앞쪽 · 01~62)';
    sBs.getCell('E4').value = '부 채 및 자 본 (뒤쪽 · 63~91)';
    sBs.getRow(4).eachCell((c) => {
      c.fill = headerFill;
      c.font = headerFont;
      c.alignment = { horizontal: 'center', vertical: 'middle' };
    });
    styleGridRow(sBs.getRow(4), 8);
    sBs.getRow(5).values = ['코드', '계정과목', '세부금액', '합계금액', '코드', '계정과목', '세부금액', '합계금액'];
    sBs.getRow(5).eachCell((c) => {
      c.fill = subHeaderFill;
      c.font = { bold: true };
      c.alignment = { horizontal: 'center', vertical: 'middle' };
    });
    styleGridRow(sBs.getRow(5), 8);

    const cls = doubleEntry.balanceSheet.classified;
    type BsExcelSide = { code: string; label: string; detail?: number; total?: number; bold?: boolean };
    const leftSide: BsExcelSide[] = [
      { code: '01', label: 'Ⅰ. 유동자산', total: cls.currentAssetsTotal, bold: true },
      { code: '02', label: '  1. 당좌자산', total: cls.quickAssetsTotal, bold: true },
      ...cls.quickAssets.map((l) => ({ code: l.ntsCode, label: `    ${l.accountName}`, detail: l.endingAmount })),
      ...(cls.inventoryAssets.length > 0
        ? [
            { code: '18', label: '  2. 재고자산', total: cls.inventoryAssetsTotal, bold: true },
            ...cls.inventoryAssets.map((l) => ({
              code: l.ntsCode,
              label: `    ${l.accountName}${l.accountCode === '146' ? ' [완성건물]' : ''}`,
              detail: l.endingAmount,
            })),
          ]
        : []),
      { code: '29', label: 'Ⅱ. 비유동자산', total: cls.nonCurrentAssetsTotal, bold: true },
      { code: '38', label: '  2. 유형자산', total: cls.nonCurrentAssetsTotal, bold: true },
      ...cls.tangibleAssets.map((l) => ({ code: l.ntsCode, label: `    ${l.accountName}`, detail: l.endingAmount })),
    ];
    const pureCap = cls.equityItems
      .filter((l) => l.accountCode !== '375')
      .reduce((s, l) => s + l.endingAmount, 0);
    const rightSide: BsExcelSide[] = [
      { code: '63', label: 'Ⅰ. 유동부채', total: cls.currentLiabilitiesTotal, bold: true },
      ...cls.currentLiabilities.map((l) => ({ code: l.ntsCode, label: `    ${l.accountName}`, detail: l.endingAmount })),
      { code: '73', label: 'Ⅱ. 비유동부채', total: cls.nonCurrentLiabilitiesTotal, bold: true },
      ...cls.nonCurrentLiabilities.map((l) => ({ code: l.ntsCode, label: `    ${l.accountName}`, detail: l.endingAmount })),
      { code: '87', label: '부채총계 (Ⅰ+Ⅱ)', total: doubleEntry.balanceSheet.totalEndingLiabilities, bold: true },
      { code: '88', label: 'Ⅲ. 자본금 (순자본금)', total: pureCap, bold: true },
      ...cls.equityItems
        .filter((l) => l.accountCode !== '375')
        .map((l) => ({ code: l.ntsCode, label: `    ${l.accountName}`, detail: l.endingAmount })),
      { code: '89', label: 'Ⅳ. 당기순손익', total: doubleEntry.incomeStatement.netIncome, bold: true },
      { code: '90', label: '자본총계 (Ⅲ+Ⅳ)', total: doubleEntry.balanceSheet.totalEndingEquity, bold: true },
    ];
    const bsMaxRows = Math.max(leftSide.length, rightSide.length);
    let bsRow = 6;
    for (let i = 0; i < bsMaxRows; i++) {
      const L = leftSide[i] || { code: '', label: '' };
      const R = rightSide[i] || { code: '', label: '' };
      const row = sBs.getRow(bsRow++);
      row.values = [
        L.code,
        L.label,
        L.detail ?? '',
        L.total ?? '',
        R.code,
        R.label,
        R.detail ?? '',
        R.total ?? '',
      ];
      if (L.bold) {
        row.getCell(2).font = { bold: true };
        row.getCell(4).font = { bold: true };
      }
      if (R.bold) {
        row.getCell(6).font = { bold: true };
        row.getCell(8).font = { bold: true };
      }
      for (const c of [3, 4, 7, 8]) {
        if (typeof row.getCell(c).value === 'number') row.getCell(c).numFmt = numFmt;
      }
      styleGridRow(row, 8);
    }
    const bsGrand = sBs.getRow(bsRow++);
    bsGrand.values = [
      '62',
      '자산총계 (Ⅰ+Ⅱ)',
      '',
      doubleEntry.balanceSheet.totalEndingAssets,
      '91',
      '부채 및 자본총계',
      '',
      doubleEntry.balanceSheet.totalEndingLiabilities + doubleEntry.balanceSheet.totalEndingEquity,
    ];
    bsGrand.font = { bold: true };
    bsGrand.eachCell((c) => {
      c.fill = accentFill;
    });
    bsGrand.getCell(4).numFmt = numFmt;
    bsGrand.getCell(8).numFmt = numFmt;
    styleGridRow(bsGrand, 8, true);

    // Sheet 3: 표준손익계산서 [별지 제40호의7서식] <개정 2025. 3. 21.> (01~99)
    const sIs = wb.addWorksheet('03_표준손익계산서_40의7');
    sIs.columns = [
      { width: 12 },
      { width: 10 },
      { width: 42 },
      { width: 18 },
      { width: 18 },
    ];
    setupA4Sheet(
      sIs,
      '표 준 손 익 계 산 서 [별지 제40호의7서식]',
      `당기 : ${periodStart} ~ ${periodEnd} (<개정 2025. 3. 21.> · 법정 코드 01~99)`,
      5
    );
    sIs.getRow(4).values = ['국세청코드', '계정코드', '과 목', '세부 금액 (원)', '합계 금액 (원)'];
    sIs.getRow(4).eachCell((c) => {
      c.fill = headerFill;
      c.font = headerFont;
      c.alignment = { horizontal: 'center', vertical: 'middle' };
    });
    styleGridRow(sIs.getRow(4), 5);

    let ir = 5;
    const addIsRow = (
      vals: [string, string, string, number | string, number | string],
      opts?: { bold?: boolean; sub?: boolean; total?: boolean }
    ) => {
      const row = sIs.getRow(ir++);
      row.values = vals;
      if (opts?.bold || opts?.total) row.font = { bold: true };
      if (opts?.sub) row.eachCell((c) => (c.fill = softRowFill));
      if (opts?.total) row.eachCell((c) => (c.fill = accentFill));
      if (typeof vals[3] === 'number') row.getCell(4).numFmt = numFmt;
      if (typeof vals[4] === 'number') row.getCell(5).numFmt = numFmt;
      styleGridRow(row, 5, opts?.total);
    };
    addIsRow(['01', '', 'Ⅰ. 매출액', '', doubleEntry.incomeStatement.totalRevenue], { bold: true, sub: true });
    for (const l of doubleEntry.incomeStatement.lines.filter((x) => x.section === '매출액')) {
      const prefix = l.ntsCode === '05' ? '4. 분양수입 — ' : l.ntsCode === '06' ? '5. 임대수입 — ' : '';
      addIsRow([l.ntsCode, l.accountCode, `    ${prefix}${l.accountName}`, l.amount, '']);
    }
    const cogsSch = doubleEntry.incomeStatement.cogsSchedule;
    addIsRow(['09', '451', 'Ⅱ. 매출원가', '', doubleEntry.incomeStatement.totalCogs], { bold: true, sub: true });
    addIsRow(['15', '', '  2. 제조·공사·분양·기타원가', '', doubleEntry.incomeStatement.totalCogs], { bold: true, sub: true });
    addIsRow(['16', '', '    ① 기초재고액 (기초 완성건물)', cogsSch.openingInventory, '']);
    addIsRow(['17', '', '    ② 당기총원가 (별지 40호의8 54번 연동)', cogsSch.currentInventoryAcquisitions, '']);
    addIsRow(['18', '', '    ③ 기말재고액 (미매도 완성건물) (-)', -cogsSch.endingInventory, '']);
    if (cogsSch.otherDisposedAssetCost > 0) {
      addIsRow(['19', '', '    ④ 타계정대체액 (고정자산 처분원가)', cogsSch.otherDisposedAssetCost, '']);
    }
    addIsRow(['20', '', 'Ⅲ. 매출총이익 (Ⅰ - Ⅱ)', '', doubleEntry.incomeStatement.grossProfit], { bold: true, sub: true });
    addIsRow(['21', '', 'Ⅳ. 판매비와관리비', '', doubleEntry.incomeStatement.totalOperatingExpense], { bold: true, sub: true });
    for (const l of doubleEntry.incomeStatement.lines.filter((x) => x.section === '판매비와관리비')) {
      addIsRow([l.ntsCode, l.accountCode, `    ${l.accountName}`, l.amount, '']);
    }
    addIsRow(['62', '', 'Ⅴ. 영업손익 (Ⅲ - Ⅳ)', '', doubleEntry.incomeStatement.operatingProfit], { bold: true, sub: true });
    addIsRow(['63', '', 'Ⅵ. 영업외수익', '', doubleEntry.incomeStatement.totalNonOperatingIncome], { bold: true, sub: true });
    for (const l of doubleEntry.incomeStatement.lines.filter((x) => x.section === '영업외수익')) {
      addIsRow([l.ntsCode, l.accountCode, `    ${l.accountName}`, l.amount, '']);
    }
    addIsRow(['81', '', 'Ⅶ. 영업외비용', '', doubleEntry.incomeStatement.totalNonOperatingExpense], { bold: true, sub: true });
    for (const l of doubleEntry.incomeStatement.lines.filter((x) => x.section === '영업외비용')) {
      addIsRow([l.ntsCode, l.accountCode, `    ${l.accountName}`, l.amount, '']);
    }
    addIsRow(['99', '375', 'Ⅷ. 당기순손익 (Ⅴ + Ⅵ - Ⅶ · 별지 47호 기초)', '', doubleEntry.incomeStatement.netIncome], {
      bold: true,
      total: true,
    });

    // Sheet 4: 표준원가명세서 — 제3쪽 3. 분양원가 명세서 [별지 제40호의8서식] (01~54)
    const sCs = wb.addWorksheet('04_분양원가명세서_40의8');
    sCs.columns = [
      { width: 10 },
      { width: 42 },
      { width: 18 },
      { width: 18 },
      { width: 22 },
    ];
    setupA4Sheet(
      sCs,
      '3. 분 양 원 가 명 세 서 [별지 제40호의8서식 제3쪽]',
      `당기 : ${periodStart} ~ ${periodEnd} (<개정 2025. 3. 21.> · 법정 코드 01~54)`,
      5
    );
    sCs.getRow(4).values = ['코드번호', '계 정 과 목', '세부 금액 (원)', '합계 금액 (원)', '매핑 내역'];
    sCs.getRow(4).eachCell((c) => {
      c.fill = headerFill;
      c.font = headerFont;
      c.alignment = { horizontal: 'center', vertical: 'middle' };
    });
    styleGridRow(sCs.getRow(4), 5);
    let cr = 5;
    const cs = doubleEntry.costStatement;
    const pcs = cs.parcelCostSchedule;
    const addCsRow = (
      vals: [string, string, number | string, number | string, string],
      opts?: { bold?: boolean; sub?: boolean; total?: boolean }
    ) => {
      const row = sCs.getRow(cr++);
      row.values = vals;
      if (opts?.bold || opts?.total) row.font = { bold: true };
      if (opts?.sub) row.eachCell((c) => (c.fill = softRowFill));
      if (opts?.total) row.eachCell((c) => (c.fill = accentFill));
      if (typeof vals[2] === 'number') row.getCell(3).numFmt = numFmt;
      if (typeof vals[3] === 'number') row.getCell(4).numFmt = numFmt;
      styleGridRow(row, 5, opts?.total);
    };
    addCsRow(['01', 'Ⅰ. 재료비', '', pcs.materialCost, '건설용지·부동산매입'], { bold: true, sub: true });
    addCsRow(['02', '  1. 건설용지비', '', pcs.materialCost, '']);
    addCsRow(['03', '    ① 기초재고액', pcs.landOpening, '', '']);
    addCsRow(['04', '    ② 당기매입액 (경매 낙찰가 · 공매 · 일반매매)', pcs.landAcquisitions, '', '낙찰가/잔금']);
    addCsRow(['05', '    ③ 기말재고액 (-)', pcs.landEnding, '', '']);
    addCsRow(['11', 'Ⅱ. 노무비', '', pcs.laborCost, ''], { bold: true, sub: true });
    addCsRow(['16', 'Ⅲ. 외주비 (자본적지출 공사비)', '', pcs.outsourcingCost, '샷시·보일러·배관 등'], { bold: true, sub: true });
    addCsRow(['17', 'Ⅳ. 경비', '', pcs.overheadTotal, '취득부대비용'], { bold: true, sub: true });
    addCsRow(['25', '    8. 세금과공과 (취득세·등록세·채권할인료)', pcs.overheadTaxAndDues, '', '취득세·채권']);
    addCsRow(['34', '    17. 지급수수료 (법무사·등기비·취득중개보수)', pcs.overheadCommissions, '', '등기·매수복비']);
    addCsRow(['41', '    24. 보상비 (명도 합의금·이사비·강제집행비)', pcs.overheadCompensation, '', '명도·이사비']);
    if (pcs.overheadOther > 0) {
      addCsRow(['43', '    26. 기타 경비 소계', pcs.overheadOther, '', '기타 취득부대원가']);
    }
    addCsRow(['48', 'Ⅴ. 당기총공사비용 (Ⅰ+Ⅱ+Ⅲ+Ⅳ)', '', pcs.totalCurrentConstructionCost, '당기 취득총계'], { bold: true, sub: true });
    addCsRow(['50', 'Ⅶ. 기초미완성주택 등', '', pcs.openingWip, '']);
    addCsRow(['51', 'Ⅷ. 합계 (Ⅴ+Ⅵ+Ⅶ)', '', pcs.subtotalWip, ''], { bold: true, sub: true });
    addCsRow(['52', 'Ⅸ. 기말미완성주택 등 (-)', '', pcs.endingWip, '']);
    addCsRow(['54', 'Ⅺ. 당기완성주택 등 공사비 (Ⅷ-Ⅸ-Ⅹ)', '', pcs.completedHousingCost, '표준손익계산서 17번 일치'], {
      bold: true,
      total: true,
    });

    if (cs.propertyRows.length > 0) {
      cr += 1;
      sCs.mergeCells(`A${cr}:E${cr}`);
      sCs.getCell(`A${cr}`).value = '[부속명세] 판매용부동산 물건별 취득·공사원가 현황';
      sCs.getCell(`A${cr}`).font = { bold: true };
      cr++;
      sCs.getRow(cr).values = ['관리번호', '물건명 (구분)', '매입·낙찰가', '부대비+자본적지출', '원가 합계'];
      sCs.getRow(cr).eachCell((c) => {
        c.fill = subHeaderFill;
        c.font = { bold: true };
      });
      styleGridRow(sCs.getRow(cr), 5);
      cr++;
      for (const pr of cs.propertyRows) {
        const row = sCs.getRow(cr++);
        row.values = [
          pr.caseNumber,
          `${pr.title} [${pr.isSold ? '매출원가' : '기말재고(26)'}]`,
          pr.purchasePrice,
          pr.acquisitionFees + pr.capitalRepair,
          pr.totalCost,
        ];
        for (const c of [3, 4, 5]) row.getCell(c).numFmt = numFmt;
        styleGridRow(row, 5);
      }
    }

    // Sheet 5: 합계잔액시산표 (더존 정통 5열 대칭형)
    const sTb = wb.addWorksheet('05_합계잔액시산표');
    sTb.columns = [
      { width: 18 },
      { width: 18 },
      { width: 32 },
      { width: 18 },
      { width: 18 },
    ];
    setupA4Sheet(
      sTb,
      '합 계 잔 액 시 산 표',
      `${periodEnd} 현재 (전기이월 포함 · 더존 Smart A 정통 5열 대칭형)`,
      5
    );
    sTb.mergeCells('A4:B4');
    sTb.mergeCells('D4:E4');
    sTb.getCell('A4').value = '차 변';
    sTb.getCell('C4').value = '계 정 과 목';
    sTb.getCell('D4').value = '대 변';
    sTb.getRow(4).eachCell((c) => {
      c.fill = headerFill;
      c.font = headerFont;
      c.alignment = { horizontal: 'center', vertical: 'middle' };
    });
    styleGridRow(sTb.getRow(4), 5);
    sTb.getRow(5).values = ['잔 액', '합 계', '계정코드 · 계정과목', '합 계', '잔 액'];
    sTb.getRow(5).eachCell((c) => {
      c.fill = subHeaderFill;
      c.font = { bold: true };
      c.alignment = { horizontal: 'center', vertical: 'middle' };
    });
    styleGridRow(sTb.getRow(5), 5);
    let tr = 6;
    for (const tb of doubleEntry.fullTrialBalance.rows) {
      const row = sTb.getRow(tr++);
      row.values = [
        tb.debitBalance || '',
        tb.debitTotal || '',
        `[${tb.accountCode}] ${tb.accountName}`,
        tb.creditTotal || '',
        tb.creditBalance || '',
      ];
      row.getCell(3).alignment = { horizontal: 'center' };
      for (const c of [1, 2, 4, 5]) {
        if (typeof row.getCell(c).value === 'number') row.getCell(c).numFmt = numFmt;
      }
      styleGridRow(row, 5);
    }
    const tbGrand = sTb.getRow(tr++);
    tbGrand.values = [
      doubleEntry.fullTrialBalance.totalDebitBalance,
      doubleEntry.fullTrialBalance.totalDebitSum,
      '합 계',
      doubleEntry.fullTrialBalance.totalCreditSum,
      doubleEntry.fullTrialBalance.totalCreditBalance,
    ];
    tbGrand.font = { bold: true };
    tbGrand.getCell(3).alignment = { horizontal: 'center' };
    tbGrand.eachCell((c) => (c.fill = accentFill));
    for (const c of [1, 2, 4, 5]) tbGrand.getCell(c).numFmt = numFmt;
    styleGridRow(tbGrand, 5, true);

    // Sheet 6: 세무조정계산서 (별지 제47호 · 별지 제52호 · 자기/외부조정 · 소득세법 제64조 비교과세)
    const sAdj = wb.addWorksheet('06_세무조정_47호_52호');
    sAdj.columns = [
      { width: 22 },
      { width: 32 },
      { width: 18 },
      { width: 16 },
      { width: 36 },
    ];
    setupA4Sheet(
      sAdj,
      '세 무 조 정 계 산 서 (별지 제47호 · 별지 제52호 · 비교과세)',
      `과세기간 : ${periodStart} ~ ${periodEnd} (${ntsForms.regimeAssessment.badgeLabel})`,
      5
    );

    let ar = 4;
    sAdj.mergeCells(`A${ar}:E${ar}`);
    sAdj.getCell(`A${ar}`).value = '1. 소득금액조정합계표 (소득세법 시행규칙 별지 제47호서식)';
    sAdj.getCell(`A${ar}`).fill = headerFill;
    sAdj.getCell(`A${ar}`).font = headerFont;
    ar++;
    sAdj.getRow(ar).values = ['조정 구분', '과목 / 내용', '금액 (원)', '소득처분', '사유 · 비고'];
    sAdj.getRow(ar).eachCell((c) => {
      c.fill = subHeaderFill;
      c.font = { bold: true };
    });
    styleGridRow(sAdj.getRow(ar), 5);
    ar++;
    const rNet = sAdj.getRow(ar++);
    rNet.values = ['① 결산서상 당기순이익', '표준손익계산서 당기순이익', ntsForms.form47.bookNetIncome, '-', '기초 금액'];
    rNet.font = { bold: true };
    rNet.getCell(3).numFmt = numFmt;
    styleGridRow(rNet, 5);

    for (const a of ntsForms.form47.additions) {
      const row = sAdj.getRow(ar++);
      row.values = [
        '② 가산 (필요경비 불산입)',
        a.subject,
        a.amount,
        a.disposal === 'retained' ? '유보' : a.disposal === 'outflow' ? '사외유출' : '기타',
        a.note,
      ];
      row.getCell(3).numFmt = numFmt;
      styleGridRow(row, 5);
    }
    for (const d of ntsForms.form47.deductions) {
      const row = sAdj.getRow(ar++);
      row.values = [
        '③ 차감 (필요경비 산입)',
        d.subject,
        -d.amount,
        d.disposal === 'retained' ? '유보' : d.disposal === 'outflow' ? '사외유출' : '기타',
        d.note,
      ];
      row.getCell(3).numFmt = numFmt;
      styleGridRow(row, 5);
    }
    const rAdjFinal = sAdj.getRow(ar++);
    rAdjFinal.values = [
      '④ 차가감 소득금액',
      '최종 세무상 사업소득금액 (①+②-③)',
      ntsForms.form47.adjustedTaxableIncome,
      '-',
      '종합소득세 신고서(별지 40호) 사업소득금액란 입력',
    ];
    rAdjFinal.font = { bold: true };
    rAdjFinal.eachCell((c) => (c.fill = accentFill));
    rAdjFinal.getCell(3).numFmt = numFmt;
    styleGridRow(rAdjFinal, 5, true);

    ar += 1;
    sAdj.mergeCells(`A${ar}:E${ar}`);
    sAdj.getCell(`A${ar}`).value = '2. 조정후 총수입금액 명세서 (별지 제52호서식(2) · 부가세 과세표준 대사)';
    sAdj.getCell(`A${ar}`).fill = headerFill;
    sAdj.getCell(`A${ar}`).font = headerFont;
    ar++;
    sAdj.getRow(ar).values = ['항목 구분', '내용', '금액 (원)', '검증', '비고'];
    sAdj.getRow(ar).eachCell((c) => {
      c.fill = subHeaderFill;
      c.font = { bold: true };
    });
    styleGridRow(sAdj.getRow(ar), 5);
    ar++;
    const f52Rows: [string, string, number, string, string][] = [
      ['부가세 과세 매출', '부가세 신고서 과세표준 공급가액', ntsForms.form52.vatTaxableSupply, '-', '세금계산서·카드 등 과세분'],
      ['부가세 면세 매출', '과세표준명세 면세 재화·용역 공급가액', ntsForms.form52.vatExemptGoodsSupply, '-', '국민주택 매매·주택임대 등'],
      ['부가세 신고 합계', '과세 + 면세 공급가액 계', ntsForms.form52.vatReportedTotal, '-', ''],
      ...ntsForms.form52.reconcilingItems.map(
        (ri): [string, string, number, string, string] => ['(+) 차액 조정 항목', ri.label, ri.amount, '조정', ri.note]
      ),
      ['조정후 총수입금액', '부가세 합계 + 차액 조정', ntsForms.form52.adjustedGrossRevenue, '-', ''],
      ['장부상 총수입금액', '표준손익계산서 매출액 + 영업외수익', ntsForms.form52.ledgerGrossIncome, '-', ''],
      [
        '차액 검증 결과',
        '조정후 총수입금액 - 장부상 총수입금액',
        ntsForms.form52.reconciliationDiff,
        ntsForms.form52.isReconciled ? '일치 (0원)' : '차액 확인',
        `임대보증금 ${formatKRW(ntsForms.form52.excludedLiabilityDeposits)} (부채 제외)`,
      ],
    ];
    for (const fr of f52Rows) {
      const row = sAdj.getRow(ar++);
      row.values = fr;
      row.getCell(3).numFmt = numFmt;
      const isFinal = fr[0] === '차액 검증 결과';
      if (isFinal) {
        row.font = { bold: true };
        row.eachCell((c) => (c.fill = accentFill));
      }
      styleGridRow(row, 5, isFinal);
    }

    ar += 1;
    sAdj.mergeCells(`A${ar}:E${ar}`);
    sAdj.getCell(`A${ar}`).value = '3. 부동산매매사업자 비교과세 참고 계산표 (소득세법 제64조)';
    sAdj.getCell(`A${ar}`).fill = headerFill;
    sAdj.getCell(`A${ar}`).font = headerFont;
    ar++;
    const s64Rows: [string, string, number, string, string][] = [
      ['① 종합소득세 기본세율', '누진세율 (6%~45%, 기본공제 150만 참고)', ntsForms.section64.progressiveIncomeTax, '-', ''],
      ['② 비교과세 양도세율', '단기보유 양도세율(50~70%) 적용 참고', ntsForms.section64.comparativeMethodTax, '-', ''],
      [
        '예상 산출세액 (Max)',
        ntsForms.section64.isSection64Triggered ? '비교과세 적용 주의' : '기본 종합소득세율 적용',
        ntsForms.section64.finalEstimatedTax,
        ntsForms.section64.isSection64Triggered ? '비교과세' : '기본세율',
        ntsForms.section64.advisoryNote,
      ],
    ];
    for (const r64 of s64Rows) {
      const row = sAdj.getRow(ar++);
      row.values = r64;
      row.getCell(3).numFmt = numFmt;
      const isFinal = r64[0] === '예상 산출세액 (Max)';
      if (isFinal) {
        row.font = { bold: true };
        row.eachCell((c) => (c.fill = accentFill));
      }
      styleGridRow(row, 5, isFinal);
    }

    // Sheet 7: 계정별원장 (전기이월 + 일자별 누적잔액)
    const sGl = wb.addWorksheet('07_계정별원장');
    sGl.columns = [
      { width: 12 },
      { width: 8 },
      { width: 32 },
      { width: 20 },
      { width: 16 },
      { width: 16 },
      { width: 16 },
    ];
    setupA4Sheet(sGl, '계 정 별 원 장', `기간 : ${periodStart} ~ ${periodEnd}`, 7);
    let gr = 4;
    for (const grp of doubleEntry.generalLedgerByAccount) {
      sGl.mergeCells(`A${gr}:G${gr}`);
      sGl.getCell(`A${gr}`).value = `계정과목: [${grp.accountCode}] ${grp.accountName} (${grp.accountClass})   |   기초 ${formatKRW(grp.openingBalance)} → 기말 ${formatKRW(grp.endingBalance)}`;
      sGl.getCell(`A${gr}`).fill = headerFill;
      sGl.getCell(`A${gr}`).font = headerFont;
      gr++;
      sGl.getRow(gr).values = ['일자', '전표', '적요', '거래처', '차변', '대변', '잔액'];
      sGl.getRow(gr).eachCell((c) => {
        c.fill = subHeaderFill;
        c.font = { bold: true };
        c.alignment = { horizontal: 'center' };
      });
      styleGridRow(sGl.getRow(gr), 7);
      gr++;
      const openRow = sGl.getRow(gr++);
      openRow.values = [periodStart, '이월', '[전기이월] 기초잔액', '-', '', '', grp.openingBalance];
      openRow.getCell(7).numFmt = numFmt;
      styleGridRow(openRow, 7);
      for (const r of grp.rows) {
        const row = sGl.getRow(gr++);
        row.values = [
          r.transactionDate,
          r.slipNo,
          r.description,
          r.counterpartyName,
          r.debit || '',
          r.credit || '',
          r.runningBalance,
        ];
        for (const c of [5, 6, 7]) {
          if (typeof row.getCell(c).value === 'number') row.getCell(c).numFmt = numFmt;
        }
        styleGridRow(row, 7);
      }
      const tot = sGl.getRow(gr++);
      tot.values = ['', '', '계정 합계 / 기말잔액', '', grp.totalDebit, grp.totalCredit, grp.endingBalance];
      tot.font = { bold: true };
      tot.eachCell((c) => (c.fill = accentFill));
      for (const c of [5, 6, 7]) tot.getCell(c).numFmt = numFmt;
      styleGridRow(tot, 7, true);
      gr += 1;
    }

    // Sheet 8: 복식부기 분개장
    const sDeJournal = wb.addWorksheet('08_복식부기_분개장');
    sDeJournal.columns = [
      { header: '증빙번호', key: 'evidenceCode', width: 16 },
      { header: '일자', key: 'date', width: 12 },
      { header: '물건관리번호', key: 'caseNumber', width: 18 },
      { header: '차/대', key: 'side', width: 8 },
      { header: '계정코드', key: 'accountCode', width: 10 },
      { header: '계정과목', key: 'accountName', width: 26 },
      { header: '구분', key: 'accountClass', width: 8 },
      { header: '차변금액', key: 'debit', width: 16 },
      { header: '대변금액', key: 'credit', width: 16 },
      { header: '적요', key: 'description', width: 34 },
      { header: '거래처', key: 'counterparty', width: 20 },
    ];
    sDeJournal.getRow(1).eachCell((cell) => {
      cell.fill = headerFill;
      cell.font = headerFont;
      cell.alignment = { vertical: 'middle', horizontal: 'center' };
    });
    sDeJournal.getRow(1).height = 24;

    for (const jl of doubleEntry.journalLines) {
      const row = sDeJournal.addRow({
        evidenceCode: jl.evidenceCode,
        date: jl.transactionDate,
        caseNumber: jl.caseNumber,
        side: jl.side,
        accountCode: jl.accountCode,
        accountName: jl.accountName,
        accountClass: jl.accountClass,
        debit: jl.debit,
        credit: jl.credit,
        description: jl.description,
        counterparty: jl.counterpartyName || '-',
      });
      row.getCell(8).numFmt = numFmt;
      row.getCell(9).numFmt = numFmt;
    }
    const totRow = sDeJournal.addRow({
      evidenceCode: '합계',
      date: '',
      caseNumber: doubleEntry.isBalanced ? '대차일치' : '검토필요',
      side: '',
      accountCode: '',
      accountName: '차변·대변 총계',
      accountClass: '',
      debit: doubleEntry.totalDebit,
      credit: doubleEntry.totalCredit,
      description: '',
      counterparty: '',
    });
    totRow.eachCell((c) => {
      c.font = { bold: true };
      c.fill = accentFill;
    });
    totRow.getCell(8).numFmt = numFmt;
    totRow.getCell(9).numFmt = numFmt;
  }

  // [별지 제74호서식] 간편장부소득금액계산서 (간편장부 대상자용 공식 서식)
  if (!isDoubleEntry) {
    const sF74 = wb.addWorksheet('02_간편장부소득금액_74호');
    sF74.columns = [
      { width: 12 },
      { width: 42 },
      { width: 12 },
      { width: 20 },
      { width: 28 },
    ];
    setupA4Sheet(
      sF74,
      '간편장부소득금액계산서 [별지 제74호서식]',
      `과세기간 : ${periodStart} ~ ${periodEnd} (소득세법 시행규칙 별지 제74호서식 · 총수입금액 및 필요경비명세서)`,
      5
    );
    sF74.getRow(4).values = ['항목', '구 분', '건수', '금액 (원)', '비고'];
    sF74.getRow(4).eachCell((c) => {
      c.fill = headerFill;
      c.font = headerFont;
      c.alignment = { horizontal: 'center', vertical: 'middle' };
    });
    styleGridRow(sF74.getRow(4), 5);
    const f74 = supplementalForms.form74;
    let r74 = 5;
    const f74SummaryRows: [string, string, string | number, number, string, boolean?][] = [
      ['①', '총수입금액 (보증금·미완료 선수금 제외)', '-', f74.grossRevenue, '부표 ① 합계'],
      ['②-1', '  필요경비 — 매출원가 (매도완료 물건 원가)', '-', f74.cogs, '기초+당기매입-기말'],
      ['②-2', '  필요경비 — 일반관리비', '-', f74.generalExpenses, '부표 ② 합계'],
      ['②', '필요경비 합계 (②-1 + ②-2)', '-', f74.totalNecessaryExpenses, '공제부가세 제외 순액'],
      ['③', '차감소득금액 (① - ②)', '-', f74.grossIncome, '장부상 소득'],
      ['④', '(+) 세무조정 가산 (필요경비 불산입 등)', '-', f74.additions, '별지 47호 연동'],
      ['⑤', '(-) 세무조정 차감 (필요경비 산입 등)', '-', f74.deductions, '별지 47호 연동'],
      ['⑥', '해당 과세기간 소득금액 (③ + ④ - ⑤)', '-', f74.finalSimplifiedIncome, '종소세 사업소득란 기재', true],
    ];
    for (const [code, label, cnt, amt, note, isTot] of f74SummaryRows) {
      const row = sF74.getRow(r74++);
      row.values = [code, label, cnt, amt, note];
      row.getCell(4).numFmt = numFmt;
      if (isTot) {
        row.font = { bold: true };
        row.eachCell((c) => (c.fill = accentFill));
      }
      styleGridRow(row, 5, Boolean(isTot));
    }
    r74 += 1;
    sF74.mergeCells(`A${r74}:E${r74}`);
    sF74.getCell(`A${r74}`).value = '[부표] 총수입금액 및 필요경비명세서 항목별 내역';
    sF74.getCell(`A${r74}`).font = { bold: true };
    r74++;
    for (const il of f74.incomeLines) {
      const row = sF74.getRow(r74++);
      row.values = ['수입', il.label, `${il.count}건`, il.amount, '총수입금액'];
      row.getCell(4).numFmt = numFmt;
      styleGridRow(row, 5);
    }
    for (const gl of f74.generalExpenseLines) {
      const row = sF74.getRow(r74++);
      row.values = [gl.itemCode, gl.label, `${gl.count}건`, gl.amount, gl.note];
      row.getCell(4).numFmt = numFmt;
      styleGridRow(row, 5);
    }
  }

  // [별지 제16호서식] 토지등 매매차익 예정신고서 및 계산명세서
  if (supplementalForms.form16.rows.length > 0) {
    const sF16 = wb.addWorksheet('토지등매매차익_16호');
    sF16.columns = [
      { width: 24 },
      { width: 12 },
      { width: 12 },
      { width: 12 },
      { width: 15 },
      { width: 15 },
      { width: 14 },
      { width: 13 },
      { width: 15 },
      { width: 14 },
    ];
    setupA4Sheet(
      sF16,
      '토지등 매매차익 예정신고서 및 계산명세서 [별지 제16호서식]',
      `대상기간 : ${periodStart} ~ ${periodEnd} (소득세법 제69조 · 양도월 말일 + 2개월 이내 예정신고)`,
      10
    );
    sF16.getRow(4).values = [
      '물건명 / 사건번호',
      '취득일',
      '매도일',
      '예정신고기한',
      '⑧ 양도가액',
      '⑨ 취득가액',
      '⑩ 자본적지출',
      '⑪ 양도비',
      '⑫ 매매차익',
      '⑯ 산출세액(국세)',
    ];
    sF16.getRow(4).eachCell((c) => {
      c.fill = headerFill;
      c.font = headerFont;
      c.alignment = { horizontal: 'center', vertical: 'middle' };
    });
    styleGridRow(sF16.getRow(4), 10);
    let r16 = 5;
    for (const r of supplementalForms.form16.rows) {
      const row = sF16.getRow(r16++);
      row.values = [
        `${r.title} (${r.caseNumber})`,
        r.acquisitionDate || '-',
        r.soldDate || '-',
        r.provisionalDeadline || '-',
        r.disposalProceeds,
        r.acquisitionCost,
        r.capitalExpenditure,
        r.disposalExpenses,
        r.transferGain,
        r.calculatedIncomeTax,
      ];
      for (const c of [5, 6, 7, 8, 9, 10]) row.getCell(c).numFmt = numFmt;
      styleGridRow(row, 10);
    }
    const tot16 = sF16.getRow(r16++);
    tot16.values = [
      `합계 (${supplementalForms.form16.rows.length}건 · 지방소득세 ${formatKRW(supplementalForms.form16.totalLocalIncomeTax)} 별도)`,
      '',
      '',
      '',
      supplementalForms.form16.totalDisposalProceeds,
      '',
      '',
      '',
      supplementalForms.form16.totalTransferGain,
      supplementalForms.form16.totalCalculatedIncomeTax,
    ];
    tot16.font = { bold: true };
    tot16.eachCell((c) => (c.fill = accentFill));
    for (const c of [5, 9, 10]) tot16.getCell(c).numFmt = numFmt;
    styleGridRow(tot16, 10, true);
  }

  // [별지 제40호의5서식] 영수증수취명세서 (건당 3만 원 초과 비적격증빙 · 2% 가산세 검토)
  const sF405 = wb.addWorksheet('영수증수취명세서_40의5');
  sF405.columns = [
    { width: 18 },
    { width: 12 },
    { width: 20 },
    { width: 16 },
    { width: 16 },
    { width: 16 },
    { width: 34 },
  ];
  setupA4Sheet(
    sF405,
    '영 수 증 수 취 명 세 서 [별지 제40호의5서식]',
    `과세기간 : ${periodStart} ~ ${periodEnd} (소득세법 제160조의2 · 건당 3만 원 초과 지출 검토)`,
    7
  );
  sF405.getRow(4).values = ['구분', '건수', '합계 금액 (원)', '세법 처리', '', '', '비고'];
  sF405.getRow(4).eachCell((c) => {
    c.fill = headerFill;
    c.font = headerFont;
    c.alignment = { horizontal: 'center', vertical: 'middle' };
  });
  styleGridRow(sF405.getRow(4), 7);
  const f405 = supplementalForms.form40_5;
  let r405 = 5;
  const f405Summary: [string, number, number, string, string, boolean?][] = [
    ['법정 적격증빙 (3만 원 초과)', f405.qualifiedCount, f405.qualifiedTotal, '정상(제외)', '세금계산서·계산서·카드·현금영수증'],
    ['3만 원 이하 소액 지출', f405.underThresholdCount, f405.underThresholdTotal, '작성 제외', '건당 3만 원 이하'],
    ['⑪ 명세서제출제외대상 (특례)', f405.exemptCount, f405.exemptTotal, '가산세 없음', '고지서·법원·부동산취득대금·금융이자·명도합의'],
    ['⑫ 명세서제출대상 (가산세 검토)', f405.reportableCount, f405.reportableTotal, `예상가산세(2%): ${formatKRW(f405.estimatedPenalty2Pct)}`, '간이영수증·증빙미첨부·비특례이체'],
    ['⑬ 영수증수취명세서 합계 (⑪+⑫)', f405.exemptCount + f405.reportableCount, f405.totalNonQualifiedOver30k, '별지 제40호의5 합계', '', true],
  ];
  for (const [label, cnt, amt, proc, note, isTot] of f405Summary) {
    const row = sF405.getRow(r405++);
    row.values = [label, cnt, amt, proc, '', '', note];
    row.getCell(3).numFmt = numFmt;
    if (isTot) {
      row.font = { bold: true };
      row.eachCell((c) => (c.fill = accentFill));
    }
    styleGridRow(row, 7, Boolean(isTot));
  }
  const allForm405Rows = [...f405.reportableRows, ...f405.exemptRows];
  if (allForm405Rows.length > 0) {
    r405 += 1;
    sF405.getRow(r405).values = ['명세서 구분', '거래일자', '거래처', '사업자번호', '증빙유형', '거래금액', '사유 / 특례 근거'];
    sF405.getRow(r405).eachCell((c) => {
      c.fill = subHeaderFill;
      c.font = { bold: true };
    });
    styleGridRow(sF405.getRow(r405), 7);
    r405++;
    for (const r of allForm405Rows) {
      const row = sF405.getRow(r405++);
      row.values = [
        r.classification === 'reportable' ? '⑫ 제출대상(2%)' : '⑪ 제출제외(특례)',
        r.transactionDate,
        r.counterpartyName,
        r.counterpartyBizNo,
        r.evidenceLabel,
        r.amount,
        r.reason,
      ];
      row.getCell(6).numFmt = numFmt;
      styleGridRow(row, 7);
    }
  }

  // Transaction Ledger Sheet (국세청 표준 간편장부 + 원장)
  const s2 = wb.addWorksheet(isDoubleEntry ? '09_거래원장_간편장부' : '03_간편장부_거래원장');
  s2.columns = [
    { header: '증빙번호', key: 'evidenceCode', width: 14 },
    { header: '날짜', key: 'date', width: 12 },
    { header: '거래내용(적요)', key: 'description', width: 32 },
    { header: '거래처', key: 'counterparty', width: 20 },
    { header: '수입_공급가', key: 'incSupply', width: 15 },
    { header: '수입_부가세', key: 'incVat', width: 13 },
    { header: '비용_공급가', key: 'expSupply', width: 15 },
    { header: '비용_부가세', key: 'expVat', width: 13 },
    { header: '고정자산_공급가', key: 'astSupply', width: 16 },
    { header: '고정자산_부가세', key: 'astVat', width: 14 },
    { header: '합계금액', key: 'total', width: 15 },
    { header: '물건관리번호', key: 'caseNumber', width: 18 },
    { header: '거래방식', key: 'saleType', width: 12 },
    { header: '자산유형', key: 'assetType', width: 10 },
    { header: '세부카테고리', key: 'category', width: 20 },
    { header: '적격증빙구분', key: 'evidenceType', width: 16 },
    { header: '결제수단', key: 'paymentMethod', width: 13 },
    { header: '부가세공제', key: 'vatDeductible', width: 11 },
    { header: '지출성격', key: 'nature', width: 18 },
    { header: '세무검토경고', key: 'warnings', width: 30 },
    { header: '비고 / Drive링크', key: 'memo', width: 30 },
  ];

  s2.getRow(1).eachCell((cell) => {
    cell.fill = headerFill;
    cell.font = headerFont;
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
  });
  s2.getRow(1).height = 24;

  for (const e of sorted) {
    const c = caseMap.get(e.caseId);
    const row = s2.addRow({
      evidenceCode: e.evidenceCode,
      date: e.transactionDate,
      description: e.description,
      counterparty: e.counterpartyBizNo
        ? `${e.counterpartyName} (${e.counterpartyBizNo})`
        : e.counterpartyName || '-',
      incSupply: e.ledgerSection === 'income' ? e.supplyAmount : 0,
      incVat: e.ledgerSection === 'income' ? e.vatAmount : 0,
      expSupply: e.ledgerSection === 'expense' ? e.supplyAmount : 0,
      expVat: e.ledgerSection === 'expense' ? e.vatAmount : 0,
      astSupply: e.ledgerSection === 'fixed_asset' ? e.supplyAmount : 0,
      astVat: e.ledgerSection === 'fixed_asset' ? e.vatAmount : 0,
      total: e.totalAmount,
      caseNumber: c?.caseNumber || '-',
      saleType: c ? SALE_TYPE_LABELS[getCaseSaleType(c)] : '-',
      assetType: c ? ASSET_TYPE_LABELS[c.assetType] : '-',
      category: e.auctionCategory,
      evidenceType: EVIDENCE_TYPE_LABELS[e.evidenceType],
      paymentMethod: PAYMENT_METHOD_LABELS[e.paymentMethod],
      vatDeductible: e.isVatDeductible ? '공제가능' : '불공제/면세',
      nature: EXPENDITURE_NATURE_LABELS[e.expenditureNature],
      warnings: e.warningFlags.join(' / '),
      memo: [e.memo, e.driveWebUrl].filter(Boolean).join(' | '),
    });
    for (const colIdx of [5, 6, 7, 8, 9, 10, 11]) {
      row.getCell(colIdx).numFmt = numFmt;
    }
    if (e.warningFlags.length > 0) {
      row.getCell(20).font = { color: { argb: 'FFB91C1C' }, bold: true };
    }
  }

  // Property Transfer & Cost Sheet
  const s3 = wb.addWorksheet(isDoubleEntry ? '10_물건별_취득원가_양도' : '03_물건별_취득원가_양도');
  s3.columns = [
    { header: '관리번호', key: 'caseNumber', width: 20 },
    { header: '거래방식', key: 'saleType', width: 12 },
    { header: '자산유형', key: 'assetType', width: 10 },
    { header: '물건명', key: 'title', width: 28 },
    { header: '취득가·부대비용(누적)', key: 'acq', width: 20 },
    { header: '자본적지출(인정)', key: 'cap', width: 18 },
    { header: '수익적지출(참고)', key: 'rev', width: 18 },
    { header: '매도(양도)대금(공급가)', key: 'disp', width: 20 },
    { header: '임대·기타수입', key: 'rent', width: 16 },
    { header: '예상 매매·양도차익', key: 'gain', width: 18 },
    { header: '예정신고기한(양도+2월)', key: 'deadline', width: 20 },
  ];
  s3.getRow(1).eachCell((cell) => {
    cell.fill = headerFill;
    cell.font = headerFont;
  });

  for (const pt of selfSummary.propertyTransfers) {
    const c = caseMap.get(pt.caseId);
    const row = s3.addRow({
      caseNumber: pt.caseNumber,
      saleType: pt.saleTypeLabel,
      assetType: c ? ASSET_TYPE_LABELS[c.assetType] : '-',
      title: pt.title,
      acq: pt.acquisitionPrice,
      cap: pt.capitalRepair,
      rev: pt.nonDeductibleRevenueRepair,
      disp: pt.disposalProceeds,
      rent: pt.rentalAndOtherIncome,
      gain: pt.disposalProceeds > 0 ? pt.estimatedTransferGain : 0,
      deadline: pt.provisionalFilingDeadline || '-',
    });
    for (const colIdx of [5, 6, 7, 8, 9, 10]) row.getCell(colIdx).numFmt = numFmt;
  }

  // Hometax Self-Filing Summary Sheet (직접신고 홈택스 입력표)
  const sSelf = wb.addWorksheet(isDoubleEntry ? '11_홈택스_부가세_종소세' : '04_홈택스_직접신고요약');
  sSelf.columns = [
    { width: 30 },
    { width: 12 },
    { width: 18 },
    { width: 18 },
    { width: 18 },
    { width: 18 },
  ];
  sSelf.mergeCells('A1:F1');
  sSelf.getCell('A1').value = '홈택스 직접 세무신고용 계정별·부가세 집계표';
  sSelf.getCell('A1').fill = headerFill;
  sSelf.getCell('A1').font = headerFont;
  sSelf.getRow(1).height = 24;

  let sr = 3;
  sSelf.getRow(sr).values = ['[수입(매출) 계정과목]', '건수', '공급가액', '매출부가세', '합계금액', '세무기장액'];
  sSelf.getRow(sr).eachCell((c) => {
    c.fill = subHeaderFill;
    c.font = { bold: true };
  });
  sr++;
  for (const b of selfSummary.incomeBuckets) {
    const row = sSelf.getRow(sr++);
    row.values = [b.accountName, b.count, b.supplyAmount, b.vatAmount, b.totalAmount, b.taxBookAmount];
    for (const c of [3, 4, 5, 6]) row.getCell(c).numFmt = numFmt;
  }
  const incTot = sSelf.getRow(sr++);
  incTot.values = [
    '총수입금액 합계 (보증금·미완료선수금 제외)',
    '',
    selfSummary.totalIncomeSupply,
    selfSummary.totalIncomeVat,
    selfSummary.totalIncome,
    selfSummary.obligationSalesAmount,
  ];
  incTot.font = { bold: true };
  for (const c of [3, 4, 5, 6]) incTot.getCell(c).numFmt = numFmt;

  sr++;
  sSelf.getRow(sr).values = ['[당기 필요경비 계정과목]', '건수', '공급가액', '부가세', '합계금액', '세무기장액(순비용)'];
  sSelf.getRow(sr).eachCell((c) => {
    c.fill = subHeaderFill;
    c.font = { bold: true };
  });
  sr++;
  for (const b of selfSummary.expenseBuckets) {
    const row = sSelf.getRow(sr++);
    row.values = [b.accountName, b.count, b.supplyAmount, b.vatAmount, b.totalAmount, b.taxBookAmount];
    for (const c of [3, 4, 5, 6]) row.getCell(c).numFmt = numFmt;
  }
  const expTot = sSelf.getRow(sr++);
  expTot.values = [
    '당기 필요경비 합계',
    '',
    selfSummary.totalExpenseSupply,
    selfSummary.totalExpenseVat,
    selfSummary.totalExpense,
    selfSummary.totalExpenseTaxBook,
  ];
  expTot.font = { bold: true };
  for (const c of [3, 4, 5, 6]) expTot.getCell(c).numFmt = numFmt;

  sr++;
  sSelf.getRow(sr).values = ['[부가가치세 직접신고 요약]', '', '공급가액', '부가세액', '비고', ''];
  sSelf.getRow(sr).eachCell((c) => {
    c.fill = subHeaderFill;
    c.font = { bold: true };
  });
  sr++;
  const vatRows: [string, string, number, number, string][] = [
    ['① 과세 매출 (매출세액)', '', selfSummary.vatSalesSupply, selfSummary.vatSalesTax, '부가세 입력된 과세 수입'],
    ['② 면세 매출 (과세표준명세 면세수입)', '', selfSummary.vatExemptSalesAmount, 0, '국민주택 매매·주택임대 등'],
    ['③ 매입세액 공제 가능분', '', selfSummary.vatDeductiblePurchaseSupply, selfSummary.vatDeductiblePurchaseTax, '적격증빙 공제 대상'],
    ['④ 매입세액 불공제분 (부가세 기재건)', '', selfSummary.vatNonDeductiblePurchaseSupply, selfSummary.vatNonDeductiblePurchaseTax, '취득원가·비용에 포함'],
    ['예상 납부(환급) 부가세액 (① - ③)', '', 0, selfSummary.estimatedVatPayable, '음수 시 환급 예정'],
  ];
  for (const vr of vatRows) {
    const row = sSelf.getRow(sr++);
    row.values = vr;
    row.getCell(3).numFmt = numFmt;
    row.getCell(4).numFmt = numFmt;
  }

  // Review Warnings Sheet
  const s4 = wb.addWorksheet(isDoubleEntry ? '12_세무검토_확인요청' : '05_세무검토_확인요청');
  s4.columns = [
    { header: '증빙번호', key: 'evidenceCode', width: 14 },
    { header: '날짜', key: 'date', width: 12 },
    { header: '관리번호', key: 'caseNumber', width: 18 },
    { header: '항목', key: 'category', width: 20 },
    { header: '금액', key: 'amount', width: 15 },
    { header: '증빙유형', key: 'evidenceType', width: 16 },
    { header: '검토 사유', key: 'reason', width: 44 },
  ];
  s4.getRow(1).eachCell((cell) => {
    cell.fill = headerFill;
    cell.font = headerFont;
  });

  for (const e of sorted) {
    const reasons = [...e.warningFlags];
    if (!e.documentId) reasons.push('증빙 사진 미첨부');
    if (!e.isVerified) reasons.push('사용자 미검수');
    if (reasons.length === 0) continue;
    const row = s4.addRow({
      evidenceCode: e.evidenceCode,
      date: e.transactionDate,
      caseNumber: caseMap.get(e.caseId)?.caseNumber || '-',
      category: e.auctionCategory,
      amount: e.totalAmount,
      evidenceType: EVIDENCE_TYPE_LABELS[e.evidenceType],
      reason: reasons.join(' / '),
    });
    row.getCell(5).numFmt = numFmt;
  }

  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const regimePrefix = isDoubleEntry ? '복식부기장부' : '간편장부';
  const filename = `부동산장부_${regimePrefix}_${periodStart}_${periodEnd}.xlsx`;
  return {
    blob,
    filename,
    totals: { income: totalIncome, expense: totalExpense, fixedAsset: totalFixedAsset },
  };
}

function renderCanvasToPngBytes(canvas: HTMLCanvasElement): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(async (blob) => {
      if (!blob) return reject(new Error('Canvas PNG export failed'));
      resolve(new Uint8Array(await blob.arrayBuffer()));
    }, 'image/png');
  });
}

function drawCoverAndTocCanvas(params: {
  entries: LedgerEntry[];
  caseMap: Map<string, AuctionCase>;
  profile: UserProfile | null;
  periodStart: string;
  periodEnd: string;
  pageChunkStart: number;
  isFirstPage: boolean;
  tocPageCount: number;
  isDoubleEntry: boolean;
}): HTMLCanvasElement {
  const {
    entries,
    caseMap,
    profile,
    periodStart,
    periodEnd,
    pageChunkStart,
    isFirstPage,
    tocPageCount,
    isDoubleEntry,
  } = params;
  const W = 1240;
  const H = 1754; // A4 @ 150dpi
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, W, H);

  let y = 76;
  if (isFirstPage) {
    ctx.fillStyle = '#14212B';
    ctx.fillRect(64, y, W - 128, 150);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 40px "Noto Sans KR", sans-serif';
    ctx.fillText(
      isDoubleEntry ? '부동산장부 — 복식부기 세무증빙 합본' : '부동산장부 — 간편장부 세무증빙 합본',
      100,
      y + 66
    );
    ctx.font = '24px "Noto Sans KR", sans-serif';
    ctx.fillStyle = '#CBD5E1';
    ctx.fillText(
      `기간: ${periodStart} ~ ${periodEnd}   |   사업자: ${profile?.businessName || '미입력'} (${profile?.bizRegNo || '사업자번호 미입력'})`,
      100,
      y + 114
    );
    y += 186;

    ctx.fillStyle = '#1E293B';
    ctx.font = 'bold 26px "Noto Sans KR", sans-serif';
    ctx.fillText('증빙 목차 (엑셀 세무장부 증빙번호 EV-ID와 1:1 순서 일치)', 64, y);
    y += 32;
  } else {
    ctx.fillStyle = '#1E293B';
    ctx.font = 'bold 26px "Noto Sans KR", sans-serif';
    ctx.fillText('증빙 목차 (계속)', 64, y);
    y += 32;
  }

  // Table header
  ctx.fillStyle = '#ECEAE4';
  ctx.fillRect(64, y, W - 128, 48);
  ctx.fillStyle = '#14212B';
  ctx.font = 'bold 21px "Noto Sans KR", sans-serif';
  ctx.fillText('증빙번호', 80, y + 32);
  ctx.fillText('거래일자', 240, y + 32);
  ctx.fillText('물건번호', 390, y + 32);
  ctx.fillText('항목 / 거래처', 600, y + 32);
  ctx.fillText('합계금액', 930, y + 32);
  ctx.fillText('페이지', 1105, y + 32);
  y += 48;

  ctx.font = '20px "Noto Sans KR", sans-serif';
  entries.forEach((e, idx) => {
    const absIdx = pageChunkStart + idx;
    const targetPage = tocPageCount + absIdx + 1;
    if (idx % 2 === 1) {
      ctx.fillStyle = '#FAF9F6';
      ctx.fillRect(64, y, W - 128, 46);
    }
    ctx.fillStyle = '#0F172A';
    ctx.fillText(e.evidenceCode, 80, y + 31);
    ctx.fillText(e.transactionDate, 240, y + 31);
    const caseNo = caseMap.get(e.caseId)?.caseNumber || '-';
    ctx.fillText(caseNo.slice(0, 14), 390, y + 31);
    const label = `${e.auctionCategory} · ${e.counterpartyName || e.description}`.slice(0, 22);
    ctx.fillText(label, 600, y + 31);
    ctx.fillText(formatKRW(e.totalAmount), 930, y + 31);
    ctx.fillStyle = '#1B6B50';
    ctx.font = 'bold 20px "Noto Sans KR", sans-serif';
    ctx.fillText(`p.${targetPage}`, 1108, y + 31);
    ctx.font = '20px "Noto Sans KR", sans-serif';

    ctx.strokeStyle = '#E5E7EB';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(64, y + 46);
    ctx.lineTo(W - 64, y + 46);
    ctx.stroke();
    y += 46;
  });

  return canvas;
}

function drawEvidenceHeaderCanvas(params: {
  entry: LedgerEntry;
  caseInfo?: AuctionCase;
  pageNumber: number;
  totalPages: number;
}): HTMLCanvasElement {
  const { entry, caseInfo, pageNumber, totalPages } = params;
  const W = 1240;
  const H = 250;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, W, H);

  ctx.fillStyle = '#14212B';
  ctx.fillRect(56, 36, W - 112, 66);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 30px "Noto Sans KR", sans-serif';
  ctx.fillText(`${entry.evidenceCode}  |  ${entry.auctionCategory}`, 84, 80);
  ctx.font = '22px "Noto Sans KR", sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(`Page ${pageNumber} / ${totalPages}`, W - 84, 78);

  ctx.textAlign = 'left';
  ctx.fillStyle = '#F7F6F2';
  ctx.fillRect(56, 102, W - 112, 126);
  ctx.strokeStyle = '#D6D3CD';
  ctx.lineWidth = 2;
  ctx.strokeRect(56, 102, W - 112, 126);

  ctx.fillStyle = '#1E293B';
  ctx.font = '22px "Noto Sans KR", sans-serif';
  ctx.fillText(
    `거래일자: ${entry.transactionDate}    |    물건번호: ${caseInfo?.caseNumber || '-'} (${caseInfo?.title || '-'})`,
    84,
    140
  );
  ctx.fillText(
    `거래처: ${entry.counterpartyName || '-'}${entry.counterpartyBizNo ? ` (${entry.counterpartyBizNo})` : ''}    |    증빙유형: ${EVIDENCE_TYPE_LABELS[entry.evidenceType]}`,
    84,
    176
  );
  ctx.font = 'bold 23px "Noto Sans KR", sans-serif';
  ctx.fillStyle = '#1B6B50';
  ctx.fillText(
    `합계: ${formatKRW(entry.totalAmount)}  (공급가 ${formatKRW(entry.supplyAmount)} / 부가세 ${formatKRW(entry.vatAmount)})  ${entry.isVatDeductible ? '[부가세 공제]' : '[불공제/면세]'}`,
    84,
    212
  );

  return canvas;
}

function drawNoImageNoticeCanvas(entry: LedgerEntry): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = 1120;
  canvas.height = 420;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#FAF9F6';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = '#CBD5E1';
  ctx.setLineDash([12, 8]);
  ctx.lineWidth = 3;
  ctx.strokeRect(20, 20, canvas.width - 40, canvas.height - 40);
  ctx.setLineDash([]);
  ctx.fillStyle = '#475569';
  ctx.textAlign = 'center';
  ctx.font = 'bold 30px "Noto Sans KR", sans-serif';
  ctx.fillText('첨부된 증빙 이미지가 없습니다 (수기 기장 항목)', 560, 180);
  ctx.font = '22px "Noto Sans KR", sans-serif';
  ctx.fillText(`적요: ${entry.description || '-'} / 메모: ${entry.memo || '없음'}`, 560, 236);
  return canvas;
}

export async function generateEvidencePdf(params: {
  entries: LedgerEntry[];
  allEntries?: LedgerEntry[];
  cases: AuctionCase[];
  blobsByDocId: Record<string, DocumentBlob>;
  profile: UserProfile | null;
  periodStart: string;
  periodEnd: string;
  bookkeepingMode?: BookkeepingModeChoice;
}): Promise<{ blob: Blob; filename: string }> {
  const {
    entries,
    allEntries,
    cases,
    blobsByDocId,
    profile,
    periodStart,
    periodEnd,
    bookkeepingMode = 'auto',
  } = params;
  if (typeof document !== 'undefined' && document.fonts) {
    await document.fonts.ready;
  }
  const { PDFDocument } = await import('pdf-lib');

  const caseMap = new Map(cases.map((c) => [c.id, c]));
  const sorted = [...entries].sort((a, b) => {
    const d = a.transactionDate.localeCompare(b.transactionDate);
    return d !== 0 ? d : a.evidenceCode.localeCompare(b.evidenceCode);
  });

  const selfSummary = buildSelfFilingSummary(sorted, cases, allEntries ?? sorted, profile);
  const obligation = evaluateBookkeepingObligation(
    profile,
    selfSummary.obligationSalesAmount,
    bookkeepingMode,
    cases
  );
  const isDoubleEntry = obligation.regime === 'double_entry';

  const pdfDoc = await PDFDocument.create();
  const A4_W = 595.28;
  const A4_H = 841.89;

  // Paginate TOC (24 rows on page 1, 30 rows on subsequent TOC pages)
  const tocChunks: { start: number; items: LedgerEntry[] }[] = [];
  if (sorted.length === 0) {
    tocChunks.push({ start: 0, items: [] });
  } else {
    let cursor = 0;
    while (cursor < sorted.length) {
      const size = cursor === 0 ? 24 : 30;
      tocChunks.push({ start: cursor, items: sorted.slice(cursor, cursor + size) });
      cursor += size;
    }
  }

  const tocPageCount = tocChunks.length;
  const totalPages = tocPageCount + sorted.length;

  for (let i = 0; i < tocChunks.length; i++) {
    const tocCanvas = drawCoverAndTocCanvas({
      entries: tocChunks[i].items,
      caseMap,
      profile,
      periodStart,
      periodEnd,
      pageChunkStart: tocChunks[i].start,
      isFirstPage: i === 0,
      tocPageCount,
      isDoubleEntry,
    });
    const pngBytes = await renderCanvasToPngBytes(tocCanvas);
    const pngImg = await pdfDoc.embedPng(pngBytes);
    const page = pdfDoc.addPage([A4_W, A4_H]);
    page.drawImage(pngImg, { x: 0, y: 0, width: A4_W, height: A4_H });
  }

  // Per-entry evidence pages
  for (let i = 0; i < sorted.length; i++) {
    const entry = sorted[i];
    const page = pdfDoc.addPage([A4_W, A4_H]);
    const pageNum = tocPageCount + i + 1;

    const headerCanvas = drawEvidenceHeaderCanvas({
      entry,
      caseInfo: caseMap.get(entry.caseId),
      pageNumber: pageNum,
      totalPages,
    });
    const headerPng = await pdfDoc.embedPng(await renderCanvasToPngBytes(headerCanvas));
    const headerH = (250 / 1240) * A4_W;
    page.drawImage(headerPng, {
      x: 0,
      y: A4_H - headerH,
      width: A4_W,
      height: headerH,
    });

    const blobRecord = entry.documentId ? blobsByDocId[entry.documentId] : undefined;
    const availW = A4_W - 56;
    const availH = A4_H - headerH - 48;

    if (blobRecord?.dataUrl) {
      try {
        const res = await fetch(blobRecord.dataUrl);
        const bytes = new Uint8Array(await res.arrayBuffer());
        const embedded = blobRecord.dataUrl.startsWith('data:image/png')
          ? await pdfDoc.embedPng(bytes)
          : await pdfDoc.embedJpg(bytes);
        const scale = Math.min(availW / embedded.width, availH / embedded.height, 1);
        const drawW = embedded.width * scale;
        const drawH = embedded.height * scale;
        page.drawImage(embedded, {
          x: (A4_W - drawW) / 2,
          y: A4_H - headerH - 18 - drawH,
          width: drawW,
          height: drawH,
        });
      } catch {
        const fallbackCanvas = drawNoImageNoticeCanvas(entry);
        const fallbackImg = await pdfDoc.embedPng(await renderCanvasToPngBytes(fallbackCanvas));
        const drawH = (420 / 1120) * availW;
        page.drawImage(fallbackImg, { x: 28, y: A4_H - headerH - 36 - drawH, width: availW, height: drawH });
      }
    } else {
      const noImgCanvas = drawNoImageNoticeCanvas(entry);
      const noImg = await pdfDoc.embedPng(await renderCanvasToPngBytes(noImgCanvas));
      const drawH = (420 / 1120) * availW;
      page.drawImage(noImg, { x: 28, y: A4_H - headerH - 36 - drawH, width: availW, height: drawH });
    }
  }

  const pdfBytes = await pdfDoc.save();
  const blob = new Blob([pdfBytes.slice().buffer], { type: 'application/pdf' });
  const filename = `부동산장부_증빙합본_${periodStart}_${periodEnd}.pdf`;
  return { blob, filename };
}

export async function generateFullTaxPackage(params: {
  entries: LedgerEntry[];
  allEntries?: LedgerEntry[];
  cases: AuctionCase[];
  blobsByDocId: Record<string, DocumentBlob>;
  profile: UserProfile | null;
  periodStart: string;
  periodEnd: string;
  bookkeepingMode?: BookkeepingModeChoice;
}): Promise<ExportPackageResult> {
  const excel = await generateSimplifiedLedgerExcel(params);
  const pdf = await generateEvidencePdf(params);
  const JSZip = (await import('jszip')).default;

  const zip = new JSZip();
  zip.file(excel.filename, excel.blob);
  zip.file(pdf.filename, pdf.blob);

  // Also bundle the untouched official 2025/2026 NTS statutory PDF forms automatically
  try {
    const allEntries = params.allEntries ?? params.entries;
    const cfg = normalizeAccountingConfig(params.profile?.accountingConfig);
    const selfSummary = buildSelfFilingSummary(params.entries, params.cases, allEntries, params.profile);
    const obligation = evaluateBookkeepingObligation(
      params.profile,
      selfSummary.obligationSalesAmount,
      params.bookkeepingMode ?? 'auto',
      params.cases
    );
    const doubleEntry = buildDoubleEntryPackage(params.entries, params.cases, allEntries, cfg);
    const ntsForms = buildNtsTaxAdjustmentForms({
      selfSummary,
      doubleEntry,
      profile: params.profile,
      cases: params.cases,
      entries: params.entries,
      accountingConfig: cfg,
    });
    const supplementalForms = buildStatutorySupplementalForms({
      entries: params.entries,
      allEntries,
      cases: params.cases,
      selfSummary,
      doubleEntry,
      ntsForms,
    });
    const filler = await import('./ntsOfficialPdfFiller');
    const officialPkg = await filler.generateOfficialNtsPackagePdfBytes({
      profile: params.profile,
      periodStart: params.periodStart,
      periodEnd: params.periodEnd,
      obligation,
      selfSummary,
      doubleEntry,
      ntsForms,
      supplementalForms,
    });
    zip.file(officialPkg.filename, officialPkg.bytes);
  } catch (err) {
    console.warn('Could not attach official NTS PDF package into ZIP:', err);
  }

  const zipBlob = await zip.generateAsync({ type: 'blob' });
  const zipFilename = `부동산장부_세무신고패키지_${params.periodStart}_${params.periodEnd}.zip`;

  return {
    excelBlob: excel.blob,
    excelFilename: excel.filename,
    pdfBlob: pdf.blob,
    pdfFilename: pdf.filename,
    zipBlob,
    zipFilename,
    totals: excel.totals,
  };
}

export function triggerBrowserDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
