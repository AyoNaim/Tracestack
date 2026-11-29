import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { getDb } from './src/server/db/client.ts';
import { seedDatabaseIfEmpty } from './src/server/db/seed.ts';
import { logEvent } from './src/server/logger.ts';
import { attachRequestIdMiddleware, createV1Router } from './src/server/routes/v1.ts';

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

async function startServer(): Promise<void> {
  // Initialize database & seed realistic multi-tenant baseline if empty
  const db = getDb();
  seedDatabaseIfEmpty(db);

  const app = express();
  app.set('trust proxy', 1);

  // Baseline security headers
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  app.use(attachRequestIdMiddleware);
  app.use(express.json({ limit: '260kb' }));

  app.use('/api/v1', createV1Router());

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir, { maxAge: '1d' }));
    app.get('*', (_req, res) => {
      const indexPath = path.join(distDir, 'index.html');
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    logEvent({
      severity: 'info',
      message: `TraceStack server listening on http://0.0.0.0:${PORT} (${isProduction ? 'production' : 'development'})`,
      route: 'startup',
    });
  });
}

startServer().catch((err) => {
  logEvent({
    severity: 'error',
    message: err instanceof Error ? err.message : 'Fatal startup failure',
    route: 'startup',
  });
  process.exit(1);
});
