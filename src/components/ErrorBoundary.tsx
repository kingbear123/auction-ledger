import React from 'react';
import {
  buildDiagnosticReport,
  clearCacheAndReload,
  getRecordedAppErrors,
  recordAppError,
} from '../lib/errorTracker';
import { diagnoseAppError } from '../lib/helpBotEngine';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
  copied: boolean;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '', copied: false };
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error instanceof Error ? error.message : '알 수 없는 화면 오류가 발생했습니다.',
      copied: false,
    };
  }

  componentDidCatch(error: unknown, info: React.ErrorInfo): void {
    console.error('[ErrorBoundary]', error, info.componentStack);
    recordAppError({
      source: 'boundary',
      message: error instanceof Error ? error.message : '화면 렌더링 오류',
    });
  }

  handleCopyReport = async () => {
    const report = buildDiagnosticReport({
      activeTab: 'ErrorBoundary',
      demoMode: false,
      caseCount: 0,
      entryCount: 0,
      errors: getRecordedAppErrors(),
    });
    try {
      await navigator.clipboard.writeText(report);
      this.setState({ copied: true });
      setTimeout(() => this.setState({ copied: false }), 2200);
    } catch {
      window.prompt('아래 오류 리포트를 복사해 전달해 주세요.', report);
    }
  };

  render() {
    if (this.state.hasError) {
      const diag = diagnoseAppError({
        source: 'boundary',
        message: this.state.errorMessage,
      });

      return (
        <div
          style={{
            minHeight: '100vh',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 24,
            background: '#FAFAFA',
          }}
        >
          <div
            className="card"
            style={{ maxWidth: 480, width: '100%', textAlign: 'left', padding: 28 }}
          >
            <div style={{ fontSize: 12, fontWeight: 700, color: '#A21CAF', marginBottom: 6 }}>
              부동산 장부 도움봇 · 긴급 복구 모드
            </div>
            <h2 style={{ margin: '0 0 8px', fontSize: 20 }}>{diag.title}</h2>
            <p style={{ margin: '0 0 12px', fontSize: 14, color: '#525252', lineHeight: 1.6 }}>
              {diag.cause}
            </p>
            <ul
              style={{
                margin: '0 0 16px',
                paddingLeft: 18,
                fontSize: 13.5,
                color: '#374151',
                lineHeight: 1.6,
              }}
            >
              {diag.steps.map((s, i) => (
                <li key={i}>{s}</li>
              ))}
            </ul>
            {this.state.errorMessage && (
              <div
                style={{
                  fontSize: 12,
                  color: '#991B1B',
                  background: '#FEF2F2',
                  border: '1px solid #FECACA',
                  borderRadius: 10,
                  padding: '8px 12px',
                  marginBottom: 18,
                  wordBreak: 'break-word',
                }}
              >
                {this.state.errorMessage.slice(0, 220)}
              </div>
            )}
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => void clearCacheAndReload()}
              >
                캐시 비우고 새로고침
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => this.setState({ hasError: false, errorMessage: '' })}
              >
                화면 다시 시도
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => void this.handleCopyReport()}
              >
                {this.state.copied ? '오류 리포트 복사됨!' : '오류 리포트 복사'}
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
