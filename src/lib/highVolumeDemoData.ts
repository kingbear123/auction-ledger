import type {
  AuctionCase,
  AuctionDocument,
  BusinessEntity,
  DocumentBlob,
  EvidenceType,
  ExportBatch,
  LedgerEntry,
  PaymentMethod,
  UserProfile,
} from '../types/domain';
import { classifyAuctionExpense, getDefaultChecklist } from './taxBookkeepingEngine';

export interface HighVolumeDemoSlice {
  business: BusinessEntity;
  cases: AuctionCase[];
  documents: AuctionDocument[];
  blobs: Record<string, DocumentBlob>;
  entries: LedgerEntry[];
  batches: ExportBatch[];
}

export function buildCorporateHighVolumeDemoSlice(
  ownerId: string,
  year: number,
  nowIso: string
): HighVolumeDemoSlice {
  const bizId = 'demo-biz-3';

  const business: BusinessEntity = {
    id: bizId,
    ownerId,
    businessName: '(주)한빛자산개발 [대용량 테스트]',
    ownerName: '김한빛',
    bizRegNo: '312-86-90421',
    businessType: 'corporate',
    memo: '법인 부동산 경매·공매·임대·매매 대용량 테스트 사업자 (8개 물건 · 12개월 120건+ 장부 · 법인세/복식부기/보유세 전수 검증용)',
    accountingConfig: {
      priorYearRevenue: 1_850_000_000,
      openingCashBank: 1_250_000_000,
      openingInventory: 0,
      openingRealEstate: 0,
      openingLoans: 450_000_000,
      openingDeposits: 0,
      loanBorrowings: 1_950_000_000,
      loanRepayments: 780_000_000,
      ownerContributions: 300_000_000,
      ownerDrawings: 0,
      taxAdjustments: [
        {
          id: 'adj-corp-1',
          direction: 'addition',
          subject: '업무무관 접대비 한도초과액 (법인세법 제25조)',
          amount: 1_850_000,
          disposal: 'outflow',
          note: '신용카드 증빙 중 접대비 한도 초과분 손금불산입',
        },
        {
          id: 'adj-corp-2',
          direction: 'addition',
          subject: '체납관리비 대납분 세무 검토 유보',
          amount: 1_450_000,
          disposal: 'retained',
          note: '공용부분 외 전유부분 대납액 손금불산입 유보 처리 예시',
        },
      ],
    },
    createdAt: `${year}-01-02T09:00:00.000Z`,
    updatedAt: nowIso,
  };

  const corpProfile: UserProfile = {
    ownerId,
    businessType: business.businessType,
    businessName: business.businessName,
    ownerName: business.ownerName,
    bizRegNo: business.bizRegNo,
    accountingConfig: business.accountingConfig,
    updatedAt: nowIso,
  };

  const cases: AuctionCase[] = [
    {
      id: 'demo-corp-case-1',
      ownerId,
      businessId: bizId,
      assetType: 'real_estate',
      caseNumber: `${year}타경10412`,
      courtName: '서울중앙지방법원',
      title: '서울 강남구 대치동 아파트 84㎡ (매도완료)',
      taxType: 'exempt',
      winningBidAmount: 980_000_000,
      depositAmount: 98_000_000,
      bidDate: `${year}-01-12`,
      balanceDueDate: `${year}-02-18`,
      status: 'sold',
      metadata: {
        saleType: 'auction',
        appraisalAmount: 1_260_000_000,
        address: '서울특별시 강남구 대치동 912-4 103동 1102호',
        propertySubtype: 'apartment',
        exclusiveAreaSqm: 84.9,
        acquisitionPurpose: 'trading',
        officialPrice: 920_000_000,
        isRegulatedArea: true,
        zongbuExcluded: false,
        ownershipSharePct: 100,
      },
      checklist: getDefaultChecklist('real_estate', 'auction').map((c) => ({ ...c, done: true })),
      createdAt: `${year}-01-12T09:00:00.000Z`,
      updatedAt: nowIso,
    },
    {
      id: 'demo-corp-case-2',
      ownerId,
      businessId: bizId,
      assetType: 'real_estate',
      caseNumber: `${year}-0218-004120`,
      courtName: '한국자산관리공사(온비드)',
      title: '분당 정자동 근린상가 1층 112㎡ (과세 임대)',
      taxType: 'taxable',
      winningBidAmount: 540_000_000,
      depositAmount: 54_000_000,
      bidDate: `${year}-01-20`,
      balanceDueDate: `${year}-02-25`,
      status: 'holding',
      metadata: {
        saleType: 'public_sale',
        appraisalAmount: 690_000_000,
        address: '경기도 성남시 분당구 정자동 178-1 104호',
        propertySubtype: 'commercial',
        exclusiveAreaSqm: 112.4,
        acquisitionPurpose: 'rental',
        officialPrice: 410_000_000,
        isRegulatedArea: false,
        zongbuExcluded: false,
        ownershipSharePct: 100,
      },
      checklist: getDefaultChecklist('real_estate', 'public_sale').map((c, idx) => ({ ...c, done: idx < 5 })),
      createdAt: `${year}-01-20T09:00:00.000Z`,
      updatedAt: nowIso,
    },
    {
      id: 'demo-corp-case-3',
      ownerId,
      businessId: bizId,
      assetType: 'real_estate',
      caseNumber: `매매-${year}-0301`,
      courtName: '일반매매 (중개)',
      title: '인천 송도 업무용 오피스텔 49㎡ (공동명의 50%)',
      taxType: 'taxable',
      winningBidAmount: 260_000_000,
      depositAmount: 26_000_000,
      bidDate: `${year}-02-05`,
      balanceDueDate: `${year}-03-05`,
      status: 'holding',
      metadata: {
        saleType: 'general_sale',
        appraisalAmount: 285_000_000,
        address: '인천광역시 연수구 송도동 24-5 B동 1804호',
        propertySubtype: 'officetel',
        exclusiveAreaSqm: 49.2,
        acquisitionPurpose: 'rental',
        officialPrice: 210_000_000,
        isRegulatedArea: false,
        zongbuExcluded: false,
        ownershipSharePct: 50,
      },
      checklist: getDefaultChecklist('real_estate', 'general_sale').map((c, idx) => ({ ...c, done: idx < 5 })),
      createdAt: `${year}-02-05T09:00:00.000Z`,
      updatedAt: nowIso,
    },
    {
      id: 'demo-corp-case-4',
      ownerId,
      businessId: bizId,
      assetType: 'real_estate',
      caseNumber: `${year}타경22840`,
      courtName: '서울동부지방법원',
      title: '서울 송파구 잠실동 다세대 59㎡ (합산배제 임대)',
      taxType: 'exempt',
      winningBidAmount: 320_000_000,
      depositAmount: 32_000_000,
      bidDate: `${year}-02-15`,
      balanceDueDate: `${year}-03-22`,
      status: 'holding',
      metadata: {
        saleType: 'auction',
        appraisalAmount: 430_000_000,
        address: '서울특별시 송파구 잠실동 215-7 302호',
        propertySubtype: 'villa',
        exclusiveAreaSqm: 59.4,
        acquisitionPurpose: 'rental',
        officialPrice: 250_000_000,
        isRegulatedArea: true,
        zongbuExcluded: true,
        ownershipSharePct: 100,
      },
      checklist: getDefaultChecklist('real_estate', 'auction').map((c, idx) => ({ ...c, done: idx < 5 })),
      createdAt: `${year}-02-15T09:00:00.000Z`,
      updatedAt: nowIso,
    },
    {
      id: 'demo-corp-case-5',
      ownerId,
      businessId: bizId,
      assetType: 'real_estate',
      caseNumber: `${year}타경51092`,
      courtName: '부산지방법원 동부지원',
      title: '부산 해운대구 우동 아파트 102㎡ (매도완료)',
      taxType: 'mixed',
      winningBidAmount: 650_000_000,
      depositAmount: 65_000_000,
      bidDate: `${year}-03-10`,
      balanceDueDate: `${year}-04-18`,
      status: 'sold',
      metadata: {
        saleType: 'auction',
        appraisalAmount: 820_000_000,
        address: '부산광역시 해운대구 우동 1408 202동 2401호',
        propertySubtype: 'apartment',
        exclusiveAreaSqm: 102.3,
        acquisitionPurpose: 'trading',
        officialPrice: 540_000_000,
        isRegulatedArea: false,
        zongbuExcluded: false,
        ownershipSharePct: 100,
      },
      checklist: getDefaultChecklist('real_estate', 'auction').map((c) => ({ ...c, done: true })),
      createdAt: `${year}-03-10T09:00:00.000Z`,
      updatedAt: nowIso,
    },
    {
      id: 'demo-corp-case-6',
      ownerId,
      businessId: bizId,
      assetType: 'real_estate',
      caseNumber: `${year}-0504-008812`,
      courtName: '한국자산관리공사(온비드)',
      title: '경기 용인시 수지구 상업용지 나대지 330㎡',
      taxType: 'exempt',
      winningBidAmount: 420_000_000,
      depositAmount: 42_000_000,
      bidDate: `${year}-04-22`,
      balanceDueDate: `${year}-05-28`,
      status: 'holding',
      metadata: {
        saleType: 'public_sale',
        appraisalAmount: 550_000_000,
        address: '경기도 용인시 수지구 동천동 412-9',
        propertySubtype: 'land',
        exclusiveAreaSqm: 330,
        acquisitionPurpose: 'trading',
        officialPrice: 360_000_000,
        isRegulatedArea: false,
        zongbuExcluded: false,
        ownershipSharePct: 100,
      },
      checklist: getDefaultChecklist('real_estate', 'public_sale').map((c, idx) => ({ ...c, done: idx < 4 })),
      createdAt: `${year}-04-22T09:00:00.000Z`,
      updatedAt: nowIso,
    },
    {
      id: 'demo-corp-case-7',
      ownerId,
      businessId: bizId,
      assetType: 'real_estate',
      caseNumber: `매매-${year}-0710`,
      courtName: '일반매매 (직거래)',
      title: '서울 마포구 연남동 상가주택 148㎡ (리모델링 중)',
      taxType: 'mixed',
      winningBidAmount: 780_000_000,
      depositAmount: 78_000_000,
      bidDate: `${year}-06-15`,
      balanceDueDate: `${year}-07-20`,
      status: 'repairing',
      metadata: {
        saleType: 'general_sale',
        appraisalAmount: 860_000_000,
        address: '서울특별시 마포구 연남동 382-14',
        propertySubtype: 'commercial',
        exclusiveAreaSqm: 148.5,
        acquisitionPurpose: 'rental',
        officialPrice: 610_000_000,
        isRegulatedArea: true,
        zongbuExcluded: false,
        ownershipSharePct: 100,
      },
      checklist: getDefaultChecklist('real_estate', 'general_sale').map((c, idx) => ({ ...c, done: idx < 4 })),
      createdAt: `${year}-06-15T09:00:00.000Z`,
      updatedAt: nowIso,
    },
    {
      id: 'demo-corp-case-8',
      ownerId,
      businessId: bizId,
      assetType: 'vehicle',
      caseNumber: `${year}타경33105`,
      courtName: '수원지방법원',
      title: '현장 관리용 1톤 포터2 화물차 (법인업무용)',
      taxType: 'taxable',
      winningBidAmount: 18_500_000,
      depositAmount: 1_850_000,
      bidDate: `${year}-03-02`,
      balanceDueDate: `${year}-03-19`,
      status: 'holding',
      metadata: {
        saleType: 'auction',
        appraisalAmount: 24_000_000,
        plateNumber: '84루 7219',
        modelYear: '2024',
        isNonBusinessPassengerCar: false,
      },
      checklist: getDefaultChecklist('vehicle', 'auction').map((c, idx) => ({ ...c, done: idx < 4 })),
      createdAt: `${year}-03-02T09:00:00.000Z`,
      updatedAt: nowIso,
    },
  ];

  const caseMap = new Map(cases.map((c) => [c.id, c]));
  const entries: LedgerEntry[] = [];
  let seq = 1;

  const pushEntry = (spec: {
    caseId: string;
    date: string;
    auctionCategory: string;
    description: string;
    counterpartyName: string;
    counterpartyBizNo?: string;
    totalAmount: number;
    vatAmount?: number;
    paymentMethod: PaymentMethod;
    evidenceType: EvidenceType;
    isVerified?: boolean;
    memo?: string;
  }) => {
    const vat = Math.max(0, Math.min(spec.totalAmount, Math.round(spec.vatAmount || 0)));
    const supply = spec.totalAmount - vat;
    const targetCase = caseMap.get(spec.caseId);
    const cls = classifyAuctionExpense(
      {
        auctionCategory: spec.auctionCategory,
        totalAmount: spec.totalAmount,
        vatAmount: vat,
        evidenceType: spec.evidenceType,
      },
      targetCase,
      corpProfile
    );
    const code = `EV${year}-C${String(seq).padStart(3, '0')}`;
    entries.push({
      id: `demo-corp-ent-${seq}`,
      ownerId,
      businessId: bizId,
      caseId: spec.caseId,
      evidenceCode: code,
      transactionDate: spec.date,
      ledgerSection: cls.ledgerSection,
      auctionCategory: cls.auctionCategory,
      description: spec.description,
      counterpartyName: spec.counterpartyName,
      counterpartyBizNo: spec.counterpartyBizNo || '',
      supplyAmount: supply,
      vatAmount: vat,
      totalAmount: spec.totalAmount,
      paymentMethod: spec.paymentMethod,
      evidenceType: spec.evidenceType,
      isVatDeductible: cls.isVatDeductible,
      expenditureNature: cls.expenditureNature,
      warningFlags: cls.warningFlags,
      isVerified: spec.isVerified ?? true,
      memo: spec.memo || '',
      createdAt: `${spec.date}T10:00:00.000Z`,
      updatedAt: nowIso,
    });
    seq++;
  };

  // === 1. 대치동 아파트 (매도완료 — 취득 → 명도/수리 → 이자 → 계약금 → 매도잔금) ===
  pushEntry({ caseId: 'demo-corp-case-1', date: `${year}-02-18`, auctionCategory: '낙찰가/잔금', description: '대치동 아파트 법원 매각대금 완납', counterpartyName: '서울중앙지방법원', totalAmount: 980_000_000, paymentMethod: 'court', evidenceType: 'tax_notice' });
  pushEntry({ caseId: 'demo-corp-case-1', date: `${year}-02-19`, auctionCategory: '취득세·등록세', description: '법인 주택 취득세 및 농특세·지방교육세', counterpartyName: '강남구청 세무과', totalAmount: 121_520_000, paymentMethod: 'court', evidenceType: 'tax_notice' });
  pushEntry({ caseId: 'demo-corp-case-1', date: `${year}-02-20`, auctionCategory: '법무사·등기비', description: '소유권이전 및 말소등기 법무사 보수', counterpartyName: '대치법무사사무소', counterpartyBizNo: '120-11-44521', totalAmount: 1_870_000, vatAmount: 170_000, paymentMethod: 'transfer', evidenceType: 'tax_invoice' });
  pushEntry({ caseId: 'demo-corp-case-1', date: `${year}-02-20`, auctionCategory: '국민주택채권', description: '국민주택채권 즉시매각 할인료', counterpartyName: '우리은행 법원출장소', totalAmount: 2_350_000, paymentMethod: 'court', evidenceType: 'tax_notice' });
  pushEntry({ caseId: 'demo-corp-case-1', date: `${year}-03-04`, auctionCategory: '명도·이사비', description: '전 점유자 명도 합의금 지급 (합의서 보관)', counterpartyName: '박점유', totalAmount: 4_500_000, paymentMethod: 'transfer', evidenceType: 'transfer_agreement' });
  pushEntry({ caseId: 'demo-corp-case-1', date: `${year}-03-15`, auctionCategory: '자본적지출(수리)', description: '전체 창호 샷시 교체 및 난방 배관 공사', counterpartyName: 'LG하우시스 공식대리점', counterpartyBizNo: '214-81-55210', totalAmount: 16_500_000, vatAmount: 1_500_000, paymentMethod: 'transfer', evidenceType: 'tax_invoice' });
  pushEntry({ caseId: 'demo-corp-case-1', date: `${year}-03-26`, auctionCategory: '수익적지출(수선)', description: '실크 도배 · 강마루 보수 · 입주청소', counterpartyName: '깔끔인테리어', counterpartyBizNo: '108-22-91032', totalAmount: 4_200_000, vatAmount: 0, paymentMethod: 'card', evidenceType: 'credit_card' });
  for (let m = 3; m <= 8; m++) {
    const mm = String(m).padStart(2, '0');
    pushEntry({ caseId: 'demo-corp-case-1', date: `${year}-${mm}-18`, auctionCategory: '대출이자', description: `대치동 경락잔금대출 ${m}월 이자 납부`, counterpartyName: 'KB국민은행 강남기업금융', totalAmount: 2_450_000, paymentMethod: 'transfer', evidenceType: 'transfer_agreement' });
  }
  pushEntry({ caseId: 'demo-corp-case-1', date: `${year}-07-20`, auctionCategory: '계약금·중도금 수령', description: '대치동 아파트 매도 계약금 수령 (선수금)', counterpartyName: '이매수', totalAmount: 120_000_000, paymentMethod: 'transfer', evidenceType: 'transfer_agreement' });
  pushEntry({ caseId: 'demo-corp-case-1', date: `${year}-08-28`, auctionCategory: '매도대금(양도/매각)', description: '대치동 아파트 매도 잔금 수령 완료', counterpartyName: '이매수', totalAmount: 1_120_000_000, paymentMethod: 'transfer', evidenceType: 'transfer_agreement' });
  pushEntry({ caseId: 'demo-corp-case-1', date: `${year}-08-28`, auctionCategory: '중개보수', description: '대치동 아파트 매도 중개수수료', counterpartyName: '대치센트럴공인중개사', counterpartyBizNo: '211-05-88310', totalAmount: 6_600_000, vatAmount: 600_000, paymentMethod: 'transfer', evidenceType: 'tax_invoice' });

  // === 2. 분당 근린상가 (공매 · 과세 · 10개월 임대 + 보증금 + 관리비 정산 + 이자) ===
  pushEntry({ caseId: 'demo-corp-case-2', date: `${year}-02-25`, auctionCategory: '낙찰가/잔금', description: '분당 근린상가 온비드 공매 잔금 납부', counterpartyName: '한국자산관리공사', totalAmount: 540_000_000, paymentMethod: 'court', evidenceType: 'tax_notice' });
  pushEntry({ caseId: 'demo-corp-case-2', date: `${year}-02-26`, auctionCategory: '취득세·등록세', description: '근린상가 취득세(4.6%) 납부', counterpartyName: '성남시 분당구청', totalAmount: 24_840_000, paymentMethod: 'court', evidenceType: 'tax_notice' });
  pushEntry({ caseId: 'demo-corp-case-2', date: `${year}-03-08`, auctionCategory: '자본적지출(수리)', description: '상가 시스템 냉난방기 설치 및 전기증설 (과세 매입공제)', counterpartyName: '분당설비시스템(주)', counterpartyBizNo: '129-86-33109', totalAmount: 13_200_000, vatAmount: 1_200_000, paymentMethod: 'transfer', evidenceType: 'tax_invoice' });
  pushEntry({ caseId: 'demo-corp-case-2', date: `${year}-03-15`, auctionCategory: '임대보증금 수령', description: '분당 상가 임차인 보증금 수령 (반환부채)', counterpartyName: '(주)정자커피로스터스', counterpartyBizNo: '144-81-20911', totalAmount: 50_000_000, paymentMethod: 'transfer', evidenceType: 'transfer_agreement' });
  for (let m = 3; m <= 12; m++) {
    const mm = String(m).padStart(2, '0');
    pushEntry({ caseId: 'demo-corp-case-2', date: `${year}-${mm}-25`, auctionCategory: '월세·임대료 수입', description: `분당 상가 ${m}월 임대료 세금계산서 발행`, counterpartyName: '(주)정자커피로스터스', counterpartyBizNo: '144-81-20911', totalAmount: 3_850_000, vatAmount: 350_000, paymentMethod: 'transfer', evidenceType: 'tax_invoice' });
    pushEntry({ caseId: 'demo-corp-case-2', date: `${year}-${mm}-26`, auctionCategory: '대출이자', description: `분당 상가 담보대출 ${m}월 이자`, counterpartyName: '신한은행 분당금융센터', totalAmount: 1_380_000, paymentMethod: 'transfer', evidenceType: 'transfer_agreement' });
    if (m % 2 === 0) {
      pushEntry({ caseId: 'demo-corp-case-2', date: `${year}-${mm}-28`, auctionCategory: '관리비·공과금 정산수입', description: `분당 상가 ${m}월 임차인 관리비 정산 수령`, counterpartyName: '(주)정자커피로스터스', totalAmount: 275_000, vatAmount: 25_000, paymentMethod: 'transfer', evidenceType: 'tax_invoice' });
    }
  }
  pushEntry({ caseId: 'demo-corp-case-2', date: `${year}-07-22`, auctionCategory: '보유관리·보험', description: '분당 상가 7월분 건축물 재산세 납부', counterpartyName: '성남시청', totalAmount: 1_120_000, paymentMethod: 'card', evidenceType: 'tax_notice' });
  pushEntry({ caseId: 'demo-corp-case-2', date: `${year}-09-21`, auctionCategory: '보유관리·보험', description: '분당 상가 9월분 토지 재산세 및 화재보험', counterpartyName: '성남시청 / 삼성화재', totalAmount: 1_340_000, paymentMethod: 'card', evidenceType: 'tax_notice' });

  // === 3. 송도 오피스텔 (일반매매 · 과세 · 공동명의 50% · 9개월 임대) ===
  pushEntry({ caseId: 'demo-corp-case-3', date: `${year}-03-05`, auctionCategory: '낙찰가/잔금', description: '송도 오피스텔 매매대금 지분(50%) 납부', counterpartyName: '박매도', totalAmount: 130_000_000, paymentMethod: 'transfer', evidenceType: 'transfer_agreement' });
  pushEntry({ caseId: 'demo-corp-case-3', date: `${year}-03-06`, auctionCategory: '취득세·등록세', description: '송도 오피스텔 지분 취득세(4.6%) 납부', counterpartyName: '인천 연수구청', totalAmount: 5_980_000, paymentMethod: 'court', evidenceType: 'tax_notice' });
  pushEntry({ caseId: 'demo-corp-case-3', date: `${year}-03-06`, auctionCategory: '취득 중개보수', description: '송도 오피스텔 매수 중개보수 (세금계산서)', counterpartyName: '송도퍼스트공인중개사', counterpartyBizNo: '131-14-77651', totalAmount: 1_100_000, vatAmount: 100_000, paymentMethod: 'transfer', evidenceType: 'tax_invoice' });
  pushEntry({ caseId: 'demo-corp-case-3', date: `${year}-03-20`, auctionCategory: '임대보증금 수령', description: '송도 오피스텔 보증금(50% 지분 귀속)', counterpartyName: '최업무임차', totalAmount: 10_000_000, paymentMethod: 'transfer', evidenceType: 'transfer_agreement' });
  for (let m = 4; m <= 12; m++) {
    const mm = String(m).padStart(2, '0');
    pushEntry({ caseId: 'demo-corp-case-3', date: `${year}-${mm}-20`, auctionCategory: '월세·임대료 수입', description: `송도 오피스텔 ${m}월 임대료(지분 50%)`, counterpartyName: '최업무임차', totalAmount: 770_000, vatAmount: 70_000, paymentMethod: 'transfer', evidenceType: 'tax_invoice' });
  }

  // === 4. 송파 잠실 빌라 (경매 · 면세 · 합산배제 임대 · 9개월 임대 + 이자 + 체납관리비) ===
  pushEntry({ caseId: 'demo-corp-case-4', date: `${year}-03-22`, auctionCategory: '낙찰가/잔금', description: '잠실 다세대 빌라 법원 매각대금 완납', counterpartyName: '서울동부지방법원', totalAmount: 320_000_000, paymentMethod: 'court', evidenceType: 'tax_notice' });
  pushEntry({ caseId: 'demo-corp-case-4', date: `${year}-03-24`, auctionCategory: '취득세·등록세', description: '잠실 빌라 취득세 납부', counterpartyName: '송파구청 세무과', totalAmount: 39_680_000, paymentMethod: 'court', evidenceType: 'tax_notice' });
  pushEntry({ caseId: 'demo-corp-case-4', date: `${year}-03-28`, auctionCategory: '체납관리비', description: '전 소유자 체납관리비 공용부분 대납', counterpartyName: '잠실빌라관리단', totalAmount: 1_450_000, paymentMethod: 'transfer', evidenceType: 'transfer_agreement', isVerified: false });
  pushEntry({ caseId: 'demo-corp-case-4', date: `${year}-04-03`, auctionCategory: '자본적지출(수리)', description: '콘덴싱 보일러 신품 교체 시공', counterpartyName: '경동나비엔 송파점', counterpartyBizNo: '215-19-40218', totalAmount: 1_350_000, vatAmount: 122_727, paymentMethod: 'card', evidenceType: 'credit_card' });
  pushEntry({ caseId: 'demo-corp-case-4', date: `${year}-04-06`, auctionCategory: '수익적지출(수선)', description: '도배·장판·입주청소 일괄 (현금 간이영수증 — 검토필요)', counterpartyName: '잠실도배', totalAmount: 650_000, paymentMethod: 'cash', evidenceType: 'simple_receipt', isVerified: false });
  pushEntry({ caseId: 'demo-corp-case-4', date: `${year}-04-15`, auctionCategory: '임대보증금 수령', description: '잠실 빌라 주택 임대보증금 수령', counterpartyName: '정임차', totalAmount: 30_000_000, paymentMethod: 'transfer', evidenceType: 'transfer_agreement' });
  for (let m = 4; m <= 12; m++) {
    const mm = String(m).padStart(2, '0');
    pushEntry({ caseId: 'demo-corp-case-4', date: `${year}-${mm}-15`, auctionCategory: '월세·임대료 수입', description: `잠실 빌라 ${m}월 면세 월세 수령`, counterpartyName: '정임차', totalAmount: 1_350_000, paymentMethod: 'transfer', evidenceType: 'transfer_agreement' });
    pushEntry({ caseId: 'demo-corp-case-4', date: `${year}-${mm}-22`, auctionCategory: '대출이자', description: `잠실 빌라 담보대출 ${m}월 이자`, counterpartyName: '하나은행 잠실지점', totalAmount: 820_000, paymentMethod: 'transfer', evidenceType: 'transfer_agreement' });
  }

  // === 5. 부산 해운대 아파트 (매도완료 — 취득 → 수리 → 매도잔금) ===
  pushEntry({ caseId: 'demo-corp-case-5', date: `${year}-04-18`, auctionCategory: '낙찰가/잔금', description: '해운대 아파트 매각대금 완납', counterpartyName: '부산지방법원 동부지원', totalAmount: 650_000_000, paymentMethod: 'court', evidenceType: 'tax_notice' });
  pushEntry({ caseId: 'demo-corp-case-5', date: `${year}-04-20`, auctionCategory: '취득세·등록세', description: '해운대 아파트 법인 취득세(13.4%) 납부', counterpartyName: '해운대구청', totalAmount: 87_100_000, paymentMethod: 'court', evidenceType: 'tax_notice' });
  pushEntry({ caseId: 'demo-corp-case-5', date: `${year}-04-22`, auctionCategory: '법무사·등기비', description: '소유권이전 등기 대행 보수', counterpartyName: '센텀법무사', counterpartyBizNo: '617-22-11904', totalAmount: 1_430_000, vatAmount: 130_000, paymentMethod: 'transfer', evidenceType: 'tax_invoice' });
  pushEntry({ caseId: 'demo-corp-case-5', date: `${year}-05-12`, auctionCategory: '자본적지출(수리)', description: '발코니 확장 및 욕실 전체 배관·방수 리모델링', counterpartyName: '해운대디자인리모델링', counterpartyBizNo: '618-81-44320', totalAmount: 24_200_000, vatAmount: 2_200_000, paymentMethod: 'transfer', evidenceType: 'tax_invoice' });
  pushEntry({ caseId: 'demo-corp-case-5', date: `${year}-09-10`, auctionCategory: '계약금·중도금 수령', description: '해운대 아파트 매도 계약금 수령', counterpartyName: '강매수', totalAmount: 80_000_000, paymentMethod: 'transfer', evidenceType: 'transfer_agreement' });
  pushEntry({ caseId: 'demo-corp-case-5', date: `${year}-10-28`, auctionCategory: '매도대금(양도/매각)', description: '해운대 아파트 매도 잔금 수령 완료', counterpartyName: '강매수', totalAmount: 745_000_000, paymentMethod: 'transfer', evidenceType: 'transfer_agreement' });
  pushEntry({ caseId: 'demo-corp-case-5', date: `${year}-10-28`, auctionCategory: '중개보수', description: '해운대 아파트 매도 중개수수료', counterpartyName: '마린시티공인중개사', counterpartyBizNo: '617-09-55012', totalAmount: 4_400_000, vatAmount: 400_000, paymentMethod: 'transfer', evidenceType: 'tax_invoice' });

  // === 6. 용인 수지구 나대지 토지 (공매 · 토지 매입세액 불공제 검증) ===
  pushEntry({ caseId: 'demo-corp-case-6', date: `${year}-05-28`, auctionCategory: '낙찰가/잔금', description: '용인 수지 상업용지 공매 잔금 완납', counterpartyName: '한국자산관리공사', totalAmount: 420_000_000, paymentMethod: 'court', evidenceType: 'tax_notice' });
  pushEntry({ caseId: 'demo-corp-case-6', date: `${year}-05-29`, auctionCategory: '취득세·등록세', description: '토지 취득세(4.6%) 납부', counterpartyName: '용인시 수지구청', totalAmount: 19_320_000, paymentMethod: 'court', evidenceType: 'tax_notice' });
  pushEntry({ caseId: 'demo-corp-case-6', date: `${year}-06-14`, auctionCategory: '자본적지출(수리)', description: '토지 측량·옹벽 정비 및 배수로 토목공사 (토지관련 매입세액 불공제)', counterpartyName: '경기토목측량(주)', counterpartyBizNo: '135-86-21044', totalAmount: 8_800_000, vatAmount: 800_000, paymentMethod: 'transfer', evidenceType: 'tax_invoice' });
  pushEntry({ caseId: 'demo-corp-case-6', date: `${year}-09-25`, auctionCategory: '보유관리·보험', description: '토지분 9월 재산세 납부', counterpartyName: '용인시청', totalAmount: 1_580_000, paymentMethod: 'card', evidenceType: 'tax_notice' });

  // === 7. 마포 연남동 상가주택 (리모델링 진행 중 — 다양한 카드·계좌 지출) ===
  pushEntry({ caseId: 'demo-corp-case-7', date: `${year}-07-20`, auctionCategory: '낙찰가/잔금', description: '연남동 상가주택 매매 잔금 지급', counterpartyName: '오매도', totalAmount: 780_000_000, paymentMethod: 'transfer', evidenceType: 'transfer_agreement' });
  pushEntry({ caseId: 'demo-corp-case-7', date: `${year}-07-21`, auctionCategory: '취득세·등록세', description: '상가주택 취득세 납부', counterpartyName: '마포구청', totalAmount: 35_880_000, paymentMethod: 'court', evidenceType: 'tax_notice' });
  pushEntry({ caseId: 'demo-corp-case-7', date: `${year}-08-05`, auctionCategory: '자본적지출(수리)', description: '외벽 방수 및 옥상 우레탄 시공', counterpartyName: '마포건축방수', counterpartyBizNo: '105-81-66423', totalAmount: 11_000_000, vatAmount: 1_000_000, paymentMethod: 'transfer', evidenceType: 'tax_invoice' });
  pushEntry({ caseId: 'demo-corp-case-7', date: `${year}-08-19`, auctionCategory: '자본적지출(수리)', description: '계단실 창호 교체 및 승강기 안전설비 보강', counterpartyName: '서교창호설비', counterpartyBizNo: '105-24-88219', totalAmount: 9_900_000, vatAmount: 900_000, paymentMethod: 'transfer', evidenceType: 'tax_invoice' });
  for (let m = 8; m <= 12; m++) {
    const mm = String(m).padStart(2, '0');
    pushEntry({ caseId: 'demo-corp-case-7', date: `${year}-${mm}-20`, auctionCategory: '대출이자', description: `연남동 상가주택 시설자금 대출 ${m}월 이자`, counterpartyName: '우리은행 마포기업지점', totalAmount: 1_960_000, paymentMethod: 'transfer', evidenceType: 'transfer_agreement' });
    pushEntry({ caseId: 'demo-corp-case-7', date: `${year}-${mm}-27`, auctionCategory: '보유관리·보험', description: `연남동 공실 전기·수도·보안경비 ${m}월분`, counterpartyName: '한국전력 / 에스원', totalAmount: 245_000, vatAmount: 0, paymentMethod: 'card', evidenceType: 'credit_card' });
  }
  pushEntry({ caseId: 'demo-corp-case-7', date: `${year}-11-12`, auctionCategory: '수익적지출(수선)', description: '1층 상가 LED 조명·도어락·페인트 자재', counterpartyName: '을지로조명철물', counterpartyBizNo: '201-17-33290', totalAmount: 1_540_000, vatAmount: 140_000, paymentMethod: 'card', evidenceType: 'credit_card' });
  pushEntry({ caseId: 'demo-corp-case-7', date: `${year}-12-03`, auctionCategory: '기타비용', description: '연남동 임대 홍보 현수막·네이버부동산 광고비', counterpartyName: '마포광고디자인', counterpartyBizNo: '105-33-90127', totalAmount: 660_000, vatAmount: 60_000, paymentMethod: 'card', evidenceType: 'credit_card' });

  // === 8. 업무용 1톤 포터 화물차 (차량 경매 · 월별 유류/정비/보험) ===
  pushEntry({ caseId: 'demo-corp-case-8', date: `${year}-03-19`, auctionCategory: '낙찰가/잔금', description: '1톤 포터2 화물차 경매 매각대금 납부', counterpartyName: '수원지방법원', totalAmount: 18_500_000, paymentMethod: 'court', evidenceType: 'tax_notice' });
  pushEntry({ caseId: 'demo-corp-case-8', date: `${year}-03-20`, auctionCategory: '취득세·등록세', description: '화물차 취득세(5%) 및 번호판 등록비', counterpartyName: '수원시 차량등록사업소', totalAmount: 965_000, paymentMethod: 'card', evidenceType: 'tax_notice' });
  pushEntry({ caseId: 'demo-corp-case-8', date: `${year}-03-21`, auctionCategory: '보유관리·보험', description: '법인 업무용 화물차 자동차보험(1년)', counterpartyName: 'DB손해보험', totalAmount: 1_180_000, paymentMethod: 'card', evidenceType: 'credit_card' });
  for (let m = 4; m <= 12; m++) {
    const mm = String(m).padStart(2, '0');
    pushEntry({ caseId: 'demo-corp-case-8', date: `${year}-${mm}-11`, auctionCategory: '기타비용', description: `현장 임장·자재 운반 유류비 및 하이패스 (${m}월)`, counterpartyName: 'GS칼텍스 / 한국도로공사', counterpartyBizNo: '124-81-55019', totalAmount: 220_000, vatAmount: 20_000, paymentMethod: 'card', evidenceType: 'credit_card' });
  }
  pushEntry({ caseId: 'demo-corp-case-8', date: `${year}-09-08`, auctionCategory: '수익적지출(수선)', description: '화물차 엔진오일·타이어 4본 교체 정비', counterpartyName: '블루핸즈 성남점', counterpartyBizNo: '129-18-77401', totalAmount: 682_000, vatAmount: 62_000, paymentMethod: 'card', evidenceType: 'credit_card' });

  // === 9. 법인 공통 운영비 · 이자수입 · 배당금 등 (연중 12개월 전체 커버리지 확보) ===
  pushEntry({ caseId: 'demo-corp-case-1', date: `${year}-01-15`, auctionCategory: '기타비용', description: '등기부등본 열람 · 탱크옥션 유료 구독 · 임장 교통비', counterpartyName: '대법원인터넷등기소 / 탱크옥션', totalAmount: 198_000, vatAmount: 18_000, paymentMethod: 'card', evidenceType: 'credit_card' });
  pushEntry({ caseId: 'demo-corp-case-1', date: `${year}-01-28`, auctionCategory: '이자·환급·기타수입', description: '법인 보통예금 결산이자 입금', counterpartyName: 'KB국민은행', totalAmount: 420_000, paymentMethod: 'transfer', evidenceType: 'transfer_agreement' });
  pushEntry({ caseId: 'demo-corp-case-5', date: `${year}-06-24`, auctionCategory: '배당금·공탁금 수령', description: '채권 회수 법원 배당금 출급 수령', counterpartyName: '부산지방법원', totalAmount: 5_600_000, paymentMethod: 'court', evidenceType: 'tax_notice' });
  pushEntry({ caseId: 'demo-corp-case-7', date: `${year}-11-22`, auctionCategory: '위약금·보상금', description: '임차 가계약 해지 위약금 수령', counterpartyName: '한가계약', totalAmount: 2_000_000, paymentMethod: 'transfer', evidenceType: 'transfer_agreement' });
  pushEntry({ caseId: 'demo-corp-case-2', date: `${year}-12-18`, auctionCategory: '이자·환급·기타수입', description: '법인 정기예금 만기 이자 입금', counterpartyName: '신한은행', totalAmount: 1_250_000, paymentMethod: 'transfer', evidenceType: 'transfer_agreement' });

  // Sort entries newest first like Firestore default order
  entries.sort((a, b) => b.transactionDate.localeCompare(a.transactionDate));

  // Pending mobile inbox samples for corp business
  const documents: AuctionDocument[] = [
    {
      id: 'demo-corp-inbox-1',
      ownerId,
      businessId: bizId,
      caseId: 'demo-corp-case-7',
      docCategory: 'repair',
      originalFilename: `${year}1219_연남동_타일시공_영수증.jpg`,
      mimeType: 'image/jpeg',
      ocrStatus: 'pending',
      ocrConfidence: 0,
      ocrSummary: '모바일 현장 촬영 대기 중 (연남동 상가주택 타일 시공)',
      createdAt: `${year}-12-19T14:10:00.000Z`,
    },
    {
      id: 'demo-corp-inbox-2',
      ownerId,
      businessId: bizId,
      caseId: 'demo-corp-case-2',
      docCategory: 'holding_finance',
      originalFilename: `${year}1220_분당상가_소방점검_고지서.jpg`,
      mimeType: 'image/jpeg',
      ocrStatus: 'pending',
      ocrConfidence: 0,
      ocrSummary: '모바일 현장 촬영 대기 중 (분당 상가 소방점검 수수료)',
      createdAt: `${year}-12-20T08:30:00.000Z`,
    },
  ];

  const batches: ExportBatch[] = [
    {
      id: 'demo-corp-batch-1',
      ownerId,
      businessId: bizId,
      periodStart: `${year}-01-01`,
      periodEnd: `${year}-06-30`,
      caseIdFilter: 'all',
      entryCount: 54,
      totalIncome: 117_600_000,
      totalExpense: 36_420_000,
      totalFixedAsset: 2_384_980_000,
      excelFilename: `부동산장부_한빛자산개발_${year}상반기_복식부기.xlsx`,
      pdfFilename: `부동산장부_한빛자산개발_${year}상반기_국세청원본신고서.pdf`,
      createdAt: `${year}-07-10T11:20:00.000Z`,
    },
  ];

  return {
    business,
    cases,
    documents,
    blobs: {},
    entries,
    batches,
  };
}
