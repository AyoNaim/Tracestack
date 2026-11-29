import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, ChevronLeft, ChevronRight } from 'lucide-react';
import { motion } from 'motion/react';
import { EmptyState } from '../../components/shared/EmptyState';
import { SeverityBadge } from '../../components/shared/SeverityBadge';
import { SkeletonRows } from '../../components/shared/SkeletonRows';
import { StatusTag } from '../../components/shared/StatusTag';
import { useAuth } from '../../context/AuthContext';
import { api, ApiClientError } from '../../lib/api';
import { formatNumber, formatRelativeTime } from '../../lib/format';
import type {
  ErrorGroupDto,
  EventSeverity,
  IssueStatus,
  PaginatedResult,
} from '../../shared/types';

interface IssuesViewProps {
  searchQuery: string;
  onOpenIssue: (issueId: string) => void;
}

const STATUS_TABS: Array<{ value: IssueStatus | ''; label: string }> = [
  { value: '', label: 'All' },
  { value: 'NEW', label: 'New' },
  { value: 'UNRESOLVED', label: 'Unresolved' },
  { value: 'RESOLVED', label: 'Resolved' },
  { value: 'IGNORED', label: 'Ignored' },
];

export function IssuesView({ searchQuery, onOpenIssue }: IssuesViewProps) {
  const { token, activeWorkspace, selectedProjectId, timeRange } = useAuth();
  const [statusFilter, setStatusFilter] = useState<IssueStatus | ''>('');
  const [severityFilter, setSeverityFilter] = useState<EventSeverity | ''>('');
  const [sort, setSort] = useState<'lastSeen' | 'firstSeen' | 'occurrences'>('lastSeen');
  const [page, setPage] = useState(1);

  const [result, setResult] = useState<PaginatedResult<ErrorGroupDto> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const canMutate =
    activeWorkspace?.role === 'OWNER' ||
    activeWorkspace?.role === 'ADMIN' ||
    activeWorkspace?.role === 'MEMBER';

  const loadIssues = useCallback(async () => {
    if (!token || !activeWorkspace) return;
    setLoading(true);
    setError(null);
    try {
      const res = await api.listIssues(token, activeWorkspace.id, {
        search: searchQuery.trim() || undefined,
        severity: severityFilter,
        status: statusFilter,
        projectId: selectedProjectId || undefined,
        timeRange,
        sort,
        page,
        pageSize: 15,
      });
      setResult(res);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load issues.');
    } finally {
      setLoading(false);
    }
  }, [
    token,
    activeWorkspace,
    searchQuery,
    severityFilter,
    statusFilter,
    selectedProjectId,
    timeRange,
    sort,
    page,
  ]);

  useEffect(() => {
    setPage(1);
  }, [searchQuery, severityFilter, statusFilter, selectedProjectId, timeRange, sort]);

  useEffect(() => {
    loadIssues();
  }, [loadIssues]);

  const handleQuickTransition = async (issueId: string, nextStatus: IssueStatus) => {
    if (!token || !activeWorkspace || updatingId) return;
    setUpdatingId(issueId);
    try {
      await api.transitionIssueStatus(token, activeWorkspace.id, issueId, nextStatus);
      await loadIssues();
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : 'Failed to update issue status.'
      );
    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
      className="space-y-4"
    >
      {/* Filter Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          className="flex flex-wrap items-center gap-1 p-1 bg-[#ECEEEA] dark:bg-[#1E2823] rounded-md"
          role="tablist"
          aria-label="Filter by issue status"
        >
          {STATUS_TABS.map((tab) => (
            <button
              key={tab.label}
              type="button"
              role="tab"
              aria-selected={statusFilter === tab.value}
              onClick={() => setStatusFilter(tab.value)}
              className={`px-3 py-1.5 text-xs font-medium rounded-sm transition-colors cursor-pointer whitespace-nowrap ${
                statusFilter === tab.value
                  ? 'bg-[#FFFFFF] dark:bg-[#171F1B] text-[#202724] dark:text-[#E9EEE9] shadow-2xs'
                  : 'text-[#69736D] dark:text-[#A0AAA2] hover:text-[#202724] dark:hover:text-[#E9EEE9]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <select
            value={severityFilter}
            onChange={(e) => setSeverityFilter(e.target.value as EventSeverity | '')}
            aria-label="Filter by severity"
            className="px-2.5 py-1.5 text-xs bg-[#FFFFFF] dark:bg-[#171F1B] border border-[#DDE2DC] dark:border-[#2B3730] rounded-md"
          >
            <option value="">All severities</option>
            <option value="fatal">Fatal</option>
            <option value="error">Error</option>
            <option value="warning">Warning</option>
            <option value="info">Info</option>
          </select>

          <select
            value={sort}
            onChange={(e) =>
              setSort(e.target.value as 'lastSeen' | 'firstSeen' | 'occurrences')
            }
            aria-label="Sort issues"
            className="px-2.5 py-1.5 text-xs bg-[#FFFFFF] dark:bg-[#171F1B] border border-[#DDE2DC] dark:border-[#2B3730] rounded-md"
          >
            <option value="lastSeen">Sort: Last seen</option>
            <option value="occurrences">Sort: Occurrences</option>
            <option value="firstSeen">Sort: First seen</option>
          </select>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="px-4 py-2.5 text-xs text-[#8F2424] dark:text-[#F28B82] bg-[#B83B3B]/10 border border-[#B83B3B]/30 rounded-md"
        >
          {error}
        </div>
      )}

      {loading && !result ? (
        <SkeletonRows rows={8} />
      ) : !result || result.items.length === 0 ? (
        <EmptyState
          icon={AlertCircle}
          title="No matching issues"
          description="No error groups match the current search and filter criteria."
          actionLabel={
            statusFilter || severityFilter || searchQuery ? 'Reset filters' : undefined
          }
          onAction={
            statusFilter || severityFilter || searchQuery
              ? () => {
                  setStatusFilter('');
                  setSeverityFilter('');
                }
              : undefined
          }
        />
      ) : (
        <>
          {/* Desktop Table */}
          <div className="hidden md:block border border-[#DDE2DC] dark:border-[#2B3730] bg-[#FFFFFF] dark:bg-[#171F1B] rounded-md overflow-hidden">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#DDE2DC] dark:border-[#2B3730] bg-[#ECEEEA]/60 dark:bg-[#1E2823]/70 text-[11px] font-semibold text-[#69736D] dark:text-[#A0AAA2]">
                  <th className="py-2.5 px-4 w-24">Severity</th>
                  <th className="py-2.5 px-3">Issue &amp; Project</th>
                  <th className="py-2.5 px-3 w-28">Status</th>
                  <th className="py-2.5 px-3 text-right w-24">Events</th>
                  <th className="py-2.5 px-3 text-right w-28">First Seen</th>
                  <th className="py-2.5 px-3 text-right w-28">Last Seen</th>
                  {canMutate && <th className="py-2.5 px-4 text-right w-32">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DDE2DC] dark:divide-[#2B3730] text-xs">
                {result.items.map((issue) => (
                  <tr
                    key={issue.id}
                    className="hover:bg-[#ECEEEA]/50 dark:hover:bg-[#1E2823]/55 transition-colors"
                  >
                    <td className="py-2.5 px-4 align-middle">
                      <SeverityBadge severity={issue.severity} />
                    </td>
                    <td className="py-2.5 px-3 align-middle max-w-md">
                      <button
                        type="button"
                        onClick={() => onOpenIssue(issue.id)}
                        className="text-left group cursor-pointer block w-full"
                      >
                        <div className="font-medium text-[#202724] dark:text-[#E9EEE9] group-hover:text-[#B76D50] dark:group-hover:text-[#C47A5D] truncate">
                          {issue.title}
                        </div>
                        <div className="text-[11px] text-[#69736D] dark:text-[#A0AAA2] mt-0.5 truncate">
                          {issue.projectName} · {issue.projectEnvironment} ·{' '}
                          <span className="font-mono">{issue.fingerprint.slice(0, 10)}</span>
                        </div>
                      </button>
                    </td>
                    <td className="py-2.5 px-3 align-middle">
                      <StatusTag status={issue.status} />
                    </td>
                    <td className="py-2.5 px-3 align-middle text-right font-mono font-semibold tabular-nums">
                      {formatNumber(issue.occurrenceCount)}
                    </td>
                    <td className="py-2.5 px-3 align-middle text-right font-mono tabular-nums text-[#69736D] dark:text-[#A0AAA2]">
                      {formatRelativeTime(issue.firstSeenAt)}
                    </td>
                    <td className="py-2.5 px-3 align-middle text-right font-mono tabular-nums text-[#69736D] dark:text-[#A0AAA2]">
                      {formatRelativeTime(issue.lastSeenAt)}
                    </td>
                    {canMutate && (
                      <td className="py-2.5 px-4 align-middle text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {issue.status !== 'RESOLVED' ? (
                            <button
                              type="button"
                              disabled={updatingId === issue.id}
                              onClick={() => handleQuickTransition(issue.id, 'RESOLVED')}
                              className="px-2 py-1 text-[11px] font-medium border border-[#DDE2DC] dark:border-[#2B3730] hover:border-[#2F7D57] text-[#202724] dark:text-[#E9EEE9] rounded-sm cursor-pointer disabled:opacity-50"
                            >
                              Resolve
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={updatingId === issue.id}
                              onClick={() => handleQuickTransition(issue.id, 'UNRESOLVED')}
                              className="px-2 py-1 text-[11px] font-medium border border-[#DDE2DC] dark:border-[#2B3730] hover:border-[#B76D50] text-[#202724] dark:text-[#E9EEE9] rounded-sm cursor-pointer disabled:opacity-50"
                            >
                              Reopen
                            </button>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile Card List (Intuitive mobile layout without shrinking tables) */}
          <div className="md:hidden space-y-2.5">
            {result.items.map((issue) => (
              <div
                key={issue.id}
                className="border border-[#DDE2DC] dark:border-[#2B3730] bg-[#FFFFFF] dark:bg-[#171F1B] rounded-md p-3.5 space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <SeverityBadge severity={issue.severity} />
                    <StatusTag status={issue.status} />
                  </div>
                  <span className="text-xs font-mono font-semibold tabular-nums">
                    {formatNumber(issue.occurrenceCount)} events
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => onOpenIssue(issue.id)}
                  className="text-left w-full cursor-pointer"
                >
                  <div className="text-sm font-medium text-[#202724] dark:text-[#E9EEE9] break-words">
                    {issue.title}
                  </div>
                  <div className="text-xs text-[#69736D] dark:text-[#A0AAA2] mt-1">
                    {issue.projectName} · {issue.projectEnvironment} · Last seen{' '}
                    {formatRelativeTime(issue.lastSeenAt)}
                  </div>
                </button>

                {canMutate && (
                  <div className="pt-2 border-t border-[#DDE2DC] dark:border-[#2B3730] flex items-center justify-end gap-2">
                    {issue.status !== 'RESOLVED' ? (
                      <button
                        type="button"
                        disabled={updatingId === issue.id}
                        onClick={() => handleQuickTransition(issue.id, 'RESOLVED')}
                        className="px-3 py-1.5 text-xs font-medium border border-[#DDE2DC] dark:border-[#2B3730] rounded-sm cursor-pointer"
                      >
                        Resolve
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={updatingId === issue.id}
                        onClick={() => handleQuickTransition(issue.id, 'UNRESOLVED')}
                        className="px-3 py-1.5 text-xs font-medium border border-[#DDE2DC] dark:border-[#2B3730] rounded-sm cursor-pointer"
                      >
                        Reopen
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onOpenIssue(issue.id)}
                      className="px-3 py-1.5 text-xs font-medium text-white bg-[#B76D50] dark:bg-[#C47A5D] rounded-sm cursor-pointer"
                    >
                      Investigate
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>

          {/* Pagination */}
          <div className="flex items-center justify-between text-xs text-[#69736D] dark:text-[#A0AAA2] pt-1">
            <span className="tabular-nums">
              Showing page {result.page} of {result.totalPages} ({formatNumber(result.total)} issues)
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={result.page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-[#DDE2DC] dark:border-[#2B3730] bg-[#FFFFFF] dark:bg-[#171F1B] rounded-sm disabled:opacity-40 cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
                Prev
              </button>
              <button
                type="button"
                disabled={result.page >= result.totalPages}
                onClick={() => setPage((p) => Math.min(result.totalPages, p + 1))}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-[#DDE2DC] dark:border-[#2B3730] bg-[#FFFFFF] dark:bg-[#171F1B] rounded-sm disabled:opacity-40 cursor-pointer"
              >
                Next
                <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        </>
      )}
    </motion.div>
  );
}
