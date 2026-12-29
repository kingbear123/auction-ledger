import React, { useState } from 'react';
import { ShieldCheck, X } from 'lucide-react';

export type LegalTab = 'privacy' | 'terms' | 'disclaimer';

interface LegalModalProps {
  open: boolean;
  initialTab?: LegalTab;
  onClose: () => void;
}

export const LegalModal: React.FC<LegalModalProps> = ({
  open,
  initialTab = 'privacy',
  onClose,
}) => {
  const [tab, setTab] = useState<LegalTab>(initialTab);

  React.useEffect(() => {
    if (!open) return;
    setTab(initialTab);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, initialTab, onClose]);

  if (!open) return null;

  return (
    <div className="modal-backdrop" role="presentation" onClick={onClose}>
      <div
        className="modal-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="legal-modal-title"
        style={{ maxWidth: 680 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <h2 id="legal-modal-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <ShieldCheck size={19} color="var(--secondary-text)" />
            개인정보처리방침 · 이용약관 · 세무 면책 안내
          </h2>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose} aria-label="닫기">
            <X size={18} />
          </button>
        </div>

        <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="tabs" role="tablist" style={{ marginBottom: 4 }}>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'privacy'}
              className={`tab-btn ${tab === 'privacy' ? 'active' : ''}`}
              onClick={() => setTab('privacy')}
            >
              개인정보처리방침
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'terms'}
              className={`tab-btn ${tab === 'terms' ? 'active' : ''}`}
              onClick={() => setTab('terms')}
            >
              서비스 이용약관
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'disclaimer'}
              className={`tab-btn ${tab === 'disclaimer' ? 'active' : ''}`}
              onClick={() => setTab('disclaimer')}
            >
              세무 면책 · 데이터 삭제
            </button>
          </div>

          {tab === 'privacy' && (
            <div style={{ fontSize: 13.5, lineHeight: 1.7, color: 'var(--text-secondary)' }}>
              <h3 style={{ fontSize: 15, margin: '0 0 8px' }}>1. 수집하는 개인정보 및 이용 목적</h3>
              <p style={{ margin: '0 0 12px' }}>
                부동산 장부(이하 &quot;서비스&quot;)는 Google 로그인을 통해 이용자의 식별자(UID), 이름, 이메일, 프로필 이미지를 수집하며, 이용자가 직접 입력한 사업자 정보, 경매·공매·일반매매 물건 정보, 세무 장부 내역 및 Google Drive 파일 메타데이터를 안전하게 동기화하는 목적으로만 사용합니다.
              </p>
              <h3 style={{ fontSize: 15, margin: '0 0 8px' }}>2. 영수증 이미지 비저장 원칙 (브라우저 읽기 전용 · 본인 Google Drive 보관)</h3>
              <p style={{ margin: '0 0 12px' }}>
                이용자가 업로드하거나 촬영한 영수증·고지서 원본 이미지는 <strong>본 사이트의 서버 및 데이터베이스에 저장되지 않습니다.</strong> 이미지는 이용자 브라우저 메모리 내에서 미리보기 및 OCR(문자 인식) 읽기 용도로만 처리되며, 실제 파일 보관은 로그인한 이용자 본인의 Google Drive(<code>/부동산장부_아카이브</code>)에만 직접 연결되어 저장됩니다.
              </p>
              <h3 style={{ fontSize: 15, margin: '0 0 8px' }}>3. 계정별 완벽 데이터 격리 및 보안</h3>
              <p style={{ margin: '0 0 12px' }}>
                장부·물건 텍스트 데이터는 이용자 본인의 고유 식별자(ownerId)를 기준으로 데이터베이스 보안 규칙 수준에서 철저히 격리되어 다른 이용자와 절대 공유되지 않습니다.
              </p>
              <h3 style={{ fontSize: 15, margin: '0 0 8px' }}>4. Google Drive 연동 권한 (drive.file) 및 카메라 접근</h3>
              <p style={{ margin: 0 }}>
                Google Drive 연동은 이용자가 명시적으로 승인한 경우에만 실행되며, 서비스가 직접 생성한 앱 전용 폴더(<code>/부동산장부_아카이브</code>) 내 파일에만 최소 권한(<code>drive.file</code>)으로 접근합니다. 기존 드라이브의 다른 파일은 열람하거나 수정하지 않습니다. 카메라 및 갤러리 접근은 영수증 촬영 및 기기 내 OCR 인식 시에만 사용됩니다.
              </p>
            </div>
          )}

          {tab === 'terms' && (
            <div style={{ fontSize: 13.5, lineHeight: 1.7, color: 'var(--text-secondary)' }}>
              <h3 style={{ fontSize: 15, margin: '0 0 8px' }}>1. 서비스 내용 (무료 배포 버전)</h3>
              <p style={{ margin: '0 0 12px' }}>
                본 서비스는 부동산·차량·동산의 경매·공매·일반매매 취득 및 보유·임대·매도 과정에서 발생하는 서류 정리, 은행·카드 내역 불러오기, 수입·지출 장부 기장, 보유세·취득세 모의계산, 간편장부 및 복식부기 국세청 서식 초안 작성 기능을 무료로 제공하는 자가 기장 보조 도구입니다.
              </p>
              <h3 style={{ fontSize: 15, margin: '0 0 8px' }}>2. 이용자의 의무</h3>
              <p style={{ margin: '0 0 12px' }}>
                이용자는 입력 또는 자동 분류된 거래일자, 공급가액, 부가가치세, 사업 관련성 여부, 증빙 유형, 과세 구분의 정확성을 직접 검수할 책임이 있으며, 적격증빙(세금계산서·카드전표·현금영수증 등)의 법정 보관 기간(5년) 준수를 위해 본인 Google Drive 또는 별도 매체에 원본 서류를 안전하게 보관해야 합니다.
              </p>
              <h3 style={{ fontSize: 15, margin: '0 0 8px' }}>3. 지식재산권 및 데이터 소유권</h3>
              <p style={{ margin: 0 }}>
                이용자가 본인 Google Drive에 보관한 모든 증빙 이미지와 작성한 장부·엑셀·PDF 파일의 소유권은 전적으로 이용자에게 있으며, 언제든 엑셀 및 PDF 형태로 내려받거나 삭제할 수 있습니다.
              </p>
            </div>
          )}

          {tab === 'disclaimer' && (
            <div style={{ fontSize: 13.2, lineHeight: 1.7, color: 'var(--text-secondary)' }}>
              <div
                style={{
                  background: '#FFFBEB',
                  border: '1px solid #FDE68A',
                  borderRadius: 10,
                  padding: '10px 12px',
                  marginBottom: 14,
                  color: '#92400E',
                  fontSize: 12.5,
                  fontWeight: 600,
                }}
              >
                무료 배포 버전 법적 면책 고지 (v2.0 · 시행일 2026-12-29) — 본 서비스를 이용하거나 출력물을 활용하기 전에 아래 7개 조항을 반드시 확인해 주세요.
              </div>

              <h3 style={{ fontSize: 14.5, margin: '0 0 6px' }}>1. 세무사법 준수 및 세무대리 아님</h3>
              <p style={{ margin: '0 0 11px' }}>
                부동산 장부가 제공하는 간편장부 소득금액계산서, 복식부기 자동 분개장, 표준재무상태표, 표준손익계산서, 분양원가명세서, 세무조정계산서, 부가가치세·양도소득세 요약은 이용자의 자가 기장과 세무서 제출 준비를 돕기 위한 <strong>단순 보조 소프트웨어</strong>입니다. 본 서비스는 세무사법에 따른 세무대리·세무자문·외부조정 서비스가 아니며, 복잡한 세무 판단(외부조정 대상, 비교과세, 감면 특례 등)은 반드시 세무사 등 전문가의 검토를 받으시기 바랍니다.
              </p>

              <h3 style={{ fontSize: 14.5, margin: '0 0 6px' }}>2. 세법 개정 및 추정세액(취득세·재산세·종부세)의 한계</h3>
              <p style={{ margin: '0 0 11px' }}>
                보유세·취득세 계산기 및 세금 요약은 작성 시점(2026년 기준)의 일반 법령을 반영한 참고용 모의계산치입니다. 세법·지방세법 개정, 지자체별 조례 감면, 실제 국토부 공시가격, 다주택 중과·합산배제 특례, 공동명의 지분·세대 구성 등에 따라 실제 과세관청의 고지세액과 차이가 발생할 수 있으며, <strong>항상 위택스·홈택스 공식 고지서가 우선</strong>합니다.
              </p>

              <h3 style={{ fontSize: 14.5, margin: '0 0 6px' }}>3. OCR 자동인식 및 은행·카드 자동분류 검수 의무</h3>
              <p style={{ margin: '0 0 11px' }}>
                영수증 OCR 텍스트 추출, 은행·카드 거래내역 파일 파싱, 사업 관련성 자동 선별 및 복식부기 차변·대변 자동 분개 기능은 편의를 위한 추정 결과입니다. 오인식·누락·중복·가사경비 혼입·부가세 공제/불공제 착오가 발생할 수 있으므로 <strong>모든 거래와 분개는 이용자가 직접 확인·수정한 뒤 장부에 반영</strong>해야 합니다.
              </p>

              <h3 style={{ fontSize: 14.5, margin: '0 0 6px' }}>4. 국세청 서식 출력 및 최종 신고·납부 책임</h3>
              <p style={{ margin: '0 0 11px' }}>
                본 서비스는 국세청 홈택스·위택스에 세금을 자동 전자신고하거나 납부하지 않습니다. 출력된 국세청 원본 서식 PDF·엑셀 파일의 수치를 최종 검토하고 법정 기한 내 직접 신고·납부할 책임은 전적으로 납세자 본인에게 있으며, 신고 오류·누락·지연으로 발생하는 무신고·과소신고·납부지연 가산세 및 불이익에 대해 서비스 제공자는 책임을 지지 않습니다.
              </p>

              <h3 style={{ fontSize: 14.5, margin: '0 0 6px' }}>5. 세금 일정 알림 및 캘린더(.ics) 면책</h3>
              <p style={{ margin: '0 0 11px' }}>
                앱 내 D-Day 배지, 6월 1일 과세기준일 판정, 캘린더(.ics) 일정 내보내기는 참고용 알림 보조 기능입니다. 기기 설정·브라우저 제약·미접속 등으로 알림을 받지 못해 납부·신고 기한을 경과하더라도 서비스 제공자는 책임을 지지 않습니다.
              </p>

              <h3 style={{ fontSize: 14.5, margin: '0 0 6px' }}>6. 영수증 원본 5년 보관 및 본인 Google Drive 관리 책임</h3>
              <p style={{ margin: '0 0 11px' }}>
                본 서비스는 영수증 이미지를 서버에 보관하지 않으며, 로그인한 이용자 본인의 Google Drive로만 전송합니다. 국세기본법상 적격증빙 5년 법정 보관 의무, Google Drive 저장 용량 관리, 권한 유지, 정기 엑셀/PDF 로컬 백업 책임은 이용자 본인에게 있습니다.
              </p>

              <h3 style={{ fontSize: 14.5, margin: '0 0 6px' }}>7. 무료 배포 서비스 운영·중단 및 손해배상 제한</h3>
              <p style={{ margin: '0 0 12px' }}>
                본 서비스는 무료 배포 버전으로서 &quot;있는 그대로(AS-IS)&quot; 제공되며, 무중단·무오류를 보증하지 않습니다. 사전 공지 후 기능이 변경되거나 서비스가 종료될 수 있으며, Google Cloud·Firebase·Google Drive 등 외부 플랫폼 장애, 네트워크 단절, 무료 이용 과정에서 발생한 직·간접적 손해 및 세무상 손실에 대하여 관련 법령이 허용하는 최대 범위 내에서 서비스 제공자의 배상 책임은 면제됩니다.
              </p>

              <h3 style={{ fontSize: 14.5, margin: '0 0 6px' }}>계정 및 데이터 영구 삭제 방법 (Google Play 정책 준수)</h3>
              <p style={{ margin: 0 }}>
                이용자는 앱 내 <strong>[사업자 · 설정] → [계정 내 모든 데이터 영구 삭제]</strong> 버튼을 통해 등록된 모든 사업자·물건·세무장부·메타데이터를 즉시 영구 삭제할 수 있습니다. Google Drive에 보관된 영수증 파일은 본인 드라이브에서 직접 삭제 가능하며, Google 계정 연동 해제는 Google 계정 보안 설정(myaccount.google.com/permissions)에서 언제든 철회하실 수 있습니다.
              </p>
            </div>
          )}
        </div>

        <div className="modal-footer">
          <button type="button" className="btn btn-primary" onClick={onClose}>
            확인했습니다
          </button>
        </div>
      </div>
    </div>
  );
};
