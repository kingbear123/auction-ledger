import type {
  AssetType,
  AuctionCase,
  BusinessAccountingConfig,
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
  TaxAdjustmentItem,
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
    taxHint: '취득부대비용 (금융기관·은행 매각 기준 할인액 한도 인정, 영수증 보관)',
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
    taxHint: '명도합의서+이체확인증 보관 (비사업자 양도세는 강제집행·소송비용만 인정 원칙)',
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
    taxHint: '자산가치 증가 지출(양도세 필요경비 인정 — 세금계산서·카드·현금영수증 필수)',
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
    taxHint: '사업자 당기 수선비 인정 (비사업자 개인 양도세 필요경비 불인정 주의)',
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
    taxHint: '사업소득 이자비용 인정 (단, 비사업자 양도세 필요경비 불인정 · 부가세 면세)',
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
    taxHint: '보유유지비(제세공과금/보험료/관리비 — 사업소득 필요경비)',
  },
  {
    id: '취득 중개보수',
    label: '부동산/차량 취득 중개보수 (매수 복비)',
    flow: 'expense',
    taxAccountLine: '취득부대비용(중개보수)',
    defaultSection: 'fixed_asset',
    defaultNature: 'acquisition',
    defaultDocCategory: 'tax_registration',
    driveSubfolder: '02_취득등기_세금',
    taxHint: '취득원가 가산 (현금영수증·세금계산서 수취 필수)',
  },
  {
    id: '중개보수',
    label: '양도 · 임대 중개보수 (매도/임대 복비)',
    flow: 'expense',
    taxAccountLine: '지급수수료(중개보수)',
    defaultSection: 'expense',
    defaultNature: 'acquisition',
    defaultDocCategory: 'holding_finance',
    driveSubfolder: '05_보유_금융_기타',
    taxHint: '매도·임대 수수료 — 적격증빙 수취 시 양도비·필요경비 인정',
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

  // ===== 수입 (매출 · 수익 · 보증금) =====
  {
    id: '매도대금(양도/매각)',
    label: '매도 대금 (양도 · 잔금 · 매각 수입)',
    flow: 'income',
    taxAccountLine: '매도·양도수입',
    defaultSection: 'income',
    defaultNature: 'income',
    defaultDocCategory: 'holding_finance',
    driveSubfolder: '05_보유_금융_기타',
    taxHint: '물건 매도/양도 잔금 — 매도 완료 시 누적 선수금·취득원가가 자동 정산됩니다',
  },
  {
    id: '계약금·중도금 수령',
    label: '매도 계약금 · 중도금 수령 (선수금)',
    flow: 'income',
    taxAccountLine: '선수금(매도계약금)',
    defaultSection: 'income',
    defaultNature: 'income',
    defaultDocCategory: 'holding_finance',
    driveSubfolder: '05_보유_금융_기타',
    taxHint: '잔금일 전 수령한 계약금·중도금 (복식부기 선수금 부채 → 잔금 시 매출 자동 대체)',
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
    taxHint: '임대료 수입 (상가 등 과세 임대 시 매월 약정일 세금계산서·매출부가세 확인)',
  },
  {
    id: '임대보증금 수령',
    label: '임대 보증금 수령 (반환 부채 · 소득 제외)',
    flow: 'income',
    taxAccountLine: '임대보증금(부채)',
    defaultSection: 'income',
    defaultNature: 'income',
    defaultDocCategory: 'holding_finance',
    driveSubfolder: '05_보유_금융_기타',
    vatAlwaysExempt: true,
    taxHint: '임차인에게 반환할 보증금 — 종소세 총수입금액에서 자동 제외되고 복식부기 부채로 기록됩니다',
  },
  {
    id: '간주임대료 정산',
    label: '간주임대료 정산 (상가 부가세 · 3주택↑ 종소세)',
    flow: 'income',
    taxAccountLine: '임대수입(간주임대료)',
    defaultSection: 'income',
    defaultNature: 'income',
    defaultDocCategory: 'holding_finance',
    driveSubfolder: '05_보유_금융_기타',
    vatAlwaysExempt: false,
    taxHint: '보증금 × 정기예금이자율로 계산된 간주임대료 (상가 부가세·주택 3채↑ 3억 초과 시)',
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
    taxHint: '상가 임차인에게 별도 징수하는 관리비 수입은 부가세 과세(단순 실비 납부대행 제외)',
  },
  {
    id: '이자·환급·기타수입',
    label: '환급가산금 · 예금이자 · 기타 사업수입',
    flow: 'income',
    taxAccountLine: '기타 사업수입',
    defaultSection: 'income',
    defaultNature: 'income',
    defaultDocCategory: 'etc',
    driveSubfolder: '05_보유_금융_기타',
    vatAlwaysExempt: true,
    taxHint: '환급가산금(이자)·예금이자·기타 잡수입 (취득세 원금 환급은 취득원가에서 차감)',
  },
];

export const EXPENSE_CATEGORIES = AUCTION_CATEGORIES.filter((c) => c.flow === 'expense');
export const INCOME_CATEGORIES = AUCTION_CATEGORIES.filter((c) => c.flow === 'income');

export function isLiabilityDepositCategory(categoryId: string): boolean {
  return categoryId === '임대보증금 수령' || categoryId === '보증금·간주임대료';
}

export function isAdvanceReceiptCategory(categoryId: string): boolean {
  return categoryId === '계약금·중도금 수령';
}

export function findCategoryDef(categoryId: string): AuctionCategoryDef {
  if (categoryId === '임대·매도수입') {
    return (
      AUCTION_CATEGORIES.find((c) => c.id === '매도대금(양도/매각)') ||
      INCOME_CATEGORIES[0]
    );
  }
  if (categoryId === '보증금·간주임대료') {
    return (
      AUCTION_CATEGORIES.find((c) => c.id === '임대보증금 수령') ||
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

  const bType = userProfile?.businessType || 'general';
  const isIndividual = bType === 'individual';
  const isSimplified = bType === 'simplified';
  const isCorporate = bType === 'corporate' || bType === 'corporate_exempt';

  // 1. Check 30,000 KRW qualified evidence rule for business expenses/acquisitions
  //    (skip for income, non-business individuals, eviction agreements, and court/contract transfer payments for acquisition price or bank loan interest)
  const isTransferExemptFromQualifiedRule =
    input.evidenceType === 'transfer_agreement' &&
    (catDef.id === '낙찰가/잔금' || catDef.id === '대출이자');

  if (
    ledgerSection !== 'income' &&
    !isIndividual &&
    input.totalAmount > 30000 &&
    !isQualifiedEvidence(input.evidenceType) &&
    catDef.id !== '명도·이사비' &&
    !isTransferExemptFromQualifiedRule
  ) {
    warnings.push('3만원 초과 비적격증빙 (가산세 2% 주의)');
  }

  // 2. Eviction / unpaid maintenance fee / capital repair evidence guidance
  if (catDef.id === '명도·이사비') {
    if (isIndividual) {
      warnings.push('비사업자 양도세는 점유자 명도 합의금 원칙 불인정 (소송·강제집행 비용만 검토)');
    } else if (input.evidenceType === 'none') {
      warnings.push('명도합의서 + 계좌이체확인증 첨부 필요');
    }
  }
  if (catDef.id === '체납관리비') {
    warnings.push('공용부분 대납 증빙 확인 (세무 검토 권장)');
  }
  if (expenditureNature === 'capital' && !isQualifiedEvidence(input.evidenceType)) {
    warnings.push('자본적지출 적격증빙 미비 — 양도세 필요경비 불인정 주의');
  }

  // 3. Revenue expenditure notice for capital gains tax (not applicable to corporations paying corporate income tax)
  if (expenditureNature === 'revenue' && !isCorporate) {
    warnings.push('수익적 지출 (개인 양도세 필요경비 불인정 주의)');
  }

  // 4. VAT deductibility determination (부가가치세법 제26조, 제39조, 제63조)
  let isVatDeductible = false;
  const hasVatInvoice =
    (input.evidenceType === 'tax_invoice' ||
      input.evidenceType === 'credit_card' ||
      input.evidenceType === 'cash_receipt') &&
    input.vatAmount > 0;

  if (ledgerSection !== 'income' && hasVatInvoice && !catDef.vatAlwaysExempt) {
    const isExemptUser = bType === 'exempt' || bType === 'corporate_exempt' || isIndividual;
    const subtype = auctionCase?.metadata.propertySubtype;
    const purpose = auctionCase?.metadata.acquisitionPurpose;

    const isLandAsset = auctionCase?.assetType === 'real_estate' && subtype === 'land';
    const isResidentialRental =
      auctionCase?.assetType === 'real_estate' &&
      (subtype === 'apartment' || subtype === 'villa') &&
      purpose === 'rental';
    const isSmallHousing =
      auctionCase?.assetType === 'real_estate' &&
      (subtype === 'apartment' || subtype === 'villa') &&
      typeof auctionCase.metadata.exclusiveAreaSqm === 'number' &&
      auctionCase.metadata.exclusiveAreaSqm <= 85;
    const isExemptAsset =
      auctionCase?.taxType === 'exempt' || isLandAsset || isResidentialRental || isSmallHousing;
    const isNonBizCar =
      auctionCase?.assetType === 'vehicle' && Boolean(auctionCase.metadata.isNonBusinessPassengerCar);

    if (isExemptUser) {
      isVatDeductible = false;
    } else if (isSimplified) {
      isVatDeductible = false;
      warnings.push('간이과세자 매입세액 전액공제·환급 불가 (공급대가 0.5% 세액공제만 적용)');
    } else if (isLandAsset) {
      isVatDeductible = false;
      warnings.push('토지 관련 매입세액 불공제 (부가가치세법 제39조 제1항 제7호)');
    } else if (isResidentialRental) {
      isVatDeductible = false;
      warnings.push('주택 임대용 자산 매입세액 불공제 (면적 무관 면세)');
    } else if (isExemptAsset) {
      isVatDeductible = false;
      warnings.push('면세 자산(85㎡ 이하 주택 등) 매입세액 불공제');
    } else if (isNonBizCar) {
      isVatDeductible = false;
      warnings.push('비영업용 소형승용차 매입세액 불공제 주의');
    } else {
      isVatDeductible = true;
      const isCommonAcquisitionFee =
        auctionCase?.assetType === 'real_estate' &&
        (subtype === 'commercial' || subtype === 'officetel') &&
        (catDef.id === '법무사·등기비' || catDef.id === '취득 중개보수' || catDef.id === '중개보수');
      if (auctionCase?.taxType === 'mixed' || isCommonAcquisitionFee) {
        warnings.push('토지·건물 공통매입세액 — 건물가액 비율 안분계산 필요');
      }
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

/** 양도일이 속하는 달의 말일로부터 2개월 이내 예정신고기한 산출 (소득세법 제69조 / 제105조) */
export function calculateProvisionalFilingDeadline(soldDate: string): string {
  if (!soldDate) return '';
  const parts = soldDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return '';
  // new Date(year, monthIndex + 3, 0) gives the last day of (month + 2)
  const dt = new Date(parts[0], parts[1] - 1 + 3, 0);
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

/** 공제받는 매입부가세는 원가·필요경비에서 제외하여 이중공제 방지 */
export function getNetTaxCost(e: Pick<LedgerEntry, 'totalAmount' | 'vatAmount' | 'isVatDeductible'>): number {
  return e.isVatDeductible && e.vatAmount > 0 ? Math.max(0, e.totalAmount - e.vatAmount) : e.totalAmount;
}

function isDisposalFinalEntry(e: Pick<LedgerEntry, 'ledgerSection' | 'auctionCategory'>): boolean {
  return (
    e.ledgerSection === 'income' &&
    (e.auctionCategory === '매도대금(양도/매각)' || e.auctionCategory === '임대·매도수입')
  );
}

// ===== 직접 세무신고 (홈택스 셀프 기장 요약 엔진) =====

export interface TaxAccountBucket {
  accountName: string;
  count: number;
  supplyAmount: number;
  vatAmount: number;
  totalAmount: number;
  /** 세무장부 기입액 (일반/법인: 수입은 공급가액, 비용은 공제부가세 제외 순비용) */
  taxBookAmount: number;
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
  acquisitionPurpose?: 'trading' | 'rental' | 'self_use';
  acquisitionPrice: number; // 매입/낙찰가 + 취득부대비용 (누적, 공제부가세 제외)
  capitalRepair: number; // 자본적 지출 (누적, 공제부가세 제외)
  unqualifiedCapitalRepair: number; // 적격증빙 미비 자본적지출 (주의용)
  nonDeductibleRevenueRepair: number; // 수익적 지출 (개인 양도세 불인정 참고)
  operatingExpense: number; // 이자/관리비 등 보유비용
  disposalProceeds: number; // 매도대금·계약금 수령 (공급가액 기준)
  rentalAndOtherIncome: number; // 임대료·배당 등 기타수입 (임대보증금 제외)
  recognizedCostBasis: number; // acquisitionPrice + capitalRepair
  estimatedTransferGain: number; // disposalProceeds - recognizedCostBasis
  soldDate?: string; // 매도 잔금일
  provisionalFilingDeadline?: string; // 토지등 매매차익/양도세 예정신고기한 (양도월 말일 + 2개월)
}

export interface SelfFilingSummary {
  // 1. 종합소득세 간편장부 소득금액계산서
  incomeBuckets: TaxAccountBucket[];
  expenseBuckets: TaxAccountBucket[];
  fixedAssetBuckets: TaxAccountBucket[];
  totalIncomeSupply: number; // 총수입금액(공급가액, 임대보증금·미완료 선수금 제외)
  totalIncomeVat: number;
  totalIncome: number; // 총수입(부가세 포함, 임대보증금·미완료 선수금 제외)
  totalLiabilityDeposits: number; // 임대보증금 수령액 (부채, 수익 제외)
  totalPendingAdvances: number; // 미매도 물건 계약금·중도금 선수금 (부채, 수익 제외)
  totalExpenseSupply: number;
  totalExpenseVat: number;
  totalExpense: number;
  totalExpenseTaxBook: number; // 당기 필요경비 (공제부가세 제외)
  totalFixedAssetSupply: number;
  totalFixedAssetVat: number;
  totalFixedAsset: number;
  soldPropertyCogs: number; // 당기 매도완료 물건 취득원가+자본적지출 (매출원가)
  operatingNetIncome: number; // 세무상 순이익 (총수입기장액 - 매출원가 - 당기경비)
  allInNetCashflow: number; // 전체 현금흐름 (보증금·선수금 포함 유입 - 비용 - 취득)
  obligationSalesAmount: number; // 복식부기 판정용 매출액 (공급가액, 임대보증금·미완료 선수금 제외)

  // 2. 부가가치세 직접 신고 요약
  vatSalesSupply: number; // 과세 매출 공급가액
  vatSalesTax: number; // 매출세액
  vatExemptSalesAmount: number; // 면세 매출액 (과세표준명세 면세수입)
  vatDeductiblePurchaseSupply: number; // 공제 매입 공급가액
  vatDeductiblePurchaseTax: number; // 공제 매입세액
  vatNonDeductiblePurchaseSupply: number; // 불공제 매입 공급가액
  vatNonDeductiblePurchaseTax: number; // 불공제 매입세액
  estimatedVatPayable: number; // vatSalesTax - vatDeductiblePurchaseTax

  // 3. 증빙유형별 집계
  evidenceBreakdown: EvidenceBreakdownRow[];

  // 4. 양도소득세 / 매매차익 직접 신고용 물건별 취득가액·필요경비 명세
  propertyTransfers: PropertyTransferSummaryRow[];
}

export function buildSelfFilingSummary(
  entries: LedgerEntry[],
  cases: AuctionCase[],
  allEntries?: LedgerEntry[],
  profile?: UserProfile | null
): SelfFilingSummary {
  const cumulativeEntries = allEntries && allEntries.length > 0 ? allEntries : entries;
  const bType = profile?.businessType || 'general';
  const isVatTaxpayer = bType === 'general' || bType === 'corporate';

  const incomeMap = new Map<string, TaxAccountBucket>();
  const expenseMap = new Map<string, TaxAccountBucket>();
  const fixedAssetMap = new Map<string, TaxAccountBucket>();
  const evidenceMap = new Map<EvidenceType, EvidenceBreakdownRow>();

  // Identify cases that completed disposal (매도대금) within the queried entries
  const soldCaseIdsInPeriod = new Set<string>();
  const caseFinalSaleDateMap = new Map<string, string>();
  for (const e of entries) {
    if (isDisposalFinalEntry(e)) {
      soldCaseIdsInPeriod.add(e.caseId);
      const prev = caseFinalSaleDateMap.get(e.caseId);
      if (!prev || e.transactionDate > prev) {
        caseFinalSaleDateMap.set(e.caseId, e.transactionDate);
      }
    }
  }

  const addBucket = (
    map: Map<string, TaxAccountBucket>,
    key: string,
    e: LedgerEntry,
    taxBookAmount: number
  ) => {
    const prev = map.get(key) || {
      accountName: key,
      count: 0,
      supplyAmount: 0,
      vatAmount: 0,
      totalAmount: 0,
      taxBookAmount: 0,
    };
    prev.count += 1;
    prev.supplyAmount += e.supplyAmount;
    prev.vatAmount += e.vatAmount;
    prev.totalAmount += e.totalAmount;
    prev.taxBookAmount += taxBookAmount;
    map.set(key, prev);
  };

  let totalIncomeSupply = 0;
  let totalIncomeVat = 0;
  let totalIncome = 0;
  let totalLiabilityDeposits = 0;
  let totalPendingAdvances = 0;
  let totalExpenseSupply = 0;
  let totalExpenseVat = 0;
  let totalExpense = 0;
  let totalExpenseTaxBook = 0;
  let totalFixedAssetSupply = 0;
  let totalFixedAssetVat = 0;
  let totalFixedAsset = 0;

  let vatSalesSupply = 0;
  let vatSalesTax = 0;
  let vatExemptSalesAmount = 0;
  let vatDeductiblePurchaseSupply = 0;
  let vatDeductiblePurchaseTax = 0;
  let vatNonDeductiblePurchaseSupply = 0;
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
      evRow.incomeCount += 1;
      evRow.incomeTotal += e.totalAmount;

      if (isLiabilityDepositCategory(e.auctionCategory)) {
        // 임대보증금은 부채(예수보증금)이므로 총수입금액 및 부가세 과세표준에서 제외
        totalLiabilityDeposits += e.totalAmount;
      } else if (isAdvanceReceiptCategory(e.auctionCategory) && !soldCaseIdsInPeriod.has(e.caseId)) {
        // 매도 잔금 미완료 계약금·중도금은 선수금(부채)으로 보류
        totalPendingAdvances += e.totalAmount;
      } else {
        const incomeBookAmt = isVatTaxpayer ? e.supplyAmount : e.totalAmount;
        totalIncomeSupply += e.supplyAmount;
        totalIncomeVat += e.vatAmount;
        totalIncome += e.totalAmount;
        addBucket(incomeMap, bucketKey, e, incomeBookAmt);
        if (e.vatAmount > 0) {
          vatSalesSupply += e.supplyAmount;
          vatSalesTax += e.vatAmount;
        } else {
          vatExemptSalesAmount += e.supplyAmount;
        }
      }
    } else if (e.ledgerSection === 'expense') {
      const netCost = getNetTaxCost(e);
      totalExpenseSupply += e.supplyAmount;
      totalExpenseVat += e.vatAmount;
      totalExpense += e.totalAmount;
      totalExpenseTaxBook += netCost;
      addBucket(expenseMap, bucketKey, e, netCost);
      if (e.isVatDeductible && e.vatAmount > 0) {
        vatDeductiblePurchaseSupply += e.supplyAmount;
        vatDeductiblePurchaseTax += e.vatAmount;
        evRow.deductibleVat += e.vatAmount;
      } else if (e.vatAmount > 0) {
        vatNonDeductiblePurchaseSupply += e.supplyAmount;
        vatNonDeductiblePurchaseTax += e.vatAmount;
      }
      evRow.expenseCount += 1;
      evRow.expenseTotal += e.totalAmount;
    } else {
      const netCost = getNetTaxCost(e);
      totalFixedAssetSupply += e.supplyAmount;
      totalFixedAssetVat += e.vatAmount;
      totalFixedAsset += e.totalAmount;
      addBucket(fixedAssetMap, bucketKey, e, netCost);
      if (e.isVatDeductible && e.vatAmount > 0) {
        vatDeductiblePurchaseSupply += e.supplyAmount;
        vatDeductiblePurchaseTax += e.vatAmount;
        evRow.deductibleVat += e.vatAmount;
      } else if (e.vatAmount > 0) {
        vatNonDeductiblePurchaseSupply += e.supplyAmount;
        vatNonDeductiblePurchaseTax += e.vatAmount;
      }
      evRow.expenseCount += 1;
      evRow.expenseTotal += e.totalAmount;
    }
    evidenceMap.set(e.evidenceType, evRow);
  }

  // Also include prior-period advance receipts for cases sold in this period
  const periodEntryIds = new Set(entries.map((e) => e.id));
  for (const e of cumulativeEntries) {
    if (
      !periodEntryIds.has(e.id) &&
      e.ledgerSection === 'income' &&
      isAdvanceReceiptCategory(e.auctionCategory) &&
      soldCaseIdsInPeriod.has(e.caseId)
    ) {
      const incomeBookAmt = isVatTaxpayer ? e.supplyAmount : e.totalAmount;
      totalIncomeSupply += e.supplyAmount;
      totalIncomeVat += e.vatAmount;
      totalIncome += e.totalAmount;
      addBucket(incomeMap, '매도대금(전기선수금대체)', e, incomeBookAmt);
      if (e.vatAmount > 0) {
        vatSalesSupply += e.supplyAmount;
        vatSalesTax += e.vatAmount;
      } else {
        vatExemptSalesAmount += e.supplyAmount;
      }
    }
  }

  // Compute cumulative cost of goods sold for properties disposed in this period
  let soldPropertyCogs = 0;
  for (const caseId of soldCaseIdsInPeriod) {
    for (const e of cumulativeEntries) {
      if (e.caseId === caseId && e.ledgerSection === 'fixed_asset') {
        soldPropertyCogs += getNetTaxCost(e);
      }
    }
  }

  // Active case IDs in the queried period
  const activeCaseIds = new Set(entries.map((e) => e.caseId));

  const propertyTransfers: PropertyTransferSummaryRow[] = cases
    .filter((c) => activeCaseIds.has(c.id))
    .map((c) => {
      // Use cumulativeEntries so cross-year acquisition & capital costs are preserved on sale
      const cEntries = cumulativeEntries.filter((e) => e.caseId === c.id);
      let acquisitionPrice = 0;
      let capitalRepair = 0;
      let unqualifiedCapitalRepair = 0;
      let nonDeductibleRevenueRepair = 0;
      let operatingExpense = 0;
      let disposalProceeds = 0;
      let rentalAndOtherIncome = 0;
      let soldDate: string | undefined = caseFinalSaleDateMap.get(c.id);

      for (const e of cEntries) {
        if (e.ledgerSection === 'income') {
          if (isLiabilityDepositCategory(e.auctionCategory)) {
            continue;
          }
          if (isDisposalFinalEntry(e) || isAdvanceReceiptCategory(e.auctionCategory)) {
            disposalProceeds += e.supplyAmount;
            if (isDisposalFinalEntry(e) && (!soldDate || e.transactionDate > soldDate)) {
              soldDate = e.transactionDate;
            }
          } else {
            rentalAndOtherIncome += e.supplyAmount;
          }
        } else {
          const netCost = getNetTaxCost(e);
          if (e.expenditureNature === 'acquisition') {
            acquisitionPrice += netCost;
          } else if (e.expenditureNature === 'capital') {
            capitalRepair += netCost;
            if (!isQualifiedEvidence(e.evidenceType)) {
              unqualifiedCapitalRepair += netCost;
            }
          } else if (e.expenditureNature === 'revenue') {
            nonDeductibleRevenueRepair += netCost;
          } else {
            operatingExpense += netCost;
          }
        }
      }

      const recognizedCostBasis = acquisitionPrice + capitalRepair;
      return {
        caseId: c.id,
        caseNumber: c.caseNumber,
        title: c.title,
        saleTypeLabel: SALE_TYPE_LABELS[getCaseSaleType(c)],
        acquisitionPurpose: c.metadata.acquisitionPurpose,
        acquisitionPrice,
        capitalRepair,
        unqualifiedCapitalRepair,
        nonDeductibleRevenueRepair,
        operatingExpense,
        disposalProceeds,
        rentalAndOtherIncome,
        recognizedCostBasis,
        estimatedTransferGain: disposalProceeds - recognizedCostBasis,
        soldDate,
        provisionalFilingDeadline: soldDate ? calculateProvisionalFilingDeadline(soldDate) : undefined,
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

  // Optional building depreciation closing deduction (only when user enables checkbox)
  if (profile?.accountingConfig?.depreciationConfig?.enabled) {
    const depSchedule = computeBuildingDepreciationSchedule(
      allEntries || entries,
      cases,
      profile.accountingConfig
    );
    if (depSchedule.totalDepreciation > 0) {
      const depAmt = depSchedule.totalDepreciation;
      const existingDep = expenseMap.get('건물 감가상각비') || {
        accountName: '건물 감가상각비',
        count: 0,
        supplyAmount: 0,
        vatAmount: 0,
        totalAmount: 0,
        taxBookAmount: 0,
      };
      existingDep.count += depSchedule.items.length;
      existingDep.supplyAmount += depAmt;
      existingDep.totalAmount += depAmt;
      existingDep.taxBookAmount += depAmt;
      expenseMap.set('건물 감가상각비', existingDep);

      totalExpenseSupply += depAmt;
      totalExpense += depAmt;
      totalExpenseTaxBook += depAmt;
    }
  }

  const recognizedIncomeBase = isVatTaxpayer ? totalIncomeSupply : totalIncome;
  const operatingNetIncome = recognizedIncomeBase - soldPropertyCogs - totalExpenseTaxBook;
  const allInNetCashflow =
    totalIncome + totalLiabilityDeposits + totalPendingAdvances - totalExpense - totalFixedAsset;

  return {
    incomeBuckets: Array.from(incomeMap.values()).sort((a, b) => b.taxBookAmount - a.taxBookAmount),
    expenseBuckets: Array.from(expenseMap.values()).sort((a, b) => b.taxBookAmount - a.taxBookAmount),
    fixedAssetBuckets: Array.from(fixedAssetMap.values()).sort((a, b) => b.taxBookAmount - a.taxBookAmount),
    totalIncomeSupply,
    totalIncomeVat,
    totalIncome,
    totalLiabilityDeposits,
    totalPendingAdvances,
    totalExpenseSupply,
    totalExpenseVat,
    totalExpense,
    totalExpenseTaxBook,
    totalFixedAssetSupply,
    totalFixedAssetVat,
    totalFixedAsset,
    soldPropertyCogs,
    operatingNetIncome,
    allInNetCashflow,
    obligationSalesAmount: totalIncomeSupply,
    vatSalesSupply,
    vatSalesTax,
    vatExemptSalesAmount,
    vatDeductiblePurchaseSupply,
    vatDeductiblePurchaseTax,
    vatNonDeductiblePurchaseSupply,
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
  statutoryThresholdAmount: number;
  statutoryThresholdLabel: string;
  currentSalesAmount: number;
  isOverThreshold: boolean;
  isCorporate: boolean;
  guidanceNotes: string[];
}

export const DOUBLE_ENTRY_GENERAL_SALES_THRESHOLD = 80_000_000;
export const STATUTORY_RENTAL_DOUBLE_ENTRY_THRESHOLD = 75_000_000;
export const STATUTORY_TRADING_DOUBLE_ENTRY_THRESHOLD = 300_000_000;

export function evaluateBookkeepingObligation(
  profile: UserProfile | null,
  obligationSalesAmount: number,
  modeOverride: BookkeepingModeChoice = 'auto',
  cases: AuctionCase[] = []
): BookkeepingObligationAssessment {
  const bType = profile?.businessType || 'general';
  const isCorporate = bType === 'corporate' || bType === 'corporate_exempt';
  const isGeneral = bType === 'general';
  const isExemptBiz = bType === 'exempt';

  // Determine whether this business is predominantly real-estate rental vs trading
  const hasTradingCase = cases.some((c) => c.metadata.acquisitionPurpose === 'trading');
  const hasRentalCase = cases.some((c) => c.metadata.acquisitionPurpose === 'rental');
  const isRentalPrimary =
    (!hasTradingCase && hasRentalCase) ||
    (!hasTradingCase && Boolean(profile?.businessName && profile.businessName.includes('임대')));

  const statutoryThresholdAmount = isCorporate
    ? 0
    : isRentalPrimary
      ? STATUTORY_RENTAL_DOUBLE_ENTRY_THRESHOLD
      : STATUTORY_TRADING_DOUBLE_ENTRY_THRESHOLD;
  const statutoryThresholdLabel = isCorporate
    ? '법인 무조건 복식부기'
    : isRentalPrimary
      ? '부동산임대업 법정 기준 7,500만 원'
      : '부동산매매업·도소매업 법정 기준 3억 원 (임대 겸업 시 7,500만 원 안분)';

  // General taxpayer uses user-configured 8,000만 원 early-adoption threshold (or 7,500만 원 for rental)
  const effectiveThreshold = isCorporate
    ? 0
    : isRentalPrimary
      ? STATUTORY_RENTAL_DOUBLE_ENTRY_THRESHOLD
      : isGeneral
        ? DOUBLE_ENTRY_GENERAL_SALES_THRESHOLD
        : statutoryThresholdAmount;

  const isOverThreshold =
    isCorporate ||
    ((isGeneral || isExemptBiz || bType === 'simplified') &&
      effectiveThreshold > 0 &&
      obligationSalesAmount >= effectiveThreshold);

  let autoRegime: BookkeepingRegime = 'simplified';
  let reason = '';
  const guidanceNotes: string[] = [];

  if (isCorporate) {
    autoRegime = 'double_entry';
    reason = '법인사업자는 매출액 규모와 무관하게 법인세법상 복식부기 의무 대상입니다.';
    guidanceNotes.push('홈택스 법인세 신고 시 표준재무상태표 · 표준손익계산서 · 합계잔액시산표 제출 필수');
  } else if (isGeneral && isOverThreshold) {
    autoRegime = 'double_entry';
    reason = `일반과세자 공급가액 기준 매출(${formatKRW(obligationSalesAmount)})이 설정 기준(${formatKRW(effectiveThreshold)}) 이상으로 복식부기 서식을 자동 적용합니다.`;
    guidanceNotes.push(
      `소득세법 시행령 제208조 제5항 법정 기준은 직전연도 수입금액 기준 [${statutoryThresholdLabel}]입니다. (임대보증금·미완료 선수금·부가세 제외)`
    );
    guidanceNotes.push(
      '복식부기의무자가 간편장부로 신고 시 무기장가산세(산출세액 20%)가 부과되며, 간편장부 대상자가 복식부기로 기장 신고 시 기장세액공제(20%, 연 100만 원 한도) 혜택을 받을 수 있습니다.'
    );
  } else if ((isExemptBiz || bType === 'simplified') && isOverThreshold) {
    autoRegime = 'double_entry';
    reason = `${BUSINESS_TYPE_LABELS[bType]} 매출(${formatKRW(obligationSalesAmount)})이 ${statutoryThresholdLabel}을 초과하여 복식부기 서식을 자동 적용합니다.`;
    guidanceNotes.push('면세사업자도 직전연도 업종별 수입금액 기준(임대업 7,500만 원 등) 초과 시 복식부기 의무가 발생합니다.');
  } else if (isGeneral) {
    autoRegime = 'simplified';
    const remaining = Math.max(0, effectiveThreshold - obligationSalesAmount);
    reason = `일반과세자 공급가액 매출(${formatKRW(obligationSalesAmount)})이 ${formatKRW(effectiveThreshold)} 미만입니다 (기준까지 ${formatKRW(remaining)} 여유).`;
    guidanceNotes.push(
      `법정 복식부기 의무는 직전연도 수입금액(${statutoryThresholdLabel})으로 판정됩니다. 직전연도 기준 초과 시 상단에서 [복식부기 서식]을 선택하세요.`
    );
  } else if (bType === 'individual') {
    autoRegime = 'simplified';
    reason = '개인(비사업자)은 양도소득세 취득가액·자본적지출 명세 중심으로 관리됩니다.';
    guidanceNotes.push('반복적 부동산 매매 시 매매사업자 등록 및 복식부기/비교과세(소득세법 제64조) 해당 여부를 확인하세요.');
  } else {
    autoRegime = 'simplified';
    reason = `${BUSINESS_TYPE_LABELS[bType]} — 기본 간편장부 서식이 적용됩니다 (${statutoryThresholdLabel}).`;
    guidanceNotes.push('간편장부 대상자도 복식부기로 작성·신고하면 기장세액공제(산출세액 20%, 한도 100만 원) 적용이 가능합니다.');
  }

  const regime: BookkeepingRegime = modeOverride === 'auto' ? autoRegime : modeOverride;
  const regimeLabel =
    regime === 'double_entry'
      ? modeOverride === 'double_entry' && autoRegime !== 'double_entry'
        ? '복식부기 서식 (수동 선택)'
        : '복식부기 적용 대상'
      : modeOverride === 'simplified' && autoRegime === 'double_entry'
        ? '간편장부 서식 (수동 선택)'
        : '간편장부 대상';

  return {
    regime,
    regimeLabel,
    reason,
    thresholdAmount: effectiveThreshold,
    statutoryThresholdAmount,
    statutoryThresholdLabel,
    currentSalesAmount: obligationSalesAmount,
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
  section: '매출액' | '매출원가' | '판매비와관리비' | '영업외수익' | '영업외비용';
  ntsCode: string;
  accountCode: string;
  accountName: string;
  amount: number;
}

export interface CogsSchedule {
  openingInventory: number;
  currentInventoryAcquisitions: number;
  endingInventory: number;
  otherDisposedAssetCost: number;
  totalCogs: number;
}

export interface BalanceSheetLine {
  section: '자산' | '부채' | '자본';
  ntsCode: string;
  accountCode: string;
  accountName: string;
  openingAmount: number;
  /** 당기 증감액 (기존 호환용 amount 필드 유지) */
  amount: number;
  endingAmount: number;
}

export interface ClassifiedBalanceSheet {
  quickAssets: BalanceSheetLine[];
  quickAssetsTotal: number;
  inventoryAssets: BalanceSheetLine[];
  inventoryAssetsTotal: number;
  currentAssetsTotal: number;
  tangibleAssets: BalanceSheetLine[];
  nonCurrentAssetsTotal: number;
  currentLiabilities: BalanceSheetLine[];
  currentLiabilitiesTotal: number;
  nonCurrentLiabilities: BalanceSheetLine[];
  nonCurrentLiabilitiesTotal: number;
  equityItems: BalanceSheetLine[];
  equityTotal: number;
}

export interface CostStatementLine {
  itemNo: string;
  label: string;
  amount: number;
  note: string;
}

export interface CostStatementPropertyRow {
  caseId: string;
  caseNumber: string;
  title: string;
  isSold: boolean;
  purchasePrice: number;
  acquisitionFees: number;
  capitalRepair: number;
  totalCost: number;
}

export interface ParcelCostSchedule {
  /** 01 Ⅰ. 재료비 (= 02 건설용지비) */
  materialCost: number;
  /** 03 ① 기초재고액 */
  landOpening: number;
  /** 04 ② 당기매입액 (경매·공매·일반매매 매입/낙찰가) */
  landAcquisitions: number;
  /** 05 ③ 기말재고액 */
  landEnding: number;
  /** 11 Ⅱ. 노무비 */
  laborCost: number;
  /** 16 Ⅲ. 외주비 (자본적지출 공사비 — 샷시·보일러·배관·대수선 등) */
  outsourcingCost: number;
  /** 17 Ⅳ. 경비 소계 (25 + 34 + 41 + 43) */
  overheadTotal: number;
  /** 25 8. 세금과공과 (취득세·등록면허세·지방교육세 + 국민주택채권 할인료·인지대) */
  overheadTaxAndDues: number;
  /** 34 17. 지급수수료 (법무사·등기비 + 취득 중개보수) */
  overheadCommissions: number;
  /** 41 24. 보상비 (명도 합의금·이사비·강제집행비) */
  overheadCompensation: number;
  /** 43 26. 기타 소계 (기타 판매용부동산 취득부대원가) */
  overheadOther: number;
  /** 48 Ⅴ. 당기총공사비용 (Ⅰ + Ⅱ + Ⅲ + Ⅳ) */
  totalCurrentConstructionCost: number;
  /** 50 Ⅶ. 기초미완성주택 등 */
  openingWip: number;
  /** 51 Ⅷ. 합계 (Ⅴ + Ⅵ + Ⅶ) */
  subtotalWip: number;
  /** 52 Ⅸ. 기말미완성주택 등 */
  endingWip: number;
  /** 54 Ⅺ. 당기완성주택 등 공사비 (Ⅷ - Ⅸ - Ⅹ) — 표준손익계산서 17번 ② 당기총원가와 일치 */
  completedHousingCost: number;
}

export interface StandardCostStatement {
  openingInventory: number;
  currentCostLines: CostStatementLine[];
  totalCurrentCost: number;
  totalAvailableCost: number;
  endingInventory: number;
  otherDisposedAssetCost: number;
  costOfGoodsSold: number;
  propertyRows: CostStatementPropertyRow[];
  /** 국세청 [별지 제40호의8서식] 제3쪽 3. 분양원가 명세서 (건설업 및 부동산매매업, 01~54) */
  parcelCostSchedule: ParcelCostSchedule;
}

export interface AccountLedgerRow {
  transactionDate: string;
  evidenceCode: string;
  slipNo: string;
  description: string;
  counterpartyName: string;
  debit: number;
  credit: number;
  runningBalance: number;
}

export interface AccountLedgerGroup {
  accountCode: string;
  accountName: string;
  accountClass: AccountClass;
  ntsCode: string;
  openingBalance: number;
  rows: AccountLedgerRow[];
  totalDebit: number;
  totalCredit: number;
  endingBalance: number;
}

export interface FullTrialBalancePackage {
  rows: TrialBalanceRow[];
  totalDebitSum: number;
  totalCreditSum: number;
  totalDebitBalance: number;
  totalCreditBalance: number;
  isBalanced: boolean;
}

export interface BuildingDepreciationItem {
  caseId: string;
  caseNumber: string;
  title: string;
  costBasis: number;
  buildingValue: number;
  buildingRatioPct: number;
  usefulLifeYears: number;
  monthsHeld: number;
  annualDepreciation: number;
  note: string;
}

export interface BuildingDepreciationSchedule {
  enabled: boolean;
  buildingRatioPct: number;
  usefulLifeYears: number;
  items: BuildingDepreciationItem[];
  excludedNotes: string[];
  previewTotalDepreciation: number;
  totalDepreciation: number;
}

export interface DoubleEntryPackage {
  journalLines: DoubleEntryJournalLine[];
  totalDebit: number;
  totalCredit: number;
  isBalanced: boolean;
  trialBalance: TrialBalanceRow[];
  fullTrialBalance: FullTrialBalancePackage;
  generalLedgerByAccount: AccountLedgerGroup[];
  costStatement: StandardCostStatement;
  depreciationSchedule: BuildingDepreciationSchedule;
  incomeStatement: {
    lines: IncomeStatementLine[];
    cogsSchedule: CogsSchedule;
    totalRevenue: number;
    totalCogs: number;
    grossProfit: number;
    totalOperatingExpense: number;
    operatingProfit: number;
    totalNonOperatingIncome: number;
    totalNonOperatingExpense: number;
    netIncome: number;
  };
  balanceSheet: {
    lines: BalanceSheetLine[];
    classified: ClassifiedBalanceSheet;
    hasOpeningOrFinancingConfig: boolean;
    totalOpeningAssets: number;
    totalAssetsDelta: number;
    totalEndingAssets: number;
    totalOpeningLiabilities: number;
    totalLiabilitiesDelta: number;
    totalEndingLiabilities: number;
    totalOpeningEquity: number;
    totalEquityDelta: number;
    totalEndingEquity: number;
    isEndingBsBalanced: boolean;
  };
}

export const DEFAULT_ACCOUNTING_CONFIG: BusinessAccountingConfig = {
  priorYearRevenue: 0,
  openingCashBank: 0,
  openingInventory: 0,
  openingRealEstate: 0,
  openingLoans: 0,
  openingDeposits: 0,
  loanBorrowings: 0,
  loanRepayments: 0,
  ownerContributions: 0,
  ownerDrawings: 0,
  taxAdjustments: [],
  depreciationConfig: {
    enabled: false,
    buildingRatioPct: 60,
    usefulLifeYears: 40,
  },
};

export function normalizeAccountingConfig(
  cfg?: Partial<BusinessAccountingConfig> | null
): BusinessAccountingConfig {
  const safeNum = (v: unknown): number => {
    const n = typeof v === 'number' ? v : Number(v);
    return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
  };
  const rawDep = cfg?.depreciationConfig;
  const ratioRaw = Number(rawDep?.buildingRatioPct);
  const lifeRaw = Number(rawDep?.usefulLifeYears);
  const buildingRatioPct = Number.isFinite(ratioRaw)
    ? Math.min(100, Math.max(10, Math.round(ratioRaw)))
    : 60;
  const usefulLifeYears = Number.isFinite(lifeRaw)
    ? Math.min(60, Math.max(5, Math.round(lifeRaw)))
    : 40;

  return {
    priorYearRevenue: safeNum(cfg?.priorYearRevenue),
    openingCashBank: safeNum(cfg?.openingCashBank),
    openingInventory: safeNum(cfg?.openingInventory),
    openingRealEstate: safeNum(cfg?.openingRealEstate),
    openingLoans: safeNum(cfg?.openingLoans),
    openingDeposits: safeNum(cfg?.openingDeposits),
    loanBorrowings: safeNum(cfg?.loanBorrowings),
    loanRepayments: safeNum(cfg?.loanRepayments),
    ownerContributions: safeNum(cfg?.ownerContributions),
    ownerDrawings: safeNum(cfg?.ownerDrawings),
    taxAdjustments: Array.isArray(cfg?.taxAdjustments)
      ? cfg.taxAdjustments
          .filter((a) => a && typeof a.subject === 'string' && a.subject.trim().length > 0)
          .slice(0, 30)
          .map((a, idx) => ({
            id: a.id || `adj-${idx + 1}`,
            direction: a.direction === 'deduction' ? 'deduction' : 'addition',
            subject: a.subject.trim().slice(0, 80),
            amount: safeNum(a.amount),
            disposal: a.disposal === 'retained' || a.disposal === 'other' ? a.disposal : 'outflow',
            note: typeof a.note === 'string' ? a.note.trim().slice(0, 160) : '',
          }))
      : [],
    depreciationConfig: {
      enabled: Boolean(rawDep?.enabled),
      buildingRatioPct,
      usefulLifeYears,
    },
  };
}

/**
 * 보유 건물(202 건물·부동산) 감가상각비 정액법 계산 엔진
 * - 토지(propertySubtype='land') 및 매매용 재고자산(acquisitionPurpose='trading')·매도완료 물건은 세법상 감가상각 제외
 */
export function computeBuildingDepreciationSchedule(
  allEntries: LedgerEntry[],
  cases: AuctionCase[],
  accountingConfig?: Partial<BusinessAccountingConfig> | null,
  taxYear?: number
): BuildingDepreciationSchedule {
  const cfg = normalizeAccountingConfig(accountingConfig);
  const depCfg = cfg.depreciationConfig || { enabled: false, buildingRatioPct: 60, usefulLifeYears: 40 };

  let targetYear = taxYear || new Date().getFullYear();
  if (!taxYear && allEntries.length > 0) {
    const years = allEntries
      .map((e) => Number((e.transactionDate || '').slice(0, 4)))
      .filter((y) => Number.isFinite(y) && y >= 2000 && y <= 2100);
    if (years.length > 0) {
      targetYear = Math.max(...years);
    }
  }

  const items: BuildingDepreciationItem[] = [];
  const excludedNotes: string[] = [];

  for (const c of cases) {
    if (c.assetType !== 'real_estate') continue;
    if (c.status === 'sold') {
      excludedNotes.push(`${c.title}: 매도 완료 물건 (상각 제외)`);
      continue;
    }
    if (c.metadata.propertySubtype === 'land') {
      excludedNotes.push(`${c.title}: 토지 (세법상 비감가상각 자산)`);
      continue;
    }
    if (c.metadata.acquisitionPurpose === 'trading') {
      excludedNotes.push(`${c.title}: 매매용 판매용부동산(146 재고자산 · 상각 대상 아님)`);
      continue;
    }

    // Also exclude if a disposal proceeds entry exists for this case
    const hasSoldEntry = allEntries.some(
      (e) =>
        e.caseId === c.id &&
        e.ledgerSection === 'income' &&
        (e.auctionCategory === '매도대금(양도/매각)' || e.auctionCategory === '임대·매도수입')
    );
    if (hasSoldEntry) {
      excludedNotes.push(`${c.title}: 당기 매도대금 기장 완료 (상각 제외)`);
      continue;
    }

    const fixedEntries = allEntries.filter((e) => e.caseId === c.id && e.ledgerSection === 'fixed_asset');
    const ledgerCostBasis = fixedEntries.reduce(
      (sum, e) => sum + (e.isVatDeductible && e.vatAmount > 0 ? e.supplyAmount : e.totalAmount),
      0
    );
    const costBasis = ledgerCostBasis > 0 ? ledgerCostBasis : Math.max(0, c.winningBidAmount || 0);
    if (costBasis <= 0) continue;

    let monthsHeld = 12;
    const acqDate = c.balanceDueDate || c.bidDate || '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(acqDate)) {
      const acqYear = Number(acqDate.slice(0, 4));
      const acqMonth = Number(acqDate.slice(5, 7));
      if (acqYear > targetYear) {
        monthsHeld = 0;
      } else if (acqYear === targetYear) {
        monthsHeld = Math.max(1, Math.min(12, 12 - acqMonth + 1));
      } else {
        monthsHeld = 12;
      }
    }
    if (monthsHeld <= 0) continue;

    const buildingValue = Math.round(costBasis * (depCfg.buildingRatioPct / 100));
    const annualDepreciation = Math.round((buildingValue / depCfg.usefulLifeYears) * (monthsHeld / 12));
    if (annualDepreciation <= 0) continue;

    items.push({
      caseId: c.id,
      caseNumber: c.caseNumber,
      title: c.title,
      costBasis,
      buildingValue,
      buildingRatioPct: depCfg.buildingRatioPct,
      usefulLifeYears: depCfg.usefulLifeYears,
      monthsHeld,
      annualDepreciation,
      note:
        monthsHeld < 12
          ? `${targetYear}년 중 취득 (${monthsHeld}개월 월할 상각 · 정액법 ${depCfg.usefulLifeYears}년)`
          : `연간 12개월 상각 (정액법 ${depCfg.usefulLifeYears}년 · 건물분 ${depCfg.buildingRatioPct}%)`,
    });
  }

  const previewTotalDepreciation = items.reduce((s, item) => s + item.annualDepreciation, 0);

  return {
    enabled: depCfg.enabled,
    buildingRatioPct: depCfg.buildingRatioPct,
    usefulLifeYears: depCfg.usefulLifeYears,
    items,
    excludedNotes,
    previewTotalDepreciation,
    totalDepreciation: depCfg.enabled ? previewTotalDepreciation : 0,
  };
}

/**
 * 국세청 [별지 제40호의7서식] 표준손익계산서 (일반법인 외, <개정 2025. 3. 21.>) 공식 2자리 코드
 * 05 분양수입 · 06 임대수입 · 15 제조·공사·분양·기타원가 · 34 세금과공과 · 35 감가상각비 · 37 수선비 · 38 건물관리비 · 47 지급수수료 · 57 기타 소계 · 64 이자수익 · 65 배당금수익 · 76 기타 영업외수익 · 82 이자비용
 */
export const NTS_IS_CODE_MAP: Record<string, string> = {
  '401': '05',
  '411': '06',
  '412': '06',
  '413': '06',
  '451': '15',
  '817': '34',
  '818': '35',
  '820': '37',
  '821': '38',
  '831': '47',
  '839': '57',
  '901': '64',
  '903': '65',
  '930': '76',
  '931': '82',
};

/**
 * 국세청 [별지 제40호의6서식] 표준재무상태표 (일반법인 외) 공식 2자리 코드 (01~91)
 * 03 현금및현금성자산 · 10 매출채권 · 17 기타당좌자산 · 19 상품 · 26 완성건물(판매용부동산) · 39 토지 · 40 건물(감가상각누계액 차감 후 장부가액) · 45 차량운반구
 * 66 선수금 · 67 미지급금 · 68 예수금 · 74 장기차입금 · 81 임대보증금 · 88 자본금(순자본금) · 89 당기순손익
 */
export const NTS_BS_CODE_MAP: Record<string, string> = {
  '101': '03',
  '103': '03',
  '108': '10',
  '135': '17',
  '146': '26',
  '147': '19',
  '201': '39',
  '202': '40',
  '203': '40',
  '208': '45',
  '253': '67',
  '255': '68',
  '259': '66',
  '293': '74',
  '295': '81',
  '331': '88',
  '336': '88',
  '375': '89',
};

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

function resolveFixedAssetAccount(
  auctionCase?: AuctionCase
): { code: string; name: string; accountClass: AccountClass } {
  if (auctionCase?.assetType === 'vehicle') {
    return { code: '208', name: '차량운반구', accountClass: '자산' };
  }
  if (auctionCase?.assetType === 'movable' || auctionCase?.assetType === 'other') {
    return { code: '147', name: '상품·동산자산', accountClass: '자산' };
  }
  if (auctionCase?.metadata.acquisitionPurpose === 'trading') {
    return { code: '146', name: '판매용부동산(재고자산)', accountClass: '자산' };
  }
  if (auctionCase?.metadata.propertySubtype === 'land') {
    return { code: '201', name: '토지', accountClass: '자산' };
  }
  return { code: '202', name: '건물·부동산', accountClass: '자산' };
}

function resolvePrimaryAccount(
  entry: LedgerEntry,
  auctionCase?: AuctionCase
): { code: string; name: string; accountClass: AccountClass; isLine?: IncomeStatementLine['section'] } {
  if (entry.ledgerSection === 'income') {
    switch (entry.auctionCategory) {
      case '계약금·중도금 수령':
        return { code: '259', name: '선수금(매도계약금·중도금)', accountClass: '부채' };
      case '임대보증금 수령':
      case '보증금·간주임대료':
        return { code: '295', name: '임대보증금', accountClass: '부채' };
      case '간주임대료 정산':
        return { code: '413', name: '간주임대료수입', accountClass: '수익', isLine: '매출액' };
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
    return resolveFixedAssetAccount(auctionCase);
  }

  switch (entry.auctionCategory) {
    case '수익적지출(수선)':
      return { code: '820', name: '수선비', accountClass: '비용', isLine: '판매비와관리비' };
    case '대출이자':
      return { code: '931', name: '이자비용', accountClass: '비용', isLine: '영업외비용' };
    case '보유관리·보험':
      return { code: '817', name: '세금과공과·보험·관리비', accountClass: '비용', isLine: '판매비와관리비' };
    case '중개보수':
    case '취득 중개보수':
      return { code: '831', name: '지급수수료(중개보수)', accountClass: '비용', isLine: '판매비와관리비' };
    case '체납관리비':
      return { code: '821', name: '관리비대납비용', accountClass: '비용', isLine: '판매비와관리비' };
    default:
      return { code: '839', name: '기타판매비와관리비', accountClass: '비용', isLine: '판매비와관리비' };
  }
}

export function buildDoubleEntryPackage(
  entries: LedgerEntry[],
  cases: AuctionCase[],
  allEntries?: LedgerEntry[],
  accountingConfig?: Partial<BusinessAccountingConfig> | null
): DoubleEntryPackage {
  const cfg = normalizeAccountingConfig(accountingConfig);
  const cumulativeEntries = allEntries && allEntries.length > 0 ? allEntries : entries;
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
    const key = line.accountCode;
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
        ntsCode: NTS_IS_CODE_MAP[line.accountCode] || '99',
        accountCode: line.accountCode,
        accountName: line.accountName,
        amount: 0,
      };
      isPrev.amount += line.accountClass === '수익' ? line.credit - line.debit : line.debit - line.credit;
      isMap.set(key, isPrev);
    }
  };

  // Track latest disposal entry per case so advance substitution & COGS relief fire once on completion
  const latestDisposalEntryIdByCase = new Map<string, string>();
  for (const e of sorted) {
    if (e.totalAmount > 0 && isDisposalFinalEntry(e)) {
      latestDisposalEntryIdByCase.set(e.caseId, e.id);
    }
  }

  // Record financing & equity flows from accountingConfig (loans, principal repayment, owner capital/drawings)
  const periodYear =
    sorted.length > 0 && sorted[0].transactionDate
      ? sorted[0].transactionDate.slice(0, 4)
      : String(new Date().getFullYear());
  const finDateStart = `${periodYear}-01-01`;
  const finDateEnd = sorted.length > 0 ? sorted[sorted.length - 1].transactionDate : `${periodYear}-12-31`;

  if (cfg.loanBorrowings > 0) {
    pushLine({
      entryId: 'fin_loan_borrow',
      evidenceCode: 'FIN-LOAN-IN',
      transactionDate: finDateStart,
      caseNumber: '재무활동',
      description: '경락잔금대출 · 담보대출 신규 차입 (원금)',
      counterpartyName: '금융기관(대출실행)',
      side: '차변',
      accountCode: '103',
      accountName: '보통예금',
      accountClass: '자산',
      debit: cfg.loanBorrowings,
      credit: 0,
    });
    pushLine({
      entryId: 'fin_loan_borrow',
      evidenceCode: 'FIN-LOAN-IN',
      transactionDate: finDateStart,
      caseNumber: '재무활동',
      description: '경락잔금대출 · 담보대출 신규 차입 (원금)',
      counterpartyName: '금융기관(대출실행)',
      side: '대변',
      accountCode: '293',
      accountName: '장기차입금(경락잔금대출 등)',
      accountClass: '부채',
      debit: 0,
      credit: cfg.loanBorrowings,
    });
  }

  if (cfg.loanRepayments > 0) {
    pushLine({
      entryId: 'fin_loan_repay',
      evidenceCode: 'FIN-LOAN-OUT',
      transactionDate: finDateEnd,
      caseNumber: '재무활동',
      description: '경락잔금대출 · 담보대출 원금 상환',
      counterpartyName: '금융기관(원금상환)',
      side: '차변',
      accountCode: '293',
      accountName: '장기차입금(경락잔금대출 등)',
      accountClass: '부채',
      debit: cfg.loanRepayments,
      credit: 0,
    });
    pushLine({
      entryId: 'fin_loan_repay',
      evidenceCode: 'FIN-LOAN-OUT',
      transactionDate: finDateEnd,
      caseNumber: '재무활동',
      description: '경락잔금대출 · 담보대출 원금 상환',
      counterpartyName: '금융기관(원금상환)',
      side: '대변',
      accountCode: '103',
      accountName: '보통예금',
      accountClass: '자산',
      debit: 0,
      credit: cfg.loanRepayments,
    });
  }

  if (cfg.ownerContributions > 0) {
    pushLine({
      entryId: 'fin_owner_in',
      evidenceCode: 'FIN-CAP-IN',
      transactionDate: finDateStart,
      caseNumber: '자본활동',
      description: '대표자 사업자금 추가 출자 (자본금 투입)',
      counterpartyName: '대표자(출자)',
      side: '차변',
      accountCode: '103',
      accountName: '보통예금',
      accountClass: '자산',
      debit: cfg.ownerContributions,
      credit: 0,
    });
    pushLine({
      entryId: 'fin_owner_in',
      evidenceCode: 'FIN-CAP-IN',
      transactionDate: finDateStart,
      caseNumber: '자본활동',
      description: '대표자 사업자금 추가 출자 (자본금 투입)',
      counterpartyName: '대표자(출자)',
      side: '대변',
      accountCode: '331',
      accountName: '자본금(기초자본·출자금)',
      accountClass: '자본',
      debit: 0,
      credit: cfg.ownerContributions,
    });
  }

  if (cfg.ownerDrawings > 0) {
    pushLine({
      entryId: 'fin_owner_draw',
      evidenceCode: 'FIN-CAP-OUT',
      transactionDate: finDateEnd,
      caseNumber: '자본활동',
      description: '대표자 가사경비 · 생활비 인출금',
      counterpartyName: '대표자(인출)',
      side: '차변',
      accountCode: '336',
      accountName: '인출금(대표자 가사·생활비)',
      accountClass: '자본',
      debit: cfg.ownerDrawings,
      credit: 0,
    });
    pushLine({
      entryId: 'fin_owner_draw',
      evidenceCode: 'FIN-CAP-OUT',
      transactionDate: finDateEnd,
      caseNumber: '자본활동',
      description: '대표자 가사경비 · 생활비 인출금',
      counterpartyName: '대표자(인출)',
      side: '대변',
      accountCode: '103',
      accountName: '보통예금',
      accountClass: '자산',
      debit: 0,
      credit: cfg.ownerDrawings,
    });
  }

  let inventoryCogsFrom146 = 0;

  for (const e of sorted) {
    if (e.totalAmount <= 0) continue;
    const c = caseMap.get(e.caseId);
    const caseNumber = c?.caseNumber || '-';
    const isIncome = e.ledgerSection === 'income';
    const settle = resolveSettlementAccount(e.paymentMethod, isIncome);
    const primary = resolvePrimaryAccount(e, c);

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

      // 매도 잔금 완료 시: (1) 선수금 매출 대체 + (2) 취득원가·자본적지출 매출원가 대체
      if (latestDisposalEntryIdByCase.get(e.caseId) === e.id) {
        const priorAdvances = cumulativeEntries
          .filter(
            (x) =>
              x.caseId === e.caseId &&
              x.ledgerSection === 'income' &&
              isAdvanceReceiptCategory(x.auctionCategory) &&
              x.totalAmount > 0
          )
          .reduce(
            (sum, x) => sum + (x.vatAmount > 0 ? Math.max(0, x.totalAmount - x.vatAmount) : x.totalAmount),
            0
          );

        if (priorAdvances > 0) {
          pushLine({
            entryId: `${e.id}_adv`,
            evidenceCode: `${e.evidenceCode}-결산`,
            transactionDate: e.transactionDate,
            caseNumber,
            description: `[매도완료 대체] 계약금·중도금 선수금 매출 인식`,
            counterpartyName: e.counterpartyName,
            side: '차변',
            accountCode: '259',
            accountName: '선수금(매도계약금·중도금)',
            accountClass: '부채',
            debit: priorAdvances,
            credit: 0,
          });
          pushLine(
            {
              entryId: `${e.id}_adv`,
              evidenceCode: `${e.evidenceCode}-결산`,
              transactionDate: e.transactionDate,
              caseNumber,
              description: `[매도완료 대체] 계약금·중도금 선수금 매출 인식`,
              counterpartyName: e.counterpartyName,
              side: '대변',
              accountCode: '401',
              accountName: '매출(자산매도·양도수익)',
              accountClass: '수익',
              debit: 0,
              credit: priorAdvances,
            },
            '매출액'
          );
        }

        const assetAccount = resolveFixedAssetAccount(c);
        const totalAssetCost = cumulativeEntries
          .filter((x) => x.caseId === e.caseId && x.ledgerSection === 'fixed_asset' && x.totalAmount > 0)
          .reduce((sum, x) => sum + getNetTaxCost(x), 0);

        if (totalAssetCost > 0) {
          if (assetAccount.code === '146') {
            inventoryCogsFrom146 += totalAssetCost;
          }
          pushLine(
            {
              entryId: `${e.id}_cogs`,
              evidenceCode: `${e.evidenceCode}-원가`,
              transactionDate: e.transactionDate,
              caseNumber,
              description: `[매도완료 원가대체] ${c?.title || caseNumber} 취득원가·자본적지출`,
              counterpartyName: e.counterpartyName,
              side: '차변',
              accountCode: '451',
              accountName: '매출원가(매도자산원가)',
              accountClass: '비용',
              debit: totalAssetCost,
              credit: 0,
            },
            '매출원가'
          );
          pushLine({
            entryId: `${e.id}_cogs`,
            evidenceCode: `${e.evidenceCode}-원가`,
            transactionDate: e.transactionDate,
            caseNumber,
            description: `[매도완료 원가대체] ${c?.title || caseNumber} 자산 제거`,
            counterpartyName: e.counterpartyName,
            side: '대변',
            accountCode: assetAccount.code,
            accountName: assetAccount.name,
            accountClass: assetAccount.accountClass,
            debit: 0,
            credit: totalAssetCost,
          });
        }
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

  // ===== 결산분개: 보유 건물 감가상각비 (사용자 체크박스 활성화 시에만 반영) =====
  const depreciationSchedule = computeBuildingDepreciationSchedule(allEntries || entries, cases, cfg);
  if (depreciationSchedule.enabled && depreciationSchedule.totalDepreciation > 0) {
    const closingYear =
      sorted.length > 0 && /^\d{4}/.test(sorted[sorted.length - 1].transactionDate)
        ? sorted[sorted.length - 1].transactionDate.slice(0, 4)
        : String(new Date().getFullYear());
    const closingDate = `${closingYear}-12-31`;

    for (const item of depreciationSchedule.items) {
      if (item.annualDepreciation <= 0) continue;
      const entryId = `closing-dep-${item.caseId}`;
      const desc = `[결산 감가상각] ${item.title} (${item.note})`;
      pushLine(
        {
          entryId,
          evidenceCode: `DEP-${closingYear}`,
          transactionDate: closingDate,
          caseNumber: item.caseNumber,
          description: desc,
          counterpartyName: '결산조정(감가상각)',
          side: '차변',
          accountCode: '818',
          accountName: '감가상각비',
          accountClass: '비용',
          debit: item.annualDepreciation,
          credit: 0,
        },
        '판매비와관리비'
      );
      pushLine({
        entryId,
        evidenceCode: `DEP-${closingYear}`,
        transactionDate: closingDate,
        caseNumber: item.caseNumber,
        description: desc,
        counterpartyName: '결산조정(감가상각)',
        side: '대변',
        accountCode: '203',
        accountName: '감가상각누계액(건물)',
        accountClass: '자산',
        debit: 0,
        credit: item.annualDepreciation,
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
  const totalCogs = isLines
    .filter((l) => l.section === '매출원가')
    .reduce((s, l) => s + l.amount, 0);
  const grossProfit = totalRevenue - totalCogs;
  const totalOperatingExpense = isLines
    .filter((l) => l.section === '판매비와관리비')
    .reduce((s, l) => s + l.amount, 0);
  const operatingProfit = grossProfit - totalOperatingExpense;
  const totalNonOperatingIncome = isLines
    .filter((l) => l.section === '영업외수익')
    .reduce((s, l) => s + l.amount, 0);
  const totalNonOperatingExpense = isLines
    .filter((l) => l.section === '영업외비용')
    .reduce((s, l) => s + l.amount, 0);
  const netIncome = operatingProfit + totalNonOperatingIncome - totalNonOperatingExpense;

  // NTS 표준손익계산서 매출원가 명세 (기초재고 + 당기매입 - 기말재고 = 매출원가)
  const invRow146 = tbMap.get('146');
  const currentInventoryAcquisitions = invRow146?.debitTotal || 0;
  const endingInventory = cfg.openingInventory + currentInventoryAcquisitions - inventoryCogsFrom146;
  const otherDisposedAssetCost = Math.max(0, totalCogs - inventoryCogsFrom146);
  const cogsSchedule: CogsSchedule = {
    openingInventory: cfg.openingInventory,
    currentInventoryAcquisitions,
    endingInventory,
    otherDisposedAssetCost,
    totalCogs,
  };

  // Opening Balance Sheet Seed (guarantees 기초 자산 = 기초 부채 + 기초 자본)
  const openingMap = new Map<
    string,
    { section: '자산' | '부채' | '자본'; accountName: string; openingAmount: number }
  >();
  if (cfg.openingCashBank > 0) {
    openingMap.set('103', { section: '자산', accountName: '보통예금', openingAmount: cfg.openingCashBank });
  }
  if (cfg.openingInventory > 0) {
    openingMap.set('146', {
      section: '자산',
      accountName: '판매용부동산(재고자산)',
      openingAmount: cfg.openingInventory,
    });
  }
  if (cfg.openingRealEstate > 0) {
    openingMap.set('202', { section: '자산', accountName: '건물·부동산', openingAmount: cfg.openingRealEstate });
  }
  if (cfg.openingLoans > 0) {
    openingMap.set('293', {
      section: '부채',
      accountName: '장기차입금(경락잔금대출 등)',
      openingAmount: cfg.openingLoans,
    });
  }
  if (cfg.openingDeposits > 0) {
    openingMap.set('295', { section: '부채', accountName: '임대보증금', openingAmount: cfg.openingDeposits });
  }

  const totalOpeningAssets = cfg.openingCashBank + cfg.openingInventory + cfg.openingRealEstate;
  const totalOpeningLiabilities = cfg.openingLoans + cfg.openingDeposits;
  const openingCapital = totalOpeningAssets - totalOpeningLiabilities;
  if (openingCapital !== 0 || cfg.ownerContributions > 0) {
    openingMap.set('331', {
      section: '자본',
      accountName: '자본금(기초자본·출자금)',
      openingAmount: openingCapital,
    });
  }

  const bsMap = new Map<string, BalanceSheetLine>();
  for (const [code, seed] of openingMap.entries()) {
    bsMap.set(code, {
      section: seed.section,
      ntsCode: NTS_BS_CODE_MAP[code] || '999',
      accountCode: code,
      accountName: seed.accountName,
      openingAmount: seed.openingAmount,
      amount: 0,
      endingAmount: seed.openingAmount,
    });
  }

  for (const row of trialBalance) {
    if (row.accountClass !== '자산' && row.accountClass !== '부채' && row.accountClass !== '자본') {
      continue;
    }
    const delta =
      row.accountClass === '자산'
        ? row.debitTotal - row.creditTotal
        : row.creditTotal - row.debitTotal;
    const existing = bsMap.get(row.accountCode);
    if (existing) {
      existing.amount = delta;
      existing.endingAmount = existing.openingAmount + delta;
    } else {
      bsMap.set(row.accountCode, {
        section: row.accountClass,
        ntsCode: NTS_BS_CODE_MAP[row.accountCode] || '999',
        accountCode: row.accountCode,
        accountName: row.accountName,
        openingAmount: 0,
        amount: delta,
        endingAmount: delta,
      });
    }
  }

  // 당기순이익 (미처분이익잉여금)
  bsMap.set('375', {
    section: '자본',
    ntsCode: NTS_BS_CODE_MAP['375'],
    accountCode: '375',
    accountName: '당기순이익(미처분이익잉여금)',
    openingAmount: 0,
    amount: netIncome,
    endingAmount: netIncome,
  });

  const sectionOrder: Record<BalanceSheetLine['section'], number> = { 자산: 1, 부채: 2, 자본: 3 };
  const bsLines = Array.from(bsMap.values()).sort((a, b) => {
    const s = sectionOrder[a.section] - sectionOrder[b.section];
    return s !== 0 ? s : a.accountCode.localeCompare(b.accountCode);
  });

  const sumSection = (sec: BalanceSheetLine['section'], key: 'openingAmount' | 'amount' | 'endingAmount') =>
    bsLines.filter((l) => l.section === sec).reduce((sum, l) => sum + l[key], 0);

  const calcOpeningAssets = sumSection('자산', 'openingAmount');
  const totalAssetsDelta = sumSection('자산', 'amount');
  const totalEndingAssets = sumSection('자산', 'endingAmount');
  const calcOpeningLiabilities = sumSection('부채', 'openingAmount');
  const totalLiabilitiesDelta = sumSection('부채', 'amount');
  const totalEndingLiabilities = sumSection('부채', 'endingAmount');
  const totalOpeningEquity = sumSection('자본', 'openingAmount');
  const totalEquityDelta = sumSection('자본', 'amount');
  const totalEndingEquity = sumSection('자본', 'endingAmount');

  const hasOpeningOrFinancingConfig =
    totalOpeningAssets > 0 ||
    totalOpeningLiabilities > 0 ||
    cfg.loanBorrowings > 0 ||
    cfg.loanRepayments > 0 ||
    cfg.ownerContributions > 0 ||
    cfg.ownerDrawings > 0;

  // ===== 더존 계층형 표준대차대조표(표준재무상태표) 분류 =====
  const quickAssetCodes = new Set(['101', '103', '108', '135']);
  const inventoryAssetCodes = new Set(['146', '147']);
  const currentLiabilityCodes = new Set(['253', '255', '259']);

  const quickAssets = bsLines.filter((l) => l.section === '자산' && quickAssetCodes.has(l.accountCode));
  const inventoryAssets = bsLines.filter((l) => l.section === '자산' && inventoryAssetCodes.has(l.accountCode));
  const tangibleAssets = bsLines.filter(
    (l) => l.section === '자산' && !quickAssetCodes.has(l.accountCode) && !inventoryAssetCodes.has(l.accountCode)
  );
  const currentLiabilities = bsLines.filter(
    (l) => l.section === '부채' && currentLiabilityCodes.has(l.accountCode)
  );
  const nonCurrentLiabilities = bsLines.filter(
    (l) => l.section === '부채' && !currentLiabilityCodes.has(l.accountCode)
  );
  const equityItems = bsLines.filter((l) => l.section === '자본');

  const sumEnding = (arr: BalanceSheetLine[]) => arr.reduce((s, l) => s + l.endingAmount, 0);
  const quickAssetsTotal = sumEnding(quickAssets);
  const inventoryAssetsTotal = sumEnding(inventoryAssets);
  const currentAssetsTotal = quickAssetsTotal + inventoryAssetsTotal;
  const nonCurrentAssetsTotal = sumEnding(tangibleAssets);
  const currentLiabilitiesTotal = sumEnding(currentLiabilities);
  const nonCurrentLiabilitiesTotal = sumEnding(nonCurrentLiabilities);
  const equityTotal = sumEnding(equityItems);

  const classified: ClassifiedBalanceSheet = {
    quickAssets,
    quickAssetsTotal,
    inventoryAssets,
    inventoryAssetsTotal,
    currentAssetsTotal,
    tangibleAssets,
    nonCurrentAssetsTotal,
    currentLiabilities,
    currentLiabilitiesTotal,
    nonCurrentLiabilities,
    nonCurrentLiabilitiesTotal,
    equityItems,
    equityTotal,
  };

  // ===== 더존 정통 합계잔액시산표 (전기이월 포함 → 기말잔액 = 재무상태표·손익계산서 일치) =====
  const fullTbMap = new Map<string, TrialBalanceRow>();
  for (const [code, seed] of openingMap.entries()) {
    const isDebitNormal = seed.section === '자산';
    const openDebit = isDebitNormal ? Math.max(0, seed.openingAmount) : Math.max(0, -seed.openingAmount);
    const openCredit = isDebitNormal ? Math.max(0, -seed.openingAmount) : Math.max(0, seed.openingAmount);
    fullTbMap.set(code, {
      accountCode: code,
      accountName: seed.accountName,
      accountClass: seed.section,
      debitTotal: openDebit,
      creditTotal: openCredit,
      debitBalance: 0,
      creditBalance: 0,
    });
  }
  for (const row of trialBalance) {
    const prev = fullTbMap.get(row.accountCode) || {
      accountCode: row.accountCode,
      accountName: row.accountName,
      accountClass: row.accountClass,
      debitTotal: 0,
      creditTotal: 0,
      debitBalance: 0,
      creditBalance: 0,
    };
    prev.debitTotal += row.debitTotal;
    prev.creditTotal += row.creditTotal;
    fullTbMap.set(row.accountCode, prev);
  }
  let fullDebitSum = 0;
  let fullCreditSum = 0;
  let fullDebitBal = 0;
  let fullCreditBal = 0;
  const fullTbRows = Array.from(fullTbMap.values())
    .map((row) => {
      fullDebitSum += row.debitTotal;
      fullCreditSum += row.creditTotal;
      const diff = row.debitTotal - row.creditTotal;
      const debitBalance = diff > 0 ? diff : 0;
      const creditBalance = diff < 0 ? Math.abs(diff) : 0;
      fullDebitBal += debitBalance;
      fullCreditBal += creditBalance;
      return { ...row, debitBalance, creditBalance };
    })
    .sort((a, b) => a.accountCode.localeCompare(b.accountCode));

  const fullTrialBalance: FullTrialBalancePackage = {
    rows: fullTbRows,
    totalDebitSum: fullDebitSum,
    totalCreditSum: fullCreditSum,
    totalDebitBalance: fullDebitBal,
    totalCreditBalance: fullCreditBal,
    isBalanced:
      Math.round(fullDebitSum) === Math.round(fullCreditSum) &&
      Math.round(fullDebitBal) === Math.round(fullCreditBal),
  };

  // ===== 더존 표준원가명세서 (부동산매매 · 취득 · 공사원가명세서) =====
  const costBucketDefs: { itemNo: string; key: string; label: string; note: string }[] = [
    { itemNo: '01', key: '낙찰가/잔금', label: '매입 · 낙찰가액 (토지·건물 취득대금)', note: '경매·공매·일반매매 매입원가' },
    { itemNo: '02', key: '취득세·등록세', label: '취득세 · 등록면허세 · 지방교육세', note: '취득 부대세금 (부가세 면세)' },
    { itemNo: '03', key: '법무사·등기비', label: '법무사 보수료 · 소유권이전 등기비', note: '소유권 이전 및 말소 촉탁비' },
    { itemNo: '04', key: '국민주택채권', label: '국민주택채권 할인료 · 인지/증지대', note: '등기 부대비용' },
    { itemNo: '05', key: '명도·이사비', label: '명도 합의금 · 강제집행 비용', note: '인도·명도 관련 취득부대비용' },
    { itemNo: '06', key: '취득 중개보수', label: '취득 중개수수료 (매수 복비)', note: '부동산 매수 중개보수' },
    { itemNo: '07', key: '자본적지출(수리)', label: '자본적 지출 (샷시·보일러·배관·대수선 공사비)', note: '자산가치 증가 공사원가' },
    { itemNo: '08', key: '__other__', label: '기타 판매용부동산 취득부대원가', note: '기타 원가 산입분' },
  ];
  const costTotalsByKey = new Map<string, number>();
  const propCostMap = new Map<string, CostStatementPropertyRow>();

  for (const e of sorted) {
    if (e.ledgerSection !== 'fixed_asset' || e.totalAmount <= 0) continue;
    const c = caseMap.get(e.caseId);
    const assetAcct = resolveFixedAssetAccount(c);
    if (assetAcct.code !== '146') continue;

    const netCost = getNetTaxCost(e);
    const matchedDef = costBucketDefs.find((d) => d.key === e.auctionCategory);
    const bucketKey = matchedDef ? matchedDef.key : '__other__';
    costTotalsByKey.set(bucketKey, (costTotalsByKey.get(bucketKey) || 0) + netCost);

    const isSold = latestDisposalEntryIdByCase.has(e.caseId);
    const pRow = propCostMap.get(e.caseId) || {
      caseId: e.caseId,
      caseNumber: c?.caseNumber || '-',
      title: c?.title || '미지정 물건',
      isSold,
      purchasePrice: 0,
      acquisitionFees: 0,
      capitalRepair: 0,
      totalCost: 0,
    };
    if (e.auctionCategory === '낙찰가/잔금') {
      pRow.purchasePrice += netCost;
    } else if (e.expenditureNature === 'capital' || e.auctionCategory === '자본적지출(수리)') {
      pRow.capitalRepair += netCost;
    } else {
      pRow.acquisitionFees += netCost;
    }
    pRow.totalCost += netCost;
    propCostMap.set(e.caseId, pRow);
  }

  const currentCostLines: CostStatementLine[] = costBucketDefs
    .map((d) => ({
      itemNo: d.itemNo,
      label: d.label,
      amount: costTotalsByKey.get(d.key) || 0,
      note: d.note,
    }))
    .filter((l) => l.amount > 0);
  const totalCurrentCost = currentCostLines.reduce((s, l) => s + l.amount, 0);
  const totalAvailableCost = cfg.openingInventory + totalCurrentCost;

  // 국세청 [별지 제40호의8서식] 제3쪽 3. 분양원가 명세서 (건설업 및 부동산매매업, 코드 01~54)
  const landAcquisitions = costTotalsByKey.get('낙찰가/잔금') || 0;
  const outsourcingCost = costTotalsByKey.get('자본적지출(수리)') || 0;
  const overheadTaxAndDues =
    (costTotalsByKey.get('취득세·등록세') || 0) + (costTotalsByKey.get('국민주택채권') || 0);
  const overheadCommissions =
    (costTotalsByKey.get('법무사·등기비') || 0) + (costTotalsByKey.get('취득 중개보수') || 0);
  const overheadCompensation = costTotalsByKey.get('명도·이사비') || 0;
  const overheadOther = costTotalsByKey.get('__other__') || 0;
  const overheadTotal =
    overheadTaxAndDues + overheadCommissions + overheadCompensation + overheadOther;
  const materialCost = landAcquisitions;
  const totalCurrentConstructionCost = materialCost + outsourcingCost + overheadTotal;
  const parcelCostSchedule: ParcelCostSchedule = {
    materialCost,
    landOpening: 0,
    landAcquisitions,
    landEnding: 0,
    laborCost: 0,
    outsourcingCost,
    overheadTotal,
    overheadTaxAndDues,
    overheadCommissions,
    overheadCompensation,
    overheadOther,
    totalCurrentConstructionCost,
    openingWip: 0,
    subtotalWip: totalCurrentConstructionCost,
    endingWip: 0,
    completedHousingCost: totalCurrentConstructionCost,
  };

  const costStatement: StandardCostStatement = {
    openingInventory: cfg.openingInventory,
    currentCostLines,
    totalCurrentCost,
    totalAvailableCost,
    endingInventory: cogsSchedule.endingInventory,
    otherDisposedAssetCost: cogsSchedule.otherDisposedAssetCost,
    costOfGoodsSold: totalCogs,
    propertyRows: Array.from(propCostMap.values()),
    parcelCostSchedule,
  };

  // ===== 더존 계정별원장 (전기이월 + 일자별 차변/대변/누적잔액) =====
  const slipNoByEntryId = new Map<string, string>();
  let slipCounter = 0;
  for (const jl of journalLines) {
    if (!slipNoByEntryId.has(jl.entryId)) {
      slipCounter += 1;
      slipNoByEntryId.set(jl.entryId, String(slipCounter).padStart(4, '0'));
    }
  }

  const ledgerGroupsMap = new Map<string, AccountLedgerGroup>();
  for (const tb of fullTbRows) {
    const openSeed = openingMap.get(tb.accountCode);
    const openingBalance = openSeed ? openSeed.openingAmount : 0;
    ledgerGroupsMap.set(tb.accountCode, {
      accountCode: tb.accountCode,
      accountName: tb.accountName,
      accountClass: tb.accountClass,
      ntsCode: NTS_BS_CODE_MAP[tb.accountCode] || NTS_IS_CODE_MAP[tb.accountCode] || '-',
      openingBalance,
      rows: [],
      totalDebit: 0,
      totalCredit: 0,
      endingBalance: openingBalance,
    });
  }

  for (const jl of journalLines) {
    const grp = ledgerGroupsMap.get(jl.accountCode);
    if (!grp) continue;
    const isDebitNormal = grp.accountClass === '자산' || grp.accountClass === '비용';
    const nextRunning = grp.endingBalance + (isDebitNormal ? jl.debit - jl.credit : jl.credit - jl.debit);
    grp.totalDebit += jl.debit;
    grp.totalCredit += jl.credit;
    grp.endingBalance = nextRunning;
    grp.rows.push({
      transactionDate: jl.transactionDate,
      evidenceCode: jl.evidenceCode,
      slipNo: slipNoByEntryId.get(jl.entryId) || '0000',
      description: jl.description,
      counterpartyName: jl.counterpartyName || '-',
      debit: jl.debit,
      credit: jl.credit,
      runningBalance: nextRunning,
    });
  }

  const generalLedgerByAccount = Array.from(ledgerGroupsMap.values()).sort((a, b) =>
    a.accountCode.localeCompare(b.accountCode)
  );

  return {
    journalLines,
    totalDebit,
    totalCredit,
    isBalanced: Math.round(totalDebit) === Math.round(totalCredit),
    trialBalance,
    fullTrialBalance,
    generalLedgerByAccount,
    costStatement,
    depreciationSchedule,
    incomeStatement: {
      lines: isLines,
      cogsSchedule,
      totalRevenue,
      totalCogs,
      grossProfit,
      totalOperatingExpense,
      operatingProfit,
      totalNonOperatingIncome,
      totalNonOperatingExpense,
      netIncome,
    },
    balanceSheet: {
      lines: bsLines,
      classified,
      hasOpeningOrFinancingConfig,
      totalOpeningAssets: calcOpeningAssets,
      totalAssetsDelta,
      totalEndingAssets,
      totalOpeningLiabilities: calcOpeningLiabilities,
      totalLiabilitiesDelta,
      totalEndingLiabilities,
      totalOpeningEquity,
      totalEquityDelta,
      totalEndingEquity,
      isEndingBsBalanced: Math.round(totalEndingAssets) === Math.round(totalEndingLiabilities + totalEndingEquity),
    },
  };
}

// ===== 국세청 복식부기 필수 세무조정 서식 (별지 47호 · 별지 52호 · 자기/외부조정 · 소득세법 64조 비교과세) =====

export const EXTERNAL_ADJUSTMENT_TRADING_THRESHOLD = 600_000_000;
export const EXTERNAL_ADJUSTMENT_RENTAL_THRESHOLD = 150_000_000;

export type TaxAdjustmentRegime = 'self_adjustment' | 'external_adjustment' | 'corporate_adjustment';

export interface TaxAdjustmentRegimeAssessment {
  regime: TaxAdjustmentRegime;
  badgeLabel: string;
  canSelfFileDirectly: boolean;
  basisRevenue: number;
  isPriorYearBasis: boolean;
  thresholdAmount: number;
  industryGroupLabel: string;
  explanation: string;
}

export interface SuggestedTaxAdjustment {
  id: string;
  entryId: string;
  evidenceCode: string;
  subject: string;
  amount: number;
  reason: string;
}

export interface Form47Summary {
  bookNetIncome: number;
  additions: TaxAdjustmentItem[];
  deductions: TaxAdjustmentItem[];
  totalAdditions: number;
  totalDeductions: number;
  adjustedTaxableIncome: number;
  autoSuggestions: SuggestedTaxAdjustment[];
}

export interface Form52ReconcilingItem {
  label: string;
  amount: number;
  note: string;
}

export interface Form52Summary {
  vatTaxableSupply: number;
  vatExemptGoodsSupply: number;
  vatReportedTotal: number;
  reconcilingItems: Form52ReconcilingItem[];
  totalReconcilingAdjustment: number;
  adjustedGrossRevenue: number;
  ledgerGrossIncome: number;
  reconciliationDiff: number;
  isReconciled: boolean;
  excludedLiabilityDeposits: number;
  excludedPendingAdvances: number;
}

export interface Section64PropertyRow {
  caseId: string;
  caseNumber: string;
  title: string;
  isHousing: boolean;
  acquisitionDate: string;
  soldDate: string;
  holdingDays: number;
  holdingBandLabel: string;
  transferGain: number;
  appliedCapitalGainsRate: number;
  capitalGainsTaxOnProperty: number;
}

export interface Section64ComparisonSummary {
  applicable: boolean;
  adjustedBusinessIncome: number;
  basicDeductionAssumed: number;
  progressiveTaxBase: number;
  progressiveIncomeTax: number;
  soldPropertyRows: Section64PropertyRow[];
  totalSoldPropertyGain: number;
  comparativeMethodTax: number;
  finalEstimatedTax: number;
  extraTaxFromSection64: number;
  isSection64Triggered: boolean;
  advisoryNote: string;
}

export interface NtsTaxAdjustmentFormsPackage {
  regimeAssessment: TaxAdjustmentRegimeAssessment;
  form47: Form47Summary;
  form52: Form52Summary;
  section64: Section64ComparisonSummary;
}

/** 2025~2026 종합소득세 기본세율 누진세액 산출 (소득세법 제55조) */
export function calculateProgressiveIncomeTax(taxableBase: number): number {
  const base = Math.max(0, Math.round(taxableBase));
  if (base <= 14_000_000) return Math.round(base * 0.06);
  if (base <= 50_000_000) return Math.round(base * 0.15 - 1_260_000);
  if (base <= 88_000_000) return Math.round(base * 0.24 - 5_760_000);
  if (base <= 150_000_000) return Math.round(base * 0.35 - 15_440_000);
  if (base <= 300_000_000) return Math.round(base * 0.38 - 19_940_000);
  if (base <= 500_000_000) return Math.round(base * 0.40 - 25_940_000);
  if (base <= 1_000_000_000) return Math.round(base * 0.42 - 35_940_000);
  return Math.round(base * 0.45 - 65_940_000);
}

function diffDaysISO(startDate?: string, endDate?: string): number {
  if (!startDate || !endDate) return 0;
  const s = startDate.split('-').map(Number);
  const e = endDate.split('-').map(Number);
  if (s.length !== 3 || e.length !== 3 || s.some((n) => !Number.isFinite(n)) || e.some((n) => !Number.isFinite(n))) {
    return 0;
  }
  const sd = new Date(s[0], s[1] - 1, s[2]);
  const ed = new Date(e[0], e[1] - 1, e[2]);
  return Math.max(0, Math.round((ed.getTime() - sd.getTime()) / 86_400_000));
}

export function buildNtsTaxAdjustmentForms(params: {
  selfSummary: SelfFilingSummary;
  doubleEntry: DoubleEntryPackage;
  profile: UserProfile | null;
  cases: AuctionCase[];
  entries: LedgerEntry[];
  accountingConfig?: Partial<BusinessAccountingConfig> | null;
}): NtsTaxAdjustmentFormsPackage {
  const { selfSummary, doubleEntry, profile, cases, entries } = params;
  const cfg = normalizeAccountingConfig(params.accountingConfig ?? profile?.accountingConfig);

  const bType = profile?.businessType || 'general';
  const isCorporate = bType === 'corporate' || bType === 'corporate_exempt';
  const hasTradingCase = cases.some((c) => c.metadata.acquisitionPurpose === 'trading');
  const hasRentalCase = cases.some((c) => c.metadata.acquisitionPurpose === 'rental');
  const isRentalPrimary =
    (!hasTradingCase && hasRentalCase) ||
    (!hasTradingCase && Boolean(profile?.businessName && profile.businessName.includes('임대')));

  const thresholdAmount = isCorporate
    ? 0
    : isRentalPrimary
      ? EXTERNAL_ADJUSTMENT_RENTAL_THRESHOLD
      : EXTERNAL_ADJUSTMENT_TRADING_THRESHOLD;
  const industryGroupLabel = isCorporate
    ? '법인사업자 (법인세 신고)'
    : isRentalPrimary
      ? '부동산임대업 · 서비스업 (외부조정 기준 1.5억 원)'
      : '부동산매매업 · 도소매업 (외부조정 기준 6억 원)';

  const isPriorYearBasis = cfg.priorYearRevenue > 0;
  const basisRevenue = isPriorYearBasis ? cfg.priorYearRevenue : selfSummary.obligationSalesAmount;

  let regimeAssessment: TaxAdjustmentRegimeAssessment;
  if (isCorporate) {
    regimeAssessment = {
      regime: 'corporate_adjustment',
      badgeLabel: '법인 세무조정 대상 (법인세)',
      canSelfFileDirectly: false,
      basisRevenue,
      isPriorYearBasis,
      thresholdAmount: 0,
      industryGroupLabel,
      explanation:
        '법인사업자는 법인세 신고 시 표준재무제표·세무조정계산서(별지 15호·17호 등) 제출이 필수이며, 외부조정 요건 해당 시 세무사 확인을 받아 신고합니다.',
    };
  } else if (basisRevenue >= thresholdAmount) {
    regimeAssessment = {
      regime: 'external_adjustment',
      badgeLabel: '외부조정 대상 (A유형 · 세무사 조정 필수)',
      canSelfFileDirectly: false,
      basisRevenue,
      isPriorYearBasis,
      thresholdAmount,
      industryGroupLabel,
      explanation: `${isPriorYearBasis ? '직전연도' : '당기(사전예측)'} 수입금액(${formatKRW(basisRevenue)})이 ${industryGroupLabel} 기준 이상입니다. 세무사가 작성한 외부조정계산서를 첨부하지 않으면 무신고가산세(20%)가 부과될 수 있으므로 본 서식을 세무사에게 전달해 조정·신고하세요.`,
    };
  } else {
    regimeAssessment = {
      regime: 'self_adjustment',
      badgeLabel: '자기조정 가능 (B유형 · 홈택스 직접신고 가능)',
      canSelfFileDirectly: true,
      basisRevenue,
      isPriorYearBasis,
      thresholdAmount,
      industryGroupLabel,
      explanation: `${isPriorYearBasis ? '직전연도' : '당기(사전예측)'} 수입금액(${formatKRW(basisRevenue)})이 외부조정 기준(${formatKRW(thresholdAmount)}) 미만입니다. 세무사 없이 본인의 표준재무제표·소득금액조정합계표(별지 47호)·조정후 총수입금액명세서(별지 52호)로 홈택스 직접 신고가 가능합니다.`,
    };
  }

  // ===== 별지 제47호서식: 소득금액조정합계표 =====
  const additions = cfg.taxAdjustments.filter((a) => a.direction === 'addition');
  const deductions = cfg.taxAdjustments.filter((a) => a.direction === 'deduction');
  const totalAdditions = additions.reduce((s, a) => s + a.amount, 0);
  const totalDeductions = deductions.reduce((s, a) => s + a.amount, 0);
  const bookNetIncome = doubleEntry.incomeStatement.netIncome;
  const adjustedTaxableIncome = bookNetIncome + totalAdditions - totalDeductions;

  const existingSubjects = new Set(cfg.taxAdjustments.map((a) => a.subject));
  const autoSuggestions: SuggestedTaxAdjustment[] = [];
  for (const e of entries) {
    if (e.ledgerSection === 'income' || e.totalAmount <= 0) continue;
    const hasUnqualifiedWarning = e.warningFlags.some(
      (w) => w.includes('비적격증빙') || w.includes('간이영수증') || w.includes('불인정')
    );
    if (!hasUnqualifiedWarning) continue;
    const subject = `[검토] ${e.evidenceCode} ${e.auctionCategory} (${e.counterpartyName || e.description.slice(0, 14)})`;
    if (existingSubjects.has(subject)) continue;
    autoSuggestions.push({
      id: `sug-${e.id}`,
      entryId: e.id,
      evidenceCode: e.evidenceCode,
      subject,
      amount: getNetTaxCost(e),
      reason: e.warningFlags[0] || '세무조정 필요경비 불산입 여부 검토 대상',
    });
  }

  const form47: Form47Summary = {
    bookNetIncome,
    additions,
    deductions,
    totalAdditions,
    totalDeductions,
    adjustedTaxableIncome,
    autoSuggestions: autoSuggestions.slice(0, 8),
  };

  // ===== 별지 제52호서식(2): 조정후 총수입금액 명세서 =====
  // 장부상 매출액(401,411,412,413) + 영업외수익(901,903,930) = 장부상 총수입금액
  // 부가세 신고 매출 = 과세 공급가액 + 면세 재화·용역 공급가액 (영업외수익 이자·환급가산금 등은 부가세 비대상)
  const nonOperatingIncome = doubleEntry.incomeStatement.totalNonOperatingIncome;
  const vatTaxableSupply = selfSummary.vatSalesSupply;
  const vatExemptGoodsSupply = Math.max(0, selfSummary.vatExemptSalesAmount - nonOperatingIncome);
  const vatReportedTotal = vatTaxableSupply + vatExemptGoodsSupply;

  const reconcilingItems: Form52ReconcilingItem[] = [];
  if (nonOperatingIncome !== 0) {
    reconcilingItems.push({
      label: '부가세 과세대상 제외 영업외수익 (이자·환급가산금·배당·위약금 등)',
      amount: nonOperatingIncome,
      note: '부가세 신고서에는 포함되지 않으나 종합소득세 총수입금액(영업외수익)에 가산',
    });
  }
  const ledgerGrossIncome = doubleEntry.incomeStatement.totalRevenue + nonOperatingIncome;
  const residualDiff = ledgerGrossIncome - (vatReportedTotal + nonOperatingIncome);
  if (residualDiff !== 0) {
    reconcilingItems.push({
      label: '기타 수입금액 시기·공급가액 차이 조정',
      amount: residualDiff,
      note: '전기 선수금 대체 또는 부가세/소득세 귀속시기 차이 조정분',
    });
  }

  const totalReconcilingAdjustment = reconcilingItems.reduce((s, r) => s + r.amount, 0);
  const adjustedGrossRevenue = vatReportedTotal + totalReconcilingAdjustment;
  const reconciliationDiff = adjustedGrossRevenue - ledgerGrossIncome;

  const form52: Form52Summary = {
    vatTaxableSupply,
    vatExemptGoodsSupply,
    vatReportedTotal,
    reconcilingItems,
    totalReconcilingAdjustment,
    adjustedGrossRevenue,
    ledgerGrossIncome,
    reconciliationDiff,
    isReconciled: Math.round(reconciliationDiff) === 0,
    excludedLiabilityDeposits: selfSummary.totalLiabilityDeposits,
    excludedPendingAdvances: selfSummary.totalPendingAdvances,
  };

  // ===== 소득세법 제64조: 부동산매매사업자 비교과세 참고 계산서 =====
  const caseMap = new Map(cases.map((c) => [c.id, c]));
  const soldPropertyRows: Section64PropertyRow[] = [];

  for (const pt of selfSummary.propertyTransfers) {
    if (pt.disposalProceeds <= 0) continue;
    const c = caseMap.get(pt.caseId);
    if (!c || c.assetType !== 'real_estate') continue;
    const subtype = c.metadata.propertySubtype;
    const isHousing = subtype === 'apartment' || subtype === 'villa';
    const acquisitionDate = c.balanceDueDate || c.bidDate || '';
    const soldDate = pt.soldDate || '';
    const holdingDays = diffDaysISO(acquisitionDate, soldDate);

    let appliedCapitalGainsRate = 0;
    let holdingBandLabel = '2년 이상 보유 (기본세율 적용)';
    if (holdingDays > 0 && holdingDays < 365) {
      appliedCapitalGainsRate = isHousing ? 0.7 : 0.5;
      holdingBandLabel = isHousing ? '주택 1년 미만 단기매매 (70%)' : '비주택 1년 미만 단기매매 (50%)';
    } else if (holdingDays >= 365 && holdingDays < 730) {
      appliedCapitalGainsRate = isHousing ? 0.6 : 0.4;
      holdingBandLabel = isHousing ? '주택 1~2년 미만 단기매매 (60%)' : '비주택 1~2년 미만 단기매매 (40%)';
    }

    const gain = Math.max(0, pt.estimatedTransferGain);
    const gainAfterBasicDeduction = Math.max(0, gain - 2_500_000);
    const capitalGainsTaxOnProperty =
      appliedCapitalGainsRate > 0
        ? Math.round(gainAfterBasicDeduction * appliedCapitalGainsRate)
        : calculateProgressiveIncomeTax(gainAfterBasicDeduction);

    soldPropertyRows.push({
      caseId: pt.caseId,
      caseNumber: pt.caseNumber,
      title: pt.title,
      isHousing,
      acquisitionDate,
      soldDate,
      holdingDays,
      holdingBandLabel,
      transferGain: pt.estimatedTransferGain,
      appliedCapitalGainsRate,
      capitalGainsTaxOnProperty,
    });
  }

  const basicDeductionAssumed = 1_500_000; // 본인 기본공제 150만 원 참고
  const progressiveTaxBase = Math.max(0, adjustedTaxableIncome - basicDeductionAssumed);
  const progressiveIncomeTax = calculateProgressiveIncomeTax(progressiveTaxBase);

  const totalSoldPropertyGain = soldPropertyRows.reduce((s, r) => s + Math.max(0, r.transferGain), 0);
  const totalCapitalGainsTaxOnSold = soldPropertyRows.reduce((s, r) => s + r.capitalGainsTaxOnProperty, 0);
  const otherBusinessIncome = Math.max(0, adjustedTaxableIncome - totalSoldPropertyGain - basicDeductionAssumed);
  const comparativeMethodTax =
    soldPropertyRows.length > 0
      ? totalCapitalGainsTaxOnSold + calculateProgressiveIncomeTax(otherBusinessIncome)
      : progressiveIncomeTax;

  const applicable = !isCorporate && bType !== 'individual' && soldPropertyRows.length > 0;
  const finalEstimatedTax = applicable
    ? Math.max(progressiveIncomeTax, comparativeMethodTax)
    : progressiveIncomeTax;
  const extraTaxFromSection64 = applicable ? Math.max(0, comparativeMethodTax - progressiveIncomeTax) : 0;
  const isSection64Triggered = applicable && comparativeMethodTax > progressiveIncomeTax;

  const advisoryNote = !applicable
    ? isCorporate
      ? '법인사업자는 소득세법 제64조 비교과세가 아닌 법인세법상 토지 등 양도소득 추가과세(주택 20% 등) 여부를 검토합니다.'
      : '당기 매도 완료된 부동산 물건이 없어 비교과세(소득세법 제64조) 해당 항목이 없습니다.'
    : isSection64Triggered
      ? `단기 보유 주택·부동산 매매차익에 대해 양도소득세율(단기 50~70%) 적용 세액이 일반 종합소득세 누진세액보다 ${formatKRW(extraTaxFromSection64)} 더 커서 비교과세가 적용될 수 있습니다. 매도 전 보유기간(1년·2년 경과 여부)과 예정신고 납부세액을 반드시 점검하세요.`
      : '일반 종합소득세 누진세율 산출세액이 양도세율 비교세액 이상이므로 기본 종합소득세율 체계가 적용됩니다.';

  const section64: Section64ComparisonSummary = {
    applicable,
    adjustedBusinessIncome: adjustedTaxableIncome,
    basicDeductionAssumed,
    progressiveTaxBase,
    progressiveIncomeTax,
    soldPropertyRows,
    totalSoldPropertyGain,
    comparativeMethodTax,
    finalEstimatedTax,
    extraTaxFromSection64,
    isSection64Triggered,
    advisoryNote,
  };

  return {
    regimeAssessment,
    form47,
    form52,
    section64,
  };
}

// ===== 국세청 공식 추가 신고서식 엔진 ([별지 제16호] · [별지 제40호의5] · [별지 제74호]) =====

export interface Form16PropertyRow {
  caseId: string;
  caseNumber: string;
  title: string;
  address: string;
  propertyTypeLabel: string;
  isHousing: boolean;
  acquisitionDate: string;
  soldDate: string;
  holdingDays: number;
  provisionalDeadline: string;
  /** ⑧ 양도가액 (매도대금 공급가액) */
  disposalProceeds: number;
  /** ⑨ 취득가액 (낙찰가·매매대금 + 취득부대비용) */
  acquisitionCost: number;
  /** ⑩ 설비비·개량비 (자본적지출) */
  capitalExpenditure: number;
  /** ⑪ 양도비 (매도 중개보수 등) */
  disposalExpenses: number;
  /** 필요경비 합계 (⑨+⑩+⑪) */
  totalNecessaryExpenses: number;
  /** ⑫ 토지등 매매차익 (⑧ - 필요경비) */
  transferGain: number;
  /** ⑬ 기본공제 (연 250만 원, 연 1회 적용) */
  basicDeduction: number;
  /** ⑭ 매매차익 과세표준 (⑫ - ⑬) */
  taxableBase: number;
  /** ⑮ 세율 구분 */
  appliedRate: number;
  appliedRateLabel: string;
  /** ⑯ 산출세액 */
  calculatedIncomeTax: number;
  /** 지방소득세 (10%) */
  localIncomeTax: number;
  /** 예정신고 납부할 총세액 (소득세 + 지방소득세) */
  totalPayableTax: number;
}

export interface Form16ProvisionalFilingSummary {
  rows: Form16PropertyRow[];
  totalDisposalProceeds: number;
  totalNecessaryExpenses: number;
  totalTransferGain: number;
  totalBasicDeduction: number;
  totalTaxableBase: number;
  totalCalculatedIncomeTax: number;
  totalLocalIncomeTax: number;
  totalPayableTax: number;
}

export interface Form40_5ReceiptRow {
  entryId: string;
  evidenceCode: string;
  transactionDate: string;
  counterpartyName: string;
  counterpartyBizNo: string;
  auctionCategory: string;
  description: string;
  evidenceType: EvidenceType;
  evidenceLabel: string;
  amount: number;
  classification: 'exempt' | 'reportable';
  reason: string;
}

export interface Form40_5ReceiptSummary {
  /** 적격증빙 (세금계산서·계산서·신용카드·현금영수증) — 3만 원 초과 */
  qualifiedCount: number;
  qualifiedTotal: number;
  /** 건당 3만 원 이하 소액 지출 (명세서 작성 제외) */
  underThresholdCount: number;
  underThresholdTotal: number;
  /** ⑪ 명세서제출제외대상 (고지서·법원영수증·취득대금·금융이자·명도합의금 등 특례) */
  exemptRows: Form40_5ReceiptRow[];
  exemptCount: number;
  exemptTotal: number;
  /** ⑫ 명세서제출대상 (3만 원 초과 간이영수증·증빙미첨부·비특례 계좌이체 — 가산세 2% 검토) */
  reportableRows: Form40_5ReceiptRow[];
  reportableCount: number;
  reportableTotal: number;
  /** ⑬ 영수증수취명세서 합계 (⑪ + ⑫) */
  totalNonQualifiedOver30k: number;
  /** 예상 증빙불비가산세 (⑫ × 2%, 소득세법 제81조의6) */
  estimatedPenalty2Pct: number;
}

export interface Form74ExpenseBucketLine {
  itemCode: string;
  label: string;
  count: number;
  amount: number;
  note: string;
}

export interface Form74SimplifiedIncomeSummary {
  /** ① 총수입금액 */
  grossRevenue: number;
  incomeLines: { label: string; count: number; amount: number }[];
  /** ② 필요경비 (매출원가 + 일반관리비) */
  openingInventory: number;
  currentPurchases: number;
  endingInventory: number;
  cogs: number;
  generalExpenseLines: Form74ExpenseBucketLine[];
  generalExpenses: number;
  totalNecessaryExpenses: number;
  /** ③ 차감소득금액 (① - ②) */
  grossIncome: number;
  /** ④ 총수입금액 산입 / 필요경비 불산입 */
  additions: number;
  /** ⑤ 총수입금액 불산입 / 필요경비 산입 */
  deductions: number;
  /** ⑥ 해당 과세기간 소득금액 (③ + ④ - ⑤) */
  finalSimplifiedIncome: number;
  /** 참고: 간편장부 대상자가 복식부기 기장 시 기장세액공제 (20%, 한도 100만 원) */
  estimatedIncomeTax: number;
  doubleEntryCreditHint: number;
}

export interface StatutorySupplementalFormsPackage {
  form16: Form16ProvisionalFilingSummary;
  form40_5: Form40_5ReceiptSummary;
  form74: Form74SimplifiedIncomeSummary;
}

const PROPERTY_SUBTYPE_LABELS: Record<string, string> = {
  apartment: '아파트(주택)',
  villa: '다세대·빌라(주택)',
  officetel: '오피스텔',
  commercial: '상가·근린시설',
  land: '토지',
  other: '기타 부동산',
};

export function buildStatutorySupplementalForms(params: {
  entries: LedgerEntry[];
  allEntries?: LedgerEntry[];
  cases: AuctionCase[];
  selfSummary: SelfFilingSummary;
  doubleEntry: DoubleEntryPackage;
  ntsForms: NtsTaxAdjustmentFormsPackage;
}): StatutorySupplementalFormsPackage {
  const { entries, cases, selfSummary, doubleEntry, ntsForms } = params;
  const cumulativeEntries = params.allEntries && params.allEntries.length > 0 ? params.allEntries : entries;
  const caseMap = new Map(cases.map((c) => [c.id, c]));

  // ===== 1. [별지 제16호서식] 토지등 매매차익 예정신고서 및 계산명세서 =====
  const form16Rows: Form16PropertyRow[] = [];
  let remainingBasicDeduction = 2_500_000;

  for (const pt of selfSummary.propertyTransfers) {
    if (pt.disposalProceeds <= 0) continue;
    const c = caseMap.get(pt.caseId);
    if (!c || c.assetType !== 'real_estate') continue;

    const cEntries = cumulativeEntries.filter((e) => e.caseId === c.id && e.totalAmount > 0);
    let acquisitionCost = 0;
    let capitalExpenditure = 0;
    let disposalExpenses = 0;

    for (const e of cEntries) {
      if (e.ledgerSection === 'income') continue;
      const netCost = getNetTaxCost(e);
      if (e.ledgerSection === 'fixed_asset') {
        if (e.expenditureNature === 'capital' || e.auctionCategory === '자본적지출(수리)') {
          capitalExpenditure += netCost;
        } else {
          acquisitionCost += netCost;
        }
      } else if (e.auctionCategory === '중개보수') {
        disposalExpenses += netCost;
      }
    }

    const totalNecessaryExpenses = acquisitionCost + capitalExpenditure + disposalExpenses;
    const transferGain = pt.disposalProceeds - totalNecessaryExpenses;
    const basicDeduction =
      transferGain > 0 && remainingBasicDeduction > 0
        ? Math.min(transferGain, remainingBasicDeduction)
        : 0;
    remainingBasicDeduction = Math.max(0, remainingBasicDeduction - basicDeduction);

    const taxableBase = Math.max(0, transferGain - basicDeduction);
    const subtype = c.metadata.propertySubtype || 'other';
    const isHousing = subtype === 'apartment' || subtype === 'villa';
    const acquisitionDate = c.balanceDueDate || c.bidDate || '';
    const soldDate = pt.soldDate || '';
    const holdingDays = diffDaysISO(acquisitionDate, soldDate);

    let appliedRate = 0;
    let appliedRateLabel = '기본세율 (6~45%)';
    if (holdingDays > 0 && holdingDays < 365) {
      appliedRate = isHousing ? 0.7 : 0.5;
      appliedRateLabel = isHousing ? '주택 1년 미만 (70%)' : '비주택 1년 미만 (50%)';
    } else if (holdingDays >= 365 && holdingDays < 730) {
      appliedRate = isHousing ? 0.6 : 0.4;
      appliedRateLabel = isHousing ? '주택 1~2년 미만 (60%)' : '비주택 1~2년 미만 (40%)';
    }

    const calculatedIncomeTax =
      appliedRate > 0 ? Math.round(taxableBase * appliedRate) : calculateProgressiveIncomeTax(taxableBase);
    const localIncomeTax = Math.round(calculatedIncomeTax * 0.1);

    form16Rows.push({
      caseId: c.id,
      caseNumber: c.caseNumber,
      title: c.title,
      address: c.metadata.address || c.title,
      propertyTypeLabel: PROPERTY_SUBTYPE_LABELS[subtype] || '기타 부동산',
      isHousing,
      acquisitionDate,
      soldDate,
      holdingDays,
      provisionalDeadline: soldDate ? calculateProvisionalFilingDeadline(soldDate) : '',
      disposalProceeds: pt.disposalProceeds,
      acquisitionCost,
      capitalExpenditure,
      disposalExpenses,
      totalNecessaryExpenses,
      transferGain,
      basicDeduction,
      taxableBase,
      appliedRate,
      appliedRateLabel,
      calculatedIncomeTax,
      localIncomeTax,
      totalPayableTax: calculatedIncomeTax + localIncomeTax,
    });
  }

  const form16: Form16ProvisionalFilingSummary = {
    rows: form16Rows,
    totalDisposalProceeds: form16Rows.reduce((s, r) => s + r.disposalProceeds, 0),
    totalNecessaryExpenses: form16Rows.reduce((s, r) => s + r.totalNecessaryExpenses, 0),
    totalTransferGain: form16Rows.reduce((s, r) => s + r.transferGain, 0),
    totalBasicDeduction: form16Rows.reduce((s, r) => s + r.basicDeduction, 0),
    totalTaxableBase: form16Rows.reduce((s, r) => s + r.taxableBase, 0),
    totalCalculatedIncomeTax: form16Rows.reduce((s, r) => s + r.calculatedIncomeTax, 0),
    totalLocalIncomeTax: form16Rows.reduce((s, r) => s + r.localIncomeTax, 0),
    totalPayableTax: form16Rows.reduce((s, r) => s + r.totalPayableTax, 0),
  };

  // ===== 2. [별지 제40호의5서식] 영수증수취명세서 =====
  const statutoryQualifiedTypes = new Set<EvidenceType>([
    'tax_invoice',
    'invoice',
    'credit_card',
    'cash_receipt',
  ]);
  let qualifiedCount = 0;
  let qualifiedTotal = 0;
  let underThresholdCount = 0;
  let underThresholdTotal = 0;
  const exemptRows: Form40_5ReceiptRow[] = [];
  const reportableRows: Form40_5ReceiptRow[] = [];

  const sortedExpenses = [...entries]
    .filter((e) => e.ledgerSection !== 'income' && e.totalAmount > 0)
    .sort((a, b) => a.transactionDate.localeCompare(b.transactionDate));

  for (const e of sortedExpenses) {
    if (e.totalAmount <= 30_000) {
      underThresholdCount += 1;
      underThresholdTotal += e.totalAmount;
      continue;
    }
    if (statutoryQualifiedTypes.has(e.evidenceType)) {
      qualifiedCount += 1;
      qualifiedTotal += e.totalAmount;
      continue;
    }

    let classification: 'exempt' | 'reportable' = 'reportable';
    let reason = '';

    if (e.evidenceType === 'tax_notice') {
      classification = 'exempt';
      reason = '국가·지자체·법원 납부 또는 금융·보험용역 (시행령 §208의2 ① 특례)';
    } else if (e.evidenceType === 'transfer_agreement') {
      if (e.auctionCategory === '낙찰가/잔금') {
        classification = 'exempt';
        reason = '부동산 경매·매매 취득대금 (법정지출증빙 수취특례)';
      } else if (e.auctionCategory === '대출이자') {
        classification = 'exempt';
        reason = '금융기관 대출이자 지급 (금융·보험용역 특례)';
      } else if (e.auctionCategory === '명도·이사비') {
        classification = 'exempt';
        reason = '비사업자(점유자) 명도합의금·이사비 지급 (합의서+이체증 보관)';
      } else if (e.auctionCategory === '체납관리비') {
        classification = 'exempt';
        reason = '관리사무소·공과금 대납 (비사업자/공과금 특례 검토)';
      } else {
        classification = 'reportable';
        reason = '건당 3만 원 초과 계좌이체(적격증빙 미수취) — 가산세 2% 검토';
      }
    } else if (e.evidenceType === 'simple_receipt') {
      classification = 'reportable';
      reason = '건당 3만 원 초과 간이영수증 수취 — 증빙불비가산세 2% 대상';
    } else {
      classification = 'reportable';
      reason = '건당 3만 원 초과 적격증빙 미첨부 — 증빙불비가산세 2% 대상';
    }

    const row: Form40_5ReceiptRow = {
      entryId: e.id,
      evidenceCode: e.evidenceCode,
      transactionDate: e.transactionDate,
      counterpartyName: e.counterpartyName || '-',
      counterpartyBizNo: e.counterpartyBizNo || '-',
      auctionCategory: e.auctionCategory,
      description: e.description,
      evidenceType: e.evidenceType,
      evidenceLabel: EVIDENCE_TYPE_LABELS[e.evidenceType],
      amount: e.totalAmount,
      classification,
      reason,
    };

    if (classification === 'exempt') {
      exemptRows.push(row);
    } else {
      reportableRows.push(row);
    }
  }

  const exemptTotal = exemptRows.reduce((s, r) => s + r.amount, 0);
  const reportableTotal = reportableRows.reduce((s, r) => s + r.amount, 0);

  const form40_5: Form40_5ReceiptSummary = {
    qualifiedCount,
    qualifiedTotal,
    underThresholdCount,
    underThresholdTotal,
    exemptRows,
    exemptCount: exemptRows.length,
    exemptTotal,
    reportableRows,
    reportableCount: reportableRows.length,
    reportableTotal,
    totalNonQualifiedOver30k: exemptTotal + reportableTotal,
    estimatedPenalty2Pct: Math.round(reportableTotal * 0.02),
  };

  // ===== 3. [별지 제74호서식] 간편장부소득금액계산서 & 부표 (총수입금액 및 필요경비명세서) =====
  const grossRevenue = selfSummary.incomeBuckets.reduce((s, b) => s + b.taxBookAmount, 0);
  const incomeLines = selfSummary.incomeBuckets.map((b) => ({
    label: b.accountName,
    count: b.count,
    amount: b.taxBookAmount,
  }));

  const form74ExpenseDefs: { itemCode: string; label: string; matcher: (name: string) => boolean; note: string }[] = [
    { itemCode: '16', label: '제세공과금 · 보험료 · 관리비', matcher: (n) => n.includes('제세공과금') || n.includes('보험') || n.includes('관리비'), note: '재산세·화재보험·보유관리비·대납관리비' },
    { itemCode: '18', label: '수선비 (수익적 지출)', matcher: (n) => n.includes('수선비'), note: '도배·장판·청소 등 당기 수선비' },
    { itemCode: '20', label: '지급이자 (대출이자)', matcher: (n) => n.includes('이자비용'), note: '경락잔금대출·담보대출 사업용 이자' },
    { itemCode: '21', label: '지급수수료 (중개보수 등)', matcher: (n) => n.includes('지급수수료') || n.includes('중개보수'), note: '매도·임대 중개보수 및 수수료' },
    { itemCode: '26', label: '기타 필요경비', matcher: () => true, note: '교통·서류발급·광고 등 일반 필요경비' },
  ];

  const expBucketTotals = new Map<string, Form74ExpenseBucketLine>();
  for (const b of selfSummary.expenseBuckets) {
    const def = form74ExpenseDefs.find((d) => d.matcher(b.accountName)) || form74ExpenseDefs[form74ExpenseDefs.length - 1];
    const prev = expBucketTotals.get(def.itemCode) || {
      itemCode: def.itemCode,
      label: def.label,
      count: 0,
      amount: 0,
      note: def.note,
    };
    prev.count += b.count;
    prev.amount += b.taxBookAmount;
    expBucketTotals.set(def.itemCode, prev);
  }
  const generalExpenseLines = Array.from(expBucketTotals.values()).sort((a, b) =>
    a.itemCode.localeCompare(b.itemCode)
  );
  const cogs = selfSummary.soldPropertyCogs;
  const generalExpenses = selfSummary.totalExpenseTaxBook;
  const totalNecessaryExpenses = cogs + generalExpenses;
  const grossIncome = grossRevenue - totalNecessaryExpenses;
  const additions = ntsForms.form47.totalAdditions;
  const deductions = ntsForms.form47.totalDeductions;
  const finalSimplifiedIncome = grossIncome + additions - deductions;
  const estimatedTaxBase = Math.max(0, finalSimplifiedIncome - 1_500_000);
  const estimatedIncomeTax = calculateProgressiveIncomeTax(estimatedTaxBase);
  const doubleEntryCreditHint = Math.min(1_000_000, Math.round(estimatedIncomeTax * 0.2));

  const form74: Form74SimplifiedIncomeSummary = {
    grossRevenue,
    incomeLines,
    openingInventory: doubleEntry.incomeStatement.cogsSchedule.openingInventory,
    currentPurchases: doubleEntry.incomeStatement.cogsSchedule.currentInventoryAcquisitions,
    endingInventory: doubleEntry.incomeStatement.cogsSchedule.endingInventory,
    cogs,
    generalExpenseLines,
    generalExpenses,
    totalNecessaryExpenses,
    grossIncome,
    additions,
    deductions,
    finalSimplifiedIncome,
    estimatedIncomeTax,
    doubleEntryCreditHint,
  };

  return {
    form16,
    form40_5,
    form74,
  };
}






