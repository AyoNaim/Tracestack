import crypto from 'node:crypto';
import type { DatabaseSync, SQLInputValue } from 'node:sqlite';
import type {
  ActivityRecordDto,
  ErrorGroupDto,
  EventSeverity,
  InvestigationDto,
  InvestigationStatus,
  IssueDetailDto,
  IssueStatus,
  LogEventDto,
  OccurrenceBucket,
  PaginatedResult,
  ProjectEnvironment,
  TimeRange,
} from '../../shared/types.ts';
import { withTransaction } from '../db/client.ts';
import { NotFoundError, ValidationError } from '../errors.ts';
import { mapLogEventRow, type RawLogEventRow } from './eventService.ts';
import type { TenantContext } from './workspaceService.ts';

export interface RawErrorGroupRow {
  id: string;
  workspace_id: string;
  project_id: string;
  project_name: string;
  project_environment: ProjectEnvironment;
  fingerprint: string;
  title: string;
  exception_type: string | null;
  severity: EventSeverity;
  status: IssueStatus;
  occurrence_count: number;
  first_seen_at: string;
  last_seen_at: string;
  representative_event_id: string | null;
}

export function mapErrorGroupRow(row: RawErrorGroupRow): ErrorGroupDto {
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    projectId: row.project_id,
    projectName: row.project_name,
    projectEnvironment: row.project_environment,
    fingerprint: row.fingerprint,
    title: row.title,
    exceptionType: row.exception_type,
    severity: row.severity,
    status: row.status,
    occurrenceCount: Number(row.occurrence_count),
    firstSeenAt: row.first_seen_at,
    lastSeenAt: row.last_seen_at,
    representativeEventId: row.representative_event_id,
  };
}

export function timeRangeToCutoffIso(timeRange: TimeRange): string | null {
  const now = Date.now();
  switch (timeRange) {
    case '1h':
      return new Date(now - 60 * 60 * 1000).toISOString();
    case '24h':
      return new Date(now - 24 * 60 * 60 * 1000).toISOString();
    case '7d':
      return new Date(now - 7 * 24 * 60 * 60 * 1000).toISOString();
    case '30d':
      return new Date(now - 30 * 24 * 60 * 60 * 1000).toISOString();
    case 'all':
    default:
      return null;
  }
}

export interface IssueListFilters {
  search?: string;
  severity?: EventSeverity;
  status?: IssueStatus;
  projectId?: string;
  timeRange: TimeRange;
  sort: 'lastSeen' | 'firstSeen' | 'occurrences';
  page: number;
  pageSize: number;
}

export function listIssues(
  db: DatabaseSync,
  ctx: TenantContext,
  filters: IssueListFilters
): PaginatedResult<ErrorGroupDto> {
  const conditions: string[] = ['g.workspace_id = ?'];
  const params: SQLInputValue[] = [ctx.workspaceId];

  if (filters.projectId) {
    conditions.push('g.project_id = ?');
    params.push(filters.projectId);
  }
  if (filters.severity) {
    conditions.push('g.severity = ?');
    params.push(filters.severity);
  }
  if (filters.status) {
    conditions.push('g.status = ?');
    params.push(filters.status);
  }
  if (filters.search) {
    conditions.push('(g.title LIKE ? OR g.exception_type LIKE ? OR g.fingerprint LIKE ?)');
    const like = `%${filters.search}%`;
    params.push(like, like, like);
  }
  const cutoff = timeRangeToCutoffIso(filters.timeRange);
  if (cutoff) {
    conditions.push('g.last_seen_at >= ?');
    params.push(cutoff);
  }

  const whereClause = conditions.join(' AND ');

  const orderBy =
    filters.sort === 'occurrences'
      ? 'g.occurrence_count DESC, g.last_seen_at DESC'
      : filters.sort === 'firstSeen'
        ? 'g.first_seen_at DESC'
        : 'g.last_seen_at DESC';

  const countRow = db
    .prepare(`SELECT COUNT(*) AS total FROM error_groups g WHERE ${whereClause}`)
    .get(...params) as { total: number };
  const total = Number(countRow.total);
  const totalPages = Math.max(1, Math.ceil(total / filters.pageSize));
  const safePage = Math.min(filters.page, totalPages);
  const offset = (safePage - 1) * filters.pageSize;

  const rows = db
    .prepare(
      `SELECT
        g.*,
        p.name AS project_name,
        p.environment AS project_environment
      FROM error_groups g
      INNER JOIN projects p ON p.id = g.project_id AND p.workspace_id = g.workspace_id
      WHERE ${whereClause}
      ORDER BY ${orderBy}
      LIMIT ? OFFSET ?`
    )
    .all(...params, filters.pageSize, offset) as unknown as RawErrorGroupRow[];

  return {
    items: rows.map(mapErrorGroupRow),
    total,
    page: safePage,
    pageSize: filters.pageSize,
    totalPages,
  };
}

function buildIssueTimeline(
  db: DatabaseSync,
  workspaceId: string,
  issueId: string
): OccurrenceBucket[] {
  const rows = db
    .prepare(
      `SELECT
        substr(timestamp, 1, 13) || ':00:00.000Z' AS bucket_hour,
        COUNT(*) AS total,
        SUM(CASE WHEN severity IN ('fatal', 'error') THEN 1 ELSE 0 END) AS errors
      FROM log_events
      WHERE workspace_id = ? AND error_group_id = ?
      GROUP BY bucket_hour
      ORDER BY bucket_hour ASC
      LIMIT 24`
    )
    .all(workspaceId, issueId) as Array<{
    bucket_hour: string;
    total: number;
    errors: number;
  }>;

  return rows.map((row) => {
    const dt = new Date(row.bucket_hour);
    const label = Number.isNaN(dt.getTime())
      ? row.bucket_hour
      : `${dt.getUTCMonth() + 1}/${dt.getUTCDate()} ${String(dt.getUTCHours()).padStart(2, '0')}:00`;
    return {
      bucketStart: row.bucket_hour,
      label,
      total: Number(row.total),
      errors: Number(row.errors ?? 0),
    };
  });
}

export function getIssueDetail(
  db: DatabaseSync,
  ctx: TenantContext,
  issueId: string
): IssueDetailDto {
  const row = db
    .prepare(
      `SELECT
        g.*,
        p.name AS project_name,
        p.environment AS project_environment
      FROM error_groups g
      INNER JOIN projects p ON p.id = g.project_id AND p.workspace_id = g.workspace_id
      WHERE g.id = ? AND g.workspace_id = ?`
    )
    .get(issueId, ctx.workspaceId) as unknown as RawErrorGroupRow | undefined;

  if (!row) {
    throw new NotFoundError('Issue not found in this workspace.');
  }

  const issue = mapErrorGroupRow(row);

  const eventRows = db
    .prepare(
      `SELECT
        e.*,
        p.name AS project_name,
        p.environment AS project_environment,
        g.title AS issue_title
      FROM log_events e
      INNER JOIN projects p ON p.id = e.project_id AND p.workspace_id = e.workspace_id
      INNER JOIN error_groups g ON g.id = e.error_group_id AND g.workspace_id = e.workspace_id
      WHERE e.error_group_id = ? AND e.workspace_id = ?
      ORDER BY e.timestamp DESC
      LIMIT 25`
    )
    .all(issueId, ctx.workspaceId) as unknown as RawLogEventRow[];

  const recentEvents: LogEventDto[] = eventRows.map(mapLogEventRow);

  let representativeEvent: LogEventDto | null =
    recentEvents.find((e) => e.id === issue.representativeEventId) ??
    recentEvents[0] ??
    null;

  if (!representativeEvent && issue.representativeEventId) {
    const repRow = db
      .prepare(
        `SELECT
          e.*,
          p.name AS project_name,
          p.environment AS project_environment,
          g.title AS issue_title
        FROM log_events e
        INNER JOIN projects p ON p.id = e.project_id AND p.workspace_id = e.workspace_id
        INNER JOIN error_groups g ON g.id = e.error_group_id AND g.workspace_id = e.workspace_id
        WHERE e.id = ? AND e.workspace_id = ?`
      )
      .get(issue.representativeEventId, ctx.workspaceId) as
      | RawLogEventRow
      | undefined;
    if (repRow) {
      representativeEvent = mapLogEventRow(repRow);
    }
  }

  const invRow = db
    .prepare(
      `SELECT id, error_group_id, workspace_id, status, summary, root_cause, resolution_notes, updated_by_name, updated_at
       FROM investigations
       WHERE error_group_id = ? AND workspace_id = ?`
    )
    .get(issueId, ctx.workspaceId) as
    | {
        id: string;
        error_group_id: string;
        workspace_id: string;
        status: InvestigationStatus;
        summary: string;
        root_cause: string;
        resolution_notes: string;
        updated_by_name: string | null;
        updated_at: string;
      }
    | undefined;

  const investigation: InvestigationDto | null = invRow
    ? {
        id: invRow.id,
        errorGroupId: invRow.error_group_id,
        workspaceId: invRow.workspace_id,
        status: invRow.status,
        summary: invRow.summary,
        rootCause: invRow.root_cause,
        resolutionNotes: invRow.resolution_notes,
        updatedByName: invRow.updated_by_name,
        updatedAt: invRow.updated_at,
      }
    : null;

  const activityRows = db
    .prepare(
      `SELECT id, workspace_id, resource_type, resource_id, actor_name, action, detail, created_at
       FROM activity_records
       WHERE workspace_id = ? AND resource_id = ?
       ORDER BY created_at DESC
       LIMIT 30`
    )
    .all(ctx.workspaceId, issueId) as Array<{
    id: string;
    workspace_id: string;
    resource_type: ActivityRecordDto['resourceType'];
    resource_id: string;
    actor_name: string;
    action: string;
    detail: string;
    created_at: string;
  }>;

  const activities: ActivityRecordDto[] = activityRows.map((a) => ({
    id: a.id,
    workspaceId: a.workspace_id,
    resourceType: a.resource_type,
    resourceId: a.resource_id,
    actorName: a.actor_name,
    action: a.action,
    detail: a.detail,
    createdAt: a.created_at,
  }));

  return {
    issue,
    representativeEvent,
    recentEvents,
    timeline: buildIssueTimeline(db, ctx.workspaceId, issueId),
    investigation,
    activities,
  };
}

const ALLOWED_TRANSITIONS: Record<IssueStatus, IssueStatus[]> = {
  NEW: ['UNRESOLVED', 'RESOLVED', 'IGNORED'],
  UNRESOLVED: ['RESOLVED', 'IGNORED'],
  RESOLVED: ['UNRESOLVED', 'IGNORED'],
  IGNORED: ['UNRESOLVED', 'RESOLVED'],
};

export function transitionIssueStatus(
  db: DatabaseSync,
  ctx: TenantContext,
  issueId: string,
  nextStatus: IssueStatus
): ErrorGroupDto {
  const existing = db
    .prepare(
      `SELECT g.*, p.name AS project_name, p.environment AS project_environment
       FROM error_groups g
       INNER JOIN projects p ON p.id = g.project_id AND p.workspace_id = g.workspace_id
       WHERE g.id = ? AND g.workspace_id = ?`
    )
    .get(issueId, ctx.workspaceId) as unknown as RawErrorGroupRow | undefined;

  if (!existing) {
    throw new NotFoundError('Issue not found in this workspace.');
  }

  if (existing.status === nextStatus) {
    return mapErrorGroupRow(existing);
  }

  const allowed = ALLOWED_TRANSITIONS[existing.status] ?? [];
  if (!allowed.includes(nextStatus)) {
    throw new ValidationError(
      `Cannot transition issue from ${existing.status} to ${nextStatus}.`
    );
  }

  const now = new Date().toISOString();
  withTransaction(db, () => {
    db.prepare(
      `UPDATE error_groups SET status = ? WHERE id = ? AND workspace_id = ?`
    ).run(nextStatus, issueId, ctx.workspaceId);

    db.prepare(
      `INSERT INTO activity_records (id, workspace_id, resource_type, resource_id, actor_name, action, detail, created_at)
       VALUES (?, ?, 'ISSUE', ?, ?, 'issue.status_changed', ?, ?)`
    ).run(
      crypto.randomUUID(),
      ctx.workspaceId,
      issueId,
      ctx.userName,
      `Changed issue status from ${existing.status} to ${nextStatus}`,
      now
    );
  });

  return mapErrorGroupRow({ ...existing, status: nextStatus });
}

export function upsertInvestigation(
  db: DatabaseSync,
  ctx: TenantContext,
  issueId: string,
  input: {
    status: InvestigationStatus;
    summary: string;
    rootCause: string;
    resolutionNotes: string;
  }
): InvestigationDto {
  const issue = db
    .prepare(`SELECT id FROM error_groups WHERE id = ? AND workspace_id = ?`)
    .get(issueId, ctx.workspaceId) as { id: string } | undefined;

  if (!issue) {
    throw new NotFoundError('Issue not found in this workspace.');
  }

  const now = new Date().toISOString();
  const invId = crypto.randomUUID();

  const saved = withTransaction(db, () => {
    const row = db
      .prepare(
        `INSERT INTO investigations (
          id, workspace_id, error_group_id, status, summary, root_cause, resolution_notes, updated_by_name, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(error_group_id) DO UPDATE SET
          status = excluded.status,
          summary = excluded.summary,
          root_cause = excluded.root_cause,
          resolution_notes = excluded.resolution_notes,
          updated_by_name = excluded.updated_by_name,
          updated_at = excluded.updated_at
        RETURNING id, error_group_id, workspace_id, status, summary, root_cause, resolution_notes, updated_by_name, updated_at`
      )
      .get(
        invId,
        ctx.workspaceId,
        issueId,
        input.status,
        input.summary,
        input.rootCause,
        input.resolutionNotes,
        ctx.userName,
        now
      ) as {
      id: string;
      error_group_id: string;
      workspace_id: string;
      status: InvestigationStatus;
      summary: string;
      root_cause: string;
      resolution_notes: string;
      updated_by_name: string | null;
      updated_at: string;
    };

    db.prepare(
      `INSERT INTO activity_records (id, workspace_id, resource_type, resource_id, actor_name, action, detail, created_at)
       VALUES (?, ?, 'INVESTIGATION', ?, ?, 'investigation.updated', ?, ?)`
    ).run(
      crypto.randomUUID(),
      ctx.workspaceId,
      issueId,
      ctx.userName,
      `Updated investigation (${input.status})`,
      now
    );

    return row;
  });

  return {
    id: saved.id,
    errorGroupId: saved.error_group_id,
    workspaceId: saved.workspace_id,
    status: saved.status,
    summary: saved.summary,
    rootCause: saved.root_cause,
    resolutionNotes: saved.resolution_notes,
    updatedByName: saved.updated_by_name,
    updatedAt: saved.updated_at,
  };
}

export function addIssueComment(
  db: DatabaseSync,
  ctx: TenantContext,
  issueId: string,
  body: string
): ActivityRecordDto {
  const issue = db
    .prepare(`SELECT id FROM error_groups WHERE id = ? AND workspace_id = ?`)
    .get(issueId, ctx.workspaceId) as { id: string } | undefined;

  if (!issue) {
    throw new NotFoundError('Issue not found in this workspace.');
  }

  const now = new Date().toISOString();
  const id = crypto.randomUUID();
  db.prepare(
    `INSERT INTO activity_records (id, workspace_id, resource_type, resource_id, actor_name, action, detail, created_at)
     VALUES (?, ?, 'ISSUE', ?, ?, 'issue.comment', ?, ?)`
  ).run(id, ctx.workspaceId, issueId, ctx.userName, body.trim(), now);

  return {
    id,
    workspaceId: ctx.workspaceId,
    resourceType: 'ISSUE',
    resourceId: issueId,
    actorName: ctx.userName,
    action: 'issue.comment',
    detail: body.trim(),
    createdAt: now,
  };
}
