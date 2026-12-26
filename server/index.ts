import 'dotenv/config';
import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { closeDatabase, getDb, initDatabase } from './db/database.js';
import { createMcpRouter } from './mcp/server.js';
import { createAuthRouter } from './routes/auth.js';
import { createChatRouter } from './routes/chat.js';
import { createCommerceRouter } from './routes/commerce.js';
import { createGroupRouter } from './routes/group.js';
import { stopAllSimulations } from './services/simulator.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export function createApp(dbPath?: string) {
  initDatabase(dbPath);

  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });
  app.use(
    cors({
      origin: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: [
        'Content-Type',
        'Authorization',
        'Accept',
        'Mcp-Session-Id',
        'MCP-Protocol-Version',
        'Last-Event-ID',
      ],
      exposedHeaders: ['Mcp-Session-Id'],
    })
  );
  app.use(express.json({ limit: '2mb' }));

  app.get('/health', (_req, res) => {
    const db = getDb();
    const restaurants = (db.prepare('SELECT COUNT(*) as c FROM restaurants').get() as { c: number }).c;
    const dishes = (db.prepare('SELECT COUNT(*) as c FROM dishes').get() as { c: number }).c;
    res.json({
      status: 'ok',
      service: 'twiggy-genie',
      mcp_endpoint: '/mcp',
      eval_token_endpoint: '/api/eval/token',
      dataset: { restaurants, dishes },
      timestamp: new Date().toISOString(),
    });
  });

  // Remote Streamable HTTP MCP Server (per-user Bearer auth)
  app.use('/mcp', createMcpRouter());

  // Twiggy Commerce, Auth, Eval Token, Genie Chat, Voice & Group Order APIs
  app.use('/api', createAuthRouter());
  app.use('/api', createCommerceRouter());
  app.use('/api', createChatRouter());
  app.use('/api', createGroupRouter());

  // Serve built Genie React SPA in production (Render single-service deployment)
  const webDistCandidates = [
    path.resolve(process.cwd(), 'dist/web'),
    path.resolve(__dirname, '../web'),
    path.resolve(__dirname, '../../dist/web'),
  ];
  const webDist = webDistCandidates.find((d) => fs.existsSync(path.join(d, 'index.html')));

  if (webDist) {
    app.use(express.static(webDist));
    app.get(/^(?!\/api|\/mcp|\/health).*/, (_req, res) => {
      res.sendFile(path.join(webDist, 'index.html'));
    });
  }

  // Clean JSON error handler (prevents HTML stack traces on malformed JSON bodies)
  app.use((err: Error & { status?: number; type?: string }, _req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) {
      next(err);
      return;
    }
    if (err.type === 'entity.parse.failed' || err.status === 400) {
      res.status(400).json({ error: 'Invalid JSON request body' });
      return;
    }
    res.status(err.status || 500).json({ error: err.message || 'Internal server error' });
  });

  return app;
}

// Start HTTP server when executed directly
const isMain =
  process.argv[1] &&
  (path.resolve(process.argv[1]) === path.resolve(__filename) ||
    process.argv[1].endsWith('server/index.ts') ||
    process.argv[1].endsWith('server/index.js'));

if (isMain) {
  const port = Number(process.env.PORT) || 3000;
  const app = createApp();
  const httpServer = app.listen(port, '0.0.0.0', () => {
    console.log(`Twiggy + Genie + MCP server running on http://0.0.0.0:${port}`);
    console.log(`  MCP Streamable HTTP : http://localhost:${port}/mcp`);
    console.log(`  Eval Token Endpoint : POST http://localhost:${port}/api/eval/token`);
  });

  const shutdown = () => {
    stopAllSimulations();
    httpServer.close(() => {
      closeDatabase();
      process.exit(0);
    });
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}
