import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { EventSeverity, IngestionResponse } from '../../shared/types.ts';
import { withTransaction } from '../db/client.ts';
import { AuthenticationError } from '../errors.ts';
import {
  buildIssueTitle,
  computeDeterministicFingerprint,
  parseStackTrace,
} from '../ingestion/fingerprint.ts';
import { hashApiKey } from '../security/crypto.ts';
import { redactRecord, redactString } from '../security/redaction.ts';

export interface NormalizedIngestEventInput {
  eventType: string;
  severity: EventSeverity;
  message: string;
  timestamp?: string;
  exceptionType?: string;
  stackTrace?: string;
  environment?: string;
  fingerprint?: string;
  metadata?: Record<string, unknown>;
  context?: Record<string, unknown>;
  tags?: Record<string, string>;
}

interface ResolvedIngestionKey {
  keyId: string;
  projectId: string;
  workspaceId: string;
  projectEnvironment: string;
}

export function verifyIngestionApiKey(
  db: DatabaseSync,
  plaintextKey: string
): ResolvedIngestionKey {
  if (!plaintextKey || !plaintextKey.startsWith('ts_live_')) {
    throw new AuthenticationError('Invalid ingestion API key.');
  }

  const keyHash = hashApiKey(plaintextKey);
  const row = db
    .prepare(
      `SELECT k.id, k.project_id, k.workspace_id, k.revoked_at, p.environment
       FROM api_keys k
       INNER JOIN projects p ON p.id = k.project_id AND p.workspace_id = k.workspace_id
       WHERE k.key_hash = ?`
    )
    .get(keyHash) as
    | {
        id: string;
        project_id: string;
        workspace_id: string;
        revoked_at: string | null;
        environment: string;
      }
    | undefined;

  if (!row || row.revoked_at !== null) {
    throw new AuthenticationError('Invalid or revoked ingestion API key.');
  }

  return {
    keyId: row.id,
    projectId: row.project_id,
    workspaceId: row.workspace_id,
    projectEnvironment: row.environment,
  };
}

function normalizeTimestamp(rawTimestamp: string | undefined, fallbackIso: string): string {
  if (!rawTimestamp) {
    return fallbackIso;
  }
  const parsed = Date.parse(rawTimestamp);
  if (Number.isNaN(parsed)) {
    return fallbackIso;
  }
  return new Date(parsed).toISOString();
}

export function ingestEvents(
  db: DatabaseSync,
  plaintextApiKey: string,
  rawEvents: NormalizedIngestEventInput[],
  requestId: string
): IngestionResponse {
  const keyContext = verifyIngestionApiKey(db, plaintextApiKey);
  const receivedAt = new Date().toISOString();

  const prepared = rawEvents.map((raw) => {
    const eventId = crypto.randomUUID();
    const message = redactString(raw.message.trim());
    const exceptionType = raw.exceptionType ? raw.exceptionType.trim() : null;
    const stackTraceRaw = raw.stackTrace ? redactString(raw.stackTrace) : null;
    const stackFrames = parseStackTrace(stackTraceRaw);
    const metadata = redactRecord(raw.metadata ?? {});
    const context = redactRecord(raw.context ?? {});
    const tags = redactRecord(raw.tags ?? {}) as Record<string, string>;
    const timestamp = normalizeTimestamp(raw.timestamp, receivedAt);
    const environment = (raw.environment || keyContext.projectEnvironment).trim();
    const fingerprint = computeDeterministicFingerprint({
      projectId: keyContext.projectId,
      exceptionType,
      message,
      frames: stackFrames,
      explicitFingerprint: raw.fingerprint,
    });
    const title = buildIssueTitle(exceptionType, message);

    return {
      eventId,
      eventType: raw.eventType.trim(),
      severity: raw.severity,
      message,
      exceptionType,
      stackTraceRaw,
      stackFramesJson: JSON.stringify(stackFrames),
      metadataJson: JSON.stringify(metadata),
      contextJson: JSON.stringify(context),
      tagsJson: JSON.stringify(tags),
      environment,
      fingerprint,
      title,
      timestamp,
    };
  });

  const issueIdSet = new Set<string>();
  const eventIds: string[] = [];

  withTransaction(db, () => {
    const upsertGroupStmt = db.prepare(`
      INSERT INTO error_groups (
        id, workspace_id, project_id, fingerprint, title, exception_type,
        severity, status, occurrence_count, first_seen_at, last_seen_at, representative_event_id
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'NEW', 1, ?, ?, ?)
      ON CONFLICT(project_id, fingerprint) DO UPDATE SET
        occurrence_count = error_groups.occurrence_count + 1,
        last_seen_at = CASE
          WHEN excluded.last_seen_at > error_groups.last_seen_at THEN excluded.last_seen_at
          ELSE error_groups.last_seen_at
        END,
        first_seen_at = CASE
          WHEN excluded.first_seen_at < error_groups.first_seen_at THEN excluded.first_seen_at
          ELSE error_groups.first_seen_at
        END,
        status = CASE
          WHEN error_groups.status = 'RESOLVED' THEN 'UNRESOLVED'
          ELSE error_groups.status
        END,
        representative_event_id = COALESCE(error_groups.representative_event_id, excluded.representative_event_id)
      RETURNING id
    `);

    const insertEventStmt = db.prepare(`
      INSERT INTO log_events (
        id, workspace_id, project_id, error_group_id, event_type, severity,
        message, exception_type, stack_trace_raw, stack_frames_json,
        metadata_json, context_json, tags_json, environment, fingerprint,
        timestamp, received_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    for (const item of prepared) {
      const candidateGroupId = crypto.randomUUID();
      const groupRow = upsertGroupStmt.get(
        candidateGroupId,
        keyContext.workspaceId,
        keyContext.projectId,
        item.fingerprint,
        item.title,
        item.exceptionType,
        item.severity,
        item.timestamp,
        item.timestamp,
        item.eventId
      ) as { id: string };

      insertEventStmt.run(
        item.eventId,
        keyContext.workspaceId,
        keyContext.projectId,
        groupRow.id,
        item.eventType,
        item.severity,
        item.message,
        item.exceptionType,
        item.stackTraceRaw,
        item.stackFramesJson,
        item.metadataJson,
        item.contextJson,
        item.tagsJson,
        item.environment,
        item.fingerprint,
        item.timestamp,
        receivedAt
      );

      issueIdSet.add(groupRow.id);
      eventIds.push(item.eventId);
    }

    db.prepare(`UPDATE api_keys SET last_used_at = ? WHERE id = ?`).run(
      receivedAt,
      keyContext.keyId
    );
  });

  return {
    accepted: true,
    ingestedCount: eventIds.length,
    issueIds: Array.from(issueIdSet),
    eventIds,
    requestId,
  };
}
