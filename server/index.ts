import 'dotenv/config';
import cors from 'cors';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { initDatabase } from './db/database.js';
import { createMcpRouter } from './mcp/server.js';
import { createAuthRouter } from './routes/auth.js';
import { createChatRouter } from './routes/chat.js';
import { createCommerceRouter } from './routes/commerce.js';
import { createGroupRouter } from './routes/group.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export function createApp(dbPath?: string) {
  initDatabase(dbPath);

  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '2mb' }));

  app.get('/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'twiggy-genie',
      mcp_endpoint: '/mcp',
      eval_token_endpoint: '/api/eval/token',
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
  app.listen(port, '0.0.0.0', () => {
    console.log(`Twiggy + Genie + MCP server running on http://0.0.0.0:${port}`);
    console.log(`  MCP Streamable HTTP : http://localhost:${port}/mcp`);
    console.log(`  Eval Token Endpoint : POST http://localhost:${port}/api/eval/token`);
  });
}
