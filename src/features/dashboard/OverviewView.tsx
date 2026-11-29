import { useCallback, useEffect, useState } from 'react';
import { Activity, AlertCircle, ArrowRight, FolderGit2 } from 'lucide-react';
import { motion } from 'motion/react';
import { EmptyState } from '../../components/shared/EmptyState';
import { EventVolumeChart } from '../../components/shared/EventVolumeChart';
import { SeverityBadge } from '../../components/shared/SeverityBadge';
import { SkeletonRows } from '../../components/shared/SkeletonRows';
import { StatusTag } from '../../components/shared/StatusTag';
import { useAuth } from '../../context/AuthContext';
import { api, ApiClientError } from '../../lib/api';
import { formatNumber, formatRelativeTime, SEVERITY_META } from '../../lib/format';
import type { DashboardSummaryDto, LogEventDto } from '../../shared/types';
import type { NavSection } from '../../components/layout/AppShell';

interface OverviewViewProps {
  onOpenIssue: (issueId: string) => void;
  onInspectEvent: (event: LogEventDto) => void;
  onNavigate: (section: NavSection) => void;
}

export function OverviewView({
  onOpenIssue,
  onInspectEvent,
  onNavigate,
}: OverviewViewProps) {
  const { token, activeWorkspace, selectedProjectId, timeRange } = useAuth();
  const [data, setData] = useState<DashboardSummaryDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!token || !activeWorkspace) return;
    setLoading(true);
    setError(null);
    try {
      const summary = await api.getDashboard(
        token,
        activeWorkspace.id,
        timeRange,
        selectedProjectId || undefined
      );
      setData(summary);
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : 'Unable to load dashboard summary.'
      );
    } finally {
      setLoading(false);
    }
  }, [token, activeWorkspace, timeRange, selectedProjectId]);

  useEffect(() => {
    load();
  }, [load]);

  if (loading && !data) {
    return (
      <div className="space-y-4">
        <div className="h-20 border border-[#DDE2DC] dark:border-[#2B3730] bg-[#FFFFFF] dark:bg-[#171F1B] rounded-md animate-pulse" />
        <SkeletonRows rows={6} />
      </div>
    );
  }

  if (error) {
    return (
      <div
        role="alert"
        className="border border-[#B83B3B]/35 bg-[#B83B3B]/10 text-[#8F2424] dark:text-[#F28B82] rounded-md p-4 text-xs flex items-center justify-between gap-4"
      >
        <span>{error}</span>
        <button
          type="button"
          onClick={load}
          className="px-3 py-1.5 border border-current rounded-sm font-medium cursor-pointer"
        >
          Retry
        </button>
      </div>
    );
  }

  if (!data) return null;

  const hasProjects = data.projectSummaries.length > 0;
  const maxSeverityCount = Math.max(
    ...data.severityDistribution.map((s) => s.count),
    1
  );

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
      className="space-y-5"
    >
      {/* Compact 4-Metric Strip */}
      <section aria-label="Operational summary">
        <div className="grid grid-cols-2 lg:grid-cols-4 border border-[#DDE2DC] dark:border-[#2B3730] bg-[#FFFFFF] dark:bg-[#171F1B] rounded-md divide-y lg:divide-y-0 lg:divide-x divide-[#DDE2DC] dark:divide-[#2B3730]">
          <div className="p-4">
            <div className="text-xs text-[#69736D] dark:text-[#A0AAA2] mb-1">
              Total Events ({timeRange})
            </div>
            <div className="text-xl font-semibold font-mono tabular-nums text-[#202724] dark:text-[#E9EEE9]">
              {formatNumber(data.metrics.totalEvents)}
            </div>
          </div>
          <div className="p-4 border-l border-[#DDE2DC] dark:border-[#2B3730] lg:border-l-0">
            <div className="text-xs text-[#69736D] dark:text-[#A0AAA2] mb-1">
              Error Occurrences
            </div>
            <div className="text-xl font-semibold font-mono tabular-nums text-[#A63A3A] dark:text-[#EB827D]">
              {formatNumber(data.metrics.errorOccurrences)}
            </div>
          </div>
          <div className="p-4">
            <div className="text-xs text-[#69736D] dark:text-[#A0AAA2] mb-1">
              Unresolved Issues
            </div>
            <div className="text-xl font-semibold font-mono tabular-nums text-[#202724] dark:text-[#E9EEE9]">
              {formatNumber(data.metrics.unresolvedIssues)}
            </div>
          </div>
          <div className="p-4 border-l border-[#DDE2DC] dark:border-[#2B3730] lg:border-l-0">
            <div className="text-xs text-[#69736D] dark:text-[#A0AAA2] mb-1">
              New Issues ({timeRange})
            </div>
            <div className="text-xl font-semibold font-mono tabular-nums text-[#B76D50] dark:text-[#C47A5D]">
              {formatNumber(data.metrics.newlyCreatedIssues)}
            </div>
          </div>
        </div>
      </section>

      {!hasProjects ? (
        <EmptyState
          icon={FolderGit2}
          title="No projects connected to this workspace"
          description="Create your first project and generate an ingestion API key to begin capturing production errors and structured events."
          actionLabel="Create project"
          onAction={() => onNavigate('projects')}
        />
      ) : (
        <>
          {/* Volume Chart + Severity & Project Health */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
            <div className="xl:col-span-8">
              <EventVolumeChart buckets={data.eventVolume} />
            </div>

            <div className="xl:col-span-4 border border-[#DDE2DC] dark:border-[#2B3730] bg-[#FFFFFF] dark:bg-[#171F1B] rounded-md p-4 flex flex-col justify-between gap-4">
              <div>
                <h2 className="text-sm font-semibold text-[#202724] dark:text-[#E9EEE9] mb-3">
                  Severity Distribution
                </h2>
                <div className="space-y-2.5">
                  {data.severityDistribution.map((item) => {
                    const meta = SEVERITY_META[item.severity];
                    const widthPct = Math.round((item.count / maxSeverityCount) * 100);
                    return (
                      <div key={item.severity} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className={`font-medium ${meta.textClass}`}>
                            {meta.label}
                          </span>
                          <span className="font-mono tabular-nums text-[#202724] dark:text-[#E9EEE9]">
                            {formatNumber(item.count)}
                          </span>
                        </div>
                        <div className="h-1.5 w-full bg-[#ECEEEA] dark:bg-[#1E2823] rounded-xs overflow-hidden">
                          <div
                            className="h-full rounded-xs transition-all duration-300"
                            style={{
                              width: `${item.count > 0 ? Math.max(4, widthPct) : 0}%`,
                              backgroundColor: meta.barColor,
                            }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="pt-3 border-t border-[#DDE2DC] dark:border-[#2B3730]">
                <div className="flex items-center justify-between mb-2">
                  <h3 className="text-xs font-semibold text-[#202724] dark:text-[#E9EEE9]">
                    Project Summaries
                  </h3>
                  <button
                    type="button"
                    onClick={() => onNavigate('projects')}
                    className="text-xs text-[#B76D50] dark:text-[#C47A5D] hover:underline cursor-pointer"
                  >
                    Manage
                  </button>
                </div>
                <ul className="space-y-2">
                  {data.projectSummaries.slice(0, 4).map((proj) => (
                    <li
                      key={proj.projectId}
                      className="flex items-center justify-between text-xs gap-2"
                    >
                      <div className="min-w-0 truncate">
                        <span className="font-medium text-[#202724] dark:text-[#E9EEE9]">
                          {proj.name}
                        </span>
                        <span className="text-[#69736D] dark:text-[#A0AAA2] ml-1.5">
                          · {proj.environment}
                        </span>
                      </div>
                      <span className="font-mono tabular-nums text-[#69736D] dark:text-[#A0AAA2] shrink-0">
                        {proj.unresolvedIssues} open / {proj.eventCount} ev
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>

          {/* Recently Active Issues & Recent Events */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
            {/* Recently Active Issues */}
            <section className="xl:col-span-7 border border-[#DDE2DC] dark:border-[#2B3730] bg-[#FFFFFF] dark:bg-[#171F1B] rounded-md overflow-hidden">
              <div className="px-4 py-3 border-b border-[#DDE2DC] dark:border-[#2B3730] flex items-center justify-between">
                <h2 className="text-sm font-semibold text-[#202724] dark:text-[#E9EEE9]">
                  Recently Active Issues
                </h2>
                <button
                  type="button"
                  onClick={() => onNavigate('issues')}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#B76D50] dark:text-[#C47A5D] hover:underline cursor-pointer"
                >
                  All issues
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>

              {data.recentIssues.length === 0 ? (
                <div className="p-8 text-center text-xs text-[#69736D] dark:text-[#A0AAA2]">
                  No issues recorded yet. Send an event to a project key to see grouped issues here.
                </div>
              ) : (
                <ul className="divide-y divide-[#DDE2DC] dark:divide-[#2B3730]">
                  {data.recentIssues.map((issue) => (
                    <li key={issue.id}>
                      <button
                        type="button"
                        onClick={() => onOpenIssue(issue.id)}
                        className="w-full px-4 py-2.5 text-left hover:bg-[#ECEEEA]/55 dark:hover:bg-[#1E2823]/60 transition-colors flex items-center justify-between gap-3 cursor-pointer"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 mb-1">
                            <SeverityBadge severity={issue.severity} />
                            <StatusTag status={issue.status} />
                            <span className="text-xs text-[#69736D] dark:text-[#A0AAA2] truncate">
                              {issue.projectName} · {issue.projectEnvironment}
                            </span>
                          </div>
                          <div className="text-xs font-medium text-[#202724] dark:text-[#E9EEE9] truncate">
                            {issue.title}
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="text-xs font-mono font-semibold tabular-nums text-[#202724] dark:text-[#E9EEE9]">
                            {formatNumber(issue.occurrenceCount)}
                          </div>
                          <div className="text-[11px] font-mono tabular-nums text-[#69736D] dark:text-[#A0AAA2]">
                            {formatRelativeTime(issue.lastSeenAt)}
                          </div>
                        </div>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {/* Recent Events */}
            <section className="xl:col-span-5 border border-[#DDE2DC] dark:border-[#2B3730] bg-[#FFFFFF] dark:bg-[#171F1B] rounded-md overflow-hidden">
              <div className="px-4 py-3 border-b border-[#DDE2DC] dark:border-[#2B3730] flex items-center justify-between">
                <h2 className="text-sm font-semibold text-[#202724] dark:text-[#E9EEE9]">
                  Recent Events
                </h2>
                <button
                  type="button"
                  onClick={() => onNavigate('events')}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#B76D50] dark:text-[#C47A5D] hover:underline cursor-pointer"
                >
                  Explore stream
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>

              {data.recentEvents.length === 0 ? (
                <div className="p-8 text-center">
                  <Activity className="w-5 h-5 mx-auto mb-2 text-[#69736D] dark:text-[#A0AAA2]" aria-hidden="true" />
                  <p className="text-xs text-[#69736D] dark:text-[#A0AAA2]">
                    No events in the selected period.
                  </p>
                </div>
              ) : (
                <ul className="divide-y divide-[#DDE2DC] dark:divide-[#2B3730]">
                  {data.recentEvents.map((ev) => (
                    <li key={ev.id}>
                      <button
                        type="button"
                        onClick={() => onInspectEvent(ev)}
                        className="w-full px-4 py-2.5 text-left hover:bg-[#ECEEEA]/55 dark:hover:bg-[#1E2823]/60 transition-colors flex items-start justify-between gap-3 cursor-pointer"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 mb-0.5">
                            <SeverityBadge severity={ev.severity} />
                            <span className="text-[11px] font-mono text-[#69736D] dark:text-[#A0AAA2] truncate">
                              {ev.projectName}
                            </span>
                          </div>
                          <div className="text-xs text-[#202724] dark:text-[#E9EEE9] truncate font-mono">
                            {ev.message}
                          </div>
                        </div>
                        <span className="text-[11px] font-mono tabular-nums text-[#69736D] dark:text-[#A0AAA2] shrink-0 pt-0.5">
                          {formatRelativeTime(ev.timestamp)}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </>
      )}
    </motion.div>
  );
}
