import type { DatabaseSync, SQLInputValue } from 'node:sqlite';
import type {
  EventSeverity,
  LogEventDto,
  PaginatedResult,
  ProjectEnvironment,
  StackFrame,
  TimeRange,
} from '../../shared/types.ts';
import { NotFoundError } from '../errors.ts';
import { timeRangeToCutoffIso } from './issueService.ts';
import type { TenantContext } from './workspaceService.ts';

export interface RawLogEventRow {
  id: string;
  workspace_id: string;
  project_id: string;
  project_name: string;
  project_environment: ProjectEnvironment;
  error_group_id: string;
  issue_title: string;
  event_type: string;
  severity: EventSeverity;
  message: string;
  exception_type: string | null;
  stack_trace_raw: string | null;
  stack_frames_json: string;
  metadata_json: string;
  context_json: string;
  tags_json: string;
  environment: string;
  fingerprint: string;
  timestamp: string;
  received_at: string;
}

function safeParseJson<T>(raw: string, fallback: T): T {
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function mapLogEventRow(row: RawLogEventRow): LogEventDto {
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    projectId: row.project_id,
    projectName: row.project_name,
    projectEnvironment: row.project_environment,
    errorGroupId: row.error_group_id,
    issueTitle: row.issue_title,
    eventType: row.event_type,
    severity: row.severity,
    message: row.message,
    exceptionType: row.exception_type,
    stackTraceRaw: row.stack_trace_raw,
    stackFrames: safeParseJson<StackFrame[]>(row.stack_frames_json, []),
    metadata: safeParseJson<Record<string, unknown>>(row.metadata_json, {}),
    context: safeParseJson<Record<string, unknown>>(row.context_json, {}),
    tags: safeParseJson<Record<string, string>>(row.tags_json, {}),
    environment: row.environment,
    fingerprint: row.fingerprint,
    timestamp: row.timestamp,
    receivedAt: row.received_at,
  };
}

export interface EventListFilters {
  search?: string;
  severity?: EventSeverity;
  projectId?: string;
  errorGroupId?: string;
  timeRange: TimeRange;
  page: number;
  pageSize: number;
}

export function listEvents(
  db: DatabaseSync,
  ctx: TenantContext,
  filters: EventListFilters
): PaginatedResult<LogEventDto> {
  const conditions: string[] = ['e.workspace_id = ?'];
  const params: SQLInputValue[] = [ctx.workspaceId];

  if (filters.projectId) {
    conditions.push('e.project_id = ?');
    params.push(filters.projectId);
  }
  if (filters.errorGroupId) {
    conditions.push('e.error_group_id = ?');
    params.push(filters.errorGroupId);
  }
  if (filters.severity) {
    conditions.push('e.severity = ?');
    params.push(filters.severity);
  }
  if (filters.search) {
    conditions.push(
      '(e.message LIKE ? OR e.exception_type LIKE ? OR e.fingerprint LIKE ?)'
    );
    const like = `%${filters.search}%`;
    params.push(like, like, like);
  }

  const cutoff = timeRangeToCutoffIso(filters.timeRange);
  if (cutoff) {
    conditions.push('e.timestamp >= ?');
    params.push(cutoff);
  }

  const whereClause = conditions.join(' AND ');

  const countRow = db
    .prepare(`SELECT COUNT(*) AS total FROM log_events e WHERE ${whereClause}`)
    .get(...params) as { total: number };
  const total = Number(countRow.total);
  const totalPages = Math.max(1, Math.ceil(total / filters.pageSize));
  const safePage = Math.min(filters.page, totalPages);
  const offset = (safePage - 1) * filters.pageSize;

  const rows = db
    .prepare(
      `SELECT
        e.*,
        p.name AS project_name,
        p.environment AS project_environment,
        g.title AS issue_title
      FROM log_events e
      INNER JOIN projects p ON p.id = e.project_id AND p.workspace_id = e.workspace_id
      INNER JOIN error_groups g ON g.id = e.error_group_id AND g.workspace_id = e.workspace_id
      WHERE ${whereClause}
      ORDER BY e.timestamp DESC
      LIMIT ? OFFSET ?`
    )
    .all(...params, filters.pageSize, offset) as unknown as RawLogEventRow[];

  return {
    items: rows.map(mapLogEventRow),
    total,
    page: safePage,
    pageSize: filters.pageSize,
    totalPages,
  };
}

export function getEventDetail(
  db: DatabaseSync,
  ctx: TenantContext,
  eventId: string
): LogEventDto {
  const row = db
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
    .get(eventId, ctx.workspaceId) as unknown as RawLogEventRow | undefined;

  if (!row) {
    throw new NotFoundError('Event not found in this workspace.');
  }
  return mapLogEventRow(row);
}
