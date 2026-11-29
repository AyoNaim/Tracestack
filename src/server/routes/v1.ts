import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { Router } from 'express';
import { getDb } from '../db/client.ts';
import {
  AuthenticationError,
  PayloadTooLargeError,
  toPublicErrorResponse,
  ValidationError,
} from '../errors.ts';
import { logEvent } from '../logger.ts';
import { signSessionToken, verifySessionToken } from '../security/crypto.ts';
import {
  getUserSessionById,
  signInUser,
  signUpUser,
} from '../services/authService.ts';
import { getDashboardSummary } from '../services/dashboardService.ts';
import { getEventDetail, listEvents } from '../services/eventService.ts';
import { ingestEvents } from '../services/ingestionService.ts';
import {
  addIssueComment,
  getIssueDetail,
  listIssues,
  transitionIssueStatus,
  upsertInvestigation,
} from '../services/issueService.ts';
import {
  createProject,
  createProjectApiKey,
  deleteProject,
  getWorkspaceProject,
  listProjectApiKeys,
  listWorkspaceProjects,
  revokeProjectApiKey,
  rotateProjectApiKey,
  updateProject,
} from '../services/projectService.ts';
import {
  addWorkspaceMemberByEmail,
  createWorkspaceForUser,
  listUserWorkspaces,
  listWorkspaceActivity,
  listWorkspaceMembers,
  removeWorkspaceMember,
  resolveTenantContext,
  updateWorkspaceMemberRole,
  updateWorkspaceName,
} from '../services/workspaceService.ts';
import {
  addMemberSchema,
  createApiKeySchema,
  createProjectSchema,
  createWorkspaceSchema,
  eventFilterSchema,
  formatZodErrors,
  ingestPayloadSchema,
  investigationUpdateSchema,
  issueCommentSchema,
  issueFilterSchema,
  issueTransitionSchema,
  signInSchema,
  signUpSchema,
  timeRangeSchema,
  updateMemberRoleSchema,
  updateProjectSchema,
  updateWorkspaceSchema,
} from '../validation/schemas.ts';

function getRequestId(req: Request): string {
  return (req as Request & { requestId?: string }).requestId || 'unknown';
}

function parseWithZod<T>(
  schema: { safeParse: (data: unknown) => { success: true; data: T } | { success: false; error: import('zod').ZodError } },
  input: unknown
): T {
  const result = schema.safeParse(input);
  if (!result.success) {
    throw new ValidationError(
      'Request validation failed.',
      formatZodErrors(result.error)
    );
  }
  return result.data;
}

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    return null;
  }
  return header.slice(7).trim();
}

function requireUser(req: Request): { userId: string; email: string } {
  const token = extractBearerToken(req);
  if (!token) {
    throw new AuthenticationError('Missing Authorization Bearer token.');
  }
  if (token.startsWith('ts_live_')) {
    throw new AuthenticationError(
      'Ingestion API keys cannot authenticate dashboard user sessions.'
    );
  }
  const payload = verifySessionToken(token);
  if (!payload) {
    throw new AuthenticationError('Session token is invalid or expired.');
  }
  return { userId: payload.userId, email: payload.email };
}

export function createV1Router(): Router {
  const router = Router();

  // Health probe
  router.get('/health', (_req: Request, res: Response) => {
    const db = getDb();
    db.prepare('SELECT 1 AS ok').get();
    res.json({ status: 'ok', service: 'tracestack', timestamp: new Date().toISOString() });
  });

  // --- Authentication ---
  router.post('/auth/signup', (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = parseWithZod(signUpSchema, req.body);
      const session = signUpUser(getDb(), data);
      res.status(201).json(session);
    } catch (err) {
      next(err);
    }
  });

  router.post('/auth/signin', (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = parseWithZod(signInSchema, req.body);
      const session = signInUser(getDb(), data);
      res.json(session);
    } catch (err) {
      next(err);
    }
  });

  router.post('/auth/demo', (_req: Request, res: Response, next: NextFunction) => {
    try {
      const db = getDb();
      const demoRow = db
        .prepare(`SELECT id FROM users WHERE email = ?`)
        .get('alex@tracestack.dev') as { id: string } | undefined;
      if (!demoRow) {
        throw new AuthenticationError('Demo workspace account is unavailable.');
      }
      const { user, workspaces } = getUserSessionById(db, demoRow.id);
      const token = signSessionToken(user.id, user.email);
      res.json({ token, user, workspaces });
    } catch (err) {
      next(err);
    }
  });

  router.get('/auth/me', (req: Request, res: Response, next: NextFunction) => {
    try {
      const auth = requireUser(req);
      const session = getUserSessionById(getDb(), auth.userId);
      res.json(session);
    } catch (err) {
      next(err);
    }
  });

  // --- Workspaces & Memberships ---
  router.get('/workspaces', (req: Request, res: Response, next: NextFunction) => {
    try {
      const auth = requireUser(req);
      const workspaces = listUserWorkspaces(getDb(), auth.userId);
      res.json({ workspaces });
    } catch (err) {
      next(err);
    }
  });

  router.post('/workspaces', (req: Request, res: Response, next: NextFunction) => {
    try {
      const auth = requireUser(req);
      const data = parseWithZod(createWorkspaceSchema, req.body);
      const db = getDb();
      const { user } = getUserSessionById(db, auth.userId);
      const workspace = createWorkspaceForUser(db, user.id, user.name, data.name);
      res.status(201).json({ workspace });
    } catch (err) {
      next(err);
    }
  });

  router.patch(
    '/workspaces/:workspaceId',
    (req: Request, res: Response, next: NextFunction) => {
      try {
        const auth = requireUser(req);
        const db = getDb();
        const ctx = resolveTenantContext(
          db,
          auth.userId,
          String(req.params.workspaceId),
          'ADMIN'
        );
        const data = parseWithZod(updateWorkspaceSchema, req.body);
        const workspace = updateWorkspaceName(db, ctx, data.name);
        res.json({ workspace });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/workspaces/:workspaceId/members',
    (req: Request, res: Response, next: NextFunction) => {
      try {
        const auth = requireUser(req);
        const db = getDb();
        const ctx = resolveTenantContext(
          db,
          auth.userId,
          String(req.params.workspaceId),
          'VIEWER'
        );
        const members = listWorkspaceMembers(db, ctx);
        res.json({ members });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/workspaces/:workspaceId/members',
    (req: Request, res: Response, next: NextFunction) => {
      try {
        const auth = requireUser(req);
        const db = getDb();
        const ctx = resolveTenantContext(
          db,
          auth.userId,
          String(req.params.workspaceId),
          'ADMIN'
        );
        const data = parseWithZod(addMemberSchema, req.body);
        const member = addWorkspaceMemberByEmail(db, ctx, data.email, data.role);
        res.status(201).json({ member });
      } catch (err) {
        next(err);
      }
    }
  );

  router.patch(
    '/workspaces/:workspaceId/members/:membershipId',
    (req: Request, res: Response, next: NextFunction) => {
      try {
        const auth = requireUser(req);
        const db = getDb();
        const ctx = resolveTenantContext(
          db,
          auth.userId,
          String(req.params.workspaceId),
          'ADMIN'
        );
        const data = parseWithZod(updateMemberRoleSchema, req.body);
        const member = updateWorkspaceMemberRole(
          db,
          ctx,
          String(req.params.membershipId),
          data.role
        );
        res.json({ member });
      } catch (err) {
        next(err);
      }
    }
  );

  router.delete(
    '/workspaces/:workspaceId/members/:membershipId',
    (req: Request, res: Response, next: NextFunction) => {
      try {
        const auth = requireUser(req);
        const db = getDb();
        const ctx = resolveTenantContext(
          db,
          auth.userId,
          String(req.params.workspaceId),
          'ADMIN'
        );
        removeWorkspaceMember(db, ctx, String(req.params.membershipId));
        res.json({ removed: true });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/workspaces/:workspaceId/activity',
    (req: Request, res: Response, next: NextFunction) => {
      try {
        const auth = requireUser(req);
        const db = getDb();
        const ctx = resolveTenantContext(
          db,
          auth.userId,
          String(req.params.workspaceId),
          'VIEWER'
        );
        const activities = listWorkspaceActivity(db, ctx);
        res.json({ activities });
      } catch (err) {
        next(err);
      }
    }
  );

  // --- Dashboard ---
  router.get(
    '/workspaces/:workspaceId/dashboard',
    (req: Request, res: Response, next: NextFunction) => {
      try {
        const auth = requireUser(req);
        const db = getDb();
        const ctx = resolveTenantContext(
          db,
          auth.userId,
          String(req.params.workspaceId),
          'VIEWER'
        );
        const timeRange = parseWithZod(timeRangeSchema, req.query.timeRange);
        const projectId =
          typeof req.query.projectId === 'string' && req.query.projectId.length > 0
            ? req.query.projectId
            : undefined;
        const summary = getDashboardSummary(db, ctx, timeRange, projectId);
        res.json(summary);
      } catch (err) {
        next(err);
      }
    }
  );

  // --- Projects & API Keys ---
  router.get(
    '/workspaces/:workspaceId/projects',
    (req: Request, res: Response, next: NextFunction) => {
      try {
        const auth = requireUser(req);
        const db = getDb();
        const ctx = resolveTenantContext(
          db,
          auth.userId,
          String(req.params.workspaceId),
          'VIEWER'
        );
        const projects = listWorkspaceProjects(db, ctx);
        res.json({ projects });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/workspaces/:workspaceId/projects',
    (req: Request, res: Response, next: NextFunction) => {
      try {
        const auth = requireUser(req);
        const db = getDb();
        const ctx = resolveTenantContext(
          db,
          auth.userId,
          String(req.params.workspaceId),
          'ADMIN'
        );
        const data = parseWithZod(createProjectSchema, req.body);
        const project = createProject(db, ctx, data);
        res.status(201).json({ project });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/workspaces/:workspaceId/projects/:projectId',
    (req: Request, res: Response, next: NextFunction) => {
      try {
        const auth = requireUser(req);
        const db = getDb();
        const ctx = resolveTenantContext(
          db,
          auth.userId,
          String(req.params.workspaceId),
          'VIEWER'
        );
        const project = getWorkspaceProject(db, ctx, String(req.params.projectId));
        res.json({ project });
      } catch (err) {
        next(err);
      }
    }
  );

  router.patch(
    '/workspaces/:workspaceId/projects/:projectId',
    (req: Request, res: Response, next: NextFunction) => {
      try {
        const auth = requireUser(req);
        const db = getDb();
        const ctx = resolveTenantContext(
          db,
          auth.userId,
          String(req.params.workspaceId),
          'ADMIN'
        );
        const data = parseWithZod(updateProjectSchema, req.body);
        const project = updateProject(db, ctx, String(req.params.projectId), data);
        res.json({ project });
      } catch (err) {
        next(err);
      }
    }
  );

  router.delete(
    '/workspaces/:workspaceId/projects/:projectId',
    (req: Request, res: Response, next: NextFunction) => {
      try {
        const auth = requireUser(req);
        const db = getDb();
        const ctx = resolveTenantContext(
          db,
          auth.userId,
          String(req.params.workspaceId),
          'ADMIN'
        );
        deleteProject(db, ctx, String(req.params.projectId));
        res.json({ deleted: true });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/workspaces/:workspaceId/projects/:projectId/keys',
    (req: Request, res: Response, next: NextFunction) => {
      try {
        const auth = requireUser(req);
        const db = getDb();
        const ctx = resolveTenantContext(
          db,
          auth.userId,
          String(req.params.workspaceId),
          'ADMIN'
        );
        const keys = listProjectApiKeys(db, ctx, String(req.params.projectId));
        res.json({ keys });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/workspaces/:workspaceId/projects/:projectId/keys',
    (req: Request, res: Response, next: NextFunction) => {
      try {
        const auth = requireUser(req);
        const db = getDb();
        const ctx = resolveTenantContext(
          db,
          auth.userId,
          String(req.params.workspaceId),
          'ADMIN'
        );
        const data = parseWithZod(createApiKeySchema, req.body);
        const created = createProjectApiKey(
          db,
          ctx,
          String(req.params.projectId),
          data.name
        );
        res.status(201).json(created);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/workspaces/:workspaceId/projects/:projectId/keys/:keyId/rotate',
    (req: Request, res: Response, next: NextFunction) => {
      try {
        const auth = requireUser(req);
        const db = getDb();
        const ctx = resolveTenantContext(
          db,
          auth.userId,
          String(req.params.workspaceId),
          'ADMIN'
        );
        const rotated = rotateProjectApiKey(
          db,
          ctx,
          String(req.params.projectId),
          String(req.params.keyId)
        );
        res.json(rotated);
      } catch (err) {
        next(err);
      }
    }
  );

  router.delete(
    '/workspaces/:workspaceId/projects/:projectId/keys/:keyId',
    (req: Request, res: Response, next: NextFunction) => {
      try {
        const auth = requireUser(req);
        const db = getDb();
        const ctx = resolveTenantContext(
          db,
          auth.userId,
          String(req.params.workspaceId),
          'ADMIN'
        );
        const revoked = revokeProjectApiKey(
          db,
          ctx,
          String(req.params.projectId),
          String(req.params.keyId)
        );
        res.json({ apiKey: revoked });
      } catch (err) {
        next(err);
      }
    }
  );

  // --- Issues & Investigations ---
  router.get(
    '/workspaces/:workspaceId/issues',
    (req: Request, res: Response, next: NextFunction) => {
      try {
        const auth = requireUser(req);
        const db = getDb();
        const ctx = resolveTenantContext(
          db,
          auth.userId,
          String(req.params.workspaceId),
          'VIEWER'
        );
        const filters = parseWithZod(issueFilterSchema, req.query);
        const result = listIssues(db, ctx, filters);
        res.json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/workspaces/:workspaceId/issues/:issueId',
    (req: Request, res: Response, next: NextFunction) => {
      try {
        const auth = requireUser(req);
        const db = getDb();
        const ctx = resolveTenantContext(
          db,
          auth.userId,
          String(req.params.workspaceId),
          'VIEWER'
        );
        const detail = getIssueDetail(db, ctx, String(req.params.issueId));
        res.json(detail);
      } catch (err) {
        next(err);
      }
    }
  );

  router.patch(
    '/workspaces/:workspaceId/issues/:issueId/status',
    (req: Request, res: Response, next: NextFunction) => {
      try {
        const auth = requireUser(req);
        const db = getDb();
        const ctx = resolveTenantContext(
          db,
          auth.userId,
          String(req.params.workspaceId),
          'MEMBER'
        );
        const data = parseWithZod(issueTransitionSchema, req.body);
        const issue = transitionIssueStatus(
          db,
          ctx,
          String(req.params.issueId),
          data.status
        );
        res.json({ issue });
      } catch (err) {
        next(err);
      }
    }
  );

  router.put(
    '/workspaces/:workspaceId/issues/:issueId/investigation',
    (req: Request, res: Response, next: NextFunction) => {
      try {
        const auth = requireUser(req);
        const db = getDb();
        const ctx = resolveTenantContext(
          db,
          auth.userId,
          String(req.params.workspaceId),
          'MEMBER'
        );
        const data = parseWithZod(investigationUpdateSchema, req.body);
        const investigation = upsertInvestigation(
          db,
          ctx,
          String(req.params.issueId),
          data
        );
        res.json({ investigation });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/workspaces/:workspaceId/issues/:issueId/comments',
    (req: Request, res: Response, next: NextFunction) => {
      try {
        const auth = requireUser(req);
        const db = getDb();
        const ctx = resolveTenantContext(
          db,
          auth.userId,
          String(req.params.workspaceId),
          'MEMBER'
        );
        const data = parseWithZod(issueCommentSchema, req.body);
        const activity = addIssueComment(
          db,
          ctx,
          String(req.params.issueId),
          data.body
        );
        res.status(201).json({ activity });
      } catch (err) {
        next(err);
      }
    }
  );

  // --- Events ---
  router.get(
    '/workspaces/:workspaceId/events',
    (req: Request, res: Response, next: NextFunction) => {
      try {
        const auth = requireUser(req);
        const db = getDb();
        const ctx = resolveTenantContext(
          db,
          auth.userId,
          String(req.params.workspaceId),
          'VIEWER'
        );
        const filters = parseWithZod(eventFilterSchema, req.query);
        const result = listEvents(db, ctx, filters);
        res.json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/workspaces/:workspaceId/events/:eventId',
    (req: Request, res: Response, next: NextFunction) => {
      try {
        const auth = requireUser(req);
        const db = getDb();
        const ctx = resolveTenantContext(
          db,
          auth.userId,
          String(req.params.workspaceId),
          'VIEWER'
        );
        const event = getEventDetail(db, ctx, String(req.params.eventId));
        res.json({ event });
      } catch (err) {
        next(err);
      }
    }
  );

  // --- Versioned Ingestion Endpoint (Machine API Key Auth ONLY) ---
  router.post('/ingest', (req: Request, res: Response, next: NextFunction) => {
    try {
      const keyHeader =
        (typeof req.headers['x-tracestack-key'] === 'string'
          ? req.headers['x-tracestack-key'].trim()
          : null) || extractBearerToken(req);

      if (!keyHeader) {
        throw new AuthenticationError(
          'Ingestion API key is required via Authorization Bearer or X-TraceStack-Key header.'
        );
      }

      const contentLength = Number(req.headers['content-length'] || 0);
      if (contentLength > 256 * 1024) {
        throw new PayloadTooLargeError('Ingestion payload cannot exceed 256KB.');
      }

      const parsed = parseWithZod(ingestPayloadSchema, req.body);
      const events = 'events' in parsed ? parsed.events : [parsed];
      const result = ingestEvents(getDb(), keyHeader, events, getRequestId(req));

      logEvent({
        severity: 'info',
        message: `Ingested ${result.ingestedCount} event(s)`,
        requestId: getRequestId(req),
        route: 'POST /api/v1/ingest',
      });

      res.status(202).json(result);
    } catch (err) {
      next(err);
    }
  });

  // Consistent error handler for /api/v1
  router.use((err: unknown, req: Request, res: Response, _next: NextFunction) => {
    const requestId = getRequestId(req);
    const { statusCode, body } = toPublicErrorResponse(err, requestId);

    // Handle Express body-parser entity.too.large cleanly
    if (
      typeof err === 'object' &&
      err !== null &&
      'type' in err &&
      (err as { type?: string }).type === 'entity.too.large'
    ) {
      res.status(413).json({
        error: {
          code: 'PAYLOAD_TOO_LARGE',
          message: 'Request payload exceeds maximum allowed size (256KB).',
          requestId,
        },
      });
      return;
    }

    logEvent({
      severity: statusCode >= 500 ? 'error' : 'warn',
      message: body.error.message,
      requestId,
      route: `${req.method} ${req.originalUrl}`,
      errorCode: body.error.code,
    });

    res.status(statusCode).json(body);
  });

  return router;
}

export function attachRequestIdMiddleware(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  const incoming = req.headers['x-request-id'];
  const requestId =
    typeof incoming === 'string' && incoming.trim().length > 0
      ? incoming.trim().slice(0, 64)
      : crypto.randomUUID();
  (req as Request & { requestId: string }).requestId = requestId;
  res.setHeader('X-Request-Id', requestId);
  next();
}
