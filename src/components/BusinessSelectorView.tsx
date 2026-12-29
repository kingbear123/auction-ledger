import React, { useState } from 'react';
import {
  ArrowRight,
  Building2,
  FolderOpen,
  HardDrive,
  LogOut,
  Plus,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import type { AuctionCase, BusinessEntity, BusinessType, LedgerEntry } from '../types/domain';
import { BUSINESS_TYPE_LABELS } from '../lib/taxBookkeepingEngine';
import { formatBusinessFolderName } from '../services/googleDrive';
import type { LegalTab } from './LegalModal';

interface BusinessSelectorViewProps {
  userEmail: string;
  userName: string;
  businesses: BusinessEntity[];
  allCases: AuctionCase[];
  allEntries: LedgerEntry[];
  onSelectBusiness: (businessId: string) => void;
  onCreateBusiness: (
    data: Omit<BusinessEntity, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>,
    createDriveFolderNow: boolean
  ) => Promise<void>;
  onDeleteBusiness: (b: BusinessEntity) => Promise<void>;
  onSignOutGoogle: () => void;
  onOpenLegal?: (tab: LegalTab) => void;
}

export const BusinessSelectorView: React.FC<BusinessSelectorViewProps> = ({
  userEmail,
  userName,
  businesses,
  allCases,
  allEntries,
  onSelectBusiness,
  onCreateBusiness,
  onDeleteBusiness,
  onSignOutGoogle,
  onOpenLegal,
}) => {
  const isFirstTime = businesses.length === 0;
  const [showCreateForm, setShowCreateForm] = useState(isFirstTime);
  const [businessName, setBusinessName] = useState('');
  const [businessType, setBusinessType] = useState<BusinessType>('general');
  const [ownerName, setOwnerName] = useState(userName || '');
  const [bizRegNo, setBizRegNo] = useState('');
  const [memo, setMemo] = useState('');
  const [createDriveFolderNow, setCreateDriveFolderNow] = useState(false);
  const [agreedLegal, setAgreedLegal] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const primaryBusinessId = businesses[0]?.id;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!businessName.trim()) {
      setError('사업자명(또는 관리 워크스페이스 이름)을 입력해 주세요.');
      return;
    }
    if (isFirstTime && !agreedLegal) {
      setError('최초 사업자 등록 전 이용약관 · 개인정보처리방침 · 세무 면책 조항에 동의해 주세요.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await onCreateBusiness(
        {
          businessName: businessName.trim(),
          ownerName: ownerName.trim(),
          bizRegNo: bizRegNo.trim(),
          businessType,
          memo: memo.trim(),
        },
        createDriveFolderNow
      );
      setBusinessName('');
      setBizRegNo('');
      setMemo('');
      setShowCreateForm(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : '사업자 등록 중 오류가 발생했습니다.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      style={{
        minHeight: '100vh',
        background: 'var(--bg-page)',
        padding: '36px 20px 64px',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
      }}
    >
      <div style={{ width: '100%', maxWidth: 960 }}>
        {/* Header bar */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 14,
            marginBottom: 28,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <img
              src="/icons/icon-192.png"
              alt="부동산 장부"
              style={{
                width: 40,
                height: 40,
                borderRadius: 11,
                boxShadow: 'var(--shadow-subtle)',
                flexShrink: 0,
              }}
            />
            <div>
              <div className="brand-title">부동산 장부</div>
              <div className="brand-sub">Multi-Business Tax Workspace</div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <span className="tag tag-neutral" style={{ padding: '6px 12px', fontSize: 12.5 }}>
              Google 계정: {userEmail}
            </span>
            <button type="button" className="btn btn-ghost btn-sm" onClick={onSignOutGoogle}>
              <LogOut size={15} />
              Google 로그아웃
            </button>
          </div>
        </div>

        {/* Title Section */}
        <div style={{ marginBottom: 28 }}>
          <h1 style={{ margin: '0 0 8px', fontSize: 28, fontWeight: 800 }}>
            {isFirstTime ? '최초 사업자(장부) 설정' : '로그인할 사업자를 선택하세요'}
          </h1>
          <p style={{ margin: 0, fontSize: 15, color: 'var(--text-secondary)' }}>
            {isFirstTime
              ? '하나의 Google 계정으로 여러 사업자(개인 · 매매사업자 · 임대사업자 · 법인 등)를 각각 독립된 세무장부와 Google Drive 전용 폴더로 관리할 수 있습니다. 먼저 첫 사업자를 설정해 주세요.'
              : '사업자마다 물건, 세무장부, 홈택스 직접 신고 서식, 그리고 Google Drive 보관 폴더가 완전히 분리되어 관리됩니다.'}
          </p>
        </div>

        {/* Existing Businesses Grid */}
        {!isFirstTime && (
          <div style={{ marginBottom: 28 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
              <h2 style={{ margin: 0, fontSize: 18 }}>등록된 사업자 ({businesses.length})</h2>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setShowCreateForm((v) => !v)}
              >
                {showCreateForm ? <X size={15} /> : <Plus size={15} />}
                {showCreateForm ? '추가 닫기' : '새 사업자 추가'}
              </button>
            </div>

            <div className="case-grid">
              {businesses.map((b) => {
                const bCases = allCases.filter(
                  (c) => c.businessId === b.id || (!c.businessId && b.id === primaryBusinessId)
                );
                const bEntries = allEntries.filter(
                  (e) => e.businessId === b.id || (!e.businessId && b.id === primaryBusinessId)
                );
                const folderPath = `/부동산장부_아카이브/${formatBusinessFolderName(b)}`;

                return (
                  <article
                    key={b.id}
                    className="case-card"
                    role="button"
                    tabIndex={0}
                    onClick={() => onSelectBusiness(b.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onSelectBusiness(b.id);
                      }
                    }}
                  >
                    <div className="case-card-top">
                      <div>
                        <div className="case-number">
                          {b.bizRegNo || '사업자번호 미입력'}
                        </div>
                        <h3 className="case-title">{b.businessName}</h3>
                      </div>
                      <div className="case-icon-box">
                        <Building2 size={20} />
                      </div>
                    </div>

                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      <span className="tag tag-cyan">{BUSINESS_TYPE_LABELS[b.businessType]}</span>
                      {b.ownerName && <span className="tag tag-neutral">대표 {b.ownerName}</span>}
                      {b.driveFolderId && <span className="tag tag-green">Drive 폴더 생성됨</span>}
                    </div>

                    <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: 6 }}>
                      <FolderOpen size={14} style={{ flexShrink: 0 }} />
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {folderPath}
                      </span>
                    </div>

                    {b.memo && (
                      <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>{b.memo}</div>
                    )}

                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        paddingTop: 12,
                        borderTop: '1px solid var(--border-hairline)',
                        marginTop: 'auto',
                        gap: 8,
                      }}
                    >
                      <span style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                        물건 {bCases.length}건 · 장부 {bEntries.length}건
                      </span>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        {businesses.length > 1 && bCases.length === 0 && bEntries.length === 0 && (
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            title="빈 사업자 삭제"
                            aria-label="빈 사업자 삭제"
                            onClick={(e) => {
                              e.stopPropagation();
                              onDeleteBusiness(b);
                            }}
                          >
                            <Trash2 size={14} />
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectBusiness(b.id);
                          }}
                        >
                          사업자 로그인
                          <ArrowRight size={14} />
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        )}

        {/* Create New Business Form */}
        {(isFirstTime || showCreateForm) && (
          <div className="card" style={{ maxWidth: 680, margin: isFirstTime ? '0' : '0 auto' }}>
            <div className="card-header">
              <div>
                <h2 className="card-title">
                  {isFirstTime ? '첫 번째 사업자 등록' : '새 사업자(별도 장부 폴더) 추가'}
                </h2>
                <p className="card-subtitle">
                  등록한 사업자명으로 전용 장부가 생성되며, Google Drive 저장 시 해당 사업자 이름으로 별도 폴더가 자동 생성됩니다.
                </p>
              </div>
              {!isFirstTime && (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => setShowCreateForm(false)}
                >
                  <X size={16} />
                </button>
              )}
            </div>

            {error && (
              <div className="alert alert-danger" role="alert">
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit}>
              <div className="form-grid" style={{ marginBottom: 18 }}>
                <div className="form-field full">
                  <label className="form-label" htmlFor="biz-name-new">
                    사업자명 / 워크스페이스 이름 *
                  </label>
                  <input
                    id="biz-name-new"
                    className="input"
                    placeholder="예: 한강부동산매매 / 개인 투자용 / OO모터스"
                    value={businessName}
                    onChange={(e) => setBusinessName(e.target.value)}
                    required
                  />
                  <span className="field-hint">
                    Google Drive 폴더명: <code>/부동산장부_아카이브/{businessName.trim() || '사업자명'}{bizRegNo.trim() ? `_${bizRegNo.trim()}` : ''}</code>
                  </span>
                </div>

                <div className="form-field full">
                  <label className="form-label" htmlFor="biz-type-new">
                    세무 신고 과세 유형 *
                  </label>
                  <select
                    id="biz-type-new"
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
                  <label className="form-label" htmlFor="biz-owner-new">
                    대표자 / 납세자명
                  </label>
                  <input
                    id="biz-owner-new"
                    className="input"
                    placeholder="예: 홍길동"
                    value={ownerName}
                    onChange={(e) => setOwnerName(e.target.value)}
                  />
                </div>

                <div className="form-field">
                  <label className="form-label" htmlFor="biz-regno-new">
                    사업자등록번호 (선택)
                  </label>
                  <input
                    id="biz-regno-new"
                    className="input tabular"
                    placeholder="000-00-00000"
                    value={bizRegNo}
                    onChange={(e) => setBizRegNo(e.target.value)}
                  />
                </div>

                <div className="form-field full">
                  <label className="form-label" htmlFor="biz-memo-new">
                    메모 (선택)
                  </label>
                  <input
                    id="biz-memo-new"
                    className="input"
                    placeholder="예: 수도권 아파트 매매사업 전용"
                    value={memo}
                    onChange={(e) => setMemo(e.target.value)}
                  />
                </div>

                <div className="form-field full">
                  <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 14 }}>
                    <input
                      type="checkbox"
                      checked={createDriveFolderNow}
                      onChange={(e) => setCreateDriveFolderNow(e.target.checked)}
                    />
                    <HardDrive size={15} />
                    등록과 동시에 Google Drive에 이 사업자 전용 새 폴더 바로 만들기
                  </label>
                </div>

                {isFirstTime && (
                  <div
                    className="form-field full"
                    style={{
                      background: '#FFFBEB',
                      border: '1px solid #FDE68A',
                      borderRadius: 12,
                      padding: '12px 14px',
                    }}
                  >
                    <label
                      style={{
                        display: 'flex',
                        alignItems: 'flex-start',
                        gap: 10,
                        fontSize: 13,
                        color: '#78350F',
                        lineHeight: 1.55,
                        cursor: 'pointer',
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={agreedLegal}
                        onChange={(e) => setAgreedLegal(e.target.checked)}
                        style={{ marginTop: 3, flexShrink: 0 }}
                        required
                      />
                      <span>
                        <strong>[필수]</strong> 본 서비스는 무료 배포 버전의 자가 기장 보조 도구(세무대리 아님)이며, 영수증 이미지는 사이트 DB에 저장되지 않고 본인 Google Drive에만 보관됨을 확인하고{' '}
                        {onOpenLegal ? (
                          <>
                            <button
                              type="button"
                              style={{
                                background: 'none',
                                border: 0,
                                padding: 0,
                                color: '#B45309',
                                fontWeight: 700,
                                textDecoration: 'underline',
                                cursor: 'pointer',
                                fontSize: 'inherit',
                              }}
                              onClick={() => onOpenLegal('terms')}
                            >
                              이용약관
                            </button>
                            {' · '}
                            <button
                              type="button"
                              style={{
                                background: 'none',
                                border: 0,
                                padding: 0,
                                color: '#B45309',
                                fontWeight: 700,
                                textDecoration: 'underline',
                                cursor: 'pointer',
                                fontSize: 'inherit',
                              }}
                              onClick={() => onOpenLegal('privacy')}
                            >
                              개인정보처리방침
                            </button>
                            {' · '}
                            <button
                              type="button"
                              style={{
                                background: 'none',
                                border: 0,
                                padding: 0,
                                color: '#B45309',
                                fontWeight: 700,
                                textDecoration: 'underline',
                                cursor: 'pointer',
                                fontSize: 'inherit',
                              }}
                              onClick={() => onOpenLegal('disclaimer')}
                            >
                              7대 세무 면책 조항
                            </button>
                          </>
                        ) : (
                          '이용약관 · 개인정보처리방침 · 7대 세무 면책 조항'
                        )}
                        에 동의합니다.
                      </span>
                    </label>
                  </div>
                )}
              </div>

              <button
                type="submit"
                className="btn btn-primary btn-lg btn-block"
                disabled={saving || (isFirstTime && !agreedLegal)}
              >
                {saving
                  ? '사업자 생성 중...'
                  : isFirstTime
                    ? '첫 사업자 설정 완료하고 로그인하기'
                    : '새 사업자 등록하고 로그인하기'}
              </button>
            </form>
          </div>
        )}

        {onOpenLegal && (
          <div
            style={{
              marginTop: 32,
              paddingTop: 18,
              borderTop: '1px solid var(--border-hairline)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 10,
              flexWrap: 'wrap',
              fontSize: 12.5,
              color: 'var(--text-muted)',
            }}
          >
            <ShieldCheck size={14} />
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => onOpenLegal('privacy')}>
              개인정보처리방침
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => onOpenLegal('terms')}>
              이용약관
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => onOpenLegal('disclaimer')}>
              세무 면책 · 데이터 삭제
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
