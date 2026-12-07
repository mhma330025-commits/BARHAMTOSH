import dotenv from 'dotenv';
dotenv.config();

import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { initSchema } from './server/db.ts';
import { createApiRouter } from './server/routes.ts';
import { seedIfEmpty } from './server/seed.ts';
import { attachWebSocketServer } from './server/ws.ts';
import { createAuthV2Router, ensureBarhamtoshAuthSchema } from './server/auth-v2.ts';

export async function createServerApp(options: { withVite?: boolean } = {}) {
  initSchema();
  ensureBarhamtoshAuthSchema();
  seedIfEmpty();

  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '4mb' }));
  app.use(express.urlencoded({ extended: true }));

  const uploadsDir = path.resolve(process.cwd(), 'uploads');
  if (!fs.existsSync(uploadsDir)) {
    fs.mkdirSync(uploadsDir, { recursive: true });
  }
  app.use('/uploads', express.static(uploadsDir));

  // Central phone/password auth is mounted first; legacy OTP-only endpoints are blocked outside explicit tests.
  app.use('/api/auth', createAuthV2Router());
  app.use('/api', createApiRouter());

  if (options.withVite !== false) {
    if (process.env.NODE_ENV === 'production') {
      const distDir = path.resolve(process.cwd(), 'dist');
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    } else {
      const { createServer: createViteServer } = await import('vite');
      const vite = await createViteServer({
        server: { middlewareMode: true },
        appType: 'spa',
      });
      app.use(vite.middlewares);
    }
  }

  return app;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve('server.ts');
if (isMain) {
  const PORT = Number(process.env.PORT || 3000);
  createServerApp({ withVite: true }).then((app) => {
    const server = http.createServer(app);
    attachWebSocketServer(server);
    server.listen(PORT, '0.0.0.0', () => {
      console.log(`BARHAMTOSH Super App + WebSocket running on http://0.0.0.0:${PORT}`);
    });
  });
}
