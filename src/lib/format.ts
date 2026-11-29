import type { EventSeverity, IssueStatus, InvestigationStatus, WorkspaceRole } from '../shared/types';

export function formatRelativeTime(iso: string): string {
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return iso;
  const diffSec = Math.floor((Date.now() - ts) / 1000);
  if (diffSec < 10) return 'just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 30) return `${diffDay}d ago`;
  return new Date(ts).toISOString().slice(0, 10);
}

export function formatUtcTimestamp(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return dt.toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
}

export function formatNumber(n: number): string {
  return new Intl.NumberFormat('en-US').format(n);
}

export const SEVERITY_META: Record<
  EventSeverity,
  { label: string; textClass: string; bgClass: string; borderClass: string; barColor: string }
> = {
  fatal: {
    label: 'Fatal',
    textClass: 'text-[#8F2424] dark:text-[#F28B82]',
    bgClass: 'bg-[#B83B3B]/10 dark:bg-[#E06C6C]/15',
    borderClass: 'border-[#B83B3B]/35 dark:border-[#E06C6C]/35',
    barColor: '#B83B3B',
  },
  error: {
    label: 'Error',
    textClass: 'text-[#A63A3A] dark:text-[#EB827D]',
    bgClass: 'bg-[#C44545]/10 dark:bg-[#E06C6C]/12',
    borderClass: 'border-[#C44545]/30 dark:border-[#E06C6C]/30',
    barColor: '#C44545',
  },
  warning: {
    label: 'Warning',
    textClass: 'text-[#8A5A10] dark:text-[#E5B567]',
    bgClass: 'bg-[#B7791F]/10 dark:bg-[#D69E2E]/15',
    borderClass: 'border-[#B7791F]/30 dark:border-[#D69E2E]/30',
    barColor: '#B7791F',
  },
  info: {
    label: 'Info',
    textClass: 'text-[#39576B] dark:text-[#8FB4CE]',
    bgClass: 'bg-[#4A6B82]/10 dark:bg-[#7EA3BD]/15',
    borderClass: 'border-[#4A6B82]/30 dark:border-[#7EA3BD]/30',
    barColor: '#4A6B82',
  },
};

export const ISSUE_STATUS_META: Record<
  IssueStatus,
  { label: string; textClass: string; bgClass: string; borderClass: string }
> = {
  NEW: {
    label: 'New',
    textClass: 'text-[#965035] dark:text-[#DDA088]',
    bgClass: 'bg-[#B76D50]/12 dark:bg-[#C47A5D]/18',
    borderClass: 'border-[#B76D50]/35 dark:border-[#C47A5D]/35',
  },
  UNRESOLVED: {
    label: 'Unresolved',
    textClass: 'text-[#A63A3A] dark:text-[#EB827D]',
    bgClass: 'bg-[#C44545]/10 dark:bg-[#E06C6C]/12',
    borderClass: 'border-[#C44545]/30 dark:border-[#E06C6C]/30',
  },
  RESOLVED: {
    label: 'Resolved',
    textClass: 'text-[#246344] dark:text-[#6EC497]',
    bgClass: 'bg-[#2F7D57]/10 dark:bg-[#48A878]/15',
    borderClass: 'border-[#2F7D57]/30 dark:border-[#48A878]/30',
  },
  IGNORED: {
    label: 'Ignored',
    textClass: 'text-[#555F5A] dark:text-[#A0AAA2]',
    bgClass: 'bg-[#69736D]/10 dark:bg-[#A0AAA2]/10',
    borderClass: 'border-[#69736D]/25 dark:border-[#A0AAA2]/25',
  },
};

export const INVESTIGATION_STATUS_LABELS: Record<InvestigationStatus, string> = {
  OPEN: 'Open',
  IN_PROGRESS: 'In Progress',
  MITIGATED: 'Mitigated',
  CLOSED: 'Closed',
};

export const ROLE_DESCRIPTIONS: Record<WorkspaceRole, string> = {
  OWNER: 'Full workspace control, billing/settings, members, projects, and keys',
  ADMIN: 'Manage projects, API keys, workspace settings, and non-owner members',
  MEMBER: 'View projects, inspect events, transition issues, and author investigations',
  VIEWER: 'Read-only access to dashboards, issues, events, and projects',
};
