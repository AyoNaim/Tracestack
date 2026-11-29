import type { DatabaseSync, SQLInputValue } from 'node:sqlite';
import type {
  DashboardSummaryDto,
  EventSeverity,
  OccurrenceBucket,
  ProjectEnvironment,
  ProjectSummaryDto,
  SeverityBreakdown,
  TimeRange,
} from '../../shared/types.ts';
import { mapLogEventRow, type RawLogEventRow } from './eventService.ts';
import {
  mapErrorGroupRow,
  timeRangeToCutoffIso,
  type RawErrorGroupRow,
} from './issueService.ts';
import type { TenantContext } from './workspaceService.ts';

function buildVolumeSeries(
  db: DatabaseSync,
  workspaceId: string,
  projectId: string | undefined,
  timeRange: TimeRange
): OccurrenceBucket[] {
  const useDayBuckets = timeRange === '7d' || timeRange === '30d' || timeRange === 'all';
  const substrLen = useDayBuckets ? 10 : 13;
  const cutoff = timeRangeToCutoffIso(timeRange);

  const conditions: string[] = ['workspace_id = ?'];
  const params: SQLInputValue[] = [workspaceId];

  if (projectId) {
    conditions.push('project_id = ?');
    params.push(projectId);
  }
  if (cutoff) {
    conditions.push('timestamp >= ?');
    params.push(cutoff);
  }

  const rows = db
    .prepare(
      `SELECT
        substr(timestamp, 1, ${substrLen}) AS bucket_key,
        COUNT(*) AS total,
        SUM(CASE WHEN severity IN ('fatal', 'error') THEN 1 ELSE 0 END) AS errors
      FROM log_events
      WHERE ${conditions.join(' AND ')}
      GROUP BY bucket_key
      ORDER BY bucket_key ASC
      LIMIT 30`
    )
    .all(...params) as Array<{ bucket_key: string; total: number; errors: number }>;

  return rows.map((row) => {
    const iso = useDayBuckets
      ? `${row.bucket_key}T00:00:00.000Z`
      : `${row.bucket_key}:00:00.000Z`;
    const dt = new Date(iso);
    const label = Number.isNaN(dt.getTime())
      ? row.bucket_key
      : useDayBuckets
        ? `${dt.toLocaleString('en-US', { month: 'short', timeZone: 'UTC' })} ${dt.getUTCDate()}`
        : `${String(dt.getUTCHours()).padStart(2, '0')}:00`;
    return {
      bucketStart: iso,
      label,
      total: Number(row.total),
      errors: Number(row.errors ?? 0),
    };
  });
}

export function getDashboardSummary(
  db: DatabaseSync,
  ctx: TenantContext,
  timeRange: TimeRange,
  projectId?: string
): DashboardSummaryDto {
  const cutoff = timeRangeToCutoffIso(timeRange);
  const eventConditions: string[] = ['workspace_id = ?'];
  const eventParams: SQLInputValue[] = [ctx.workspaceId];

  if (projectId) {
    eventConditions.push('project_id = ?');
    eventParams.push(projectId);
  }
  if (cutoff) {
    eventConditions.push('timestamp >= ?');
    eventParams.push(cutoff);
  }

  const eventWhere = eventConditions.join(' AND ');

  const eventTotals = db
    .prepare(
      `SELECT
        COUNT(*) AS total_events,
        SUM(CASE WHEN severity IN ('fatal', 'error') THEN 1 ELSE 0 END) AS error_occurrences
      FROM log_events
      WHERE ${eventWhere}`
    )
    .get(...eventParams) as { total_events: number; error_occurrences: number | null };

  const issueConditions: string[] = ['workspace_id = ?'];
  const issueParams: SQLInputValue[] = [ctx.workspaceId];
  if (projectId) {
    issueConditions.push('project_id = ?');
    issueParams.push(projectId);
  }
  const issueWhere = issueConditions.join(' AND ');

  const unresolvedRow = db
    .prepare(
      `SELECT COUNT(*) AS count FROM error_groups WHERE ${issueWhere} AND status IN ('NEW', 'UNRESOLVED')`
    )
    .get(...issueParams) as { count: number };

  const newIssuesParams: SQLInputValue[] = [...issueParams];
  const newIssuesWhere = cutoff
    ? `${issueWhere} AND first_seen_at >= ?`
    : issueWhere;
  if (cutoff) {
    newIssuesParams.push(cutoff);
  }
  const newIssuesRow = db
    .prepare(`SELECT COUNT(*) AS count FROM error_groups WHERE ${newIssuesWhere}`)
    .get(...newIssuesParams) as { count: number };

  const sevRows = db
    .prepare(
      `SELECT severity, COUNT(*) AS count FROM log_events WHERE ${eventWhere} GROUP BY severity`
    )
    .all(...eventParams) as Array<{ severity: EventSeverity; count: number }>;

  const sevMap = new Map<EventSeverity, number>();
  for (const r of sevRows) {
    sevMap.set(r.severity, Number(r.count));
  }

  const severityDistribution: SeverityBreakdown[] = (
    ['fatal', 'error', 'warning', 'info'] as EventSeverity[]
  ).map((severity) => ({
    severity,
    count: sevMap.get(severity) ?? 0,
  }));

  const recentIssueRows = db
    .prepare(
      `SELECT g.*, p.name AS project_name, p.environment AS project_environment
       FROM error_groups g
       INNER JOIN projects p ON p.id = g.project_id AND p.workspace_id = g.workspace_id
       WHERE g.workspace_id = ? ${projectId ? 'AND g.project_id = ?' : ''}
       ORDER BY g.last_seen_at DESC
       LIMIT 8`
    )
    .all(...(projectId ? [ctx.workspaceId, projectId] : [ctx.workspaceId])) as unknown as RawErrorGroupRow[];

  const recentEventRows = db
    .prepare(
      `SELECT
        e.*,
        p.name AS project_name,
        p.environment AS project_environment,
        g.title AS issue_title
       FROM log_events e
       INNER JOIN projects p ON p.id = e.project_id AND p.workspace_id = e.workspace_id
       INNER JOIN error_groups g ON g.id = e.error_group_id AND g.workspace_id = e.workspace_id
       WHERE ${eventWhere.replaceAll('workspace_id', 'e.workspace_id').replaceAll('project_id', 'e.project_id').replaceAll('timestamp', 'e.timestamp')}
       ORDER BY e.timestamp DESC
       LIMIT 8`
    )
    .all(...eventParams) as unknown as RawLogEventRow[];

  const projectRows = db
    .prepare(
      `SELECT
        p.id AS project_id,
        p.name,
        p.environment,
        p.platform,
        (
          SELECT COUNT(*) FROM log_events e
          WHERE e.project_id = p.id AND e.workspace_id = p.workspace_id
          ${cutoff ? 'AND e.timestamp >= ?' : ''}
        ) AS event_count,
        (
          SELECT COUNT(*) FROM error_groups g
          WHERE g.project_id = p.id AND g.workspace_id = p.workspace_id
          AND g.status IN ('NEW', 'UNRESOLVED')
        ) AS unresolved_issues
       FROM projects p
       WHERE p.workspace_id = ?
       ORDER BY unresolved_issues DESC, event_count DESC`
    )
    .all(...(cutoff ? [cutoff, ctx.workspaceId] : [ctx.workspaceId])) as Array<{
    project_id: string;
    name: string;
    environment: ProjectEnvironment;
    platform: string;
    event_count: number;
    unresolved_issues: number;
  }>;

  const projectSummaries: ProjectSummaryDto[] = projectRows.map((p) => ({
    projectId: p.project_id,
    name: p.name,
    environment: p.environment,
    platform: p.platform,
    eventCount: Number(p.event_count),
    unresolvedIssues: Number(p.unresolved_issues),
  }));

  return {
    timeRange,
    metrics: {
      totalEvents: Number(eventTotals.total_events ?? 0),
      errorOccurrences: Number(eventTotals.error_occurrences ?? 0),
      unresolvedIssues: Number(unresolvedRow.count ?? 0),
      newlyCreatedIssues: Number(newIssuesRow.count ?? 0),
    },
    eventVolume: buildVolumeSeries(db, ctx.workspaceId, projectId, timeRange),
    severityDistribution,
    recentIssues: recentIssueRows.map(mapErrorGroupRow),
    recentEvents: recentEventRows.map(mapLogEventRow),
    projectSummaries,
  };
}
