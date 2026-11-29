import { useCallback, useEffect, useState } from 'react';
import { Activity, ChevronLeft, ChevronRight } from 'lucide-react';
import { motion } from 'motion/react';
import { EmptyState } from '../../components/shared/EmptyState';
import { SeverityBadge } from '../../components/shared/SeverityBadge';
import { SkeletonRows } from '../../components/shared/SkeletonRows';
import { useAuth } from '../../context/AuthContext';
import { api, ApiClientError } from '../../lib/api';
import { formatNumber, formatUtcTimestamp } from '../../lib/format';
import type { EventSeverity, LogEventDto, PaginatedResult } from '../../shared/types';

interface EventsViewProps {
  searchQuery: string;
  onInspectEvent: (event: LogEventDto) => void;
  onOpenIssue: (issueId: string) => void;
}

export function EventsView({
  searchQuery,
  onInspectEvent,
  onOpenIssue,
}: EventsViewProps) {
  const { token, activeWorkspace, selectedProjectId, timeRange } = useAuth();
  const [severity, setSeverity] = useState<EventSeverity | ''>('');
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<PaginatedResult<LogEventDto> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadEvents = useCallback(async () => {
    if (!token || !activeWorkspace) return;
    setLoading(true);
    setError(null);
    try {
      const res = await api.listEvents(token, activeWorkspace.id, {
        search: searchQuery.trim() || undefined,
        severity,
        projectId: selectedProjectId || undefined,
        timeRange,
        page,
        pageSize: 25,
      });
      setResult(res);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load events.');
    } finally {
      setLoading(false);
    }
  }, [token, activeWorkspace, searchQuery, severity, selectedProjectId, timeRange, page]);

  useEffect(() => {
    setPage(1);
  }, [searchQuery, severity, selectedProjectId, timeRange]);

  useEffect(() => {
    loadEvents();
  }, [loadEvents]);

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
      className="space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs text-[#69736D] dark:text-[#A0AAA2]">
          Individual ingested occurrences ordered newest first. Click any row to inspect payload &amp; stack trace.
        </div>

        <select
          value={severity}
          onChange={(e) => setSeverity(e.target.value as EventSeverity | '')}
          aria-label="Filter events by severity"
          className="px-2.5 py-1.5 text-xs bg-[#FFFFFF] dark:bg-[#171F1B] border border-[#DDE2DC] dark:border-[#2B3730] rounded-md"
        >
          <option value="">All severities</option>
          <option value="fatal">Fatal</option>
          <option value="error">Error</option>
          <option value="warning">Warning</option>
          <option value="info">Info</option>
        </select>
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
          icon={Activity}
          title="No events found"
          description="No event occurrences match the current filters or time range."
        />
      ) : (
        <>
          <div className="hidden md:block border border-[#DDE2DC] dark:border-[#2B3730] bg-[#FFFFFF] dark:bg-[#171F1B] rounded-md overflow-hidden">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#DDE2DC] dark:border-[#2B3730] bg-[#ECEEEA]/60 dark:bg-[#1E2823]/70 text-[11px] font-semibold text-[#69736D] dark:text-[#A0AAA2]">
                  <th className="py-2.5 px-4 w-44">Timestamp (UTC)</th>
                  <th className="py-2.5 px-3 w-24">Severity</th>
                  <th className="py-2.5 px-3">Message</th>
                  <th className="py-2.5 px-3 w-40">Project</th>
                  <th className="py-2.5 px-4 w-44 text-right">Issue</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DDE2DC] dark:divide-[#2B3730] text-xs">
                {result.items.map((ev) => (
                  <tr
                    key={ev.id}
                    className="hover:bg-[#ECEEEA]/50 dark:hover:bg-[#1E2823]/55 transition-colors"
                  >
                    <td className="py-2 px-4 font-mono tabular-nums text-[11px] text-[#69736D] dark:text-[#A0AAA2] whitespace-nowrap">
                      {formatUtcTimestamp(ev.timestamp)}
                    </td>
                    <td className="py-2 px-3">
                      <SeverityBadge severity={ev.severity} />
                    </td>
                    <td className="py-2 px-3 max-w-md">
                      <button
                        type="button"
                        onClick={() => onInspectEvent(ev)}
                        className="text-left font-mono text-[#202724] dark:text-[#E9EEE9] hover:text-[#B76D50] dark:hover:text-[#C47A5D] truncate block w-full cursor-pointer"
                      >
                        {ev.exceptionType ? `${ev.exceptionType}: ` : ''}
                        {ev.message}
                      </button>
                    </td>
                    <td className="py-2 px-3 text-[#69736D] dark:text-[#A0AAA2] truncate">
                      {ev.projectName} · {ev.environment}
                    </td>
                    <td className="py-2 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => onOpenIssue(ev.errorGroupId)}
                        className="text-xs text-[#B76D50] dark:text-[#C47A5D] hover:underline font-mono cursor-pointer"
                      >
                        {ev.fingerprint.slice(0, 8)}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile Stream */}
          <div className="md:hidden space-y-2.5">
            {result.items.map((ev) => (
              <button
                key={ev.id}
                type="button"
                onClick={() => onInspectEvent(ev)}
                className="w-full text-left border border-[#DDE2DC] dark:border-[#2B3730] bg-[#FFFFFF] dark:bg-[#171F1B] rounded-md p-3.5 space-y-1.5 cursor-pointer"
              >
                <div className="flex items-center justify-between gap-2">
                  <SeverityBadge severity={ev.severity} />
                  <span className="text-[11px] font-mono tabular-nums text-[#69736D] dark:text-[#A0AAA2]">
                    {formatUtcTimestamp(ev.timestamp)}
                  </span>
                </div>
                <div className="text-xs font-mono text-[#202724] dark:text-[#E9EEE9] break-words">
                  {ev.message}
                </div>
                <div className="text-[11px] text-[#69736D] dark:text-[#A0AAA2]">
                  {ev.projectName} · {ev.environment}
                </div>
              </button>
            ))}
          </div>

          <div className="flex items-center justify-between text-xs text-[#69736D] dark:text-[#A0AAA2]">
            <span className="tabular-nums">
              Page {result.page} of {result.totalPages} ({formatNumber(result.total)} events)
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
