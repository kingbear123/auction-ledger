import type { AuctionCase, LedgerEntry, UserProfile } from '../types/domain';
import type { RecordedAppError } from './errorTracker';
import {
  buildDoubleEntryPackage,
  buildNtsTaxAdjustmentForms,
  buildSelfFilingSummary,
  buildStatutorySupplementalForms,
  evaluateBookkeepingObligation,
  formatKRW,
  normalizeAccountingConfig,
} from './taxBookkeepingEngine';

export type HelpNavTarget =
  | 'cases'
  | 'inbox'
  | 'ledger'
  | 'property_tax'
  | 'export'
  | 'settings'
  | 'guide';

export type HelpQuickAction =
  | { type: 'navigate'; tab: HelpNavTarget; label: string }
  | { type: 'reload_clear_cache'; label: string }
  | { type: 'copy_report'; label: string }
  | { type: 'open_capture'; label: string };

export interface ErrorDiagnosisResult {
  title: string;
  cause: string;
  steps: string[];
  actions: HelpQuickAction[];
}

export interface LiveDiagnosticItem {
  id: string;
  severity: 'critical' | 'warning' | 'info' | 'ok';
  title: string;
  detail: string;
  action?: HelpQuickAction;
}

export interface HelpAnswerResult {
  id: string;
  title: string;
  body: string;
  bullets?: string[];
  actions?: HelpQuickAction[];
}

/** 1. Diagnose real runtime/app errors in plain Korean with actionable recovery steps */
export function diagnoseAppError(error: Pick<RecordedAppError, 'message' | 'code' | 'source'>): ErrorDiagnosisResult {
  const hay = `${error.source} ${error.code || ''} ${error.message}`.toLowerCase();

  if (
    hay.includes('offline') ||
    hay.includes('network') ||
    hay.includes('failed to fetch') ||
    hay.includes('load failed') ||
    hay.includes('err_internet')
  ) {
    return {
      title: '인터넷 연결 또는 서버 응답 지연',
      cause: '네트워크가 일시적으로 끊겼거나 Wi-Fi/모바일 데이터 전환 중 통신이 중단되었습니다.',
      steps: [
        '와이파이 또는 LTE/5G 연결 상태를 확인해 주세요.',
        '잠시 후 다시 시도하거나, 아래 [캐시 비우고 새로고침] 버튼을 눌러 주세요.',
      ],
      actions: [{ type: 'reload_clear_cache', label: '캐시 비우고 새로고침' }],
    };
  }

  if (hay.includes('popup-blocked') || hay.includes('팝업')) {
    return {
      title: '브라우저 팝업 차단으로 창이 열리지 않음',
      cause: '브라우저 보안 설정이 Google 로그인 창이나 PDF 새 탭 열기를 막고 있습니다.',
      steps: [
        '주소창 오른쪽의 [팝업 차단됨] 아이콘을 눌러 이 사이트의 팝업을 허용해 주세요.',
        '모바일 인앱 브라우저(카카오톡·네이버 앱 등)라면 우측 메뉴에서 [크롬/사파리로 열기]로 접속해 주세요.',
      ],
      actions: [{ type: 'reload_clear_cache', label: '새로고침 후 다시 시도' }],
    };
  }

  if (hay.includes('auth/') || hay.includes('로그인') || hay.includes('unauthorized-domain')) {
    return {
      title: 'Google 계정 로그인 또는 세션 만료',
      cause: '구글 로그인 창이 닫혔거나 로그인 인증 토큰이 만료되었습니다.',
      steps: [
        '사업자 설정 탭에서 로그아웃 후 Google 로그인을 다시 진행해 주세요.',
        '카카오톡·네이버 인앱 브라우저에서는 구글 정책상 로그인이 제한될 수 있으니 크롬/사파리를 사용해 주세요.',
      ],
      actions: [{ type: 'navigate', tab: 'settings', label: '사업자·계정 설정 열기' }],
    };
  }

  if (
    hay.includes('insufficientpermissions') ||
    hay.includes('insufficient authentication scopes') ||
    hay.includes('access_token_scope_insufficient') ||
    hay.includes('세부 권한이 허용되지 않았습니다')
  ) {
    return {
      title: 'Google Drive 권한 체크박스 미선택 (403)',
      cause:
        'Google 로그인은 완료되었지만, 권한 동의 팝업에서 [Google Drive 파일 보기, 수정, 생성 및 삭제] 체크박스를 체크하지 않고 [계속]을 눌러 드라이브 권한이 빠진 상태입니다.',
      steps: [
        '[사업자 설정] 탭에서 [Google Drive 연결 및 권한 허용] 버튼을 다시 눌러 주세요.',
        'Google 동의 팝업이 열리면 "Google Drive 파일 보기, 수정, 생성 및 삭제" 옆 체크박스(☑)를 반드시 체크한 뒤 [계속]을 눌러 주세요.',
        '권한 허용이 완료되면 전용 폴더 생성 및 영수증 업로드가 즉시 정상 작동합니다.',
      ],
      actions: [{ type: 'navigate', tab: 'settings', label: 'Google Drive 권한 다시 허용하기' }],
    };
  }

  if (hay.includes('drive') || hay.includes('드라이브') || hay.includes('401') || hay.includes('403')) {
    return {
      title: 'Google Drive 접근 권한 만료 또는 미연동',
      cause: 'Google Drive 연동 토큰(약 1시간 유효)이 만료되었거나 권한 동의가 완료되지 않았습니다.',
      steps: [
        '[사업자 설정] 탭에서 [Google Drive 연동하기] 버튼을 다시 눌러 권한을 갱신해 주세요.',
        'Google 동의 화면에서 "Google Drive 파일 보기, 수정, 생성 및 삭제" 체크박스(☑)가 체크되어 있는지 꼭 확인해 주세요.',
      ],
      actions: [{ type: 'navigate', tab: 'settings', label: 'Google Drive 재연결' }],
    };
  }

  if (
    hay.includes('pdf') ||
    hay.includes('nts-forms') ||
    hay.includes('font') ||
    hay.includes('worker') ||
    hay.includes('서식 리소스') ||
    hay.includes('미리보기')
  ) {
    return {
      title: '국세청 원본 PDF 또는 폰트 불러오기 오류',
      cause: '앱 업데이트 직후 구버전 캐시가 남아 있거나, 일시적인 네트워크 지연으로 원본 PDF/폰트 파일 다운로드가 중단되었습니다.',
      steps: [
        '아래 [캐시 비우고 새로고침]을 누르면 최신 국세청 원본 서식과 폰트를 다시 받아 정상 표시됩니다.',
        '미리보기가 지연될 때는 뷰어 상단의 [PDF 저장] 버튼을 눌러 파일로 바로 받아 보실 수 있습니다.',
      ],
      actions: [
        { type: 'reload_clear_cache', label: '캐시 비우고 새로고침' },
        { type: 'navigate', tab: 'export', label: '세무신고 PDF로 이동' },
      ],
    };
  }

  if (hay.includes('ocr') || hay.includes('tesseract') || hay.includes('인식') || hay.includes('이미지')) {
    return {
      title: '영수증 사진 자동인식(OCR) 실패',
      cause: '사진이 흔들렸거나 어둡고, 파일 용량이 매우 크거나 지원하지 않는 형식일 수 있습니다.',
      steps: [
        '영수증 글자가 정면으로 선명하게 보이도록 밝은 곳에서 다시 촬영해 주세요.',
        '인식이 안 되더라도 사진은 그대로 증빙 첨부하고, 금액·일자만 직접 입력해 저장할 수 있습니다.',
      ],
      actions: [{ type: 'open_capture', label: '영수증 다시 촬영·입력' }],
    };
  }

  if (hay.includes('permission-denied') || hay.includes('firestore') || hay.includes('quota')) {
    return {
      title: '클라우드 장부 저장 권한 또는 연결 오류',
      cause: '로그인 세션이 끊겼거나 현재 선택된 사업자 계정의 저장 권한 확인이 필요합니다.',
      steps: [
        '체험 모드(데모)가 아닌 실제 Google 로그인 상태인지 확인해 주세요.',
        '새로고침 후에도 반복되면 아래 [오류 리포트 복사]로 개발자에게 전달해 주세요.',
      ],
      actions: [
        { type: 'reload_clear_cache', label: '캐시 비우고 새로고침' },
        { type: 'copy_report', label: '오류 리포트 복사' },
      ],
    };
  }

  return {
    title: '일시적인 앱 실행 오류',
    cause: '예상치 못한 화면 상태 또는 브라우저 캐시 충돌로 오류가 발생했습니다.',
    steps: [
      '먼저 [캐시 비우고 새로고침]을 눌러 최신 버전으로 복구해 보세요.',
      '같은 오류가 계속 반복되면 [오류 리포트 복사] 버튼을 눌러 개발자에게 전달해 주시면 빠르게 수정해 드립니다.',
    ],
    actions: [
      { type: 'reload_clear_cache', label: '캐시 비우고 새로고침' },
      { type: 'copy_report', label: '오류 리포트 복사' },
    ],
  };
}

/** 2. Real-time Tax & Bookkeeping Health Check on the user's active business data */
export function runLiveLedgerDiagnostics(params: {
  profile: UserProfile | null;
  cases: AuctionCase[];
  entries: LedgerEntry[];
  pendingInboxCount: number;
}): LiveDiagnosticItem[] {
  const { profile, cases, entries, pendingInboxCount } = params;
  const items: LiveDiagnosticItem[] = [];

  // 1) Missing taxpayer profile details required for official NTS PDFs
  const missingFields: string[] = [];
  if (!profile?.businessName?.trim()) missingFields.push('상호(법인명)');
  if (!profile?.ownerName?.trim()) missingFields.push('대표자 성명');
  if (!profile?.bizRegNo?.trim() && profile?.businessType !== 'individual') {
    missingFields.push('사업자등록번호');
  }
  if (missingFields.length > 0) {
    items.push({
      id: 'diag_profile_missing',
      severity: 'warning',
      title: `세무 서식 필수 사업자 정보 누락 (${missingFields.join(', ')})`,
      detail: '국세청 원본 PDF(별지 제40호·40의5·40의6 등)에 상호·성명·사업자등록번호가 자동 기입되도록 설정에서 먼저 입력해 주세요.',
      action: { type: 'navigate', tab: 'settings', label: '사업자 정보 입력하기' },
    });
  }

  // 2) Pending mobile quick-capture inbox items
  if (pendingInboxCount > 0) {
    items.push({
      id: 'diag_pending_inbox',
      severity: 'info',
      title: `미정리 모바일 영수증 사진 ${pendingInboxCount}건 대기 중`,
      detail: '모바일에서 찍어 올린 증빙 사진이 아직 장부에 반영되지 않았습니다. PC나 모바일에서 금액·항목을 확정해 장부에 기장하세요.',
      action: { type: 'navigate', tab: 'inbox', label: '빠른전송함 정리하기' },
    });
  }

  if (entries.length === 0) {
    items.push({
      id: 'diag_no_entries',
      severity: 'info',
      title: '기장된 수입·지출 내역이 아직 없습니다',
      detail: '물건을 등록하고 낙찰대금·취득세·수리비·매도대금 등을 입력하면 국세청 원본 신고서 9종이 자동 작성됩니다.',
      action: { type: 'open_capture', label: '첫 수입·지출 기장하기' },
    });
    return items;
  }

  const cfg = normalizeAccountingConfig(profile?.accountingConfig);
  const selfSummary = buildSelfFilingSummary(entries, cases, entries, profile);
  const obligation = evaluateBookkeepingObligation(
    profile,
    selfSummary.obligationSalesAmount,
    'auto',
    cases
  );
  const doubleEntry = buildDoubleEntryPackage(entries, cases, entries, cfg);
  const ntsForms = buildNtsTaxAdjustmentForms({
    selfSummary,
    doubleEntry,
    profile,
    cases,
    entries,
    accountingConfig: cfg,
  });
  const supplemental = buildStatutorySupplementalForms({
    entries,
    allEntries: entries,
    cases,
    selfSummary,
    doubleEntry,
    ntsForms,
  });

  // 3) Double-entry balance check
  if (!doubleEntry.fullTrialBalance.isBalanced) {
    items.push({
      id: 'diag_tb_unbalanced',
      severity: 'critical',
      title: '합계잔액시산표 차변·대변 불일치 감지',
      detail: '전표 차변과 대변 합계에 차이가 있습니다. 기초잔액 설정 또는 최근 입력한 거래의 금액을 확인해 주세요.',
      action: { type: 'navigate', tab: 'export', label: '시산표·기초잔액 확인' },
    });
  }

  // 4) Negative cash/bank balance check (missing opening cash / loan financing)
  const bankLine = doubleEntry.balanceSheet.classified.quickAssets.find((l) => l.accountCode === '103');
  if (bankLine && bankLine.endingAmount < 0) {
    items.push({
      id: 'diag_negative_bank',
      severity: 'warning',
      title: `보통예금 기말잔액 마이너스 (${formatKRW(bankLine.endingAmount)})`,
      detail: '경락잔금·취득비 지출 대비 기초 현금·예금 또는 경락잔금대출·대표자 출자금이 미입력되어 마이너스로 표시됩니다. 세무신고 탭의 [기초잔액·대출금 설정]에서 보완해 주세요.',
      action: { type: 'navigate', tab: 'export', label: '기초잔액·대출금 설정 열기' },
    });
  }

  // 5) 30,000 KRW statutory evidence penalty warning (별지 제40호의5)
  if (supplemental.form40_5.reportableCount > 0) {
    items.push({
      id: 'diag_evidence_penalty',
      severity: 'warning',
      title: `적격증빙 미수취 ${supplemental.form40_5.reportableCount}건 (예상 2% 가산세 ${formatKRW(supplemental.form40_5.estimatedPenalty2Pct)})`,
      detail: '3만 원 초과 일반 경비에 세금계산서·카드·현금영수증이 누락되어 영수증수취명세서(별지 제40호의5) 제출 및 2% 가산세 대상이 될 수 있습니다.',
      action: { type: 'navigate', tab: 'ledger', label: '세무장부에서 증빙 보완' },
    });
  }

  // 6) Missing photo attachments or unverified OCR entries
  const missingPhoto = entries.filter((e) => !e.documentId).length;
  const unverified = entries.filter((e) => !e.isVerified).length;
  if (missingPhoto > 0 || unverified > 0) {
    items.push({
      id: 'diag_unverified_or_photo',
      severity: 'info',
      title: `증빙 보완 권장 (사진 미첨부 ${missingPhoto}건 · 미검토 ${unverified}건)`,
      detail: '국세기본법상 증빙 5년 보관 의무를 위해 영수증 사진을 첨부하고, 자동인식된 금액이 맞는지 [검토완료]로 체크해 두세요.',
      action: { type: 'navigate', tab: 'ledger', label: '세무장부 바로 보기' },
    });
  }

  // 7) Form 16 (토지등 매매차익 예정신고) reminder for real-estate dealers
  if (supplemental.form16.rows.length > 0) {
    const nextRow = supplemental.form16.rows[0];
    items.push({
      id: 'diag_form16_deadline',
      severity: 'warning',
      title: `토지등 매매차익 예정신고 대상 ${supplemental.form16.rows.length}건 (별지 제16호)`,
      detail: `부동산매매업자는 매도일이 속하는 달의 말일부터 2개월 이내 예정신고 의무가 있습니다. (예: ${nextRow.caseNumber} 기한 ${nextRow.provisionalDeadline})`,
      action: { type: 'navigate', tab: 'export', label: '별지 제16호 원본 PDF 확인' },
    });
  }

  // 8) Double-entry / external adjustment obligation status
  if (obligation.regime === 'double_entry' && !ntsForms.regimeAssessment.canSelfFileDirectly) {
    items.push({
      id: 'diag_external_adjust',
      severity: 'warning',
      title: '외부조정 대상 사업자 안내 (세무대리인 조정계산서 필수)',
      detail: `${ntsForms.regimeAssessment.industryGroupLabel} 기준 수입금액을 초과하여 세무사 외부조정이 필요합니다. [세무사 전달 패키지 ZIP]으로 원본 서식과 장부를 한 번에 전달하세요.`,
      action: { type: 'navigate', tab: 'export', label: '세무사 전달 패키지 열기' },
    });
  }

  // 9) All-clear badge if no critical/warning issues
  if (!items.some((i) => i.severity === 'critical' || i.severity === 'warning')) {
    items.unshift({
      id: 'diag_all_clear',
      severity: 'ok',
      title: '현재 장부·세무 상태가 아주 깔끔합니다!',
      detail: `대차평균 일치(차액 0원), 기장의무 [${obligation.regimeLabel}] 기준으로 국세청 원본 공식 서식 PDF가 바로 생성 가능한 상태입니다.`,
      action: { type: 'navigate', tab: 'export', label: '국세청 원본 PDF 확인' },
    });
  }

  return items;
}

interface HelpKnowledgeEntry {
  id: string;
  title: string;
  keywords: string[];
  body: string;
  bullets?: string[];
  actions?: HelpQuickAction[];
}

const KNOWLEDGE_BASE: HelpKnowledgeEntry[] = [
  {
    id: 'kb_official_pdf',
    title: '국세청 원본 공식 서식 PDF 9종 보는 법·인쇄·저장',
    keywords: ['원본', '서식', 'pdf', '인쇄', '출력', '다운로드', '안열려', '안 열려', '안보여', '안 보여', '제출', '별지'],
    body: '상단 [직접신고/세무신고] 탭을 열면 법제처·국세청 소득세법 시행규칙 원본 PDF 9종이 양식 변경 없이 화면에 바로 표시됩니다.',
    bullets: [
      '지원 9종: 별지 40호(1) 종소세 신고서, 40의6 표준재무상태표, 40의7 표준손익계산서, 40의8 분양원가명세서, 47호 소득금액조정합계표, 52호(2) 조정후총수입금액, 16호 토지등매매차익, 40의5 영수증수취, 74호 간편장부계산서',
      '별도의 한글(HWP)·아크로뱃·더존 프로그램 설치 없이 브라우저에서 바로 인쇄·저장됩니다.',
      '만약 PDF 미리보기가 하얗게 멈추면 아래 [캐시 비우고 새로고침]을 눌러 주세요.',
    ],
    actions: [
      { type: 'navigate', tab: 'export', label: '국세청 원본 PDF 열기' },
      { type: 'reload_clear_cache', label: '캐시 비우고 새로고침' },
    ],
  },
  {
    id: 'kb_acquisition_tax',
    title: '취득세·법무사·인테리어·명도비·중개수수료는 어디에 넣나요?',
    keywords: ['취득세', '등록세', '법무사', '인테리어', '수리비', '명도', '명도비', '중개', '복비', '수수료', '계정', '항목', '자본적', '비용'],
    body: '지출 항목을 선택하면 부동산 장부가 세법상 자본적지출(취득원가)과 당기 필요경비(판관비)를 자동으로 구분해 기장합니다.',
    bullets: [
      '취득원가(재고/고정자산 원가 합산): 낙찰잔금, 취득세·등록면허세, 소유권이전 법무사비, 명도비(합의금·강제집행), 자본적 수리·샷시·인테리어 공사비',
      '당기 필요경비(판관비/영업외): 대출이자(지급이자), 재산세·종부세(세금과공과), 공실 관리비, 매도 중개수수료, 단순 도배·장판·청소 등 수익적 수선비',
      '매도 완료 시 누적된 취득원가는 자동으로 매출원가(451) 및 분양원가명세서(별지 제40호의8)로 대체됩니다.',
    ],
    actions: [{ type: 'open_capture', label: '지출 기장 화면 열기' }],
  },
  {
    id: 'kb_vat_manual',
    title: '부가세(VAT)가 자동입력되지 않는 이유 & 공제 기준',
    keywords: ['부가세', '부가가치세', 'vat', '공제', '면세', '불공제', '세금계산서', '간이과세'],
    body: '경매·부동산 거래는 토지 면세·국민주택규모 면세·간이과세·비사업자 거래가 섞여 있어 부가세를 자동 계산하면 세무 오류가 나기 쉽습니다. 그래서 부가세는 반드시 사용자가 직접 확인 후 입력하도록 설계되었습니다.',
    bullets: [
      '공제 불가 대표 항목: 토지 관련 매입, 주택임대·면세주택 매매 관련 비용, 간이과세자, 비사업자 개인 거래, 적격증빙(세금계산서/카드/현금영수증) 미수취분',
      '공제 가능 대표 항목: 일반과세자·법인사업자가 상가·오피스텔·과세건물과 관련해 적격증빙을 받고 매입한 부가세액',
    ],
    actions: [{ type: 'navigate', tab: 'ledger', label: '세무장부에서 부가세 확인' }],
  },
  {
    id: 'kb_double_entry',
    title: '복식부기(매출 8천만 원) vs 간편장부 · 외부조정 기준',
    keywords: ['복식', '복식부기', '간편장부', '8천', '8000', '외부조정', '자기조정', '기장의무', '기준'],
    body: '부동산 장부는 사업자의 과세유형과 수입금액(보증금 제외)을 분석해 복식부기·간편장부 의무와 자기/외부조정 여부를 자동 판정합니다.',
    bullets: [
      '법인사업자: 매출 규모와 무관하게 무조건 복식부기 의무',
      '부동산매매업·도소매업: 일반과세·직전연도 수입금액 기준(복식부기 및 일반 8천만 원 안전기준 반영, 외부조정 6억 원 이상)',
      '부동산임대업·서비스업: 직전연도 7,500만 원 이상 복식부기, 1.5억 원 이상 외부조정',
      '임대보증금은 총수입금액(매출)에 합산하지 않고 부채(임대보증금)로 정확히 분리합니다.',
    ],
    actions: [{ type: 'navigate', tab: 'export', label: '기장의무 판정 확인' }],
  },
  {
    id: 'kb_form16_sec64',
    title: '부동산매매업 2개월 예정신고(별지 16호) 및 제64조 비교과세',
    keywords: ['16호', '예정신고', '2개월', '비교과세', '64조', '양도세', '단기매매', '매매차익'],
    body: '부동산매매업자가 주택·비사업용토지 등을 매도하면 매도일이 속한 달의 말일부터 2개월 이내에 [별지 제16호] 토지등 매매차익 예정신고를 해야 합니다.',
    bullets: [
      '예정신고 대상 물건을 매도 완료로 처리하면 [별지 제16호서식 + 부표 1] 국세청 원본 PDF가 자동 작성됩니다.',
      '5월 종합소득세 확정신고 시 일반 누진세율과 양도세율(단기 70%/60% 등) 중 큰 세액을 적용하는 소득세법 제64조 비교과세도 자동 계산됩니다.',
    ],
    actions: [{ type: 'navigate', tab: 'export', label: '별지 제16호 원본 PDF 보기' }],
  },
  {
    id: 'kb_negative_cash',
    title: '보통예금/현금이 마이너스로 나올 때 해결 방법',
    keywords: ['마이너스', '음수', '현금', '예금', '기초잔액', '대출', '자본금', '차변', '대변', '불일치'],
    body: '낙찰잔금이나 수리비를 지출 기장했는데, 그 돈을 마련한 기초 이월 예금·경락잔금대출·대표자 출자금을 아직 입력하지 않으면 보통예금이 마이너스로 표시됩니다.',
    bullets: [
      '[직접신고/세무신고] 탭 상단의 [기초잔액 · 대출금 · 전년도매출 설정]을 열어 주세요.',
      '기초 현금/보통예금, 경락잔금대출(장기차입금), 대표자 출자금을 입력하고 저장하면 표준재무상태표(별지 40의6)가 즉시 정상 잔액으로 맞춰집니다.',
    ],
    actions: [{ type: 'navigate', tab: 'export', label: '기초잔액 설정으로 이동' }],
  },
  {
    id: 'kb_bank_card_import',
    title: '은행 뱅킹 · 카드 거래내역 파일(.xlsx/.csv) 업로드 자동 기장',
    keywords: ['은행', '뱅킹', '카드', '거래내역', '엑셀', 'csv', 'xlsx', '업로드', '일괄', '자동처리', '자동기장'],
    body: '[세무 장부 원장] 상단의 [은행·카드 내역 업로드] 버튼에 은행 인터넷뱅킹이나 카드사에서 내려받은 .xlsx / .csv 파일을 올리면 수입·지출·세무항목이 자동으로 인식됩니다.',
    bullets: [
      '한국 은행·카드사 특유의 상단 계좌 요약행과 EUC-KR 한글 인코딩을 자동 처리하며, 카드 승인취소·기존 장부 중복건은 자동으로 체크 해제됩니다.',
      '취득세·법무사·대출이자·월세수입·샷시(자본적지출)·도배(수익적지출) 등이 자동 분류되며, 부가세는 실수 방지를 위해 파일에 별도 부가세 컬럼이 없으면 0원으로 유지됩니다.',
    ],
    actions: [
      { type: 'navigate', tab: 'ledger', label: '세무 장부에서 업로드 열기' },
      { type: 'navigate', tab: 'guide', label: '상세 사용 설명서 보기' },
    ],
  },
  {
    id: 'kb_mobile_pc_flow',
    title: '모바일 앱 설치 QR코드 & 영수증 빠른전송 → PC 장부 정리',
    keywords: ['모바일', '스마트폰', '핸드폰', '카메라', '사진', '빠른전송', 'pc', '컴퓨터', '앱설치', 'qr', 'qr코드', '설명서'],
    body: 'PC 화면의 [모바일 전송함], [사업자 · 설정], 또는 [사용 설명서]에 표시된 QR코드를 스마트폰 카메라로 찍으면 별도 앱스토어 없이 1초 만에 영수증 촬영 화면이 열립니다.',
    bullets: [
      '안드로이드 크롬은 [앱 설치], 아이폰 사파리는 [공유 → 홈 화면에 추가]를 누르면 홈 화면 앱처럼 바로 실행됩니다.',
      '현장에서 찍은 영수증은 [모바일 전송함]에 대기하다가, PC에서 클릭 한 번으로 OCR 자동인식 후 장부에 기장됩니다.',
    ],
    actions: [
      { type: 'navigate', tab: 'inbox', label: '빠른전송함 · QR코드 열기' },
      { type: 'navigate', tab: 'guide', label: '상세 사용 설명서 보기' },
    ],
  },
  {
    id: 'kb_case_tank_court',
    title: '경매·공매·일반매매 등록 & 탱크옥션/관할법원 자동입력',
    keywords: ['경매', '공매', '일반매매', '탱크옥션', '법원', '관할법원', '사건번호', '물건등록', '물건'],
    body: '[물건선택] 탭에서 [새 물건 등록]을 누르면 경매·공매·일반매매를 선택해 등록할 수 있습니다.',
    bullets: [
      '경매/공매 정보 사이트(탱크옥션 등)의 물건 설명 텍스트를 그대로 복사해 붙여넣으면 사건번호·소재지·감정가·입찰일이 자동 추출됩니다.',
      '물건 주소지를 입력하면 해당 지역의 관할 지방법원·지원이 자동으로 채워집니다.',
    ],
    actions: [{ type: 'navigate', tab: 'cases', label: '물건선택 화면 열기' }],
  },
  {
    id: 'kb_multi_business_privacy',
    title: '여러 사업자 관리 · Google Drive 폴더 · 다른 사람과 데이터 분리',
    keywords: ['사업자', '법인', '추가', '전환', '구글드라이브', '드라이브', '공유', '보안', '배포', '다른사람', '개인정보'],
    body: '하나의 Google 계정으로 개인사업자·법인사업자·임대사업자를 여러 개 등록해 사업자별로 완전히 분리된 장부와 Google Drive 폴더를 관리할 수 있습니다.',
    bullets: [
      '앱을 다른 사람에게 배포하더라도 각 사용자는 본인의 Google 계정으로 로그인하며, Firestore 보안 규칙에 따라 본인 데이터만 읽고 쓸 수 있어 타인과 절대 공유되지 않습니다.',
      '상단 사업자 이름 또는 [사업자] 탭에서 언제든 다른 사업자로 전환할 수 있습니다.',
    ],
    actions: [{ type: 'navigate', tab: 'settings', label: '사업자·드라이브 설정' }],
  },
  {
    id: 'kb_ocr_camera_error',
    title: 'OCR 자동인식이 틀리거나 사진 업로드가 안 될 때',
    keywords: ['ocr', '자동인식', '인식', '틀려', '오류', '카메라', '업로드', '사진안됨', '흐림'],
    body: '영수증 인쇄 상태나 빛 반사에 따라 OCR 숫자가 일부 다르게 읽힐 수 있으며, 저장 전 화면에서 바로 수정할 수 있습니다.',
    bullets: [
      '글자가 선명하고 어두운 배경 위에 영수증을 반듯하게 펴서 촬영하면 인식률이 크게 올라갑니다.',
      '카메라가 열리지 않으면 브라우저 주소창 왼쪽 자물쇠 아이콘에서 [카메라 권한 허용]을 확인해 주세요.',
      '인식 결과와 상관없이 금액·거래처·날짜를 직접 고쳐서 저장하면 100% 정확하게 장부에 반영됩니다.',
    ],
    actions: [{ type: 'open_capture', label: '수입·지출 입력/촬영 열기' }],
  },
  {
    id: 'kb_no_extra_program',
    title: '구동에 별도 프로그램(한글·엑셀·더존)이 필요한가요?',
    keywords: ['프로그램', '설치', '한글', 'hwp', '더존', '엑셀', '아크로뱃', '구동', '필요'],
    body: '아니요! 별도로 설치해야 할 프로그램은 전혀 없습니다. 크롬·엣지·사파리 등 기본 웹 브라우저만으로 장부 기장부터 국세청 원본 PDF 생성·인쇄까지 전부 실행됩니다.',
    bullets: [
      'PC·모바일 어디서나 https://auction-ledger.cloud.run 접속만으로 바로 작동합니다.',
      '국세청 원본 PDF는 브라우저 안에서 바로 열리고 인쇄되므로 한글(HWP)이나 어도비 아크로뱃이 필요 없습니다.',
    ],
  },
  {
    id: 'kb_evidence_penalty',
    title: '3만 원 초과 영수증 미수취(2% 가산세) 경고 해결법',
    keywords: ['3만원', '3만', '가산세', '2%', '적격증빙', '영수증', '40의5', '간이영수증', '계좌이체'],
    body: '건당 3만 원을 초과하는 사업 경비를 세금계산서·계산서·신용카드·현금영수증 없이 지급하면 2% 증빙불비가산세 대상이 될 수 있습니다.',
    bullets: [
      '단, 법원 경매/공매 대금, 부동산 취득가액(매매계약서), 금융·보험 이자, 국가·지자체 취득세/재산세, 주택임대료, 송금명세서 제출분은 [별지 제40호의5] 명세서 제출 제외대상으로 자동 분류되어 가산세가 면제됩니다.',
      '일반 인테리어·철거·중개수수료 등은 반드시 세금계산서나 사업자 지출증빙 현금영수증을 수취해 증빙유형을 변경해 주세요.',
    ],
    actions: [{ type: 'navigate', tab: 'ledger', label: '세무장부에서 증빙유형 확인' }],
  },
  {
    id: 'kb_cache_refresh',
    title: '화면이 옛날 버전으로 보이거나 버튼이 반응하지 않을 때',
    keywords: ['옛날', '업데이트', '캐시', '새로고침', '안돼', '안 돼', '먹통', '멈춤', '버그', '에러', '오류'],
    body: '앱이 새로 업데이트된 직후 브라우저에 이전 버전 캐시가 남아 있으면 구버전 화면이 보이거나 파일 로딩 오류가 날 수 있습니다.',
    bullets: [
      '아래 [캐시 비우고 새로고침] 버튼을 누르면 저장된 데이터 손실 없이 앱 화면만 최신 버전으로 즉시 복구됩니다.',
      '새로고침 후에도 문제가 남으면 [오류 119] 탭에서 [오류 리포트 복사]로 증상을 전달해 주세요.',
    ],
    actions: [
      { type: 'reload_clear_cache', label: '캐시 비우고 새로고침' },
      { type: 'copy_report', label: '오류 리포트 복사' },
    ],
  },
  {
    id: 'kb_holding_acquisition_tax',
    title: '보유부동산에 따른 취득세 · 재산세 · 종부세 계산 및 알림',
    keywords: ['재산세', '종부세', '종합부동산세', '취득세 계산', '공시가격', '공정시장가액비율', '합산배제', '알림', '캘린더', '보유세', '6월 1일'],
    body: '[보유세 · 취득세] 탭에서 현재 보유 중인 부동산을 자동 연동해 2026년 지방세법·종부세법 기준 취득세·재산세·종부세와 연간 납부 알림을 한눈에 확인할 수 있습니다.',
    bullets: [
      '취득세: 보유 주택 수·조정대상지역·법인 여부·85㎡ 초과 여부에 따라 1~3%, 8%, 12%, 상가·토지 4.6%와 60일 신고 기한을 자동 계산합니다.',
      '재산세: 6월 1일 과세기준일, 1세대 1주택 공정비율(43~45%)·일반 60%·건축물/토지 70%를 반영해 7월·9월 분납액을 산출합니다.',
      '종부세: 개인 9억(1주택 12억)·법인 0원 공제, 합산배제 체크, 1주택 연령·보유 공제(최대 80%), 농특세 20%와 12월 15일 납부 알림을 제공합니다.',
      '[캘린더(.ics) 알림 일괄 등록]을 누르면 구글·애플 캘린더에 7일 전 / 1일 전 알림이 바로 들어갑니다.',
    ],
    actions: [{ type: 'navigate', tab: 'property_tax', label: '보유세·취득세 계산 & 알림 열기' }],
  },
];

/** 3. Contextual quick questions tailored to whichever screen the user is currently viewing */
export function getContextualQuickPrompts(activeTab: HelpNavTarget): string[] {
  switch (activeTab) {
    case 'cases':
      return [
        '보유부동산에 따른 취득세·재산세·종부세 계산 및 알림 방법',
        '경매·공매·일반매매 등록 및 탱크옥션 자동입력 방법',
        '취득세·법무사·인테리어 비용은 어디에 넣나요?',
        '화면이 멈추거나 오류가 날 때 해결 방법',
      ];
    case 'property_tax':
      return [
        '보유부동산에 따른 취득세·재산세·종부세 계산 및 알림 방법',
        '취득세·법무사·인테리어·명도비는 어느 항목으로 기장하나요?',
        '부동산매매업 2개월 예정신고(별지 16호) 안내',
        '복식부기(8천만 원)·간편장부·외부조정 기준',
      ];
    case 'inbox':
      return [
        '모바일에서 사진만 찍고 PC에서 정리하는 법',
        'OCR 자동인식이 틀리거나 카메라가 안 열릴 때',
        '취득세·법무사·명도비는 어느 항목으로 기장하나요?',
        '부가세(VAT)가 자동입력되지 않는 이유',
      ];
    case 'ledger':
      return [
        '3만 원 초과 영수증 미수취(2% 가산세) 해결법',
        '부가세(VAT)가 자동입력되지 않는 이유',
        '취득세·법무사·인테리어·이자비용 계정과목 기준',
        '보통예금이 마이너스로 나올 때 해결 방법',
      ];
    case 'export':
      return [
        '국세청 원본 공식 서식 PDF가 안 열리거나 인쇄가 안 될 때',
        '보통예금이 마이너스로 나올 때 해결 방법',
        '복식부기(8천만 원)·간편장부·외부조정 기준',
        '부동산매매업 2개월 예정신고(별지 16호) 안내',
      ];
    case 'settings':
      return [
        '여러 사업자 추가·전환 및 Google Drive 연동 방법',
        '다른 사람에게 배포해도 내 데이터는 공유되지 않나요?',
        '구동에 별도 프로그램이 필요한가요?',
        '화면이 옛날 버전으로 보이거나 오류가 날 때',
      ];
    case 'guide':
      return [
        '은행·카드 거래내역 파일 업로드 자동 기장 방법',
        '모바일 앱 설치 QR코드 및 영수증 빠른전송 방법',
        '매출 8천만원 이상 복식부기 기준 및 원본 PDF 출력',
        '취득세·재산세·종부세 계산 근거 및 공동명의 지분율',
      ];
  }
}

/** 4. Instant offline/zero-cost Korean Q&A matcher */
export function answerHelpQuestion(rawQuery: string, recentErrors: RecordedAppError[] = []): HelpAnswerResult {
  const q = rawQuery.trim().toLowerCase();
  if (!q) {
    return {
      id: 'kb_welcome',
      title: '무엇을 도와드릴까요?',
      body: '궁금한 내용을 편하게 입력하시거나, 아래 추천 질문을 눌러 바로 해결 방법을 확인해 보세요.',
      bullets: [
        '오류 해결: "PDF가 안 열려요", "인쇄가 안 돼요", "로그인 오류"',
        '세무·장부: "취득세 항목", "보통예금 마이너스", "부가세 공제", "복식부기 8천만원"',
      ],
    };
  }

  // If user specifically asks about a recent error and we have one recorded, diagnose it directly!
  if (
    recentErrors.length > 0 &&
    (q.includes('방금') || q.includes('최근 오류') || q.includes('에러 원인') || q === '오류')
  ) {
    const diag = diagnoseAppError(recentErrors[0]);
    return {
      id: `diag_${recentErrors[0].id}`,
      title: `최근 감지 오류 진단: ${diag.title}`,
      body: `${diag.cause}\n(감지된 메시지: ${recentErrors[0].message})`,
      bullets: diag.steps,
      actions: diag.actions,
    };
  }

  // Score every KB item by keyword hits + phrase overlap
  const tokens = q.split(/[\s,?!.·/()]+/).filter((t) => t.length >= 2);
  let best: HelpKnowledgeEntry | null = null;
  let bestScore = 0;

  for (const item of KNOWLEDGE_BASE) {
    let score = 0;
    const titleLower = item.title.toLowerCase();
    for (const kw of item.keywords) {
      if (q.includes(kw)) score += kw.length >= 3 ? 4 : 2.5;
    }
    for (const tok of tokens) {
      if (titleLower.includes(tok)) score += 3;
      if (item.body.toLowerCase().includes(tok)) score += 1;
    }
    if (score > bestScore) {
      bestScore = score;
      best = item;
    }
  }

  if (best && bestScore >= 2.5) {
    return {
      id: best.id,
      title: best.title,
      body: best.body,
      bullets: best.bullets,
      actions: best.actions,
    };
  }

  // Fallback: helpful guidance + cache reset + error report copy
  return {
    id: 'kb_fallback',
    title: '정확한 일치 항목을 찾지 못했습니다',
    body: '질문을 조금 더 짧은 키워드(예: "PDF 인쇄", "취득세", "부가세", "마이너스", "복식부기", "구글 드라이브", "오류")로 입력해 보시거나, 상단 [장부·세무 점검] / [오류 119] 탭을 확인해 주세요.',
    bullets: [
      '화면 오류나 로딩 문제가 있다면 [캐시 비우고 새로고침]으로 대부분 즉시 해결됩니다.',
      '직접 해결이 안 되는 버그는 [오류 리포트 복사]를 눌러 전달해 주세요.',
    ],
    actions: [
      { type: 'reload_clear_cache', label: '캐시 비우고 새로고침' },
      { type: 'copy_report', label: '오류 리포트 복사' },
    ],
  };
}
