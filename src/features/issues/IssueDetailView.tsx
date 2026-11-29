import React, { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, CheckCircle2, EyeOff, RotateCcw } from 'lucide-react';
import { motion } from 'motion/react';
import { EventVolumeChart } from '../../components/shared/EventVolumeChart';
import { MetadataInspector } from '../../components/shared/MetadataInspector';
import { SeverityBadge } from '../../components/shared/SeverityBadge';
import { SkeletonRows } from '../../components/shared/SkeletonRows';
import { StackTraceViewer } from '../../components/shared/StackTraceViewer';
import { StatusTag } from '../../components/shared/StatusTag';
import { useAuth } from '../../context/AuthContext';
import { api, ApiClientError } from '../../lib/api';
import {
  formatNumber,
  formatRelativeTime,
  formatUtcTimestamp,
  INVESTIGATION_STATUS_LABELS,
} from '../../lib/format';
import type {
  InvestigationStatus,
  IssueDetailDto,
  IssueStatus,
} from '../../shared/types';

interface IssueDetailViewProps {
  issueId: string;
  onBack: () => void;
}

export function IssueDetailView({ issueId, onBack }: IssueDetailViewProps) {
  const { token, activeWorkspace } = useAuth();
  const [detail, setDetail] = useState<IssueDetailDto | null>(null);
  const [selectedEventId, setSelectedEventId] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusBusy, setStatusBusy] = useState(false);

  // Investigation form state
  const [invStatus, setInvStatus] = useState<InvestigationStatus>('OPEN');
  const [invSummary, setInvSummary] = useState('');
  const [invRootCause, setInvRootCause] = useState('');
  const [invResolution, setInvResolution] = useState('');
  const [invSaving, setInvSaving] = useState(false);
  const [invMessage, setInvMessage] = useState<string | null>(null);

  // Comment state
  const [commentBody, setCommentBody] = useState('');
  const [commentBusy, setCommentBusy] = useState(false);

  const canMutate =
    activeWorkspace?.role === 'OWNER' ||
    activeWorkspace?.role === 'ADMIN' ||
    activeWorkspace?.role === 'MEMBER';

  const loadDetail = useCallback(async () => {
    if (!token || !activeWorkspace) return;
    setLoading(true);
    setError(null);
    try {
      const res = await api.getIssueDetail(token, activeWorkspace.id, issueId);
      setDetail(res);
      setSelectedEventId(
        (prev) =>
          (prev && res.recentEvents.some((e) => e.id === prev) ? prev : null) ??
          res.representativeEvent?.id ??
          res.recentEvents[0]?.id ??
          ''
      );
      if (res.investigation) {
        setInvStatus(res.investigation.status);
        setInvSummary(res.investigation.summary);
        setInvRootCause(res.investigation.rootCause);
        setInvResolution(res.investigation.resolutionNotes);
      } else {
        setInvStatus('OPEN');
        setInvSummary('');
        setInvRootCause('');
        setInvResolution('');
      }
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : 'Unable to load issue details.'
      );
    } finally {
      setLoading(false);
    }
  }, [token, activeWorkspace, issueId]);

  useEffect(() => {
    loadDetail();
  }, [loadDetail]);

  const handleTransition = async (nextStatus: IssueStatus) => {
    if (!token || !activeWorkspace || statusBusy) return;
    setStatusBusy(true);
    setError(null);
    try {
      await api.transitionIssueStatus(token, activeWorkspace.id, issueId, nextStatus);
      await loadDetail();
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : 'Failed to transition status.'
      );
    } finally {
      setStatusBusy(false);
    }
  };

  const handleSaveInvestigation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !activeWorkspace || invSaving) return;
    setInvSaving(true);
    setInvMessage(null);
    setError(null);
    try {
      await api.upsertInvestigation(token, activeWorkspace.id, issueId, {
        status: invStatus,
        summary: invSummary,
        rootCause: invRootCause,
        resolutionNotes: invResolution,
      });
      setInvMessage('Investigation saved.');
      await loadDetail();
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : 'Unable to save investigation.'
      );
    } finally {
      setInvSaving(false);
    }
  };

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !activeWorkspace || !commentBody.trim() || commentBusy) return;
    setCommentBusy(true);
    try {
      await api.addIssueComment(token, activeWorkspace.id, issueId, commentBody.trim());
      setCommentBody('');
      await loadDetail();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to add note.');
    } finally {
      setCommentBusy(false);
    }
  };

  if (loading && !detail) {
    return <SkeletonRows rows={8} />;
  }

  if (error && !detail) {
    return (
      <div className="space-y-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#69736D] hover:text-[#202724] dark:text-[#A0AAA2] dark:hover:text-[#E9EEE9] cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
          Back to issues
        </button>
        <div
          role="alert"
          className="p-4 border border-[#B83B3B]/35 bg-[#B83B3B]/10 text-[#8F2424] dark:text-[#F28B82] rounded-md text-xs"
        >
          {error}
        </div>
      </div>
    );
  }

  if (!detail) return null;

  const { issue, recentEvents, timeline, activities } = detail;
  const activeEvent =
    recentEvents.find((e) => e.id === selectedEventId) ??
    detail.representativeEvent ??
    null;

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
      className="space-y-5"
    >
      {/* Back + Header */}
      <div className="border border-[#DDE2DC] dark:border-[#2B3730] bg-[#FFFFFF] dark:bg-[#171F1B] rounded-md p-4 sm:p-5">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#69736D] hover:text-[#202724] dark:text-[#A0AAA2] dark:hover:text-[#E9EEE9] mb-3 cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
          Back to Issues
        </button>

        <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <SeverityBadge severity={issue.severity} />
              <StatusTag status={issue.status} />
              <span className="text-xs text-[#69736D] dark:text-[#A0AAA2]">
                {issue.projectName} · {issue.projectEnvironment}
              </span>
              <span className="text-xs font-mono text-[#69736D] dark:text-[#A0AAA2]">
                · fp:{issue.fingerprint.slice(0, 12)}
              </span>
            </div>

            <h1 className="text-lg sm:text-xl font-semibold text-[#202724] dark:text-[#E9EEE9] break-words">
              {issue.title}
            </h1>

            <div className="flex flex-wrap items-center gap-4 text-xs text-[#69736D] dark:text-[#A0AAA2] tabular-nums">
              <span>
                Occurrences:{' '}
                <strong className="font-mono text-[#202724] dark:text-[#E9EEE9]">
                  {formatNumber(issue.occurrenceCount)}
                </strong>
              </span>
              <span>
                First seen:{' '}
                <span className="font-mono">{formatRelativeTime(issue.firstSeenAt)}</span>
              </span>
              <span>
                Last seen:{' '}
                <span className="font-mono">{formatRelativeTime(issue.lastSeenAt)}</span>
              </span>
            </div>
          </div>

          {canMutate && (
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {issue.status !== 'RESOLVED' && (
                <button
                  type="button"
                  disabled={statusBusy}
                  onClick={() => handleTransition('RESOLVED')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#2F7D57] hover:bg-[#246344] rounded-md transition-colors cursor-pointer disabled:opacity-50"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                  Resolve
                </button>
              )}
              {issue.status !== 'UNRESOLVED' && issue.status !== 'NEW' && (
                <button
                  type="button"
                  disabled={statusBusy}
                  onClick={() => handleTransition('UNRESOLVED')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-[#DDE2DC] dark:border-[#2B3730] bg-[#FFFFFF] dark:bg-[#171F1B] hover:border-[#B76D50] rounded-md transition-colors cursor-pointer disabled:opacity-50"
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  Reopen
                </button>
              )}
              {issue.status !== 'IGNORED' && (
                <button
                  type="button"
                  disabled={statusBusy}
                  onClick={() => handleTransition('IGNORED')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-[#DDE2DC] dark:border-[#2B3730] text-[#69736D] dark:text-[#A0AAA2] hover:text-[#202724] dark:hover:text-[#E9EEE9] rounded-md transition-colors cursor-pointer disabled:opacity-50"
                >
                  <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                  Ignore
                </button>
              )}
            </div>
          )}
        </div>

        {error && (
          <div
            role="alert"
            className="mt-3 px-3 py-2 text-xs text-[#8F2424] dark:text-[#F28B82] bg-[#B83B3B]/10 rounded-md"
          >
            {error}
          </div>
        )}
      </div>

      {/* Main Split: Evidence (Left) + Structured Investigation & Supporting Metadata (Right) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <div className="xl:col-span-7 space-y-5">
          <EventVolumeChart
            buckets={timeline}
            height={150}
            title="Occurrence Timeline"
            unitLabel="Hourly occurrences"
          />

          {/* Occurrence Selector */}
          {recentEvents.length > 0 && (
            <div className="border border-[#DDE2DC] dark:border-[#2B3730] bg-[#FFFFFF] dark:bg-[#171F1B] rounded-md p-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs font-semibold text-[#202724] dark:text-[#E9EEE9]">
                Inspecting Occurrence
              </div>
              <select
                value={selectedEventId}
                onChange={(e) => setSelectedEventId(e.target.value)}
                aria-label="Select event occurrence to inspect"
                className="px-2.5 py-1.5 text-xs font-mono bg-[#F5F5F1] dark:bg-[#111714] border border-[#DDE2DC] dark:border-[#2B3730] rounded-md max-w-full"
              >
                {recentEvents.map((ev, i) => (
                  <option key={ev.id} value={ev.id}>
                    #{i + 1} · {formatUtcTimestamp(ev.timestamp)} ({ev.environment})
                  </option>
                ))}
              </select>
            </div>
          )}

          {activeEvent && (
            <>
              <div className="border border-[#DDE2DC] dark:border-[#2B3730] bg-[#FFFFFF] dark:bg-[#171F1B] rounded-md p-4">
                <div className="flex items-center justify-between text-xs text-[#69736D] dark:text-[#A0AAA2] mb-1.5">
                  <span>Event Message</span>
                  <span className="font-mono tabular-nums">
                    {formatUtcTimestamp(activeEvent.timestamp)}
                  </span>
                </div>
                <p className="text-sm font-mono text-[#202724] dark:text-[#E9EEE9] break-words">
                  {activeEvent.message}
                </p>
              </div>

              <StackTraceViewer
                frames={activeEvent.stackFrames}
                rawStack={activeEvent.stackTraceRaw}
              />

              <MetadataInspector title="Tags" data={activeEvent.tags} />
              <MetadataInspector title="Context" data={activeEvent.context} />
              <MetadataInspector title="Metadata" data={activeEvent.metadata} />
            </>
          )}
        </div>

        {/* Right Column: Structured Investigation & Activity */}
        <div className="xl:col-span-5 space-y-5">
          <section className="border border-[#DDE2DC] dark:border-[#2B3730] bg-[#FFFFFF] dark:bg-[#171F1B] rounded-md p-4">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-semibold text-[#202724] dark:text-[#E9EEE9]">
                Investigation Report
              </h2>
              {detail.investigation?.updatedAt && (
                <span className="text-[11px] font-mono text-[#69736D] dark:text-[#A0AAA2]">
                  Updated {formatRelativeTime(detail.investigation.updatedAt)}
                </span>
              )}
            </div>

            <form onSubmit={handleSaveInvestigation} className="space-y-3.5">
              <div>
                <label
                  htmlFor="inv-status"
                  className="block text-xs font-medium mb-1"
                >
                  Investigation state
                </label>
                <select
                  id="inv-status"
                  disabled={!canMutate}
                  value={invStatus}
                  onChange={(e) => setInvStatus(e.target.value as InvestigationStatus)}
                  className="w-full px-3 py-2 text-xs bg-[#F5F5F1] dark:bg-[#111714] border border-[#DDE2DC] dark:border-[#2B3730] rounded-md disabled:opacity-60"
                >
                  {(Object.keys(INVESTIGATION_STATUS_LABELS) as InvestigationStatus[]).map(
                    (st) => (
                      <option key={st} value={st}>
                        {INVESTIGATION_STATUS_LABELS[st]}
                      </option>
                    )
                  )}
                </select>
              </div>

              <div>
                <label
                  htmlFor="inv-summary"
                  className="block text-xs font-medium mb-1"
                >
                  Symptom &amp; impact summary
                </label>
                <textarea
                  id="inv-summary"
                  rows={2}
                  disabled={!canMutate}
                  value={invSummary}
                  onChange={(e) => setInvSummary(e.target.value)}
                  placeholder="Describe affected endpoints, blast radius, and onset..."
                  className="w-full px-3 py-2 text-xs bg-[#F5F5F1] dark:bg-[#111714] border border-[#DDE2DC] dark:border-[#2B3730] rounded-md disabled:opacity-60"
                />
              </div>

              <div>
                <label
                  htmlFor="inv-root-cause"
                  className="block text-xs font-medium mb-1"
                >
                  Verified root cause / evidence
                </label>
                <textarea
                  id="inv-root-cause"
                  rows={3}
                  disabled={!canMutate}
                  value={invRootCause}
                  onChange={(e) => setInvRootCause(e.target.value)}
                  placeholder="Document observed stack frame, query plan, or config evidence..."
                  className="w-full px-3 py-2 text-xs bg-[#F5F5F1] dark:bg-[#111714] border border-[#DDE2DC] dark:border-[#2B3730] rounded-md disabled:opacity-60"
                />
              </div>

              <div>
                <label
                  htmlFor="inv-resolution"
                  className="block text-xs font-medium mb-1"
                >
                  Remediation &amp; verification plan
                </label>
                <textarea
                  id="inv-resolution"
                  rows={2}
                  disabled={!canMutate}
                  value={invResolution}
                  onChange={(e) => setInvResolution(e.target.value)}
                  placeholder="PR link, rollback procedure, or verification steps..."
                  className="w-full px-3 py-2 text-xs bg-[#F5F5F1] dark:bg-[#111714] border border-[#DDE2DC] dark:border-[#2B3730] rounded-md disabled:opacity-60"
                />
              </div>

              {invMessage && (
                <div className="text-xs text-[#246344] dark:text-[#6EC497]">
                  {invMessage}
                </div>
              )}

              {canMutate && (
                <button
                  type="submit"
                  disabled={invSaving}
                  className="w-full px-4 py-2 text-xs font-semibold text-white bg-[#B76D50] hover:bg-[#9F5B40] dark:bg-[#C47A5D] dark:hover:bg-[#D48B6E] rounded-md transition-colors cursor-pointer disabled:opacity-50"
                >
                  {invSaving ? 'Saving...' : 'Save investigation'}
                </button>
              )}
            </form>
          </section>

          {/* Notes & Activity Feed */}
          <section className="border border-[#DDE2DC] dark:border-[#2B3730] bg-[#FFFFFF] dark:bg-[#171F1B] rounded-md p-4 space-y-3">
            <h2 className="text-sm font-semibold text-[#202724] dark:text-[#E9EEE9]">
              Notes &amp; Activity History
            </h2>

            {canMutate && (
              <form onSubmit={handleAddComment} className="flex gap-2">
                <input
                  type="text"
                  value={commentBody}
                  onChange={(e) => setCommentBody(e.target.value)}
                  placeholder="Add an investigation note..."
                  aria-label="Add investigation note"
                  className="flex-1 min-w-0 px-3 py-1.5 text-xs bg-[#F5F5F1] dark:bg-[#111714] border border-[#DDE2DC] dark:border-[#2B3730] rounded-md"
                />
                <button
                  type="submit"
                  disabled={commentBusy || !commentBody.trim()}
                  className="px-3 py-1.5 text-xs font-medium bg-[#ECEEEA] dark:bg-[#1E2823] hover:bg-[#DDE2DC] dark:hover:bg-[#2B3730] rounded-md cursor-pointer disabled:opacity-50 whitespace-nowrap"
                >
                  Post
                </button>
              </form>
            )}

            {activities.length === 0 ? (
              <p className="text-xs text-[#69736D] dark:text-[#A0AAA2]">
                No activity recorded on this issue yet.
              </p>
            ) : (
              <ul className="divide-y divide-[#DDE2DC] dark:divide-[#2B3730]">
                {activities.map((act) => (
                  <li key={act.id} className="py-2.5 text-xs">
                    <div className="flex items-center justify-between gap-2 mb-0.5">
                      <span className="font-medium text-[#202724] dark:text-[#E9EEE9]">
                        {act.actorName}
                      </span>
                      <span className="text-[11px] font-mono tabular-nums text-[#69736D] dark:text-[#A0AAA2]">
                        {formatRelativeTime(act.createdAt)}
                      </span>
                    </div>
                    <p className="text-[#69736D] dark:text-[#A0AAA2] break-words">
                      {act.detail}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </motion.div>
  );
}
