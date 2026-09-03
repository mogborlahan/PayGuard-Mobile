/**
 * Error reporter — captures runtime errors on the device and ships them to the
 * backend's `POST /api/v1/errors/report` endpoint, where they enter the shared
 * error-events pipeline (PostgreSQL + immutable immudb store) and show up in the
 * admin "Error Events" section under Source = Mobile.
 *
 * Deliberately independent of the axios client (plain fetch, fire-and-forget) so
 * a broken network/auth state can never block or recurse into error reporting.
 */
import {resolveApiBaseUrl} from '../utils/network';
import {SecureStorage} from '../utils/storage';

const REPORT_PATH = '/api/v1/errors/report';
const MAX_REPORTS_PER_MINUTE = 10;
const MAX_MESSAGE_LENGTH = 2000;
const MAX_STACK_LENGTH = 8000;

const sentAt: number[] = [];

/** True when the 1-minute reporting budget is exhausted (silently drop extras). */
function isRateLimited(): boolean {
  const now = Date.now();
  while (sentAt.length > 0 && sentAt[0] < now - 60_000) sentAt.shift();
  if (sentAt.length >= MAX_REPORTS_PER_MINUTE) return true;
  sentAt.push(now);
  return false;
}

/** Collapses whitespace/newlines to a single line and truncates with "...". */
export function toOneLine(value: string, maxLength = MAX_MESSAGE_LENGTH): string {
  const singleLine = value
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
  if (singleLine.length <= maxLength) return singleLine;
  return singleLine.slice(0, Math.max(0, maxLength - 3)) + '...';
}

/** Extracts a one-line message and (best-effort) stack from any thrown value. */
export function normalizeError(error: unknown): {message: string; stack?: string} {
  if (error instanceof Error) {
    return {
      message: toOneLine(error.message),
      stack: error.stack ? error.stack.slice(0, MAX_STACK_LENGTH) : undefined,
    };
  }
  if (typeof error === 'string') {
    return {message: toOneLine(error)};
  }
  try {
    return {message: toOneLine(JSON.stringify(error))};
  } catch {
    return {message: toOneLine(String(error))};
  }
}

/**
 * Reports an error to the backend. Fire-and-forget: failures (offline, server
 * down, rate limit) are silently swallowed — the app must never crash or block
 * because error reporting failed.
 */
export async function reportError(error: unknown, context?: string): Promise<void> {
  if (isRateLimited()) return;

  try {
    const {message, stack} = normalizeError(error);

    let userId: string | undefined;
    try {
      const userInfo = await SecureStorage.getUserInfo();
      userId = userInfo?.id ?? userInfo?.userId ?? undefined;
    } catch {
      // Secure storage unavailable — report without the user id.
    }

    const payload = {
      message: context ? toOneLine(`${context}: ${message}`) : message,
      exceptionType: error instanceof Error ? error.constructor?.name : undefined,
      stackTrace: stack,
      correlationId: 'mob_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10),
      userId,
      metadata: context ? JSON.stringify({context}) : undefined,
    };

    // Use the runtime-resolved API URL (cached after the first call, so on an
    // already-running app this resolves instantly to the same host the API client uses).
    const baseUrl = await resolveApiBaseUrl();

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      await fetch(`${baseUrl}${REPORT_PATH}`, {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }
  } catch {
    // Never throw from the reporter.
  }
}

/**
 * Installs a global handler for uncaught JavaScript exceptions so every crash on
 * the device is reported to the backend. Safe to call multiple times.
 */
export function installGlobalErrorHandler(): void {
  const ErrorUtils = (global as any).ErrorUtils;
  if (!ErrorUtils || typeof ErrorUtils.setGlobalHandler !== 'function') return;

  ErrorUtils.setGlobalHandler((error: unknown, isFatal: boolean) => {
    reportError(error, isFatal ? 'unhandled fatal error' : 'unhandled error');
  });
}