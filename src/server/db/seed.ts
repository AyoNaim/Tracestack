import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { hashPassword } from '../security/crypto.ts';
import { ingestEvents } from '../services/ingestionService.ts';
import {
  createProject,
  createProjectApiKey,
  revokeProjectApiKey,
} from '../services/projectService.ts';
import {
  transitionIssueStatus,
  upsertInvestigation,
} from '../services/issueService.ts';
import {
  addWorkspaceMemberByEmail,
  createWorkspaceForUser,
  resolveTenantContext,
} from '../services/workspaceService.ts';
import { withTransaction } from './client.ts';

function hoursAgoIso(hours: number): string {
  return new Date(Date.now() - hours * 60 * 60 * 1000).toISOString();
}

export function seedDatabaseIfEmpty(db: DatabaseSync): void {
  const existing = db
    .prepare(`SELECT COUNT(*) AS count FROM users`)
    .get() as { count: number };

  if (Number(existing.count) > 0) {
    return;
  }

  const now = new Date().toISOString();
  const alexId = crypto.randomUUID();
  const samId = crypto.randomUUID();
  const priyaId = crypto.randomUUID();

  // Create initial users and primary workspace atomically
  const acmeWorkspaceId = crypto.randomUUID();
  withTransaction(db, () => {
    const demoPassHash = hashPassword(crypto.randomBytes(24).toString('hex'));

    db.prepare(
      `INSERT INTO users (id, email, name, password_hash, created_at) VALUES (?, ?, ?, ?, ?)`
    ).run(alexId, 'alex@tracestack.dev', 'Alex Rivera', demoPassHash, now);

    db.prepare(
      `INSERT INTO users (id, email, name, password_hash, created_at) VALUES (?, ?, ?, ?, ?)`
    ).run(priyaId, 'priya@tracestack.dev', 'Priya Nair', demoPassHash, now);

    db.prepare(
      `INSERT INTO users (id, email, name, password_hash, created_at) VALUES (?, ?, ?, ?, ?)`
    ).run(samId, 'sam@northstar.io', 'Samira Chen', demoPassHash, now);

    db.prepare(
      `INSERT INTO workspaces (id, name, slug, created_at) VALUES (?, ?, ?, ?)`
    ).run(acmeWorkspaceId, 'Acme Core Platform', 'acme-core-platform', now);

    db.prepare(
      `INSERT INTO memberships (id, user_id, workspace_id, role, created_at) VALUES (?, ?, ?, 'OWNER', ?)`
    ).run(crypto.randomUUID(), alexId, acmeWorkspaceId, now);
  });

  const acmeCtx = resolveTenantContext(db, alexId, acmeWorkspaceId, 'OWNER');
  addWorkspaceMemberByEmail(db, acmeCtx, 'priya@tracestack.dev', 'ADMIN');

  // Second independent workspace owned by Samira (Alex is Viewer here, Priya has no access)
  const northstarWorkspace = createWorkspaceForUser(
    db,
    samId,
    'Samira Chen',
    'Northstar Commerce'
  );
  const northstarCtx = resolveTenantContext(db, samId, northstarWorkspace.id, 'OWNER');
  addWorkspaceMemberByEmail(db, northstarCtx, 'alex@tracestack.dev', 'VIEWER');

  // Projects in Acme Core Platform
  const apiGateway = createProject(db, acmeCtx, {
    name: 'api-gateway',
    environment: 'production',
    platform: 'node-typescript',
  });
  const checkoutWorker = createProject(db, acmeCtx, {
    name: 'checkout-worker',
    environment: 'production',
    platform: 'node-typescript',
  });
  const billingStaging = createProject(db, acmeCtx, {
    name: 'billing-service',
    environment: 'staging',
    platform: 'node-typescript',
  });

  // Project in Northstar Commerce
  const storefrontWeb = createProject(db, northstarCtx, {
    name: 'storefront-edge',
    environment: 'production',
    platform: 'edge-runtime',
  });

  // API keys (hashed at rest; plaintext discarded after seed ingestion)
  const apiGatewayKey = createProjectApiKey(
    db,
    acmeCtx,
    apiGateway.id,
    'Primary Prod Collector'
  );
  const oldRevokedKey = createProjectApiKey(
    db,
    acmeCtx,
    apiGateway.id,
    'Legacy Q3 Key'
  );
  revokeProjectApiKey(db, acmeCtx, apiGateway.id, oldRevokedKey.apiKey.id);

  const checkoutKey = createProjectApiKey(
    db,
    acmeCtx,
    checkoutWorker.id,
    'Worker Cluster Key'
  );
  const billingKey = createProjectApiKey(
    db,
    acmeCtx,
    billingStaging.id,
    'Staging Runner'
  );
  const northstarKey = createProjectApiKey(
    db,
    northstarCtx,
    storefrontWeb.id,
    'Edge Production Key'
  );

  // Realistic production occurrences routed through the actual ingestion service
  const gatewayResult = ingestEvents(
    db,
    apiGatewayKey.plaintextKey,
    [
      {
        eventType: 'exception',
        severity: 'fatal',
        exceptionType: 'PoolExhaustedError',
        message: 'Timeout acquiring PostgreSQL connection from pgbouncer pool after 5000ms',
        timestamp: hoursAgoIso(18),
        stackTrace: [
          'PoolExhaustedError: Timeout acquiring PostgreSQL connection from pgbouncer pool after 5000ms',
          '    at acquireConnection (src/db/pool.ts:84:15)',
          '    at async OrderRepository.findById (src/repositories/orderRepo.ts:42:22)',
          '    at async getOrderHandler (src/routes/orders.ts:29:18)',
          '    at Layer.handle (node_modules/express/lib/router/layer.js:95:5)',
          '    at processTicksAndRejections (node:internal/process/task_queues:95:5)',
        ].join('\n'),
        tags: { region: 'eu-west-2', release: 'v2.14.3', service: 'api-gateway' },
        context: { route: 'GET /v1/orders/:id', poolMax: 20, activeWaiting: 47 },
        metadata: {
          authorization: 'Bearer sensitive-token-that-gets-redacted',
          queryDurationMs: 5004,
          tenantSlug: 'enterprise-09',
        },
      },
      {
        eventType: 'exception',
        severity: 'fatal',
        exceptionType: 'PoolExhaustedError',
        message: 'Timeout acquiring PostgreSQL connection from pgbouncer pool after 5002ms',
        timestamp: hoursAgoIso(9),
        stackTrace: [
          'PoolExhaustedError: Timeout acquiring PostgreSQL connection from pgbouncer pool after 5002ms',
          '    at acquireConnection (src/db/pool.ts:84:15)',
          '    at async OrderRepository.findById (src/repositories/orderRepo.ts:42:22)',
          '    at async getOrderHandler (src/routes/orders.ts:29:18)',
          '    at Layer.handle (node_modules/express/lib/router/layer.js:95:5)',
        ].join('\n'),
        tags: { region: 'eu-west-2', release: 'v2.14.3', service: 'api-gateway' },
        context: { route: 'GET /v1/orders/:id', poolMax: 20, activeWaiting: 61 },
        metadata: { queryDurationMs: 5008 },
      },
      {
        eventType: 'exception',
        severity: 'fatal',
        exceptionType: 'PoolExhaustedError',
        message: 'Timeout acquiring PostgreSQL connection from pgbouncer pool after 5001ms',
        timestamp: hoursAgoIso(1.2),
        stackTrace: [
          'PoolExhaustedError: Timeout acquiring PostgreSQL connection from pgbouncer pool after 5001ms',
          '    at acquireConnection (src/db/pool.ts:84:15)',
          '    at async OrderRepository.findById (src/repositories/orderRepo.ts:42:22)',
          '    at async getOrderHandler (src/routes/orders.ts:29:18)',
          '    at Layer.handle (node_modules/express/lib/router/layer.js:95:5)',
        ].join('\n'),
        tags: { region: 'eu-west-2', release: 'v2.14.4', service: 'api-gateway' },
        context: { route: 'GET /v1/orders/:id', poolMax: 20, activeWaiting: 54 },
        metadata: { queryDurationMs: 5011 },
      },
      {
        eventType: 'exception',
        severity: 'error',
        exceptionType: 'JwtVerificationError',
        message: 'Token signature validation failed for issuer auth.acme.internal (keyId=k-2026-11)',
        timestamp: hoursAgoIso(14),
        stackTrace: [
          'JwtVerificationError: Token signature validation failed for issuer auth.acme.internal',
          '    at verifyAccessToken (src/auth/jwt.ts:63:11)',
          '    at requireAuthMiddleware (src/middleware/auth.ts:24:19)',
          '    at Layer.handle (node_modules/express/lib/router/layer.js:95:5)',
        ].join('\n'),
        tags: { region: 'us-east-1', release: 'v2.14.3' },
        context: { route: 'POST /v1/webhooks', ip: '10.42.18.9' },
        metadata: { access_token: 'secret-value-redacted', keyId: 'k-2026-11' },
      },
      {
        eventType: 'exception',
        severity: 'error',
        exceptionType: 'JwtVerificationError',
        message: 'Token signature validation failed for issuer auth.acme.internal (keyId=k-2026-11)',
        timestamp: hoursAgoIso(3.5),
        stackTrace: [
          'JwtVerificationError: Token signature validation failed for issuer auth.acme.internal',
          '    at verifyAccessToken (src/auth/jwt.ts:63:11)',
          '    at requireAuthMiddleware (src/middleware/auth.ts:24:19)',
          '    at Layer.handle (node_modules/express/lib/router/layer.js:95:5)',
        ].join('\n'),
        tags: { region: 'us-east-1', release: 'v2.14.4' },
        context: { route: 'POST /v1/webhooks', ip: '10.42.18.14' },
      },
      {
        eventType: 'log',
        severity: 'warning',
        exceptionType: 'UpstreamSlowResponse',
        message: 'Tax calculation provider exceeded 1200ms SLA threshold (1842ms)',
        timestamp: hoursAgoIso(6),
        stackTrace: [
          'UpstreamSlowResponse: Tax calculation provider exceeded 1200ms SLA threshold',
          '    at TaxClient.estimate (src/integrations/taxClient.ts:112:9)',
          '    at async calculateTotals (src/services/cartService.ts:78:16)',
        ].join('\n'),
        tags: { provider: 'avalara-eu', release: 'v2.14.3' },
        context: { latencyMs: 1842, thresholdMs: 1200 },
      },
      {
        eventType: 'log',
        severity: 'info',
        exceptionType: 'SchemaMigrationNotice',
        message: 'Completed rolling cache warmup for 1420 workspace route rules',
        timestamp: hoursAgoIso(22),
        tags: { release: 'v2.14.3' },
        context: { warmedKeys: 1420, durationMs: 312 },
      },
    ],
    'seed-gateway-01'
  );

  const checkoutResult = ingestEvents(
    db,
    checkoutKey.plaintextKey,
    [
      {
        eventType: 'exception',
        severity: 'error',
        exceptionType: 'TypeError',
        message: "Cannot read properties of undefined (reading 'currency') for cart 9a18e4d0-6f2a-4c32-8c9a-1182c7d91022",
        timestamp: hoursAgoIso(11),
        stackTrace: [
          "TypeError: Cannot read properties of undefined (reading 'currency')",
          '    at computeSettlementAmount (src/workers/settlement.ts:51:34)',
          '    at async processCheckoutJob (src/workers/checkoutWorker.ts:104:19)',
          '    at processTicksAndRejections (node:internal/process/task_queues:95:5)',
        ].join('\n'),
        tags: { queue: 'checkout-high', release: 'v1.9.2' },
        context: { workerId: 'wk-04', retryAttempt: 2 },
        metadata: { api_key: 'sk_live_sample_secret', orderAmountCents: 18400 },
      },
      {
        eventType: 'exception',
        severity: 'error',
        exceptionType: 'TypeError',
        message: "Cannot read properties of undefined (reading 'currency') for cart 3f71b2c8-9a04-4d11-9e55-9940a81b2011",
        timestamp: hoursAgoIso(2.4),
        stackTrace: [
          "TypeError: Cannot read properties of undefined (reading 'currency')",
          '    at computeSettlementAmount (src/workers/settlement.ts:51:34)',
          '    at async processCheckoutJob (src/workers/checkoutWorker.ts:104:19)',
          '    at processTicksAndRejections (node:internal/process/task_queues:95:5)',
        ].join('\n'),
        tags: { queue: 'checkout-high', release: 'v1.9.2' },
        context: { workerId: 'wk-02', retryAttempt: 1 },
        metadata: { orderAmountCents: 9200 },
      },
      {
        eventType: 'exception',
        severity: 'warning',
        exceptionType: 'IdempotencyConflict',
        message: 'Duplicate settlement webhook received for invoice inv_892014',
        timestamp: hoursAgoIso(36),
        stackTrace: [
          'IdempotencyConflict: Duplicate settlement webhook received',
          '    at handleStripeWebhook (src/webhooks/stripe.ts:74:13)',
        ].join('\n'),
        tags: { provider: 'stripe', release: 'v1.9.1' },
      },
    ],
    'seed-checkout-01'
  );

  ingestEvents(
    db,
    billingKey.plaintextKey,
    [
      {
        eventType: 'exception',
        severity: 'error',
        exceptionType: 'InvoiceRenderError',
        message: 'Missing VAT registration number for EU business customer',
        timestamp: hoursAgoIso(48),
        stackTrace: [
          'InvoiceRenderError: Missing VAT registration number for EU business customer',
          '    at renderPdfInvoice (src/billing/invoiceRenderer.ts:39:11)',
        ].join('\n'),
        tags: { region: 'eu-central-1', release: 'v0.8.7' },
      },
    ],
    'seed-billing-01'
  );

  // Northstar Commerce events (isolated to Northstar workspace)
  ingestEvents(
    db,
    northstarKey.plaintextKey,
    [
      {
        eventType: 'exception',
        severity: 'error',
        exceptionType: 'EdgeCacheTimeout',
        message: 'KV catalog lookup exceeded 250ms budget in region lhr',
        timestamp: hoursAgoIso(4),
        stackTrace: [
          'EdgeCacheTimeout: KV catalog lookup exceeded 250ms budget',
          '    at getCatalogItem (src/edge/catalog.ts:28:9)',
        ].join('\n'),
        tags: { pop: 'lhr', release: 'v4.2.0' },
      },
    ],
    'seed-northstar-01'
  );

  // Transition statuses & attach structured investigation to primary issue
  if (gatewayResult.issueIds[0]) {
    transitionIssueStatus(db, acmeCtx, gatewayResult.issueIds[0], 'UNRESOLVED');
    upsertInvestigation(db, acmeCtx, gatewayResult.issueIds[0], {
      status: 'IN_PROGRESS',
      summary:
        'PgBouncer transaction pool saturating during concurrent GET /v1/orders/:id spikes following v2.14.3 release.',
      rootCause:
        'OrderRepository.findById opens a secondary read query inside an outer transaction hold while awaiting tax estimate cache refresh.',
      resolutionNotes:
        'Move tax estimate lookup outside the DB connection scope and raise pool_timeout guard from 5000ms to fail-fast 2500ms with circuit breaker.',
    });
  }

  if (gatewayResult.issueIds[3]) {
    transitionIssueStatus(db, acmeCtx, gatewayResult.issueIds[3], 'RESOLVED');
  }

  if (checkoutResult.issueIds[1]) {
    transitionIssueStatus(db, acmeCtx, checkoutResult.issueIds[1], 'IGNORED');
  }
}
