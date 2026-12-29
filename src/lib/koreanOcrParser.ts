import type { DocCategory, EvidenceType, ParsedOcrFields, PaymentMethod } from '../types/domain';
import { todayISO } from './taxBookkeepingEngine';

export interface CompressedImageResult {
  dataUrl: string;
  blob: Blob;
  mimeType: string;
  byteSize: number;
  width: number;
  height: number;
}

export async function compressImageForStorage(
  file: Blob,
  maxWidth = 1280,
  quality = 0.76
): Promise<CompressedImageResult> {
  const bitmapUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('이미지를 불러오지 못했습니다.'));
      el.src = bitmapUrl;
    });

    const ratio = img.width > maxWidth ? maxWidth / img.width : 1;
    let width = Math.max(1, Math.round(img.width * ratio));
    let height = Math.max(1, Math.round(img.height * ratio));

    const canvas = document.createElement('canvas');
    const drawToCanvas = (w: number, h: number) => {
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas 2D context unavailable');
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
    };

    drawToCanvas(width, height);

    let q = quality;
    let dataUrl = canvas.toDataURL('image/jpeg', q);
    // Keep comfortably under Firestore 900KB field limit
    while (dataUrl.length > 780_000 && q > 0.35) {
      q = Math.max(0.35, q - 0.1);
      dataUrl = canvas.toDataURL('image/jpeg', q);
    }
    // If still > 780KB (e.g. dense high-res scan), downscale dimensions iteratively
    let scaleAttempts = 0;
    while (dataUrl.length > 780_000 && scaleAttempts < 4 && width > 480) {
      width = Math.max(480, Math.round(width * 0.8));
      height = Math.max(360, Math.round(height * 0.8));
      drawToCanvas(width, height);
      dataUrl = canvas.toDataURL('image/jpeg', q);
      scaleAttempts++;
    }

    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('JPEG 변환 실패'))),
        'image/jpeg',
        q
      );
    });

    return {
      dataUrl,
      blob,
      mimeType: 'image/jpeg',
      byteSize: blob.size,
      width,
      height,
    };
  } finally {
    URL.revokeObjectURL(bitmapUrl);
  }
}

export async function runBrowserKoreanOcr(
  imageSource: Blob | string,
  onProgress?: (pct: number, statusText: string) => void
): Promise<ParsedOcrFields> {
  onProgress?.(8, 'OCR 엔진 모듈 불러오는 중...');
  const { createWorker } = await import('tesseract.js');
  const worker = await createWorker('kor+eng', 1, {
    logger: (m) => {
      if (m.status === 'loading tesseract core') onProgress?.(15, '문자 인식 코어 로딩 중...');
      else if (m.status === 'loading language traineddata')
        onProgress?.(32, '한국어·숫자 인식 모델 로딩 중...');
      else if (m.status === 'initializing api') onProgress?.(45, '인식 준비 중...');
      else if (m.status === 'recognizing text') {
        const pct = Math.min(95, Math.round(48 + (m.progress || 0) * 47));
        onProgress?.(pct, `서류 텍스트 추출 중 (${pct}%)...`);
      }
    },
  });

  try {
    const result = await worker.recognize(imageSource);
    const rawText = (result.data.text || '').trim();
    const confidence = Math.max(0, Math.min(1, (result.data.confidence || 0) / 100));
    onProgress?.(100, '자동 분류 및 세무장부 매핑 완료');
    return parseKoreanAuctionDocumentText(rawText, confidence);
  } finally {
    await worker.terminate();
  }
}

function parseKoreanMoney(numStr: string): number {
  const cleaned = numStr.replace(/[^\d]/g, '');
  if (!cleaned) return 0;
  const val = Number.parseInt(cleaned, 10);
  if (!Number.isFinite(val) || val > 50_000_000_000) return 0;
  return val;
}

export function parseKoreanAuctionDocumentText(rawText: string, baseConfidence = 0.7): ParsedOcrFields {
  const compact = rawText.replace(/\r/g, '\n');
  const lines = compact
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  const normalized = compact.replace(/\s+/g, ' ');

  // 1. Date extraction
  let transactionDate = todayISO();
  let dateConf = 0.35;
  const datePatterns = [
    /(20\d{2})\s*[.\-/년]\s*(0?[1-9]|1[0-2])\s*[.\-/월]\s*(0?[1-9]|[12]\d|3[01])/,
    /\b(\d{2})[.\-/](0?[1-9]|1[0-2])[.\-/](0?[1-9]|[12]\d|3[01])\b/,
  ];
  for (const pat of datePatterns) {
    const m = normalized.match(pat);
    if (m) {
      const y = m[1].length === 2 ? `20${m[1]}` : m[1];
      const mo = m[2].padStart(2, '0');
      const d = m[3].padStart(2, '0');
      transactionDate = `${y}-${mo}-${d}`;
      dateConf = 0.92;
      break;
    }
  }

  // 2. Business registration number
  let counterpartyBizNo = '';
  const bizMatch = normalized.match(/\b(\d{3})\s*[-]\s*(\d{2})\s*[-]\s*(\d{5})\b/);
  if (bizMatch) {
    counterpartyBizNo = `${bizMatch[1]}-${bizMatch[2]}-${bizMatch[3]}`;
  }

  // 3. Amounts (total, supply, VAT)
  let totalAmount = 0;
  let supplyAmount = 0;
  let vatAmount = 0;
  let amountConf = 0.3;

  const findLabeledAmount = (regex: RegExp): number => {
    for (const line of lines) {
      const m = line.match(regex);
      if (m && m[1]) {
        const val = parseKoreanMoney(m[1]);
        if (val >= 100) return val;
      }
    }
    const gm = normalized.match(regex);
    if (gm && gm[1]) {
      const val = parseKoreanMoney(gm[1]);
      if (val >= 100) return val;
    }
    return 0;
  };

  totalAmount = findLabeledAmount(
    /(?:합\s*계\s*금\s*액|총\s*결\s*제\s*금\s*액|승\s*인\s*금\s*액|납\s*부\s*금\s*액|납\s*부\s*세\s*액|이\s*체\s*금\s*액|합\s*계|총\s*액|결\s*제\s*금\s*액|TOTAL)\s*[:：]?\s*[₩\\]?\s*([\d,]{3,15})/i
  );
  supplyAmount = findLabeledAmount(
    /(?:공\s*급\s*가\s*액|공\s*급\s*가|과\s*세\s*표\s*준|물\s*품\s*가\s*액)\s*[:：]?\s*[₩\\]?\s*([\d,]{3,15})/i
  );
  // VAT is intentionally never auto-filled; user enters VAT manually when needed.
  vatAmount = 0;

  if (totalAmount > 0) {
    amountConf = 0.9;
  } else {
    // Fallback: pick largest plausible KRW formatted amount with comma
    const allMoneyMatches = [...normalized.matchAll(/(\d{1,3}(?:,\d{3})+)\s*원?/g)]
      .map((m) => parseKoreanMoney(m[1]))
      .filter((n) => n >= 1000 && n <= 20_000_000_000);
    if (allMoneyMatches.length > 0) {
      totalAmount = Math.max(...allMoneyMatches);
      amountConf = 0.68;
    }
  }

  // 4. Document & evidence type detection
  let evidenceType: EvidenceType = 'simple_receipt';
  let paymentMethod: PaymentMethod = 'other';
  let docCategory: DocCategory = 'etc';
  let suggestedCategory = '기타비용';
  let isDocumentOnly = false;
  let evidenceConf = 0.6;

  const has = (kw: RegExp) => kw.test(normalized);

  if (has(/매각\s*허가\s*결정|매각\s*결정\s*통지|대금\s*지급\s*기한|배당표|등기사항전부증명서|인도\s*명령/)) {
    evidenceType = 'tax_notice';
    paymentMethod = 'court';
    docCategory = 'auction_legal';
    suggestedCategory = '낙찰가/잔금';
    isDocumentOnly = !has(/영수증|납부|입금|보증금|잔금/);
    evidenceConf = 0.88;
  }

  if (has(/세금\s*계산서|전자\s*세금/)) {
    evidenceType = 'tax_invoice';
    paymentMethod = 'transfer';
    evidenceConf = 0.94;
  } else if (has(/신용\s*카드|카드\s*매출|승인\s*번호|할부|일시불|체크\s*카드/)) {
    evidenceType = 'credit_card';
    paymentMethod = 'card';
    evidenceConf = 0.92;
  } else if (has(/현금\s*영수증|지출\s*증빙/)) {
    evidenceType = 'cash_receipt';
    paymentMethod = 'cash';
    evidenceConf = 0.92;
  } else if (has(/취득세|등록\s*면허세|지방\s*교육세|지방세\s*납부|위택스|이택스/)) {
    evidenceType = 'tax_notice';
    paymentMethod = 'court';
    docCategory = 'tax_registration';
    suggestedCategory = '취득세·등록세';
    evidenceConf = 0.95;
  } else if (has(/계좌\s*이체|이체\s*확인증|송금\s*확인|출금\s*계좌/)) {
    evidenceType = 'transfer_agreement';
    paymentMethod = 'transfer';
    evidenceConf = 0.85;
  }

  // 5. Auction-specific category classification
  if (has(/취득세|등록\s*면허세|지방\s*교육세|농어촌\s*특별세/)) {
    suggestedCategory = '취득세·등록세';
    docCategory = 'tax_registration';
  } else if (has(/법무사|소유권\s*이전|등기\s*대행|등기\s*신청/)) {
    suggestedCategory = '법무사·등기비';
    docCategory = 'tax_registration';
  } else if (has(/국민\s*주택\s*채권|채권\s*할인|채권\s*매각|인지대|증지/)) {
    suggestedCategory = '국민주택채권';
    docCategory = 'tax_registration';
  } else if (has(/명도|이사비|강제\s*집행|집행관|인도\s*합의/)) {
    suggestedCategory = '명도·이사비';
    docCategory = 'eviction';
  } else if (has(/체납\s*관리비|미납\s*관리비/)) {
    suggestedCategory = '체납관리비';
    docCategory = 'eviction';
  } else if (has(/샷시|창호|보일러|배관|방수|확장|난방|설비|인테리어\s*공사/)) {
    suggestedCategory = '자본적지출(수리)';
    docCategory = 'repair';
  } else if (has(/도배|장판|청소|페인트|조명|도어락|싱크대|수리|철물/)) {
    suggestedCategory = '수익적지출(수선)';
    docCategory = 'repair';
  } else if (has(/대출\s*이자|경락\s*잔금\s*대출|원리금|이자\s*납부/)) {
    suggestedCategory = '대출이자';
    docCategory = 'holding_finance';
  } else if (has(/중개\s*보수|공인\s*중개사|복비/)) {
    suggestedCategory = '중개보수';
    docCategory = 'holding_finance';
  } else if (has(/화재\s*보험|자동차\s*보험|재산세|아파트\s*관리비/)) {
    suggestedCategory = '보유관리·보험';
    docCategory = 'holding_finance';
  } else if (has(/낙찰|입찰\s*보증금|매각\s*대금|경락\s*잔금/)) {
    suggestedCategory = '낙찰가/잔금';
    docCategory = 'auction_legal';
  }

  // Keep VAT at 0 (no auto-splitting); align supplyAmount with totalAmount.
  if (totalAmount > 0) {
    supplyAmount = totalAmount;
    vatAmount = 0;
  } else if (supplyAmount > 0) {
    totalAmount = supplyAmount;
    vatAmount = 0;
    amountConf = 0.85;
  }

  // 6. Counterparty extraction
  let counterpartyName = '';
  let counterpartyConf = 0.35;
  const labelCounterparty = normalized.match(
    /(?:상\s*호|가\s*맹\s*점\s*명?|공\s*급\s*자|수\s*취\s*인|징\s*수\s*기\s*관|발\s*행\s*처)\s*[:：]?\s*([가-힣A-Za-z0-9()㈜\s]{2,26})/
  );
  if (labelCounterparty && labelCounterparty[1]) {
    counterpartyName = labelCounterparty[1]
      .replace(/(?:대표자|사업자|등록번호|주소|전화|일자).*$/, '')
      .trim();
    counterpartyConf = 0.85;
  } else {
    const orgLine = lines.find((l) =>
      /(구청|시청|군청|법원|법무사|은행|인테리어|설비|건재|공인중개사|사무소|주식회사|\(주\)|㈜)/.test(l)
    );
    if (orgLine) {
      counterpartyName = orgLine.slice(0, 32).trim();
      counterpartyConf = 0.72;
    }
  }

  const lineItemsSummary = lines.slice(0, 4).join(' / ').slice(0, 180);

  return {
    rawText,
    overallConfidence: Number(((baseConfidence + dateConf + amountConf + evidenceConf) / 4).toFixed(2)),
    fieldConfidence: {
      transactionDate: dateConf,
      counterpartyName: counterpartyConf,
      totalAmount: amountConf,
      evidenceType: evidenceConf,
    },
    transactionDate,
    counterpartyName,
    counterpartyBizNo,
    supplyAmount,
    vatAmount,
    totalAmount,
    paymentMethod,
    evidenceType,
    docCategory,
    suggestedCategory,
    lineItemsSummary,
    isDocumentOnly,
  };
}

/**
 * Generates a realistic Korean receipt image on Canvas so desktop users can test
 * the real Tesseract.js OCR + auto-bookkeeping + PDF pipeline immediately.
 */
export async function generateSampleReceiptBlob(
  kind: 'acquisition_tax' | 'interior_invoice'
): Promise<{ blob: Blob; filename: string }> {
  const canvas = document.createElement('canvas');
  canvas.width = 900;
  canvas.height = 1120;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');

  ctx.fillStyle = '#FCFBF8';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.strokeStyle = '#1E293B';
  ctx.lineWidth = 3;
  ctx.strokeRect(48, 48, 804, 1024);

  ctx.fillStyle = '#0F172A';
  ctx.textAlign = 'center';

  if (kind === 'acquisition_tax') {
    ctx.font = 'bold 42px "Noto Sans KR", sans-serif';
    ctx.fillText('지방세(취득세) 납부확인서', 450, 145);
    ctx.font = '24px "Noto Sans KR", sans-serif';
    ctx.fillStyle = '#475569';
    ctx.fillText('위택스(Wetax) 전자납부 영수증', 450, 195);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#0F172A';
    ctx.font = '28px "Noto Sans KR", sans-serif';
    const rows: [string, string][] = [
      ['징수기관:', '서울특별시 강남구청'],
      ['납부일자:', todayISO()],
      ['세목:', '취득세 및 지방교육세 (경매 취득)'],
      ['과세표준:', '350,000,000원'],
      ['취득세액:', '3,500,000원'],
      ['지방교육세:', '350,000원'],
      ['합계금액:', '3,850,000원'],
      ['납부방법:', '은행 전자납부 완료'],
    ];
    let y = 300;
    for (const [k, v] of rows) {
      ctx.font = 'bold 28px "Noto Sans KR", sans-serif';
      ctx.fillText(k, 96, y);
      ctx.font = '28px "Noto Sans KR", sans-serif';
      ctx.fillText(v, 310, y);
      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(96, y + 24);
      ctx.lineTo(804, y + 24);
      ctx.stroke();
      y += 78;
    }
  } else {
    ctx.font = 'bold 42px "Noto Sans KR", sans-serif';
    ctx.fillText('전자세금계산서 (공급받는자용)', 450, 145);
    ctx.font = '24px "Noto Sans KR", sans-serif';
    ctx.fillStyle = '#475569';
    ctx.fillText('국세청 홈택스 전송 완료', 450, 195);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#0F172A';
    const rows: [string, string][] = [
      ['상호:', '한강창호설비 인테리어'],
      ['사업자등록번호:', '214-86-54321'],
      ['작성일자:', todayISO()],
      ['품목:', '거실 이중창 샷시 및 보일러 배관 교체공사'],
      ['공급가액:', '4,500,000원'],
      ['부가가치세:', '450,000원'],
      ['합계금액:', '4,950,000원'],
      ['결제수단:', '계좌이체'],
    ];
    let y = 300;
    for (const [k, v] of rows) {
      ctx.font = 'bold 28px "Noto Sans KR", sans-serif';
      ctx.fillText(k, 96, y);
      ctx.font = '28px "Noto Sans KR", sans-serif';
      ctx.fillText(v, 330, y);
      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(96, y + 24);
      ctx.lineTo(804, y + 24);
      ctx.stroke();
      y += 78;
    }
  }

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('샘플 생성 실패'))), 'image/jpeg', 0.92);
  });

  return {
    blob,
    filename:
      kind === 'acquisition_tax' ? 'sample_취득세납부확인서.jpg' : 'sample_샷시보일러_세금계산서.jpg',
  };
}

export interface ParsedCaseNotice {
  rawText: string;
  confidence: number;
  detectedSource: 'tankauction' | 'ggauction' | 'onbid' | 'court_notice' | 'general';
  saleType: 'auction' | 'public_sale';
  assetType: 'real_estate' | 'vehicle' | 'movable' | 'other';
  propertySubtype?: 'apartment' | 'villa' | 'officetel' | 'commercial' | 'land' | 'other';
  exclusiveAreaSqm?: number;
  caseNumber: string;
  courtName: string;
  address: string;
  title: string;
  winningBidAmount: number;
  minimumBidAmount: number;
  appraisalAmount: number;
  depositAmount: number;
  bidDate: string;
  balanceDueDate: string;
  extractedCount: number;
}

function extractIsoDateFromMatch(text: string): string {
  const m = text.match(
    /(20\d{2})\s*[.\-/년]\s*(1[0-2]|0?[1-9])\s*[.\-/월]\s*(3[01]|[12]\d|0?[1-9])(?!\d)/
  );
  if (!m) return '';
  return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
}

/**
 * Parses both plain comma numbers ("416,000,000원") and Korean unit shorthand
 * common on TankAuction/GGAuction ("5억 2,000만원", "4억1,600만", "3,850만원", "5.2억").
 */
export function parseFlexibleKoreanAmount(raw: string): number {
  const s = raw.replace(/\s+/g, '');
  if (!s) return 0;

  // Korean shorthand with 억 / 만 / 천
  if (/[억만]/.test(s)) {
    let total = 0;
    const eokMatch = s.match(/(\d+(?:\.\d+)?)억/);
    if (eokMatch) {
      total += Math.round(Number.parseFloat(eokMatch[1]) * 100_000_000);
    }
    const afterEok = eokMatch ? s.slice(s.indexOf('억') + 1) : s;
    const manMatch = afterEok.match(/([\d,]+(?:\.\d+)?)만/);
    if (manMatch) {
      const manVal = Number.parseFloat(manMatch[1].replace(/,/g, ''));
      if (Number.isFinite(manVal)) total += Math.round(manVal * 10_000);
    }
    const afterMan = manMatch ? afterEok.slice(afterEok.indexOf('만') + 1) : afterEok;
    const cheonMatch = afterMan.match(/([\d,]+)천/);
    if (cheonMatch) {
      const chVal = Number.parseInt(cheonMatch[1].replace(/,/g, ''), 10);
      if (Number.isFinite(chVal)) total += chVal * 1_000;
    } else if (!manMatch && eokMatch) {
      // Handle "4억 1600" style where 만 is omitted after 억
      const remDigits = afterEok.match(/^([\d,]{3,4})(?:원|$)/);
      if (remDigits) {
        const remVal = Number.parseInt(remDigits[1].replace(/,/g, ''), 10);
        if (Number.isFinite(remVal)) total += remVal * 10_000;
      }
    }
    if (total > 0 && total <= 50_000_000_000) return total;
  }

  return parseKoreanMoney(s);
}

const SHORT_COURT_ALIASES: Array<[RegExp, string]> = [
  [/서울중앙(?:\s*\d*계)?/, '서울중앙지방법원'],
  [/서울동부(?:\s*\d*계)?/, '서울동부지방법원'],
  [/서울남부(?:\s*\d*계)?/, '서울남부지방법원'],
  [/서울북부(?:\s*\d*계)?/, '서울북부지방법원'],
  [/서울서부(?:\s*\d*계)?/, '서울서부지방법원'],
  [/성남지원/, '수원지방법원 성남지원'],
  [/안양지원/, '수원지방법원 안양지원'],
  [/안산지원/, '수원지방법원 안산지원'],
  [/평택지원/, '수원지방법원 평택지원'],
  [/여주지원/, '수원지방법원 여주지원'],
  [/부천지원/, '인천지방법원 부천지원'],
  [/고양지원/, '의정부지방법원 고양지원'],
  [/남양주지원/, '의정부지방법원 남양주지원'],
  [/천안지원/, '대전지방법원 천안지원'],
  [/서산지원/, '대전지방법원 서산지원'],
  [/홍성지원/, '대전지방법원 홍성지원'],
  [/부산동부|동부지원(?=.*부산)/, '부산지방법원 동부지원'],
  [/부산서부|서부지원(?=.*부산)/, '부산지방법원 서부지원'],
  [/대구서부/, '대구지방법원 서부지원'],
  [/포항지원/, '대구지방법원 포항지원'],
  [/김천지원/, '대구지방법원 김천지원'],
  [/순천지원/, '광주지방법원 순천지원'],
  [/목포지원/, '광주지방법원 목포지원'],
  [/군산지원/, '전주지방법원 군산지원'],
  [/마산지원/, '창원지방법원 마산지원'],
  [/진주지원/, '창원지방법원 진주지원'],
  [/통영지원/, '창원지방법원 통영지원'],
  [/밀양지원/, '창원지방법원 밀양지원'],
  [/거창지원/, '창원지방법원 거창지원'],
];

const UI_BUTTON_CUTOFF_RE =
  /\s*(?:도로명\s*검색|도로명\s*보기|도로명\s*주소|지번\s*검색|지번\s*주소|다음\s*지도|네이버\s*지도|카카오\s*맵|카카오\s*지도|구글\s*지도|구글\s*맵|지도\s*보기|지적도|위성\s*지도|스카이뷰|로드뷰|거리뷰|주소\s*복사|실거래가|등기부\s*열람|등기부\s*등본|건축물\s*대장|주변\s*시세|주변\s*낙찰|인근\s*낙찰|관심\s*물건|물건\s*보기|인쇄|새\s*주소).*$/i;

const UI_MAP_JUNK_RE =
  /\s*(?:도로명검색|도로명보기|도로명주소|지번검색|다음지도|네이버지도|카카오맵|카카오지도|구글지도|구글맵|지도보기|지적도|위성지도|스카이뷰|로드뷰|거리뷰|주소복사|실거래가|지도|복사|검색)(?:\s+(?:도로명검색|도로명보기|도로명주소|지번검색|다음지도|네이버지도|카카오맵|카카오지도|구글지도|구글맵|지도보기|지적도|위성지도|스카이뷰|로드뷰|거리뷰|주소복사|실거래가|지도|복사|검색))*\s*$/g;

function cleanExtractedAddress(rawLine: string): string {
  return rawLine
    .replace(
      /^(?:\[?(?:물\s*건\s*소\s*재\s*지|부\s*동\s*산\s*의\s*표\s*시|소\s*재\s*지|새\s*주\s*소|도\s*로\s*명\s*주\s*소|도\s*로\s*명|지\s*번\s*주\s*소|주\s*소)\]?\s*[:：]?\s*)+/,
      ''
    )
    .replace(UI_BUTTON_CUTOFF_RE, '')
    .replace(UI_MAP_JUNK_RE, '')
    .replace(/\s*\(\s*도로명[^)]*\)\s*$/i, '')
    .replace(/\s*\(도로명.*$/, '')
    .replace(/\s*\[(?:도로명|지번|지도|검색)[^\]]*\]\s*$/gi, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 140);
}

export function parseAuctionCaseNoticeText(rawText: string, confidence = 0.85): ParsedCaseNotice {
  const compact = rawText.replace(/\r/g, '\n');
  const lines = compact
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  // Pair adjacent lines to handle HTML table copy-paste where <th>Label</th>\n<td>Value</td> splits onto 2~3 lines
  const pairedLines: string[] = [];
  const multiLines: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    pairedLines.push(lines[i]);
    multiLines.push(lines[i]);
    if (i + 1 < lines.length) {
      const p2 = `${lines[i]} ${lines[i + 1]}`;
      pairedLines.push(p2);
      multiLines.push(p2);
    }
    if (i + 2 < lines.length) {
      multiLines.push(`${lines[i]} ${lines[i + 1]} ${lines[i + 2]}`);
    }
  }
  const normalized = compact.replace(/\s+/g, ' ');
  const noSpaceText = normalized.replace(/\s+/g, '');

  const isPublicSale = /온비드|한국자산관리공사|공매|물건관리번호|매각결정통지|압류재산/.test(noSpaceText);
  const isGgOrPortalAuction =
    /지지옥션|굿옥션|옥션원|스피드옥션|경매마당|다음지도|네이버지도|새주소|물건종별|도로명검색/.test(noSpaceText);
  const isTankAuction = /탱크옥션|tankauction|최고가매수|매각물건명세|유찰\d+회/.test(noSpaceText);
  const saleType: 'auction' | 'public_sale' = isPublicSale ? 'public_sale' : 'auction';

  const detectedSource: ParsedCaseNotice['detectedSource'] = isPublicSale
    ? 'onbid'
    : isTankAuction
      ? 'tankauction'
      : isGgOrPortalAuction
        ? 'ggauction'
        : /매각허가결정/.test(noSpaceText)
          ? 'court_notice'
          : 'general';

  // Asset type & real-estate subtype
  let assetType: 'real_estate' | 'vehicle' | 'movable' | 'other' = 'real_estate';
  let propertySubtype: ParsedCaseNotice['propertySubtype'] = undefined;

  if (/자동차|차량번호|승용차|화물차|중기|건설기계/.test(noSpaceText)) {
    assetType = 'vehicle';
  } else if (/유체동산|기계기구|산업장비/.test(noSpaceText)) {
    assetType = 'movable';
  } else {
    assetType = 'real_estate';
    if (/아파트|주상복합/.test(noSpaceText)) propertySubtype = 'apartment';
    else if (/오피스텔/.test(noSpaceText)) propertySubtype = 'officetel';
    else if (/다세대|빌라|연립|단독주택|다가구|근린주택/.test(noSpaceText)) propertySubtype = 'villa';
    else if (/근린|상가|점포|공장|창고|업무시설|지식산업센터|숙박|모텔/.test(noSpaceText))
      propertySubtype = 'commercial';
    else if (/(?:대지|임야|토지|잡종지|농지|전답)/.test(noSpaceText) && !/건물면적|전용면적|전유면적|전유부분/.test(noSpaceText))
      propertySubtype = 'land';
  }

  // Exclusive / Building area (㎡) — strictly prioritizes 전용/전유/건물 and NEVER captures 대지권/토지/공급/계약 area!
  let exclusiveAreaSqm: number | undefined;
  const LAND_AREA_PREFIX_RE = /(?:대\s*지\s*권|대\s*지|토\s*지|임\s*야|공\s*급|계\s*약|연\s*면\s*적)/;

  const tryExtractArea = (sourceLines: string[], re: RegExp): number | undefined => {
    for (const l of sourceLines) {
      // Remove any leading land/대지권 segment on the same line before matching building/exclusive area
      const m = l.match(re);
      if (m && m[1]) {
        const matchIdx = m.index ?? 0;
        const matchedText = m[0];
        // Guard against crossing from a building label over a land label (e.g. "건물... 대지권 35.12㎡")
        if (LAND_AREA_PREFIX_RE.test(matchedText)) continue;
        // Guard against matching a number immediately preceded by 대지권/토지
        const beforeNum = l.slice(Math.max(0, matchIdx - 12), matchIdx);
        if (/(?:대\s*지\s*권|토\s*지)\s*$/.test(beforeNum)) continue;
        const val = Number.parseFloat(m[1]);
        if (Number.isFinite(val) && val > 0 && val < 100_000) {
          return val;
        }
      }
    }
    return undefined;
  };

  // Tier 1: Explicit 전용면적 / 전유면적 / 전유부분 / 건물(전용)
  const exclusiveStrictRe =
    /(?:전\s*용\s*면\s*적|전\s*유\s*면\s*적|전\s*유\s*부\s*분|전\s*용\s*부\s*분|건\s*물\s*\(\s*전\s*용\s*\)|전\s*용)\s*(?:\([^)]{1,20}\))?\s*[:：]?\s*(\d{1,4}(?:\.\d{1,2})?)\s*(?:㎡|m2|m²|제곱미터)/i;
  // Tier 2: 건물면적 / 건물 (excluding 대지권/토지)
  const buildingAreaRe =
    /(?:건\s*물\s*면\s*적|건\s*물\s*총\s*면\s*적|건\s*물)\s*(?:\([^)]{1,20}\))?\s*[:：]?\s*(\d{1,4}(?:\.\d{1,2})?)\s*(?:㎡|m2|m²|제곱미터)/i;

  exclusiveAreaSqm =
    tryExtractArea(lines, exclusiveStrictRe) ??
    tryExtractArea(pairedLines, exclusiveStrictRe) ??
    tryExtractArea(lines, buildingAreaRe) ??
    tryExtractArea(pairedLines, buildingAreaRe);

  // Tier 3: Safe fallback scanning all "XX.XX㎡ (YY평)" matches while strictly skipping 대지권/토지/공급/계약
  if (!exclusiveAreaSqm) {
    const allAreaMatches = Array.from(
      normalized.matchAll(/(\d{1,4}(?:\.\d{1,2})?)\s*(?:㎡|m²|m2)\s*(?:\(\s*\d{1,4}(?:\.\d{1,2})?\s*평\s*\))?/gi)
    );
    for (const am of allAreaMatches) {
      const idx = am.index ?? 0;
      const prefix = normalized.slice(Math.max(0, idx - 22), idx);
      if (LAND_AREA_PREFIX_RE.test(prefix)) continue;
      const val = Number.parseFloat(am[1]);
      if (Number.isFinite(val) && val > 5 && val < 100_000) {
        exclusiveAreaSqm = val;
        break;
      }
    }
  }

  // Case number (supports "2024타경37338", "2026타경12345[1]", "2024 타경 37338 (1)", Onbid "2026-01234-001")
  let caseNumber = '';
  const auctionCaseMatch = normalized.match(/(20\d{2})\s*타\s*경\s*(\d{2,7})(?:\s*[\[(](\d{1,3})[\])])?/);
  const onbidCaseMatch = normalized.match(/(20\d{2}\s*[-]\s*\d{4,6}\s*[-]\s*\d{2,4})/);
  if (auctionCaseMatch) {
    caseNumber = auctionCaseMatch[3]
      ? `${auctionCaseMatch[1]}타경${auctionCaseMatch[2]}(${auctionCaseMatch[3]})`
      : `${auctionCaseMatch[1]}타경${auctionCaseMatch[2]}`;
  } else if (onbidCaseMatch) {
    caseNumber = onbidCaseMatch[1].replace(/\s+/g, '');
  }

  // Court / Agency name (supports fully spaced legal headers like "창 원 지 방 법 원 진 주 지 원" & short aliases)
  let courtName = '';
  const fullCourtMatch = noSpaceText.match(/([가-힣]{2,6}지방법원)([가-힣]{2,5}지원)?/);
  if (fullCourtMatch) {
    courtName = fullCourtMatch[2]
      ? `${fullCourtMatch[1]} ${fullCourtMatch[2]}`
      : fullCourtMatch[1];
  } else if (isPublicSale) {
    courtName = '한국자산관리공사 (온비드)';
  } else {
    for (const [re, resolvedCourt] of SHORT_COURT_ALIASES) {
      if (re.test(noSpaceText) || re.test(normalized)) {
        courtName = resolvedCourt;
        break;
      }
    }
  }

  // Property address (handles spaced "소 재 지" / "새 주 소" and strips 도로명검색 + map button text)
  let address = '';
  const provinceRe =
    /(?:서울(?:특별시)?|경기(?:도)?|인천(?:광역시)?|부산(?:광역시)?|대구(?:광역시)?|대전(?:광역시)?|광주(?:광역시)?|울산(?:광역시)?|세종(?:특별자치시)?|강원(?:특별자치도|도)?|충북|충청북도|충남|충청남도|전북|전북특별자치도|전라북도|전남|전라남도|경북|경상북도|경남|경상남도|제주(?:특별자치도)?)/;
  const isAddrCandidate = (l: string) =>
    provinceRe.test(l) &&
    /(?:구|시|군|로|길|동|읍|면)/.test(l) &&
    !/지방법원|지원\s*매각기일|전화\s*:/.test(l);
  const singleAddrLines = lines.filter(isAddrCandidate);
  const candidateAddrLines = singleAddrLines.length > 0 ? singleAddrLines : pairedLines.filter(isAddrCandidate);
  const bestAddrLine =
    candidateAddrLines.find((l) => /소\s*재\s*지|물\s*건\s*소\s*재\s*지|부\s*동\s*산\s*의\s*표\s*시/.test(l)) ||
    candidateAddrLines.find((l) => /새\s*주\s*소|도\s*로\s*명|지\s*번|주\s*소/.test(l)) ||
    candidateAddrLines[0] ||
    '';
  if (bestAddrLine) {
    const cleaned = cleanExtractedAddress(bestAddrLine);
    const provIdx = cleaned.search(provinceRe);
    address = provIdx > 0 ? cleaned.slice(provIdx).trim() : cleaned;
  }

  const amountToken = String.raw`(?:금\s*)?[₩￦\\]?\s*((?:\d+(?:\.\d+)?\s*억(?:\s*[\d,]+(?:\.\d+)?\s*만)?(?:\s*[\d,]+\s*천)?)|(?:[\d,]+(?:\.\d+)?\s*만(?:\s*[\d,]+\s*천)?)|(?:[\d,]{5,15}))\s*원?`;
  // ONLY skip ratio/round annotations like "(70%)", "(76.8%)", "(10%)", "(1차)", "70%" — NEVER swallow a money amount like "(142,100,000원)"!
  const optionalRatioGap = String.raw`(?:\s*(?:\([^)]{1,18}?(?:%|차|비율)[^)]*\)|\d{1,3}(?:\.\d+)?%|\d+차))*`;

  const findAmountByLabel = (labelPattern: string): number => {
    const re = new RegExp(`(?:${labelPattern})${optionalRatioGap}\\s*[:：]?\\s*\\(?\\s*${amountToken}`, 'i');
    for (const l of multiLines) {
      const m = l.match(re);
      if (m && m[1]) {
        const v = parseFlexibleKoreanAmount(m[1]);
        if (v >= 10_000) return v;
      }
    }
    const gm = normalized.match(re);
    if (gm && gm[1]) {
      const v = parseFlexibleKoreanAmount(gm[1]);
      if (v >= 10_000) return v;
    }
    return 0;
  };

  // Tier 1: Explicit winning bid labels (낙찰가 / 낙찰금액 / 낙찰가액 / 매각가격 / 매각대금 / 매각금액 / 매각결정가 / 최고가매수신고가격)
  let winningBidAmount = findAmountByLabel(
    String.raw`낙\s*찰\s*가\s*격|낙\s*찰\s*금\s*액|낙\s*찰\s*가\s*액|낙\s*찰\s*가|매\s*각\s*가\s*격|매\s*각\s*대\s*금|매\s*각\s*금\s*액|매\s*각\s*결\s*정\s*가(?:\s*격)?|매\s*각\s*허\s*가\s*가\s*격|매\s*각\s*가|최\s*고\s*가\s*매\s*수\s*신\s*고\s*가(?:\s*격)?|최\s*고\s*가\s*매\s*수(?:\s*가)?|최\s*고\s*가`
  );
  // Tier 2: Parenthesized court/portal sale result e.g. "매각(142,100,000원)" / "낙찰(1억 4,210만원)" / "매각 (142,100,000 / 76.8%)"
  if (!winningBidAmount) {
    const parenWinRe = new RegExp(`(?:매\\s*각|낙\\s*찰)\\s*\\(\\s*${amountToken}`, 'i');
    for (const l of multiLines) {
      if (/최\s*저\s*매\s*각|매\s*각\s*기\s*일|매\s*각\s*물\s*건|매\s*각\s*공\s*고/.test(l)) continue;
      const m = l.match(parenWinRe);
      if (m && m[1]) {
        const v = parseFlexibleKoreanAmount(m[1]);
        if (v >= 100_000) {
          winningBidAmount = v;
          break;
        }
      }
    }
  }
  // Tier 3: Auction schedule/result history row e.g. "2026.02.23  낙찰  142,100,000원" or "매각\n142,100,000원 (76.8%)"
  if (!winningBidAmount) {
    const historyWinRe = new RegExp(`(?:낙\\s*찰|매\\s*각)(?:\\s*결\\s*과)?${optionalRatioGap}\\s*[:：]?\\s*${amountToken}`, 'i');
    for (const l of pairedLines) {
      if (/최\s*저\s*매\s*각|매\s*각\s*기\s*일|매\s*각\s*물\s*건|매\s*각\s*결\s*정\s*일|매\s*각\s*결\s*정\s*기\s*일|매\s*각\s*공\s*고|매\s*각\s*장\s*소/.test(l)) continue;
      const m = l.match(historyWinRe);
      if (m && m[1]) {
        const v = parseFlexibleKoreanAmount(m[1]);
        if (v >= 100_000) {
          winningBidAmount = v;
          break;
        }
      }
    }
  }

  const appraisalAmount = findAmountByLabel(String.raw`감\s*정\s*평\s*가\s*액|감\s*정\s*가\s*격|감\s*정\s*가`);
  const minimumBidAmount = findAmountByLabel(
    String.raw`최\s*저\s*매\s*각\s*가\s*격|최\s*저\s*입\s*찰\s*가\s*격|최\s*저\s*가\s*격|최\s*저\s*가`
  );
  const depositAmount = findAmountByLabel(
    String.raw`입\s*찰\s*보\s*증\s*금|매\s*수\s*신\s*청\s*보\s*증\s*금|보\s*증\s*금`
  );

  // Dates (supports spaced Korean labels like "매 각 기 일", "대 금 지 급 기 한", scanning single lines first)
  let bidDate = '';
  let balanceDueDate = '';
  const extractLabeledDate = (sourceLines: string[], labelRe: RegExp): string => {
    for (const l of sourceLines) {
      const m = l.match(labelRe);
      if (m && m.index !== undefined) {
        const afterLabel = l.slice(m.index + m[0].length);
        const dt = extractIsoDateFromMatch(afterLabel) || extractIsoDateFromMatch(l);
        if (dt) return dt;
      }
    }
    return '';
  };
  const bidDateRe = /(?:매\s*각\s*기\s*일|입\s*찰\s*기\s*일|입\s*찰\s*일|낙\s*찰\s*일|매\s*각\s*결\s*정\s*일)/;
  const balDateRe = /(?:대\s*금\s*지\s*급\s*기\s*한|대\s*금\s*납\s*부\s*기\s*한|잔\s*금\s*납\s*부\s*기\s*한|납\s*부\s*기\s*한)/;
  bidDate = extractLabeledDate(lines, bidDateRe) || extractLabeledDate(pairedLines, bidDateRe);
  balanceDueDate = extractLabeledDate(lines, balDateRe) || extractLabeledDate(pairedLines, balDateRe);
  if (!bidDate) bidDate = extractIsoDateFromMatch(normalized) || todayISO();

  // Build concise title (strip province prefix & keep concise street/building info)
  let title = '';
  if (address) {
    title = address
      .replace(
        /^(?:서울특별시|서울시|경기도|인천광역시|부산광역시|대구광역시|대전광역시|광주광역시|울산광역시|세종특별자치시|강원특별자치도|강원도|충청북도|충청남도|전북특별자치도|전라북도|전라남도|경상북도|경상남도|제주특별자치도)\s+/,
        ''
      )
      .slice(0, 44);
  } else if (caseNumber) {
    title = `${caseNumber} 낙찰물건`;
  }

  let extractedCount = 0;
  if (caseNumber) extractedCount++;
  if (courtName) extractedCount++;
  if (address) extractedCount++;
  if (appraisalAmount > 0) extractedCount++;
  if (winningBidAmount > 0) extractedCount++;
  if (minimumBidAmount > 0 && winningBidAmount === 0) extractedCount++;
  if (depositAmount > 0) extractedCount++;
  if (exclusiveAreaSqm) extractedCount++;
  if (bidDate && bidDate !== todayISO()) extractedCount++;

  return {
    rawText,
    confidence,
    detectedSource,
    saleType,
    assetType,
    propertySubtype,
    exclusiveAreaSqm,
    caseNumber,
    courtName,
    address,
    title,
    winningBidAmount,
    minimumBidAmount,
    appraisalAmount,
    depositAmount:
      depositAmount ||
      (winningBidAmount > 0
        ? Math.round(winningBidAmount * 0.1)
        : minimumBidAmount > 0
          ? Math.round(minimumBidAmount * 0.1)
          : 0),
    bidDate,
    balanceDueDate,
    extractedCount,
  };
}

export const SAMPLE_TANKAUCTION_TEXT = `탱크옥션 물건상세
수원지방법원 성남지원 경매3계
사건번호: 2026타경45821[1]
물건종류: 아파트
소재지: 경기도 성남시 분당구 정자동 178-1 파크뷰 602동 1502호
전용면적: 84.92㎡ (25.69평)
감정가: 5억 2,000만원
최저가: 3억 6,400만원 (70%)
낙찰가: 4억 1,600만원 (80%)
입찰보증금 (10%): 4,160만원
매각기일: ${todayISO()}
대금지급기한: 2027-02-09`;

export async function runCaseNoticeOcr(
  imageSource: Blob | string,
  onProgress?: (pct: number, statusText: string) => void
): Promise<ParsedCaseNotice> {
  onProgress?.(10, '결정문 OCR 엔진 모듈 불러오는 중...');
  const { createWorker } = await import('tesseract.js');
  const worker = await createWorker('kor+eng', 1, {
    logger: (m) => {
      if (m.status === 'loading tesseract core') onProgress?.(20, '문자 인식 코어 로딩 중...');
      else if (m.status === 'loading language traineddata')
        onProgress?.(38, '한국어 모델 로딩 중...');
      else if (m.status === 'recognizing text') {
        const pct = Math.min(95, Math.round(48 + (m.progress || 0) * 47));
        onProgress?.(pct, `매각결정문 분석 중 (${pct}%)...`);
      }
    },
  });

  try {
    const result = await worker.recognize(imageSource);
    const rawText = (result.data.text || '').trim();
    const confidence = Math.max(0, Math.min(1, (result.data.confidence || 0) / 100));
    onProgress?.(100, '사건 정보 자동 추출 완료');
    return parseAuctionCaseNoticeText(rawText, confidence);
  } finally {
    await worker.terminate();
  }
}

/**
 * Unified court/onbid notice extractor supporting BOTH PDF files (direct text layer + scanned-PDF OCR fallback)
 * and image files (high-res OCR).
 */
export async function runCaseNoticeFileExtraction(
  fileBlob: Blob,
  filename = '',
  onProgress?: (pct: number, statusText: string) => void
): Promise<ParsedCaseNotice> {
  const isPdf =
    fileBlob.type === 'application/pdf' || filename.toLowerCase().endsWith('.pdf');

  if (isPdf) {
    onProgress?.(15, 'PDF 매각결정문 텍스트 레이어 읽는 중...');
    const pdfjsLib = await import('pdfjs-dist');
    pdfjsLib.GlobalWorkerOptions.workerSrc = '/pdfjs/pdf.worker.min.mjs';

    const ab = await fileBlob.arrayBuffer();
    const loadingTask = pdfjsLib.getDocument({
      data: new Uint8Array(ab),
      cMapUrl: '/pdfjs/cmaps/',
      cMapPacked: true,
      standardFontDataUrl: '/pdfjs/standard_fonts/',
    });
    const pdf = await loadingTask.promise;

    try {
      const pageCount = Math.min(pdf.numPages, 3);
      const extractedPages: string[] = [];

      for (let p = 1; p <= pageCount; p++) {
        const page = await pdf.getPage(p);
        const content = await page.getTextContent();
        // Group PDF text items into visual lines by rounded Y coordinate
        const lineBuckets = new Map<number, Array<{ x: number; str: string }>>();
        for (const item of content.items) {
          if (!('str' in item) || !item.str.trim()) continue;
          const tx = item.transform as number[];
          const x = tx?.[4] ?? 0;
          const y = Math.round((tx?.[5] ?? 0) / 4) * 4;
          const list = lineBuckets.get(y) || [];
          list.push({ x, str: item.str });
          lineBuckets.set(y, list);
        }
        const sortedY = Array.from(lineBuckets.keys()).sort((a, b) => b - a);
        const pageLines = sortedY.map((y) =>
          (lineBuckets.get(y) || [])
            .sort((a, b) => a.x - b.x)
            .map((it) => it.str)
            .join(' ')
            .trim()
        );
        extractedPages.push(pageLines.join('\n'));
      }

      const combinedText = extractedPages.join('\n').trim();
      if (combinedText.replace(/\s+/g, '').length >= 25) {
        onProgress?.(100, 'PDF 결정문 텍스트 직접 추출 완료');
        return parseAuctionCaseNoticeText(combinedText, 0.99);
      }

      // Scanned image-only PDF -> render page 1 to HiDPI canvas and run OCR
      onProgress?.(30, '스캔된 PDF 이미지 변환 후 OCR 인식 준비 중...');
      const page1 = await pdf.getPage(1);
      const viewport = page1.getViewport({ scale: 2.0 });
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('PDF 캔버스 렌더링에 실패했습니다.');
      await page1.render({ canvasContext: ctx, viewport, canvas }).promise;
      const imgBlob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          (b) => (b ? resolve(b) : reject(new Error('PDF 페이지 이미지 변환 실패'))),
          'image/jpeg',
          0.9
        );
      });
      return runCaseNoticeOcr(imgBlob, onProgress);
    } finally {
      await loadingTask.destroy();
    }
  }

  // Regular photo/screenshot image -> high-legibility compression then OCR
  onProgress?.(8, '결정문 이미지 해상도 최적화 중...');
  const comp = await compressImageForStorage(fileBlob, 1800, 0.88);
  return runCaseNoticeOcr(comp.blob, onProgress);
}

export async function generateSampleCaseNoticeBlob(
  kind: 'court_auction' | 'onbid_public'
): Promise<{ blob: Blob; filename: string }> {
  const canvas = document.createElement('canvas');
  canvas.width = 920;
  canvas.height = 1140;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.strokeStyle = '#171717';
  ctx.lineWidth = 3;
  ctx.strokeRect(48, 48, 824, 1044);

  ctx.fillStyle = '#171717';
  ctx.textAlign = 'center';
  const today = todayISO();

  if (kind === 'court_auction') {
    ctx.font = 'bold 42px "Noto Sans KR", sans-serif';
    ctx.fillText('매 각 허 가 결 정 문', 460, 145);
    ctx.font = '24px "Noto Sans KR", sans-serif';
    ctx.fillStyle = '#525252';
    ctx.fillText('수원지방법원 성남지원 경매3계', 460, 195);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#171717';
    const rows: [string, string][] = [
      ['사건번호:', '2026타경45821'],
      ['물건소재지:', '경기도 성남시 분당구 정자동 178-1 파크뷰 602동'],
      ['감정평가액:', '520,000,000원'],
      ['매각가격:', '416,000,000원'],
      ['입찰보증금:', '41,600,000원'],
      ['매각기일:', today],
      ['대금지급기한:', '2027-02-09'],
    ];
    let y = 300;
    for (const [k, v] of rows) {
      ctx.font = 'bold 26px "Noto Sans KR", sans-serif';
      ctx.fillText(k, 90, y);
      ctx.font = '25px "Noto Sans KR", sans-serif';
      ctx.fillText(v, 280, y);
      ctx.strokeStyle = '#E5E5E5';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(90, y + 26);
      ctx.lineTo(830, y + 26);
      ctx.stroke();
      y += 86;
    }
  } else {
    ctx.font = 'bold 40px "Noto Sans KR", sans-serif';
    ctx.fillText('공매 매각결정통지서', 460, 145);
    ctx.font = '24px "Noto Sans KR", sans-serif';
    ctx.fillStyle = '#525252';
    ctx.fillText('한국자산관리공사 (온비드 압류재산 공매)', 460, 195);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#171717';
    const rows: [string, string][] = [
      ['물건관리번호:', '2026-08421-001'],
      ['물건소재지:', '부산광역시 해운대구 우동 센텀시티 오피스텔 1205호'],
      ['감정평가액:', '280,000,000원'],
      ['낙찰금액:', '215,000,000원'],
      ['입찰보증금:', '21,500,000원'],
      ['매각결정일:', today],
      ['대금납부기한:', '2027-01-25'],
    ];
    let y = 300;
    for (const [k, v] of rows) {
      ctx.font = 'bold 26px "Noto Sans KR", sans-serif';
      ctx.fillText(k, 90, y);
      ctx.font = '25px "Noto Sans KR", sans-serif';
      ctx.fillText(v, 280, y);
      ctx.strokeStyle = '#E5E5E5';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(90, y + 26);
      ctx.lineTo(830, y + 26);
      ctx.stroke();
      y += 86;
    }
  }

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('샘플 생성 실패'))), 'image/jpeg', 0.92);
  });
  return {
    blob,
    filename: kind === 'court_auction' ? 'sample_매각허가결정문.jpg' : 'sample_공매매각결정통지서.jpg',
  };
}

