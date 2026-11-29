import crypto from 'node:crypto';
import type { StackFrame } from '../../shared/types.ts';

const LIBRARY_PATH_MARKERS = [
  'node_modules/',
  'node_modules\\',
  'node:internal/',
  'internal/modules/',
  'site-packages/',
  '/vendor/',
  'webpack://',
];

function isLibraryFrame(filename: string): boolean {
  const lower = filename.toLowerCase();
  return LIBRARY_PATH_MARKERS.some((marker) => lower.includes(marker));
}

/**
 * Parses common V8/Node/Browser stack trace lines into structured frames while
 * distinguishing application code frames from library/runtime frames.
 */
export function parseStackTrace(rawStack: string | null | undefined): StackFrame[] {
  if (!rawStack || typeof rawStack !== 'string') {
    return [];
  }

  const lines = rawStack
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .slice(0, 60);

  const frames: StackFrame[] = [];

  for (const line of lines) {
    // Match: at functionName (filename:line:col)
    const v8Paren = line.match(/^at\s+(.+?)\s+\((.+?):(\d+):(\d+)\)$/);
    if (v8Paren) {
      const [, fnName, filename, lineStr, colStr] = v8Paren;
      frames.push({
        functionName: fnName,
        filename,
        line: Number.parseInt(lineStr, 10),
        column: Number.parseInt(colStr, 10),
        inApp: !isLibraryFrame(filename),
        raw: line,
      });
      continue;
    }

    // Match: at filename:line:col
    const v8Direct = line.match(/^at\s+(.+?):(\d+):(\d+)$/);
    if (v8Direct) {
      const [, filename, lineStr, colStr] = v8Direct;
      frames.push({
        functionName: '<anonymous>',
        filename,
        line: Number.parseInt(lineStr, 10),
        column: Number.parseInt(colStr, 10),
        inApp: !isLibraryFrame(filename),
        raw: line,
      });
      continue;
    }

    // Match: fn@filename:line:col (Firefox / Safari)
    const safariMatch = line.match(/^([^@]+)@(.+?):(\d+):(\d+)$/);
    if (safariMatch) {
      const [, fnName, filename, lineStr, colStr] = safariMatch;
      frames.push({
        functionName: fnName || '<anonymous>',
        filename,
        line: Number.parseInt(lineStr, 10),
        column: Number.parseInt(colStr, 10),
        inApp: !isLibraryFrame(filename),
        raw: line,
      });
      continue;
    }

    // Match: File "path.py", line 42, in func_name
    const pyMatch = line.match(/^File\s+"(.+?)",\s+line\s+(\d+),\s+in\s+(.+)$/);
    if (pyMatch) {
      const [, filename, lineStr, fnName] = pyMatch;
      frames.push({
        functionName: fnName,
        filename,
        line: Number.parseInt(lineStr, 10),
        column: null,
        inApp: !isLibraryFrame(filename),
        raw: line,
      });
    }
  }

  return frames;
}

/**
 * Normalizes transient identifiers (UUIDs, hex pointers, IPs, numeric IDs, ISO
 * timestamps) so identical errors group reliably without collapsing distinct
 * error types or failure sites.
 */
export function normalizeErrorMessage(message: string): string {
  return message
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, '<uuid>')
    .replace(/\b\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z?\b/g, '<timestamp>')
    .replace(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, '<ip>')
    .replace(/\b0x[0-9a-f]+\b/gi, '<hex>')
    .replace(/\b\d{4,}\b/g, '<num>')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface FingerprintInput {
  projectId: string;
  exceptionType: string | null;
  message: string;
  frames: StackFrame[];
  explicitFingerprint?: string | null;
}

/**
 * Produces a deterministic, project-scoped SHA-256 fingerprint for issue grouping.
 * - Uses explicit client fingerprint if supplied.
 * - Otherwise prefers projectId + exceptionType + top in-app frame (filename + function + line)
 *   + normalized message prefix so unrelated errors with similar wording stay separate.
 * - Falls back cleanly when stack traces are absent.
 */
export function computeDeterministicFingerprint(input: FingerprintInput): string {
  const parts: string[] = [`project:${input.projectId}`];

  if (input.explicitFingerprint && input.explicitFingerprint.trim().length > 0) {
    parts.push(`explicit:${input.explicitFingerprint.trim()}`);
  } else {
    const exc = (input.exceptionType || 'Error').trim();
    const normMsg = normalizeErrorMessage(input.message).slice(0, 180);
    const topInApp = input.frames.find((frame) => frame.inApp) ?? input.frames[0];

    parts.push(`type:${exc}`);
    if (topInApp) {
      parts.push(
        `frame:${topInApp.filename}:${topInApp.functionName}:${topInApp.line ?? '0'}`
      );
    }
    parts.push(`msg:${normMsg}`);
  }

  return crypto.createHash('sha256').update(parts.join('|'), 'utf8').digest('hex').slice(0, 32);
}

export function buildIssueTitle(exceptionType: string | null, message: string): string {
  const cleanMsg = message.split('\n')[0].trim();
  const base = exceptionType && exceptionType.trim().length > 0
    ? `${exceptionType.trim()}: ${cleanMsg}`
    : cleanMsg;
  return base.length > 140 ? `${base.slice(0, 137)}...` : base;
}
