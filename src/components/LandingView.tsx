import React from 'react';
import {
  BookOpen,
  BookOpenCheck,
  Building2,
  Camera,
  CheckCircle2,
  FileSpreadsheet,
  Play,
  Scale,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { GoogleAuthButton } from './GoogleAuthButton';
import type { LegalTab } from './LegalModal';

interface LandingViewProps {
  onSignIn: () => void;
  onStartDemo: () => void;
  onOpenLegal: (tab: LegalTab) => void;
  onOpenGuide?: () => void;
}

export const LandingView: React.FC<LandingViewProps> = ({
  onSignIn,
  onStartDemo,
  onOpenLegal,
  onOpenGuide,
}) => {
  return (
    <div className="landing-shell">
      {/* Top Navigation Bar */}
      <header className="landing-header">
        <button
          type="button"
          className="landing-brand"
          style={{
            background: 'transparent',
            border: 'none',
            padding: 0,
            textAlign: 'left',
            cursor: 'pointer',
          }}
          aria-label="부동산 장부 홈으로 이동"
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
        >
          <img
            src="/icons/icon-192.png"
            alt="부동산 장부 앱 아이콘"
            className="landing-app-icon"
          />
          <div>
            <div className="brand-title" style={{ fontSize: 19 }}>
              부동산 장부
            </div>
            <div className="brand-sub" style={{ fontSize: 11.5 }}>
              부동산 사업자 셀프 세무기장 · 원본 신고
            </div>
          </div>
        </button>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          {onOpenGuide && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={onOpenGuide}
            >
              <BookOpen size={14} />
              사용 설명서
            </button>
          )}
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={onStartDemo}
          >
            <Play size={14} />
            가상 데이터 체험
          </button>
          <GoogleAuthButton onClick={onSignIn} label="Google 로그인" />
        </div>
      </header>

      {/* Hero Section */}
      <main className="landing-main">
        {/* First-priority User Guide Quick Access Strip on Home */}
        {onOpenGuide && (
          <section
            style={{
              maxWidth: 920,
              margin: '0 auto 20px',
              padding: '12px 18px',
              borderRadius: 'var(--radius-lg)',
              background: 'linear-gradient(135deg, #FDF4FF 0%, #FFFFFF 60%, #ECFEFF 100%)',
              border: '1.5px solid #F0ABFC',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
              flexWrap: 'wrap',
              boxShadow: 'var(--shadow-subtle)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 220, flex: 1 }}>
              <div
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 10,
                  background: 'var(--primary-soft)',
                  color: 'var(--primary)',
                  display: 'grid',
                  placeItems: 'center',
                  flexShrink: 0,
                }}
              >
                <BookOpen size={18} />
              </div>
              <div style={{ fontSize: 13.5, lineHeight: 1.45 }}>
                <strong style={{ color: '#86198F' }}>처음이신가요? 5분 만에 끝내는 상세 사용 설명서</strong>
                <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
                  물건 등록 · 은행/카드 파일 자동기장 · 모바일 영수증 QR · 국세청 원본 PDF 출력까지 순서대로 안내합니다.
                </div>
              </div>
            </div>
            <button type="button" className="btn btn-primary btn-sm" onClick={onOpenGuide}>
              <BookOpen size={14} />
              사용 설명서 먼저 보기
            </button>
          </section>
        )}

        <section className="landing-hero">
          <div className="landing-badge-row">
            <span className="tag tag-cyan">
              <Sparkles size={12} /> 부동산 매매 · 임대 · 법인 · 경공매 통합 세무 앱
            </span>
            <span className="tag tag-green">
              <ShieldCheck size={12} /> 매출 8천만원 이상 복식부기 자동 판정
            </span>
          </div>

          <h1 className="landing-title">
            매달 나가는 세무 기장료,
            <br />
            <span className="landing-title-accent">직접 기장하고 홈택스 신고</span>까지 끝내세요
          </h1>

          <p className="landing-lead">
            현장에서 영수증만 찍어 보내면 PC에서 자동으로 수입·지출을 분류하고,
            국세청 <strong>간편장부 소득금액계산서</strong>부터{' '}
            <strong>복식부기 분개장 · 표준손익계산서 · 재무상태표 · 합계잔액시산표</strong>까지
            세무 서식에 맞춰 즉시 만들어 드립니다.
          </p>

          <div className="landing-cta-row">
            {onOpenGuide && (
              <button
                type="button"
                className="btn btn-secondary btn-lg"
                onClick={onOpenGuide}
              >
                <BookOpen size={18} />
                사용 설명서 보기
              </button>
            )}
            <button
              type="button"
              className="btn btn-primary btn-lg"
              onClick={onStartDemo}
            >
              <Play size={18} />
              로그인 없이 가상 데이터로 바로 체험하기
            </button>
            <GoogleAuthButton
              onClick={onSignIn}
              label="Google 계정으로 내 장부 시작하기"
            />
          </div>

          <div className="landing-trust-strip">
            <span>
              <CheckCircle2 size={14} color="var(--success)" /> 연간 132~240만 원 세무 기장료 절감
            </span>
            <span>
              <CheckCircle2 size={14} color="var(--success)" /> 사업자별 완벽 데이터·Drive 폴더 분리
            </span>
            <span>
              <CheckCircle2 size={14} color="var(--success)" /> 홈택스 금액 원클릭 복사 · 엑셀/PDF 출력
            </span>
          </div>
        </section>

        {/* Feature Grid */}
        <section className="landing-features" aria-label="핵심 기능">
          <div className="landing-feature-card">
            <div className="landing-feature-icon" style={{ background: 'var(--primary-soft)', color: 'var(--primary)' }}>
              <Building2 size={22} />
            </div>
            <h3>경매 · 공매 · 일반매매 물건별 관리</h3>
            <p>
              사업자 로그인 후 물건 선택이 메인! 탱크옥션 텍스트 붙여넣기, 주소 기반 관할법원 자동 입력, 일반 매매 계약서 관리까지 한곳에서 끝냅니다.
            </p>
          </div>

          <div className="landing-feature-card">
            <div className="landing-feature-icon" style={{ background: 'var(--secondary-soft)', color: 'var(--secondary-text)' }}>
              <Camera size={22} />
            </div>
            <h3>모바일 1초 현장 촬영 → PC 자동 기장</h3>
            <p>
              현장에서는 휴대폰으로 영수증·고지서만 여러 장 찍어 바로 전송하세요. PC에서 열면 OCR 자동 인식과 함께 수입 8종·지출 12종으로 즉시 기장됩니다.
            </p>
          </div>

          <div className="landing-feature-card">
            <div className="landing-feature-icon" style={{ background: 'var(--tertiary-soft)', color: 'var(--tertiary-text)' }}>
              <Scale size={22} />
            </div>
            <h3>8천만 원 이상 복식부기 자동 판정</h3>
            <p>
              일반과세자 매출 8,000만 원 초과 또는 법인사업자를 자동 감지하여 차변·대변 대차일치 분개장, 표준손익계산서, 재무상태표, 시산표를 자동 생성합니다.
            </p>
          </div>

          <div className="landing-feature-card">
            <div className="landing-feature-icon" style={{ background: 'var(--success-soft)', color: 'var(--success-text)' }}>
              <BookOpenCheck size={22} />
            </div>
            <h3>홈택스 직접신고 & 1:1 증빙 합본</h3>
            <p>
              종합소득세·법인세·부가가치세·양도소득세 신고 금액을 원클릭 복사하고, 5~7시트 맞춤 엑셀과 1:1 증빙 합본 PDF를 Google Drive에 보관합니다.
            </p>
          </div>
        </section>

        {/* Interactive Demo Preview Strip */}
        <section className="landing-demo-banner card">
          <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap', justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
              <div
                style={{
                  width: 48,
                  height: 48,
                  borderRadius: 'var(--radius-md)',
                  background: 'var(--primary-soft)',
                  color: 'var(--primary)',
                  display: 'grid',
                  placeItems: 'center',
                  flexShrink: 0,
                }}
              >
                <FileSpreadsheet size={24} />
              </div>
              <div>
                <h3 style={{ margin: '0 0 4px', fontSize: 17 }}>
                  실제 가상 데이터(한빛부동산매매 · 경매/공매/일반매매 4건 · 23건 장부)가 준비되어 있습니다
                </h3>
                <p style={{ margin: 0, fontSize: 13.5, color: 'var(--text-secondary)' }}>
                  복식부기 자동 전환, 부가세 공제 계산, 양도차익 명세, 엑셀·PDF 다운로드까지 가입 없이 바로 눌러서 테스트해 보세요.
                </p>
              </div>
            </div>
            <button type="button" className="btn btn-primary" onClick={onStartDemo}>
              <Play size={16} />
              지금 데모 열기
            </button>
          </div>
        </section>
      </main>

      {/* Play Store Compliance Footer */}
      <footer className="landing-footer">
        <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
          © {new Date().getFullYear()} 부동산 장부. All rights reserved.
        </div>
        <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', fontSize: 12.5 }}>
          {onOpenGuide && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={onOpenGuide}>
              사용 설명서
            </button>
          )}
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => onOpenLegal('privacy')}>
            개인정보처리방침
          </button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => onOpenLegal('terms')}>
            이용약관
          </button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => onOpenLegal('disclaimer')}>
            세무 면책 및 데이터 삭제 안내
          </button>
        </div>
      </footer>
    </div>
  );
};
