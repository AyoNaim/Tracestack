export type LogLevel = 'info' | 'warn' | 'error';

export interface StructuredLogEntry {
  timestamp: string;
  severity: LogLevel;
  message: string;
  requestId?: string;
  route?: string;
  workspaceId?: string;
  projectId?: string;
  durationMs?: number;
  errorCode?: string;
}

const SECRET_SNIPPET_RE = /(ts_live_[a-zA-Z0-9_-]+|Bearer\s+[A-Za-z0-9._-]+)/gi;

function sanitizeMessage(msg: string): string {
  return msg.replace(SECRET_SNIPPET_RE, '[REDACTED_CREDENTIAL]');
}

export function logEvent(entry: Omit<StructuredLogEntry, 'timestamp'>): void {
  if (process.env.NODE_ENV === 'test') {
    return;
  }
  const record: StructuredLogEntry = {
    timestamp: new Date().toISOString(),
    ...entry,
    message: sanitizeMessage(entry.message),
  };
  const serialized = JSON.stringify(record);
  if (entry.severity === 'error') {
    console.error(serialized);
  } else if (entry.severity === 'warn') {
    console.warn(serialized);
  } else {
    console.log(serialized);
  }
}
