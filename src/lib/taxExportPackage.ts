import ExcelJS from 'exceljs';
import JSZip from 'jszip';
import { PDFDocument } from 'pdf-lib';
import type { AuctionCase, DocumentBlob, LedgerEntry, UserProfile } from '../types/domain';
import {
  ASSET_TYPE_LABELS,
  BUSINESS_TYPE_LABELS,
  EVIDENCE_TYPE_LABELS,
  EXPENDITURE_NATURE_LABELS,
  formatKRW,
  PAYMENT_METHOD_LABELS,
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
  cases: AuctionCase[];
  profile: UserProfile | null;
  periodStart: string;
  periodEnd: string;
}): Promise<{ blob: Blob; filename: string; totals: { income: number; expense: number; fixedAsset: number } }> {
  const { entries, cases, profile, periodStart, periodEnd } = params;
  const caseMap = new Map(cases.map((c) => [c.id, c]));
  const sorted = [...entries].sort((a, b) => {
    const d = a.transactionDate.localeCompare(b.transactionDate);
    return d !== 0 ? d : a.evidenceCode.localeCompare(b.evidenceCode);
  });

  const wb = new ExcelJS.Workbook();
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
  const headerFont: Partial<ExcelJS.Font> = { bold: true, color: { argb: 'FFFFFFFF' }, size: 10 };
  const numFmt = '#,##0';

  let totalIncome = 0;
  let totalExpense = 0;
  let totalFixedAsset = 0;
  for (const e of sorted) {
    if (e.ledgerSection === 'income') totalIncome += e.totalAmount;
    else if (e.ledgerSection === 'expense') totalExpense += e.totalAmount;
    else totalFixedAsset += e.totalAmount;
  }

  // Sheet 1: 요약 및 세무사 안내
  const s1 = wb.addWorksheet('01_요약_안내');
  s1.columns = [
    { width: 22 },
    { width: 32 },
    { width: 22 },
    { width: 22 },
  ];
  s1.mergeCells('A1:D1');
  const titleCell = s1.getCell('A1');
  titleCell.value = '낙찰장부 — 세무사 전달용 간편장부 요약표';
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
  ];
  infoRows.forEach((r, idx) => {
    const row = s1.getRow(idx + 3);
    row.values = r;
    row.getCell(1).font = { bold: true };
    row.getCell(3).font = { bold: true };
    row.getCell(1).fill = subHeaderFill;
    row.getCell(3).fill = subHeaderFill;
  });

  s1.getRow(7).values = ['구분', '합계 금액 (원)', '건수', '비고'];
  s1.getRow(7).eachCell((c) => {
    c.fill = headerFill;
    c.font = headerFont;
  });

  const summaryData = [
    ['수입 (매출)', totalIncome, sorted.filter((e) => e.ledgerSection === 'income').length, '임대료·매도대금 등'],
    ['비용 (필요경비)', totalExpense, sorted.filter((e) => e.ledgerSection === 'expense').length, '당기 수선·이자·관리비 등'],
    [
      '고정자산 증감 (취득원가)',
      totalFixedAsset,
      sorted.filter((e) => e.ledgerSection === 'fixed_asset').length,
      '낙찰가·취득세·법무사·자본적지출',
    ],
  ];
  summaryData.forEach((d, idx) => {
    const row = s1.getRow(8 + idx);
    row.values = d;
    row.getCell(2).numFmt = numFmt;
  });

  s1.getCell('A13').value =
    '※ 본 장부는 증빙 인식 및 사용자 검수를 기반으로 작성된 세무 신고 보조 초안입니다. 증빙번호(EV-ID)는 함께 제공되는 증빙 합본 PDF 목차 순서와 1:1 일치합니다.';
  s1.getCell('A13').font = { italic: true, color: { argb: 'FF555555' }, size: 9 };

  // Sheet 2: 국세청 표준 간편장부 + 세무사 확장열
  const s2 = wb.addWorksheet('02_간편장부');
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
    { header: '사건번호', key: 'caseNumber', width: 18 },
    { header: '자산유형', key: 'assetType', width: 10 },
    { header: '세부카테고리', key: 'category', width: 18 },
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
      row.getCell(19).font = { color: { argb: 'FFB91C1C' }, bold: true };
    }
  }

  // Sheet 3: 사건별 취득원가 및 필요경비
  const s3 = wb.addWorksheet('03_사건별_취득원가');
  s3.columns = [
    { header: '사건번호', key: 'caseNumber', width: 20 },
    { header: '자산유형', key: 'assetType', width: 12 },
    { header: '물건명', key: 'title', width: 28 },
    { header: '기본 낙찰가', key: 'bid', width: 16 },
    { header: '취득원가·자본적지출(기장)', key: 'cap', width: 22 },
    { header: '당기비용(기장)', key: 'exp', width: 16 },
    { header: '수입(기장)', key: 'inc', width: 16 },
    { header: '건수', key: 'cnt', width: 10 },
  ];
  s3.getRow(1).eachCell((cell) => {
    cell.fill = headerFill;
    cell.font = headerFont;
  });

  for (const c of cases) {
    const caseEntries = sorted.filter((e) => e.caseId === c.id);
    if (caseEntries.length === 0 && cases.length > 1) continue;
    const capSum = caseEntries
      .filter((e) => e.ledgerSection === 'fixed_asset')
      .reduce((acc, e) => acc + e.totalAmount, 0);
    const expSum = caseEntries
      .filter((e) => e.ledgerSection === 'expense')
      .reduce((acc, e) => acc + e.totalAmount, 0);
    const incSum = caseEntries
      .filter((e) => e.ledgerSection === 'income')
      .reduce((acc, e) => acc + e.totalAmount, 0);
    const row = s3.addRow({
      caseNumber: c.caseNumber,
      assetType: ASSET_TYPE_LABELS[c.assetType],
      title: c.title,
      bid: c.winningBidAmount,
      cap: capSum,
      exp: expSum,
      inc: incSum,
      cnt: caseEntries.length,
    });
    for (const colIdx of [4, 5, 6, 7]) row.getCell(colIdx).numFmt = numFmt;
  }

  // Sheet 4: 세무사 확인 요청 (경고/미첨부/미검수)
  const s4 = wb.addWorksheet('04_세무사_확인요청');
  s4.columns = [
    { header: '증빙번호', key: 'evidenceCode', width: 14 },
    { header: '날짜', key: 'date', width: 12 },
    { header: '사건번호', key: 'caseNumber', width: 18 },
    { header: '항목', key: 'category', width: 18 },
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
  const filename = `낙찰장부_간편장부_${periodStart}_${periodEnd}.xlsx`;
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
}): HTMLCanvasElement {
  const { entries, caseMap, profile, periodStart, periodEnd, pageChunkStart, isFirstPage, tocPageCount } =
    params;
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
    ctx.font = 'bold 42px "Noto Sans KR", sans-serif';
    ctx.fillText('낙찰장부 — 세무사 전달용 증빙 합본', 100, y + 66);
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
    ctx.fillText('증빙 목차 (엑셀 간편장부 증빙번호 EV-ID와 1:1 순서 일치)', 64, y);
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
  ctx.fillText('사건번호', 390, y + 32);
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
    `거래일자: ${entry.transactionDate}    |    사건번호: ${caseInfo?.caseNumber || '-'} (${caseInfo?.title || '-'})`,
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
  cases: AuctionCase[];
  blobsByDocId: Record<string, DocumentBlob>;
  profile: UserProfile | null;
  periodStart: string;
  periodEnd: string;
}): Promise<{ blob: Blob; filename: string }> {
  const { entries, cases, blobsByDocId, profile, periodStart, periodEnd } = params;
  const caseMap = new Map(cases.map((c) => [c.id, c]));
  const sorted = [...entries].sort((a, b) => {
    const d = a.transactionDate.localeCompare(b.transactionDate);
    return d !== 0 ? d : a.evidenceCode.localeCompare(b.evidenceCode);
  });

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
  cases: AuctionCase[];
  blobsByDocId: Record<string, DocumentBlob>;
  profile: UserProfile | null;
  periodStart: string;
  periodEnd: string;
}): Promise<ExportPackageResult> {
  const excel = await generateSimplifiedLedgerExcel(params);
  const pdf = await generateEvidencePdf(params);

  const zip = new JSZip();
  zip.file(excel.filename, excel.blob);
  zip.file(pdf.filename, pdf.blob);
  const zipBlob = await zip.generateAsync({ type: 'blob' });
  const zipFilename = `낙찰장부_세무사전달패키지_${params.periodStart}_${params.periodEnd}.zip`;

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
