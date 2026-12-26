import type {
  AssetType,
  AuctionCase,
  BusinessType,
  CaseStatus,
  ChecklistItem,
  DocCategory,
  EvidenceType,
  ExpenditureNature,
  LedgerEntry,
  LedgerSection,
  ParsedOcrFields,
  PaymentMethod,
  SaleType,
  TaxType,
  UserProfile,
} from '../types/domain';

export type TransactionFlow = 'expense' | 'income';

export interface AuctionCategoryDef {
  id: string;
  label: string;
  flow: TransactionFlow;
  taxAccountLine: string;
  defaultSection: LedgerSection;
  defaultNature: ExpenditureNature;
  defaultDocCategory: DocCategory;
  driveSubfolder: string;
  vatAlwaysExempt?: boolean;
  taxHint: string;
}

export const AUCTION_CATEGORIES: AuctionCategoryDef[] = [
  // ===== 지출 (비용 · 취득원가) =====
  {
    id: '낙찰가/잔금',
    label: '낙찰가 / 매매대금 / 계약금·잔금',
    flow: 'expense',
    taxAccountLine: '매입·취득원가',
    defaultSection: 'fixed_asset',
    defaultNature: 'acquisition',
    defaultDocCategory: 'auction_legal',
    driveSubfolder: '01_경매권리서류',
    taxHint: '취득원가(고정자산/재고매입) 반영 — 경매·공매·일반매매 대금 공통',
  },
  {
    id: '취득세·등록세',
    label: '취득세 · 등록면허세 · 지방교육세',
    flow: 'expense',
    taxAccountLine: '취득부대비용(세금)',
    defaultSection: 'fixed_asset',
    defaultNature: 'acquisition',
    defaultDocCategory: 'tax_registration',
    driveSubfolder: '02_취득등기_세금',
    vatAlwaysExempt: true,
    taxHint: '취득부대비용(취득원가 가산, 부가세 면세)',
  },
  {
    id: '법무사·등기비',
    label: '법무사 보수료 · 소유권이전 등기비',
    flow: 'expense',
    taxAccountLine: '취득부대비용(등기·수수료)',
    defaultSection: 'fixed_asset',
    defaultNature: 'acquisition',
    defaultDocCategory: 'tax_registration',
    driveSubfolder: '02_취득등기_세금',
    taxHint: '취득부대비용(현금영수증/세금계산서 수취 필수)',
  },
  {
    id: '국민주택채권',
    label: '국민주택채권 매각 할인료 · 인지/증지대',
    flow: 'expense',
    taxAccountLine: '취득부대비용(채권·인지)',
    defaultSection: 'fixed_asset',
    defaultNature: 'acquisition',
    defaultDocCategory: 'tax_registration',
    driveSubfolder: '02_취득등기_세금',
    vatAlwaysExempt: true,
    taxHint: '취득부대비용(채권할인 영수증 보관)',
  },
  {
    id: '명도·이사비',
    label: '명도 합의금(이사비) · 강제집행 예납금',
    flow: 'expense',
    taxAccountLine: '취득부대비용(명도·집행)',
    defaultSection: 'fixed_asset',
    defaultNature: 'acquisition',
    defaultDocCategory: 'eviction',
    driveSubfolder: '03_명도_집행',
    vatAlwaysExempt: true,
    taxHint: '명도합의서 + 계좌이체확인증 함께 보관 필수',
  },
  {
    id: '체납관리비',
    label: '전 소유자 체납 관리비 대납',
    flow: 'expense',
    taxAccountLine: '관리비·대납비용',
    defaultSection: 'expense',
    defaultNature: 'operating',
    defaultDocCategory: 'eviction',
    driveSubfolder: '03_명도_집행',
    vatAlwaysExempt: true,
    taxHint: '공용부분 대납 여부 및 필요경비 인정은 세무 검토 권장',
  },
  {
    id: '자본적지출(수리)',
    label: '수리/인테리어 — 자본적 지출 (샷시·보일러·배관·확장)',
    flow: 'expense',
    taxAccountLine: '자본적 지출(자산증가)',
    defaultSection: 'fixed_asset',
    defaultNature: 'capital',
    defaultDocCategory: 'repair',
    driveSubfolder: '04_수리_인테리어',
    taxHint: '자산가치 증가 지출(양도세 필요경비 인정, 적격증빙 필수)',
  },
  {
    id: '수익적지출(수선)',
    label: '수리/인테리어 — 수익적 지출 (도배·장판·청소·소모품)',
    flow: 'expense',
    taxAccountLine: '수선비(당기경비)',
    defaultSection: 'expense',
    defaultNature: 'revenue',
    defaultDocCategory: 'repair',
    driveSubfolder: '04_수리_인테리어',
    taxHint: '사업자 당기 수선비(비사업자 양도세 필요경비 불인정 주의)',
  },
  {
    id: '대출이자',
    label: '경락잔금대출 · 주택담보대출 이자 · 취급수수료',
    flow: 'expense',
    taxAccountLine: '이자비용(금융비용)',
    defaultSection: 'expense',
    defaultNature: 'operating',
    defaultDocCategory: 'holding_finance',
    driveSubfolder: '05_보유_금융_기타',
    vatAlwaysExempt: true,
    taxHint: '금융비용(이자비용 기장, 부가세 면세)',
  },
  {
    id: '보유관리·보험',
    label: '보유 중 관리비 · 화재/자동차보험 · 재산세',
    flow: 'expense',
    taxAccountLine: '제세공과금·보험·관리비',
    defaultSection: 'expense',
    defaultNature: 'operating',
    defaultDocCategory: 'holding_finance',
    driveSubfolder: '05_보유_금융_기타',
    taxHint: '보유유지비(제세공과금/보험료/관리비)',
  },
  {
    id: '중개보수',
    label: '부동산/차량 중개보수(복비 · 매수/매도 수수료)',
    flow: 'expense',
    taxAccountLine: '지급수수료(중개보수)',
    defaultSection: 'expense',
    defaultNature: 'acquisition',
    defaultDocCategory: 'holding_finance',
    driveSubfolder: '05_보유_금융_기타',
    taxHint: '적격증빙(현금영수증·세금계산서) 수취 시 취득/양도 필요경비 인정',
  },
  {
    id: '기타비용',
    label: '기타 제비용 (교통·서류발급·감정·광고 등)',
    flow: 'expense',
    taxAccountLine: '기타 필요경비',
    defaultSection: 'expense',
    defaultNature: 'operating',
    defaultDocCategory: 'etc',
    driveSubfolder: '05_보유_금융_기타',
    taxHint: '일반 경비 처리',
  },

  // ===== 수입 (매출 · 수익) =====
  {
    id: '매도대금(양도/매각)',
    label: '매도 대금 (양도 · 잔금 · 매각 수입)',
    flow: 'income',
    taxAccountLine: '매도·양도수입',
    defaultSection: 'income',
    defaultNature: 'income',
    defaultDocCategory: 'holding_finance',
    driveSubfolder: '05_보유_금융_기타',
    taxHint: '물건 매도/양도 대금 — 간편장부 수입(매출) 및 양도가액 반영',
  },
  {
    id: '계약금·중도금 수령',
    label: '매도 계약금 · 중도금 수령',
    flow: 'income',
    taxAccountLine: '매도·양도수입',
    defaultSection: 'income',
    defaultNature: 'income',
    defaultDocCategory: 'holding_finance',
    driveSubfolder: '05_보유_금융_기타',
    taxHint: '매매 진행 중 수령한 계약금·중도금 (잔금일 귀속 시기 확인)',
  },
  {
    id: '월세·임대료 수입',
    label: '월세 · 정기 임대료 수입',
    flow: 'income',
    taxAccountLine: '임대수입(월세)',
    defaultSection: 'income',
    defaultNature: 'income',
    defaultDocCategory: 'holding_finance',
    driveSubfolder: '05_보유_금융_기타',
    taxHint: '부동산·차량·동산 임대료 수입 (상가/과세 임대 시 세금계산서·부가세 확인)',
  },
  {
    id: '보증금·간주임대료',
    label: '임대 보증금 · 간주임대료 정산',
    flow: 'income',
    taxAccountLine: '임대수입(보증금·간주)',
    defaultSection: 'income',
    defaultNature: 'income',
    defaultDocCategory: 'holding_finance',
    driveSubfolder: '05_보유_금융_기타',
    vatAlwaysExempt: false,
    taxHint: '상가/주택 보증금 수령 기록 또는 부가세·종소세 간주임대료 정산',
  },
  {
    id: '배당금·공탁금 수령',
    label: '경매 배당금 · 채권회수 · 공탁금 수령',
    flow: 'income',
    taxAccountLine: '배당·채권수입',
    defaultSection: 'income',
    defaultNature: 'income',
    defaultDocCategory: 'auction_legal',
    driveSubfolder: '01_경매권리서류',
    vatAlwaysExempt: true,
    taxHint: '법원 배당표·공탁금 출급 확인서 보관 (과세 여부 확인)',
  },
  {
    id: '위약금·보상금',
    label: '계약 해지 위약금 · 손해배상 · 명도/수용 보상금',
    flow: 'income',
    taxAccountLine: '위약금·보상수입',
    defaultSection: 'income',
    defaultNature: 'income',
    defaultDocCategory: 'holding_finance',
    driveSubfolder: '05_보유_금융_기타',
    vatAlwaysExempt: true,
    taxHint: '계약 해지 위약금(기타소득/사업수입 구분 확인) 및 보상금 수령',
  },
  {
    id: '관리비·공과금 정산수입',
    label: '임차인 관리비 · 공과금 · 원상복구비 정산 수령',
    flow: 'income',
    taxAccountLine: '관리비·정산수입',
    defaultSection: 'income',
    defaultNature: 'income',
    defaultDocCategory: 'holding_finance',
    driveSubfolder: '05_보유_금융_기타',
    taxHint: '임차인으로부터 별도 수령한 관리비·원상복구 정산금',
  },
  {
    id: '이자·환급·기타수입',
    label: '세금 환급 · 이자 · 기타 사업수입',
    flow: 'income',
    taxAccountLine: '기타 사업수입',
    defaultSection: 'income',
    defaultNature: 'income',
    defaultDocCategory: 'etc',
    driveSubfolder: '05_보유_금융_기타',
    vatAlwaysExempt: true,
    taxHint: '국세/지방세 환급금, 예금이자, 기타 잡수입 기록',
  },
];

export const EXPENSE_CATEGORIES = AUCTION_CATEGORIES.filter((c) => c.flow === 'expense');
export const INCOME_CATEGORIES = AUCTION_CATEGORIES.filter((c) => c.flow === 'income');

export function findCategoryDef(categoryId: string): AuctionCategoryDef {
  if (categoryId === '임대·매도수입') {
    return (
      AUCTION_CATEGORIES.find((c) => c.id === '매도대금(양도/매각)') ||
      INCOME_CATEGORIES[0]
    );
  }
  return (
    AUCTION_CATEGORIES.find((c) => c.id === categoryId) ||
    EXPENSE_CATEGORIES[EXPENSE_CATEGORIES.length - 1]
  );
}

export const ASSET_TYPE_LABELS: Record<AssetType, string> = {
  real_estate: '부동산',
  vehicle: '차량',
  movable: '동산',
  other: '기타',
};

export const TAX_TYPE_LABELS: Record<TaxType, string> = {
  taxable: '과세',
  exempt: '면세',
  mixed: '혼합(겸영)',
};

export const BUSINESS_TYPE_LABELS: Record<BusinessType, string> = {
  general: '개인사업자 (일반과세자)',
  simplified: '개인사업자 (간이과세자)',
  exempt: '개인사업자 (면세사업자)',
  corporate: '법인사업자 (일반과세 · 주식회사 등)',
  corporate_exempt: '법인사업자 (면세)',
  individual: '개인 (비사업자 · 양도세 대비)',
};

export const CASE_STATUS_LABELS: Record<CaseStatus, string> = {
  won: '낙찰 확정',
  balance_paid: '잔금 납부',
  transfer_eviction: '이전·명도 진행',
  repairing: '수리·상품화',
  holding: '보유·임대 중',
  sold: '매도 완료',
};

export const LEDGER_SECTION_LABELS: Record<LedgerSection, string> = {
  income: '수입(매출)',
  expense: '비용(경비)',
  fixed_asset: '고정자산(취득원가)',
};

export const EVIDENCE_TYPE_LABELS: Record<EvidenceType, string> = {
  tax_invoice: '세금계산서',
  invoice: '계산서',
  credit_card: '신용카드전표',
  cash_receipt: '현금영수증',
  tax_notice: '고지서·법원영수증',
  transfer_agreement: '이체확인증·합의서',
  simple_receipt: '간이영수증',
  none: '증빙 미첨부',
};

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  card: '신용/체크카드',
  transfer: '계좌이체',
  cash: '현금',
  court: '법원·은행납부',
  other: '기타',
};

export const EXPENDITURE_NATURE_LABELS: Record<ExpenditureNature, string> = {
  acquisition: '취득원가·부대비용',
  capital: '자본적 지출 (공제인정)',
  revenue: '수익적 지출 (당기수선)',
  operating: '일반 운영/금융비용',
  income: '수입(매출)',
};

export const DOC_CATEGORY_LABELS: Record<DocCategory, string> = {
  auction_legal: '경매·권리서류',
  tax_registration: '취득·등기·세금',
  eviction: '명도·집행',
  repair: '수리·인테리어',
  holding_finance: '보유·금융·수입',
  etc: '기타 증빙',
};

export function isQualifiedEvidence(evidenceType: EvidenceType): boolean {
  return (
    evidenceType === 'tax_invoice' ||
    evidenceType === 'invoice' ||
    evidenceType === 'credit_card' ||
    evidenceType === 'cash_receipt' ||
    evidenceType === 'tax_notice'
  );
}

export function getDriveSubfolderForCategory(docCategory: DocCategory): string {
  switch (docCategory) {
    case 'auction_legal':
      return '01_경매권리서류';
    case 'tax_registration':
      return '02_취득등기_세금';
    case 'eviction':
      return '03_명도_집행';
    case 'repair':
      return '04_수리_인테리어';
    case 'holding_finance':
    case 'etc':
    default:
      return '05_보유_금융_기타';
  }
}

export const SALE_TYPE_LABELS: Record<SaleType, string> = {
  auction: '법원 경매',
  public_sale: '온비드 공매',
  general_sale: '일반 매매',
};

export function getCaseSaleType(c: Pick<AuctionCase, 'metadata'>): SaleType {
  if (c.metadata?.saleType === 'public_sale') return 'public_sale';
  if (c.metadata?.saleType === 'general_sale') return 'general_sale';
  return 'auction';
}

export function getDefaultChecklist(
  assetType: AssetType,
  saleType: SaleType = 'auction'
): ChecklistItem[] {
  if (assetType === 'real_estate') {
    if (saleType === 'general_sale') {
      return [
        { id: 'g1', label: '매매계약서 작성 및 계약금 지급', done: true },
        { id: 'g2', label: '중도금·잔금 지급 및 담보대출 실행', done: false },
        { id: 'g3', label: '취득세 납부 및 소유권이전등기 완료', done: false },
        { id: 'g4', label: '중개보수 정산 및 현금영수증·세금계산서 수취', done: false },
        { id: 'g5', label: '수리·인테리어 및 적격증빙 수취', done: false },
        { id: 'g6', label: '임대 계약 또는 매도 정산 완료', done: false },
      ];
    }
    if (saleType === 'public_sale') {
      return [
        { id: 'p1', label: '매각결정통지서 확인 및 보관 (온비드)', done: true },
        { id: 'p2', label: '대금납부기한 내 잔금 완납', done: false },
        { id: 'p3', label: '취득세 납부 및 소유권이전촉탁 신청', done: false },
        { id: 'p4', label: '점유자 명도 협의 (공매는 법원 인도명령 불가 — 협의/명도소송)', done: false },
        { id: 'p5', label: '수리·인테리어 및 적격증빙 수취', done: false },
        { id: 'p6', label: '임대 계약 또는 매도 정산 완료', done: false },
      ];
    }
    return [
      { id: 'c1', label: '매각허가결정문 확인 및 보관', done: true },
      { id: 'c2', label: '경락잔금대출 실행 및 잔금 납부', done: false },
      { id: 'c3', label: '취득세 납부 및 소유권이전등기 완료', done: false },
      { id: 'c4', label: '인도명령 신청 및 점유자 명도(이사비 합의)', done: false },
      { id: 'c5', label: '수리·인테리어 및 적격증빙 수취', done: false },
      { id: 'c6', label: '임대 계약 또는 매도 정산 완료', done: false },
    ];
  }
  if (assetType === 'vehicle') {
    return [
      {
        id: 'v1',
        label:
          saleType === 'general_sale'
            ? '매매계약 체결 및 매매대금 지급'
            : saleType === 'public_sale'
              ? '공매 매각결정 및 잔금 완납'
              : '매각허가결정 및 잔금 납부',
        done: true,
      },
      { id: 'v2', label: saleType === 'general_sale' ? '차량 인수 및 성능점검 확인' : '차량 인도 및 보관소 출고', done: false },
      { id: 'v3', label: '취득세 납부 및 소유권 이전등록', done: false },
      { id: 'v4', label: '자동차보험 가입 및 정비·광택', done: false },
      { id: 'v5', label: '매도/운행 정산 완료', done: false },
    ];
  }
  return [
    {
      id: 'm1',
      label:
        saleType === 'general_sale'
          ? '매매계약 및 대금 지급 완료'
          : saleType === 'public_sale'
            ? '공매 낙찰 확인 및 잔금 완납'
            : '경매 낙찰 확인 및 잔금 납부',
      done: true,
    },
    { id: 'm2', label: '물품 인수 및 운송/보관', done: false },
    { id: 'm3', label: '검수·상품화 비용 증빙 정리', done: false },
    { id: 'm4', label: '판매/활용 정산 완료', done: false },
  ];
}

export interface BookkeepingClassification {
  ledgerSection: LedgerSection;
  auctionCategory: string;
  expenditureNature: ExpenditureNature;
  isVatDeductible: boolean;
  warningFlags: string[];
}

export function classifyAuctionExpense(
  input: {
    auctionCategory: string;
    totalAmount: number;
    vatAmount: number;
    evidenceType: EvidenceType;
    ledgerSection?: LedgerSection;
    expenditureNature?: ExpenditureNature;
    lineItemsSummary?: string;
  },
  auctionCase: AuctionCase | undefined,
  userProfile: UserProfile | null
): BookkeepingClassification {
  const catDef = findCategoryDef(input.auctionCategory);

  const ledgerSection = input.ledgerSection || catDef.defaultSection;
  const expenditureNature = input.expenditureNature || catDef.defaultNature;
  const warnings: string[] = [];

  // 1. Check 30,000 KRW qualified evidence rule for expenses/acquisitions (excluding court/tax notices and income)
  if (
    ledgerSection !== 'income' &&
    input.totalAmount > 30000 &&
    !isQualifiedEvidence(input.evidenceType) &&
    input.auctionCategory !== '명도·이사비'
  ) {
    warnings.push('3만원 초과 비적격증빙 (가산세 2% 주의)');
  }

  // 2. Eviction / unpaid maintenance fee special guidance
  if (input.auctionCategory === '명도·이사비' && input.evidenceType === 'none') {
    warnings.push('명도합의서 + 계좌이체확인증 첨부 필요');
  }
  if (input.auctionCategory === '체납관리비') {
    warnings.push('공용부분 대납 증빙 확인 (세무 검토 권장)');
  }

  // 3. Revenue expenditure notice for capital gains tax (not applicable to corporations paying corporate income tax)
  const isCorporate =
    userProfile?.businessType === 'corporate' || userProfile?.businessType === 'corporate_exempt';
  if (expenditureNature === 'revenue' && !isCorporate) {
    warnings.push('수익적 지출 (개인 양도세 필요경비 불인정 주의)');
  }

  // 4. VAT deductibility determination
  let isVatDeductible = false;
  const hasVatInvoice =
    (input.evidenceType === 'tax_invoice' ||
      input.evidenceType === 'credit_card' ||
      input.evidenceType === 'cash_receipt') &&
    input.vatAmount > 0;

  if (ledgerSection !== 'income' && hasVatInvoice && !catDef.vatAlwaysExempt) {
    const isExemptUser =
      userProfile?.businessType === 'exempt' ||
      userProfile?.businessType === 'corporate_exempt' ||
      userProfile?.businessType === 'individual';
    const isExemptAsset =
      auctionCase?.taxType === 'exempt' ||
      (auctionCase?.assetType === 'real_estate' &&
        (auctionCase.metadata.propertySubtype === 'apartment' ||
          auctionCase.metadata.propertySubtype === 'villa') &&
        typeof auctionCase.metadata.exclusiveAreaSqm === 'number' &&
        auctionCase.metadata.exclusiveAreaSqm <= 85);
    const isNonBizCar =
      auctionCase?.assetType === 'vehicle' && Boolean(auctionCase.metadata.isNonBusinessPassengerCar);

    if (isExemptUser) {
      isVatDeductible = false;
    } else if (isExemptAsset) {
      isVatDeductible = false;
      warnings.push('면세 자산(85㎡ 이하 주택 등) 매입세액 불공제');
    } else if (isNonBizCar) {
      isVatDeductible = false;
      warnings.push('비영업용 소형승용차 매입세액 불공제 주의');
    } else {
      isVatDeductible = true;
    }
  }

  return {
    ledgerSection,
    auctionCategory: catDef.id,
    expenditureNature,
    isVatDeductible,
    warningFlags: warnings,
  };
}

export function buildClassificationFromOcr(
  parsed: ParsedOcrFields,
  auctionCase: AuctionCase | undefined,
  userProfile: UserProfile | null
): BookkeepingClassification {
  return classifyAuctionExpense(
    {
      auctionCategory: parsed.suggestedCategory,
      totalAmount: parsed.totalAmount,
      vatAmount: parsed.vatAmount,
      evidenceType: parsed.evidenceType,
      lineItemsSummary: parsed.lineItemsSummary,
    },
    auctionCase,
    userProfile
  );
}

export function generateNextEvidenceCode(existingEntries: LedgerEntry[], dateStr: string): string {
  const year = (dateStr || new Date().toISOString().slice(0, 10)).slice(0, 4);
  const prefix = `EV${year}-`;
  let maxSeq = 0;
  for (const e of existingEntries) {
    if (e.evidenceCode && e.evidenceCode.startsWith(prefix)) {
      const n = Number.parseInt(e.evidenceCode.slice(prefix.length), 10);
      if (Number.isFinite(n) && n > maxSeq) maxSeq = n;
    }
  }
  return `${prefix}${String(maxSeq + 1).padStart(3, '0')}`;
}

export function formatKRW(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  return `${safe.toLocaleString('ko-KR')}원`;
}

export function todayISO(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function addDaysISO(dateStr: string, days: number): string {
  if (!dateStr) return '';
  const parts = dateStr.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return '';
  const dt = new Date(parts[0], parts[1] - 1, parts[2]);
  dt.setDate(dt.getDate() + days);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export interface BalanceDDayInfo {
  label: string;
  daysLeft: number;
  severity: 'normal' | 'soon' | 'urgent';
}

export function calculateBalanceDDay(
  balanceDueDate: string | undefined,
  status: CaseStatus
): BalanceDDayInfo | null {
  if (!balanceDueDate || status !== 'won') return null;
  const parts = balanceDueDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return null;

  const due = new Date(parts[0], parts[1] - 1, parts[2]);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diffMs = due.getTime() - today.getTime();
  const daysLeft = Math.round(diffMs / 86_400_000);

  if (daysLeft < 0) {
    return {
      label: `잔금 기한경과 D+${Math.abs(daysLeft)}`,
      daysLeft,
      severity: 'urgent',
    };
  }
  if (daysLeft === 0) {
    return {
      label: '잔금 납부 D-Day',
      daysLeft: 0,
      severity: 'urgent',
    };
  }
  if (daysLeft <= 3) {
    return {
      label: `잔금 D-${daysLeft}`,
      daysLeft,
      severity: 'urgent',
    };
  }
  if (daysLeft <= 7) {
    return {
      label: `잔금 D-${daysLeft}`,
      daysLeft,
      severity: 'soon',
    };
  }
  return {
    label: `잔금 D-${daysLeft}`,
    daysLeft,
    severity: 'normal',
  };
}

export interface EstimatedSchedule {
  approvalDate?: string;
  confirmDate?: string;
  suggestedBalanceDueDate: string;
  note: string;
}

export function calculateAuctionSchedule(
  bidDate: string,
  saleType: SaleType,
  winningBidAmount: number
): EstimatedSchedule | null {
  if (!bidDate) return null;
  if (saleType === 'general_sale') {
    return {
      suggestedBalanceDueDate: addDaysISO(bidDate, 30),
      note: '일반 매매 표준 참고(계약일+30일 — 실제 매매계약서상 잔금일을 직접 입력해 주세요)',
    };
  }
  if (saleType === 'public_sale') {
    const days = winningBidAmount > 0 && winningBidAmount < 10_000_000 ? 7 : 30;
    return {
      suggestedBalanceDueDate: addDaysISO(bidDate, days),
      note:
        days === 7
          ? '온비드 공매 1천만 원 미만: 매각결정일로부터 7일 기준'
          : '온비드 공매 1천만 원 이상: 매각결정일로부터 30일 기준',
    };
  }
  return {
    approvalDate: addDaysISO(bidDate, 7),
    confirmDate: addDaysISO(bidDate, 14),
    suggestedBalanceDueDate: addDaysISO(bidDate, 45),
    note: '법원 경매 예상(허가+7일 / 확정+14일 / 잔금 약 45일 — 실제 통지서 기한 확인 필수)',
  };
}

export function calculateBidRatio(winningBidAmount: number, appraisalAmount?: number): number | null {
  if (!appraisalAmount || appraisalAmount <= 0 || !winningBidAmount || winningBidAmount <= 0) {
    return null;
  }
  return Math.round((winningBidAmount / appraisalAmount) * 1000) / 10;
}

// ===== 직접 세무신고 (홈택스 셀프 기장 요약 엔진) =====

export interface TaxAccountBucket {
  accountName: string;
  count: number;
  supplyAmount: number;
  vatAmount: number;
  totalAmount: number;
}

export interface EvidenceBreakdownRow {
  evidenceType: EvidenceType;
  label: string;
  incomeCount: number;
  incomeTotal: number;
  expenseCount: number;
  expenseTotal: number;
  deductibleVat: number;
}

export interface PropertyTransferSummaryRow {
  caseId: string;
  caseNumber: string;
  title: string;
  saleTypeLabel: string;
  acquisitionPrice: number; // 매입/낙찰가 + 취득부대비용
  capitalRepair: number; // 자본적 지출 (인정)
  nonDeductibleRevenueRepair: number; // 수익적 지출 (개인 양도세 불인정 참고)
  operatingExpense: number; // 이자/관리비 등 보유비용
  disposalProceeds: number; // 매도대금·계약금 수령
  rentalAndOtherIncome: number; // 임대료·배당 등 기타수입
  recognizedCostBasis: number; // acquisitionPrice + capitalRepair
  estimatedTransferGain: number; // disposalProceeds - recognizedCostBasis
}

export interface SelfFilingSummary {
  // 1. 종합소득세 간편장부 소득금액계산서
  incomeBuckets: TaxAccountBucket[];
  expenseBuckets: TaxAccountBucket[];
  fixedAssetBuckets: TaxAccountBucket[];
  totalIncomeSupply: number;
  totalIncomeVat: number;
  totalIncome: number;
  totalExpenseSupply: number;
  totalExpenseVat: number;
  totalExpense: number;
  totalFixedAssetSupply: number;
  totalFixedAssetVat: number;
  totalFixedAsset: number;
  operatingNetIncome: number; // 총수입 - 당기비용
  allInNetCashflow: number; // 총수입 - (당기비용 + 고정자산취득)

  // 2. 부가가치세 직접 신고 요약
  vatSalesSupply: number;
  vatSalesTax: number;
  vatDeductiblePurchaseSupply: number;
  vatDeductiblePurchaseTax: number;
  vatNonDeductiblePurchaseTax: number;
  estimatedVatPayable: number; // vatSalesTax - vatDeductiblePurchaseTax

  // 3. 증빙유형별 집계
  evidenceBreakdown: EvidenceBreakdownRow[];

  // 4. 양도소득세 직접 신고용 물건별 취득가액·필요경비 명세
  propertyTransfers: PropertyTransferSummaryRow[];
}

export function buildSelfFilingSummary(
  entries: LedgerEntry[],
  cases: AuctionCase[]
): SelfFilingSummary {
  const incomeMap = new Map<string, TaxAccountBucket>();
  const expenseMap = new Map<string, TaxAccountBucket>();
  const fixedAssetMap = new Map<string, TaxAccountBucket>();
  const evidenceMap = new Map<EvidenceType, EvidenceBreakdownRow>();

  const addBucket = (map: Map<string, TaxAccountBucket>, key: string, e: LedgerEntry) => {
    const prev = map.get(key) || {
      accountName: key,
      count: 0,
      supplyAmount: 0,
      vatAmount: 0,
      totalAmount: 0,
    };
    prev.count += 1;
    prev.supplyAmount += e.supplyAmount;
    prev.vatAmount += e.vatAmount;
    prev.totalAmount += e.totalAmount;
    map.set(key, prev);
  };

  let totalIncomeSupply = 0;
  let totalIncomeVat = 0;
  let totalIncome = 0;
  let totalExpenseSupply = 0;
  let totalExpenseVat = 0;
  let totalExpense = 0;
  let totalFixedAssetSupply = 0;
  let totalFixedAssetVat = 0;
  let totalFixedAsset = 0;

  let vatSalesSupply = 0;
  let vatSalesTax = 0;
  let vatDeductiblePurchaseSupply = 0;
  let vatDeductiblePurchaseTax = 0;
  let vatNonDeductiblePurchaseTax = 0;

  for (const e of entries) {
    const def = findCategoryDef(e.auctionCategory);
    const bucketKey = def.taxAccountLine || e.auctionCategory;

    const evRow = evidenceMap.get(e.evidenceType) || {
      evidenceType: e.evidenceType,
      label: EVIDENCE_TYPE_LABELS[e.evidenceType],
      incomeCount: 0,
      incomeTotal: 0,
      expenseCount: 0,
      expenseTotal: 0,
      deductibleVat: 0,
    };

    if (e.ledgerSection === 'income') {
      totalIncomeSupply += e.supplyAmount;
      totalIncomeVat += e.vatAmount;
      totalIncome += e.totalAmount;
      addBucket(incomeMap, bucketKey, e);
      if (e.vatAmount > 0) {
        vatSalesSupply += e.supplyAmount;
        vatSalesTax += e.vatAmount;
      }
      evRow.incomeCount += 1;
      evRow.incomeTotal += e.totalAmount;
    } else if (e.ledgerSection === 'expense') {
      totalExpenseSupply += e.supplyAmount;
      totalExpenseVat += e.vatAmount;
      totalExpense += e.totalAmount;
      addBucket(expenseMap, bucketKey, e);
      if (e.isVatDeductible && e.vatAmount > 0) {
        vatDeductiblePurchaseSupply += e.supplyAmount;
        vatDeductiblePurchaseTax += e.vatAmount;
        evRow.deductibleVat += e.vatAmount;
      } else if (e.vatAmount > 0) {
        vatNonDeductiblePurchaseTax += e.vatAmount;
      }
      evRow.expenseCount += 1;
      evRow.expenseTotal += e.totalAmount;
    } else {
      totalFixedAssetSupply += e.supplyAmount;
      totalFixedAssetVat += e.vatAmount;
      totalFixedAsset += e.totalAmount;
      addBucket(fixedAssetMap, bucketKey, e);
      if (e.isVatDeductible && e.vatAmount > 0) {
        vatDeductiblePurchaseSupply += e.supplyAmount;
        vatDeductiblePurchaseTax += e.vatAmount;
        evRow.deductibleVat += e.vatAmount;
      } else if (e.vatAmount > 0) {
        vatNonDeductiblePurchaseTax += e.vatAmount;
      }
      evRow.expenseCount += 1;
      evRow.expenseTotal += e.totalAmount;
    }
    evidenceMap.set(e.evidenceType, evRow);
  }

  const propertyTransfers: PropertyTransferSummaryRow[] = cases
    .map((c) => {
      const cEntries = entries.filter((e) => e.caseId === c.id);
      let acquisitionPrice = 0;
      let capitalRepair = 0;
      let nonDeductibleRevenueRepair = 0;
      let operatingExpense = 0;
      let disposalProceeds = 0;
      let rentalAndOtherIncome = 0;

      for (const e of cEntries) {
        if (e.ledgerSection === 'income') {
          if (
            e.auctionCategory === '매도대금(양도/매각)' ||
            e.auctionCategory === '계약금·중도금 수령' ||
            e.auctionCategory === '임대·매도수입'
          ) {
            disposalProceeds += e.totalAmount;
          } else {
            rentalAndOtherIncome += e.totalAmount;
          }
        } else if (e.expenditureNature === 'acquisition') {
          acquisitionPrice += e.totalAmount;
        } else if (e.expenditureNature === 'capital') {
          capitalRepair += e.totalAmount;
        } else if (e.expenditureNature === 'revenue') {
          nonDeductibleRevenueRepair += e.totalAmount;
        } else {
          operatingExpense += e.totalAmount;
        }
      }

      const recognizedCostBasis = acquisitionPrice + capitalRepair;
      return {
        caseId: c.id,
        caseNumber: c.caseNumber,
        title: c.title,
        saleTypeLabel: SALE_TYPE_LABELS[getCaseSaleType(c)],
        acquisitionPrice,
        capitalRepair,
        nonDeductibleRevenueRepair,
        operatingExpense,
        disposalProceeds,
        rentalAndOtherIncome,
        recognizedCostBasis,
        estimatedTransferGain: disposalProceeds - recognizedCostBasis,
      };
    })
    .filter(
      (r) =>
        r.acquisitionPrice > 0 ||
        r.capitalRepair > 0 ||
        r.nonDeductibleRevenueRepair > 0 ||
        r.operatingExpense > 0 ||
        r.disposalProceeds > 0 ||
        r.rentalAndOtherIncome > 0
    );

  return {
    incomeBuckets: Array.from(incomeMap.values()).sort((a, b) => b.totalAmount - a.totalAmount),
    expenseBuckets: Array.from(expenseMap.values()).sort((a, b) => b.totalAmount - a.totalAmount),
    fixedAssetBuckets: Array.from(fixedAssetMap.values()).sort((a, b) => b.totalAmount - a.totalAmount),
    totalIncomeSupply,
    totalIncomeVat,
    totalIncome,
    totalExpenseSupply,
    totalExpenseVat,
    totalExpense,
    totalFixedAssetSupply,
    totalFixedAssetVat,
    totalFixedAsset,
    operatingNetIncome: totalIncome - totalExpense,
    allInNetCashflow: totalIncome - totalExpense - totalFixedAsset,
    vatSalesSupply,
    vatSalesTax,
    vatDeductiblePurchaseSupply,
    vatDeductiblePurchaseTax,
    vatNonDeductiblePurchaseTax,
    estimatedVatPayable: vatSalesTax - vatDeductiblePurchaseTax,
    evidenceBreakdown: Array.from(evidenceMap.values()).sort(
      (a, b) => b.incomeTotal + b.expenseTotal - (a.incomeTotal + a.expenseTotal)
    ),
    propertyTransfers,
  };
}

// ===== 복식부기 의무 자동 판정 및 표준 재무제표 · 분개장 엔진 =====

export type BookkeepingRegime = 'simplified' | 'double_entry';
export type BookkeepingModeChoice = 'auto' | 'simplified' | 'double_entry';

export interface BookkeepingObligationAssessment {
  regime: BookkeepingRegime;
  regimeLabel: string;
  reason: string;
  thresholdAmount: number;
  currentSalesAmount: number;
  isOverThreshold: boolean;
  isCorporate: boolean;
  guidanceNotes: string[];
}

export const DOUBLE_ENTRY_GENERAL_SALES_THRESHOLD = 80_000_000;

export function evaluateBookkeepingObligation(
  profile: UserProfile | null,
  totalIncome: number,
  modeOverride: BookkeepingModeChoice = 'auto'
): BookkeepingObligationAssessment {
  const bType = profile?.businessType || 'general';
  const isCorporate = bType === 'corporate' || bType === 'corporate_exempt';
  const isGeneral = bType === 'general';
  const isOverThreshold = isGeneral && totalIncome >= DOUBLE_ENTRY_GENERAL_SALES_THRESHOLD;

  let autoRegime: BookkeepingRegime = 'simplified';
  let reason = '';
  const guidanceNotes: string[] = [];

  if (isCorporate) {
    autoRegime = 'double_entry';
    reason = '법인사업자는 매출액 규모와 무관하게 법인세법상 복식부기 의무 대상입니다.';
    guidanceNotes.push('홈택스 법인세 신고 시 표준재무상태표 · 표준손익계산서 · 합계잔액시산표 제출 필수');
  } else if (isOverThreshold) {
    autoRegime = 'double_entry';
    reason = `일반과세자 매출액(${formatKRW(totalIncome)})이 복식부기 기준(8,000만 원) 이상으로 복식부기 의무 대상입니다.`;
    guidanceNotes.push('복식부기의무자가 간편장부로 신고 시 무기장가산세(산출세액 20%)가 부과될 수 있으므로 복식부기 서식으로 신고하세요.');
    guidanceNotes.push('홈택스 종합소득세 신고 시 재무상태표 · 손익계산서 · 합계잔액시산표 · 조정계산서 서식을 함께 작성합니다.');
  } else if (isGeneral) {
    autoRegime = 'simplified';
    const remaining = Math.max(0, DOUBLE_ENTRY_GENERAL_SALES_THRESHOLD - totalIncome);
    reason = `일반과세자 조회 매출액(${formatKRW(totalIncome)})이 8,000만 원 미만입니다 (기준까지 ${formatKRW(remaining)} 여유).`;
    guidanceNotes.push('직전연도 매출이 8,000만 원 이상(부동산임대업 등은 7,500만 원 이상)이었다면 올해 매출과 무관하게 복식부기 의무자이므로 위에서 [복식부기 서식]으로 전환하세요.');
  } else if (bType === 'individual') {
    autoRegime = 'simplified';
    reason = '개인(비사업자)은 양도소득세 취득가액·자본적지출 명세 중심으로 관리됩니다.';
    guidanceNotes.push('반복적 부동산 매매 시 매매사업자(복식부기/간편장부) 해당 여부를 확인하세요.');
  } else {
    autoRegime = 'simplified';
    reason = `${BUSINESS_TYPE_LABELS[bType]} — 기본 간편장부 서식이 적용됩니다 (필요 시 복식부기 서식으로 전환 가능).`;
    guidanceNotes.push('업종별 복식부기 기준(부동산임대업 7,500만 원 · 도소매/매매업 등 업종별 기준) 초과 시 복식부기 서식을 선택해 출력하세요.');
  }

  const regime: BookkeepingRegime = modeOverride === 'auto' ? autoRegime : modeOverride;
  const regimeLabel =
    regime === 'double_entry'
      ? modeOverride === 'double_entry' && autoRegime !== 'double_entry'
        ? '복식부기 서식 (수동 선택)'
        : '복식부기 의무 대상'
      : modeOverride === 'simplified' && autoRegime === 'double_entry'
        ? '간편장부 서식 (수동 선택)'
        : '간편장부 대상';

  return {
    regime,
    regimeLabel,
    reason,
    thresholdAmount: DOUBLE_ENTRY_GENERAL_SALES_THRESHOLD,
    currentSalesAmount: totalIncome,
    isOverThreshold,
    isCorporate,
    guidanceNotes,
  };
}

export type AccountClass = '자산' | '부채' | '자본' | '수익' | '비용';

export interface DoubleEntryJournalLine {
  entryId: string;
  evidenceCode: string;
  transactionDate: string;
  caseNumber: string;
  description: string;
  counterpartyName: string;
  side: '차변' | '대변';
  accountCode: string;
  accountName: string;
  accountClass: AccountClass;
  debit: number;
  credit: number;
}

export interface TrialBalanceRow {
  accountCode: string;
  accountName: string;
  accountClass: AccountClass;
  debitTotal: number;
  creditTotal: number;
  debitBalance: number;
  creditBalance: number;
}

export interface IncomeStatementLine {
  section: '매출액' | '판매비와관리비' | '영업외수익' | '영업외비용';
  accountCode: string;
  accountName: string;
  amount: number;
}

export interface BalanceSheetLine {
  section: '자산' | '부채' | '자본(당기변동)';
  accountCode: string;
  accountName: string;
  amount: number;
}

export interface DoubleEntryPackage {
  journalLines: DoubleEntryJournalLine[];
  totalDebit: number;
  totalCredit: number;
  isBalanced: boolean;
  trialBalance: TrialBalanceRow[];
  incomeStatement: {
    lines: IncomeStatementLine[];
    totalRevenue: number;
    totalOperatingExpense: number;
    operatingProfit: number;
    totalNonOperatingIncome: number;
    totalNonOperatingExpense: number;
    netIncome: number;
  };
  balanceSheet: {
    lines: BalanceSheetLine[];
    totalAssetsDelta: number;
    totalLiabilitiesDelta: number;
    totalEquityDelta: number;
  };
}

function resolveSettlementAccount(
  paymentMethod: PaymentMethod,
  isIncome: boolean
): { code: string; name: string; accountClass: AccountClass } {
  if (paymentMethod === 'cash') {
    return { code: '101', name: '현금', accountClass: '자산' };
  }
  if (paymentMethod === 'card') {
    return isIncome
      ? { code: '108', name: '외상매출금(카드)', accountClass: '자산' }
      : { code: '253', name: '미지급금(신용카드)', accountClass: '부채' };
  }
  return { code: '103', name: '보통예금', accountClass: '자산' };
}

function resolvePrimaryAccount(
  entry: LedgerEntry,
  assetType?: AssetType
): { code: string; name: string; accountClass: AccountClass; isLine?: IncomeStatementLine['section'] } {
  if (entry.ledgerSection === 'income') {
    switch (entry.auctionCategory) {
      case '계약금·중도금 수령':
        return { code: '259', name: '선수금(매도계약금·중도금)', accountClass: '부채' };
      case '보증금·간주임대료':
        return { code: '295', name: '임대보증금', accountClass: '부채' };
      case '월세·임대료 수입':
        return { code: '411', name: '임대료수입', accountClass: '수익', isLine: '매출액' };
      case '관리비·공과금 정산수입':
        return { code: '412', name: '관리비정산수입', accountClass: '수익', isLine: '매출액' };
      case '배당금·공탁금 수령':
        return { code: '903', name: '배당·채권회수수익', accountClass: '수익', isLine: '영업외수익' };
      case '위약금·보상금':
        return { code: '930', name: '잡이익(위약금·보상금)', accountClass: '수익', isLine: '영업외수익' };
      case '이자·환급·기타수입':
        return { code: '901', name: '이자·환급수익', accountClass: '수익', isLine: '영업외수익' };
      case '매도대금(양도/매각)':
      case '임대·매도수입':
      default:
        return { code: '401', name: '매출(자산매도·양도수익)', accountClass: '수익', isLine: '매출액' };
    }
  }

  if (entry.ledgerSection === 'fixed_asset') {
    if (assetType === 'vehicle') {
      return { code: '208', name: '차량운반구(취득원가)', accountClass: '자산' };
    }
    if (assetType === 'movable' || assetType === 'other') {
      return { code: '146', name: '상품·동산자산(취득원가)', accountClass: '자산' };
    }
    if (entry.expenditureNature === 'capital') {
      return { code: '202', name: '건물·부동산(자본적지출)', accountClass: '자산' };
    }
    return { code: '202', name: '건물·토지(취득원가)', accountClass: '자산' };
  }

  switch (entry.auctionCategory) {
    case '수익적지출(수선)':
      return { code: '820', name: '수선비', accountClass: '비용', isLine: '판매비와관리비' };
    case '대출이자':
      return { code: '931', name: '이자비용', accountClass: '비용', isLine: '영업외비용' };
    case '보유관리·보험':
      return { code: '817', name: '세금과공과·보험·관리비', accountClass: '비용', isLine: '판매비와관리비' };
    case '중개보수':
      return { code: '831', name: '지급수수료(중개보수)', accountClass: '비용', isLine: '판매비와관리비' };
    case '체납관리비':
      return { code: '821', name: '관리비대납비용', accountClass: '비용', isLine: '판매비와관리비' };
    default:
      return { code: '839', name: '기타판매비와관리비', accountClass: '비용', isLine: '판매비와관리비' };
  }
}

export function buildDoubleEntryPackage(
  entries: LedgerEntry[],
  cases: AuctionCase[]
): DoubleEntryPackage {
  const caseMap = new Map(cases.map((c) => [c.id, c]));
  const sorted = [...entries].sort((a, b) => {
    const d = a.transactionDate.localeCompare(b.transactionDate);
    return d !== 0 ? d : a.evidenceCode.localeCompare(b.evidenceCode);
  });

  const journalLines: DoubleEntryJournalLine[] = [];
  const tbMap = new Map<string, TrialBalanceRow>();
  const isMap = new Map<string, IncomeStatementLine>();

  const pushLine = (
    line: DoubleEntryJournalLine,
    isSection?: IncomeStatementLine['section']
  ) => {
    journalLines.push(line);
    const key = `${line.accountCode}_${line.accountName}`;
    const prev = tbMap.get(key) || {
      accountCode: line.accountCode,
      accountName: line.accountName,
      accountClass: line.accountClass,
      debitTotal: 0,
      creditTotal: 0,
      debitBalance: 0,
      creditBalance: 0,
    };
    prev.debitTotal += line.debit;
    prev.creditTotal += line.credit;
    tbMap.set(key, prev);

    if (isSection) {
      const isPrev = isMap.get(key) || {
        section: isSection,
        accountCode: line.accountCode,
        accountName: line.accountName,
        amount: 0,
      };
      isPrev.amount += line.accountClass === '수익' ? line.credit - line.debit : line.debit - line.credit;
      isMap.set(key, isPrev);
    }
  };

  for (const e of sorted) {
    if (e.totalAmount <= 0) continue;
    const c = caseMap.get(e.caseId);
    const caseNumber = c?.caseNumber || '-';
    const isIncome = e.ledgerSection === 'income';
    const settle = resolveSettlementAccount(e.paymentMethod, isIncome);
    const primary = resolvePrimaryAccount(e, c?.assetType);

    if (isIncome) {
      // 차변: 보통예금/현금/외상매출금(카드) (합계금액)
      pushLine({
        entryId: e.id,
        evidenceCode: e.evidenceCode,
        transactionDate: e.transactionDate,
        caseNumber,
        description: e.description,
        counterpartyName: e.counterpartyName,
        side: '차변',
        accountCode: settle.code,
        accountName: settle.name,
        accountClass: settle.accountClass,
        debit: e.totalAmount,
        credit: 0,
      });

      const baseCredit = e.vatAmount > 0 ? Math.max(0, e.totalAmount - e.vatAmount) : e.totalAmount;
      if (baseCredit > 0) {
        pushLine(
          {
            entryId: e.id,
            evidenceCode: e.evidenceCode,
            transactionDate: e.transactionDate,
            caseNumber,
            description: e.description,
            counterpartyName: e.counterpartyName,
            side: '대변',
            accountCode: primary.code,
            accountName: primary.name,
            accountClass: primary.accountClass,
            debit: 0,
            credit: baseCredit,
          },
          primary.isLine
        );
      }
      if (e.vatAmount > 0) {
        pushLine({
          entryId: e.id,
          evidenceCode: e.evidenceCode,
          transactionDate: e.transactionDate,
          caseNumber,
          description: `${e.description} (매출부가세)`,
          counterpartyName: e.counterpartyName,
          side: '대변',
          accountCode: '255',
          accountName: '부가세예수금',
          accountClass: '부채',
          debit: 0,
          credit: e.vatAmount,
        });
      }
    } else {
      // 지출 / 고정자산
      const deductibleVat = e.isVatDeductible && e.vatAmount > 0 ? e.vatAmount : 0;
      const baseDebit = Math.max(0, e.totalAmount - deductibleVat);

      if (baseDebit > 0) {
        pushLine(
          {
            entryId: e.id,
            evidenceCode: e.evidenceCode,
            transactionDate: e.transactionDate,
            caseNumber,
            description: e.description,
            counterpartyName: e.counterpartyName,
            side: '차변',
            accountCode: primary.code,
            accountName: primary.name,
            accountClass: primary.accountClass,
            debit: baseDebit,
            credit: 0,
          },
          primary.isLine
        );
      }
      if (deductibleVat > 0) {
        pushLine({
          entryId: e.id,
          evidenceCode: e.evidenceCode,
          transactionDate: e.transactionDate,
          caseNumber,
          description: `${e.description} (매입공제부가세)`,
          counterpartyName: e.counterpartyName,
          side: '차변',
          accountCode: '135',
          accountName: '부가세대급금',
          accountClass: '자산',
          debit: deductibleVat,
          credit: 0,
        });
      }

      // 대변: 보통예금 / 미지급금(카드) / 현금
      pushLine({
        entryId: e.id,
        evidenceCode: e.evidenceCode,
        transactionDate: e.transactionDate,
        caseNumber,
        description: e.description,
        counterpartyName: e.counterpartyName,
        side: '대변',
        accountCode: settle.code,
        accountName: settle.name,
        accountClass: settle.accountClass,
        debit: 0,
        credit: e.totalAmount,
      });
    }
  }

  let totalDebit = 0;
  let totalCredit = 0;
  const trialBalance = Array.from(tbMap.values())
    .map((row) => {
      totalDebit += row.debitTotal;
      totalCredit += row.creditTotal;
      const diff = row.debitTotal - row.creditTotal;
      return {
        ...row,
        debitBalance: diff > 0 ? diff : 0,
        creditBalance: diff < 0 ? Math.abs(diff) : 0,
      };
    })
    .sort((a, b) => a.accountCode.localeCompare(b.accountCode));

  const isLines = Array.from(isMap.values()).sort((a, b) => a.accountCode.localeCompare(b.accountCode));
  const totalRevenue = isLines
    .filter((l) => l.section === '매출액')
    .reduce((s, l) => s + l.amount, 0);
  const totalOperatingExpense = isLines
    .filter((l) => l.section === '판매비와관리비')
    .reduce((s, l) => s + l.amount, 0);
  const operatingProfit = totalRevenue - totalOperatingExpense;
  const totalNonOperatingIncome = isLines
    .filter((l) => l.section === '영업외수익')
    .reduce((s, l) => s + l.amount, 0);
  const totalNonOperatingExpense = isLines
    .filter((l) => l.section === '영업외비용')
    .reduce((s, l) => s + l.amount, 0);
  const netIncome = operatingProfit + totalNonOperatingIncome - totalNonOperatingExpense;

  const bsLines: BalanceSheetLine[] = [];
  let totalAssetsDelta = 0;
  let totalLiabilitiesDelta = 0;
  for (const row of trialBalance) {
    if (row.accountClass === '자산') {
      const amt = row.debitTotal - row.creditTotal;
      bsLines.push({ section: '자산', accountCode: row.accountCode, accountName: row.accountName, amount: amt });
      totalAssetsDelta += amt;
    } else if (row.accountClass === '부채') {
      const amt = row.creditTotal - row.debitTotal;
      bsLines.push({ section: '부채', accountCode: row.accountCode, accountName: row.accountName, amount: amt });
      totalLiabilitiesDelta += amt;
    }
  }
  bsLines.push({
    section: '자본(당기변동)',
    accountCode: '375',
    accountName: '당기순이익(미처분이익잉여금 증감)',
    amount: netIncome,
  });

  return {
    journalLines,
    totalDebit,
    totalCredit,
    isBalanced: Math.round(totalDebit) === Math.round(totalCredit),
    trialBalance,
    incomeStatement: {
      lines: isLines,
      totalRevenue,
      totalOperatingExpense,
      operatingProfit,
      totalNonOperatingIncome,
      totalNonOperatingExpense,
      netIncome,
    },
    balanceSheet: {
      lines: bsLines,
      totalAssetsDelta,
      totalLiabilitiesDelta,
      totalEquityDelta: netIncome,
    },
  };
}



