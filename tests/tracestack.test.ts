import { describe, expect, it } from 'vitest';
import { createDatabase } from '../src/server/db/client.ts';
import { AuthorizationError, AuthenticationError, NotFoundError } from '../src/server/errors.ts';
import {
  computeDeterministicFingerprint,
  normalizeErrorMessage,
  parseStackTrace,
} from '../src/server/ingestion/fingerprint.ts';
import { redactRecord, redactString } from '../src/server/security/redaction.ts';
import { signInUser, signUpUser } from '../src/server/services/authService.ts';
import { ingestEvents } from '../src/server/services/ingestionService.ts';
import {
  getIssueDetail,
  listIssues,
  transitionIssueStatus,
  upsertInvestigation,
} from '../src/server/services/issueService.ts';
import {
  createProject,
  createProjectApiKey,
  getWorkspaceProject,
  listWorkspaceProjects,
  revokeProjectApiKey,
  rotateProjectApiKey,
} from '../src/server/services/projectService.ts';
import { resolveTenantContext } from '../src/server/services/workspaceService.ts';
import { ingestPayloadSchema } from '../src/server/validation/schemas.ts';

describe('Validation & Redaction Boundaries', () => {
  it('enforces maximum batch size of 50 events', () => {
    const fiftyOne = Array.from({ length: 51 }, (_, i) => ({
      message: `Event ${i}`,
    }));
    const res = ingestPayloadSchema.safeParse({ events: fiftyOne });
    expect(res.success).toBe(false);
  });

  it('redacts sensitive keys and bearer tokens without mutating the original object', () => {
    const original = {
      password: 'super-secret-password',
      nested: {
        authorization: 'Bearer eyJhbGciOiJIUzI1NiJ9.payload.sig',
        safeField: 'checkout-v2',
      },
      note: 'Using token ts_live_1234567890abcdef in header',
    };
    const snapshot = JSON.stringify(original);
    const redacted = redactRecord(original);

    expect(JSON.stringify(original)).toBe(snapshot);
    expect(redacted.password).toBe('[REDACTED]');
    expect((redacted.nested as Record<string, unknown>).authorization).toBe('[REDACTED]');
    expect((redacted.nested as Record<string, unknown>).safeField).toBe('checkout-v2');
    expect(redactString(original.note)).not.toContain('ts_live_1234567890abcdef');
  });
});

describe('Deterministic Fingerprinting & Stack Trace Parsing', () => {
  it('distinguishes application frames from node_modules/internal vendor frames', () => {
    const frames = parseStackTrace(
      [
        'TypeError: Invalid amount',
        '    at settleOrder (src/services/order.ts:45:12)',
        '    at Layer.handle (node_modules/express/lib/router/layer.js:95:5)',
        '    at processTicksAndRejections (node:internal/process/task_queues:95:5)',
      ].join('\n')
    );

    expect(frames).toHaveLength(3);
    expect(frames[0].inApp).toBe(true);
    expect(frames[1].inApp).toBe(false);
    expect(frames[2].inApp).toBe(false);
  });

  it('produces identical fingerprints for transient UUIDs and distinct fingerprints across projects', () => {
    const msg1 = normalizeErrorMessage(
      'Cart 9a18e4d0-6f2a-4c32-8c9a-1182c7d91022 failed at 2026-11-28T10:00:00Z'
    );
    const msg2 = normalizeErrorMessage(
      'Cart 3f71b2c8-9a04-4d11-9e55-9940a81b2011 failed at 2026-11-28T11:30:00Z'
    );
    expect(msg1).toBe(msg2);

    const fpA = computeDeterministicFingerprint({
      projectId: 'proj-a',
      exceptionType: 'TypeError',
      message: 'Cart 9a18e4d0-6f2a-4c32-8c9a-1182c7d91022 failed',
      frames: [],
    });
    const fpA2 = computeDeterministicFingerprint({
      projectId: 'proj-a',
      exceptionType: 'TypeError',
      message: 'Cart 3f71b2c8-9a04-4d11-9e55-9940a81b2011 failed',
      frames: [],
    });
    const fpB = computeDeterministicFingerprint({
      projectId: 'proj-b',
      exceptionType: 'TypeError',
      message: 'Cart 9a18e4d0-6f2a-4c32-8c9a-1182c7d91022 failed',
      frames: [],
    });

    expect(fpA).toBe(fpA2);
    expect(fpA).not.toBe(fpB);
  });
});

describe('Multi-Tenant Isolation, RBAC, API Keys & Ingestion Pipeline', () => {
  it('enforces workspace isolation, role restrictions, key revocation, and atomic grouping', () => {
    const db = createDatabase(':memory:');

    // Workspace A (Owner: Alice)
    const alice = signUpUser(db, {
      name: 'Alice',
      email: 'alice@example.com',
      password: 'password-alpha-123',
      workspaceName: 'Workspace Alpha',
    });
    const aliceWsId = alice.workspaces[0].id;
    const aliceCtx = resolveTenantContext(db, alice.user.id, aliceWsId, 'OWNER');

    // Workspace B (Owner: Bob)
    const bob = signUpUser(db, {
      name: 'Bob',
      email: 'bob@example.com',
      password: 'password-beta-123',
      workspaceName: 'Workspace Beta',
    });
    const bobWsId = bob.workspaces[0].id;
    const bobCtx = resolveTenantContext(db, bob.user.id, bobWsId, 'OWNER');

    // Create project & key in Workspace A
    const projA = createProject(db, aliceCtx, {
      name: 'alpha-api',
      environment: 'production',
      platform: 'node-typescript',
    });
    const keyA = createProjectApiKey(db, aliceCtx, projA.id, 'Alpha Key');

    // Workspace B cannot resolve Workspace A context or access Alpha's project
    expect(() => resolveTenantContext(db, bob.user.id, aliceWsId, 'VIEWER')).toThrow(
      AuthorizationError
    );
    expect(() => getWorkspaceProject(db, bobCtx, projA.id)).toThrow(NotFoundError);
    expect(listWorkspaceProjects(db, bobCtx)).toHaveLength(0);

    // Ingest two matching events into Alpha -> groups into 1 ErrorGroup with count 2
    const ingest1 = ingestEvents(
      db,
      keyA.plaintextKey,
      [
        {
          eventType: 'exception',
          severity: 'error',
          exceptionType: 'DatabaseTimeout',
          message: 'Query timed out for request 11111111-1111-1111-1111-111111111111',
          stackTrace: 'DatabaseTimeout: Query timed out\n    at runQuery (src/db.ts:12:5)',
        },
        {
          eventType: 'exception',
          severity: 'error',
          exceptionType: 'DatabaseTimeout',
          message: 'Query timed out for request 22222222-2222-2222-2222-222222222222',
          stackTrace: 'DatabaseTimeout: Query timed out\n    at runQuery (src/db.ts:12:5)',
        },
      ],
      'req-1'
    );

    expect(ingest1.ingestedCount).toBe(2);
    expect(ingest1.issueIds).toHaveLength(1);

    const alphaIssues = listIssues(db, aliceCtx, {
      timeRange: 'all',
      sort: 'lastSeen',
      page: 1,
      pageSize: 20,
    });
    expect(alphaIssues.total).toBe(1);
    expect(alphaIssues.items[0].occurrenceCount).toBe(2);
    expect(alphaIssues.items[0].status).toBe('NEW');

    // Bob cannot see Alpha's issue
    expect(() => getIssueDetail(db, bobCtx, ingest1.issueIds[0])).toThrow(NotFoundError);

    // Resolve issue & save investigation, then ingest a regression event -> auto-reopens to UNRESOLVED
    transitionIssueStatus(db, aliceCtx, ingest1.issueIds[0], 'RESOLVED');
    upsertInvestigation(db, aliceCtx, ingest1.issueIds[0], {
      status: 'MITIGATED',
      summary: 'Added statement timeout',
      rootCause: 'Missing index on orders.user_id',
      resolutionNotes: 'Created concurrent index',
    });

    ingestEvents(
      db,
      keyA.plaintextKey,
      [
        {
          eventType: 'exception',
          severity: 'error',
          exceptionType: 'DatabaseTimeout',
          message: 'Query timed out for request 33333333-3333-3333-3333-333333333333',
          stackTrace: 'DatabaseTimeout: Query timed out\n    at runQuery (src/db.ts:12:5)',
        },
      ],
      'req-2'
    );

    const reopened = getIssueDetail(db, aliceCtx, ingest1.issueIds[0]);
    expect(reopened.issue.occurrenceCount).toBe(3);
    expect(reopened.issue.status).toBe('UNRESOLVED');
    expect(reopened.investigation?.status).toBe('MITIGATED');

    // Key rotation revokes old key and activates new key; revoking stops ingestion
    const rotated = rotateProjectApiKey(db, aliceCtx, projA.id, keyA.apiKey.id);
    expect(() =>
      ingestEvents(
        db,
        keyA.plaintextKey,
        [{ eventType: 'log', severity: 'info', message: 'should fail' }],
        'req-3'
      )
    ).toThrow(AuthenticationError);

    const okAfterRotate = ingestEvents(
      db,
      rotated.plaintextKey,
      [{ eventType: 'log', severity: 'info', message: 'works with rotated key' }],
      'req-4'
    );
    expect(okAfterRotate.ingestedCount).toBe(1);

    revokeProjectApiKey(db, aliceCtx, projA.id, rotated.apiKey.id);
    expect(() =>
      ingestEvents(
        db,
        rotated.plaintextKey,
        [{ eventType: 'log', severity: 'info', message: 'should fail after revoke' }],
        'req-5'
      )
    ).toThrow(AuthenticationError);

    // Verify password sign-in works
    const signedIn = signInUser(db, {
      email: 'alice@example.com',
      password: 'password-alpha-123',
    });
    expect(signedIn.user.email).toBe('alice@example.com');
  });
});
