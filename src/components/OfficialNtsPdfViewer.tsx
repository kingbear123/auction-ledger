import React, { useEffect, useRef, useState } from 'react';
import { Download, ExternalLink, FileCheck2, Loader2, Printer, ZoomIn, ZoomOut } from 'lucide-react';
import { recordAppError } from '../lib/errorTracker';

interface OfficialNtsPdfViewerProps {
  pdfBytes: Uint8Array | null;
  loading: boolean;
  error: string | null;
  title: string;
  subtitle?: string;
  filename: string;
  onDownload: () => void;
  onOpenNewTab: () => void;
  onPrintPdf: () => void;
}

interface RenderedPageSlot {
  pageNumber: number;
  width: number;
  height: number;
}

export const OfficialNtsPdfViewer: React.FC<OfficialNtsPdfViewerProps> = ({
  pdfBytes,
  loading,
  error,
  title,
  subtitle,
  filename,
  onDownload,
  onOpenNewTab,
  onPrintPdf,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasMapRef = useRef<Map<number, HTMLCanvasElement>>(new Map());
  const [pageSlots, setPageSlots] = useState<RenderedPageSlot[]>([]);
  const [rendering, setRendering] = useState(false);
  const [renderError, setRenderError] = useState<string | null>(null);
  const [zoomPct, setZoomPct] = useState<number>(100);
  const [containerWidth, setContainerWidth] = useState<number>(820);

  // Track responsive container width without causing horizontal overflow on 360px mobile
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const measure = () => {
      const next = Math.max(280, Math.min(860, el.clientWidth - 24));
      setContainerWidth(next);
    };
    measure();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(measure);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);

  // Load PDF via pdfjs-dist and render every official page onto crisp HiDPI canvases
  useEffect(() => {
    let cancelled = false;
    let activeTask: { destroy: () => Promise<void> } | null = null;

    if (!pdfBytes || pdfBytes.byteLength === 0) {
      setPageSlots([]);
      setRenderError(null);
      return;
    }

    const run = async () => {
      setRendering(true);
      setRenderError(null);
      try {
        const pdfjsLib = await import('pdfjs-dist');
        pdfjsLib.GlobalWorkerOptions.workerSrc = '/pdfjs/pdf.worker.min.mjs';

        const bytesCopy = new Uint8Array(pdfBytes.byteLength);
        bytesCopy.set(pdfBytes);

        const loadingTask = pdfjsLib.getDocument({
          data: bytesCopy,
          cMapUrl: '/pdfjs/cmaps/',
          cMapPacked: true,
          standardFontDataUrl: '/pdfjs/standard_fonts/',
        });
        activeTask = loadingTask;
        const pdfDoc = await loadingTask.promise;
        if (cancelled) {
          await loadingTask.destroy();
          return;
        }

        const numPages = pdfDoc.numPages;
        const slots: RenderedPageSlot[] = [];
        for (let i = 1; i <= numPages; i++) {
          const page = await pdfDoc.getPage(i);
          const vp1 = page.getViewport({ scale: 1 });
          const fitWidth = Math.min(containerWidth, 820) * (zoomPct / 100);
          const cssScale = fitWidth / vp1.width;
          slots.push({
            pageNumber: i,
            width: Math.round(vp1.width * cssScale),
            height: Math.round(vp1.height * cssScale),
          });
        }
        if (cancelled) return;
        setPageSlots(slots);

        // Wait one animation frame so React mounts all <canvas> elements
        await new Promise((r) => requestAnimationFrame(r));
        if (cancelled) return;

        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        for (let i = 1; i <= numPages; i++) {
          if (cancelled) break;
          const canvas = canvasMapRef.current.get(i);
          if (!canvas) continue;
          const page = await pdfDoc.getPage(i);
          const vp1 = page.getViewport({ scale: 1 });
          const fitWidth = Math.min(containerWidth, 820) * (zoomPct / 100);
          const cssScale = fitWidth / vp1.width;
          const renderViewport = page.getViewport({ scale: cssScale * dpr });

          canvas.width = Math.round(renderViewport.width);
          canvas.height = Math.round(renderViewport.height);
          canvas.style.width = `${Math.round(vp1.width * cssScale)}px`;
          canvas.style.height = `${Math.round(vp1.height * cssScale)}px`;

          const ctx2d = canvas.getContext('2d');
          if (!ctx2d) continue;
          ctx2d.fillStyle = '#FFFFFF';
          ctx2d.fillRect(0, 0, canvas.width, canvas.height);
          await page.render({ canvasContext: ctx2d, viewport: renderViewport, canvas }).promise;
        }
      } catch (err) {
        if (!cancelled) {
          console.error('Official NTS PDF preview render error:', err);
          recordAppError({
            source: 'pdf',
            message: err instanceof Error ? err.message : 'PDF 화면 미리보기 렌더링 오류',
            tab: 'export',
          });
          setRenderError(
            '화면 미리보기 렌더링 중 오류가 발생했습니다. 상단 [PDF 저장] 또는 [새 탭에서 보기]로 원본 PDF를 바로 확인해 주세요.'
          );
        }
      } finally {
        if (!cancelled) setRendering(false);
      }
    };

    void run();

    return () => {
      cancelled = true;
      if (activeTask) {
        void activeTask.destroy().catch(() => undefined);
      }
    };
  }, [pdfBytes, containerWidth, zoomPct]);

  return (
    <div
      ref={containerRef}
      style={{
        background: '#F1F5F9',
        border: '1px solid #CBD5E1',
        borderRadius: 16,
        overflow: 'hidden',
      }}
    >
      {/* Viewer Top Action Bar */}
      <div
        className="no-print"
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 10,
          padding: '12px 16px',
          background: '#FFFFFF',
          borderBottom: '1px solid #E2E8F0',
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <FileCheck2 size={17} style={{ color: '#A21CAF', flexShrink: 0 }} />
            <strong style={{ fontSize: 14.5, color: '#0F172A' }}>{title}</strong>
            {pageSlots.length > 0 && (
              <span
                className="tag"
                style={{ background: '#FDF4FF', color: '#A21CAF', border: '1px solid #F0ABFC' }}
              >
                국세청 원본 {pageSlots.length}쪽
              </span>
            )}
          </div>
          {subtitle && (
            <span style={{ fontSize: 12, color: '#64748B' }}>{subtitle}</span>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              border: '1px solid #E2E8F0',
              borderRadius: 9999,
              background: '#F8FAFC',
              padding: '2px 4px',
            }}
          >
            <button
              type="button"
              title="축소"
              aria-label="축소"
              disabled={zoomPct <= 75}
              onClick={() => setZoomPct((z) => Math.max(75, z - 15))}
              style={{
                border: 'none',
                background: 'transparent',
                padding: '4px 6px',
                cursor: zoomPct <= 75 ? 'not-allowed' : 'pointer',
                color: '#334155',
                opacity: zoomPct <= 75 ? 0.4 : 1,
                display: 'inline-flex',
              }}
            >
              <ZoomOut size={14} />
            </button>
            <span style={{ fontSize: 12, fontWeight: 700, color: '#334155', minWidth: 40, textAlign: 'center' }}>
              {zoomPct}%
            </span>
            <button
              type="button"
              title="확대"
              aria-label="확대"
              disabled={zoomPct >= 145}
              onClick={() => setZoomPct((z) => Math.min(145, z + 15))}
              style={{
                border: 'none',
                background: 'transparent',
                padding: '4px 6px',
                cursor: zoomPct >= 145 ? 'not-allowed' : 'pointer',
                color: '#334155',
                opacity: zoomPct >= 145 ? 0.4 : 1,
                display: 'inline-flex',
              }}
            >
              <ZoomIn size={14} />
            </button>
          </div>

          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={loading || !pdfBytes}
            onClick={onPrintPdf}
          >
            <Printer size={14} />
            원본 PDF 인쇄
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={loading || !pdfBytes}
            onClick={onDownload}
          >
            <Download size={14} />
            PDF 저장
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={loading || !pdfBytes}
            onClick={onOpenNewTab}
          >
            <ExternalLink size={14} />
            새 탭
          </button>
        </div>
      </div>

      {/* Main Live Official PDF Canvas Viewport */}
      <div
        style={{
          padding: '16px 12px 24px',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 18,
          overflowX: zoomPct > 100 ? 'auto' : 'hidden',
          minHeight: 420,
        }}
      >
        {(loading || (rendering && pageSlots.length === 0)) && (
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 10,
              padding: '64px 16px',
              color: '#475569',
            }}
          >
            <Loader2 size={28} className="spin" style={{ color: '#D946EF' }} />
            <div style={{ fontSize: 14, fontWeight: 700, color: '#0F172A' }}>
              국세청 원본 공식 서식 PDF에 장부 금액을 기입하고 있습니다...
            </div>
            <div style={{ fontSize: 12.5, color: '#64748B' }}>
              {filename || '법제처·국세청 원본 PDF 불러오는 중'}
            </div>
          </div>
        )}

        {(error || renderError) && !loading && (
          <div className="alert alert-error" style={{ maxWidth: 680, width: '100%', margin: '24px 0' }}>
            <div>{error || renderError}</div>
          </div>
        )}

        {!loading &&
          !error &&
          pageSlots.map((slot) => (
            <div
              key={slot.pageNumber}
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 6,
                maxWidth: '100%',
              }}
            >
              <div
                style={{
                  background: '#FFFFFF',
                  boxShadow: '0 6px 20px rgba(15, 23, 42, 0.14), 0 1px 4px rgba(15, 23, 42, 0.08)',
                  borderRadius: 4,
                  overflow: 'hidden',
                  lineHeight: 0,
                  maxWidth: zoomPct > 100 ? 'none' : '100%',
                }}
              >
                <canvas
                  ref={(node) => {
                    if (node) {
                      canvasMapRef.current.set(slot.pageNumber, node);
                    } else {
                      canvasMapRef.current.delete(slot.pageNumber);
                    }
                  }}
                  style={{
                    display: 'block',
                    width: slot.width,
                    height: slot.height,
                    maxWidth: zoomPct > 100 ? 'none' : '100%',
                  }}
                />
              </div>
              <span style={{ fontSize: 11.5, color: '#64748B', fontWeight: 600 }}>
                {slot.pageNumber} / {pageSlots.length} 쪽 (국세청 법정 원본 서식)
              </span>
            </div>
          ))}
      </div>
    </div>
  );
};
