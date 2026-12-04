import type { ServerLogEntry } from '../types/market.ts';

const MAX_LOG_ENTRIES = 100;
const logBuffer: ServerLogEntry[] = [];

function redactSecrets(text: string): string {
  return text
    .replace(/(Bearer\s+)[A-Za-z0-9\-_.]+/gi, '$1[REDACTED]')
    .replace(/(api[_-]?key|token|secret|password|pin|totp)\s*[:=]\s*[^\s,;]+/gi, '$1=[REDACTED]');
}

export function logServerEvent(
  level: ServerLogEntry['level'],
  scope: string,
  message: string
): void {
  const entry: ServerLogEntry = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    timestamp: new Date().toISOString(),
    level,
    scope,
    message: redactSecrets(message).slice(0, 500),
  };
  logBuffer.unshift(entry);
  if (logBuffer.length > MAX_LOG_ENTRIES) {
    logBuffer.length = MAX_LOG_ENTRIES;
  }

  if (level === 'ERROR') {
    console.error(`[${entry.scope}] ${entry.message}`);
  } else if (level === 'WARN') {
    console.warn(`[${entry.scope}] ${entry.message}`);
  }
}

export function getRecentServerLogs(limit = 30): ServerLogEntry[] {
  return logBuffer.slice(0, Math.max(1, Math.min(limit, MAX_LOG_ENTRIES)));
}

export function getRecentErrorCount(): number {
  return logBuffer.filter((l) => l.level === 'ERROR').length;
}

export function clearServerLogs(): void {
  logBuffer.length = 0;
}
