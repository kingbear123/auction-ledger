import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Bot,
  Check,
  CheckCircle2,
  ClipboardCopy,
  Info,
  MessageCircleQuestion,
  RefreshCw,
  Send,
  ShieldAlert,
  Stethoscope,
  Trash2,
  X,
} from 'lucide-react';
import type { AuctionCase, LedgerEntry, UserProfile } from '../types/domain';
import {
  buildDiagnosticReport,
  clearCacheAndReload,
  clearRecordedAppErrors,
  getRecordedAppErrors,
  subscribeAppErrors,
  type RecordedAppError,
} from '../lib/errorTracker';
import {
  answerHelpQuestion,
  diagnoseAppError,
  getContextualQuickPrompts,
  runLiveLedgerDiagnostics,
  type HelpAnswerResult,
  type HelpNavTarget,
  type HelpQuickAction,
} from '../lib/helpBotEngine';
import { BUSINESS_TYPE_LABELS } from '../lib/taxBookkeepingEngine';

interface HelpBotWidgetProps {
  activeTab: HelpNavTarget;
  demoMode: boolean;
  profile: UserProfile | null;
  cases: AuctionCase[];
  entries: LedgerEntry[];
  pendingInboxCount: number;
  regimeLabel?: string;
  onNavigateTab: (tab: HelpNavTarget) => void;
  onOpenCapture: () => void;
}

type HelpBotTab = 'chat' | 'health' | 'errors';

interface ChatMessage {
  id: string;
  role: 'bot' | 'user';
  text?: string;
  answer?: HelpAnswerResult;
}

const TAB_LABELS: Record<HelpNavTarget, string> = {
  cases: '물건선택',
  inbox: '빠른전송',
  ledger: '세무장부',
  property_tax: '보유세·취득세',
  export: '직접신고·원본PDF',
  settings: '사업자 설정',
  guide: '사용 설명서',
};

export const HelpBotWidget: React.FC<HelpBotWidgetProps> = ({
  activeTab,
  demoMode,
  profile,
  cases,
  entries,
  pendingInboxCount,
  regimeLabel,
  onNavigateTab,
  onOpenCapture,
}) => {
  const [open, setOpen] = useState(false);
  const [botTab, setBotTab] = useState<HelpBotTab>('chat');
  const [errors, setErrors] = useState<RecordedAppError[]>(() => getRecordedAppErrors());
  const [inputValue, setInputValue] = useState('');
  const [copiedReport, setCopiedReport] = useState(false);
  const [dismissedErrorToastId, setDismissedErrorToastId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome_init',
      role: 'bot',
      answer: {
        id: 'welcome',
        title: '안녕하세요! 부동산 장부 도움봇입니다',
        body: '앱 사용 중 오류가 나거나 세무·장부 기장이 헷갈릴 때 바로 물어보세요. 현재 보고 계신 화면과 장부 상태를 실시간으로 진단해 드립니다.',
        bullets: [
          '오류 119: 에러 발생 시 원인 분석·원클릭 캐시 복구·오류 리포트 복사',
          '장부·세무 점검: 마이너스 예금·2% 가산세 위험·예정신고 기한 자동 탐지',
          '즉시 답변: 아래 추천 질문을 누르거나 궁금한 키워드를 입력해 주세요.',
        ],
      },
    },
  ]);

  const chatEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const sync = () => setErrors(getRecordedAppErrors());
    sync();
    return subscribeAppErrors(sync);
  }, []);

  useEffect(() => {
    if (open && botTab === 'chat') {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, open, botTab]);

  // Run real-time tax & ledger diagnostics on the active business
  const diagnostics = useMemo(
    () =>
      runLiveLedgerDiagnostics({
        profile,
        cases,
        entries,
        pendingInboxCount,
      }),
    [profile, cases, entries, pendingInboxCount]
  );

  const issueWarningCount = useMemo(
    () => diagnostics.filter((d) => d.severity === 'critical' || d.severity === 'warning').length,
    [diagnostics]
  );

  const quickPrompts = useMemo(() => getContextualQuickPrompts(activeTab), [activeTab]);

  const latestError = errors[0] ?? null;
  const showErrorNudge =
    !open && latestError !== null && latestError.id !== dismissedErrorToastId;

  const handleCopyDiagnosticReport = async () => {
    const report = buildDiagnosticReport({
      activeTab: TAB_LABELS[activeTab],
      demoMode,
      regimeLabel,
      businessTypeLabel: profile ? BUSINESS_TYPE_LABELS[profile.businessType] : undefined,
      caseCount: cases.length,
      entryCount: entries.length,
      errors,
    });
    try {
      await navigator.clipboard.writeText(report);
      setCopiedReport(true);
      setTimeout(() => setCopiedReport(false), 2400);
    } catch {
      window.prompt('아래 오류 리포트를 복사(Ctrl+C)해 전달해 주세요.', report);
    }
  };

  const executeAction = (action: HelpQuickAction) => {
    if (action.type === 'navigate') {
      onNavigateTab(action.tab);
      setOpen(false);
    } else if (action.type === 'open_capture') {
      onOpenCapture();
      setOpen(false);
    } else if (action.type === 'reload_clear_cache') {
      void clearCacheAndReload();
    } else if (action.type === 'copy_report') {
      void handleCopyDiagnosticReport();
    }
  };

  const submitQuestion = (questionText: string) => {
    const trimmed = questionText.trim();
    if (!trimmed) return;
    const answer = answerHelpQuestion(trimmed, errors);
    setMessages((prev) => [
      ...prev,
      { id: `u_${Date.now()}`, role: 'user', text: trimmed },
      { id: `b_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`, role: 'bot', answer },
    ]);
    setInputValue('');
    setBotTab('chat');
  };

  const openOnErrorTab = () => {
    if (latestError) setDismissedErrorToastId(latestError.id);
    setBotTab('errors');
    setOpen(true);
  };

  return (
    <div className="helpbot-root no-print">
      {/* Proactive friendly error alert pill above FAB when a real error is detected */}
      {showErrorNudge && latestError && (
        <div className="helpbot-error-nudge" role="status">
          <button
            type="button"
            className="helpbot-error-nudge-main"
            onClick={openOnErrorTab}
          >
            <ShieldAlert size={16} style={{ flexShrink: 0, color: '#DC2626' }} />
            <span>
              <strong>오류가 감지되었습니다.</strong> 원인·해결방법 보기
            </span>
          </button>
          <button
            type="button"
            className="helpbot-error-nudge-close"
            aria-label="알림 닫기"
            onClick={() => setDismissedErrorToastId(latestError.id)}
          >
            <X size={13} />
          </button>
        </div>
      )}

      {/* Floating Launcher Pill Button */}
      <button
        type="button"
        className={`helpbot-fab ${errors.length > 0 ? 'has-error' : ''}`}
        aria-label={open ? '도움봇 닫기' : '부동산 장부 도움봇 열기'}
        aria-expanded={open}
        onClick={() => {
          if (!open && errors.length > 0) {
            setBotTab('errors');
            if (latestError) setDismissedErrorToastId(latestError.id);
          }
          setOpen((prev) => !prev);
        }}
      >
        {open ? <X size={20} /> : <Bot size={20} />}
        <span className="helpbot-fab-label">{open ? '닫기' : '도움봇'}</span>
        {!open && errors.length > 0 && (
          <span className="helpbot-badge helpbot-badge-err" aria-label={`감지된 오류 ${errors.length}건`}>
            {errors.length}
          </span>
        )}
        {!open && errors.length === 0 && issueWarningCount > 0 && (
          <span className="helpbot-badge helpbot-badge-warn" aria-label={`점검 권장 ${issueWarningCount}건`}>
            {issueWarningCount}
          </span>
        )}
      </button>

      {/* HelpBot Drawer Panel */}
      {open && (
        <section
          className="helpbot-drawer"
          role="dialog"
          aria-modal="false"
          aria-label="부동산 장부 도움봇"
        >
          {/* Drawer Header */}
          <header className="helpbot-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: 9, minWidth: 0 }}>
              <div className="helpbot-avatar">
                <Bot size={18} />
              </div>
              <div style={{ minWidth: 0 }}>
                <div className="helpbot-title">부동산 장부 도움봇</div>
                <div className="helpbot-subtitle">
                  현재 화면: <strong>{TAB_LABELS[activeTab]}</strong> · 실시간 오류·세무 진단
                </div>
              </div>
            </div>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              style={{ padding: 6, height: 32, width: 32 }}
              aria-label="도움봇 닫기"
              onClick={() => setOpen(false)}
            >
              <X size={17} />
            </button>
          </header>

          {/* 3-Tab Switcher */}
          <div className="helpbot-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={botTab === 'chat'}
              className={`helpbot-tab ${botTab === 'chat' ? 'active' : ''}`}
              onClick={() => setBotTab('chat')}
            >
              <MessageCircleQuestion size={14} />
              <span>질문 · 가이드</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={botTab === 'health'}
              className={`helpbot-tab ${botTab === 'health' ? 'active' : ''}`}
              onClick={() => setBotTab('health')}
            >
              <Stethoscope size={14} />
              <span>장부 점검</span>
              {issueWarningCount > 0 && (
                <span className="helpbot-tab-pill warn">{issueWarningCount}</span>
              )}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={botTab === 'errors'}
              className={`helpbot-tab ${botTab === 'errors' ? 'active' : ''}`}
              onClick={() => setBotTab('errors')}
            >
              <ShieldAlert size={14} />
              <span>오류 119</span>
              {errors.length > 0 && (
                <span className="helpbot-tab-pill err">{errors.length}</span>
              )}
            </button>
          </div>

          {/* TAB 1: Q&A Chat + Contextual Quick Prompts */}
          {botTab === 'chat' && (
            <>
              <div className="helpbot-body">
                {messages.map((msg) =>
                  msg.role === 'user' ? (
                    <div key={msg.id} className="helpbot-msg-user">
                      {msg.text}
                    </div>
                  ) : (
                    <div key={msg.id} className="helpbot-msg-bot">
                      {msg.answer && (
                        <>
                          <div className="helpbot-msg-title">{msg.answer.title}</div>
                          <p className="helpbot-msg-text">{msg.answer.body}</p>
                          {msg.answer.bullets && msg.answer.bullets.length > 0 && (
                            <ul className="helpbot-msg-list">
                              {msg.answer.bullets.map((b, i) => (
                                <li key={i}>{b}</li>
                              ))}
                            </ul>
                          )}
                          {msg.answer.actions && msg.answer.actions.length > 0 && (
                            <div className="helpbot-action-row">
                              {msg.answer.actions.map((act, i) => (
                                <button
                                  key={i}
                                  type="button"
                                  className="helpbot-action-btn"
                                  onClick={() => executeAction(act)}
                                >
                                  <span>{act.label}</span>
                                  <ArrowRight size={12} />
                                </button>
                              ))}
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  )
                )}

                {/* Contextual Quick-Tap Questions */}
                <div className="helpbot-quick-wrap">
                  <div className="helpbot-quick-heading">
                    [{TAB_LABELS[activeTab]}] 화면 추천 질문
                  </div>
                  <div className="helpbot-quick-list">
                    {quickPrompts.map((q) => (
                      <button
                        key={q}
                        type="button"
                        className="helpbot-quick-chip"
                        onClick={() => submitQuestion(q)}
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                </div>
                <div ref={chatEndRef} />
              </div>

              <form
                className="helpbot-input-bar"
                onSubmit={(e) => {
                  e.preventDefault();
                  submitQuestion(inputValue);
                }}
              >
                <input
                  type="text"
                  className="helpbot-input"
                  value={inputValue}
                  onChange={(e) => setInputValue(e.target.value)}
                  placeholder="예: PDF 인쇄 안됨, 취득세 항목, 부가세..."
                  aria-label="도움봇에게 질문 입력"
                />
                <button
                  type="submit"
                  className="helpbot-send-btn"
                  disabled={!inputValue.trim()}
                  aria-label="질문 보내기"
                >
                  <Send size={15} />
                </button>
              </form>
            </>
          )}

          {/* TAB 2: Live Tax & Ledger Health Diagnostics */}
          {botTab === 'health' && (
            <div className="helpbot-body">
              <div className="helpbot-section-intro">
                현재 선택된 사업자(<strong>{profile?.businessName || '미선택'}</strong>)의 장부 {entries.length}건과 물건 {cases.length}건을 실시간 분석한 결과입니다.
              </div>
              <div className="helpbot-diag-list">
                {diagnostics.map((item) => (
                  <div key={item.id} className={`helpbot-diag-card sev-${item.severity}`}>
                    <div className="helpbot-diag-head">
                      {item.severity === 'critical' && <AlertCircle size={16} className="sev-icon-critical" />}
                      {item.severity === 'warning' && <AlertTriangle size={16} className="sev-icon-warning" />}
                      {item.severity === 'info' && <Info size={16} className="sev-icon-info" />}
                      {item.severity === 'ok' && <CheckCircle2 size={16} className="sev-icon-ok" />}
                      <strong>{item.title}</strong>
                    </div>
                    <p className="helpbot-diag-detail">{item.detail}</p>
                    {item.action && (
                      <button
                        type="button"
                        className="helpbot-action-btn"
                        onClick={() => executeAction(item.action!)}
                      >
                        <span>{item.action.label}</span>
                        <ArrowRight size={12} />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* TAB 3: Live Error 119 & Self-Healing Recovery */}
          {botTab === 'errors' && (
            <div className="helpbot-body">
              <div className="helpbot-recovery-box">
                <div className="helpbot-recovery-title">원클릭 안전 복구 도구</div>
                <p className="helpbot-recovery-desc">
                  화면이 멈추거나 원본 PDF·버튼이 제대로 작동하지 않을 때 저장된 장부 손실 없이 앱 캐시만 안전하게 초기화합니다.
                </p>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => void clearCacheAndReload()}
                  >
                    <RefreshCw size={14} />
                    캐시 비우고 새로고침
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => void handleCopyDiagnosticReport()}
                  >
                    {copiedReport ? <Check size={14} /> : <ClipboardCopy size={14} />}
                    {copiedReport ? '오류 리포트 복사됨!' : '개발자용 오류 리포트 복사'}
                  </button>
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 12, marginBottom: 8 }}>
                <strong style={{ fontSize: 13, color: '#171717' }}>
                  최근 감지된 앱 오류 ({errors.length}건)
                </strong>
                {errors.length > 0 && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    style={{ height: 26, padding: '0 8px', fontSize: 11.5 }}
                    onClick={() => clearRecordedAppErrors()}
                  >
                    <Trash2 size={12} />
                    목록 지우기
                  </button>
                )}
              </div>

              {errors.length === 0 ? (
                <div className="helpbot-diag-card sev-ok">
                  <div className="helpbot-diag-head">
                    <CheckCircle2 size={16} className="sev-icon-ok" />
                    <strong>현재 감지된 시스템 오류가 없습니다</strong>
                  </div>
                  <p className="helpbot-diag-detail">
                    앱 사용 중 네트워크·PDF·OCR·로그인 오류가 발생하면 이곳에 자동으로 원인과 해결 방법이 표시됩니다.
                  </p>
                </div>
              ) : (
                <div className="helpbot-diag-list">
                  {errors.map((err) => {
                    const diag = diagnoseAppError(err);
                    return (
                      <div key={err.id} className="helpbot-diag-card sev-critical">
                        <div className="helpbot-diag-head">
                          <AlertCircle size={16} className="sev-icon-critical" />
                          <strong>{diag.title}</strong>
                        </div>
                        <p className="helpbot-diag-detail">{diag.cause}</p>
                        <ul className="helpbot-msg-list" style={{ marginTop: 4 }}>
                          {diag.steps.map((s, i) => (
                            <li key={i}>{s}</li>
                          ))}
                        </ul>
                        <div className="helpbot-err-raw">
                          [{err.source}] {err.timestamp.slice(11, 19)} · {err.message}
                        </div>
                        <div className="helpbot-action-row">
                          {diag.actions.map((act, i) => (
                            <button
                              key={i}
                              type="button"
                              className="helpbot-action-btn"
                              onClick={() => executeAction(act)}
                            >
                              <span>{act.label}</span>
                              <ArrowRight size={12} />
                            </button>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </section>
      )}
    </div>
  );
};
