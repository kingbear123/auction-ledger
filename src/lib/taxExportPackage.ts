import type ExcelJS from 'exceljs';
import type { AuctionCase, DocumentBlob, LedgerEntry, UserProfile } from '../types/domain';
import {
  ASSET_TYPE_LABELS,
  buildDoubleEntryPackage,
  buildNtsTaxAdjustmentForms,
  buildSelfFilingSummary,
  BUSINESS_TYPE_LABELS,
  evaluateBookkeepingObligation,
  EVIDENCE_TYPE_LABELS,
  EXPENDITURE_NATURE_LABELS,
  formatKRW,
  getCaseSaleType,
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
  wb.creator = '낙찰장부';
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
  const doubleEntry = isDoubleEntry
    ? buildDoubleEntryPackage(sorted, cases, allEntries ?? sorted, profile?.accountingConfig)
    : null;
  const ntsForms =
    isDoubleEntry && doubleEntry
      ? buildNtsTaxAdjustmentForms({
          selfSummary,
          doubleEntry,
          profile,
          cases,
          entries: sorted,
          accountingConfig: profile?.accountingConfig,
        })
      : null;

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
    ? '낙찰장부 — 복식부기 국세청 표준 세무신고 요약표'
    : '낙찰장부 — 간편장부 세무신고 요약표';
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

  // If Double-Entry regime: add official Double-Entry Journal + Financial Statements + Tax Adjustment Forms
  if (isDoubleEntry && doubleEntry && ntsForms) {
    const sDeJournal = wb.addWorksheet('02_복식부기_분개장');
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

    // Sheet 3: 국세청 표준손익계산서 · 표준재무상태표(기초/증감/기말) · 합계잔액시산표
    const sFs = wb.addWorksheet('03_표준재무제표_시산표');
    sFs.columns = [
      { width: 18 },
      { width: 12 },
      { width: 12 },
      { width: 28 },
      { width: 18 },
      { width: 18 },
      { width: 18 },
    ];

    sFs.mergeCells('A1:G1');
    sFs.getCell('A1').value = '1. 국세청 표준손익계산서 (매출원가 명세 포함 · 홈택스 직접신고용)';
    sFs.getCell('A1').fill = headerFill;
    sFs.getCell('A1').font = headerFont;
    sFs.getRow(1).height = 24;

    let rIdx = 2;
    sFs.getRow(rIdx).values = ['구분', '국세청코드', '계정코드', '표준 계정과목', '금액 (원)', '', ''];
    sFs.getRow(rIdx).eachCell((c) => {
      c.fill = subHeaderFill;
      c.font = { bold: true };
    });
    rIdx++;

    for (const line of doubleEntry.incomeStatement.lines) {
      const row = sFs.getRow(rIdx++);
      row.values = [line.section, line.ntsCode, line.accountCode, line.accountName, line.amount];
      row.getCell(5).numFmt = numFmt;
    }

    const cogsSch = doubleEntry.incomeStatement.cogsSchedule;
    const isTotals: [string, string, string, number][] = [
      ['[합계]', '01~04', 'Ⅰ. 매출액 합계', doubleEntry.incomeStatement.totalRevenue],
      ['[명세]', '10-1', '  (+) 기초 판매용부동산 재고액', cogsSch.openingInventory],
      ['[명세]', '10-2', '  (+) 당기 판매용부동산 매입·취득원가', cogsSch.currentInventoryAcquisitions],
      ['[명세]', '10-3', '  (-) 기말 판매용부동산 재고액', cogsSch.endingInventory],
      ['[합계]', '10', 'Ⅱ. 매출원가 합계 (기초+당기매입-기말)', doubleEntry.incomeStatement.totalCogs],
      ['[손익]', '20', 'Ⅲ. 매출총이익 (Ⅰ - Ⅱ)', doubleEntry.incomeStatement.grossProfit],
      ['[합계]', '30~59', 'Ⅳ. 판매비와관리비 합계', doubleEntry.incomeStatement.totalOperatingExpense],
      ['[손익]', '60', 'Ⅴ. 영업이익 (Ⅲ - Ⅳ)', doubleEntry.incomeStatement.operatingProfit],
      ['[합계]', '61~69', 'Ⅵ. 영업외수익 합계', doubleEntry.incomeStatement.totalNonOperatingIncome],
      ['[합계]', '71~79', 'Ⅶ. 영업외비용 합계', doubleEntry.incomeStatement.totalNonOperatingExpense],
      ['[최종]', '99', 'Ⅷ. 당기순이익 (별지 제47호 기초)', doubleEntry.incomeStatement.netIncome],
    ];
    for (const [tag, ntsCode, label, val] of isTotals) {
      const row = sFs.getRow(rIdx++);
      row.values = [tag, ntsCode, '', label, val];
      if (tag !== '[명세]') row.font = { bold: true };
      row.getCell(5).numFmt = numFmt;
      if (tag === '[최종]') {
        row.eachCell((c) => {
          c.fill = accentFill;
        });
      }
    }

    rIdx += 1;
    sFs.mergeCells(`A${rIdx}:G${rIdx}`);
    sFs.getCell(`A${rIdx}`).value = '2. 국세청 표준재무상태표 (기초잔액 + 당기증감 = 기말잔액 · 대차일치 검증)';
    sFs.getCell(`A${rIdx}`).fill = headerFill;
    sFs.getCell(`A${rIdx}`).font = headerFont;
    rIdx++;
    sFs.getRow(rIdx).values = ['구분', '국세청코드', '계정코드', '표준 계정과목', '기초잔액 (원)', '당기증감 (원)', '기말잔액 (원)'];
    sFs.getRow(rIdx).eachCell((c) => {
      c.fill = subHeaderFill;
      c.font = { bold: true };
    });
    rIdx++;
    for (const line of doubleEntry.balanceSheet.lines) {
      const row = sFs.getRow(rIdx++);
      row.values = [
        line.section,
        line.ntsCode,
        line.accountCode,
        line.accountName,
        line.openingAmount,
        line.amount,
        line.endingAmount,
      ];
      for (const c of [5, 6, 7]) row.getCell(c).numFmt = numFmt;
    }
    const bsAssetsRow = sFs.getRow(rIdx++);
    bsAssetsRow.values = [
      '[합계]',
      '090',
      '',
      '자산총계',
      doubleEntry.balanceSheet.totalOpeningAssets,
      doubleEntry.balanceSheet.totalAssetsDelta,
      doubleEntry.balanceSheet.totalEndingAssets,
    ];
    bsAssetsRow.font = { bold: true };
    for (const c of [5, 6, 7]) bsAssetsRow.getCell(c).numFmt = numFmt;

    const bsLiabRow = sFs.getRow(rIdx++);
    bsLiabRow.values = [
      '[합계]',
      '130',
      '',
      '부채총계',
      doubleEntry.balanceSheet.totalOpeningLiabilities,
      doubleEntry.balanceSheet.totalLiabilitiesDelta,
      doubleEntry.balanceSheet.totalEndingLiabilities,
    ];
    bsLiabRow.font = { bold: true };
    for (const c of [5, 6, 7]) bsLiabRow.getCell(c).numFmt = numFmt;

    const bsEqRow = sFs.getRow(rIdx++);
    bsEqRow.values = [
      '[합계]',
      '150',
      '',
      '자본총계',
      doubleEntry.balanceSheet.totalOpeningEquity,
      doubleEntry.balanceSheet.totalEquityDelta,
      doubleEntry.balanceSheet.totalEndingEquity,
    ];
    bsEqRow.font = { bold: true };
    for (const c of [5, 6, 7]) bsEqRow.getCell(c).numFmt = numFmt;

    const bsLiabEqRow = sFs.getRow(rIdx++);
    bsLiabEqRow.values = [
      '[검증]',
      doubleEntry.balanceSheet.isEndingBsBalanced ? '일치' : '확인',
      '',
      '부채와 자본총계 (자산총계와 일치)',
      doubleEntry.balanceSheet.totalOpeningLiabilities + doubleEntry.balanceSheet.totalOpeningEquity,
      doubleEntry.balanceSheet.totalLiabilitiesDelta + doubleEntry.balanceSheet.totalEquityDelta,
      doubleEntry.balanceSheet.totalEndingLiabilities + doubleEntry.balanceSheet.totalEndingEquity,
    ];
    bsLiabEqRow.font = { bold: true };
    bsLiabEqRow.eachCell((c) => {
      c.fill = accentFill;
    });
    for (const c of [5, 6, 7]) bsLiabEqRow.getCell(c).numFmt = numFmt;

    rIdx += 1;
    sFs.mergeCells(`A${rIdx}:G${rIdx}`);
    sFs.getCell(`A${rIdx}`).value = '3. 합계잔액시산표 (계정별 차변·대변 합계 및 잔액)';
    sFs.getCell(`A${rIdx}`).fill = headerFill;
    sFs.getCell(`A${rIdx}`).font = headerFont;
    rIdx++;
    sFs.getRow(rIdx).values = ['분류', '계정코드', '계정과목', '차변합계', '대변합계', '차변잔액', '대변잔액'];
    sFs.getRow(rIdx).eachCell((c) => {
      c.fill = subHeaderFill;
      c.font = { bold: true };
    });
    rIdx++;
    let tbDebitBalSum = 0;
    let tbCreditBalSum = 0;
    for (const tb of doubleEntry.trialBalance) {
      tbDebitBalSum += tb.debitBalance;
      tbCreditBalSum += tb.creditBalance;
      const row = sFs.getRow(rIdx++);
      row.values = [
        tb.accountClass,
        tb.accountCode,
        tb.accountName,
        tb.debitTotal,
        tb.creditTotal,
        tb.debitBalance,
        tb.creditBalance,
      ];
      for (const c of [4, 5, 6, 7]) row.getCell(c).numFmt = numFmt;
    }
    const tbTotRow = sFs.getRow(rIdx++);
    tbTotRow.values = [
      '[합계]',
      '',
      '합계잔액시산표 총계',
      doubleEntry.totalDebit,
      doubleEntry.totalCredit,
      tbDebitBalSum,
      tbCreditBalSum,
    ];
    tbTotRow.font = { bold: true };
    tbTotRow.eachCell((c) => {
      c.fill = accentFill;
    });
    for (const c of [4, 5, 6, 7]) tbTotRow.getCell(c).numFmt = numFmt;

    // Sheet 4: 세무조정계산서 (별지 제47호 · 별지 제52호 · 자기/외부조정 · 소득세법 제64조 비교과세)
    const sAdj = wb.addWorksheet('04_세무조정_47호_52호');
    sAdj.columns = [
      { width: 22 },
      { width: 32 },
      { width: 18 },
      { width: 16 },
      { width: 36 },
    ];
    sAdj.mergeCells('A1:E1');
    sAdj.getCell('A1').value = `1. 조정유형 판정 — ${ntsForms.regimeAssessment.badgeLabel}`;
    sAdj.getCell('A1').fill = headerFill;
    sAdj.getCell('A1').font = headerFont;
    sAdj.getRow(1).height = 24;

    let ar = 2;
    sAdj.getRow(ar++).values = ['업종·기준', ntsForms.regimeAssessment.industryGroupLabel, '기준 수입금액', ntsForms.regimeAssessment.basisRevenue, ntsForms.regimeAssessment.explanation];
    sAdj.getRow(ar - 1).getCell(4).numFmt = numFmt;

    ar += 1;
    sAdj.mergeCells(`A${ar}:E${ar}`);
    sAdj.getCell(`A${ar}`).value = '2. 소득금액조정합계표 (소득세법 시행규칙 별지 제47호서식)';
    sAdj.getCell(`A${ar}`).fill = headerFill;
    sAdj.getCell(`A${ar}`).font = headerFont;
    ar++;
    sAdj.getRow(ar).values = ['조정 구분', '과목 / 내용', '금액 (원)', '소득처분', '사유 · 비고'];
    sAdj.getRow(ar).eachCell((c) => {
      c.fill = subHeaderFill;
      c.font = { bold: true };
    });
    ar++;
    const rNet = sAdj.getRow(ar++);
    rNet.values = ['① 결산서상 당기순이익', '표준손익계산서 당기순이익', ntsForms.form47.bookNetIncome, '-', '기초 금액'];
    rNet.font = { bold: true };
    rNet.getCell(3).numFmt = numFmt;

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
    rAdjFinal.eachCell((c) => {
      c.fill = accentFill;
    });
    rAdjFinal.getCell(3).numFmt = numFmt;

    ar += 1;
    sAdj.mergeCells(`A${ar}:E${ar}`);
    sAdj.getCell(`A${ar}`).value = '3. 조정후 총수입금액 명세서 (별지 제52호서식(2) · 부가세 과세표준 대사)';
    sAdj.getCell(`A${ar}`).fill = headerFill;
    sAdj.getCell(`A${ar}`).font = headerFont;
    ar++;
    sAdj.getRow(ar).values = ['항목 구분', '내용', '금액 (원)', '검증', '비고'];
    sAdj.getRow(ar).eachCell((c) => {
      c.fill = subHeaderFill;
      c.font = { bold: true };
    });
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
      if (fr[0] === '차액 검증 결과') {
        row.font = { bold: true };
        row.eachCell((c) => {
          c.fill = accentFill;
        });
      }
    }

    ar += 1;
    sAdj.mergeCells(`A${ar}:E${ar}`);
    sAdj.getCell(`A${ar}`).value = '4. 부동산매매사업자 비교과세 참고 계산표 (소득세법 제64조)';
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
      if (r64[0] === '예상 산출세액 (Max)') {
        row.font = { bold: true };
        row.eachCell((c) => {
          c.fill = accentFill;
        });
      }
    }
  }

  // Transaction Ledger Sheet (국세청 표준 간편장부 + 원장)
  const s2 = wb.addWorksheet(isDoubleEntry ? '05_거래원장_간편장부' : '02_간편장부');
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
  const s3 = wb.addWorksheet(isDoubleEntry ? '06_물건별_취득원가_양도' : '03_물건별_취득원가_양도');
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
  const sSelf = wb.addWorksheet(isDoubleEntry ? '07_홈택스_부가세_종소세' : '04_홈택스_직접신고요약');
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
  const s4 = wb.addWorksheet(isDoubleEntry ? '08_세무검토_확인요청' : '05_세무검토_확인요청');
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
  const filename = `낙찰장부_${regimePrefix}_${periodStart}_${periodEnd}.xlsx`;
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
      isDoubleEntry ? '낙찰장부 — 복식부기 세무증빙 합본' : '낙찰장부 — 간편장부 세무증빙 합본',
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
  const filename = `낙찰장부_증빙합본_${periodStart}_${periodEnd}.pdf`;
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
  const zipBlob = await zip.generateAsync({ type: 'blob' });
  const zipFilename = `낙찰장부_세무신고패키지_${params.periodStart}_${params.periodEnd}.zip`;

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
