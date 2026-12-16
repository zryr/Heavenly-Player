export type DiagnosticErrorSource = 'render' | 'runtime' | 'promise' | 'playback';

export interface CapturedErrorEntry {
  id: string;
  source: DiagnosticErrorSource;
  title: string;
  message: string;
  stack: string;
  componentStack?: string;
  context?: string;
  timestamp: number;
  count: number;
}

export interface RawCapturedErrorInput {
  source: DiagnosticErrorSource;
  error?: unknown;
  message?: string;
  stack?: string;
  componentStack?: string;
  context?: string;
  filename?: string;
  lineno?: number;
  colno?: number;
  timestamp?: number;
}

export const PLAYBACK_ERROR_EVENT_NAME = 'heavenly-player:error';
export const MAX_CAPTURED_ERRORS = 8;
export const DEDUPE_WINDOW_MS = 15_000;

const IGNORED_NOISE_PATTERNS = [
  /ResizeObserver loop (limit exceeded|completed with undelivered notifications)/i,
  /WebSocket connection to .* failed/i,
  /vite.*hmr/i,
  /^Script error\.?$/i,
];

function getSourceTitle(source: DiagnosticErrorSource): string {
  switch (source) {
    case 'render':
      return 'UI Render Error';
    case 'runtime':
      return 'Runtime Error';
    case 'promise':
      return 'Unhandled Async Error';
    case 'playback':
      return 'Playback Error';
  }
}

/**
 * Filters known benign browser/dev-tooling noise so users only see actionable errors.
 */
export function isIgnorableBrowserNoise(message: string, error?: unknown): boolean {
  if (error instanceof DOMException && error.name === 'AbortError') {
    return true;
  }
  if (error && typeof error === 'object' && (error as { name?: string }).name === 'AbortError') {
    return true;
  }
  const trimmed = message.trim();
  if (!trimmed) return false;
  return IGNORED_NOISE_PATTERNS.some((re) => re.test(trimmed));
}

/**
 * Normalizes any thrown error, ErrorEvent, PromiseRejection, or playback failure into
 * a structured CapturedErrorEntry with a clean message and stack trace.
 * Returns null if the error is ignorable browser noise.
 */
export function normalizeCapturedError(input: RawCapturedErrorInput): CapturedErrorEntry | null {
  const errObj = input.error instanceof Error ? input.error : null;

  let rawMessage =
    (typeof input.message === 'string' && input.message.trim()) ||
    (errObj?.message && errObj.message.trim()) ||
    '';

  if (!rawMessage && typeof input.error === 'string' && input.error.trim()) {
    rawMessage = input.error.trim();
  } else if (!rawMessage && input.error && typeof input.error === 'object') {
    const maybeMsg = (input.error as { message?: unknown }).message;
    if (typeof maybeMsg === 'string' && maybeMsg.trim()) {
      rawMessage = maybeMsg.trim();
    }
  }

  if (!rawMessage) {
    rawMessage = 'An unexpected error occurred during playback or rendering.';
  }

  if (isIgnorableBrowserNoise(rawMessage, input.error)) {
    return null;
  }

  let stack =
    (typeof input.stack === 'string' && input.stack.trim()) ||
    (errObj?.stack && errObj.stack.trim()) ||
    '';

  if (!stack && input.filename) {
    const loc =
      typeof input.lineno === 'number'
        ? `${input.filename}:${input.lineno}${typeof input.colno === 'number' ? `:${input.colno}` : ''}`
        : input.filename;
    stack = `at ${loc}`;
  }

  const componentStack =
    typeof input.componentStack === 'string' && input.componentStack.trim()
      ? input.componentStack.trim()
      : undefined;

  const context =
    typeof input.context === 'string' && input.context.trim() ? input.context.trim() : undefined;

  const timestamp =
    typeof input.timestamp === 'number' && Number.isFinite(input.timestamp)
      ? Math.floor(input.timestamp)
      : Date.now();

  const id = `err-${timestamp.toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

  return {
    id,
    source: input.source,
    title: getSourceTitle(input.source),
    message: rawMessage.slice(0, 400),
    stack: stack.slice(0, 4000),
    ...(componentStack ? { componentStack: componentStack.slice(0, 2500) } : {}),
    ...(context ? { context: context.slice(0, 240) } : {}),
    timestamp,
    count: 1,
  };
}

/**
 * Prepends a captured error to the active diagnostics list, coalescing identical recent
 * errors within `DEDUPE_WINDOW_MS` so repeated loops stay compact and readable.
 */
export function appendCapturedError(
  existing: CapturedErrorEntry[],
  incoming: CapturedErrorEntry,
  maxItems = MAX_CAPTURED_ERRORS
): CapturedErrorEntry[] {
  const matchIdx = existing.findIndex(
    (item) =>
      item.source === incoming.source &&
      item.message === incoming.message &&
      Math.abs(incoming.timestamp - item.timestamp) <= DEDUPE_WINDOW_MS
  );

  if (matchIdx >= 0) {
    const matched = existing[matchIdx];
    const updated: CapturedErrorEntry = {
      ...matched,
      count: matched.count + 1,
      timestamp: incoming.timestamp,
      stack: incoming.stack || matched.stack,
      componentStack: incoming.componentStack || matched.componentStack,
      context: incoming.context || matched.context,
    };
    const rest = existing.filter((_, i) => i !== matchIdx);
    return [updated, ...rest].slice(0, maxItems);
  }

  return [incoming, ...existing].slice(0, maxItems);
}

/**
 * Formats a captured diagnostic entry as a plain-text report suitable for clipboard copy
 * or dedicated console output.
 */
export function formatErrorDiagnosticReport(entry: CapturedErrorEntry): string {
  const isoTime = new Date(entry.timestamp).toISOString();
  const lines = [
    `[Heavenly Player Diagnostics] ${entry.title}${entry.count > 1 ? ` (×${entry.count})` : ''}`,
    `Time: ${isoTime}`,
    `Message: ${entry.message}`,
  ];
  if (entry.context) {
    lines.push(`Context: ${entry.context}`);
  }
  if (entry.stack) {
    lines.push('', 'Stack Trace:', entry.stack);
  }
  if (entry.componentStack) {
    lines.push('', 'Component Stack:', entry.componentStack);
  }
  return lines.join('\n');
}

/**
 * Dispatches a non-blocking playback failure diagnostic event that ErrorBoundary's
 * global error handler captures, logs to its dedicated console group, and surfaces.
 */
export function dispatchPlaybackErrorDiagnostic(
  message: string,
  options?: { error?: unknown; context?: string; stack?: string }
): void {
  if (typeof window === 'undefined' || typeof CustomEvent === 'undefined') return;
  try {
    const fallbackStack =
      options?.stack ||
      (options?.error instanceof Error && options.error.stack) ||
      new Error(message).stack ||
      '';
    window.dispatchEvent(
      new CustomEvent<RawCapturedErrorInput>(PLAYBACK_ERROR_EVENT_NAME, {
        detail: {
          source: 'playback',
          message,
          error: options?.error,
          context: options?.context,
          stack: fallbackStack,
          timestamp: Date.now(),
        },
      })
    );
  } catch {
    // Ignore restricted environments
  }
}
