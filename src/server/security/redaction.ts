const REDACTED_VALUE = '[REDACTED]';

const SENSITIVE_KEY_PATTERNS = [
  'password',
  'passwd',
  'pwd',
  'secret',
  'token',
  'access_token',
  'refresh_token',
  'id_token',
  'api_key',
  'apikey',
  'authorization',
  'auth_header',
  'cookie',
  'set-cookie',
  'session',
  'private_key',
  'client_secret',
  'credit_card',
  'card_number',
  'cvv',
  'ssn',
];

const SENSITIVE_STRING_PATTERNS: RegExp[] = [
  /\bBearer\s+[A-Za-z0-9\-._~+/]+=*/gi,
  /\bts_live_[A-Za-z0-9_-]{8,}\b/g,
  /\bsk_(?:live|test)_[A-Za-z0-9]{8,}\b/g,
  /\bghp_[A-Za-z0-9]{12,}\b/g,
];

const MAX_DEPTH = 6;
const MAX_KEYS_PER_OBJECT = 50;
const MAX_ARRAY_ITEMS = 50;
const MAX_STRING_LENGTH = 2000;

function isSensitiveKey(key: string): boolean {
  const normalized = key.toLowerCase().replace(/[\s-]/g, '_');
  return SENSITIVE_KEY_PATTERNS.some((pattern) => normalized.includes(pattern));
}

export function redactString(input: string): string {
  let result = input.length > MAX_STRING_LENGTH ? `${input.slice(0, MAX_STRING_LENGTH)}…` : input;
  for (const regex of SENSITIVE_STRING_PATTERNS) {
    result = result.replace(regex, REDACTED_VALUE);
  }
  return result;
}

/**
 * Explicitly redacts sensitive keys and credential-shaped strings without
 * mutating the original input object. Enforces bounded depth and key counts.
 *
 * Documented limit: Redaction targets well-known credential field names and
 * common bearer/API token prefixes; it does not inspect arbitrary unstructured
 * prose for custom PII formats.
 */
export function redactRecord(
  input: Record<string, unknown> | undefined | null,
  depth = 0
): Record<string, unknown> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return {};
  }
  if (depth >= MAX_DEPTH) {
    return { _truncated: '[MAX_DEPTH_REACHED]' };
  }

  const output: Record<string, unknown> = {};
  const entries = Object.entries(input);
  const limit = Math.min(entries.length, MAX_KEYS_PER_OBJECT);

  for (let i = 0; i < limit; i++) {
    const [key, value] = entries[i];
    if (isSensitiveKey(key)) {
      output[key] = REDACTED_VALUE;
    } else {
      output[key] = redactUnknown(value, depth + 1);
    }
  }

  if (entries.length > MAX_KEYS_PER_OBJECT) {
    output._truncatedKeys = entries.length - MAX_KEYS_PER_OBJECT;
  }

  return output;
}

function redactUnknown(value: unknown, depth: number): unknown {
  if (value === null || value === undefined) {
    return null;
  }
  if (typeof value === 'string') {
    return redactString(value);
  }
  if (typeof value === 'number' || typeof value === 'boolean') {
    return value;
  }
  if (Array.isArray(value)) {
    if (depth >= MAX_DEPTH) {
      return ['[MAX_DEPTH_REACHED]'];
    }
    return value.slice(0, MAX_ARRAY_ITEMS).map((item) => redactUnknown(item, depth + 1));
  }
  if (typeof value === 'object') {
    return redactRecord(value as Record<string, unknown>, depth);
  }
  return String(value);
}
