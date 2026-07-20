import { Router, Request, Response } from 'express';
import {
  setupPassword, verifyPassword, isPasswordSet, isAuthenticated,
  lockVault, hasRecoveryPhrase, resetWithRecovery, dbPing,
  touchActivity, getSessionTimeout, setSessionTimeout,
} from '../../main/database';
import { getSolanaEndpoints } from '../../main/services/solana';
import { requireFields, assertStr, authRateLimit } from './middleware';
import { sniper, resetSwapSession } from './context';
import { logger } from '../../main/logger';

export function registerAuthRoutes(app: Router) {
  app.get('/api/health', (_req: Request, res: Response) => {
    const s = sniper.getStatus();
    let dbOnline = false;
    try { dbOnline = !!dbPing(); } catch (e: unknown) { logger.warn('DB ping on startup failed', { error: e instanceof Error ? e.message : String(e) }); }
    res.json({
      status: 'ok',
      uptime: process.uptime(),
      db: { connected: dbOnline },
      sniper: {
        enabled: s.enabled,
        running: s.running,
        positionCount: s.positionCount,
        detectedCount: s.detectedCount,
        walletConfigured: s.walletConfigured,
        autoExecute: s.autoExecute,
        health: s.health,
      },
      solana: { rpcs: getSolanaEndpoints() },
      memory: process.memoryUsage().rss,
      pid: process.pid,
    });
  });

  app.get('/api/app/version', (_req: Request, res: Response) => {
    try {
      const pkg = require('../../../package.json');
      res.json(pkg.version || '0.1.0');
    } catch { res.json('0.1.0'); }
  });

  app.use('/api/db', authRateLimit);
  app.post('/api/db/init', (req: Request, res: Response) => {
    try {
      const { password } = req.body;
      const missing = requireFields(req.body, ['password']);
      if (missing) { res.status(400).json({ success: false, error: missing }); return; }
      if (typeof password !== 'string' || password.length < 4) {
        res.status(400).json({ success: false, error: 'Password must be at least 4 characters' }); return;
      }
      if (isPasswordSet()) {
        res.json({ success: verifyPassword(password), firstRun: false });
        return;
      }
      const result = setupPassword(password);
      res.json({ success: result.success, firstRun: true, recoveryPhrase: result.recoveryPhrase });
    } catch (err) {
      logger.error('db:init failed', err);
      res.json({ success: false, error: 'Failed to set up password' });
    }
  });

  app.get('/api/db/check-auth', (_req: Request, res: Response) => {
    res.json({ authenticated: isAuthenticated(), passwordSet: isPasswordSet() });
  });

  app.post('/api/db/lock', (_req: Request, res: Response) => {
    lockVault();
    resetSwapSession();
    res.json({ success: true });
  });

  app.get('/api/db/has-recovery-phrase', (_req: Request, res: Response) => {
    res.json({ exists: hasRecoveryPhrase() });
  });

  app.post('/api/db/recover-with-phrase', (req: Request, res: Response) => {
    try {
      const missing = requireFields(req.body, ['phrase', 'newPassword']);
      if (missing) { res.status(400).json({ success: false, error: missing }); return; }
      const { phrase, newPassword } = req.body;
      if (!assertStr(phrase, 10) || !assertStr(newPassword, 4)) {
        res.status(400).json({ success: false, error: 'Invalid phrase or password' }); return;
      }
      const result = resetWithRecovery(phrase, newPassword);
      res.json({ success: result });
    } catch {
      res.json({ success: false, error: 'Invalid recovery phrase' });
    }
  });

  // Session / idle management (authenticated)
  app.post('/api/app/touch-activity', (_req: Request, res: Response) => {
    touchActivity();
    res.json({ success: true });
  });

  app.get('/api/app/idle-timeout', (_req: Request, res: Response) => {
    res.json(getSessionTimeout());
  });

  app.post('/api/app/idle-timeout', (req: Request, res: Response) => {
    try {
      const { timeoutMs } = req.body;
      if (typeof timeoutMs !== 'number') {
        res.status(400).json({ success: false, error: 'timeoutMs must be a number' }); return;
      }
      const ok = setSessionTimeout(timeoutMs);
      if (!ok) {
        res.status(400).json({ success: false, error: 'timeoutMs must be between 60000 (1 min) and 86400000 (24h)' }); return;
      }
      res.json({ success: true });
    } catch (err) {
      logger.error('set idle timeout failed', err);
      res.status(500).json({ success: false, error: 'Failed to set timeout' });
    }
  });
}
