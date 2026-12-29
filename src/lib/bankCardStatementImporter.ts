import type {
  AuctionCase,
  EvidenceType,
  ExpenditureNature,
  LedgerEntry,
  LedgerSection,
  PaymentMethod,
  UserProfile,
} from '../types/domain';
import {
  classifyAuctionExpense,
  findCategoryDef,
  type TransactionFlow,
} from './taxBookkeepingEngine';

export type StatementKind = 'bank' | 'card';
export type BusinessRelevance = 'high' | 'review' | 'personal_likely';

export interface ParsedStatementRow {
  rowId: string;
  sourceRowNumber: number;
  statementKind: StatementKind;
  transactionDate: string;
  flow: TransactionFlow;
  counterpartyName: string;
  counterpartyBizNo: string;
  description: string;
  totalAmount: number;
  supplyAmount: number;
  vatAmount: number;
  hasExplicitVat: boolean;
  paymentMethod: PaymentMethod;
  evidenceType: EvidenceType;
  auctionCategory: string;
  ledgerSection: LedgerSection;
  expenditureNature: ExpenditureNature;
  isVatDeductible: boolean;
  warningFlags: string[];
  caseId: string;
  isCancelled: boolean;
  isDuplicate: boolean;
  duplicateReason?: string;
  businessRelevance: BusinessRelevance;
  relevanceReason: string;
  debitAccountLabel: string;
  creditAccountLabel: string;
  vatAccountLabel: string;
  confidenceNote?: string;
  selected: boolean;
  memo: string;
}

export interface StatementParseResult {
  fileName: string;
  statementKind: StatementKind;
  detectedEncoding: 'xlsx' | 'utf-8' | 'euc-kr';
  headerRowIndex: number;
  detectedHeaders: string[];
  rows: ParsedStatementRow[];
  skippedRows: number;
  warnings: string[];
}

export interface StatementFileLike {
  name: string;
  arrayBuffer: () => Promise<ArrayBuffer>;
}

interface ColumnMap {
  date: number;
  counterparty: number;
  description: number;
  extraMemo: number;
  withdrawal: number;
  deposit: number;
  amount: number;
  vat: number;
  supply: number;
  status: number;
  bizNo: number;
  flowType: number;
}

const DATE_HEADERS = [
  '거래일시',
  '거래일자',
  '거래일',
  '이용일시',
  '이용일자',
  '이용일',
  '승인일시',
  '승인일자',
  '승인일',
  '매출일자',
  '매출일',
  '결제일자',
  '결제일',
  '사용일시',
  '사용일자',
  '일자',
  '날짜',
  'date',
];

const COUNTERPARTY_HEADERS = [
  '가맹점명',
  '이용가맹점',
  '가맹점',
  '거래처명',
  '거래처',
  '보낸분받는분',
  '받는분',
  '보내는분',
  '보낸분',
  '의뢰인',
  '상대방명',
  '상대방',
  '상대계좌명',
  '거래상대방',
  '입출금처',
  '상호',
  'merchant',
  'counterparty',
];

const DESC_HEADERS = [
  '기재내용',
  '거래내용',
  '적요내용',
  '통장표시내용',
  '내통장표시',
  '송금메모',
  '적요',
  '내용',
  '거래내역',
  '이용내역',
  '내역',
  '메모',
  '비고',
  '품목',
  'description',
  'memo',
];

const WITHDRAWAL_HEADERS = [
  '찾으신금액',
  '출금금액',
  '출금액',
  '출금',
  '지급금액',
  '지급액',
  '지급',
  '보내신금액',
  '출금(원)',
  'withdrawal',
  'debit',
];

const DEPOSIT_HEADERS = [
  '맡기신금액',
  '입금금액',
  '입금액',
  '입금',
  '받으신금액',
  '수입금액',
  '입금(원)',
  'deposit',
  'credit',
];

const AMOUNT_HEADERS = [
  '승인금액',
  '이용금액',
  '결제금액',
  '결제원금',
  '국내이용금액',
  '거래금액',
  '매출금액',
  '원화금액',
  '청구금액',
  '금액',
  '합계금액',
  '합계',
  'amount',
];

const VAT_HEADERS = ['부가세', '부가가치세', '세액', 'vat'];
const SUPPLY_HEADERS = ['공급가액', '공급가', 'supply'];
const STATUS_HEADERS = [
  '승인상태',
  '거래상태',
  '결제상태',
  '매입상태',
  '취소여부',
  '취소구분',
  '매출구분',
  '승인구분',
  '결제구분',
  '정상취소',
  '공제여부',
  '상태',
  'status',
];
const BIZNO_HEADERS = ['가맹점사업자번호', '사업자등록번호', '사업자번호', 'bizno'];
const FLOW_TYPE_HEADERS = ['입출금구분', '입출금', '입출구분', '입출', '거래구분', '구분', '거래종류'];

function normalizeHeaderToken(raw: string): string {
  return String(raw || '')
    .replace(/[\uFEFF\s_\-()[\]/:]/g, '')
    .toLowerCase();
}

function matchHeaderList(normalized: string, candidates: string[]): number {
  if (!normalized) return 0;
  for (const c of candidates) {
    const nc = normalizeHeaderToken(c);
    if (normalized === nc) return 3;
  }
  for (const c of candidates) {
    const nc = normalizeHeaderToken(c);
    if (nc.length >= 2 && normalized.includes(nc)) return 2;
  }
  return 0;
}

function detectDelimiter(sampleLines: string[]): string {
  const joined = sampleLines.slice(0, 15).join('\n');
  const tabCount = (joined.match(/\t/g) || []).length;
  const commaCount = (joined.match(/,/g) || []).length;
  const semiCount = (joined.match(/;/g) || []).length;
  if (tabCount > commaCount && tabCount >= 3) return '\t';
  if (semiCount > commaCount && semiCount >= 3) return ';';
  return ',';
}

/** RFC-4180 compliant CSV/TSV parser handling quoted commas and embedded newlines */
export function parseDelimitedText(text: string): string[][] {
  const cleaned = text.replace(/^\uFEFF/, '');
  const previewLines = cleaned.split(/\r?\n/).filter((l) => l.trim().length > 0);
  const delimiter = detectDelimiter(previewLines);

  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    if (inQuotes) {
      if (ch === '"') {
        if (cleaned[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(field.trim());
      field = '';
    } else if (ch === '\r') {
      if (cleaned[i + 1] === '\n') i++;
      row.push(field.trim());
      if (row.some((cell) => cell.length > 0)) rows.push(row);
      row = [];
      field = '';
    } else if (ch === '\n') {
      row.push(field.trim());
      if (row.some((cell) => cell.length > 0)) rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  row.push(field.trim());
  if (row.some((cell) => cell.length > 0)) rows.push(row);
  return rows;
}

function decodeTextWithKoreanFallback(bytes: Uint8Array): { text: string; encoding: 'utf-8' | 'euc-kr' } {
  const utf8 = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  const hasReplacement = utf8.includes('\uFFFD');
  const hasKoreanHeaderHint = /(거래|일자|일시|금액|출금|입금|가맹점|승인|적요|내용)/.test(utf8);

  if (!hasReplacement && hasKoreanHeaderHint) {
    return { text: utf8, encoding: 'utf-8' };
  }

  try {
    const euckr = new TextDecoder('euc-kr', { fatal: false }).decode(bytes);
    const euckrHasKorean = /(거래|일자|일시|금액|출금|입금|가맹점|승인|적요|내용|[가-힣]{2,})/.test(euckr);
    if (hasReplacement || (euckrHasKorean && !hasKoreanHeaderHint)) {
      return { text: euckr, encoding: 'euc-kr' };
    }
  } catch {
    // TextDecoder('euc-kr') unavailable in rare runtimes -> stay on UTF-8
  }
  return { text: utf8, encoding: 'utf-8' };
}

function excelCellToString(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    const y = value.getFullYear();
    const m = String(value.getMonth() + 1).padStart(2, '0');
    const d = String(value.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  if (typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    if ('result' in obj && obj.result !== undefined) {
      return excelCellToString(obj.result);
    }
    if (Array.isArray(obj.richText)) {
      return obj.richText.map((part) => String((part as { text?: string }).text || '')).join('').trim();
    }
    if (typeof obj.text === 'string') return obj.text.trim();
  }
  return String(value).trim();
}

async function parseXlsxGrid(buffer: ArrayBuffer): Promise<string[][]> {
  const ExcelJS = await import('exceljs');
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(buffer);
  } catch {
    throw new Error(
      '엑셀(.xlsx) 파일을 열 수 없습니다. 비밀번호(암호)가 설정된 은행·카드 파일이라면 엑셀에서 암호를 해제해 다시 저장(.xlsx 또는 .csv)한 뒤 올려 주세요.'
    );
  }
  const sheet = wb.worksheets.find((ws) => ws.rowCount > 0) || wb.worksheets[0];
  if (!sheet) return [];

  const grid: string[][] = [];
  sheet.eachRow({ includeEmpty: false }, (row) => {
    const vals: string[] = [];
    const maxCol = Math.max(row.cellCount, row.actualCellCount, 1);
    for (let c = 1; c <= maxCol; c++) {
      vals.push(excelCellToString(row.getCell(c).value));
    }
    if (vals.some((v) => v.length > 0)) {
      grid.push(vals);
    }
  });
  return grid;
}

function scoreHeaderRow(cells: string[]): { score: number; map: ColumnMap } {
  const map: ColumnMap = {
    date: -1,
    counterparty: -1,
    description: -1,
    extraMemo: -1,
    withdrawal: -1,
    deposit: -1,
    amount: -1,
    vat: -1,
    supply: -1,
    status: -1,
    bizNo: -1,
    flowType: -1,
  };

  let bestDateScore = 0;
  let bestCpScore = 0;
  let bestDescScore = 0;
  let bestWithdrawScore = 0;
  let bestDepositScore = 0;
  let bestAmountScore = 0;
  let bestVatScore = 0;
  let bestSupplyScore = 0;
  let bestStatusScore = 0;
  let bestBizScore = 0;
  let bestFlowScore = 0;

  for (let i = 0; i < cells.length; i++) {
    const norm = normalizeHeaderToken(cells[i]);
    if (!norm || norm.length > 24) continue;

    const ds = matchHeaderList(norm, DATE_HEADERS);
    if (ds > bestDateScore) {
      bestDateScore = ds;
      map.date = i;
    }

    const cps = matchHeaderList(norm, COUNTERPARTY_HEADERS);
    if (cps > bestCpScore) {
      bestCpScore = cps;
      map.counterparty = i;
    }

    const descs = matchHeaderList(norm, DESC_HEADERS);
    if (descs > bestDescScore) {
      bestDescScore = descs;
      map.description = i;
    } else if (descs >= 2 && map.extraMemo === -1 && i !== map.description && i !== map.counterparty) {
      map.extraMemo = i;
    }

    const ws = matchHeaderList(norm, WITHDRAWAL_HEADERS);
    if (ws > bestWithdrawScore) {
      bestWithdrawScore = ws;
      map.withdrawal = i;
    }

    const deps = matchHeaderList(norm, DEPOSIT_HEADERS);
    if (deps > bestDepositScore) {
      bestDepositScore = deps;
      map.deposit = i;
    }

    // Avoid matching 잔액 (balance) as transaction amount
    if (!norm.includes('잔액') && !norm.includes('balance') && !norm.includes('할부')) {
      const amts = matchHeaderList(norm, AMOUNT_HEADERS);
      if (amts > bestAmountScore) {
        bestAmountScore = amts;
        map.amount = i;
      }
    }

    const vs = matchHeaderList(norm, VAT_HEADERS);
    if (vs > bestVatScore) {
      bestVatScore = vs;
      map.vat = i;
    }

    const sups = matchHeaderList(norm, SUPPLY_HEADERS);
    if (sups > bestSupplyScore) {
      bestSupplyScore = sups;
      map.supply = i;
    }

    const sts = matchHeaderList(norm, STATUS_HEADERS);
    if (sts > bestStatusScore) {
      bestStatusScore = sts;
      map.status = i;
    }

    const bzs = matchHeaderList(norm, BIZNO_HEADERS);
    if (bzs > bestBizScore) {
      bestBizScore = bzs;
      map.bizNo = i;
    }

    const fls = matchHeaderList(norm, FLOW_TYPE_HEADERS);
    if (fls > bestFlowScore) {
      bestFlowScore = fls;
      map.flowType = i;
    }
  }

  // Prevent column collisions where withdrawal/deposit also matched generic amount
  if (map.amount === map.withdrawal || map.amount === map.deposit) {
    map.amount = -1;
    bestAmountScore = 0;
  }
  if (map.description === map.counterparty) {
    map.description = -1;
    bestDescScore = 0;
  }

  const hasMoneyCol = map.withdrawal >= 0 || map.deposit >= 0 || map.amount >= 0;
  const score =
    (map.date >= 0 ? bestDateScore * 4 : 0) +
    (hasMoneyCol ? 8 : 0) +
    bestWithdrawScore * 2 +
    bestDepositScore * 2 +
    bestAmountScore * 2 +
    bestCpScore * 2 +
    bestDescScore * 2 +
    bestVatScore +
    bestStatusScore;

  return { score: map.date >= 0 && hasMoneyCol ? score : 0, map };
}

export function normalizeKoreanDate(raw: string): string | null {
  const s = String(raw || '').trim();
  if (!s) return null;

  // YYYY-MM-DD / YYYY.MM.DD / YYYY/MM/DD (with optional time)
  const fullMatch = s.match(/(20\d{2}|19\d{2})[.\-/년\s]+(\d{1,2})[.\-/월\s]+(\d{1,2})/);
  if (fullMatch) {
    const y = Number(fullMatch[1]);
    const m = Number(fullMatch[2]);
    const d = Number(fullMatch[3]);
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }

  // Compact YYYYMMDD (e.g. 20260415 or 20260415143022)
  const compactMatch = s.match(/^(20\d{2})(\d{2})(\d{2})(?:\D|$|\d{4,6}$)/);
  if (compactMatch) {
    const y = Number(compactMatch[1]);
    const m = Number(compactMatch[2]);
    const d = Number(compactMatch[3]);
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }

  // Short YY.MM.DD
  const shortMatch = s.match(/^(\d{2})[.\-/](\d{1,2})[.\-/](\d{1,2})/);
  if (shortMatch) {
    const y = 2000 + Number(shortMatch[1]);
    const m = Number(shortMatch[2]);
    const d = Number(shortMatch[3]);
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }

  // Excel serial number (e.g. 46120 -> 2026-04-08)
  if (/^\d{5}(?:\.\d+)?$/.test(s)) {
    const serial = Math.floor(Number(s));
    if (serial >= 35000 && serial <= 65000) {
      const utcMs = (serial - 25569) * 86400 * 1000;
      const dt = new Date(utcMs);
      if (!Number.isNaN(dt.getTime())) {
        return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(
          dt.getUTCDate()
        ).padStart(2, '0')}`;
      }
    }
  }

  return null;
}

export function parseKoreanAmount(raw: string): number {
  const s = String(raw || '').trim();
  if (!s || s === '-' || s === '0') return 0;
  const isParenNeg = /^\(.*\)$/.test(s);
  const cleaned = s.replace(/[,\s원₩()]/g, '').replace(/KRW/gi, '');
  const n = Number(cleaned);
  if (!Number.isFinite(n)) return 0;
  const rounded = Math.round(n);
  return isParenNeg ? -Math.abs(rounded) : rounded;
}

function normalizeBizNo(raw: string): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length === 10) {
    return `${digits.slice(0, 3)}-${digits.slice(3, 5)}-${digits.slice(5)}`;
  }
  return '';
}

/** Auto-classify a Korean bank or card line into 부동산 장부's exact tax categories */
export function autoClassifyStatementText(
  flow: TransactionFlow,
  text: string,
  statementKind: StatementKind
): { auctionCategory: string; evidenceType: EvidenceType; paymentMethod: PaymentMethod; confidenceNote: string } {
  const hay = text.toLowerCase();

  if (flow === 'income') {
    const paymentMethod: PaymentMethod = statementKind === 'card' ? 'card' : 'transfer';
    const evidenceType: EvidenceType = statementKind === 'card' ? 'credit_card' : 'transfer_agreement';

    if (/(보증금|전세금|임대보증)/.test(hay)) {
      return {
        auctionCategory: '임대보증금 수령',
        evidenceType,
        paymentMethod,
        confidenceNote: '보증금 키워드 자동 인식 (소득 제외·부채)',
      };
    }
    if (/(월세|임대료|차임|임차료)/.test(hay)) {
      return {
        auctionCategory: '월세·임대료 수입',
        evidenceType,
        paymentMethod,
        confidenceNote: '월세·임대료 키워드 자동 인식',
      };
    }
    if (/(계약금|중도금|선수금)/.test(hay)) {
      return {
        auctionCategory: '계약금·중도금 수령',
        evidenceType,
        paymentMethod,
        confidenceNote: '계약금·중도금(선수금) 자동 인식',
      };
    }
    if (/(매도|양도|매각대금|매매잔금)/.test(hay)) {
      return {
        auctionCategory: '매도대금(양도/매각)',
        evidenceType,
        paymentMethod,
        confidenceNote: '매도·양도 대금 자동 인식',
      };
    }
    if (/(배당|공탁|출급|법원)/.test(hay)) {
      return {
        auctionCategory: '배당금·공탁금 수령',
        evidenceType: 'tax_notice',
        paymentMethod: 'court',
        confidenceNote: '배당금·공탁금 자동 인식',
      };
    }
    if (/(위약금|보상금|손해배상)/.test(hay)) {
      return {
        auctionCategory: '위약금·보상금',
        evidenceType,
        paymentMethod,
        confidenceNote: '위약금·보상금 자동 인식',
      };
    }
    if (/(관리비|공과금|수도|전기|원상복구)/.test(hay)) {
      return {
        auctionCategory: '관리비·공과금 정산수입',
        evidenceType,
        paymentMethod,
        confidenceNote: '관리비 정산수입 자동 인식',
      };
    }
    return {
      auctionCategory: '이자·환급·기타수입',
      evidenceType,
      paymentMethod,
      confidenceNote: '일반 입금 (필요 시 월세/매도대금으로 변경)',
    };
  }

  // ===== Expense Classification =====
  const defaultPaymentMethod: PaymentMethod = statementKind === 'card' ? 'card' : 'transfer';
  const defaultEvidenceType: EvidenceType = statementKind === 'card' ? 'credit_card' : 'transfer_agreement';

  if (/(취득세|등록면허세|등록세|지방교육세|농어촌특별세|위택스|wetax|이택스|etax|세무과|구청세입|시청세입)/.test(hay)) {
    return {
      auctionCategory: '취득세·등록세',
      evidenceType: 'tax_notice',
      paymentMethod: statementKind === 'card' ? 'card' : 'court',
      confidenceNote: '취득세·지방세 납부 자동 인식 (취득원가)',
    };
  }
  if (/(법무사|등기소|소유권이전|인터넷등기|등기수수료|등기비)/.test(hay)) {
    return {
      auctionCategory: '법무사·등기비',
      evidenceType: defaultEvidenceType,
      paymentMethod: defaultPaymentMethod,
      confidenceNote: '법무사·등기비 자동 인식 (취득원가)',
    };
  }
  if (/(국민주택채권|주택채권|채권할인|인지대|증지대|수입인지)/.test(hay)) {
    return {
      auctionCategory: '국민주택채권',
      evidenceType: 'tax_notice',
      paymentMethod: statementKind === 'card' ? 'card' : 'court',
      confidenceNote: '국민주택채권·인지대 자동 인식',
    };
  }
  if (/(명도|이사비|강제집행|집행관|인도명령|명도합의)/.test(hay)) {
    return {
      auctionCategory: '명도·이사비',
      evidenceType: defaultEvidenceType,
      paymentMethod: defaultPaymentMethod,
      confidenceNote: '명도·강제집행 비용 자동 인식',
    };
  }
  if (/(체납관리비|미납관리비|전소유자관리비)/.test(hay)) {
    return {
      auctionCategory: '체납관리비',
      evidenceType: defaultEvidenceType,
      paymentMethod: defaultPaymentMethod,
      confidenceNote: '체납관리비 대납 자동 인식',
    };
  }
  if (/(샷시|샤시|보일러|배관|방수|확장공사|난방공사|싱크대|창호|설비공사|리모델링|인테리어|건축자재)/.test(hay)) {
    return {
      auctionCategory: '자본적지출(수리)',
      evidenceType: defaultEvidenceType,
      paymentMethod: defaultPaymentMethod,
      confidenceNote: '자본적 지출(자산증가 수리) 자동 인식',
    };
  }
  if (/(도배|장판|페인트|청소|입주청소|철물|조명|전등|열쇠|도어락|수선|소모품|다이소|홈플러스|이마트|쿠팡)/.test(hay)) {
    return {
      auctionCategory: '수익적지출(수선)',
      evidenceType: defaultEvidenceType,
      paymentMethod: defaultPaymentMethod,
      confidenceNote: '수익적 지출(당기 수선비) 자동 인식',
    };
  }
  if (/(대출이자|이자납부|여신이자|경락잔금|주택담보|주담대|금융이자|대출수수료|근저당|원리금이자|이자)/.test(hay)) {
    return {
      auctionCategory: '대출이자',
      evidenceType: defaultEvidenceType,
      paymentMethod: defaultPaymentMethod,
      confidenceNote: '대출이자·금융비용 자동 인식',
    };
  }
  if (/(재산세|종합부동산세|종부세|관리비|아파트관리|화재보험|자동차보험|삼성화재|현대해상|db손해|kb손해|한전|한국전력|도시가스|수도요금|보험료)/.test(hay)) {
    return {
      auctionCategory: '보유관리·보험',
      evidenceType: /(재산세|종부세|종합부동산세)/.test(hay) ? 'tax_notice' : defaultEvidenceType,
      paymentMethod: defaultPaymentMethod,
      confidenceNote: '보유 관리비·보험·보유세 자동 인식',
    };
  }
  if (/(취득중개|매수중개|매입중개)/.test(hay)) {
    return {
      auctionCategory: '취득 중개보수',
      evidenceType: defaultEvidenceType,
      paymentMethod: defaultPaymentMethod,
      confidenceNote: '취득 중개보수(취득원가) 자동 인식',
    };
  }
  if (/(공인중개|중개사|중개사무소|부동산중개|복비|중개보수|중개수수료)/.test(hay)) {
    return {
      auctionCategory: '중개보수',
      evidenceType: defaultEvidenceType,
      paymentMethod: defaultPaymentMethod,
      confidenceNote: '공인중개사 중개보수 자동 인식',
    };
  }
  if (/(법원경매|매각대금|낙찰잔금|경매잔금|온비드|캠코|매매대금|매매잔금|법원보관금|경매보증금)/.test(hay)) {
    return {
      auctionCategory: '낙찰가/잔금',
      evidenceType: 'tax_notice',
      paymentMethod: statementKind === 'card' ? 'card' : 'court',
      confidenceNote: '낙찰가·매매잔금 자동 인식 (취득원가)',
    };
  }

  return {
    auctionCategory: '기타비용',
    evidenceType: defaultEvidenceType,
    paymentMethod: defaultPaymentMethod,
    confidenceNote: '일반 지출 (필요 시 세부 항목을 변경하세요)',
  };
}

function normalizeMatchName(s: string): string {
  return String(s || '')
    .toLowerCase()
    .replace(/[\s()[\]주식회사(주)·\-_]/g, '');
}

function findDuplicateEntry(
  candidate: {
    transactionDate: string;
    totalAmount: number;
    counterpartyName: string;
    description: string;
    flow: TransactionFlow;
  },
  existingEntries: LedgerEntry[]
): LedgerEntry | null {
  const candCp = normalizeMatchName(candidate.counterpartyName);
  const candDesc = normalizeMatchName(candidate.description);

  for (const e of existingEntries) {
    if (e.transactionDate !== candidate.transactionDate) continue;
    if (Math.abs(e.totalAmount - candidate.totalAmount) > 0) continue;
    const entryFlow: TransactionFlow = e.ledgerSection === 'income' ? 'income' : 'expense';
    if (entryFlow !== candidate.flow) continue;

    const exCp = normalizeMatchName(e.counterpartyName);
    const exDesc = normalizeMatchName(e.description);
    if (!candCp || !exCp) return e;
    if (candCp === exCp || candCp.includes(exCp) || exCp.includes(candCp)) return e;
    if (candDesc && exDesc && (candDesc.includes(exDesc) || exDesc.includes(candDesc))) return e;
  }
  return null;
}

const STRONG_REAL_ESTATE_BUSINESS_RE =
  /(취득세|등록세|등록면허세|지방교육세|농어촌특별세|위택스|wetax|이택스|etax|법무사|등기소|소유권이전|등기비|국민주택채권|주택채권|인지대|명도|강제집행|집행관|인도명령|체납관리비|샷시|샤시|보일러|배관|방수|창호|확장공사|난방공사|싱크대|설비공사|리모델링|인테리어|건축자재|도배|장판|입주청소|준공청소|철물|조명|도어락|수선|대출이자|경락잔금|주택담보|주담대|근저당|재산세|종부세|종합부동산세|화재보험|관리비|한전|한국전력|도시가스|수도요금|공인중개|중개보수|중개수수료|복비|법원경매|매각대금|낙찰|온비드|캠코|월세|임대료|보증금|전세금|임대보증|계약금|중도금|선수금|매도대금|양도|배당금|공탁금|임장|현장소모품|임대홍보|현수막|세무사|세무법인|홈택스|구청세입|시청세입)/i;

const PERSONAL_NON_BUSINESS_RE =
  /(배달의민족|배민|쿠팡이츠|요기요|스타벅스|투썸플레이스|이디야|메가커피|컴포즈커피|빽다방|할리스|커피빈|폴바셋|카페|gs25|세븐일레븐|이마트24|미니스톱|씨유편의점|편의점|\bcu\b|올리브영|미용실|헤어살롱|네일아트|피부과|성형외과|치과|한의원|의원|병원|약국|학원|유치원|어린이집|cgv|롯데시네마|메가박스|넷플릭스|유튜브프리미엄|디즈니플러스|스포티파이|멜론|골프장|스크린골프|백화점|면세점|아울렛|유니클로|자라|무신사|치킨|피자|맥도날드|버거킹|롯데리아|호프|포차|주점|노래방|키즈카페|헬스장|필라테스|개인용돈|생활비|가족송금|용돈|여행사|항공권|호텔|펜션|리조트|식비)/i;

/** Evaluate whether a bank/card line belongs to the real-estate business vs likely personal/household spending */
export function evaluateBusinessRelevance(params: {
  flow: TransactionFlow;
  auctionCategory: string;
  text: string;
}): { relevance: BusinessRelevance; reason: string } {
  const { flow, auctionCategory, text } = params;
  const isStrongBusinessText = STRONG_REAL_ESTATE_BUSINESS_RE.test(text);
  const isPersonalText = PERSONAL_NON_BUSINESS_RE.test(text);

  if (flow === 'income') {
    if (auctionCategory !== '이자·환급·기타수입' || isStrongBusinessText) {
      return { relevance: 'high', reason: '부동산 사업 수입 자동 확인' };
    }
    if (isPersonalText) {
      return { relevance: 'personal_likely', reason: '개인·가족 입금 의심 (사업 무관 자동 제외)' };
    }
    return { relevance: 'review', reason: '사업 관련 입금 여부 직접 확인 필요' };
  }

  if (isStrongBusinessText) {
    return { relevance: 'high', reason: '부동산 사업 관련 거래 자동 확인' };
  }
  if (isPersonalText) {
    return { relevance: 'personal_likely', reason: '개인·가사 지출 의심 (사업 무관 자동 제외)' };
  }
  if (auctionCategory !== '기타비용') {
    return { relevance: 'high', reason: '부동산 사업 경비·취득원가 자동 확인' };
  }
  return { relevance: 'review', reason: '사업 관련성 직접 확인 필요' };
}

function fmtWonPreview(amount: number): string {
  return `${Math.round(Math.max(0, amount)).toLocaleString('ko-KR')}원`;
}

/** Build exact Korean double-entry debit/credit account preview matching buildDoubleEntryPackage */
export function buildStatementJournalPreview(params: {
  flow: TransactionFlow;
  ledgerSection: LedgerSection;
  auctionCategory: string;
  paymentMethod: PaymentMethod;
  totalAmount: number;
  supplyAmount: number;
  vatAmount: number;
  isVatDeductible: boolean;
  targetCase?: AuctionCase;
}): { debitAccountLabel: string; creditAccountLabel: string; vatAccountLabel: string } {
  const {
    flow,
    ledgerSection,
    auctionCategory,
    paymentMethod,
    totalAmount,
    supplyAmount,
    vatAmount,
    isVatDeductible,
    targetCase,
  } = params;

  const settlement =
    paymentMethod === 'cash'
      ? '101 현금'
      : paymentMethod === 'card'
        ? flow === 'income'
          ? '108 외상매출금(카드)'
          : '253 미지급금(신용카드)'
        : '103 보통예금';

  if (flow === 'income' || ledgerSection === 'income') {
    let creditAcct = '401 매출(자산매도·양도수익)';
    switch (auctionCategory) {
      case '계약금·중도금 수령':
        creditAcct = '259 선수금(매도계약금·중도금)';
        break;
      case '임대보증금 수령':
      case '보증금·간주임대료':
        creditAcct = '295 임대보증금';
        break;
      case '간주임대료 정산':
        creditAcct = '413 간주임대료수입';
        break;
      case '월세·임대료 수입':
        creditAcct = '411 임대료수입';
        break;
      case '관리비·공과금 정산수입':
        creditAcct = '412 관리비정산수입';
        break;
      case '배당금·공탁금 수령':
        creditAcct = '903 배당·채권회수수익';
        break;
      case '위약금·보상금':
        creditAcct = '930 잡이익(위약금·보상금)';
        break;
      case '이자·환급·기타수입':
        creditAcct = '901 이자·환급수익';
        break;
      default:
        creditAcct = '401 매출(자산매도·양도수익)';
        break;
    }

    const baseAmt = vatAmount > 0 ? supplyAmount : totalAmount;
    return {
      debitAccountLabel: `${settlement} ${fmtWonPreview(totalAmount)}`,
      creditAccountLabel: `${creditAcct} ${fmtWonPreview(baseAmt)}`,
      vatAccountLabel: vatAmount > 0 ? `대변 255 부가세예수금 ${fmtWonPreview(vatAmount)}` : '',
    };
  }

  let debitAcct = '839 기타판매비와관리비';
  if (ledgerSection === 'fixed_asset') {
    if (targetCase?.assetType === 'vehicle') {
      debitAcct = '208 차량운반구';
    } else if (targetCase?.assetType === 'movable' || targetCase?.assetType === 'other') {
      debitAcct = '147 상품·동산자산';
    } else if (targetCase?.metadata.acquisitionPurpose === 'trading') {
      debitAcct = '146 판매용부동산(재고자산)';
    } else if (targetCase?.metadata.propertySubtype === 'land') {
      debitAcct = '201 토지';
    } else {
      debitAcct = '202 건물·부동산';
    }
  } else {
    switch (auctionCategory) {
      case '수익적지출(수선)':
        debitAcct = '820 수선비';
        break;
      case '대출이자':
        debitAcct = '931 이자비용';
        break;
      case '보유관리·보험':
        debitAcct = '817 세금과공과·보험·관리비';
        break;
      case '중개보수':
      case '취득 중개보수':
        debitAcct = '831 지급수수료(중개보수)';
        break;
      case '체납관리비':
        debitAcct = '821 관리비대납비용';
        break;
      default:
        debitAcct = '839 기타판매비와관리비';
        break;
    }
  }

  const deductibleVat = isVatDeductible && vatAmount > 0 ? vatAmount : 0;
  const debitBaseAmt = deductibleVat > 0 ? supplyAmount : totalAmount;

  return {
    debitAccountLabel: `${debitAcct} ${fmtWonPreview(debitBaseAmt)}`,
    creditAccountLabel: `${settlement} ${fmtWonPreview(totalAmount)}`,
    vatAccountLabel: deductibleVat > 0 ? `차변 135 부가세대급금 ${fmtWonPreview(deductibleVat)}` : '',
  };
}

/** Recompute tax fields when user edits category / flow / caseId in the import preview table */
export function reclassifyStatementRow(
  row: ParsedStatementRow,
  patch: Partial<Pick<ParsedStatementRow, 'auctionCategory' | 'caseId' | 'vatAmount' | 'evidenceType' | 'paymentMethod'>>,
  cases: AuctionCase[],
  profile: UserProfile | null
): ParsedStatementRow {
  const nextCategory = patch.auctionCategory ?? row.auctionCategory;
  const catDef = findCategoryDef(nextCategory);
  const nextFlow: TransactionFlow = catDef.flow;
  const nextCaseId = patch.caseId ?? row.caseId;
  const nextEvidenceType = patch.evidenceType ?? row.evidenceType;
  const nextPaymentMethod = patch.paymentMethod ?? row.paymentMethod;
  const nextVat = Math.max(0, Math.min(row.totalAmount, Math.round(patch.vatAmount ?? row.vatAmount)));
  const nextSupply = Math.max(0, row.totalAmount - nextVat);

  const targetCase = cases.find((c) => c.id === nextCaseId);
  const cls = classifyAuctionExpense(
    {
      auctionCategory: nextCategory,
      totalAmount: row.totalAmount,
      vatAmount: nextVat,
      evidenceType: nextEvidenceType,
    },
    targetCase,
    profile
  );

  const journalPreview = buildStatementJournalPreview({
    flow: nextFlow,
    ledgerSection: cls.ledgerSection,
    auctionCategory: cls.auctionCategory,
    paymentMethod: nextPaymentMethod,
    totalAmount: row.totalAmount,
    supplyAmount: nextSupply,
    vatAmount: nextVat,
    isVatDeductible: cls.isVatDeductible,
    targetCase,
  });

  const nextRelevance =
    patch.auctionCategory && cls.auctionCategory !== '기타비용' && cls.auctionCategory !== '이자·환급·기타수입'
      ? { relevance: 'high' as BusinessRelevance, reason: '사용자 세무항목 직접 지정' }
      : { relevance: row.businessRelevance, reason: row.relevanceReason };

  return {
    ...row,
    flow: nextFlow,
    auctionCategory: cls.auctionCategory,
    caseId: nextCaseId,
    evidenceType: nextEvidenceType,
    paymentMethod: nextPaymentMethod,
    vatAmount: nextVat,
    supplyAmount: nextSupply,
    ledgerSection: cls.ledgerSection,
    expenditureNature: cls.expenditureNature,
    isVatDeductible: cls.isVatDeductible,
    warningFlags: cls.warningFlags,
    businessRelevance: nextRelevance.relevance,
    relevanceReason: nextRelevance.reason,
    ...journalPreview,
  };
}

/**
 * Parse a Korean bank (.xlsx/.csv) or credit card (.xlsx/.csv) transaction export file
 * and auto-classify every row for 1-click batch posting into 부동산 장부.
 */
export async function parseBankCardStatementFile(
  file: StatementFileLike,
  opts: {
    existingEntries: LedgerEntry[];
    cases: AuctionCase[];
    profile: UserProfile | null;
    defaultCaseId: string;
  }
): Promise<StatementParseResult> {
  const warnings: string[] = [];
  const lowerName = file.name.toLowerCase();
  const buffer = await file.arrayBuffer();

  let grid: string[][] = [];
  let detectedEncoding: 'xlsx' | 'utf-8' | 'euc-kr' = 'utf-8';

  if (lowerName.endsWith('.xlsx')) {
    detectedEncoding = 'xlsx';
    grid = await parseXlsxGrid(buffer);
  } else if (lowerName.endsWith('.xls')) {
    throw new Error(
      '구버전 .xls 파일은 브라우저에서 직접 읽을 수 없습니다. 엑셀에서 [다른 이름으로 저장 → .xlsx 또는 .csv]로 변환한 뒤 다시 올려 주세요.'
    );
  } else {
    const decoded = decodeTextWithKoreanFallback(new Uint8Array(buffer));
    detectedEncoding = decoded.encoding;
    grid = parseDelimitedText(decoded.text);
  }

  if (grid.length === 0) {
    throw new Error('파일에서 거래내역 데이터를 찾지 못했습니다. 비어 있거나 암호화된 파일인지 확인해 주세요.');
  }

  // Scan top 40 rows to locate the actual table header (skipping bank/card account info preamble)
  let bestRowIdx = -1;
  let bestScore = 0;
  let colMap: ColumnMap | null = null;

  const scanLimit = Math.min(grid.length, 40);
  for (let r = 0; r < scanLimit; r++) {
    const scored = scoreHeaderRow(grid[r]);
    if (scored.score > bestScore) {
      bestScore = scored.score;
      bestRowIdx = r;
      colMap = scored.map;
    }
  }

  if (bestRowIdx === -1 || !colMap) {
    throw new Error(
      '거래일자 및 금액(출금·입금·승인금액) 컬럼 헤더를 자동으로 찾지 못했습니다. 은행·카드사에서 내려받은 거래내역 원본 .xlsx 또는 .csv 파일인지 확인해 주세요.'
    );
  }

  const headerCells = grid[bestRowIdx];
  const headerJoin = headerCells.join(' ').toLowerCase();
  const hasBankDualCols = colMap.withdrawal >= 0 && colMap.deposit >= 0;
  const looksLikeBankHeader =
    /(잔액|거래후잔액|계좌|입출금|적요|기재내용|보낸분|받는분|통장|찾으신|맡기신)/.test(headerJoin) ||
    /(은행|뱅크|bank|농협|국민은행|신한은행|우리은행|하나은행|기업은행|카카오|토스|케이뱅크|새마을|신협|우체국)/.test(
      lowerName
    );
  const looksLikeCardHeader =
    /(가맹점|승인금액|이용금액|승인번호|카드|할부|공제여부)/.test(headerJoin) ||
    /(카드|card|신한카드|삼성카드|현대카드|국민카드|하나카드|롯데카드|우리카드|bc|홈택스)/.test(lowerName);

  const statementKind: StatementKind = hasBankDualCols
    ? 'bank'
    : looksLikeCardHeader && !looksLikeBankHeader
      ? 'card'
      : colMap.withdrawal >= 0 || colMap.deposit >= 0 || looksLikeBankHeader
        ? 'bank'
        : 'card';

  const targetCase = opts.cases.find((c) => c.id === opts.defaultCaseId);
  const parsedRows: ParsedStatementRow[] = [];
  let skippedRows = 0;

  for (let r = bestRowIdx + 1; r < grid.length; r++) {
    const row = grid[r];
    if (!row || row.every((c) => !c)) continue;

    const rawDate = row[colMap.date] || '';
    const isoDate = normalizeKoreanDate(rawDate);
    if (!isoDate) {
      // Summary/footer row (e.g. 합계, 총계, 잔액) -> skip quietly
      skippedRows++;
      continue;
    }

    const rawCp = colMap.counterparty >= 0 ? row[colMap.counterparty] || '' : '';
    const rawDesc = colMap.description >= 0 ? row[colMap.description] || '' : '';
    const rawExtra = colMap.extraMemo >= 0 ? row[colMap.extraMemo] || '' : '';
    const rawStatus = colMap.status >= 0 ? row[colMap.status] || '' : '';
    const rawFlowType = colMap.flowType >= 0 ? row[colMap.flowType] || '' : '';
    const rawBizNo = colMap.bizNo >= 0 ? normalizeBizNo(row[colMap.bizNo] || '') : '';

    // Secondary scan for explicit 입금/출금 cell when multiple 구분 columns exist (e.g. KakaoBank)
    const explicitFlowHint =
      /(입금|출금|지급|수입)/.test(rawFlowType)
        ? rawFlowType
        : row.find((cell) => /^(입금|출금|지급|수입)$/.test(cell.trim())) || '';

    let flow: TransactionFlow = 'expense';
    let totalAmount = 0;
    let negativeCancellation = false;

    if (colMap.withdrawal >= 0 || colMap.deposit >= 0) {
      const withdrawVal = colMap.withdrawal >= 0 ? parseKoreanAmount(row[colMap.withdrawal] || '') : 0;
      const depositVal = colMap.deposit >= 0 ? parseKoreanAmount(row[colMap.deposit] || '') : 0;

      if (Math.abs(depositVal) > 0 && Math.abs(withdrawVal) === 0) {
        flow = 'income';
        totalAmount = Math.abs(depositVal);
      } else if (Math.abs(withdrawVal) > 0) {
        flow = 'expense';
        totalAmount = Math.abs(withdrawVal);
      } else if (colMap.amount >= 0) {
        const amt = parseKoreanAmount(row[colMap.amount] || '');
        totalAmount = Math.abs(amt);
        if (
          /(입금|수입|\+)/.test(explicitFlowHint) ||
          (statementKind === 'bank' && amt > 0 && !/(출금|지급)/.test(explicitFlowHint))
        ) {
          flow = 'income';
        }
      }
    } else if (colMap.amount >= 0) {
      const amt = parseKoreanAmount(row[colMap.amount] || '');
      if (statementKind === 'card') {
        if (amt < 0) negativeCancellation = true;
        flow = 'expense';
        totalAmount = Math.abs(amt);
      } else {
        if (/(출금|지급)/.test(explicitFlowHint)) {
          flow = 'expense';
          totalAmount = Math.abs(amt);
        } else if (/(입금|수입)/.test(explicitFlowHint)) {
          flow = 'income';
          totalAmount = Math.abs(amt);
        } else {
          flow = amt > 0 ? 'income' : 'expense';
          totalAmount = Math.abs(amt);
        }
      }
    }

    if (totalAmount <= 0) {
      skippedRows++;
      continue;
    }

    // Cancellation / refund check (check status, flowType, description, counterparty)
    const statusText = `${rawStatus} ${rawFlowType} ${rawDesc} ${rawCp}`.toLowerCase();
    const isCancelled =
      negativeCancellation || /(승인취소|매입취소|결제취소|거래취소|부분취소|취소|환불|승인거절)/.test(statusText);

    // Explicit VAT ONLY if the file provides a dedicated VAT column (NEVER auto-guessed!)
    let vatAmount = 0;
    let hasExplicitVat = false;
    if (colMap.vat >= 0) {
      const explicitVat = Math.abs(parseKoreanAmount(row[colMap.vat] || ''));
      if (explicitVat > 0 && explicitVat < totalAmount) {
        vatAmount = explicitVat;
        hasExplicitVat = true;
      }
    }
    const supplyAmount = Math.max(0, totalAmount - vatAmount);

    const isGenericTransferLabel = (s: string) =>
      /^(계좌이체|타행입금|타행이체|자동이체|국고납부|지방세납부|지방세|법원납부|현금|카드|이체|입금|출금|전자금융|모바일뱅킹|인터넷뱅킹|스마트뱅킹|펌뱅킹|오픈뱅킹)$/.test(
        s.trim()
      );
    const chosenCounterparty =
      rawCp ||
      (rawDesc && !isGenericTransferLabel(rawDesc) ? rawDesc : rawExtra || rawDesc) ||
      (statementKind === 'card' ? '카드 가맹점' : '은행 거래처');
    const counterpartyName = chosenCounterparty.trim();
    const descriptionParts = [rawDesc, rawExtra]
      .map((p) => p.trim())
      .filter((p) => p.length > 0 && p !== counterpartyName);
    const description =
      descriptionParts.length > 0
        ? `${counterpartyName} (${descriptionParts.join(' · ')})`
        : counterpartyName;

    const combinedText = `${counterpartyName} ${rawDesc} ${rawExtra} ${rawFlowType}`;
    const auto = autoClassifyStatementText(flow, combinedText, statementKind);

    const relevanceEval = evaluateBusinessRelevance({
      flow,
      auctionCategory: auto.auctionCategory,
      text: combinedText,
    });

    const effectiveCategory =
      relevanceEval.relevance === 'personal_likely' && flow === 'expense'
        ? '기타비용'
        : auto.auctionCategory;

    const cls = classifyAuctionExpense(
      {
        auctionCategory: effectiveCategory,
        totalAmount,
        vatAmount,
        evidenceType: auto.evidenceType,
      },
      targetCase,
      opts.profile
    );

    const dup = findDuplicateEntry(
      {
        transactionDate: isoDate,
        totalAmount,
        counterpartyName,
        description,
        flow,
      },
      opts.existingEntries
    );

    const hometaxNonDeductible = /불공제|공제제외/.test(rawStatus);
    const effectiveVatDeductible = hometaxNonDeductible ? false : cls.isVatDeductible;
    const confidenceNote = hometaxNonDeductible
      ? `${auto.confidenceNote} · 홈택스 불공제 표시`
      : auto.confidenceNote;

    const journalPreview = buildStatementJournalPreview({
      flow,
      ledgerSection: cls.ledgerSection,
      auctionCategory: cls.auctionCategory,
      paymentMethod: auto.paymentMethod,
      totalAmount,
      supplyAmount,
      vatAmount,
      isVatDeductible: effectiveVatDeductible,
      targetCase,
    });

    // Auto-exclude cancelled, duplicate, AND likely personal/non-business rows
    const selected = !isCancelled && !dup && relevanceEval.relevance !== 'personal_likely';

    parsedRows.push({
      rowId: `stmt-${r}-${isoDate}-${totalAmount}`,
      sourceRowNumber: r + 1,
      statementKind,
      transactionDate: isoDate,
      flow,
      counterpartyName,
      counterpartyBizNo: rawBizNo,
      description,
      totalAmount,
      supplyAmount,
      vatAmount,
      hasExplicitVat,
      paymentMethod: auto.paymentMethod,
      evidenceType: auto.evidenceType,
      auctionCategory: cls.auctionCategory,
      ledgerSection: cls.ledgerSection,
      expenditureNature: cls.expenditureNature,
      isVatDeductible: effectiveVatDeductible,
      warningFlags: cls.warningFlags,
      caseId: opts.defaultCaseId,
      isCancelled,
      isDuplicate: Boolean(dup),
      duplicateReason: dup ? `기존 장부 ${dup.evidenceCode} (${dup.transactionDate})와 날짜·금액·거래처 중복` : undefined,
      businessRelevance: relevanceEval.relevance,
      relevanceReason: relevanceEval.reason,
      ...journalPreview,
      confidenceNote,
      selected,
      memo: `[${statementKind === 'card' ? '카드내역' : '은행내역'} 자동업로드: ${file.name}]`,
    });
  }

  if (parsedRows.length === 0) {
    warnings.push('인식된 유효 거래 행이 0건입니다. 날짜 형식과 금액 컬럼을 확인해 주세요.');
  }

  const personalCount = parsedRows.filter((x) => x.businessRelevance === 'personal_likely' && !x.isCancelled && !x.isDuplicate).length;
  if (personalCount > 0) {
    warnings.push(`개인·가사 지출로 추정되는 ${personalCount}건은 사업 무관으로 자동 체크 해제했습니다. 사업 관련 경비라면 체크해 포함할 수 있습니다.`);
  }

  if (colMap.vat < 0) {
    warnings.push('업로드 파일에 별도 부가세 컬럼이 없어 부가세는 0원(미자동입력)으로 설정되었습니다. 공제 대상 과세 건만 필요 시 수정해 주세요.');
  }

  return {
    fileName: file.name,
    statementKind,
    detectedEncoding,
    headerRowIndex: bestRowIdx + 1,
    detectedHeaders: headerCells.filter(Boolean),
    rows: parsedRows,
    skippedRows,
    warnings,
  };
}

/** Generate a realistic Korean bank or card CSV sample for 1-click user testing */
export function generateSampleStatementCsv(kind: StatementKind): string {
  if (kind === 'bank') {
    return [
      '은행 거래내역 조회 결과 (샘플)',
      '계좌번호,110-123-456789,조회기간,2026-04-01 ~ 2026-04-30',
      '',
      '거래일시,적요,기재내용,찾으신금액,맡기신금액,거래후잔액,비고',
      '2026.04.03 10:15:00,지방세납부,위택스 취득세 납부,4620000,0,85380000,강남구청',
      '2026.04.05 14:22:10,계좌이체,한빛법무사사무소 소유권이전 등기비,880000,0,84500000,등기비용',
      '2026.04.10 09:00:05,자동이체,KB국민은행 경락잔금 대출이자,1120000,0,83380000,4월분 이자',
      '2026.04.15 11:30:00,타행입금,홍길동 4월 월세 임대료,0,1650000,85030000,임대수입',
      '2026.04.22 16:40:00,계좌이체,강남공인중개사 중개보수,1320000,0,83710000,매도복비',
      '합계,,,7940000,1650000,,',
    ].join('\n');
  }

  return [
    '법인/사업자 신용카드 이용내역서 (샘플)',
    '카드번호,4579-****-****-1234,이용기간,2026-04-01 ~ 2026-04-30',
    '',
    '이용일자,가맹점명,가맹점사업자번호,승인금액,부가세,승인상태,비고',
    '2026-04-06,KCC창호 샷시시공,123-45-67890,3300000,300000,정상매입,거실 샷시 교체',
    '2026-04-08,깔끔도배장판,234-56-78901,950000,0,정상매입,방 도배 및 장판',
    '2026-04-09,깔끔도배장판,234-56-78901,-950000,0,승인취소,중복결제 취소건',
    '2026-04-12,삼성화재 주택화재보험,345-67-89012,145000,0,정상매입,화재보험료',
    '2026-04-18,반짝입주청소,456-78-90123,380000,0,정상매입,준공청소',
  ].join('\n');
}

/** Generate a large multi-month (default 60 rows) Korean bank or card statement CSV for stress testing */
export function generateLargeSampleStatementCsv(kind: StatementKind, rowCount = 60): string {
  const count = Math.max(10, Math.min(300, Math.round(rowCount)));
  const year = new Date().getFullYear();

  if (kind === 'bank') {
    const lines = [
      `은행 1년 대용량 거래내역서 (테스트 ${count}건)`,
      `계좌번호,110-987-654321,조회기간,${year}-01-01 ~ ${year}-12-31`,
      '',
      '거래일시,적요,기재내용,찾으신금액,맡기신금액,거래후잔액,비고',
    ];
    let balance = 280_000_000;
    const bankTemplates: Array<{ kind: 'in' | 'out'; type: string; desc: string; baseAmt: number; note: string }> = [
      { kind: 'in', type: '타행입금', desc: '분당상가 임차인 월세 임대료', baseAmt: 3_500_000, note: '상가임대' },
      { kind: 'in', type: '타행입금', desc: '송도오피스텔 임차인 월세', baseAmt: 1_250_000, note: '오피스텔' },
      { kind: 'out', type: '자동이체', desc: 'KB국민은행 경락잔금 대출이자', baseAmt: 1_420_000, note: '대출이자' },
      { kind: 'out', type: '자동이체', desc: '한국전력 전기요금 및 공실 관리비', baseAmt: 185_000, note: '관리비' },
      { kind: 'out', type: '지방세납부', desc: '위택스 취득세 및 지방교육세 납부', baseAmt: 4_850_000, note: '세무과' },
      { kind: 'out', type: '계좌이체', desc: '정성법무사 소유권이전 등기비', baseAmt: 920_000, note: '등기' },
      { kind: 'in', type: '타행입금', desc: '임차인 관리비 공과금 정산', baseAmt: 240_000, note: '정산수입' },
      { kind: 'out', type: '계좌이체', desc: '강남공인중개사 중개보수', baseAmt: 1_100_000, note: '복비' },
      { kind: 'out', type: '계좌이체', desc: '전소유자 체납관리비 대납', baseAmt: 620_000, note: '체납정리' },
      { kind: 'in', type: '타행입금', desc: '신규 임차인 임대보증금 수령', baseAmt: 15_000_000, note: '보증금' },
      { kind: 'out', type: '자동이체', desc: '지자체 재산세 정기분 납부', baseAmt: 780_000, note: '재산세' },
      { kind: 'in', type: '법원입금', desc: '지방법원 경매 배당금 출급', baseAmt: 2_300_000, note: '배당' },
    ];

    for (let i = 0; i < count; i++) {
      const tpl = bankTemplates[i % bankTemplates.length];
      const month = String((i % 12) + 1).padStart(2, '0');
      const day = String(Math.min(28, 3 + Math.floor((i * 5) % 24))).padStart(2, '0');
      const amount = tpl.baseAmt + ((i % 4) * 25_000);
      const outAmt = tpl.kind === 'out' ? amount : 0;
      const inAmt = tpl.kind === 'in' ? amount : 0;
      balance = Math.max(10_000_000, balance - outAmt + inAmt);
      lines.push(
        `${year}.${month}.${day} 10:${String((i * 7) % 59).padStart(2, '0')}:00,${tpl.type},${tpl.desc} #${i + 1},${outAmt},${inAmt},${balance},${tpl.note}`
      );
    }
    lines.push(`합계,,,0,0,,`);
    return lines.join('\n');
  }

  const lines = [
    `법인/사업자 신용카드 대용량 이용내역서 (테스트 ${count}건)`,
    `카드번호,4579-****-****-5678,이용기간,${year}-01-01 ~ ${year}-12-31`,
    '',
    '이용일자,가맹점명,가맹점사업자번호,승인금액,부가세,승인상태,비고',
  ];
  const cardTemplates: Array<{ merchant: string; bizNo: string; baseAmt: number; vatRate: number; note: string }> = [
    { merchant: 'LG하우시스 창호 샷시시공', bizNo: '120-81-54321', baseAmt: 3_300_000, vatRate: 0.1, note: '창호교체' },
    { merchant: '경동나비엔 보일러설비', bizNo: '135-82-11223', baseAmt: 1_210_000, vatRate: 0.1, note: '보일러' },
    { merchant: '깔끔도배장판 인테리어', bizNo: '211-09-77889', baseAmt: 880_000, vatRate: 0.1, note: '도배장판' },
    { merchant: '반짝입주청소 서비스', bizNo: '456-78-90123', baseAmt: 385_000, vatRate: 0.1, note: '입주청소' },
    { merchant: '삼성화재 주택화재보험', bizNo: '345-67-89012', baseAmt: 148_000, vatRate: 0, note: '보험료' },
    { merchant: '을지로철물조명 자재', bizNo: '201-17-33290', baseAmt: 264_000, vatRate: 0.1, note: '조명도어락' },
    { merchant: 'GS칼텍스 임장주유소', bizNo: '124-81-55019', baseAmt: 88_000, vatRate: 0.1, note: '유류비' },
    { merchant: '다이소 현장소모품', bizNo: '214-81-33445', baseAmt: 33_000, vatRate: 0.1, note: '소모품' },
    { merchant: '대한방수배관 설비공사', bizNo: '301-12-44556', baseAmt: 1_980_000, vatRate: 0.1, note: '누수방수' },
    { merchant: '마포광고 현수막제작', bizNo: '105-33-90127', baseAmt: 220_000, vatRate: 0.1, note: '임대홍보' },
  ];

  for (let i = 0; i < count; i++) {
    const tpl = cardTemplates[i % cardTemplates.length];
    const month = String((i % 12) + 1).padStart(2, '0');
    const day = String(Math.min(28, 2 + Math.floor((i * 3) % 25))).padStart(2, '0');
    const isCancel = i > 0 && i % 15 === 0; // 4 intentional cancellations out of 60 rows
    const rawAmt = tpl.baseAmt + ((i % 5) * 11_000);
    const amt = isCancel ? -rawAmt : rawAmt;
    const vat = tpl.vatRate > 0 ? Math.round((Math.abs(rawAmt) / 11)) : 0;
    const status = isCancel ? '승인취소' : '정상매입';
    lines.push(
      `${year}-${month}-${day},${tpl.merchant} #${i + 1},${tpl.bizNo},${amt},${isCancel ? -vat : vat},${status},${tpl.note}`
    );
  }
  return lines.join('\n');
}
