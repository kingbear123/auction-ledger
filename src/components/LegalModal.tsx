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
                부동산 장부(이하 &quot;서비스&quot;)는 Google 로그인을 통해 이용자의 식별자(UID), 이름, 이메일, 프로필 이미지를 수집하며, 이용자가 직접 입력한 사업자 정보, 경매·공매·일반매매 물건 정보, 영수증 이미지 및 장부 내역을 안전하게 저장·동기화하는 목적으로만 사용합니다.
              </p>
              <h3 style={{ fontSize: 15, margin: '0 0 8px' }}>2. 계정별 완벽 데이터 격리 및 보안</h3>
              <p style={{ margin: '0 0 12px' }}>
                모든 데이터는 이용자 본인의 고유 식별자(ownerId)를 기준으로 데이터베이스 보안 규칙 수준에서 철저히 격리되어 다른 이용자와 절대 공유되지 않습니다.
              </p>
              <h3 style={{ fontSize: 15, margin: '0 0 8px' }}>3. Google Drive 연동 권한 (drive.file)</h3>
              <p style={{ margin: '0 0 12px' }}>
                Google Drive 연동은 이용자가 명시적으로 동의하고 확인 모달을 승인한 경우에만 실행되며, 서비스가 직접 생성한 앱 전용 폴더(<code>/부동산장부_아카이브</code>) 내 파일에만 최소 권한(<code>drive.file</code>)으로 접근합니다. 기존 드라이브의 다른 파일은 열람하거나 수정하지 않습니다.
              </p>
              <h3 style={{ fontSize: 15, margin: '0 0 8px' }}>4. 카메라 및 사진 접근</h3>
              <p style={{ margin: 0 }}>
                카메라 및 갤러리 접근은 영수증·고지서 촬영 및 OCR 텍스트 인식 기능 수행 시에만 사용되며, OCR 처리는 이용자 기기(브라우저) 내에서 실행됩니다.
              </p>
            </div>
          )}

          {tab === 'terms' && (
            <div style={{ fontSize: 13.5, lineHeight: 1.7, color: 'var(--text-secondary)' }}>
              <h3 style={{ fontSize: 15, margin: '0 0 8px' }}>1. 서비스 내용</h3>
              <p style={{ margin: '0 0 12px' }}>
                본 서비스는 부동산·차량·동산의 경매·공매·일반매매 취득 및 보유·임대·매도 과정에서 발생하는 서류 정리, 수입·지출 장부 기장, 간편장부 및 복식부기 표준 서식 초안 작성, 엑셀/PDF 내보내기 기능을 제공합니다.
              </p>
              <h3 style={{ fontSize: 15, margin: '0 0 8px' }}>2. 이용자의 의무</h3>
              <p style={{ margin: '0 0 12px' }}>
                이용자는 입력하는 거래일자, 공급가액, 부가가치세, 증빙 유형, 과세 구분의 정확성을 직접 확인할 책임이 있으며, 적격증빙(세금계산서·카드전표·현금영수증 등)의 법정 보관 기간(5년) 준수를 위해 원본 서류를 안전하게 보관해야 합니다.
              </p>
              <h3 style={{ fontSize: 15, margin: '0 0 8px' }}>3. 지식재산권 및 데이터 소유권</h3>
              <p style={{ margin: 0 }}>
                이용자가 업로드한 모든 증빙 이미지와 작성한 장부·엑셀·PDF 파일의 소유권은 전적으로 이용자에게 있으며, 언제든 엑셀 및 PDF 형태로 내려받거나 삭제할 수 있습니다.
              </p>
            </div>
          )}

          {tab === 'disclaimer' && (
            <div style={{ fontSize: 13.5, lineHeight: 1.7, color: 'var(--text-secondary)' }}>
              <h3 style={{ fontSize: 15, margin: '0 0 8px' }}>1. 세무 신고 면책 고지</h3>
              <p style={{ margin: '0 0 12px' }}>
                부동산 장부가 제공하는 간편장부 소득금액계산서, 복식부기 자동 분개장, 표준손익계산서, 표준재무상태표, 부가가치세 및 양도소득세 요약은 세무 기장과 홈택스 직접 신고를 돕기 위한 보조 자료입니다. 본 서비스는 세무사법에 따른 세무대리 서비스가 아니며, 업종별 복식부기 기준(부동산임대업 7,500만 원, 부동산매매업 3억 원, 일반과세자 8,000만 원 등), 감가상각·비교과세(소득세법 제64조)·비과세 요건·세액공제 적용 등 최종 세무 판단 및 신고 책임은 납세자 본인에게 있습니다.
              </p>
              <h3 style={{ fontSize: 15, margin: '0 0 8px' }}>2. 계정 및 데이터 영구 삭제 방법 (Google Play 정책 준수)</h3>
              <p style={{ margin: 0 }}>
                이용자는 앱 내 <strong>[사업자 · 설정] → [계정 내 모든 데이터 영구 삭제]</strong> 버튼을 통해 등록된 모든 사업자·물건·세무장부·증빙 이미지를 즉시 영구 삭제할 수 있습니다. Google 계정 연동 해제는 Google 계정 보안 설정(myaccount.google.com/permissions)에서 언제든 철회하실 수 있습니다.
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
