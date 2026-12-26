import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error instanceof Error ? error.message : '알 수 없는 화면 오류가 발생했습니다.',
    };
  }

  componentDidCatch(error: unknown, info: React.ErrorInfo): void {
    console.error('[ErrorBoundary]', error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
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
            style={{ maxWidth: 460, width: '100%', textAlign: 'center', padding: 28 }}
          >
            <h2 style={{ margin: '0 0 10px', fontSize: 20 }}>화면을 불러오는 중 문제가 발생했습니다</h2>
            <p style={{ margin: '0 0 18px', fontSize: 14, color: '#525252', lineHeight: 1.6 }}>
              일시적인 네트워크 지연 또는 업데이트 반영 중일 수 있습니다. 새로고침하면 안전하게 복구됩니다.
            </p>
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
                {this.state.errorMessage.slice(0, 200)}
              </div>
            )}
            <div style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => window.location.reload()}
              >
                새로고침하여 복구
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => this.setState({ hasError: false, errorMessage: '' })}
              >
                다시 시도
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
