import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { AuthSessionResponse, UserDto } from '../../shared/types.ts';
import { withTransaction } from '../db/client.ts';
import { AuthenticationError, ConflictError } from '../errors.ts';
import {
  hashPassword,
  signSessionToken,
  verifyPassword,
} from '../security/crypto.ts';
import { listUserWorkspaces, slugify } from './workspaceService.ts';

export function signUpUser(
  db: DatabaseSync,
  input: { name: string; email: string; password: string; workspaceName?: string }
): AuthSessionResponse {
  const normalizedEmail = input.email.trim().toLowerCase();
  const existing = db
    .prepare(`SELECT id FROM users WHERE email = ?`)
    .get(normalizedEmail) as { id: string } | undefined;

  if (existing) {
    throw new ConflictError('An account with this email address already exists.');
  }

  const now = new Date().toISOString();
  const userId = crypto.randomUUID();
  const workspaceId = crypto.randomUUID();
  const membershipId = crypto.randomUUID();
  const passwordHash = hashPassword(input.password);
  const workspaceName =
    input.workspaceName?.trim() || `${input.name.trim().split(' ')[0]}'s Workspace`;
  const workspaceSlug = `${slugify(workspaceName)}-${crypto.randomBytes(3).toString('hex')}`;

  withTransaction(db, () => {
    db.prepare(
      `INSERT INTO users (id, email, name, password_hash, created_at)
       VALUES (?, ?, ?, ?, ?)`
    ).run(userId, normalizedEmail, input.name.trim(), passwordHash, now);

    db.prepare(
      `INSERT INTO workspaces (id, name, slug, created_at)
       VALUES (?, ?, ?, ?)`
    ).run(workspaceId, workspaceName, workspaceSlug, now);

    db.prepare(
      `INSERT INTO memberships (id, user_id, workspace_id, role, created_at)
       VALUES (?, ?, ?, 'OWNER', ?)`
    ).run(membershipId, userId, workspaceId, now);
  });

  const user: UserDto = {
    id: userId,
    email: normalizedEmail,
    name: input.name.trim(),
    createdAt: now,
  };

  const token = signSessionToken(user.id, user.email);
  const workspaces = listUserWorkspaces(db, user.id);

  return { token, user, workspaces };
}

export function signInUser(
  db: DatabaseSync,
  input: { email: string; password: string }
): AuthSessionResponse {
  const normalizedEmail = input.email.trim().toLowerCase();
  const row = db
    .prepare(
      `SELECT id, email, name, password_hash, created_at FROM users WHERE email = ?`
    )
    .get(normalizedEmail) as
    | {
        id: string;
        email: string;
        name: string;
        password_hash: string;
        created_at: string;
      }
    | undefined;

  if (!row || !verifyPassword(input.password, row.password_hash)) {
    throw new AuthenticationError('Invalid email address or password.');
  }

  const user: UserDto = {
    id: row.id,
    email: row.email,
    name: row.name,
    createdAt: row.created_at,
  };

  const token = signSessionToken(user.id, user.email);
  const workspaces = listUserWorkspaces(db, user.id);

  return { token, user, workspaces };
}

export function getUserSessionById(
  db: DatabaseSync,
  userId: string
): { user: UserDto; workspaces: ReturnType<typeof listUserWorkspaces> } {
  const row = db
    .prepare(`SELECT id, email, name, created_at FROM users WHERE id = ?`)
    .get(userId) as
    | { id: string; email: string; name: string; created_at: string }
    | undefined;

  if (!row) {
    throw new AuthenticationError('Session user no longer exists.');
  }

  return {
    user: {
      id: row.id,
      email: row.email,
      name: row.name,
      createdAt: row.created_at,
    },
    workspaces: listUserWorkspaces(db, row.id),
  };
}
