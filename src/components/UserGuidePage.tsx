import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Bot,
  Building2,
  Camera,
  CheckCircle2,
  CreditCard,
  FileCheck2,
  FileSpreadsheet,
  FolderKanban,
  HelpCircle,
  Landmark,
  Play,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { MobileQrInstallCard } from './MobileQrInstallCard';

export type GuideJumpTab = 'cases' | 'inbox' | 'ledger' | 'property_tax' | 'export' | 'settings';

interface UserGuidePageProps {
  /** standalone=true when opened at /guide before login */
  standalone?: boolean;
  onBackToApp?: () => void;
  onStartDemo?: () => void;
  onJumpTab?: (tab: GuideJumpTab) => void;
}

const STEP_CARDS: Array<{
  step: string;
  title: string;
  summary: string;
  bullets: string[];
  tab: GuideJumpTab;
  tabLabel: string;
}> = [
  {
    step: 'STEP 1',
    title: 'Google 로그인 & 사업자 등록 (1인 다사업자 지원)',
    summary: '하나의 Google 계정으로 개인사업자(일반·간이·면세), 임대사업자, 법인사업자를 여러 개 등록해 완전히 분리 관리합니다.',
    bullets: [
      '최초 로그인 시 상호·대표자 성명·사업자등록번호·과세유형을 입력하면 모든 국세청 원본 PDF에 자동 반영됩니다.',
      '사업자별 전용 Google Drive 폴더(/부동산장부_아카이브/사업자명)가 독립 생성되며, 타인과 데이터는 절대 공유되지 않습니다.',
    ],
    tab: 'settings',
    tabLabel: '사업자 설정 열기',
  },
  {
    step: 'STEP 2',
    title: '보유 물건 등록 (경매 · 공매 · 일반매매 · 임대)',
    summary: '사건번호·소재지·취득가액·잔금일 등을 등록해 물건별 원가와 수익을 정확히 추적합니다.',
    bullets: [
      '탱크옥션 등 경매 정보 텍스트를 그대로 붙여넣으면 사건번호·소재지·감정가·입찰일이 자동 추출됩니다.',
      '물건 주소지를 입력하면 관할 법원이 자동으로 채워지며, 공시가격과 공동명의 지분율(%)까지 함께 관리할 수 있습니다.',
    ],
    tab: 'cases',
    tabLabel: '물건 선택 열기',
  },
  {
    step: 'STEP 3',
    title: '모바일 QR 영수증 촬영 & 은행·카드 파일 자동 기장',
    summary: '현장 영수증은 스마트폰으로 찍어 보내고, 통장·카드 거래내역은 엑셀/CSV 파일로 올려 한 번에 자동 분류합니다.',
    bullets: [
      '모바일 [빠른전송]에서 영수증 사진만 찍어 두면 PC에서 클릭 한 번으로 자동인식(OCR) 후 장부에 반영됩니다.',
      '세무장부 탭의 [은행·카드 내역 일괄 불러오기]로 은행 거래내역·카드 이용내역(.xlsx/.csv)을 올리면 수입·지출·세무 항목이 자동 분류되고 중복 거래도 자동 걸러냅니다.',
    ],
    tab: 'ledger',
    tabLabel: '세무 장부 열기',
  },
  {
    step: 'STEP 4',
    title: '보유부동산 취득세 · 재산세 · 종부세 계산 & 알림',
    summary: '보유(미매도) 부동산을 자동 연동해 2026년 지방세법·종부세법 기준 세액과 납부 마감일을 자동 계산합니다.',
    bullets: [
      '공동명의(예: 부부 50:50) 지분율에 따른 재산세 안분과 종부세 인별 공제(각 9억)까지 즉시 반영됩니다.',
      '취득세 60일 기한, 6월 1일 과세기준일, 7·9월 재산세, 9월 합산배제, 12월 종부세를 구글·애플 캘린더(.ics)로 1클릭 등록하세요.',
    ],
    tab: 'property_tax',
    tabLabel: '보유세·취득세 열기',
  },
  {
    step: 'STEP 5',
    title: '국세청 원본 공식 서식 PDF 9종 즉시 확인 · 인쇄 · 저장',
    summary: '법제처·국세청 소득세법 시행규칙 원본 PDF 9종을 양식 변경 없이 그대로 화면에 띄우고 장부 금액을 자동 기입합니다.',
    bullets: [
      '별지 제40호(1) 종소세 신고서, 40의6 표준재무상태표, 40의7 표준손익계산서, 40의8 분양원가명세서, 47호 소득금액조정합계표, 52호(2) 조정후총수입금액, 16호 토지등매매차익, 40의5 영수증수취, 74호 간편장부계산서 전체 지원.',
      '한글(HWP)·더존·아크로뱃 등 별도 프로그램 없이 브라우저에서 바로 인쇄·저장하거나 세무사 전달용 ZIP 패키지로 묶어 보낼 수 있습니다.',
    ],
    tab: 'export',
    tabLabel: '국세청 원본 PDF 열기',
  },
];

const ACCURACY_RULES = [
  {
    title: '1. 부가세(VAT)는 반드시 영수증 확인 후 직접 입력',
    desc: '토지·국민주택규모 주택·주택임대는 부가세 면세 대상입니다. 잘못 자동 계산하면 부가세 과다 공제로 가산세가 나올 수 있어, 부가세란은 의도적으로 자동 입력하지 않고 실제 세금계산서·카드전표의 부가세만 입력하도록 설계했습니다.',
  },
  {
    title: '2. 취득원가(자본적지출) vs 당기 필요경비 구분',
    desc: '낙찰잔금·취득세·법무사 등기비·명도비·샷시/구조변경 인테리어는 [취득원가(재고/고정자산)]로 누적되었다가 매도 시 매출원가로 반영됩니다. 반면 대출이자·재산세·관리비·청소·도배는 해당 연도 [필요경비]로 바로 공제됩니다.',
  },
  {
    title: '3. 보통예금이 마이너스라면? 기초잔액·대출금 입력!',
    desc: '경락잔금 지출만 입력하고 자금 출처를 안 넣으면 재무상태표의 보통예금이 마이너스로 보입니다. [직접 세무신고 > 기초잔액·대출금 설정]에 보유 현금·경락잔금대출·대표자 출자금을 입력하면 대차대조표가 완벽히 맞춰집니다.',
  },
  {
    title: '4. 3만 원 초과 적격증빙 & 임대보증금 매출 제외',
    desc: '건당 3만 원 초과 일반 경비는 세금계산서·카드·현금영수증이 없으면 2% 가산세 경고(별지 제40호의5)가 자동 표시됩니다. 임대보증금은 매출이 아닌 부채로 자동 분리되어 복식부기 기준 매출에 잘못 합산되지 않습니다.',
  },
];

const FAQ_ITEMS = [
  {
    q: 'PC에 한글(HWP), 엑셀, 더존 같은 프로그램을 따로 깔아야 하나요?',
    a: '아니요! 크롬·엣지·사파리 등 기본 웹 브라우저만 있으면 장부 기장, 은행·카드 파일 자동처리, 국세청 원본 PDF 9종 생성·인쇄까지 전부 브라우저 안에서 바로 실행됩니다.',
  },
  {
    q: '은행 거래내역·카드 파일은 어떤 형식을 지원하나요? 개인정보는 안전한가요?',
    a: 'KB국민·신한·우리·하나·농협·기업·카카오뱅크·토스뱅크 및 주요 카드사에서 내려받는 엑셀(.xlsx)과 CSV(UTF-8 · EUC-KR 한글 인코딩) 파일을 모두 지원합니다. 파일 분석은 100% 내 브라우저 안에서만 처리되어 외부 서버로 원본 파일이 전송되지 않습니다.',
  },
  {
    q: '다른 사람도 이 앱을 쓰면 내 장부나 물건 정보가 보이나요?',
    a: '절대 보이지 않습니다. 모든 데이터는 Google 로그인 계정(UID) 단위로 Firestore 보안 규칙에 의해 완전히 격리되며, Google Drive 역시 내 계정의 전용 폴더(/부동산장부_아카이브)에만 저장됩니다.',
  },
  {
    q: '사용 중 오류가 나거나 장부가 이상할 때는 어떻게 하나요?',
    a: '모든 화면 우측 하단의 분홍색 [도움봇] 버튼을 누르세요. [장부 점검] 탭에서 세무 오류를 자동 진단해 주고, [오류 119] 탭에서 원클릭 캐시 복구와 개인정보가 제외된 오류 리포트 복사가 가능합니다.',
  },
];

export const UserGuidePage: React.FC<UserGuidePageProps> = ({
  standalone = false,
  onBackToApp,
  onStartDemo,
  onJumpTab,
}) => {
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);

  const jumpOrStart = (tab: GuideJumpTab) => {
    if (onJumpTab) {
      onJumpTab(tab);
    } else if (onStartDemo) {
      onStartDemo();
    }
  };

  return (
    <div
      style={{
        maxWidth: 980,
        margin: '0 auto',
        padding: standalone ? '20px 16px 64px' : '0 0 36px',
        display: 'flex',
        flexDirection: 'column',
        gap: 20,
      }}
    >
      {/* Standalone Public Header (when opened at /guide) */}
      {standalone && (
        <header
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 12,
            paddingBottom: 12,
            borderBottom: '1px solid var(--border-hairline)',
          }}
        >
          <button
            type="button"
            onClick={onBackToApp}
            aria-label="부동산 장부 홈으로 이동"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              background: 'transparent',
              border: 'none',
              padding: 0,
              textAlign: 'left',
              cursor: onBackToApp ? 'pointer' : 'default',
            }}
          >
            <img
              src="/icons/icon-192.png"
              alt="부동산 장부"
              style={{ width: 38, height: 38, borderRadius: 10 }}
            />
            <div>
              <div style={{ fontWeight: 800, fontSize: 18, color: 'var(--text-primary)' }}>
                부동산 장부 · 공식 사용 설명서
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                누구나 쉽고 정확하게 쓰는 부동산 사업자 셀프 세무기장 가이드
              </div>
            </div>
          </button>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {onBackToApp && (
              <button type="button" className="btn btn-secondary btn-sm" onClick={onBackToApp}>
                <ArrowLeft size={14} />
                앱 메인으로
              </button>
            )}
            {onStartDemo && (
              <button type="button" className="btn btn-primary btn-sm" onClick={onStartDemo}>
                <Play size={14} />
                가상 데이터로 체험하기
              </button>
            )}
          </div>
        </header>
      )}

      {/* Hero Intro Card */}
      <section
        className="card"
        style={{
          background: 'linear-gradient(135deg, #FDF4FF 0%, #FFFFFF 55%, #ECFEFF 100%)',
          border: '1.5px solid #F0ABFC',
          padding: '24px 22px',
        }}
      >
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
          <span className="tag tag-primary">
            <BookOpen size={12} /> 초보자도 5분 만에 시작
          </span>
          <span className="tag tag-cyan">
            <Sparkles size={12} /> 2026 국세청 원본 서식 9종 · 지방세법 완벽 반영
          </span>
          <span className="tag tag-green">
            <ShieldCheck size={12} /> 세무 기장료 절감 · 별도 프로그램 설치 불필요
          </span>
        </div>
        <h1 style={{ margin: '0 0 10px', fontSize: 26, fontWeight: 800, lineHeight: 1.3 }}>
          누구나 쉽고 정확하게 쓰는 <span style={{ color: '#A21CAF' }}>부동산 장부</span> 완전 가이드
        </h1>
        <p style={{ margin: '0 0 16px', fontSize: 14.5, color: '#374151', lineHeight: 1.65 }}>
          부동산 매매·임대·법인·경공매 사업자가 <strong>현장 영수증 촬영 → 은행·카드 파일 자동 기장 → 보유세(취득세·재산세·종부세) 관리 → 국세청 원본 신고서 PDF 출력</strong>까지 실수 없이 끝낼 수 있도록 핵심 순서와 주의사항을 한눈에 정리했습니다.
        </p>

        {/* Quick Section Anchor Chips */}
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <a href="#guide-steps" className="chip-btn" style={{ height: 30, fontSize: 12, padding: '0 11px' }}>
            1. 5단계 사용 순서
          </a>
          <a href="#guide-rules" className="chip-btn" style={{ height: 30, fontSize: 12, padding: '0 11px' }}>
            2. 정확한 세무 기장 4원칙
          </a>
          <a href="#guide-bank-card" className="chip-btn" style={{ height: 30, fontSize: 12, padding: '0 11px' }}>
            3. 은행·카드 파일 자동처리
          </a>
          <a href="#guide-menus" className="chip-btn" style={{ height: 30, fontSize: 12, padding: '0 11px' }}>
            4. 메뉴별 기능 안내
          </a>
          <a href="#guide-qr" className="chip-btn" style={{ height: 30, fontSize: 12, padding: '0 11px' }}>
            5. 모바일 영수증 QR 설치
          </a>
          <a href="#guide-faq" className="chip-btn" style={{ height: 30, fontSize: 12, padding: '0 11px' }}>
            6. 자주 묻는 질문
          </a>
        </div>
      </section>

      {/* Section 1: 5-Step Quick Start Flow */}
      <section id="guide-steps" className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">1. 처음 시작하는 5단계 순서 (따라 하기)</h2>
            <p className="card-subtitle">
              아래 5단계 순서대로만 진행하시면 세무 경험이 없어도 정확하게 장부와 국세청 신고서를 완성할 수 있습니다.
            </p>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {STEP_CARDS.map((item) => (
            <article
              key={item.step}
              style={{
                border: '1px solid var(--border-hairline)',
                borderRadius: 14,
                padding: '15px 16px',
                background: '#FFFFFF',
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: 8,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <span className="tag tag-primary" style={{ fontWeight: 800 }}>
                    {item.step}
                  </span>
                  <strong style={{ fontSize: 15.5 }}>{item.title}</strong>
                </div>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  style={{ height: 30, fontSize: 12 }}
                  onClick={() => jumpOrStart(item.tab)}
                >
                  {item.tabLabel}
                  <ArrowRight size={13} />
                </button>
              </div>
              <p style={{ margin: 0, fontSize: 13.5, color: 'var(--text-secondary)', lineHeight: 1.55 }}>
                {item.summary}
              </p>
              <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13, color: '#374151', lineHeight: 1.6 }}>
                {item.bullets.map((b, i) => (
                  <li key={i}>{b}</li>
                ))}
              </ul>
            </article>
          ))}
        </div>
      </section>

      {/* Section 2: 4 Golden Accuracy Rules */}
      <section id="guide-rules" className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <AlertTriangle size={18} style={{ color: '#D97706' }} />
              <span>2. 정확하게 쓰기 위한 핵심 세무 4원칙</span>
            </h2>
            <p className="card-subtitle">
              세무 신고에서 가장 흔히 발생하는 4가지 실수를 막아 드립니다.
            </p>
          </div>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
            gap: 12,
          }}
        >
          {ACCURACY_RULES.map((rule) => (
            <div
              key={rule.title}
              style={{
                border: '1px solid #FDE68A',
                background: '#FFFBEB',
                borderRadius: 12,
                padding: 14,
              }}
            >
              <div style={{ fontWeight: 800, fontSize: 14, color: '#92400E', marginBottom: 6 }}>
                {rule.title}
              </div>
              <p style={{ margin: 0, fontSize: 13, color: '#78350F', lineHeight: 1.6 }}>
                {rule.desc}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Section 3: Bank & Card File Auto-Import Guide */}
      <section id="guide-bank-card" className="card">
        <div className="card-header" style={{ flexWrap: 'wrap', gap: 8 }}>
          <div>
            <h2 className="card-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <CreditCard size={18} style={{ color: 'var(--primary)' }} />
              <span>3. 은행 거래내역 · 카드 이용내역 파일 자동 기장 방법</span>
            </h2>
            <p className="card-subtitle">
              일일이 손으로 입력하지 않고, 은행·카드사 홈페이지에서 받은 엑셀(.xlsx)·CSV 파일을 올려 한 번에 장부로 변환합니다.
            </p>
          </div>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => jumpOrStart('ledger')}
          >
            장부에서 파일 올리기
            <ArrowRight size={14} />
          </button>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
            gap: 12,
          }}
        >
          {[
            {
              no: '① 파일 내려받기',
              body: '은행 인터넷뱅킹(거래내역조회) 또는 카드사 홈페이지(이용내역조회)에서 엑셀(.xlsx) 또는 CSV(.csv) 파일을 저장합니다.',
            },
            {
              no: '② 장부 탭에 업로드',
              body: '[세무 장부 원장] 상단의 [은행·카드 내역 불러오기] 버튼을 눌러 파일을 선택합니다. 한글 인코딩(UTF-8/EUC-KR)과 상단 요약줄을 자동 건너뜁니다.',
            },
            {
              no: '③ 자동 분류 & 중복 제거',
              body: '입금·출금·가맹점명을 분석해 취득세·법무사·인테리어·이자·관리비·임대료 등을 자동 분류하고, 이미 입력된 중복 거래와 카드 취소건은 자동 체크 해제됩니다.',
            },
            {
              no: '④ 검토 후 일괄 반영',
              body: '연결할 물건과 항목을 한눈에 검토한 뒤 [선택 내역 일괄 장부 반영]을 누르면 즉시 재무제표와 국세청 원본 PDF까지 자동 갱신됩니다.',
            },
          ].map((box) => (
            <div
              key={box.no}
              style={{
                border: '1px solid var(--border-hairline)',
                borderRadius: 12,
                padding: 14,
                background: '#FAFAFA',
              }}
            >
              <div style={{ fontWeight: 800, fontSize: 13.5, color: '#701A75', marginBottom: 6 }}>
                {box.no}
              </div>
              <p style={{ margin: 0, fontSize: 12.5, color: 'var(--text-secondary)', lineHeight: 1.6 }}>
                {box.body}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Section 4: Menu-by-Menu Map */}
      <section id="guide-menus" className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">4. 화면 메뉴별 상세 기능 한눈에 보기</h2>
            <p className="card-subtitle">어떤 메뉴에서 무슨 작업을 하는지 정리했습니다.</p>
          </div>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(270px, 1fr))',
            gap: 12,
          }}
        >
          {[
            {
              icon: <FolderKanban size={17} color="#A21CAF" />,
              name: '물건 선택 (메인)',
              desc: '보유·매도 물건 목록, 경매/공매/일반매매 등록, 탱크옥션 텍스트 자동파싱, 관할법원 자동입력, 물건별 손익과 다가오는 세금 알림 확인.',
              tab: 'cases' as GuideJumpTab,
            },
            {
              icon: <Camera size={17} color="#0E7490" />,
              name: '모바일 전송함 (빠른전송)',
              desc: '현장에서 스마트폰 카메라로 영수증·계약서 사진만 빠르게 전송하고, PC에서 한꺼번에 OCR 자동인식 후 장부로 확정하는 전용 보관함.',
              tab: 'inbox' as GuideJumpTab,
            },
            {
              icon: <FileSpreadsheet size={17} color="#15803D" />,
              name: '세무 장부 원장',
              desc: '전체 수입·지출 내역 조회, 은행·카드 거래내역(.xlsx/.csv) 일괄 자동처리, 적격증빙 경고(2% 가산세) 필터링 및 검토완료 체크.',
              tab: 'ledger' as GuideJumpTab,
            },
            {
              icon: <Landmark size={17} color="#B45309" />,
              name: '보유세 · 취득세',
              desc: '보유 주택 수·공동명의 지분율(%) 연동 취득세·재산세(7/9월)·종부세(12월) 계산, 국토부 공시가격 바로가기, 캘린더(.ics) 알림 일괄 등록.',
              tab: 'property_tax' as GuideJumpTab,
            },
            {
              icon: <FileCheck2 size={17} color="#7C3AED" />,
              name: '직접 세무신고 (국세청 원본 PDF)',
              desc: '국세청·법제처 원본 공식 서식 PDF 9종 실시간 화면 미리보기·인쇄·저장, 홈택스 항목 원클릭 복사, 세무사 전달용 일괄 ZIP 생성.',
              tab: 'export' as GuideJumpTab,
            },
            {
              icon: <Bot size={17} color="#DB2777" />,
              name: '우측 하단 도움봇 (오류 119)',
              desc: '에러 발생 시 원인·해결 단계 자동 진단, 실시간 장부 건강검진, 세무/사용법 질문 답변, 원클릭 캐시 복구 및 비식별 오류 리포트 복사.',
              tab: 'settings' as GuideJumpTab,
            },
          ].map((m) => (
            <div
              key={m.name}
              style={{
                border: '1px solid var(--border-hairline)',
                borderRadius: 12,
                padding: 14,
                background: '#FFFFFF',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                gap: 8,
              }}
            >
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontWeight: 800, fontSize: 14, marginBottom: 6 }}>
                  {m.icon}
                  <span>{m.name}</span>
                </div>
                <p style={{ margin: 0, fontSize: 12.5, color: 'var(--text-secondary)', lineHeight: 1.55 }}>
                  {m.desc}
                </p>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                style={{ alignSelf: 'flex-start', padding: '0 8px', height: 28, fontSize: 12, color: '#A21CAF' }}
                onClick={() => jumpOrStart(m.tab)}
              >
                바로 이동 <ArrowRight size={12} />
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* Section 5: Mobile Receipt Quick-Send & PWA Install QR */}
      <section id="guide-qr">
        <MobileQrInstallCard defaultMode="receipt_inbox" />
      </section>

      {/* Section 6: FAQ Accordion */}
      <section id="guide-faq" className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <HelpCircle size={18} style={{ color: 'var(--primary)' }} />
              <span>6. 자주 묻는 질문 (FAQ)</span>
            </h2>
          </div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {FAQ_ITEMS.map((item, idx) => {
            const isOpen = openFaqIdx === idx;
            return (
              <div
                key={item.q}
                style={{
                  border: '1px solid var(--border-hairline)',
                  borderRadius: 12,
                  overflow: 'hidden',
                  background: '#FFFFFF',
                }}
              >
                <button
                  type="button"
                  onClick={() => setOpenFaqIdx(isOpen ? null : idx)}
                  style={{
                    width: '100%',
                    textAlign: 'left',
                    padding: '12px 14px',
                    border: 'none',
                    background: isOpen ? '#FDF4FF' : '#FFFFFF',
                    fontWeight: 700,
                    fontSize: 13.5,
                    color: '#171717',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                  }}
                >
                  <span>Q. {item.q}</span>
                  <span style={{ color: '#A21CAF', fontSize: 12 }}>{isOpen ? '접기' : '보기'}</span>
                </button>
                {isOpen && (
                  <div
                    style={{
                      padding: '10px 14px 14px',
                      fontSize: 13,
                      color: 'var(--text-secondary)',
                      lineHeight: 1.65,
                      borderTop: '1px solid #F3E8FF',
                    }}
                  >
                    <CheckCircle2
                      size={14}
                      style={{ color: '#16A34A', verticalAlign: '-2px', marginRight: 6 }}
                    />
                    {item.a}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Free-Release Disclaimer & Privacy Summary */}
      <section
        className="card"
        style={{
          background: '#FFFBEB',
          border: '1px solid #FDE68A',
          padding: '16px 18px',
        }}
      >
        <h3 style={{ margin: '0 0 8px', fontSize: 14.5, color: '#92400E' }}>
          ⚖️ 이용 전 꼭 확인하세요 (무료 배포 버전 면책 · 개인정보 안내)
        </h3>
        <ul
          style={{
            margin: 0,
            paddingLeft: 18,
            fontSize: 12.5,
            color: '#78350F',
            lineHeight: 1.7,
          }}
        >
          <li>
            <strong>자가 기장 보조 도구:</strong> 본 서비스는 세무사법에 따른 세무대리가 아니며, 자동 분류·OCR·세액 계산·국세청 서식 PDF는 최종 검수 후 납세자 본인이 홈택스·위택스에 직접 신고·납부해야 합니다.
          </li>
          <li>
            <strong>영수증 이미지 비저장 원칙:</strong> 영수증·고지서 이미지는 이 사이트 서버/DB에 저장되지 않고 브라우저에서 OCR 읽기만 수행한 뒤, 로그인한 이용자 본인의 Google Drive 전용 폴더(<code>/부동산장부_아카이브</code>)에만 보관됩니다.
          </li>
          <li>
            <strong>법정 5년 증빙 보관 &amp; 백업:</strong> 적격증빙 원본의 5년 보관 의무와 정기 엑셀/PDF 백업 책임은 이용자 본인에게 있습니다.
          </li>
        </ul>
      </section>

      {/* Bottom CTA */}
      {standalone && (
        <div
          className="card"
          style={{
            textAlign: 'center',
            padding: 24,
            background: '#FAFAFA',
          }}
        >
          <Building2 size={26} style={{ color: '#A21CAF', marginBottom: 8 }} />
          <h3 style={{ margin: '0 0 6px', fontSize: 18 }}>
            지금 바로 가상 데이터로 직접 눌러보며 익혀보세요
          </h3>
          <p style={{ margin: '0 0 16px', fontSize: 13.5, color: 'var(--text-secondary)' }}>
            로그인 없이도 가상 부동산 사업자 데이터로 장부·은행파일 업로드·보유세·국세청 원본 PDF를 전부 체험할 수 있습니다.
          </p>
          <div style={{ display: 'flex', justifyContent: 'center', gap: 10, flexWrap: 'wrap' }}>
            {onStartDemo && (
              <button type="button" className="btn btn-primary" onClick={onStartDemo}>
                <Play size={16} />
                로그인 없이 가상 체험 시작
              </button>
            )}
            {onBackToApp && (
              <button type="button" className="btn btn-secondary" onClick={onBackToApp}>
                <ArrowLeft size={16} />
                부동산 장부 메인으로
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
