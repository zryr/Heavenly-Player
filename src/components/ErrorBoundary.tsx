import React from 'react';
import { AlertTriangle, Check, ChevronDown, ChevronUp, Copy, X } from 'lucide-react';
import {
  appendCapturedError,
  formatErrorDiagnosticReport,
  normalizeCapturedError,
  PLAYBACK_ERROR_EVENT_NAME,
  type CapturedErrorEntry,
  type RawCapturedErrorInput,
} from '../lib/errorDiagnosticsLogic';

interface ErrorBoundaryState {
  fatalError: CapturedErrorEntry | null;
  capturedErrors: CapturedErrorEntry[];
  expandedIds: Record<string, boolean>;
  copiedId: string | null;
  fatalTraceExpanded: boolean;
}

/**
 * Global ErrorBoundary & Diagnostic Alert Handler:
 * - Catches fatal React render errors with a recovery screen + expandable stack trace.
 * - Attaches global window error, unhandledrejection, and playback diagnostic listeners.
 * - Logs structured traces to a dedicated collapsible browser console section and shows
 *   a non-blocking, dismissible diagnostic alert so users can inspect or copy stack traces
 *   without interrupting playback.
 */
export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = {
    fatalError: null,
    capturedErrors: [],
    expandedIds: {},
    copiedId: null,
    fatalTraceExpanded: false,
  };

  private copyResetTimer: number | null = null;

  static getDerivedStateFromError(error: Error): Partial<ErrorBoundaryState> {
    const normalized =
      normalizeCapturedError({
        source: 'render',
        error,
        message: error?.message,
        stack: error?.stack,
      }) ?? {
        id: `err-fatal-${Date.now().toString(36)}`,
        source: 'render' as const,
        title: 'UI Render Error',
        message: error?.message || 'An unexpected error interrupted rendering.',
        stack: error?.stack || '',
        timestamp: Date.now(),
        count: 1,
      };
    return { fatalError: normalized };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    const normalized =
      normalizeCapturedError({
        source: 'render',
        error,
        message: error?.message,
        stack: error?.stack,
        componentStack: errorInfo.componentStack ?? undefined,
      }) ?? this.state.fatalError;

    if (normalized) {
      this.logDiagnosticToConsole(normalized);
      this.setState({ fatalError: normalized });
    }
  }

  componentDidMount() {
    if (typeof window === 'undefined') return;
    window.addEventListener('error', this.handleWindowError);
    window.addEventListener('unhandledrejection', this.handleUnhandledRejection);
    window.addEventListener(PLAYBACK_ERROR_EVENT_NAME, this.handlePlaybackErrorEvent);
  }

  componentWillUnmount() {
    if (typeof window !== 'undefined') {
      window.removeEventListener('error', this.handleWindowError);
      window.removeEventListener('unhandledrejection', this.handleUnhandledRejection);
      window.removeEventListener(PLAYBACK_ERROR_EVENT_NAME, this.handlePlaybackErrorEvent);
    }
    if (this.copyResetTimer !== null) {
      window.clearTimeout(this.copyResetTimer);
      this.copyResetTimer = null;
    }
  }

  private logDiagnosticToConsole(entry: CapturedErrorEntry) {
    try {
      const header = `[Heavenly Player Diagnostics] ${entry.title}${
        entry.count > 1 ? ` (×${entry.count})` : ''
      }: ${entry.message}`;
      if (typeof console.groupCollapsed === 'function') {
        console.groupCollapsed(header);
        console.error(entry.message);
        if (entry.context) {
          console.info('Context:', entry.context);
        }
        if (entry.stack) {
          console.log('Stack Trace:\n' + entry.stack);
        }
        if (entry.componentStack) {
          console.log('Component Stack:\n' + entry.componentStack);
        }
        console.groupEnd();
      } else {
        console.error(formatErrorDiagnosticReport(entry));
      }
    } catch {
      // Ignore console restrictions
    }
  }

  private recordNonFatalError(raw: RawCapturedErrorInput) {
    const entry = normalizeCapturedError(raw);
    if (!entry) return;
    this.logDiagnosticToConsole(entry);
    this.setState((prev) => ({
      capturedErrors: appendCapturedError(prev.capturedErrors, entry),
    }));
  }

  private handleWindowError = (event: ErrorEvent) => {
    this.recordNonFatalError({
      source: 'runtime',
      error: event.error,
      message: event.message,
      filename: event.filename,
      lineno: event.lineno,
      colno: event.colno,
      context: event.filename ? `Source: ${event.filename}` : undefined,
    });
  };

  private handleUnhandledRejection = (event: PromiseRejectionEvent) => {
    const reason = event.reason;
    const message =
      reason instanceof Error
        ? reason.message
        : typeof reason === 'string'
          ? reason
          : 'An asynchronous playback operation failed unexpectedly.';
    this.recordNonFatalError({
      source: 'promise',
      error: reason,
      message,
    });
  };

  private handlePlaybackErrorEvent = (event: Event) => {
    const custom = event as CustomEvent<RawCapturedErrorInput>;
    if (!custom.detail) return;
    this.recordNonFatalError({
      ...custom.detail,
      source: custom.detail.source ?? 'playback',
    });
  };

  private handleDismissError = (id: string) => {
    this.setState((prev) => {
      const nextExpanded = { ...prev.expandedIds };
      delete nextExpanded[id];
      return {
        capturedErrors: prev.capturedErrors.filter((item) => item.id !== id),
        expandedIds: nextExpanded,
      };
    });
  };

  private handleClearAllErrors = () => {
    this.setState({ capturedErrors: [], expandedIds: {} });
  };

  private handleToggleExpand = (id: string) => {
    this.setState((prev) => ({
      expandedIds: {
        ...prev.expandedIds,
        [id]: !prev.expandedIds[id],
      },
    }));
  };

  private handleCopyReport = async (entry: CapturedErrorEntry) => {
    const text = formatErrorDiagnosticReport(entry);
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      this.setState({ copiedId: entry.id });
      if (this.copyResetTimer !== null) window.clearTimeout(this.copyResetTimer);
      this.copyResetTimer = window.setTimeout(() => {
        this.setState({ copiedId: null });
      }, 2000);
    } catch {
      // Clipboard blocked in restricted sandbox
    }
  };

  private handleResetAndReload = () => {
    try {
      window.localStorage.removeItem('hp_prefs_v1');
      window.localStorage.removeItem('hp_files_v1');
      window.localStorage.removeItem('hp_providers_v1');
      window.localStorage.removeItem('hp_recent_folders_v1');
    } catch {
      // ignore restricted storage
    }
    window.location.reload();
  };

  render() {
    const { fatalError, capturedErrors, expandedIds, copiedId, fatalTraceExpanded } = this.state;

    if (fatalError) {
      const hasTrace = Boolean(fatalError.stack || fatalError.componentStack);
      return (
        <div className="min-h-dvh w-screen bg-[#030712] text-[#F8FAFC] flex items-center justify-center p-6">
          <div
            role="alert"
            data-testid="fatal-error-fallback"
            className="max-w-lg w-full rounded-2xl bg-[#0F172A] border border-rose-400/25 p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-rose-300 shrink-0 mt-0.5" />
              <div className="space-y-1 min-w-0">
                <h1 className="font-display text-lg font-semibold text-[#F8FAFC]">
                  Heavenly Player hit a display error
                </h1>
                <p className="text-sm text-[#CBD5E1] leading-relaxed break-words">
                  {fatalError.message}
                </p>
              </div>
            </div>

            {hasTrace && (
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      this.setState((prev) => ({
                        fatalTraceExpanded: !prev.fatalTraceExpanded,
                      }))
                    }
                    className="text-xs font-medium text-[#BAE6FD] hover:text-white inline-flex items-center gap-1 transition-colors"
                  >
                    {fatalTraceExpanded ? (
                      <>
                        <ChevronUp className="w-3.5 h-3.5" />
                        Hide stack trace
                      </>
                    ) : (
                      <>
                        <ChevronDown className="w-3.5 h-3.5" />
                        View stack trace
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => this.handleCopyReport(fatalError)}
                    className="text-xs font-medium text-[#94A3B8] hover:text-[#F8FAFC] inline-flex items-center gap-1 transition-colors"
                  >
                    {copiedId === fatalError.id ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        Copy trace
                      </>
                    )}
                  </button>
                </div>

                {fatalTraceExpanded && (
                  <pre className="max-h-52 overflow-auto rounded-xl bg-[#030712] border border-[rgba(186,230,253,0.12)] p-3 text-[11px] font-mono text-[#CBD5E1] whitespace-pre leading-relaxed">
                    {[fatalError.stack, fatalError.componentStack].filter(Boolean).join('\n\n')}
                  </pre>
                )}
              </div>
            )}

            <div className="flex flex-wrap gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="min-h-[42px] px-4 rounded-xl bg-gradient-to-r from-[#38BDF8] to-[#60A5FA] hover:from-[#7DD3FC] hover:to-[#93C5FD] text-[#030712] text-sm font-semibold transition-colors"
              >
                Reload player
              </button>
              <button
                type="button"
                onClick={this.handleResetAndReload}
                className="min-h-[42px] px-4 rounded-xl bg-[#1E293B] hover:bg-[#283548] text-[#E2E8F0] text-sm font-medium transition-colors"
              >
                Reset saved settings
              </button>
            </div>
          </div>
        </div>
      );
    }

    const latestError = capturedErrors[0] ?? null;
    const isExpanded = latestError ? Boolean(expandedIds[latestError.id]) : false;

    return (
      <>
        {this.props.children}

        {/* Non-blocking global error diagnostic alert (renders only when an error is captured) */}
        {latestError && (
          <div
            role="status"
            aria-live="polite"
            data-testid="global-error-alert"
            className="fixed bottom-28 right-4 z-[70] w-[min(28rem,calc(100vw-2rem))] pointer-events-none"
          >
            <div className="pointer-events-auto rounded-2xl bg-[#0F172A]/95 backdrop-blur-md border border-rose-400/30 shadow-2xl shadow-black/70 p-4 space-y-2.5 text-[#F8FAFC]">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5 min-w-0">
                  <AlertTriangle className="w-4 h-4 text-rose-300 shrink-0 mt-0.5" />
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-2 text-xs font-semibold text-[#F8FAFC]">
                      <span>{latestError.title}</span>
                      {latestError.count > 1 && (
                        <span className="font-mono tabular-nums text-rose-300">
                          ×{latestError.count}
                        </span>
                      )}
                      {capturedErrors.length > 1 && (
                        <span className="font-mono tabular-nums text-[#94A3B8] font-normal">
                          · 1 of {capturedErrors.length}
                        </span>
                      )}
                    </div>
                    <p
                      data-testid="global-error-message"
                      className="text-xs text-[#CBD5E1] leading-relaxed break-words line-clamp-3"
                    >
                      {latestError.message}
                    </p>
                    {latestError.context && (
                      <p className="text-[11px] text-[#94A3B8] truncate">{latestError.context}</p>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => this.handleDismissError(latestError.id)}
                  aria-label="Dismiss error alert"
                  className="w-7 h-7 rounded-lg text-[#94A3B8] hover:text-white hover:bg-[#1E293B] flex items-center justify-center shrink-0 transition-colors"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              {isExpanded && (
                <pre
                  data-testid="global-error-stack"
                  className="max-h-44 overflow-auto rounded-xl bg-[#030712] border border-[rgba(186,230,253,0.12)] p-2.5 text-[11px] font-mono text-[#CBD5E1] whitespace-pre leading-relaxed"
                >
                  {latestError.stack || 'No stack trace was provided by the browser runtime.'}
                </pre>
              )}

              <div className="flex items-center justify-between gap-2 pt-0.5 border-t border-[rgba(186,230,253,0.08)]">
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    data-testid="global-error-toggle-trace"
                    onClick={() => this.handleToggleExpand(latestError.id)}
                    className="min-h-[30px] text-xs font-medium text-[#BAE6FD] hover:text-white inline-flex items-center gap-1 transition-colors"
                  >
                    {isExpanded ? (
                      <>
                        <ChevronUp className="w-3.5 h-3.5" />
                        Hide trace
                      </>
                    ) : (
                      <>
                        <ChevronDown className="w-3.5 h-3.5" />
                        Stack trace
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    data-testid="global-error-copy-trace"
                    onClick={() => this.handleCopyReport(latestError)}
                    className="min-h-[30px] text-xs font-medium text-[#94A3B8] hover:text-[#F8FAFC] inline-flex items-center gap-1 transition-colors"
                  >
                    {copiedId === latestError.id ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        Copy trace
                      </>
                    )}
                  </button>
                </div>

                {capturedErrors.length > 1 && (
                  <button
                    type="button"
                    onClick={this.handleClearAllErrors}
                    className="min-h-[30px] text-xs text-[#94A3B8] hover:text-rose-200 transition-colors"
                  >
                    Clear all ({capturedErrors.length})
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </>
    );
  }
}
