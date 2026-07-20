import { Router, Request, Response } from 'express';
import { configGet, configSet } from '../../main/database';
import { getSolanaEndpoints } from '../../main/services/solana';
import { logger } from '../../main/logger';
import { assertBool } from './middleware';
import { FLASHBOTS_SOLANA_RPC } from '../../main/constants';

export function registerMevRoutes(app: Router) {
  app.get('/api/mev/config', (_req: Request, res: Response) => {
    const defaults = { jitoEnabled: false, flashbotsEnabled: false, bundleMode: 'opportunistic', jitoTipPercent: 0.5, jitoTipCapLamports: 10000 };
    try {
      const raw = configGet('mev_config');
      if (raw) { res.json({ ...defaults, ...JSON.parse(raw) }); return; }
      res.json(defaults);
    } catch { res.status(500).json(defaults); }
  });

  app.post('/api/mev/config', (req: Request, res: Response) => {
    try {
      const body = req.body;
      if (body.jitoEnabled !== undefined && !assertBool(body.jitoEnabled)) {
        res.status(400).json({ error: 'jitoEnabled must be boolean' }); return;
      }
      if (body.flashbotsEnabled !== undefined && !assertBool(body.flashbotsEnabled)) {
        res.status(400).json({ error: 'flashbotsEnabled must be boolean' }); return;
      }
      if (body.jitoTipPercent !== undefined && (typeof body.jitoTipPercent !== 'number' || body.jitoTipPercent < 0 || body.jitoTipPercent > 50)) {
        res.status(400).json({ error: 'jitoTipPercent must be 0–50' }); return;
      }
      if (body.jitoTipCapLamports !== undefined && (typeof body.jitoTipCapLamports !== 'number' || body.jitoTipCapLamports < 0 || body.jitoTipCapLamports > 1e9)) {
        res.status(400).json({ error: 'jitoTipCapLamports must be 0–1e9' }); return;
      }
      const raw = configGet('mev_config');
      const current = raw ? JSON.parse(raw) : {};
      const merged = { ...current, ...body };
      configSet('mev_config', JSON.stringify(merged));
      res.json(merged);
    } catch { res.status(500).json(null); }
  });

  app.post('/api/mev/check-jito', async (_req: Request, res: Response) => {
    try {
      const eps = getSolanaEndpoints();
      const baseUrl = new URL(eps.jito).origin;
      const r = await fetch(`${baseUrl}/api/v1/bundles`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getTipAccounts', params: [] }),
        signal: AbortSignal.timeout(5000),
      });
      const body = (await r.json().catch(() => null)) as { result?: unknown[] } | null;
      res.json({ connected: (body?.result?.length ?? 0) > 0 || r.status === 429 });
    } catch { res.json({ connected: false }); }
  });

  app.post('/api/mev/check-flashbots', async (_req: Request, res: Response) => {
    try {
      const r = await fetch(FLASHBOTS_SOLANA_RPC, { signal: AbortSignal.timeout(5000) });
      res.json({ connected: r.ok || r.status === 405 });
    } catch { res.json({ connected: false }); }
  });

  app.get('/api/mev/status', async (_req: Request, res: Response) => {
    try {
      const eps = getSolanaEndpoints();
      const baseUrl = new URL(eps.jito).origin;
      const [jito, flashbots] = await Promise.all([
        fetch(`${baseUrl}/api/v1/bundles`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getTipAccounts', params: [] }),
          signal: AbortSignal.timeout(5000),
        }).then(async (r) => {
          const body = (await r.json().catch(() => null)) as { result?: unknown[] } | null;
          return (body?.result?.length ?? 0) > 0 || r.status === 429;
        }).catch((e: unknown) => { logger.debug('Jito status check failed', { error: e instanceof Error ? e.message : String(e) }); return false; }),
        fetch(FLASHBOTS_SOLANA_RPC, { signal: AbortSignal.timeout(5000) }).then(r => r.ok || r.status === 405).catch((e: unknown) => { logger.debug('Flashbots status check failed', { error: e instanceof Error ? e.message : String(e) }); return false; }),
      ]);
      res.json({ jitoAvailable: jito, flashbotsAvailable: flashbots });
    } catch { res.status(500).json({ jitoAvailable: false, flashbotsAvailable: false }); }
  });
}
