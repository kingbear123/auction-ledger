import React, { useEffect, useState } from 'react';
import {
  ArrowLeftRight,
  CheckCircle2,
  FolderPlus,
  HardDrive,
  LogOut,
  Save,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import type { BusinessEntity, BusinessType } from '../types/domain';
import { BUSINESS_TYPE_LABELS } from '../lib/taxBookkeepingEngine';
import { formatBusinessFolderName } from '../services/googleDrive';
import { GoogleAuthButton } from './GoogleAuthButton';
import type { LegalTab } from './LegalModal';
import { MobileQrInstallCard } from './MobileQrInstallCard';

interface SettingsViewProps {
  activeBusiness: BusinessEntity | null;
  businessCount: number;
  driveConnected: boolean;
  userEmail: string;
  demoMode: boolean;
  onSaveBusiness: (data: {
    businessType: BusinessType;
    businessName: string;
    ownerName: string;
    bizRegNo: string;
    memo: string;
  }) => Promise<void>;
  onSwitchBusiness: () => void;
  onCreateDriveFolderForBusiness: () => Promise<void>;
  onConnectDrive: () => Promise<void>;
  onOpenLegal: (tab: LegalTab) => void;
  onSignOut: () => void;
  onDeleteAllData: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  activeBusiness,
  businessCount,
  driveConnected,
  userEmail,
  demoMode,
  onSaveBusiness,
  onSwitchBusiness,
  onCreateDriveFolderForBusiness,
  onConnectDrive,
  onOpenLegal,
  onSignOut,
  onDeleteAllData,
}) => {
  const [businessType, setBusinessType] = useState<BusinessType>(activeBusiness?.businessType || 'general');
  const [businessName, setBusinessName] = useState(activeBusiness?.businessName || '');
  const [ownerName, setOwnerName] = useState(activeBusiness?.ownerName || '');
  const [bizRegNo, setBizRegNo] = useState(activeBusiness?.bizRegNo || '');
  const [memo, setMemo] = useState(activeBusiness?.memo || '');
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState('');

  useEffect(() => {
    if (!activeBusiness) return;
    setBusinessType(activeBusiness.businessType);
    setBusinessName(activeBusiness.businessName || '');
    setOwnerName(activeBusiness.ownerName || '');
    setBizRegNo(activeBusiness.bizRegNo || '');
    setMemo(activeBusiness.memo || '');
  }, [activeBusiness]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!businessName.trim()) return;
    setSaving(true);
    setSavedMsg('');
    try {
      await onSaveBusiness({
        businessType,
        businessName: businessName.trim(),
        ownerName: ownerName.trim(),
        bizRegNo: bizRegNo.trim(),
        memo: memo.trim(),
      });
      setSavedMsg('현재 사업자의 세무 기본정보가 저장되었습니다.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20, maxWidth: 780 }}>
      {/* Multi-business Switcher Banner */}
      <div className="card">
        <div className="card-header" style={{ marginBottom: 10, flexWrap: 'wrap' }}>
          <div>
            <h2 className="card-title">현재 로그인 중인 사업자</h2>
            <p className="card-subtitle">
              총 {businessCount}개의 사업자가 등록되어 있습니다. 다른 사업자로 전환하거나 새 사업자를 추가할 수 있습니다.
            </p>
          </div>
          <button type="button" className="btn btn-secondary btn-sm" onClick={onSwitchBusiness}>
            <ArrowLeftRight size={15} />
            사업자 전환 · 추가
          </button>
        </div>

        {activeBusiness && (
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <span className="tag tag-cyan">{activeBusiness.businessName}</span>
            <span className="tag tag-neutral">{BUSINESS_TYPE_LABELS[activeBusiness.businessType]}</span>
            {activeBusiness.bizRegNo && (
              <span className="tag tag-neutral tabular">{activeBusiness.bizRegNo}</span>
            )}
          </div>
        )}
      </div>

      {/* Business Tax Settings */}
      <div className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">사업자 세무 정보 수정</h2>
            <p className="card-subtitle">
              설정한 상호·대표자·사업자번호·과세유형이 세무장부 및 홈택스 신고 서식·엑셀·PDF 표지에 반영됩니다.
            </p>
          </div>
        </div>

        {savedMsg && (
          <div className="alert alert-success">
            <CheckCircle2 size={16} />
            <span>{savedMsg}</span>
          </div>
        )}

        <form onSubmit={handleSubmit}>
          <div className="form-grid" style={{ marginBottom: 16 }}>
            <div className="form-field full">
              <label className="form-label" htmlFor="set-biz-type">
                신고 기준 과세 유형
              </label>
              <select
                id="set-biz-type"
                className="select"
                value={businessType}
                onChange={(e) => setBusinessType(e.target.value as BusinessType)}
              >
                {(Object.keys(BUSINESS_TYPE_LABELS) as BusinessType[]).map((k) => (
                  <option key={k} value={k}>
                    {BUSINESS_TYPE_LABELS[k]}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-field">
              <label className="form-label" htmlFor="set-biz-name">
                상호 / 사업자명 *
              </label>
              <input
                id="set-biz-name"
                className="input"
                placeholder="예: 한강경매자산관리"
                value={businessName}
                onChange={(e) => setBusinessName(e.target.value)}
                required
              />
            </div>

            <div className="form-field">
              <label className="form-label" htmlFor="set-owner-name">
                대표자 / 납세자명
              </label>
              <input
                id="set-owner-name"
                className="input"
                placeholder="예: 홍길동"
                value={ownerName}
                onChange={(e) => setOwnerName(e.target.value)}
              />
            </div>

            <div className="form-field">
              <label className="form-label" htmlFor="set-biz-no">
                사업자등록번호 (선택)
              </label>
              <input
                id="set-biz-no"
                className="input tabular"
                placeholder="000-00-00000"
                value={bizRegNo}
                onChange={(e) => setBizRegNo(e.target.value)}
              />
            </div>

            <div className="form-field">
              <label className="form-label" htmlFor="set-biz-memo">
                사업자 메모
              </label>
              <input
                id="set-biz-memo"
                className="input"
                placeholder="예: 매매사업자 전용"
                value={memo}
                onChange={(e) => setMemo(e.target.value)}
              />
            </div>
          </div>

          <button type="submit" className="btn btn-primary" disabled={saving || !activeBusiness}>
            <Save size={15} />
            {saving ? '저장 중...' : '사업자 정보 저장'}
          </button>
        </form>
      </div>

      {/* Google Drive Per-Business Folder */}
      <div className="card">
        <div className="card-header" style={{ flexWrap: 'wrap' }}>
          <div>
            <h3 className="card-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <HardDrive size={17} />
              Google Drive 사업자 전용 폴더 연동
            </h3>
            <p className="card-subtitle">
              이 사업자의 모든 물건 증빙과 세무사 전달 패키지는 전용 폴더{' '}
              <code>
                /부동산장부_아카이브/{activeBusiness ? formatBusinessFolderName(activeBusiness) : '사업자명'}
              </code>{' '}
              아래에 자동 분리 저장됩니다.
            </p>
          </div>
          <span className={`tag ${activeBusiness?.driveFolderId ? 'tag-green' : driveConnected ? 'tag-cyan' : 'tag-amber'}`}>
            {activeBusiness?.driveFolderId ? '전용 폴더 연결됨' : driveConnected ? 'Drive 세션 연결됨' : '연결 필요'}
          </span>
        </div>

        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          <GoogleAuthButton
            onClick={onConnectDrive}
            label={driveConnected ? 'Google Drive 권한 갱신' : 'Google Drive 연결 및 권한 허용'}
          />
          {activeBusiness && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={onCreateDriveFolderForBusiness}
            >
              <FolderPlus size={15} />
              {activeBusiness.driveFolderId ? '사업자 Drive 폴더 확인/재생성' : '이 사업자 전용 Drive 폴더 만들기'}
            </button>
          )}
        </div>
        <p style={{ margin: '10px 0 0', fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.55 }}>
          💡 <strong>403 권한 오류가 날 때:</strong> 위 <strong>[Google Drive 연결 및 권한 허용]</strong> 버튼을 누른 뒤 Google 동의 팝업에서{' '}
          <strong>&quot;☑ Google Drive 파일 보기, 수정, 생성 및 삭제&quot;</strong> 체크박스를 꼭 체크하고 <strong>[계속]</strong>을 눌러 주세요.
        </p>
      </div>

      {/* Mobile Receipt Quick-Send & PWA App Install QR Code */}
      <MobileQrInstallCard compact defaultMode="pwa_install" />

      {/* Play Store Mandatory Account, Privacy, Terms & Full Data Deletion Controls (Mobile & Desktop) */}
      <div className="card">
        <div className="card-header" style={{ marginBottom: 14 }}>
          <div>
            <h3 className="card-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <ShieldCheck size={17} color="var(--secondary-text)" />
              계정 · 개인정보처리방침 · 약관 · 데이터 삭제
            </h3>
            <p className="card-subtitle">
              로그인 계정: <strong>{userEmail || '미로그인'}</strong>
            </p>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 16 }}>
          <button
            type="button"
            className="btn btn-neutral btn-sm"
            onClick={() => onOpenLegal('privacy')}
          >
            개인정보처리방침
          </button>
          <button
            type="button"
            className="btn btn-neutral btn-sm"
            onClick={() => onOpenLegal('terms')}
          >
            서비스 이용약관
          </button>
          <button
            type="button"
            className="btn btn-neutral btn-sm"
            onClick={() => onOpenLegal('disclaimer')}
          >
            세무 면책 · 데이터 삭제 안내
          </button>
        </div>

        <div
          style={{
            display: 'flex',
            gap: 10,
            flexWrap: 'wrap',
            paddingTop: 14,
            borderTop: '1px solid var(--border-hairline)',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <button type="button" className="btn btn-neutral btn-sm" onClick={onSignOut}>
            <LogOut size={15} />
            {demoMode ? '체험 모드 종료' : 'Google 로그아웃'}
          </button>

          {!demoMode && (
            <button type="button" className="btn btn-danger btn-sm" onClick={onDeleteAllData}>
              <Trash2 size={15} />
              계정 내 모든 데이터 영구 삭제
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
