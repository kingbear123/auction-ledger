import React from 'react';
import { HardDriveUpload, X } from 'lucide-react';

export interface DriveConfirmDetails {
  actionLabel: string;
  targetDescription: string;
  itemCount: number;
  detailNote?: string;
}

interface ConfirmDriveModalProps {
  details: DriveConfirmDetails | null;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmDriveModal: React.FC<ConfirmDriveModalProps> = ({
  details,
  busy = false,
  onConfirm,
  onCancel,
}) => {
  if (!details) return null;

  return (
    <div className="modal-backdrop" role="presentation">
      <div
        className="modal-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="drive-confirm-title"
        style={{ maxWidth: 480 }}
      >
        <div className="modal-header">
          <h2 id="drive-confirm-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <HardDriveUpload size={18} />
            Google Drive 저장 확인
          </h2>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onCancel} aria-label="닫기">
            <X size={16} />
          </button>
        </div>
        <div className="modal-body">
          <p style={{ marginTop: 0, fontSize: 14 }}>
            아래 내용으로 내 Google Drive 아카이브에 파일을 저장합니다.
          </p>
          <div className="card" style={{ padding: 14, background: 'var(--bg-paper)' }}>
            <div style={{ display: 'grid', gap: 8, fontSize: 13.5 }}>
              <div>
                <strong>작업 내용:</strong> {details.actionLabel}
              </div>
              <div>
                <strong>대상 폴더 / 파일:</strong> {details.targetDescription}
              </div>
              <div>
                <strong>저장 항목 수:</strong> {details.itemCount}건
              </div>
              {details.detailNote && (
                <div style={{ color: 'var(--text-secondary)', fontSize: 12.5 }}>
                  {details.detailNote}
                </div>
              )}
            </div>
          </div>
        </div>
        <div className="modal-footer">
          <button type="button" className="btn btn-secondary" onClick={onCancel} disabled={busy}>
            취소
          </button>
          <button type="button" className="btn btn-primary" onClick={onConfirm} disabled={busy}>
            {busy ? 'Drive 업로드 중...' : '확인 및 Drive 저장'}
          </button>
        </div>
      </div>
    </div>
  );
};
