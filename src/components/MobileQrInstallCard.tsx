import React, { useEffect, useMemo, useState } from 'react';
import { Camera, Check, Copy, Download, QrCode, Smartphone } from 'lucide-react';

interface MobileQrInstallCardProps {
  /** compact: single horizontal collapsible card for InboxView / SettingsView */
  compact?: boolean;
  defaultMode?: 'receipt_inbox' | 'pwa_install';
}

export const MobileQrInstallCard: React.FC<MobileQrInstallCardProps> = ({
  compact = false,
  defaultMode = 'receipt_inbox',
}) => {
  const [mode, setMode] = useState<'receipt_inbox' | 'pwa_install'>(defaultMode);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);

  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://auction-ledger.cloud.run';

  const targetUrl = useMemo(() => {
    return mode === 'receipt_inbox' ? `${origin}/?tab=inbox` : `${origin}/?source=pwa`;
  }, [origin, mode]);

  useEffect(() => {
    let cancelled = false;
    const renderQr = async () => {
      try {
        const QRCode = await import('qrcode');
        const url = await QRCode.toDataURL(targetUrl, {
          width: 240,
          margin: 2,
          errorCorrectionLevel: 'M',
          color: {
            dark: '#171717',
            light: '#FFFFFF',
          },
        });
        if (!cancelled) setQrDataUrl(url);
      } catch (err) {
        console.error('QR generation failed:', err);
      }
    };
    void renderQr();
    return () => {
      cancelled = true;
    };
  }, [targetUrl]);

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(targetUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt('아래 모바일 접속 주소를 복사해 주세요.', targetUrl);
    }
  };

  const handleDownloadQrPng = () => {
    if (!qrDataUrl) return;
    const a = document.createElement('a');
    a.href = qrDataUrl;
    a.download =
      mode === 'receipt_inbox'
        ? '부동산장부_모바일영수증전송_QR.png'
        : '부동산장부_모바일앱설치_QR.png';
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  return (
    <div
      className="card"
      style={{
        border: '1.5px solid #F0ABFC',
        background: 'linear-gradient(180deg, #FDF4FF 0%, #FFFFFF 45%)',
        padding: compact ? 16 : 20,
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 10,
          marginBottom: 14,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <QrCode size={19} style={{ color: '#A21CAF', flexShrink: 0 }} />
          <div>
            <div style={{ fontSize: 15, fontWeight: 800, color: '#701A75' }}>
              모바일 영수증 촬영 · 앱 설치 QR코드
            </div>
            <div style={{ fontSize: 12.5, color: '#6B21A8' }}>
              스마트폰 카메라로 스캔하면 별도 스토어 검색 없이 바로 영수증 촬영 화면이 열리고 홈 화면에 앱으로 설치할 수 있습니다.
            </div>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <button
            type="button"
            className={`chip-btn ${mode === 'receipt_inbox' ? 'selected' : ''}`}
            style={{ height: 30, fontSize: 12, padding: '0 10px' }}
            onClick={() => setMode('receipt_inbox')}
          >
            <Camera size={13} />
            영수증 빠른전송 QR
          </button>
          <button
            type="button"
            className={`chip-btn ${mode === 'pwa_install' ? 'selected' : ''}`}
            style={{ height: 30, fontSize: 12, padding: '0 10px' }}
            onClick={() => setMode('pwa_install')}
          >
            <Smartphone size={13} />
            메인 앱 설치 QR
          </button>
        </div>
      </div>

      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          gap: 18,
        }}
      >
        {/* Crisp Local QR Box */}
        <div
          style={{
            background: '#FFFFFF',
            border: '1.5px solid #E5E7EB',
            borderRadius: 14,
            padding: 10,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 6,
            boxShadow: 'var(--shadow-subtle)',
            flexShrink: 0,
          }}
        >
          {qrDataUrl ? (
            <img
              src={qrDataUrl}
              alt={
                mode === 'receipt_inbox'
                  ? '부동산 장부 영수증 빠른전송 QR코드'
                  : '부동산 장부 모바일 앱 설치 QR코드'
              }
              width={compact ? 148 : 172}
              height={compact ? 148 : 172}
              style={{ display: 'block', borderRadius: 6 }}
            />
          ) : (
            <div
              style={{
                width: compact ? 148 : 172,
                height: compact ? 148 : 172,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#94A3B8',
                fontSize: 12,
              }}
            >
              QR 생성 중...
            </div>
          )}
          <span style={{ fontSize: 11, fontWeight: 700, color: '#701A75' }}>
            {mode === 'receipt_inbox' ? '스캔 → 영수증 촬영 바로 열기' : '스캔 → 모바일 앱 홈 화면 설치'}
          </span>
        </div>

        {/* Instructions & Actions */}
        <div style={{ flex: 1, minWidth: 220, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div
            style={{
              background: '#FFFFFF',
              border: '1px solid var(--border-hairline)',
              borderRadius: 10,
              padding: '8px 12px',
              fontSize: 12,
              fontFamily: 'var(--font-mono)',
              color: '#334155',
              wordBreak: 'break-all',
            }}
          >
            {targetUrl}
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12.5, color: '#374151', lineHeight: 1.55 }}>
            <div>
              <strong>1. 안드로이드 (크롬):</strong> QR 스캔 후 우측 상단 <strong>⋮ 메뉴 → [앱 설치] 또는 [홈 화면에 추가]</strong>
            </div>
            <div>
              <strong>2. 아이폰 (사파리):</strong> QR 스캔 후 하단 <strong>공유 버튼(□↑) → [홈 화면에 추가]</strong>
            </div>
            <div style={{ color: '#0F766E', fontWeight: 600 }}>
              💡 같은 Google 계정으로 로그인하면 모바일에서 찍은 영수증이 PC [모바일 전송함]에 1초 만에 동기화됩니다.
            </div>
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => void handleCopyUrl()}>
              {copied ? <Check size={14} /> : <Copy size={14} />}
              {copied ? '주소 복사됨!' : '모바일 접속 주소 복사'}
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={!qrDataUrl}
              onClick={handleDownloadQrPng}
            >
              <Download size={14} />
              QR 이미지 저장 (.png)
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
