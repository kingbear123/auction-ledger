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
  TaxType,
  UserProfile,
} from '../types/domain';

export interface AuctionCategoryDef {
  id: string;
  label: string;
  defaultSection: LedgerSection;
  defaultNature: ExpenditureNature;
  defaultDocCategory: DocCategory;
  driveSubfolder: string;
  vatAlwaysExempt?: boolean;
  taxHint: string;
}

export const AUCTION_CATEGORIES: AuctionCategoryDef[] = [
  {
    id: '낙찰가/잔금',
    label: '낙찰가 / 입찰보증금 / 경락잔금',
    defaultSection: 'fixed_asset',
    defaultNature: 'acquisition',
    defaultDocCategory: 'auction_legal',
    driveSubfolder: '01_경매권리서류',
    taxHint: '취득원가(고정자산/재고매입) 반영',
  },
  {
    id: '취득세·등록세',
    label: '취득세 · 등록면허세 · 지방교육세',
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
    defaultSection: 'fixed_asset',
    defaultNature: 'acquisition',
    defaultDocCategory: 'tax_registration',
    driveSubfolder: '02_취득등기_세금',
    taxHint: '취득부대비용(현금영수증/세금계산서 수취 필수)',
  },
  {
    id: '국민주택채권',
    label: '국민주택채권 매각 할인료 · 인지/증지대',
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
    defaultSection: 'expense',
    defaultNature: 'operating',
    defaultDocCategory: 'eviction',
    driveSubfolder: '03_명도_집행',
    vatAlwaysExempt: true,
    taxHint: '공용부분 대납 여부 및 필요경비 인정은 세무사 확인 권장',
  },
  {
    id: '자본적지출(수리)',
    label: '수리/인테리어 — 자본적 지출 (샷시·보일러·배관·확장)',
    defaultSection: 'fixed_asset',
    defaultNature: 'capital',
    defaultDocCategory: 'repair',
    driveSubfolder: '04_수리_인테리어',
    taxHint: '자산가치 증가 지출(양도세 필요경비 인정, 적격증빙 필수)',
  },
  {
    id: '수익적지출(수선)',
    label: '수리/인테리어 — 수익적 지출 (도배·장판·청소·소모품)',
    defaultSection: 'expense',
    defaultNature: 'revenue',
    defaultDocCategory: 'repair',
    driveSubfolder: '04_수리_인테리어',
    taxHint: '사업자 당기 수선비(비사업자 양도세 필요경비 불인정 주의)',
  },
  {
    id: '대출이자',
    label: '경락잔금대출 이자 · 취급수수료',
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
    defaultSection: 'expense',
    defaultNature: 'operating',
    defaultDocCategory: 'holding_finance',
    driveSubfolder: '05_보유_금융_기타',
    taxHint: '보유유지비(제세공과금/보험료/관리비)',
  },
  {
    id: '중개보수',
    label: '부동산/차량 중개보수(수수료)',
    defaultSection: 'expense',
    defaultNature: 'acquisition',
    defaultDocCategory: 'holding_finance',
    driveSubfolder: '05_보유_금융_기타',
    taxHint: '적격증빙(현금영수증·세금계산서) 수취 시 필요경비 인정',
  },
  {
    id: '임대·매도수입',
    label: '임대료 · 매도 대금 수입',
    defaultSection: 'income',
    defaultNature: 'income',
    defaultDocCategory: 'holding_finance',
    driveSubfolder: '05_보유_금융_기타',
    taxHint: '간편장부 수입(매출) 반영',
  },
  {
    id: '기타비용',
    label: '기타 제비용 (교통·서류발급·감정 등)',
    defaultSection: 'expense',
    defaultNature: 'operating',
    defaultDocCategory: 'etc',
    driveSubfolder: '05_보유_금융_기타',
    taxHint: '일반 경비 처리',
  },
];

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

export const SALE_TYPE_LABELS: Record<'auction' | 'public_sale', string> = {
  auction: '법원 경매',
  public_sale: '온비드 공매',
};

export function getCaseSaleType(c: Pick<AuctionCase, 'metadata'>): 'auction' | 'public_sale' {
  return c.metadata?.saleType === 'public_sale' ? 'public_sale' : 'auction';
}

export function getDefaultChecklist(
  assetType: AssetType,
  saleType: 'auction' | 'public_sale' = 'auction'
): ChecklistItem[] {
  if (assetType === 'real_estate') {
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
      { id: 'v1', label: saleType === 'public_sale' ? '공매 매각결정 및 잔금 완납' : '매각허가결정 및 잔금 납부', done: true },
      { id: 'v2', label: '차량 인도 및 보관소 출고', done: false },
      { id: 'v3', label: '취득세 납부 및 소유권 이전등록', done: false },
      { id: 'v4', label: '자동차보험 가입 및 정비·광택', done: false },
      { id: 'v5', label: '매도/운행 정산 완료', done: false },
    ];
  }
  return [
    { id: 'm1', label: saleType === 'public_sale' ? '공매 낙찰 확인 및 잔금 완납' : '경매 낙찰 확인 및 잔금 납부', done: true },
    { id: 'm2', label: '물품 인도 및 운송/보관', done: false },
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
  const catDef =
    AUCTION_CATEGORIES.find((c) => c.id === input.auctionCategory) || AUCTION_CATEGORIES[AUCTION_CATEGORIES.length - 1];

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
    warnings.push('공용부분 대납 증빙 확인 (세무사 검토 권장)');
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
  saleType: 'auction' | 'public_sale',
  winningBidAmount: number
): EstimatedSchedule | null {
  if (!bidDate) return null;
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

