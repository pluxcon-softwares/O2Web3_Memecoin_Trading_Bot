import { Router, Request, Response } from 'express';
import { sendError } from './middleware';
import { sniper, scanner } from './context';

export function registerSniperRoutes(app: Router) {
  app.get('/api/sniper/config', (_req: Request, res: Response) => res.json(sniper.getConfig()));
  app.post('/api/sniper/config', (req: Request, res: Response) => {
    const body = req.body;
    const v = sniper.setConfig(body);
    if (!v.success) { res.status(400).json({ error: v.error }); return; }
    res.json({ success: true });
  });
  app.get('/api/sniper/status', (_req: Request, res: Response) => res.json(sniper.getStatus()));
  app.get('/api/sniper/detected', (_req: Request, res: Response) => res.json(sniper.getDetected()));
  app.get('/api/sniper/log', (_req: Request, res: Response) => res.json(sniper.getLog()));
  app.get('/api/sniper/positions', (_req: Request, res: Response) => res.json(sniper.getPositions()));
  app.post('/api/sniper/:id/sell', async (req: Request, res: Response) => {
    try {
      const sig = await sniper.sellPosition(req.params.id);
      res.json({ success: !!sig, signature: sig });
    } catch (err: unknown) { sendError(res, 500, 'Sell position failed', { error: err, context: 'POST /api/sniper/:id/sell' }); }
  });
  app.post('/api/sniper/sell-all', async (req: Request, res: Response) => {
    try {
      if (req.body?.confirm !== true) {
        res.status(400).json({ success: false, error: 'Confirmation required. Set confirm: true to proceed.' });
        return;
      }
      const result = await sniper.sellAllPositions();
      res.json(result);
    } catch { res.status(500).json({ success: false }); }
  });
  app.get('/api/sniper/aggregate-pnl', (_req: Request, res: Response) => res.json(sniper.getAggregatePnl()));
  app.post('/api/sniper/start', (_req: Request, res: Response) => {
    try { sniper.start(); res.json({ success: true }); }
    catch (err: unknown) { sendError(res, 500, 'Start failed', { error: err, context: 'POST /api/sniper/start' }); }
  });
  app.post('/api/sniper/stop', (_req: Request, res: Response) => { sniper.stop(); res.json({ success: true }); });

  // ── scanner ─────────────────────────────────────
  app.post('/api/scan/token', async (req: Request, res: Response) => {
    try {
      const { tokenAddress, chain } = req.body;
      if (!tokenAddress || typeof tokenAddress !== 'string') {
        res.status(400).json({ error: 'tokenAddress is required' }); return;
      }
      const r = await scanner.scan(tokenAddress, chain);
      res.json(r);
    } catch (err: unknown) { sendError(res, 500, 'Token scan failed', { error: err, context: 'POST /api/scan/token' }); }
  });
}
