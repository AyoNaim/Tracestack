import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

let singletonDb: DatabaseSync | null = null;

export function initializeSchema(db: DatabaseSync): void {
  db.exec(`
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 5000;

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS workspaces (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      slug TEXT NOT NULL UNIQUE,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS memberships (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
      role TEXT NOT NULL CHECK (role IN ('OWNER', 'ADMIN', 'MEMBER', 'VIEWER')),
      created_at TEXT NOT NULL,
      UNIQUE(user_id, workspace_id)
    );

    CREATE TABLE IF NOT EXISTS projects (
      id TEXT PRIMARY KEY,
      workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      slug TEXT NOT NULL,
      environment TEXT NOT NULL CHECK (environment IN ('production', 'staging', 'development')),
      platform TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(workspace_id, slug)
    );

    CREATE TABLE IF NOT EXISTS api_keys (
      id TEXT PRIMARY KEY,
      workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      prefix TEXT NOT NULL,
      key_hash TEXT NOT NULL UNIQUE,
      created_at TEXT NOT NULL,
      last_used_at TEXT,
      revoked_at TEXT
    );

    CREATE TABLE IF NOT EXISTS error_groups (
      id TEXT PRIMARY KEY,
      workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      fingerprint TEXT NOT NULL,
      title TEXT NOT NULL,
      exception_type TEXT,
      severity TEXT NOT NULL CHECK (severity IN ('fatal', 'error', 'warning', 'info')),
      status TEXT NOT NULL CHECK (status IN ('NEW', 'UNRESOLVED', 'RESOLVED', 'IGNORED')),
      occurrence_count INTEGER NOT NULL DEFAULT 1,
      first_seen_at TEXT NOT NULL,
      last_seen_at TEXT NOT NULL,
      representative_event_id TEXT,
      UNIQUE(project_id, fingerprint)
    );

    CREATE TABLE IF NOT EXISTS log_events (
      id TEXT PRIMARY KEY,
      workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      error_group_id TEXT NOT NULL REFERENCES error_groups(id) ON DELETE CASCADE,
      event_type TEXT NOT NULL,
      severity TEXT NOT NULL CHECK (severity IN ('fatal', 'error', 'warning', 'info')),
      message TEXT NOT NULL,
      exception_type TEXT,
      stack_trace_raw TEXT,
      stack_frames_json TEXT NOT NULL DEFAULT '[]',
      metadata_json TEXT NOT NULL DEFAULT '{}',
      context_json TEXT NOT NULL DEFAULT '{}',
      tags_json TEXT NOT NULL DEFAULT '{}',
      environment TEXT NOT NULL,
      fingerprint TEXT NOT NULL,
      timestamp TEXT NOT NULL,
      received_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS investigations (
      id TEXT PRIMARY KEY,
      workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
      error_group_id TEXT NOT NULL UNIQUE REFERENCES error_groups(id) ON DELETE CASCADE,
      status TEXT NOT NULL CHECK (status IN ('OPEN', 'IN_PROGRESS', 'MITIGATED', 'CLOSED')),
      summary TEXT NOT NULL DEFAULT '',
      root_cause TEXT NOT NULL DEFAULT '',
      resolution_notes TEXT NOT NULL DEFAULT '',
      updated_by_name TEXT,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS activity_records (
      id TEXT PRIMARY KEY,
      workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
      resource_type TEXT NOT NULL CHECK (resource_type IN ('ISSUE', 'INVESTIGATION', 'PROJECT', 'API_KEY', 'WORKSPACE', 'MEMBER')),
      resource_id TEXT NOT NULL,
      actor_name TEXT NOT NULL,
      action TEXT NOT NULL,
      detail TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_memberships_user ON memberships(user_id);
    CREATE INDEX IF NOT EXISTS idx_memberships_workspace ON memberships(workspace_id);
    CREATE INDEX IF NOT EXISTS idx_projects_workspace ON projects(workspace_id);
    CREATE INDEX IF NOT EXISTS idx_api_keys_project ON api_keys(project_id, workspace_id);
    CREATE INDEX IF NOT EXISTS idx_api_keys_hash ON api_keys(key_hash);
    CREATE INDEX IF NOT EXISTS idx_error_groups_workspace_last_seen ON error_groups(workspace_id, last_seen_at DESC);
    CREATE INDEX IF NOT EXISTS idx_error_groups_project_status ON error_groups(project_id, status);
    CREATE INDEX IF NOT EXISTS idx_log_events_workspace_ts ON log_events(workspace_id, timestamp DESC);
    CREATE INDEX IF NOT EXISTS idx_log_events_project_ts ON log_events(project_id, timestamp DESC);
    CREATE INDEX IF NOT EXISTS idx_log_events_group_ts ON log_events(error_group_id, timestamp DESC);
    CREATE INDEX IF NOT EXISTS idx_log_events_severity ON log_events(workspace_id, severity, timestamp DESC);
    CREATE INDEX IF NOT EXISTS idx_activity_workspace_ts ON activity_records(workspace_id, created_at DESC);
  `);
}

export function createDatabase(dbPath?: string): DatabaseSync {
  const targetPath =
    dbPath ||
    process.env.TRACESTACK_DB_PATH ||
    path.resolve(process.cwd(), 'data', 'tracestack.db');

  if (targetPath !== ':memory:') {
    const dir = path.dirname(targetPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }

  const db = new DatabaseSync(targetPath);
  if (targetPath !== ':memory:') {
    db.exec('PRAGMA journal_mode = WAL;');
  }
  initializeSchema(db);
  return db;
}

export function getDb(): DatabaseSync {
  if (!singletonDb) {
    singletonDb = createDatabase();
  }
  return singletonDb;
}

export function withTransaction<T>(db: DatabaseSync, fn: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // Ignore rollback errors when transaction was already aborted
    }
    throw err;
  }
}
