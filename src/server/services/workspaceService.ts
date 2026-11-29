import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type {
  ActivityRecordDto,
  MembershipDto,
  WorkspaceDto,
  WorkspaceRole,
} from '../../shared/types.ts';
import {
  AuthorizationError,
  ConflictError,
  NotFoundError,
} from '../errors.ts';
import { withTransaction } from '../db/client.ts';

const ROLE_WEIGHT: Record<WorkspaceRole, number> = {
  VIEWER: 1,
  MEMBER: 2,
  ADMIN: 3,
  OWNER: 4,
};

export interface TenantContext {
  userId: string;
  userName: string;
  userEmail: string;
  workspaceId: string;
  workspaceName: string;
  role: WorkspaceRole;
}

export function slugify(input: string): string {
  const base = input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return base || 'workspace';
}

export function hasMinimumRole(actual: WorkspaceRole, required: WorkspaceRole): boolean {
  return ROLE_WEIGHT[actual] >= ROLE_WEIGHT[required];
}

/**
 * Resolves and verifies that the authenticated user is an active member of
 * the requested workspace and holds at least the required role.
 * Never trusts client-supplied workspace IDs without membership verification.
 */
export function resolveTenantContext(
  db: DatabaseSync,
  userId: string,
  workspaceId: string,
  minimumRole: WorkspaceRole = 'VIEWER'
): TenantContext {
  const row = db
    .prepare(
      `SELECT
        u.id AS user_id,
        u.name AS user_name,
        u.email AS user_email,
        w.id AS workspace_id,
        w.name AS workspace_name,
        m.role AS role
      FROM memberships m
      INNER JOIN users u ON u.id = m.user_id
      INNER JOIN workspaces w ON w.id = m.workspace_id
      WHERE m.user_id = ? AND m.workspace_id = ?`
    )
    .get(userId, workspaceId) as
    | {
        user_id: string;
        user_name: string;
        user_email: string;
        workspace_id: string;
        workspace_name: string;
        role: WorkspaceRole;
      }
    | undefined;

  if (!row) {
    throw new AuthorizationError('You do not have access to this workspace.');
  }

  if (!hasMinimumRole(row.role, minimumRole)) {
    throw new AuthorizationError(
      `This operation requires ${minimumRole} permissions or higher.`
    );
  }

  return {
    userId: row.user_id,
    userName: row.user_name,
    userEmail: row.user_email,
    workspaceId: row.workspace_id,
    workspaceName: row.workspace_name,
    role: row.role,
  };
}

export function listUserWorkspaces(db: DatabaseSync, userId: string): WorkspaceDto[] {
  const rows = db
    .prepare(
      `SELECT
        w.id,
        w.name,
        w.slug,
        m.role,
        w.created_at,
        (SELECT COUNT(*) FROM projects p WHERE p.workspace_id = w.id) AS project_count,
        (SELECT COUNT(*) FROM memberships m2 WHERE m2.workspace_id = w.id) AS member_count
      FROM memberships m
      INNER JOIN workspaces w ON w.id = m.workspace_id
      WHERE m.user_id = ?
      ORDER BY w.created_at ASC`
    )
    .all(userId) as Array<{
    id: string;
    name: string;
    slug: string;
    role: WorkspaceRole;
    created_at: string;
    project_count: number;
    member_count: number;
  }>;

  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    slug: row.slug,
    role: row.role,
    projectCount: Number(row.project_count),
    memberCount: Number(row.member_count),
    createdAt: row.created_at,
  }));
}

export function createWorkspaceForUser(
  db: DatabaseSync,
  userId: string,
  userName: string,
  name: string
): WorkspaceDto {
  const now = new Date().toISOString();
  const workspaceId = crypto.randomUUID();
  const membershipId = crypto.randomUUID();
  const slug = `${slugify(name)}-${crypto.randomBytes(3).toString('hex')}`;

  return withTransaction(db, () => {
    db.prepare(
      `INSERT INTO workspaces (id, name, slug, created_at) VALUES (?, ?, ?, ?)`
    ).run(workspaceId, name.trim(), slug, now);

    db.prepare(
      `INSERT INTO memberships (id, user_id, workspace_id, role, created_at)
       VALUES (?, ?, ?, 'OWNER', ?)`
    ).run(membershipId, userId, workspaceId, now);

    db.prepare(
      `INSERT INTO activity_records (id, workspace_id, resource_type, resource_id, actor_name, action, detail, created_at)
       VALUES (?, ?, 'WORKSPACE', ?, ?, 'workspace.created', ?, ?)`
    ).run(
      crypto.randomUUID(),
      workspaceId,
      workspaceId,
      userName,
      `Created workspace "${name.trim()}"`,
      now
    );

    return {
      id: workspaceId,
      name: name.trim(),
      slug,
      role: 'OWNER',
      projectCount: 0,
      memberCount: 1,
      createdAt: now,
    };
  });
}

export function updateWorkspaceName(
  db: DatabaseSync,
  ctx: TenantContext,
  name: string
): WorkspaceDto {
  const trimmed = name.trim();
  const now = new Date().toISOString();
  withTransaction(db, () => {
    db.prepare(`UPDATE workspaces SET name = ? WHERE id = ?`).run(
      trimmed,
      ctx.workspaceId
    );
    db.prepare(
      `INSERT INTO activity_records (id, workspace_id, resource_type, resource_id, actor_name, action, detail, created_at)
       VALUES (?, ?, 'WORKSPACE', ?, ?, 'workspace.renamed', ?, ?)`
    ).run(
      crypto.randomUUID(),
      ctx.workspaceId,
      ctx.workspaceId,
      ctx.userName,
      `Renamed workspace to "${trimmed}"`,
      now
    );
  });

  const updated = listUserWorkspaces(db, ctx.userId).find(
    (w) => w.id === ctx.workspaceId
  );
  if (!updated) {
    throw new NotFoundError('Workspace not found.');
  }
  return updated;
}

export function listWorkspaceMembers(
  db: DatabaseSync,
  ctx: TenantContext
): MembershipDto[] {
  const rows = db
    .prepare(
      `SELECT
        m.id,
        m.user_id,
        u.email,
        u.name,
        m.role,
        m.created_at
      FROM memberships m
      INNER JOIN users u ON u.id = m.user_id
      WHERE m.workspace_id = ?
      ORDER BY m.created_at ASC`
    )
    .all(ctx.workspaceId) as Array<{
    id: string;
    user_id: string;
    email: string;
    name: string;
    role: WorkspaceRole;
    created_at: string;
  }>;

  return rows.map((row) => ({
    id: row.id,
    userId: row.user_id,
    email: row.email,
    name: row.name,
    role: row.role,
    createdAt: row.created_at,
  }));
}

export function addWorkspaceMemberByEmail(
  db: DatabaseSync,
  ctx: TenantContext,
  email: string,
  role: 'ADMIN' | 'MEMBER' | 'VIEWER'
): MembershipDto {
  const targetUser = db
    .prepare(`SELECT id, email, name FROM users WHERE email = ?`)
    .get(email.toLowerCase()) as { id: string; email: string; name: string } | undefined;

  if (!targetUser) {
    throw new NotFoundError(
      'No registered TraceStack user exists with that email address.'
    );
  }

  const existing = db
    .prepare(
      `SELECT id FROM memberships WHERE user_id = ? AND workspace_id = ?`
    )
    .get(targetUser.id, ctx.workspaceId) as { id: string } | undefined;

  if (existing) {
    throw new ConflictError('User is already a member of this workspace.');
  }

  const now = new Date().toISOString();
  const membershipId = crypto.randomUUID();

  withTransaction(db, () => {
    db.prepare(
      `INSERT INTO memberships (id, user_id, workspace_id, role, created_at)
       VALUES (?, ?, ?, ?, ?)`
    ).run(membershipId, targetUser.id, ctx.workspaceId, role, now);

    db.prepare(
      `INSERT INTO activity_records (id, workspace_id, resource_type, resource_id, actor_name, action, detail, created_at)
       VALUES (?, ?, 'MEMBER', ?, ?, 'member.added', ?, ?)`
    ).run(
      crypto.randomUUID(),
      ctx.workspaceId,
      targetUser.id,
      ctx.userName,
      `Added ${targetUser.email} as ${role}`,
      now
    );
  });

  return {
    id: membershipId,
    userId: targetUser.id,
    email: targetUser.email,
    name: targetUser.name,
    role,
    createdAt: now,
  };
}

export function updateWorkspaceMemberRole(
  db: DatabaseSync,
  ctx: TenantContext,
  membershipId: string,
  nextRole: WorkspaceRole
): MembershipDto {
  const target = db
    .prepare(
      `SELECT m.id, m.user_id, m.role, u.email, u.name, m.created_at
       FROM memberships m
       INNER JOIN users u ON u.id = m.user_id
       WHERE m.id = ? AND m.workspace_id = ?`
    )
    .get(membershipId, ctx.workspaceId) as
    | {
        id: string;
        user_id: string;
        role: WorkspaceRole;
        email: string;
        name: string;
        created_at: string;
      }
    | undefined;

  if (!target) {
    throw new NotFoundError('Workspace membership not found.');
  }

  // Only OWNER may promote to OWNER or modify an existing OWNER
  if ((target.role === 'OWNER' || nextRole === 'OWNER') && ctx.role !== 'OWNER') {
    throw new AuthorizationError('Only a workspace Owner can transfer or modify Owner roles.');
  }

  if (target.role === 'OWNER' && nextRole !== 'OWNER') {
    const ownerCountRow = db
      .prepare(
        `SELECT COUNT(*) AS count FROM memberships WHERE workspace_id = ? AND role = 'OWNER'`
      )
      .get(ctx.workspaceId) as { count: number };
    if (Number(ownerCountRow.count) <= 1) {
      throw new ConflictError('Workspace must retain at least one Owner.');
    }
  }

  const now = new Date().toISOString();
  withTransaction(db, () => {
    db.prepare(`UPDATE memberships SET role = ? WHERE id = ? AND workspace_id = ?`).run(
      nextRole,
      membershipId,
      ctx.workspaceId
    );
    db.prepare(
      `INSERT INTO activity_records (id, workspace_id, resource_type, resource_id, actor_name, action, detail, created_at)
       VALUES (?, ?, 'MEMBER', ?, ?, 'member.role_updated', ?, ?)`
    ).run(
      crypto.randomUUID(),
      ctx.workspaceId,
      target.user_id,
      ctx.userName,
      `Changed ${target.email} role from ${target.role} to ${nextRole}`,
      now
    );
  });

  return {
    id: target.id,
    userId: target.user_id,
    email: target.email,
    name: target.name,
    role: nextRole,
    createdAt: target.created_at,
  };
}

export function removeWorkspaceMember(
  db: DatabaseSync,
  ctx: TenantContext,
  membershipId: string
): void {
  const target = db
    .prepare(
      `SELECT m.id, m.user_id, m.role, u.email
       FROM memberships m
       INNER JOIN users u ON u.id = m.user_id
       WHERE m.id = ? AND m.workspace_id = ?`
    )
    .get(membershipId, ctx.workspaceId) as
    | { id: string; user_id: string; role: WorkspaceRole; email: string }
    | undefined;

  if (!target) {
    throw new NotFoundError('Workspace membership not found.');
  }

  if (target.role === 'OWNER' && ctx.role !== 'OWNER') {
    throw new AuthorizationError('Only a workspace Owner can remove an Owner.');
  }

  if (target.role === 'OWNER') {
    const ownerCountRow = db
      .prepare(
        `SELECT COUNT(*) AS count FROM memberships WHERE workspace_id = ? AND role = 'OWNER'`
      )
      .get(ctx.workspaceId) as { count: number };
    if (Number(ownerCountRow.count) <= 1) {
      throw new ConflictError('Cannot remove the sole Owner of a workspace.');
    }
  }

  const now = new Date().toISOString();
  withTransaction(db, () => {
    db.prepare(`DELETE FROM memberships WHERE id = ? AND workspace_id = ?`).run(
      membershipId,
      ctx.workspaceId
    );
    db.prepare(
      `INSERT INTO activity_records (id, workspace_id, resource_type, resource_id, actor_name, action, detail, created_at)
       VALUES (?, ?, 'MEMBER', ?, ?, 'member.removed', ?, ?)`
    ).run(
      crypto.randomUUID(),
      ctx.workspaceId,
      target.user_id,
      ctx.userName,
      `Removed ${target.email} from workspace`,
      now
    );
  });
}

export function listWorkspaceActivity(
  db: DatabaseSync,
  ctx: TenantContext,
  limit = 40
): ActivityRecordDto[] {
  const rows = db
    .prepare(
      `SELECT id, workspace_id, resource_type, resource_id, actor_name, action, detail, created_at
       FROM activity_records
       WHERE workspace_id = ?
       ORDER BY created_at DESC
       LIMIT ?`
    )
    .all(ctx.workspaceId, limit) as Array<{
    id: string;
    workspace_id: string;
    resource_type: ActivityRecordDto['resourceType'];
    resource_id: string;
    actor_name: string;
    action: string;
    detail: string;
    created_at: string;
  }>;

  return rows.map((row) => ({
    id: row.id,
    workspaceId: row.workspace_id,
    resourceType: row.resource_type,
    resourceId: row.resource_id,
    actorName: row.actor_name,
    action: row.action,
    detail: row.detail,
    createdAt: row.created_at,
  }));
}
