export type AssetType = 'real_estate' | 'vehicle' | 'movable' | 'other';
export type SaleType = 'auction' | 'public_sale' | 'general_sale';
export type TaxType = 'taxable' | 'exempt' | 'mixed';
export type BusinessType =
  | 'general'
  | 'simplified'
  | 'exempt'
  | 'corporate'
  | 'corporate_exempt'
  | 'individual';
export type CaseStatus =
  | 'won'
  | 'balance_paid'
  | 'transfer_eviction'
  | 'repairing'
  | 'holding'
  | 'sold';

export type DocCategory =
  | 'auction_legal'
  | 'tax_registration'
  | 'eviction'
  | 'repair'
  | 'holding_finance'
  | 'etc';

export type LedgerSection = 'income' | 'expense' | 'fixed_asset';
export type PaymentMethod = 'card' | 'transfer' | 'cash' | 'court' | 'other';
export type EvidenceType =
  | 'tax_invoice'
  | 'invoice'
  | 'credit_card'
  | 'cash_receipt'
  | 'tax_notice'
  | 'transfer_agreement'
  | 'simple_receipt'
  | 'none';

export type ExpenditureNature =
  | 'acquisition'
  | 'capital'
  | 'revenue'
  | 'operating'
  | 'income';

export type TaxAdjustmentDirection = 'addition' | 'deduction';
export type TaxAdjustmentDisposal = 'outflow' | 'retained' | 'other';

export interface TaxAdjustmentItem {
  id: string;
  direction: TaxAdjustmentDirection;
  subject: string;
  amount: number;
  disposal: TaxAdjustmentDisposal;
  note: string;
}

export interface BuildingDepreciationConfig {
  enabled: boolean;
  /** 전체 취득원가 중 건물분 비율 (%, 기본 60% — 토지분은 비감가상각) */
  buildingRatioPct: number;
  /** 세법상 건물 기준내용연수 (철근콘크리트 40년 / 기타구조 20년) */
  usefulLifeYears: number;
}

export interface BusinessAccountingConfig {
  priorYearRevenue: number;
  openingCashBank: number;
  openingInventory: number;
  openingRealEstate: number;
  openingLoans: number;
  openingDeposits: number;
  loanBorrowings: number;
  loanRepayments: number;
  ownerContributions: number;
  ownerDrawings: number;
  taxAdjustments: TaxAdjustmentItem[];
  depreciationConfig?: BuildingDepreciationConfig;
}

export interface UserProfile {
  ownerId: string;
  businessType: BusinessType;
  businessName: string;
  ownerName: string;
  bizRegNo: string;
  driveRootFolderId?: string;
  accountingConfig?: BusinessAccountingConfig;
  updatedAt: string;
}

export interface BusinessEntity {
  id: string;
  ownerId: string;
  businessName: string;
  ownerName: string;
  bizRegNo: string;
  businessType: BusinessType;
  memo: string;
  driveFolderId?: string;
  accountingConfig?: BusinessAccountingConfig;
  createdAt: string;
  updatedAt: string;
}

export interface ChecklistItem {
  id: string;
  label: string;
  done: boolean;
}

export interface CaseMetadata {
  saleType?: SaleType;
  appraisalAmount?: number;
  // Real estate / common location
  address?: string;
  propertySubtype?: 'apartment' | 'villa' | 'officetel' | 'commercial' | 'land' | 'other';
  exclusiveAreaSqm?: number;
  acquisitionPurpose?: 'trading' | 'rental' | 'self_use';
  /** 공시가격(시가표준액) — 재산세·종부세 계산 기준 (미입력 시 취득가/감정가 70% 추정) */
  officialPrice?: number;
  /** 조정대상지역 여부 — 다주택 취득세 중과 판정 기준 */
  isRegulatedArea?: boolean;
  /** 종부세 합산배제 여부 (등록 임대주택·주택신축판매업 재고 등) */
  zongbuExcluded?: boolean;
  /** 공동명의 지분율 (1~100%, 기본 100% 단독명의 / 부부 공동명의 50%) */
  ownershipSharePct?: number;
  // Vehicle
  plateNumber?: string;
  modelYear?: string;
  vin?: string;
  isNonBusinessPassengerCar?: boolean;
  // Movable / Other
  itemDescription?: string;
  quantity?: number;
  storageLocation?: string;
}

export interface AuctionCase {
  id: string;
  ownerId: string;
  businessId?: string;
  assetType: AssetType;
  caseNumber: string;
  courtName: string;
  title: string;
  taxType: TaxType;
  winningBidAmount: number;
  depositAmount: number;
  bidDate: string;
  balanceDueDate: string;
  status: CaseStatus;
  driveFolderId?: string;
  metadata: CaseMetadata;
  checklist: ChecklistItem[];
  createdAt: string;
  updatedAt: string;
}

export interface AuctionDocument {
  id: string;
  ownerId: string;
  businessId?: string;
  caseId: string;
  docCategory: DocCategory;
  originalFilename: string;
  mimeType: string;
  driveFileId?: string;
  driveWebUrl?: string;
  ocrStatus: 'pending' | 'done' | 'failed' | 'manual';
  ocrConfidence: number;
  ocrSummary: string;
  blobId?: string;
  createdAt: string;
}

export interface DocumentBlob {
  id: string;
  ownerId: string;
  documentId: string;
  caseId: string;
  dataUrl: string;
  mimeType: string;
  byteSize: number;
  createdAt: string;
}

export interface LedgerEntry {
  id: string;
  ownerId: string;
  businessId?: string;
  caseId: string;
  documentId?: string;
  evidenceCode: string;
  transactionDate: string;
  ledgerSection: LedgerSection;
  auctionCategory: string;
  description: string;
  counterpartyName: string;
  counterpartyBizNo: string;
  supplyAmount: number;
  vatAmount: number;
  totalAmount: number;
  paymentMethod: PaymentMethod;
  evidenceType: EvidenceType;
  isVatDeductible: boolean;
  expenditureNature: ExpenditureNature;
  warningFlags: string[];
  isVerified: boolean;
  memo: string;
  driveWebUrl?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ExportBatch {
  id: string;
  ownerId: string;
  businessId?: string;
  periodStart: string;
  periodEnd: string;
  caseIdFilter: string;
  entryCount: number;
  totalIncome: number;
  totalExpense: number;
  totalFixedAsset: number;
  excelFilename: string;
  pdfFilename: string;
  excelDriveUrl?: string;
  pdfDriveUrl?: string;
  createdAt: string;
}

export interface ParsedOcrFields {
  rawText: string;
  overallConfidence: number;
  fieldConfidence: {
    transactionDate: number;
    counterpartyName: number;
    totalAmount: number;
    evidenceType: number;
  };
  transactionDate: string;
  counterpartyName: string;
  counterpartyBizNo: string;
  supplyAmount: number;
  vatAmount: number;
  totalAmount: number;
  paymentMethod: PaymentMethod;
  evidenceType: EvidenceType;
  docCategory: DocCategory;
  suggestedCategory: string;
  lineItemsSummary: string;
  isDocumentOnly: boolean;
}
