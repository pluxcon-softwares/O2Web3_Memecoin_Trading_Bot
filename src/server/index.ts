import express from 'express';
import cors from 'cors';
import http from 'http';
import https from 'https';
import fs from 'fs';
import path from 'path';
import { initDatabase, startAutoBackup, stopAutoBackup } from '../main/database';
import { logger } from '../main/logger';
import { registerRoutes, shutdownServices } from './api';
import { initWebSocket, closeWebSocket } from './ws';

function requestLogger(req: express.Request, res: express.Response, next: express.NextFunction) {
  const start = Date.now();
  res.on('finish', () => {
    const ms = Date.now() - start;
    logger.info(`${req.method} ${req.originalUrl} ${res.statusCode} ${ms}ms`);
  });
  next();
}

const PORT = parseInt(process.env.O2WEB3_PORT || '3001', 10);
const isDev = process.env.NODE_ENV !== 'production';

async function validateEnv(): Promise<void> {
  const dataDir = process.env.O2WEB3_DATA_DIR || path.join(process.cwd(), 'data');
  try {
    const fs = await import('fs');
    fs.accessSync(dataDir, fs.constants.W_OK);
  } catch {
    // Directory may not exist yet — database init will create it
    const fs = await import('fs');
    const parent = path.dirname(dataDir);
    fs.accessSync(parent, fs.constants.W_OK);
  }
}

async function main() {
  await validateEnv();
  logger.info(`O2Web3 Server starting (port=${PORT}, dev=${isDev})`);

  await initDatabase();
  startAutoBackup();
  logger.info('Database initialized');

  const app = express();
  app.use(cors({
    origin: isDev ? ['http://localhost:5173', 'http://localhost:3001'] : false,
    credentials: isDev,
  }));

  // Trust proxy when behind nginx/cloudflare (X-Forwarded-For)
  app.set('trust proxy', 1);
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('X-XSS-Protection', '1; mode=block');
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'");
    next();
  });
  app.use(requestLogger);
  app.use(express.json({ limit: '1mb' }));

  // API routes
  registerRoutes(app);

  // Global error handler — catch unhandled errors and return consistent response
  app.use((err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    logger.error('Unhandled error', err);
    res.status(500).json({ success: false, error: 'Internal server error' });
  });

  // Serve built renderer in production
  if (!isDev) {
    const staticDir = path.join(__dirname, '../../renderer');
    app.use(express.static(staticDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(staticDir, 'index.html'));
    });
    logger.info('Serving static files from', staticDir);
  }

  // TLS — read cert/key from env vars or data dir; fall back to plain HTTP
  const certPath = process.env.O2WEB3_TLS_CERT;
  const keyPath = process.env.O2WEB3_TLS_KEY;
  let server: http.Server;
  if (certPath && keyPath) {
    try {
      const cert = fs.readFileSync(certPath);
      const key = fs.readFileSync(keyPath);
      server = https.createServer({ cert, key }, app);
      logger.info('TLS enabled — serving over HTTPS');
    } catch (err) {
      logger.warn('Failed to load TLS cert/key, falling back to HTTP', err);
      server = http.createServer(app);
    }
  } else {
    server = http.createServer(app);
    logger.info('No TLS cert/key configured — serving over HTTP (use O2WEB3_TLS_CERT/O2WEB3_TLS_KEY for HTTPS)');
  }
  initWebSocket(server);

  // Track active connections to drain on shutdown
  const activeConnections = new Set<import('net').Socket>();
  server.on('connection', (socket) => {
    activeConnections.add(socket);
    socket.on('close', () => activeConnections.delete(socket));
  });

  server.listen(PORT, () => {
    const proto = server instanceof https.Server ? 'https' : 'http';
    logger.info(`O2Web3 Server listening on ${proto}://localhost:${PORT}`);
    if (isDev) {
      console.log(`\n  🦍 O2Web3 server running at ${proto}://localhost:${PORT}`);
      console.log(`  Open http://localhost:5173 in browser (Vite dev server)\n`);
    }
  });

  // Graceful shutdown
  let shuttingDown = false;
  const shutdown = async () => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info('Shutting down...');

    // Stop accepting new connections
    server.close(() => logger.info('Server closed'));

    // Forceful shutdown after timeout
    const force = setTimeout(() => {
      logger.warn('Forced shutdown after timeout');
      process.exit(1);
    }, 10000);

    try {
      stopAutoBackup();
      activeConnections.forEach(s => s.destroy());
      activeConnections.clear();
      closeWebSocket();
      await shutdownServices();
      clearTimeout(force);
      process.exit(0);
    } catch (err) {
      logger.error('Shutdown error', err);
      clearTimeout(force);
      process.exit(1);
    }
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
  process.on('uncaughtException', (error) => {
    logger.error('Uncaught exception', error);
    if (!isDev) shutdown();
    else process.exit(1);
  });
  let rejectionCount = 0;
  process.on('unhandledRejection', (reason) => {
    rejectionCount++;
    logger.error(`Unhandled rejection (count=${rejectionCount})`, reason);
    if (!isDev && rejectionCount >= 3) shutdown();
  });
}

main().catch((err) => {
  logger.error('Fatal error', err instanceof Error ? err : new Error(String(err)));
  process.exit(1);
});
