import { PDFDocument, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import type { UserProfile } from '../types/domain';
import {
  calculateProgressiveIncomeTax,
  type BookkeepingObligationAssessment,
  type DoubleEntryPackage,
  type NtsTaxAdjustmentFormsPackage,
  type SelfFilingSummary,
  type StatutorySupplementalFormsPackage,
} from './taxBookkeepingEngine';
import {
  FORM_40_6_CODE_BOXES,
  FORM_40_7_CODE_BOXES,
  FORM_40_8_P3_CODE_BOXES,
  type PdfCellBox,
} from './ntsFormCoordinates';

export type OfficialNtsFormId =
  | 'form_40_1'
  | 'form_40_6'
  | 'form_40_7'
  | 'form_40_8'
  | 'form_47'
  | 'form_52'
  | 'form_16'
  | 'form_40_5'
  | 'form_74';

export interface OfficialNtsFormMeta {
  id: OfficialNtsFormId;
  templateFile: string;
  officialNumber: string;
  title: string;
  revisionLabel: string;
  downloadFilenameSuffix: string;
}

export const OFFICIAL_NTS_FORMS: OfficialNtsFormMeta[] = [
  {
    id: 'form_40_1',
    templateFile: 'form_40_1.pdf',
    officialNumber: '별지 제40호서식(1)',
    title: '종합소득세 과세표준확정신고서',
    revisionLabel: '2026.3.20. 개정 원본 (핵심 5쪽)',
    downloadFilenameSuffix: '별지40호1_종합소득세확정신고서',
  },
  {
    id: 'form_40_6',
    templateFile: 'form_40_6.pdf',
    officialNumber: '별지 제40호의6서식',
    title: '표준재무상태표',
    revisionLabel: '소득세법 시행규칙 원본 (2쪽)',
    downloadFilenameSuffix: '별지40호의6_표준재무상태표',
  },
  {
    id: 'form_40_7',
    templateFile: 'form_40_7.pdf',
    officialNumber: '별지 제40호의7서식',
    title: '표준손익계산서',
    revisionLabel: '2025.3.21. 개정 원본 (2쪽)',
    downloadFilenameSuffix: '별지40호의7_표준손익계산서',
  },
  {
    id: 'form_40_8',
    templateFile: 'form_40_8.pdf',
    officialNumber: '별지 제40호의8서식 (제3쪽)',
    title: '3. 분양원가 명세서',
    revisionLabel: '2025.3.21. 개정 원본 (제3쪽)',
    downloadFilenameSuffix: '별지40호의8_분양원가명세서',
  },
  {
    id: 'form_47',
    templateFile: 'form_47.pdf',
    officialNumber: '별지 제47호서식',
    title: '소득금액조정합계표',
    revisionLabel: '소득세법 시행규칙 원본 (1쪽)',
    downloadFilenameSuffix: '별지47호_소득금액조정합계표',
  },
  {
    id: 'form_52',
    templateFile: 'form_52.pdf',
    officialNumber: '별지 제52호서식(2)',
    title: '조정후 총수입금액명세서',
    revisionLabel: '소득세법 시행규칙 원본 (2쪽)',
    downloadFilenameSuffix: '별지52호2_조정후총수입금액명세서',
  },
  {
    id: 'form_16',
    templateFile: 'form_16.pdf',
    officialNumber: '별지 제16호서식 + 부표 1',
    title: '토지등 매매차익 예정신고서',
    revisionLabel: '2025.3.21. 개정 원본 (5쪽)',
    downloadFilenameSuffix: '별지16호_토지등매매차익예정신고서',
  },
  {
    id: 'form_40_5',
    templateFile: 'form_40_5.pdf',
    officialNumber: '별지 제40호의5서식',
    title: '영수증수취명세서 (1)·(2)',
    revisionLabel: '소득세법 시행규칙 원본 (3쪽)',
    downloadFilenameSuffix: '별지40호의5_영수증수취명세서',
  },
  {
    id: 'form_74',
    templateFile: 'form_74.pdf',
    officialNumber: '별지 제74호서식 + 부표',
    title: '간편장부소득금액계산서',
    revisionLabel: '2025.3.21. 개정 원본 (4쪽)',
    downloadFilenameSuffix: '별지74호_간편장부소득금액계산서',
  },
];

export type BinaryAssetLoader = (publicRelativePath: string) => Promise<Uint8Array>;

export interface OfficialNtsFillContext {
  profile: UserProfile | null;
  periodStart: string;
  periodEnd: string;
  obligation: BookkeepingObligationAssessment;
  selfSummary: SelfFilingSummary;
  doubleEntry: DoubleEntryPackage;
  ntsForms: NtsTaxAdjustmentFormsPackage;
  supplementalForms: StatutorySupplementalFormsPackage;
  assetLoader?: BinaryAssetLoader;
}

const INK_COLOR = rgb(0.05, 0.08, 0.22); // Deep navy-black ink for clear distinction over printed form lines
const WHITE = rgb(1, 1, 1);

const assetCache = new Map<string, Uint8Array>();

async function defaultBrowserAssetLoader(publicRelativePath: string): Promise<Uint8Array> {
  const normalized = publicRelativePath.startsWith('/') ? publicRelativePath : `/${publicRelativePath}`;
  const cached = assetCache.get(normalized);
  if (cached) return cached;
  const resp = await fetch(normalized);
  if (!resp.ok) {
    throw new Error(`공식 서식 리소스 로드 실패 (${normalized}: HTTP ${resp.status})`);
  }
  const bytes = new Uint8Array(await resp.arrayBuffer());
  assetCache.set(normalized, bytes);
  return bytes;
}

function fmtAmount(val: number): string {
  const n = Number.isFinite(val) ? Math.round(val) : 0;
  return n.toLocaleString('ko-KR');
}

function fmtPeriodDot(iso: string): string {
  if (!iso || iso.length < 10) return iso || '';
  return iso.slice(0, 10).replace(/-/g, '.');
}

function splitBizDigits(bizRegNo: string): string[] {
  const digits = (bizRegNo || '').replace(/\D/g, '').slice(0, 10);
  return digits.split('');
}

interface DrawBoxOpts {
  align?: 'left' | 'center' | 'right';
  fontSize?: number;
  minFontSize?: number;
  paddingX?: number;
  mask?: boolean;
  maskInset?: number;
  bold?: boolean;
}

function drawInBox(
  page: PDFPage,
  text: string,
  box: Omit<PdfCellBox, 'page'>,
  fonts: { regular: PDFFont; bold: PDFFont },
  opts: DrawBoxOpts = {}
) {
  const clean = (text ?? '').trim();
  if (!clean) return;

  const font = opts.bold ? fonts.bold : fonts.regular;
  const boxW = Math.max(4, box.x1 - box.x0);
  const boxH = Math.max(4, box.yTop - box.yBottom);
  const padX = opts.paddingX ?? 3;
  const maxW = Math.max(4, boxW - padX * 2);

  // Optional clean white inner mask (preserves outer black borders, clears pre-printed ": : :" or ". . .")
  if (opts.mask) {
    const inset = opts.maskInset ?? 1.6;
    if (boxW > inset * 2 && boxH > inset * 2) {
      page.drawRectangle({
        x: box.x0 + inset,
        y: box.yBottom + inset,
        width: boxW - inset * 2,
        height: boxH - inset * 2,
        color: WHITE,
      });
    }
  }

  let size = opts.fontSize ?? Math.min(9.2, Math.max(6.5, boxH * 0.52));
  const minSize = opts.minFontSize ?? 5.5;
  let width = font.widthOfTextAtSize(clean, size);
  while (width > maxW && size > minSize) {
    size = Math.max(minSize, size - 0.35);
    width = font.widthOfTextAtSize(clean, size);
  }

  // If still wider than cell at minSize, truncate cleanly with ellipsis
  let finalText = clean;
  if (width > maxW && finalText.length > 2) {
    while (finalText.length > 1 && font.widthOfTextAtSize(`${finalText}…`, size) > maxW) {
      finalText = finalText.slice(0, -1);
    }
    finalText = `${finalText}…`;
    width = font.widthOfTextAtSize(finalText, size);
  }

  let x = box.x0 + padX;
  if (opts.align === 'right') {
    x = box.x1 - padX - width;
  } else if (opts.align === 'center') {
    x = box.x0 + (boxW - width) / 2;
  }

  // Baseline centered vertically inside box
  const y = box.yBottom + (boxH - size) / 2 + size * 0.14;

  page.drawText(finalText, {
    x,
    y,
    size,
    font,
    color: INK_COLOR,
  });
}

function drawAmountInBox(
  page: PDFPage,
  amount: number,
  box: Omit<PdfCellBox, 'page'>,
  fonts: { regular: PDFFont; bold: PDFFont },
  opts?: { mask?: boolean; bold?: boolean; fontSize?: number; minFontSize?: number; paddingX?: number; showZero?: boolean }
) {
  const rounded = Number.isFinite(amount) ? Math.round(amount) : 0;
  if (rounded === 0 && !opts?.showZero) return;
  drawInBox(page, fmtAmount(rounded), box, fonts, {
    align: 'right',
    fontSize: opts?.fontSize ?? 8.5,
    minFontSize: opts?.minFontSize ?? 5.8,
    paddingX: opts?.paddingX ?? 3.5,
    mask: opts?.mask ?? true,
    maskInset: 1.5,
    bold: opts?.bold ?? false,
  });
}

function drawPeriodTwoLine(
  page: PDFPage,
  periodStart: string,
  periodEnd: string,
  box: Omit<PdfCellBox, 'page'>,
  fonts: { regular: PDFFont; bold: PDFFont }
) {
  const boxW = box.x1 - box.x0;
  const boxH = box.yTop - box.yBottom;
  const inset = 1.6;
  page.drawRectangle({
    x: box.x0 + inset,
    y: box.yBottom + inset,
    width: Math.max(2, boxW - inset * 2),
    height: Math.max(2, boxH - inset * 2),
    color: WHITE,
  });
  const midY = box.yBottom + boxH / 2;
  drawInBox(
    page,
    `${fmtPeriodDot(periodStart)} 부터`,
    { x0: box.x0, x1: box.x1, yBottom: midY, yTop: box.yTop },
    fonts,
    { align: 'center', fontSize: 7.8, paddingX: 2 }
  );
  drawInBox(
    page,
    `${fmtPeriodDot(periodEnd)} 까지`,
    { x0: box.x0, x1: box.x1, yBottom: box.yBottom, yTop: midY },
    fonts,
    { align: 'center', fontSize: 7.8, paddingX: 2 }
  );
}

function drawBizDigitsInBoxes(
  page: PDFPage,
  bizRegNo: string,
  digitBoxes: { x0: number; x1: number; yBottom: number; yTop: number }[],
  fonts: { regular: PDFFont; bold: PDFFont }
) {
  const digits = splitBizDigits(bizRegNo);
  for (let i = 0; i < Math.min(digits.length, digitBoxes.length); i++) {
    drawInBox(page, digits[i], digitBoxes[i], fonts, {
      align: 'center',
      fontSize: 8.8,
      paddingX: 0.5,
    });
  }
}

async function loadFonts(pdfDoc: PDFDocument, loader: BinaryAssetLoader): Promise<{ regular: PDFFont; bold: PDFFont }> {
  pdfDoc.registerFontkit(fontkit);
  const [regBytes, boldBytes] = await Promise.all([
    loader('/fonts/NanumSquareR.ttf'),
    loader('/fonts/NanumSquareB.ttf'),
  ]);
  const [regular, bold] = await Promise.all([
    pdfDoc.embedFont(regBytes, { subset: false }),
    pdfDoc.embedFont(boldBytes, { subset: false }),
  ]);
  return { regular, bold };
}

// ===== 1. [별지 제40호의6서식] 표준재무상태표 =====
async function fillForm40_6(ctx: OfficialNtsFillContext, loader: BinaryAssetLoader): Promise<PDFDocument> {
  const pdfDoc = await PDFDocument.load(await loader('/nts-forms/form_40_6.pdf'));
  const fonts = await loadFonts(pdfDoc, loader);
  const pages = pdfDoc.getPages();
  const p1 = pages[0];
  const p2 = pages[1];

  const companyName = ctx.profile?.businessName || '';
  const bizRegNo = ctx.profile?.bizRegNo || '';

  // Page 1 header
  drawInBox(p1, companyName, { x0: 94.39, x1: 170.79, yBottom: 741.75, yTop: 767.4 }, fonts, { align: 'center', fontSize: 8.5, bold: true });
  drawInBox(p1, bizRegNo, { x0: 239.15, x1: 343.13, yBottom: 741.75, yTop: 767.4 }, fonts, { align: 'center', fontSize: 8.5 });
  drawPeriodTwoLine(p1, ctx.periodStart, ctx.periodEnd, { x0: 416.42, x1: 520.64, yBottom: 741.75, yTop: 767.4 }, fonts);

  // Page 2 header
  drawInBox(p2, companyName, { x0: 109.98, x1: 186.26, yBottom: 740.07, yTop: 767.4 }, fonts, { align: 'center', fontSize: 8.5, bold: true });
  drawInBox(p2, bizRegNo, { x0: 254.74, x1: 358.73, yBottom: 740.07, yTop: 767.4 }, fonts, { align: 'center', fontSize: 8.5 });
  drawPeriodTwoLine(p2, ctx.periodStart, ctx.periodEnd, { x0: 432.01, x1: 536.11, yBottom: 740.07, yTop: 767.4 }, fonts);

  const bs = ctx.doubleEntry.balanceSheet;
  const cls = bs.classified;

  const codeValues = new Map<string, { val: number; bold?: boolean; showZero?: boolean }>();
  const addCode = (code: string, amount: number, bold = false, showZero = false) => {
    const prev = codeValues.get(code);
    codeValues.set(code, { val: (prev?.val || 0) + amount, bold: bold || prev?.bold, showZero: showZero || prev?.showZero });
  };

  // Assets (01~62)
  addCode('01', cls.currentAssetsTotal, true);
  addCode('02', cls.quickAssetsTotal, true);
  for (const l of cls.quickAssets) addCode(l.ntsCode, l.endingAmount);
  if (cls.inventoryAssetsTotal !== 0) {
    addCode('18', cls.inventoryAssetsTotal, true);
    for (const l of cls.inventoryAssets) addCode(l.ntsCode, l.endingAmount);
  }
  if (cls.nonCurrentAssetsTotal !== 0) {
    addCode('29', cls.nonCurrentAssetsTotal, true);
    addCode('38', cls.nonCurrentAssetsTotal, true);
    for (const l of cls.tangibleAssets) addCode(l.ntsCode, l.endingAmount);
  }
  addCode('62', bs.totalEndingAssets, true, true);

  // Liabilities & Equity (63~91)
  if (cls.currentLiabilitiesTotal !== 0) {
    addCode('63', cls.currentLiabilitiesTotal, true);
    for (const l of cls.currentLiabilities) addCode(l.ntsCode, l.endingAmount);
  }
  if (cls.nonCurrentLiabilitiesTotal !== 0) {
    addCode('73', cls.nonCurrentLiabilitiesTotal, true);
    for (const l of cls.nonCurrentLiabilities) {
      addCode(l.ntsCode, l.endingAmount);
      if (l.accountCode === '293') {
        // 74 장기차입금 내역: 77 ③ 기타(금융기관 대출)
        addCode('77', l.endingAmount);
      }
    }
  }
  addCode('87', bs.totalEndingLiabilities, true, true);

  const pureCapital = cls.equityItems
    .filter((l) => l.accountCode !== '375')
    .reduce((s, l) => s + l.endingAmount, 0);
  addCode('88', pureCapital, true, true);
  addCode('89', ctx.doubleEntry.incomeStatement.netIncome, true, true);
  addCode('90', bs.totalEndingEquity, true, true);
  addCode('91', bs.totalEndingLiabilities + bs.totalEndingEquity, true, true);

  for (const [code, entry] of codeValues.entries()) {
    const box = FORM_40_6_CODE_BOXES[code];
    if (!box) continue;
    const targetPage = pages[box.page - 1];
    drawAmountInBox(targetPage, entry.val, box, fonts, {
      mask: true,
      bold: entry.bold,
      showZero: entry.showZero,
      fontSize: 8.2,
    });
  }

  return pdfDoc;
}

// ===== 2. [별지 제40호의7서식] 표준손익계산서 (<개정 2025. 3. 21.>) =====
async function fillForm40_7(ctx: OfficialNtsFillContext, loader: BinaryAssetLoader): Promise<PDFDocument> {
  const pdfDoc = await PDFDocument.load(await loader('/nts-forms/form_40_7.pdf'));
  const fonts = await loadFonts(pdfDoc, loader);
  const pages = pdfDoc.getPages();
  const p1 = pages[0];
  const p2 = pages[1];

  const companyName = ctx.profile?.businessName || '';
  const bizRegNo = ctx.profile?.bizRegNo || '';

  // Page 1 & 2 headers
  drawInBox(p1, companyName, { x0: 109.86, x1: 186.26, yBottom: 701.23, yTop: 738.03 }, fonts, { align: 'center', fontSize: 8.5, bold: true });
  drawInBox(p1, bizRegNo, { x0: 254.62, x1: 358.73, yBottom: 701.23, yTop: 738.03 }, fonts, { align: 'center', fontSize: 8.5 });
  drawPeriodTwoLine(p1, ctx.periodStart, ctx.periodEnd, { x0: 432.01, x1: 536.11, yBottom: 701.23, yTop: 738.03 }, fonts);

  drawInBox(p2, companyName, { x0: 109.86, x1: 186.26, yBottom: 702.19, yTop: 739.11 }, fonts, { align: 'center', fontSize: 8.5, bold: true });
  drawInBox(p2, bizRegNo, { x0: 254.62, x1: 358.73, yBottom: 702.19, yTop: 739.11 }, fonts, { align: 'center', fontSize: 8.5 });
  drawPeriodTwoLine(p2, ctx.periodStart, ctx.periodEnd, { x0: 432.01, x1: 536.11, yBottom: 702.19, yTop: 739.11 }, fonts);

  const is = ctx.doubleEntry.incomeStatement;
  const codeValues = new Map<string, { val: number; bold?: boolean; showZero?: boolean }>();
  const addCode = (code: string, amount: number, bold = false, showZero = false) => {
    const prev = codeValues.get(code);
    codeValues.set(code, { val: (prev?.val || 0) + amount, bold: bold || prev?.bold, showZero: showZero || prev?.showZero });
  };

  addCode('01', is.totalRevenue, true, true);
  for (const l of is.lines.filter((x) => x.section === '매출액')) {
    addCode(l.ntsCode, l.amount);
  }
  addCode('09', is.totalCogs, true);
  if (is.totalCogs > 0 || is.cogsSchedule.currentInventoryAcquisitions > 0) {
    addCode('15', is.totalCogs, true);
    addCode('16', is.cogsSchedule.openingInventory);
    addCode('17', is.cogsSchedule.currentInventoryAcquisitions);
    addCode('18', is.cogsSchedule.endingInventory);
    if (is.cogsSchedule.otherDisposedAssetCost > 0) {
      addCode('19', is.cogsSchedule.otherDisposedAssetCost);
    }
  }
  addCode('20', is.grossProfit, true, true);
  addCode('21', is.totalOperatingExpense, true);
  for (const l of is.lines.filter((x) => x.section === '판매비와관리비')) {
    addCode(l.ntsCode, l.amount);
  }
  addCode('62', is.operatingProfit, true, true);
  addCode('63', is.totalNonOperatingIncome, true);
  for (const l of is.lines.filter((x) => x.section === '영업외수익')) {
    addCode(l.ntsCode, l.amount);
  }
  addCode('81', is.totalNonOperatingExpense, true);
  for (const l of is.lines.filter((x) => x.section === '영업외비용')) {
    addCode(l.ntsCode, l.amount);
  }
  addCode('99', is.netIncome, true, true);

  for (const [code, entry] of codeValues.entries()) {
    const box = FORM_40_7_CODE_BOXES[code];
    if (!box) continue;
    const targetPage = pages[box.page - 1];
    drawAmountInBox(targetPage, entry.val, box, fonts, {
      mask: true,
      bold: entry.bold,
      showZero: entry.showZero,
      fontSize: 8.2,
    });
  }

  return pdfDoc;
}

// ===== 3. [별지 제40호의8서식] 제3쪽: 3. 분양원가 명세서 (건설업 및 부동산매매업) =====
async function fillForm40_8(ctx: OfficialNtsFillContext, loader: BinaryAssetLoader): Promise<PDFDocument> {
  const srcDoc = await PDFDocument.load(await loader('/nts-forms/form_40_8.pdf'));
  const pdfDoc = await PDFDocument.create();
  // Extract exact untouched Page 3 (0-indexed: 2) = 3. 분양원가 명세서
  const [p3] = await pdfDoc.copyPages(srcDoc, [2]);
  pdfDoc.addPage(p3);
  const fonts = await loadFonts(pdfDoc, loader);

  const companyName = ctx.profile?.businessName || '';
  const bizRegNo = ctx.profile?.bizRegNo || '';

  drawInBox(p3, companyName, { x0: 108.54, x1: 184.94, yBottom: 716.34, yTop: 747.5 }, fonts, { align: 'center', fontSize: 8.5, bold: true });
  drawInBox(p3, bizRegNo, { x0: 253.3, x1: 357.29, yBottom: 716.34, yTop: 747.5 }, fonts, { align: 'center', fontSize: 8.5 });
  drawPeriodTwoLine(p3, ctx.periodStart, ctx.periodEnd, { x0: 430.57, x1: 534.79, yBottom: 716.34, yTop: 747.5 }, fonts);

  const pcs = ctx.doubleEntry.costStatement.parcelCostSchedule;
  const entries: [string, number, boolean?, boolean?][] = [
    ['01', pcs.materialCost, true, false],
    ['02', pcs.materialCost, false, false],
    ['03', pcs.landOpening, false, false],
    ['04', pcs.landAcquisitions, false, false],
    ['05', pcs.landEnding, false, false],
    ['11', pcs.laborCost, true, false],
    ['16', pcs.outsourcingCost, true, false],
    ['17', pcs.overheadTotal, true, false],
    ['25', pcs.overheadTaxAndDues, false, false],
    ['34', pcs.overheadCommissions, false, false],
    ['41', pcs.overheadCompensation, false, false],
    ['43', pcs.overheadOther, false, false],
    ['48', pcs.totalCurrentConstructionCost, true, true],
    ['50', pcs.openingWip, false, false],
    ['51', pcs.subtotalWip, true, true],
    ['52', pcs.endingWip, false, false],
    ['54', pcs.completedHousingCost, true, true],
  ];

  for (const [code, val, bold, showZero] of entries) {
    const box = FORM_40_8_P3_CODE_BOXES[code];
    if (!box) continue;
    drawAmountInBox(p3, val, box, fonts, {
      mask: true,
      bold,
      showZero,
      fontSize: 8.0,
    });
  }

  return pdfDoc;
}

// ===== 4. [별지 제47호서식] 소득금액조정합계표 =====
async function fillForm47(ctx: OfficialNtsFillContext, loader: BinaryAssetLoader): Promise<PDFDocument> {
  const pdfDoc = await PDFDocument.load(await loader('/nts-forms/form_47.pdf'));
  const fonts = await loadFonts(pdfDoc, loader);
  const p1 = pdfDoc.getPages()[0];

  const companyName = ctx.profile?.businessName || '';
  const bizRegNo = ctx.profile?.bizRegNo || '';

  // Header
  drawPeriodTwoLine(p1, ctx.periodStart, ctx.periodEnd, { x0: 49.7, x1: 155.1, yBottom: 670.2, yTop: 712.0 }, fonts);
  drawInBox(p1, companyName, { x0: 472.9, x1: 542.6, yBottom: 712.0, yTop: 750.4 }, fonts, { align: 'center', fontSize: 8.5, bold: true });
  drawInBox(p1, bizRegNo, { x0: 472.9, x1: 542.6, yBottom: 670.2, yTop: 712.0 }, fonts, { align: 'center', fontSize: 8.2 });

  // 19 adjustment rows (R04..R22)
  const rowYs: [number, number][] = [
    [572.3, 593.5], [550.9, 572.3], [529.6, 550.9], [508.4, 529.6], [487.0, 508.4],
    [465.7, 487.0], [444.5, 465.7], [423.1, 444.5], [401.8, 423.1], [380.6, 401.8],
    [359.2, 380.6], [337.9, 359.2], [316.7, 337.9], [295.4, 316.7], [274.0, 295.4],
    [252.8, 274.0], [231.5, 252.8], [210.1, 231.5], [188.9, 210.1],
  ];

  const { additions, deductions, totalAdditions, totalDeductions } = ctx.ntsForms.form47;
  for (let i = 0; i < Math.min(additions.length, rowYs.length); i++) {
    const [yBottom, yTop] = rowYs[i];
    drawInBox(p1, additions[i].subject, { x0: 49.7, x1: 113.7, yBottom, yTop }, fonts, { align: 'left', fontSize: 7.5, paddingX: 2.5 });
    drawAmountInBox(p1, additions[i].amount, { x0: 183.5, x1: 303.2, yBottom, yTop }, fonts, { mask: false, fontSize: 8.5 });
  }
  for (let i = 0; i < Math.min(deductions.length, rowYs.length); i++) {
    const [yBottom, yTop] = rowYs[i];
    drawInBox(p1, deductions[i].subject, { x0: 303.2, x1: 367.4, yBottom, yTop }, fonts, { align: 'left', fontSize: 7.5, paddingX: 2.5 });
    drawAmountInBox(p1, deductions[i].amount, { x0: 439.9, x1: 542.6, yBottom, yTop }, fonts, { mask: false, fontSize: 8.5 });
  }

  // ⑦ 합계 & ⑧ 합계 (R23: y=150.6..188.9)
  drawAmountInBox(p1, totalAdditions, { x0: 183.5, x1: 303.2, yBottom: 150.6, yTop: 188.9 }, fonts, { mask: false, bold: true, showZero: true, fontSize: 9.0 });
  drawAmountInBox(p1, totalDeductions, { x0: 439.9, x1: 542.6, yBottom: 150.6, yTop: 188.9 }, fonts, { mask: false, bold: true, showZero: true, fontSize: 9.0 });

  return pdfDoc;
}

// ===== 5. [별지 제52호서식(2)] 조정후 총수입금액명세서 (원본 3~4쪽) =====
async function fillForm52(ctx: OfficialNtsFillContext, loader: BinaryAssetLoader): Promise<PDFDocument> {
  const srcDoc = await PDFDocument.load(await loader('/nts-forms/form_52.pdf'));
  const pdfDoc = await PDFDocument.create();
  // Extract exact untouched Pages 3 & 4 (0-indexed: 2, 3) = 별지 제52호서식(2) 앞쪽+뒤쪽
  const [p3, p4] = await pdfDoc.copyPages(srcDoc, [2, 3]);
  pdfDoc.addPage(p3);
  pdfDoc.addPage(p4);
  const fonts = await loadFonts(pdfDoc, loader);

  const companyName = ctx.profile?.businessName || '';
  const ownerName = ctx.profile?.ownerName || '';
  const bizRegNo = ctx.profile?.bizRegNo || '';
  const f52 = ctx.ntsForms.form52;

  // Header
  drawPeriodTwoLine(p3, ctx.periodStart, ctx.periodEnd, { x0: 107.1, x1: 226.8, yBottom: 674.0, yTop: 718.9 }, fonts);
  drawInBox(p3, companyName, { x0: 317.3, x1: 408.0, yBottom: 695.5, yTop: 718.9 }, fonts, { align: 'center', fontSize: 8.5, bold: true });
  drawInBox(p3, bizRegNo, { x0: 317.3, x1: 408.0, yBottom: 674.0, yTop: 695.5 }, fonts, { align: 'center', fontSize: 8.2 });
  drawInBox(p3, ownerName, { x0: 467.9, x1: 538.0, yBottom: 674.0, yTop: 718.9 }, fonts, { align: 'center', fontSize: 8.5 });

  // 1. 업종별 수입금액명세서 — Row 01 (y=568.3..592.4) & Row 99 합계 (y=327.4..351.5)
  drawInBox(p3, '부동산업', { x0: 45.0, x1: 113.0, yBottom: 568.3, yTop: 592.4 }, fonts, { align: 'center', fontSize: 8.0 });
  drawInBox(p3, '부동산매매·임대', { x0: 113.0, x1: 181.9, yBottom: 568.3, yTop: 592.4 }, fonts, { align: 'center', fontSize: 7.5 });
  drawAmountInBox(p3, f52.ledgerGrossIncome, { x0: 266.4, x1: 333.7, yBottom: 568.3, yTop: 592.4 }, fonts, { mask: false, fontSize: 7.8, showZero: true });
  drawAmountInBox(p3, f52.ledgerGrossIncome, { x0: 333.7, x1: 400.8, yBottom: 568.3, yTop: 592.4 }, fonts, { mask: false, fontSize: 7.8, showZero: true });

  drawAmountInBox(p3, f52.ledgerGrossIncome, { x0: 266.4, x1: 333.7, yBottom: 327.4, yTop: 351.5 }, fonts, { mask: false, bold: true, fontSize: 7.8, showZero: true });
  drawAmountInBox(p3, f52.ledgerGrossIncome, { x0: 333.7, x1: 400.8, yBottom: 327.4, yTop: 351.5 }, fonts, { mask: false, bold: true, fontSize: 7.8, showZero: true });

  // 2. 부가가치세 과세표준 등과 총수입금액 차액 검토
  drawAmountInBox(p3, f52.vatTaxableSupply, { x0: 232.2, x1: 326.2, yBottom: 249.4, yTop: 276.3 }, fonts, { mask: false, showZero: true, fontSize: 8.5 });
  drawAmountInBox(p3, f52.vatTaxableSupply, { x0: 232.2, x1: 326.2, yBottom: 195.6, yTop: 222.5 }, fonts, { mask: false, showZero: true, fontSize: 8.5 });
  drawAmountInBox(p3, f52.vatExemptGoodsSupply, { x0: 232.2, x1: 326.2, yBottom: 168.7, yTop: 195.6 }, fonts, { mask: false, showZero: true, fontSize: 8.5 });
  drawAmountInBox(p3, f52.vatReportedTotal, { x0: 232.2, x1: 326.2, yBottom: 141.7, yTop: 168.7 }, fonts, { mask: false, bold: true, showZero: true, fontSize: 8.5 });

  const incTotal = f52.reconcilingItems.filter((r) => r.amount > 0).reduce((s, r) => s + r.amount, 0);
  const decTotal = f52.reconcilingItems.filter((r) => r.amount < 0).reduce((s, r) => s + Math.abs(r.amount), 0);
  if (incTotal > 0) {
    drawAmountInBox(p3, incTotal, { x0: 232.2, x1: 326.2, yBottom: 114.8, yTop: 141.7 }, fonts, { mask: false, fontSize: 8.5 });
  }
  if (decTotal > 0) {
    drawAmountInBox(p3, decTotal, { x0: 232.2, x1: 326.2, yBottom: 87.9, yTop: 114.8 }, fonts, { mask: false, fontSize: 8.5 });
  }
  drawAmountInBox(p3, f52.adjustedGrossRevenue, { x0: 232.2, x1: 326.2, yBottom: 61.0, yTop: 87.9 }, fonts, { mask: false, bold: true, showZero: true, fontSize: 8.8 });

  // Right-side adjustment detail rows (증가: y=168.7..249.4)
  const incItems = f52.reconcilingItems.filter((r) => r.amount > 0).slice(0, 3);
  incItems.forEach((item, idx) => {
    const yTop = 247.0 - idx * 24;
    const yBottom = yTop - 22;
    const shortNote = item.label.includes('영업외수익') ? '이자·환급수익 등' : item.label;
    drawInBox(p3, '영업외수익 등', { x0: 349.7, x1: 411.7, yBottom, yTop }, fonts, { align: 'left', fontSize: 7.2, paddingX: 2 });
    drawAmountInBox(p3, item.amount, { x0: 411.7, x1: 473.7, yBottom, yTop }, fonts, { mask: false, fontSize: 7.5 });
    drawInBox(p3, shortNote, { x0: 473.7, x1: 540.0, yBottom, yTop }, fonts, { align: 'left', fontSize: 7.0, paddingX: 2 });
  });

  return pdfDoc;
}

// ===== 6. [별지 제16호서식] 토지등 매매차익 예정신고서 + [부표 1] 계산명세서 =====
async function fillForm16(ctx: OfficialNtsFillContext, loader: BinaryAssetLoader): Promise<PDFDocument> {
  const srcDoc = await PDFDocument.load(await loader('/nts-forms/form_16.pdf'));
  const pdfDoc = await PDFDocument.create();
  // Pages 1..5 (신고서 앞/뒤 3쪽 + 부표 1 앞/뒤 2쪽; 추계 기준경비율 부표 2 제외)
  const copied = await pdfDoc.copyPages(srcDoc, [0, 1, 2, 3, 4]);
  copied.forEach((p) => pdfDoc.addPage(p));
  const fonts = await loadFonts(pdfDoc, loader);

  const p1 = pdfDoc.getPages()[0];
  const p4 = pdfDoc.getPages()[3];
  const companyName = ctx.profile?.businessName || '';
  const ownerName = ctx.profile?.ownerName || '';
  const bizRegNo = ctx.profile?.bizRegNo || '';
  const f16 = ctx.supplementalForms.form16;
  const firstRow = f16.rows[0];
  const soldIso = firstRow?.soldDate || ctx.periodEnd;
  const [soldY, soldM] = (soldIso || '2026-01-01').split('-');
  const today = new Date().toISOString().slice(0, 10).split('-');

  // --- Page 1: 토지등 매매차익 예정신고서 및 납부계산서 ---
  drawInBox(p1, soldY || '', { x0: 242, x1: 268, yBottom: 718, yTop: 734 }, fonts, { align: 'right', fontSize: 9.5, bold: true });
  drawInBox(p1, String(Number(soldM || 1)), { x0: 282, x1: 305, yBottom: 718, yTop: 734 }, fonts, { align: 'right', fontSize: 9.5, bold: true });

  drawInBox(p1, ownerName, { x0: 172.0, x1: 315.6, yBottom: 651.5, yTop: 673.8 }, fonts, { align: 'left', fontSize: 8.8, paddingX: 5, bold: true });

  // Main tax table: Col 1 (279.5..349.5) and 합계 Col (456.8..540.2)
  const fillCol = (x0: number, x1: number, bold = false) => {
    drawAmountInBox(p1, f16.totalDisposalProceeds, { x0, x1, yBottom: 574.8, yTop: 598.0 }, fonts, { mask: false, bold, fontSize: 8.0 });
    drawAmountInBox(p1, f16.totalNecessaryExpenses, { x0, x1, yBottom: 551.6, yTop: 574.8 }, fonts, { mask: false, bold, fontSize: 8.0 });
    drawAmountInBox(p1, f16.totalTransferGain, { x0, x1, yBottom: 505.2, yTop: 528.4 }, fonts, { mask: false, bold, fontSize: 8.0 });
    drawAmountInBox(p1, f16.totalTransferGain, { x0, x1, yBottom: 458.9, yTop: 482.0 }, fonts, { mask: false, bold, fontSize: 8.0 });
    if (firstRow && !bold) {
      const rateStr = firstRow.appliedRate > 0 ? `${Math.round(firstRow.appliedRate * 100)}%` : '기본세율';
      drawInBox(p1, rateStr, { x0, x1, yBottom: 435.6, yTop: 458.9 }, fonts, { align: 'center', fontSize: 8.0 });
    }
    drawAmountInBox(p1, f16.totalCalculatedIncomeTax, { x0, x1, yBottom: 412.5, yTop: 435.6 }, fonts, { mask: false, bold, fontSize: 8.0 });
    drawAmountInBox(p1, f16.totalCalculatedIncomeTax, { x0, x1, yBottom: 342.8, yTop: 366.1 }, fonts, { mask: false, bold, fontSize: 8.0 });
    drawAmountInBox(p1, f16.totalCalculatedIncomeTax, { x0, x1, yBottom: 296.4, yTop: 319.7 }, fonts, { mask: false, bold, fontSize: 8.0 });
  };
  if (f16.rows.length > 0) {
    fillCol(279.5, 349.5, false);
    fillCol(456.8, 540.2, true);
  }

  // Date & signature area (하단 세무대리인 란은 직접신고 시 공란 유지)
  drawInBox(p1, today[0], { x0: 425, x1: 458, yBottom: 222, yTop: 235 }, fonts, { align: 'right', fontSize: 8.5 });
  drawInBox(p1, String(Number(today[1])), { x0: 470, x1: 490, yBottom: 222, yTop: 235 }, fonts, { align: 'right', fontSize: 8.5 });
  drawInBox(p1, String(Number(today[2])), { x0: 500, x1: 521, yBottom: 222, yTop: 235 }, fonts, { align: 'right', fontSize: 8.5 });
  drawInBox(p1, ownerName, { x0: 330, x1: 465, yBottom: 199, yTop: 215 }, fonts, { align: 'center', fontSize: 9.0, bold: true });

  // --- Page 4: [별지 제16호서식 부표 1] 토지등 매매차익 계산명세서 ---
  drawInBox(p4, ownerName, { x0: 157.2, x1: 264.8, yBottom: 643.0, yTop: 673.7 }, fonts, { align: 'center', fontSize: 8.8, bold: true });
  drawInBox(p4, companyName, { x0: 157.2, x1: 264.8, yBottom: 612.4, yTop: 643.0 }, fonts, { align: 'center', fontSize: 8.5 });

  // 10 exact digit boxes for ④ 사업자등록번호
  drawBizDigitsInBoxes(
    p4,
    bizRegNo,
    [
      { x0: 362.2, x1: 376.7, yBottom: 612.4, yTop: 643.0 },
      { x0: 376.7, x1: 389.1, yBottom: 612.4, yTop: 643.0 },
      { x0: 389.1, x1: 405.6, yBottom: 612.4, yTop: 643.0 },
      { x0: 420.6, x1: 434.6, yBottom: 612.4, yTop: 643.0 },
      { x0: 434.6, x1: 449.0, yBottom: 612.4, yTop: 643.0 },
      { x0: 463.6, x1: 478.1, yBottom: 612.4, yTop: 643.0 },
      { x0: 478.1, x1: 492.5, yBottom: 612.4, yTop: 643.0 },
      { x0: 492.5, x1: 507.0, yBottom: 612.4, yTop: 643.0 },
      { x0: 507.0, x1: 521.5, yBottom: 612.4, yTop: 643.0 },
      { x0: 521.5, x1: 536.0, yBottom: 612.4, yTop: 643.0 },
    ],
    fonts
  );

  // Up to 4 properties + 합계 column
  const propCols: [number, number][] = [
    [157.2, 235.0],
    [235.0, 314.5],
    [314.5, 389.1],
    [389.1, 454.6],
  ];
  f16.rows.slice(0, 4).forEach((r, idx) => {
    const [x0, x1] = propCols[idx];
    drawInBox(p4, r.propertyTypeLabel, { x0, x1, yBottom: 459.3, yTop: 487.0 }, fonts, { align: 'center', fontSize: 7.5 });
    drawInBox(p4, r.address, { x0, x1, yBottom: 431.6, yTop: 459.3 }, fonts, { align: 'left', fontSize: 6.8, paddingX: 2.5 });
    drawInBox(p4, r.soldDate, { x0, x1, yBottom: 373.2, yTop: 400.8 }, fonts, { align: 'center', fontSize: 7.8 });
    drawAmountInBox(p4, r.disposalProceeds, { x0, x1, yBottom: 317.9, yTop: 345.6 }, fonts, { mask: false, fontSize: 7.8 });
    drawAmountInBox(p4, r.acquisitionCost, { x0, x1, yBottom: 262.6, yTop: 287.1 }, fonts, { mask: false, fontSize: 7.8 });
    drawAmountInBox(p4, r.capitalExpenditure, { x0, x1, yBottom: 232.4, yTop: 262.6 }, fonts, { mask: false, fontSize: 7.8 });
    drawAmountInBox(p4, r.disposalExpenses, { x0, x1, yBottom: 208.0, yTop: 232.4 }, fonts, { mask: false, fontSize: 7.8 });
    drawAmountInBox(p4, r.totalNecessaryExpenses, { x0, x1, yBottom: 128.9, yTop: 153.3 }, fonts, { mask: false, bold: true, fontSize: 7.8 });
    drawAmountInBox(p4, r.transferGain, { x0, x1, yBottom: 69.2, yTop: 98.5 }, fonts, { mask: false, bold: true, fontSize: 7.8 });
  });

  if (f16.rows.length > 0) {
    const sx0 = 454.6;
    const sx1 = 537.7;
    drawAmountInBox(p4, f16.totalDisposalProceeds, { x0: sx0, x1: sx1, yBottom: 317.9, yTop: 345.6 }, fonts, { mask: false, bold: true, fontSize: 7.8 });
    drawAmountInBox(p4, f16.rows.reduce((s, r) => s + r.acquisitionCost, 0), { x0: sx0, x1: sx1, yBottom: 262.6, yTop: 287.1 }, fonts, { mask: false, fontSize: 7.8 });
    drawAmountInBox(p4, f16.rows.reduce((s, r) => s + r.capitalExpenditure, 0), { x0: sx0, x1: sx1, yBottom: 232.4, yTop: 262.6 }, fonts, { mask: false, fontSize: 7.8 });
    drawAmountInBox(p4, f16.rows.reduce((s, r) => s + r.disposalExpenses, 0), { x0: sx0, x1: sx1, yBottom: 208.0, yTop: 232.4 }, fonts, { mask: false, fontSize: 7.8 });
    drawAmountInBox(p4, f16.totalNecessaryExpenses, { x0: sx0, x1: sx1, yBottom: 128.9, yTop: 153.3 }, fonts, { mask: false, bold: true, fontSize: 7.8 });
    drawAmountInBox(p4, f16.totalTransferGain, { x0: sx0, x1: sx1, yBottom: 69.2, yTop: 98.5 }, fonts, { mask: false, bold: true, fontSize: 7.8 });
  }

  return pdfDoc;
}

// ===== 7. [별지 제40호의5서식] 영수증수취명세서 (1) & (2) =====
async function fillForm40_5(ctx: OfficialNtsFillContext, loader: BinaryAssetLoader): Promise<PDFDocument> {
  const pdfDoc = await PDFDocument.load(await loader('/nts-forms/form_40_5.pdf'));
  const fonts = await loadFonts(pdfDoc, loader);
  const pages = pdfDoc.getPages();
  const p1 = pages[0];
  const p3 = pages[2];

  const companyName = ctx.profile?.businessName || '';
  const ownerName = ctx.profile?.ownerName || '';
  const bizRegNo = ctx.profile?.bizRegNo || '';
  const f405 = ctx.supplementalForms.form40_5;
  const today = new Date().toISOString().slice(0, 10).split('-');

  // --- Page 1 header ---
  drawInBox(p1, companyName, { x0: 144.5, x1: 245.0, yBottom: 732.9, yTop: 754.1 }, fonts, { align: 'center', fontSize: 8.5, bold: true });
  drawInBox(p1, ownerName, { x0: 144.5, x1: 245.0, yBottom: 711.8, yTop: 732.9 }, fonts, { align: 'center', fontSize: 8.5 });
  drawInBox(p1, '부동산업', { x0: 144.5, x1: 280.4, yBottom: 648.4, yTop: 669.6 }, fonts, { align: 'center', fontSize: 8.2 });
  drawInBox(p1, '부동산매매·임대', { x0: 348.4, x1: 454.6, yBottom: 648.4, yTop: 669.6 }, fonts, { align: 'center', fontSize: 8.2 });

  // 10 exact digit boxes for ② 사업자등록번호 (Page 1)
  drawBizDigitsInBoxes(
    p1,
    bizRegNo,
    [
      { x0: 315.9, x1: 327.1, yBottom: 732.9, yTop: 754.1 },
      { x0: 327.1, x1: 338.2, yBottom: 732.9, yTop: 754.1 },
      { x0: 338.2, x1: 348.4, yBottom: 732.9, yTop: 754.1 },
      { x0: 360.4, x1: 372.3, yBottom: 732.9, yTop: 754.1 },
      { x0: 372.3, x1: 382.6, yBottom: 732.9, yTop: 754.1 },
      { x0: 393.7, x1: 404.8, yBottom: 732.9, yTop: 754.1 },
      { x0: 404.8, x1: 415.9, yBottom: 732.9, yTop: 754.1 },
      { x0: 415.9, x1: 427.0, yBottom: 732.9, yTop: 754.1 },
      { x0: 427.0, x1: 438.1, yBottom: 732.9, yTop: 754.1 },
      { x0: 438.1, x1: 450.0, yBottom: 732.9, yTop: 754.1 },
    ],
    fonts
  );

  // Table 1: ⑬ 건수 (y=573.1..590.7), ⑭ 금액 (y=555.5..573.1)
  const totalCnt = f405.exemptCount + f405.reportableCount;
  drawAmountInBox(p1, totalCnt, { x0: 94.7, x1: 254.6, yBottom: 573.1, yTop: 590.7 }, fonts, { mask: false, bold: true, showZero: true, fontSize: 8.5 });
  drawAmountInBox(p1, f405.exemptCount, { x0: 254.6, x1: 348.4, yBottom: 573.1, yTop: 590.7 }, fonts, { mask: false, showZero: true, fontSize: 8.5 });
  drawAmountInBox(p1, f405.reportableCount, { x0: 348.4, x1: 454.6, yBottom: 573.1, yTop: 590.7 }, fonts, { mask: false, bold: true, showZero: true, fontSize: 8.5 });

  drawAmountInBox(p1, f405.totalNonQualifiedOver30k, { x0: 94.7, x1: 254.6, yBottom: 555.5, yTop: 573.1 }, fonts, { mask: false, bold: true, showZero: true, fontSize: 8.5 });
  drawAmountInBox(p1, f405.exemptTotal, { x0: 254.6, x1: 348.4, yBottom: 555.5, yTop: 573.1 }, fonts, { mask: false, showZero: true, fontSize: 8.5 });
  drawAmountInBox(p1, f405.reportableTotal, { x0: 348.4, x1: 454.6, yBottom: 555.5, yTop: 573.1 }, fonts, { mask: false, bold: true, showZero: true, fontSize: 8.5 });

  // Table 2: Exempt buckets mapped to exact official statutory lines
  const sumBucket = (pred: (r: (typeof f405.exemptRows)[number]) => boolean) => {
    const matched = f405.exemptRows.filter(pred);
    return { cnt: matched.length, amt: matched.reduce((s, r) => s + r.amount, 0) };
  };
  const finance = sumBucket((r) => r.auctionCategory === '대출이자');
  const gov = sumBucket((r) => r.evidenceType === 'tax_notice' && r.auctionCategory !== '대출이자' && r.auctionCategory !== '낙찰가/잔금');
  const auctionAcq = sumBucket((r) => r.auctionCategory === '낙찰가/잔금' && r.evidenceType === 'tax_notice');
  const realEstateBuy = sumBucket((r) => r.auctionCategory === '낙찰가/잔금' && r.evidenceType !== 'tax_notice');
  const remitOther = sumBucket(
    (r) =>
      r.auctionCategory !== '대출이자' &&
      r.auctionCategory !== '낙찰가/잔금' &&
      r.evidenceType !== 'tax_notice'
  );

  // Left cols: cnt (191.3..222.7), amt (222.7..254.6 — 31.9pt narrow official column)
  if (finance.cnt > 0) {
    drawAmountInBox(p1, finance.cnt, { x0: 191.3, x1: 222.7, yBottom: 487.0, yTop: 502.4 }, fonts, { mask: false, fontSize: 7.5 });
    drawAmountInBox(p1, finance.amt, { x0: 222.7, x1: 254.6, yBottom: 487.0, yTop: 502.4 }, fonts, { mask: false, fontSize: 6.5, minFontSize: 4.2, paddingX: 1.2 });
  }
  if (gov.cnt > 0) {
    drawAmountInBox(p1, gov.cnt, { x0: 191.3, x1: 222.7, yBottom: 424.3, yTop: 448.1 }, fonts, { mask: false, fontSize: 7.5 });
    drawAmountInBox(p1, gov.amt, { x0: 222.7, x1: 254.6, yBottom: 424.3, yTop: 448.1 }, fonts, { mask: false, fontSize: 6.5, minFontSize: 4.2, paddingX: 1.2 });
  }
  if (auctionAcq.cnt > 0) {
    drawAmountInBox(p1, auctionAcq.cnt, { x0: 191.3, x1: 222.7, yBottom: 332.4, yTop: 347.7 }, fonts, { mask: false, fontSize: 7.5 });
    drawAmountInBox(p1, auctionAcq.amt, { x0: 222.7, x1: 254.6, yBottom: 332.4, yTop: 347.7 }, fonts, { mask: false, fontSize: 6.5, minFontSize: 4.2, paddingX: 1.2 });
  }
  // Right cols: cnt (372.3..401.7), amt (401.7..454.6)
  if (realEstateBuy.cnt > 0) {
    drawAmountInBox(p1, realEstateBuy.cnt, { x0: 372.3, x1: 401.7, yBottom: 502.4, yTop: 517.7 }, fonts, { mask: false, fontSize: 7.5 });
    drawAmountInBox(p1, realEstateBuy.amt, { x0: 401.7, x1: 454.6, yBottom: 502.4, yTop: 517.7 }, fonts, { mask: false, fontSize: 7.0 });
  }
  if (remitOther.cnt > 0) {
    drawAmountInBox(p1, remitOther.cnt, { x0: 372.3, x1: 401.7, yBottom: 378.3, yTop: 393.6 }, fonts, { mask: false, fontSize: 7.5 });
    drawAmountInBox(p1, remitOther.amt, { x0: 401.7, x1: 454.6, yBottom: 378.3, yTop: 393.6 }, fonts, { mask: false, fontSize: 7.0 });
  }
  // 합계 (R11 right)
  drawAmountInBox(p1, f405.exemptCount, { x0: 372.3, x1: 401.7, yBottom: 332.4, yTop: 347.7 }, fonts, { mask: false, bold: true, showZero: true, fontSize: 7.5 });
  drawAmountInBox(p1, f405.exemptTotal, { x0: 401.7, x1: 454.6, yBottom: 332.4, yTop: 347.7 }, fonts, { mask: false, bold: true, showZero: true, fontSize: 7.2 });

  // Date & signature
  drawInBox(p1, today[0], { x0: 230, x1: 264, yBottom: 296, yTop: 307 }, fonts, { align: 'right', fontSize: 8.2 });
  drawInBox(p1, String(Number(today[1])), { x0: 295, x1: 323, yBottom: 296, yTop: 307 }, fonts, { align: 'right', fontSize: 8.2 });
  drawInBox(p1, String(Number(today[2])), { x0: 350, x1: 379, yBottom: 296, yTop: 307 }, fonts, { align: 'right', fontSize: 8.2 });
  drawInBox(p1, ownerName, { x0: 310, x1: 400, yBottom: 270, yTop: 283 }, fonts, { align: 'center', fontSize: 8.5, bold: true });

  // --- Page 3: 영수증수취명세서(2) ---
  drawInBox(p3, companyName, { x0: 90.2, x1: 213.8, yBottom: 735.5, yTop: 756.0 }, fonts, { align: 'center', fontSize: 8.5, bold: true });
  drawInBox(p3, ownerName, { x0: 90.2, x1: 213.8, yBottom: 717.5, yTop: 735.5 }, fonts, { align: 'center', fontSize: 8.5 });
  drawBizDigitsInBoxes(
    p3,
    bizRegNo,
    [
      { x0: 304.5, x1: 315.4, yBottom: 735.5, yTop: 756.0 },
      { x0: 315.4, x1: 326.3, yBottom: 735.5, yTop: 756.0 },
      { x0: 326.3, x1: 337.3, yBottom: 735.5, yTop: 756.0 },
      { x0: 348.2, x1: 363.8, yBottom: 735.5, yTop: 756.0 },
      { x0: 363.8, x1: 374.7, yBottom: 735.5, yTop: 756.0 },
      { x0: 385.6, x1: 396.5, yBottom: 735.5, yTop: 756.0 },
      { x0: 396.5, x1: 412.1, yBottom: 735.5, yTop: 756.0 },
      { x0: 412.1, x1: 423.0, yBottom: 735.5, yTop: 756.0 },
      { x0: 423.0, x1: 433.9, yBottom: 735.5, yTop: 756.0 },
      { x0: 433.9, x1: 446.0, yBottom: 735.5, yTop: 756.0 },
    ],
    fonts
  );

  // Up to 20 reportable rows (R02..R21)
  f405.reportableRows.slice(0, 20).forEach((r, idx) => {
    const yTop = 657.5 - idx * 21.38;
    const yBottom = yTop - 21.38;
    drawInBox(p3, String(idx + 1), { x0: 40.0, x1: 83.4, yBottom, yTop }, fonts, { align: 'center', fontSize: 7.8 });
    drawInBox(p3, r.transactionDate, { x0: 83.4, x1: 129.4, yBottom, yTop }, fonts, { align: 'center', fontSize: 7.0 });
    drawInBox(p3, r.counterpartyName, { x0: 129.4, x1: 180.1, yBottom, yTop }, fonts, { align: 'left', fontSize: 7.0, paddingX: 2 });
    drawInBox(p3, r.counterpartyBizNo, { x0: 276.9, x1: 353.6, yBottom, yTop }, fonts, { align: 'center', fontSize: 7.2 });
    drawAmountInBox(p3, r.amount, { x0: 353.6, x1: 404.3, yBottom, yTop }, fonts, { mask: false, fontSize: 7.5 });
    drawInBox(p3, r.evidenceLabel, { x0: 404.3, x1: 454.6, yBottom, yTop }, fonts, { align: 'center', fontSize: 6.8 });
  });

  // Total row R22 (y=208.5..229.8)
  drawAmountInBox(p3, f405.reportableTotal, { x0: 353.6, x1: 404.3, yBottom: 208.5, yTop: 229.8 }, fonts, {
    mask: false,
    bold: true,
    showZero: true,
    fontSize: 7.8,
  });

  return pdfDoc;
}

// ===== 8. [별지 제74호서식] 간편장부소득금액계산서 + [부표] 총수입금액 및 필요경비명세서 =====
async function fillForm74(ctx: OfficialNtsFillContext, loader: BinaryAssetLoader): Promise<PDFDocument> {
  const pdfDoc = await PDFDocument.load(await loader('/nts-forms/form_74.pdf'));
  const fonts = await loadFonts(pdfDoc, loader);
  const pages = pdfDoc.getPages();
  const p1 = pages[0];
  const p3 = pages[2];

  const companyName = ctx.profile?.businessName || '';
  const ownerName = ctx.profile?.ownerName || '';
  const bizRegNo = ctx.profile?.bizRegNo || '';
  const f74 = ctx.supplementalForms.form74;
  const year = (ctx.periodEnd || ctx.periodStart || String(new Date().getFullYear())).slice(0, 4);
  const today = new Date().toISOString().slice(0, 10).split('-');

  // --- Page 1: 간편장부소득금액계산서 ---
  drawInBox(p1, `${year}년`, { x0: 355, x1: 389, yBottom: 728, yTop: 749 }, fonts, { align: 'center', fontSize: 9.5, bold: true });
  drawInBox(p1, ownerName, { x0: 113.6, x1: 371.8, yBottom: 676.3, yTop: 700.4 }, fonts, { align: 'left', fontSize: 8.8, paddingX: 6, bold: true });

  // Column 1 (229.8..304.0) & 합계 Column (441.0..538.4)
  drawInBox(p1, companyName, { x0: 229.8, x1: 304.0, yBottom: 655.0, yTop: 676.3 }, fonts, { align: 'center', fontSize: 7.5 });
  drawInBox(p1, '부동산업', { x0: 229.8, x1: 304.0, yBottom: 633.7, yTop: 655.0 }, fonts, { align: 'center', fontSize: 7.5 });
  drawInBox(p1, bizRegNo, { x0: 229.8, x1: 304.0, yBottom: 591.2, yTop: 612.4 }, fonts, { align: 'center', fontSize: 7.2 });
  drawInBox(p1, `${fmtPeriodDot(ctx.periodStart)}부터`, { x0: 229.8, x1: 304.0, yBottom: 566.3, yTop: 591.2 }, fonts, { align: 'center', fontSize: 6.8, mask: true });
  drawInBox(p1, `${fmtPeriodDot(ctx.periodEnd)}까지`, { x0: 229.8, x1: 304.0, yBottom: 541.3, yTop: 566.3 }, fonts, { align: 'center', fontSize: 6.8, mask: true });

  const adjExp = f74.totalNecessaryExpenses - f74.additions + f74.deductions;
  const fillP1Col = (x0: number, x1: number, bold = false) => {
    drawAmountInBox(p1, f74.grossRevenue, { x0, x1, yBottom: 501.7, yTop: 520.0 }, fonts, { mask: false, bold, showZero: true, fontSize: 7.8 });
    drawAmountInBox(p1, f74.grossRevenue, { x0, x1, yBottom: 444.0, yTop: 464.7 }, fonts, { mask: false, bold, showZero: true, fontSize: 7.8 });
    drawAmountInBox(p1, f74.totalNecessaryExpenses, { x0, x1, yBottom: 421.2, yTop: 444.0 }, fonts, { mask: false, bold, showZero: true, fontSize: 7.8 });
    if (f74.additions > 0) {
      drawAmountInBox(p1, f74.additions, { x0, x1, yBottom: 395.2, yTop: 421.2 }, fonts, { mask: false, fontSize: 7.8 });
    }
    if (f74.deductions > 0) {
      drawAmountInBox(p1, f74.deductions, { x0, x1, yBottom: 372.1, yTop: 395.2 }, fonts, { mask: false, fontSize: 7.8 });
    }
    drawAmountInBox(p1, adjExp, { x0, x1, yBottom: 349.3, yTop: 372.1 }, fonts, { mask: false, bold, showZero: true, fontSize: 7.8 });
    drawAmountInBox(p1, f74.finalSimplifiedIncome, { x0, x1, yBottom: 328.1, yTop: 349.3 }, fonts, { mask: false, bold, showZero: true, fontSize: 7.8 });
    drawAmountInBox(p1, f74.finalSimplifiedIncome, { x0, x1, yBottom: 263.2, yTop: 284.0 }, fonts, { mask: false, bold: true, showZero: true, fontSize: 8.2 });
  };
  fillP1Col(229.8, 304.0, false);
  fillP1Col(441.0, 538.4, true);

  // Submission date & name on P1
  drawInBox(p1, today[0], { x0: 422, x1: 455, yBottom: 204, yTop: 218 }, fonts, { align: 'right', fontSize: 8.5 });
  drawInBox(p1, String(Number(today[1])), { x0: 468, x1: 488, yBottom: 204, yTop: 218 }, fonts, { align: 'right', fontSize: 8.5 });
  drawInBox(p1, String(Number(today[2])), { x0: 500, x1: 519, yBottom: 204, yTop: 218 }, fonts, { align: 'right', fontSize: 8.5 });
  drawInBox(p1, ownerName, { x0: 325, x1: 460, yBottom: 178, yTop: 194 }, fonts, { align: 'center', fontSize: 9.0, bold: true });

  // --- Page 3: [별지 제74호서식 부표] 총수입금액 및 필요경비명세서 ---
  drawInBox(p3, `${year}년`, { x0: 382, x1: 413, yBottom: 727, yTop: 747 }, fonts, { align: 'center', fontSize: 9.2, bold: true });
  drawInBox(p3, ownerName, { x0: 112.1, x1: 363.3, yBottom: 677.1, yTop: 699.3 }, fonts, { align: 'left', fontSize: 8.8, paddingX: 6, bold: true });
  drawInBox(p3, companyName, { x0: 229.7, x1: 296.4, yBottom: 659.6, yTop: 677.1 }, fonts, { align: 'center', fontSize: 7.2 });
  drawInBox(p3, '부동산업', { x0: 229.7, x1: 296.4, yBottom: 642.3, yTop: 659.6 }, fonts, { align: 'center', fontSize: 7.2 });
  drawInBox(p3, bizRegNo, { x0: 229.7, x1: 296.4, yBottom: 607.4, yTop: 624.8 }, fonts, { align: 'center', fontSize: 6.8 });
  drawInBox(p3, `${fmtPeriodDot(ctx.periodStart)}부터`, { x0: 229.7, x1: 296.4, yBottom: 589.9, yTop: 607.4 }, fonts, { align: 'center', fontSize: 6.3, mask: true });
  drawInBox(p3, `${fmtPeriodDot(ctx.periodEnd)}까지`, { x0: 229.7, x1: 296.4, yBottom: 572.5, yTop: 589.9 }, fonts, { align: 'center', fontSize: 6.3, mask: true });

  // Map general expense lines to official Form 74 부표 rows
  const expByCode = new Map(f74.generalExpenseLines.map((l) => [l.itemCode, l.amount]));
  const taxAndDues = expByCode.get('16') || 0;
  const interest = expByCode.get('20') || 0;
  const commissions = expByCode.get('21') || 0;
  const otherGeneral = (expByCode.get('18') || 0) + (expByCode.get('26') || 0);

  const fillP3Col = (x0: number, x1: number, bold = false) => {
    drawAmountInBox(p3, f74.grossRevenue, { x0, x1, yBottom: 537.6, yTop: 555.0 }, fonts, { mask: false, showZero: true, fontSize: 7.5 });
    drawAmountInBox(p3, f74.grossRevenue, { x0, x1, yBottom: 502.7, yTop: 520.1 }, fonts, { mask: false, bold, showZero: true, fontSize: 7.5 });
    if (f74.cogs > 0 || f74.currentPurchases > 0) {
      drawAmountInBox(p3, f74.openingInventory, { x0, x1, yBottom: 488.1, yTop: 502.7 }, fonts, { mask: false, fontSize: 7.2 });
      drawAmountInBox(p3, f74.currentPurchases, { x0, x1, yBottom: 464.6, yTop: 488.1 }, fonts, { mask: false, fontSize: 7.2 });
      drawAmountInBox(p3, f74.endingInventory, { x0, x1, yBottom: 450.0, yTop: 464.6 }, fonts, { mask: false, fontSize: 7.2 });
      drawAmountInBox(p3, f74.cogs, { x0, x1, yBottom: 435.4, yTop: 450.0 }, fonts, { mask: false, bold, fontSize: 7.2 });
    }
    drawAmountInBox(p3, taxAndDues, { x0, x1, yBottom: 296.4, yTop: 311.4 }, fonts, { mask: false, fontSize: 7.2 });
    drawAmountInBox(p3, interest, { x0, x1, yBottom: 266.5, yTop: 281.5 }, fonts, { mask: false, fontSize: 7.2 });
    drawAmountInBox(p3, commissions, { x0, x1, yBottom: 192.5, yTop: 207.1 }, fonts, { mask: false, fontSize: 7.2 });
    drawAmountInBox(p3, otherGeneral, { x0, x1, yBottom: 104.5, yTop: 119.5 }, fonts, { mask: false, fontSize: 7.2 });
    drawAmountInBox(p3, f74.generalExpenses, { x0, x1, yBottom: 81.0, yTop: 104.5 }, fonts, { mask: false, bold, showZero: true, fontSize: 7.5 });
    drawAmountInBox(p3, f74.totalNecessaryExpenses, { x0, x1, yBottom: 66.4, yTop: 81.0 }, fonts, { mask: false, bold: true, showZero: true, fontSize: 7.8 });
  };
  fillP3Col(229.7, 296.4, false);
  fillP3Col(430.0, 538.6, true);

  return pdfDoc;
}

function drawCheckmark(page: PDFPage, cx: number, cy: number, size = 7) {
  page.drawLine({
    start: { x: cx - size * 0.45, y: cy + size * 0.05 },
    end: { x: cx - size * 0.08, y: cy - size * 0.42 },
    thickness: 1.5,
    color: INK_COLOR,
  });
  page.drawLine({
    start: { x: cx - size * 0.08, y: cy - size * 0.42 },
    end: { x: cx + size * 0.55, y: cy + size * 0.48 },
    thickness: 1.5,
    color: INK_COLOR,
  });
}

// ---------------------------------------------------------------------------
// 0. [별지 제40호서식(1)] <개정 2026. 3. 20.> 종합소득세 과세표준확정신고 및 납부계산서
//    (핵심 5쪽: 제1쪽 표지/접수증, 제3쪽 기본사항·세액의계산, 제9쪽 사업소득명세서,
//     제13쪽 종합소득금액명세서, 제15쪽 소득공제명세서)
// ---------------------------------------------------------------------------
async function fillForm40_1(ctx: OfficialNtsFillContext, loader: BinaryAssetLoader): Promise<PDFDocument> {
  const pdfDoc = await PDFDocument.load(await loader('/nts-forms/form_40_1.pdf'));
  const fonts = await loadFonts(pdfDoc, loader);
  const p1 = pdfDoc.getPage(0); // 제1쪽: 표지 + 접수증
  const p2 = pdfDoc.getPage(1); // 제3쪽: ❶ 기본사항 · ❹ 세액의 계산
  const p3 = pdfDoc.getPage(2); // 제9쪽: ❼ 사업소득명세서
  const p4 = pdfDoc.getPage(3); // 제13쪽: ❾ 종합소득금액명세서
  const p5 = pdfDoc.getPage(4); // 제15쪽: ⓫ 소득공제명세서

  const companyName = ctx.profile?.businessName || '';
  const ownerName = ctx.profile?.ownerName || '';
  const bizRegNo = ctx.profile?.bizRegNo || '';
  const year = (ctx.periodEnd || ctx.periodStart || String(new Date().getFullYear())).slice(0, 4);
  const today = new Date().toISOString().slice(0, 10).split('-');
  const isSimplified = ctx.obligation.regime === 'simplified';
  const canSelfAdjust = ctx.ntsForms.regimeAssessment.canSelfFileDirectly;

  const grossRev = isSimplified ? ctx.supplementalForms.form74.grossRevenue : ctx.ntsForms.form52.ledgerGrossIncome;
  const totalExp = isSimplified
    ? ctx.supplementalForms.form74.totalNecessaryExpenses
    : ctx.doubleEntry.incomeStatement.totalCogs +
      ctx.doubleEntry.incomeStatement.totalOperatingExpense +
      ctx.doubleEntry.incomeStatement.totalNonOperatingExpense;
  const taxableIncome = Math.max(
    0,
    isSimplified
      ? ctx.supplementalForms.form74.finalSimplifiedIncome
      : ctx.ntsForms.form47.adjustedTaxableIncome
  );
  const basicDeduction = 1_500_000;
  const taxBase = Math.max(0, taxableIncome - basicDeduction);
  const computedTax = isSimplified
    ? calculateProgressiveIncomeTax(taxBase)
    : ctx.ntsForms.section64.finalEstimatedTax;
  const progressiveRatePct =
    taxBase <= 14_000_000
      ? 6
      : taxBase <= 50_000_000
        ? 15
        : taxBase <= 88_000_000
          ? 24
          : taxBase <= 150_000_000
            ? 35
            : taxBase <= 300_000_000
              ? 38
              : taxBase <= 500_000_000
                ? 40
                : taxBase <= 1_000_000_000
                  ? 42
                  : 45;
  const taxRateLabel =
    !isSimplified && ctx.ntsForms.section64.isSection64Triggered
      ? '제64조 비교과세 적용'
      : `${progressiveRatePct}% (기본세율)`;

  // --- Page 1: 제1쪽 표지 & 접수증 ---
  drawInBox(p1, year, { x0: 145, x1: 178, yBottom: 775, yTop: 793 }, fonts, {
    align: 'center',
    fontSize: 13,
    bold: true,
  });
  drawInBox(p1, year, { x0: 182, x1: 207, yBottom: 191, yTop: 204 }, fonts, {
    align: 'center',
    fontSize: 9.5,
    bold: true,
  });
  drawInBox(p1, ownerName, { x0: 76, x1: 206, yBottom: 170, yTop: 188 }, fonts, {
    align: 'center',
    fontSize: 9,
    bold: true,
  });
  if (isSimplified) {
    drawCheckmark(p1, 360.8, 121.0, 6); // 8. 간편장부소득금액계산서
  } else {
    drawCheckmark(p1, 156.8, 146.5, 6); // 1. 재무상태표
    drawCheckmark(p1, 156.8, 133.8, 6); // 2. 손익계산서와 그 부속서류
    drawCheckmark(p1, 156.8, 121.0, 6); // 3. 합계잔액시산표
    drawCheckmark(p1, 156.8, 108.1, 6); // 4. 조정계산서
  }

  // --- Page 2: 제3쪽 ❶ 기본사항 · ❹ 세액의 계산 ---
  drawInBox(p2, year, { x0: 155, x1: 187, yBottom: 757, yTop: 773 }, fonts, {
    align: 'center',
    fontSize: 12.5,
    bold: true,
  });
  drawInBox(p2, ownerName, { x0: 129.5, x1: 257.5, yBottom: 696.2, yTop: 708.5 }, fonts, {
    align: 'center',
    fontSize: 9,
    bold: true,
  });

  // ⑧ 기장의무 체크 (1 복식부기의무자 / 2 간편장부대상자)
  if (isSimplified) {
    drawCheckmark(p2, 286.5, 649.3, 6.5);
  } else {
    drawCheckmark(p2, 138.5, 649.3, 6.5);
  }
  // ⑨ 신고유형 체크 (11 자기조정 / 12 외부조정 / 20 간편장부)
  if (isSimplified) {
    drawCheckmark(p2, 299.5, 634.6, 6.5);
  } else if (canSelfAdjust) {
    drawCheckmark(p2, 139.5, 634.6, 6.5);
  } else {
    drawCheckmark(p2, 188.5, 634.6, 6.5);
  }
  // ⑩ 신고구분 체크 (10 정기신고)
  drawCheckmark(p2, 138.5, 620.0, 6.5);

  // ❹ 세액의 계산 (종합소득세 col: x 237.6..393.6)
  const drawTaxCell = (yBottom: number, yTop: number, text: string, bold = false) => {
    drawInBox(p2, text, { x0: 238.5, x1: 392.5, yBottom, yTop }, fonts, {
      align: 'right',
      fontSize: 8.5,
      paddingX: 5,
      bold,
    });
  };
  drawTaxCell(518.7, 534.5, fmtAmount(taxableIncome), true); // ⑲ 종합소득금액
  drawTaxCell(502.9, 518.7, fmtAmount(basicDeduction)); // ⑳ 소득공제
  drawTaxCell(487.1, 502.9, fmtAmount(taxBase), true); // ㉑ 과세표준
  drawInBox(
    p2,
    taxRateLabel,
    { x0: 238.5, x1: 392.5, yBottom: 471.3, yTop: 487.1 },
    fonts,
    { align: 'center', fontSize: 8 }
  ); // ㉒ 세율
  drawTaxCell(455.5, 471.3, fmtAmount(computedTax), true); // ㉓ 산출세액
  drawTaxCell(408.2, 424.0, fmtAmount(computedTax)); // ㉖ 결정세액 종합과세
  drawTaxCell(376.6, 392.5, fmtAmount(computedTax), true); // ㉘ 결정세액 합계
  drawTaxCell(317.5, 333.4, fmtAmount(computedTax)); // ㉛ 합계
  drawTaxCell(286.0, 301.8, fmtAmount(computedTax), true); // ㉝ 납부(환급)할 총세액
  drawTaxCell(222.8, 238.7, fmtAmount(computedTax), true); // ㉗ 신고기한 이내 납부할 세액
  drawTaxCell(191.3, 207.1, fmtAmount(computedTax), true); // ㊱ 충당후 납부할 세액

  // 하단 작성일 & 신고인
  drawInBox(p2, today[0], { x0: 96, x1: 126, yBottom: 130, yTop: 141 }, fonts, { align: 'right', fontSize: 8.5 });
  drawInBox(p2, String(Number(today[1])), { x0: 138, x1: 157, yBottom: 130, yTop: 141 }, fonts, {
    align: 'right',
    fontSize: 8.5,
  });
  drawInBox(p2, String(Number(today[2])), { x0: 169, x1: 189, yBottom: 130, yTop: 141 }, fonts, {
    align: 'right',
    fontSize: 8.5,
  });
  drawInBox(p2, ownerName, { x0: 390, x1: 480, yBottom: 130, yTop: 141 }, fonts, {
    align: 'center',
    fontSize: 9,
    bold: true,
  });

  // --- Page 3: 제9쪽 ❼ 사업소득명세서 (1열: x 188.1..277.1) ---
  const p3Col = (yBottom: number, yTop: number, text: string, align: 'center' | 'right' = 'center', bold = false) => {
    drawInBox(p3, text, { x0: 188.5, x1: 276.5, yBottom, yTop }, fonts, {
      align,
      fontSize: 8,
      minFontSize: 5.5,
      paddingX: 3,
      bold,
    });
  };
  p3Col(742.2, 759.0, '40'); // ① 소득구분코드 (부동산임대업 외 / 주택임대 포함)
  p3Col(725.3, 742.2, '1'); // ② 일련번호
  drawInBox(p3, '1', { x0: 188.5, x1: 231.2, yBottom: 678.9, yTop: 696.9 }, fonts, { align: 'center', fontSize: 8 });
  p3Col(660.6, 678.9, companyName, 'center', true); // ④ 상호
  p3Col(642.1, 660.6, bizRegNo); // ⑤ 사업자등록번호
  p3Col(623.7, 642.1, isSimplified ? '2 (간편장부)' : '1 (복식부기)'); // ⑥ 기장의무
  p3Col(605.2, 623.7, isSimplified ? '20' : canSelfAdjust ? '11' : '12'); // ⑦ 신고유형코드
  p3Col(568.4, 586.9, fmtAmount(grossRev), 'right'); // ⑨ 총수입금액
  p3Col(550.0, 568.4, fmtAmount(totalExp), 'right'); // ⑩ 필요경비
  p3Col(531.5, 550.0, fmtAmount(taxableIncome), 'right', true); // ⑪ 소득금액
  p3Col(513.2, 531.5, fmtPeriodDot(ctx.periodStart)); // ⑫ 과세기간개시일
  p3Col(494.7, 513.2, fmtPeriodDot(ctx.periodEnd)); // ⑬ 과세기간종료일

  // --- Page 4: 제13쪽 ❾ 종합소득금액명세서 ---
  // 부동산임대업 외의 사업소득금액(주택임대업 포함): y 516.4..542.2
  drawInBox(p4, fmtAmount(taxableIncome), { x0: 156.0, x1: 223.2, yBottom: 516.4, yTop: 542.2 }, fonts, {
    align: 'right',
    fontSize: 7.8,
    minFontSize: 5.5,
  });
  drawInBox(p4, fmtAmount(taxableIncome), { x0: 458.5, x1: 537.0, yBottom: 516.4, yTop: 542.2 }, fonts, {
    align: 'right',
    fontSize: 7.8,
    minFontSize: 5.5,
  });
  // 합계 (종합소득금액): y 419.9..445.0
  drawInBox(p4, fmtAmount(taxableIncome), { x0: 156.0, x1: 223.2, yBottom: 419.9, yTop: 445.0 }, fonts, {
    align: 'right',
    fontSize: 8,
    minFontSize: 5.5,
    bold: true,
  });
  drawInBox(p4, fmtAmount(taxableIncome), { x0: 458.5, x1: 537.0, yBottom: 419.9, yTop: 445.0 }, fonts, {
    align: 'right',
    fontSize: 8,
    minFontSize: 5.5,
    bold: true,
  });

  // --- Page 5: 제15쪽 ⓫ 소득공제명세서 ---
  drawInBox(p5, fmtAmount(basicDeduction), { x0: 205.8, x1: 295.4, yBottom: 681.2, yTop: 709.5 }, fonts, {
    align: 'right',
    fontSize: 8.5,
  }); // ① 본인
  drawInBox(p5, fmtAmount(basicDeduction), { x0: 205.8, x1: 295.4, yBottom: 480.3, yTop: 511.7 }, fonts, {
    align: 'right',
    fontSize: 8.5,
    bold: true,
  }); // ⑧ 인적공제계
  drawInBox(p5, fmtAmount(basicDeduction), { x0: 194.2, x1: 299.2, yBottom: 85.1, yTop: 114.8 }, fonts, {
    align: 'right',
    fontSize: 8.8,
    bold: true,
  }); // ㉒ 소득공제 합계
  // ⑯ 인적공제대상자 명세 Row 1 (본인)
  drawInBox(p5, '0', { x0: 28.5, x1: 48.5, yBottom: 409.0, yTop: 421.7 }, fonts, { align: 'center', fontSize: 7.5 });
  drawInBox(p5, ownerName, { x0: 49.0, x1: 93.5, yBottom: 409.0, yTop: 421.7 }, fonts, { align: 'center', fontSize: 7.5 });
  drawInBox(p5, '1', { x0: 94.0, x1: 115.5, yBottom: 409.0, yTop: 421.7 }, fonts, { align: 'center', fontSize: 7.5 });

  return pdfDoc;
}

async function buildFilledFormDocument(
  formId: OfficialNtsFormId,
  ctx: OfficialNtsFillContext
): Promise<PDFDocument> {
  const loader = ctx.assetLoader ?? defaultBrowserAssetLoader;
  switch (formId) {
    case 'form_40_1':
      return fillForm40_1(ctx, loader);
    case 'form_40_6':
      return fillForm40_6(ctx, loader);
    case 'form_40_7':
      return fillForm40_7(ctx, loader);
    case 'form_40_8':
      return fillForm40_8(ctx, loader);
    case 'form_47':
      return fillForm47(ctx, loader);
    case 'form_52':
      return fillForm52(ctx, loader);
    case 'form_16':
      return fillForm16(ctx, loader);
    case 'form_40_5':
      return fillForm40_5(ctx, loader);
    case 'form_74':
      return fillForm74(ctx, loader);
  }
}

export async function generateOfficialNtsPdfBytes(
  formId: OfficialNtsFormId,
  ctx: OfficialNtsFillContext
): Promise<{ bytes: Uint8Array; filename: string; pageCount: number }> {
  const doc = await buildFilledFormDocument(formId, ctx);
  const bytes = await doc.save();
  const meta = OFFICIAL_NTS_FORMS.find((m) => m.id === formId)!;
  const biz = (ctx.profile?.businessName || '사업자').replace(/[^\w가-힣-]/g, '_');
  const year = (ctx.periodEnd || ctx.periodStart || String(new Date().getFullYear())).slice(0, 4);
  return {
    bytes,
    filename: `국세청원본_${biz}_${year}_${meta.downloadFilenameSuffix}.pdf`,
    pageCount: doc.getPageCount(),
  };
}

export async function generateOfficialNtsPackagePdfBytes(
  ctx: OfficialNtsFillContext,
  formIds?: OfficialNtsFormId[]
): Promise<{ bytes: Uint8Array; filename: string; pageCount: number; includedForms: OfficialNtsFormId[] }> {
  const isSimplified = ctx.obligation.regime === 'simplified';
  const defaultForms: OfficialNtsFormId[] = isSimplified
    ? [
        'form_40_1',
        'form_74',
        ...(ctx.supplementalForms.form16.rows.length > 0 ? (['form_16'] as OfficialNtsFormId[]) : []),
        'form_40_5',
      ]
    : [
        'form_40_1',
        'form_40_6',
        'form_40_7',
        'form_40_8',
        'form_47',
        'form_52',
        ...(ctx.supplementalForms.form16.rows.length > 0 ? (['form_16'] as OfficialNtsFormId[]) : []),
        'form_40_5',
      ];
  const targets = formIds && formIds.length > 0 ? formIds : defaultForms;

  const merged = await PDFDocument.create();
  for (const id of targets) {
    const singleDoc = await buildFilledFormDocument(id, ctx);
    const copied = await merged.copyPages(singleDoc, singleDoc.getPageIndices());
    copied.forEach((p) => merged.addPage(p));
  }

  const bytes = await merged.save();
  const biz = (ctx.profile?.businessName || '사업자').replace(/[^\w가-힣-]/g, '_');
  const year = (ctx.periodEnd || ctx.periodStart || String(new Date().getFullYear())).slice(0, 4);
  const regimeTag = isSimplified ? '간편장부' : '복식부기';

  return {
    bytes,
    filename: `국세청원본서식일괄_${biz}_${year}_${regimeTag}.pdf`,
    pageCount: merged.getPageCount(),
    includedForms: targets,
  };
}
