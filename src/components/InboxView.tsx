import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Eye,
  FileSpreadsheet,
  Images,
  Inbox,
  Send,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { AuctionCase, AuctionDocument, DocumentBlob } from '../types/domain';
import { compressImageForStorage, type CompressedImageResult } from '../lib/koreanOcrParser';
import { fetchDocumentBlob } from '../lib/firestoreRepo';
import { MobileQrInstallCard } from './MobileQrInstallCard';

interface QueuedPhoto {
  localId: string;
  filename: string;
  compressed: CompressedImageResult;
}

interface InboxViewProps {
  cases: AuctionCase[];
  pendingDocs: AuctionDocument[];
  onLoadBlob?: (blobId: string) => Promise<DocumentBlob | null>;
  onLoadDocumentImage?: (docItem: AuctionDocument, interactive?: boolean) => Promise<string | null>;
  onQuickUploadBatch: (params: {
    caseId: string;
    memo: string;
    photos: Array<{ filename: string; compressed: CompressedImageResult }>;
  }) => Promise<void>;
  onProcessInboxDoc: (docItem: AuctionDocument, dataUrl: string) => void;
  onPreviewDocument: (docItem: AuctionDocument) => void;
  onDeleteDocument: (docItem: AuctionDocument) => Promise<void>;
}

const QUICK_MEMO_CHIPS = ['취득세', '법무사·등기', '명도·이사비', '수리·인테리어', '관리비', '경매서류'];

export const InboxView: React.FC<InboxViewProps> = ({
  cases,
  pendingDocs,
  onLoadBlob,
  onLoadDocumentImage,
  onQuickUploadBatch,
  onProcessInboxDoc,
  onPreviewDocument,
  onDeleteDocument,
}) => {
  const cameraRef = useRef<HTMLInputElement>(null);
  const albumRef = useRef<HTMLInputElement>(null);

  const [selectedCaseId, setSelectedCaseId] = useState<string>('inbox');
  const [memo, setMemo] = useState('');
  const [queue, setQueue] = useState<QueuedPhoto[]>([]);
  const [compressing, setCompressing] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // Lazy-loaded thumbnails for pending inbox items
  const [thumbMap, setThumbMap] = useState<Record<string, string>>({});
  const attemptedDocIdsRef = useRef<Set<string>>(new Set());
  const [loadingDocId, setLoadingDocId] = useState<string | null>(null);

  const caseMap = useMemo(() => new Map(cases.map((c) => [c.id, c])), [cases]);
  const loadBlob = onLoadBlob || fetchDocumentBlob;

  useEffect(() => {
    let cancelled = false;
    const loadMissingThumbs = async () => {
      for (const d of pendingDocs) {
        if ((!d.blobId && !d.driveFileId) || attemptedDocIdsRef.current.has(d.id)) continue;
        attemptedDocIdsRef.current.add(d.id);
        try {
          let dataUrl: string | null = null;
          if (onLoadDocumentImage) {
            dataUrl = await onLoadDocumentImage(d, false);
          } else if (d.blobId) {
            const blob = await loadBlob(d.blobId);
            dataUrl = blob?.dataUrl || null;
          }
          if (!cancelled && dataUrl) {
            setThumbMap((prev) => ({ ...prev, [d.id]: dataUrl! }));
          }
        } catch {
          // Ignore individual silent thumbnail fetch failure (clicking item can prompt interactively)
        }
      }
    };
    loadMissingThumbs();
    return () => {
      cancelled = true;
    };
  }, [pendingDocs, loadBlob, onLoadDocumentImage]);

  const handleFilesSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;

    setErrorMsg('');
    setStatusMsg('');
    setCompressing(true);
    try {
      const nextItems: QueuedPhoto[] = [];
      for (const file of files) {
        const compressed = await compressImageForStorage(file, 1280, 0.76);
        nextItems.push({
          localId: `${Date.now()}_${Math.random().toString(36).slice(2)}`,
          filename: file.name || `현장사진_${new Date().toISOString().slice(0, 10)}.jpg`,
          compressed,
        });
      }
      setQueue((prev) => [...prev, ...nextItems]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '사진을 처리하지 못했습니다.');
    } finally {
      setCompressing(false);
    }
  };

  const handleSendQueue = async () => {
    if (queue.length === 0) return;
    setUploading(true);
    setErrorMsg('');
    setStatusMsg('');
    try {
      const count = queue.length;
      await onQuickUploadBatch({
        caseId: selectedCaseId || 'inbox',
        memo: memo.trim(),
        photos: queue.map((q) => ({ filename: q.filename, compressed: q.compressed })),
      });
      setQueue([]);
      setMemo('');
      setStatusMsg(`${count}장의 사진을 본인 Google Drive(_모바일전송함)로 전송했습니다! PC에서 바로 불러와 OCR·기장할 수 있습니다.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '전송 중 오류가 발생했습니다.');
    } finally {
      setUploading(false);
    }
  };

  const handleOpenForPcBookkeeping = async (docItem: AuctionDocument) => {
    setErrorMsg('');
    let dataUrl = thumbMap[docItem.id];
    if (!dataUrl && (docItem.driveFileId || docItem.blobId)) {
      setLoadingDocId(docItem.id);
      try {
        if (onLoadDocumentImage) {
          dataUrl = (await onLoadDocumentImage(docItem, true)) || '';
        } else if (docItem.blobId) {
          const blob = await loadBlob(docItem.blobId);
          dataUrl = blob?.dataUrl || '';
        }
        if (dataUrl) {
          setThumbMap((prev) => ({ ...prev, [docItem.id]: dataUrl }));
        }
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Google Drive에서 사진을 불러오지 못했습니다.');
        return;
      } finally {
        setLoadingDocId(null);
      }
    }
    if (!dataUrl) {
      setErrorMsg('Google Drive 또는 저장된 원본 사진을 불러오지 못했습니다.');
      return;
    }
    onProcessInboxDoc(docItem, dataUrl);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      {/* Mobile Receipt Quick-Send & PWA App Install QR Code */}
      <MobileQrInstallCard compact defaultMode="receipt_inbox" />

      {/* Part 1: Mobile-First 1-Second Photo Send Box */}
      <div className="card">
        <div className="card-header" style={{ marginBottom: 14 }}>
          <div>
            <h2 className="card-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Camera size={19} color="var(--secondary-text)" />
              현장 사진 빠른 전송 (모바일 전용 초간편 모드)
            </h2>
            <p className="card-subtitle">
              촬영한 영수증 사진은 <strong>이 사이트 서버에 저장되지 않고 로그인한 본인 Google Drive(<code>_모바일전송함</code>)에만 직접 보관</strong>됩니다. PC에서 한 번에 읽어와 OCR 인식·장부 기장을 완료하세요.
            </p>
          </div>
        </div>

        {errorMsg && (
          <div className="alert alert-danger" role="alert">
            {errorMsg}
          </div>
        )}

        {statusMsg && (
          <div className="alert alert-success" role="status">
            <CheckCircle2 size={17} style={{ flexShrink: 0, marginTop: 2 }} />
            <span>{statusMsg}</span>
          </div>
        )}

        <input
          ref={cameraRef}
          type="file"
          accept="image/*"
          capture="environment"
          style={{ display: 'none' }}
          onChange={handleFilesSelected}
        />
        <input
          ref={albumRef}
          type="file"
          accept="image/*"
          multiple
          style={{ display: 'none' }}
          onChange={handleFilesSelected}
        />

        {/* Big Mobile-friendly Capture Buttons */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 12, marginBottom: 16 }}>
          <button
            type="button"
            className="btn btn-primary btn-lg"
            disabled={compressing || uploading}
            onClick={() => cameraRef.current?.click()}
          >
            <Camera size={20} />
            {compressing ? '사진 준비 중...' : '카메라로 바로 찍기'}
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-lg"
            disabled={compressing || uploading}
            onClick={() => albumRef.current?.click()}
          >
            <Images size={20} />
            앨범에서 여러 장 선택
          </button>
        </div>

        {/* Optional Case + Quick 1-line Memo */}
        <div className="form-grid" style={{ marginBottom: 12 }}>
          <div className="form-field">
            <label className="form-label" htmlFor="inbox-case-select">
              사건 선택 (선택 안 해도 됨)
            </label>
            <select
              id="inbox-case-select"
              className="select"
              value={selectedCaseId}
              onChange={(e) => setSelectedCaseId(e.target.value)}
            >
              <option value="inbox">미분류 (PC에서 나중에 사건 지정)</option>
              {cases.map((c) => (
                <option key={c.id} value={c.id}>
                  [{c.caseNumber}] {c.title}
                </option>
              ))}
            </select>
          </div>

          <div className="form-field">
            <label className="form-label" htmlFor="inbox-memo">
              한 줄 메모 (선택)
            </label>
            <input
              id="inbox-memo"
              className="input"
              placeholder="예: 이사비 합의금 영수증 / 법무사 잔금 영수증"
              value={memo}
              onChange={(e) => setMemo(e.target.value)}
            />
          </div>
        </div>

        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: queue.length > 0 ? 16 : 0 }}>
          {QUICK_MEMO_CHIPS.map((chip) => (
            <button
              key={chip}
              type="button"
              className={`chip-btn ${memo === chip ? 'selected' : ''}`}
              style={{ height: 30, padding: '0 12px', fontSize: 12.5 }}
              onClick={() => setMemo(chip)}
            >
              #{chip}
            </button>
          ))}
        </div>

        {/* Queued Photos Preview & Send Button */}
        {queue.length > 0 && (
          <div
            style={{
              padding: 16,
              borderRadius: 'var(--radius-md)',
              background: 'var(--bg-page)',
              border: '1px solid var(--border-hairline)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
              <strong style={{ fontSize: 14 }}>전송 대기 중인 사진 ({queue.length}장)</strong>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setQueue([])}
                disabled={uploading}
              >
                전체 비우기
              </button>
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(110px, 1fr))',
                gap: 10,
                marginBottom: 14,
              }}
            >
              {queue.map((q) => (
                <div
                  key={q.localId}
                  style={{
                    position: 'relative',
                    borderRadius: 'var(--radius-md)',
                    overflow: 'hidden',
                    border: '1px solid var(--border-hairline)',
                    background: '#171717',
                    aspectRatio: '1 / 1',
                  }}
                >
                  <img
                    src={q.compressed.dataUrl}
                    alt={q.filename}
                    style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                  />
                  <button
                    type="button"
                    aria-label="대기 사진 제거"
                    onClick={() => setQueue((prev) => prev.filter((item) => item.localId !== q.localId))}
                    style={{
                      position: 'absolute',
                      top: 6,
                      right: 6,
                      width: 24,
                      height: 24,
                      borderRadius: '9999px',
                      border: 'none',
                      background: 'rgba(23,23,23,0.78)',
                      color: '#fff',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      cursor: 'pointer',
                    }}
                  >
                    <X size={13} />
                  </button>
                </div>
              ))}
            </div>

            <button
              type="button"
              className="btn btn-primary btn-lg btn-block"
              disabled={uploading}
              onClick={handleSendQueue}
            >
              <Send size={18} />
              {uploading ? '클라우드로 전송 중...' : `사진 ${queue.length}장 바로 전송하기`}
            </button>
          </div>
        )}
      </div>

      {/* Part 2: PC Processing Inbox (Unbooked Mobile Photos) */}
      <div className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Inbox size={19} color="var(--secondary-text)" />
              PC 정리함 — 미정리 전송 사진 ({pendingDocs.length}건)
            </h2>
            <p className="card-subtitle">
              모바일에서 보내둔 사진들입니다. PC에서 <strong>OCR 분석 → 간편장부 기장</strong>을 누르면 큰 화면에서 자동 추출 후 바로 기장됩니다.
            </p>
          </div>
        </div>

        {pendingDocs.length === 0 ? (
          <div className="empty-state" style={{ padding: '36px 20px' }}>
            <Inbox size={34} color="var(--secondary-text)" />
            <h3>미정리 사진이 없습니다</h3>
            <p>
              모바일에서 영수증·고지서 사진을 찍어 전송해 두면 이곳에 차곡차곡 쌓이고, PC에서 한 번에 간편장부로 정리할 수 있습니다.
            </p>
          </div>
        ) : (
          <div className="doc-grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))' }}>
            {pendingDocs.map((d) => {
              const linkedCase = d.caseId !== 'inbox' ? caseMap.get(d.caseId) : undefined;
              const thumb = thumbMap[d.id];
              return (
                <article key={d.id} className="doc-card" style={{ padding: 0, overflow: 'hidden' }}>
                  <div
                    onClick={() => onPreviewDocument(d)}
                    style={{
                      height: 170,
                      background: '#171717',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      cursor: 'pointer',
                      position: 'relative',
                    }}
                  >
                    {thumb ? (
                      <img
                        src={thumb}
                        alt={d.originalFilename}
                        style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                      />
                    ) : (
                      <span style={{ color: '#a3a3a3', fontSize: 12.5 }}>이미지 불러오는 중...</span>
                    )}
                    <span
                      className={`tag ${linkedCase ? 'tag-cyan' : 'tag-yellow'}`}
                      style={{ position: 'absolute', top: 10, left: 10 }}
                    >
                      {linkedCase ? linkedCase.caseNumber : '사건 미분류'}
                    </span>
                  </div>

                  <div style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 8, flex: 1 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                      <strong style={{ fontSize: 14, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {d.ocrSummary || d.originalFilename}
                      </strong>
                      <span className="tabular" style={{ fontSize: 11.5, color: 'var(--text-muted)', flexShrink: 0 }}>
                        {d.createdAt.slice(5, 16).replace('T', ' ')}
                      </span>
                    </div>

                    {linkedCase && (
                      <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{linkedCase.title}</div>
                    )}

                    <div style={{ display: 'flex', gap: 6, marginTop: 'auto', paddingTop: 6 }}>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        style={{ flex: 1 }}
                        disabled={loadingDocId === d.id}
                        onClick={() => handleOpenForPcBookkeeping(d)}
                      >
                        <Sparkles size={14} />
                        {loadingDocId === d.id ? '불러오는 중...' : 'OCR · 장부 기장'}
                      </button>
                      <button
                        type="button"
                        className="btn btn-neutral btn-sm"
                        style={{ padding: '6px 10px' }}
                        title="원본 크게 보기"
                        onClick={() => onPreviewDocument(d)}
                      >
                        <Eye size={14} />
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        style={{ padding: '6px 10px' }}
                        title="삭제"
                        onClick={() => onDeleteDocument(d)}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      {pendingDocs.length > 0 && cases.length === 0 && (
        <div className="alert alert-info" style={{ marginBottom: 0 }}>
          <FileSpreadsheet size={18} style={{ flexShrink: 0, marginTop: 2 }} />
          <div>
            아직 등록된 사건이 없습니다. PC에서 <strong>새 사건 등록</strong>으로 경매·공매 물건을 1건 등록한 뒤 위 미정리 사진을 클릭하면 바로 간편장부에 연결해 기장할 수 있습니다.
          </div>
        </div>
      )}
    </div>
  );
};
