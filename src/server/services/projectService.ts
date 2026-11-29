import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type {
  ApiKeyCreatedDto,
  ApiKeyDto,
  ProjectDto,
  ProjectEnvironment,
} from '../../shared/types.ts';
import { withTransaction } from '../db/client.ts';
import { ConflictError, NotFoundError } from '../errors.ts';
import { generateApiKey } from '../security/crypto.ts';
import { slugify, type TenantContext } from './workspaceService.ts';

function mapProjectRow(row: {
  id: string;
  workspace_id: string;
  name: string;
  slug: string;
  environment: ProjectEnvironment;
  platform: string;
  open_issue_count: number;
  total_event_count: number;
  created_at: string;
  updated_at: string;
}): ProjectDto {
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    name: row.name,
    slug: row.slug,
    environment: row.environment,
    platform: row.platform,
    openIssueCount: Number(row.open_issue_count ?? 0),
    totalEventCount: Number(row.total_event_count ?? 0),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function listWorkspaceProjects(
  db: DatabaseSync,
  ctx: TenantContext
): ProjectDto[] {
  const rows = db
    .prepare(
      `SELECT
        p.*,
        (SELECT COUNT(*) FROM error_groups g WHERE g.project_id = p.id AND g.workspace_id = p.workspace_id AND g.status IN ('NEW', 'UNRESOLVED')) AS open_issue_count,
        (SELECT COUNT(*) FROM log_events e WHERE e.project_id = p.id AND e.workspace_id = p.workspace_id) AS total_event_count
      FROM projects p
      WHERE p.workspace_id = ?
      ORDER BY p.created_at DESC`
    )
    .all(ctx.workspaceId) as Array<Parameters<typeof mapProjectRow>[0]>;

  return rows.map(mapProjectRow);
}

export function getWorkspaceProject(
  db: DatabaseSync,
  ctx: TenantContext,
  projectId: string
): ProjectDto {
  const row = db
    .prepare(
      `SELECT
        p.*,
        (SELECT COUNT(*) FROM error_groups g WHERE g.project_id = p.id AND g.workspace_id = p.workspace_id AND g.status IN ('NEW', 'UNRESOLVED')) AS open_issue_count,
        (SELECT COUNT(*) FROM log_events e WHERE e.project_id = p.id AND e.workspace_id = p.workspace_id) AS total_event_count
      FROM projects p
      WHERE p.id = ? AND p.workspace_id = ?`
    )
    .get(projectId, ctx.workspaceId) as Parameters<typeof mapProjectRow>[0] | undefined;

  if (!row) {
    throw new NotFoundError('Project not found in this workspace.');
  }
  return mapProjectRow(row);
}

export function createProject(
  db: DatabaseSync,
  ctx: TenantContext,
  input: { name: string; environment: ProjectEnvironment; platform: string }
): ProjectDto {
  const now = new Date().toISOString();
  const projectId = crypto.randomUUID();
  const baseSlug = slugify(input.name);

  const duplicate = db
    .prepare(`SELECT id FROM projects WHERE workspace_id = ? AND slug = ?`)
    .get(ctx.workspaceId, baseSlug) as { id: string } | undefined;

  const slug = duplicate
    ? `${baseSlug}-${crypto.randomBytes(2).toString('hex')}`
    : baseSlug;

  withTransaction(db, () => {
    db.prepare(
      `INSERT INTO projects (id, workspace_id, name, slug, environment, platform, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      projectId,
      ctx.workspaceId,
      input.name.trim(),
      slug,
      input.environment,
      input.platform.trim(),
      now,
      now
    );

    db.prepare(
      `INSERT INTO activity_records (id, workspace_id, resource_type, resource_id, actor_name, action, detail, created_at)
       VALUES (?, ?, 'PROJECT', ?, ?, 'project.created', ?, ?)`
    ).run(
      crypto.randomUUID(),
      ctx.workspaceId,
      projectId,
      ctx.userName,
      `Created project "${input.name.trim()}" (${input.environment})`,
      now
    );
  });

  return getWorkspaceProject(db, ctx, projectId);
}

export function updateProject(
  db: DatabaseSync,
  ctx: TenantContext,
  projectId: string,
  input: { name?: string; environment?: ProjectEnvironment; platform?: string }
): ProjectDto {
  const existing = getWorkspaceProject(db, ctx, projectId);
  const now = new Date().toISOString();
  const nextName = input.name?.trim() ?? existing.name;
  const nextEnv = input.environment ?? existing.environment;
  const nextPlatform = input.platform?.trim() ?? existing.platform;

  withTransaction(db, () => {
    db.prepare(
      `UPDATE projects SET name = ?, environment = ?, platform = ?, updated_at = ?
       WHERE id = ? AND workspace_id = ?`
    ).run(nextName, nextEnv, nextPlatform, now, projectId, ctx.workspaceId);

    db.prepare(
      `INSERT INTO activity_records (id, workspace_id, resource_type, resource_id, actor_name, action, detail, created_at)
       VALUES (?, ?, 'PROJECT', ?, ?, 'project.updated', ?, ?)`
    ).run(
      crypto.randomUUID(),
      ctx.workspaceId,
      projectId,
      ctx.userName,
      `Updated project "${nextName}" (${nextEnv})`,
      now
    );
  });

  return getWorkspaceProject(db, ctx, projectId);
}

export function deleteProject(
  db: DatabaseSync,
  ctx: TenantContext,
  projectId: string
): void {
  const existing = getWorkspaceProject(db, ctx, projectId);
  const now = new Date().toISOString();

  withTransaction(db, () => {
    const res = db
      .prepare(`DELETE FROM projects WHERE id = ? AND workspace_id = ?`)
      .run(projectId, ctx.workspaceId);

    if (res.changes === 0) {
      throw new NotFoundError('Project not found in this workspace.');
    }

    db.prepare(
      `INSERT INTO activity_records (id, workspace_id, resource_type, resource_id, actor_name, action, detail, created_at)
       VALUES (?, ?, 'PROJECT', ?, ?, 'project.deleted', ?, ?)`
    ).run(
      crypto.randomUUID(),
      ctx.workspaceId,
      projectId,
      ctx.userName,
      `Deleted project "${existing.name}"`,
      now
    );
  });
}

export function listProjectApiKeys(
  db: DatabaseSync,
  ctx: TenantContext,
  projectId: string
): ApiKeyDto[] {
  // Verify project ownership inside tenant boundary
  getWorkspaceProject(db, ctx, projectId);

  const rows = db
    .prepare(
      `SELECT id, project_id, workspace_id, name, prefix, created_at, last_used_at, revoked_at
       FROM api_keys
       WHERE project_id = ? AND workspace_id = ?
       ORDER BY created_at DESC`
    )
    .all(projectId, ctx.workspaceId) as Array<{
    id: string;
    project_id: string;
    workspace_id: string;
    name: string;
    prefix: string;
    created_at: string;
    last_used_at: string | null;
    revoked_at: string | null;
  }>;

  return rows.map((row) => ({
    id: row.id,
    projectId: row.project_id,
    workspaceId: row.workspace_id,
    name: row.name,
    prefix: row.prefix,
    createdAt: row.created_at,
    lastUsedAt: row.last_used_at,
    revokedAt: row.revoked_at,
  }));
}

export function createProjectApiKey(
  db: DatabaseSync,
  ctx: TenantContext,
  projectId: string,
  name: string
): ApiKeyCreatedDto {
  const project = getWorkspaceProject(db, ctx, projectId);
  const { plaintextKey, prefix, keyHash } = generateApiKey();
  const keyId = crypto.randomUUID();
  const now = new Date().toISOString();

  withTransaction(db, () => {
    db.prepare(
      `INSERT INTO api_keys (id, workspace_id, project_id, name, prefix, key_hash, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(keyId, ctx.workspaceId, projectId, name.trim(), prefix, keyHash, now);

    db.prepare(
      `INSERT INTO activity_records (id, workspace_id, resource_type, resource_id, actor_name, action, detail, created_at)
       VALUES (?, ?, 'API_KEY', ?, ?, 'api_key.created', ?, ?)`
    ).run(
      crypto.randomUUID(),
      ctx.workspaceId,
      keyId,
      ctx.userName,
      `Generated API key "${name.trim()}" (${prefix}...) for project "${project.name}"`,
      now
    );
  });

  return {
    apiKey: {
      id: keyId,
      projectId,
      workspaceId: ctx.workspaceId,
      name: name.trim(),
      prefix,
      createdAt: now,
      lastUsedAt: null,
      revokedAt: null,
    },
    plaintextKey,
  };
}

export function revokeProjectApiKey(
  db: DatabaseSync,
  ctx: TenantContext,
  projectId: string,
  keyId: string
): ApiKeyDto {
  getWorkspaceProject(db, ctx, projectId);
  const existing = db
    .prepare(
      `SELECT id, project_id, workspace_id, name, prefix, created_at, last_used_at, revoked_at
       FROM api_keys
       WHERE id = ? AND project_id = ? AND workspace_id = ?`
    )
    .get(keyId, projectId, ctx.workspaceId) as
    | {
        id: string;
        project_id: string;
        workspace_id: string;
        name: string;
        prefix: string;
        created_at: string;
        last_used_at: string | null;
        revoked_at: string | null;
      }
    | undefined;

  if (!existing) {
    throw new NotFoundError('API key not found in this project.');
  }
  if (existing.revoked_at) {
    throw new ConflictError('API key is already revoked.');
  }

  const now = new Date().toISOString();
  withTransaction(db, () => {
    db.prepare(
      `UPDATE api_keys SET revoked_at = ? WHERE id = ? AND project_id = ? AND workspace_id = ?`
    ).run(now, keyId, projectId, ctx.workspaceId);

    db.prepare(
      `INSERT INTO activity_records (id, workspace_id, resource_type, resource_id, actor_name, action, detail, created_at)
       VALUES (?, ?, 'API_KEY', ?, ?, 'api_key.revoked', ?, ?)`
    ).run(
      crypto.randomUUID(),
      ctx.workspaceId,
      keyId,
      ctx.userName,
      `Revoked API key "${existing.name}" (${existing.prefix}...)`,
      now
    );
  });

  return {
    id: existing.id,
    projectId: existing.project_id,
    workspaceId: existing.workspace_id,
    name: existing.name,
    prefix: existing.prefix,
    createdAt: existing.created_at,
    lastUsedAt: existing.last_used_at,
    revokedAt: now,
  };
}

export function rotateProjectApiKey(
  db: DatabaseSync,
  ctx: TenantContext,
  projectId: string,
  keyId: string
): ApiKeyCreatedDto {
  getWorkspaceProject(db, ctx, projectId);
  const existing = db
    .prepare(
      `SELECT id, name, prefix, revoked_at
       FROM api_keys
       WHERE id = ? AND project_id = ? AND workspace_id = ?`
    )
    .get(keyId, projectId, ctx.workspaceId) as
    | { id: string; name: string; prefix: string; revoked_at: string | null }
    | undefined;

  if (!existing) {
    throw new NotFoundError('API key not found in this project.');
  }
  if (existing.revoked_at) {
    throw new ConflictError('Cannot rotate an already revoked API key.');
  }

  const { plaintextKey, prefix, keyHash } = generateApiKey();
  const nextKeyId = crypto.randomUUID();
  const now = new Date().toISOString();

  withTransaction(db, () => {
    db.prepare(
      `UPDATE api_keys SET revoked_at = ? WHERE id = ? AND project_id = ? AND workspace_id = ?`
    ).run(now, keyId, projectId, ctx.workspaceId);

    db.prepare(
      `INSERT INTO api_keys (id, workspace_id, project_id, name, prefix, key_hash, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(nextKeyId, ctx.workspaceId, projectId, existing.name, prefix, keyHash, now);

    db.prepare(
      `INSERT INTO activity_records (id, workspace_id, resource_type, resource_id, actor_name, action, detail, created_at)
       VALUES (?, ?, 'API_KEY', ?, ?, 'api_key.rotated', ?, ?)`
    ).run(
      crypto.randomUUID(),
      ctx.workspaceId,
      nextKeyId,
      ctx.userName,
      `Rotated API key "${existing.name}" (${existing.prefix}... -> ${prefix}...)`,
      now
    );
  });

  return {
    apiKey: {
      id: nextKeyId,
      projectId,
      workspaceId: ctx.workspaceId,
      name: existing.name,
      prefix,
      createdAt: now,
      lastUsedAt: null,
      revokedAt: null,
    },
    plaintextKey,
  };
}
