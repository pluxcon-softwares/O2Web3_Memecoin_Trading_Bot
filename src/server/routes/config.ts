import { Router, Request, Response } from 'express';
import { configGet, configSet } from '../../main/database';
import { setSolanaEndpoints, getSolanaEndpoints } from '../../main/services/solana';
import { ALLOWED_CONFIG_KEYS, assertStr, assertUrl, isBlockedHost } from './middleware';

export function registerConfigRoutes(app: Router) {
  // ── solana endpoints ────────────────────────────
  app.get('/api/config/solana-endpoints', (_req: Request, res: Response) => {
    try {
      const stored = configGet('solana_rpcs');
      let rpcs: string[] = [];
      if (stored) { try { rpcs = JSON.parse(stored); } catch { /* ignore */ } }
      const eps = getSolanaEndpoints();
      res.json({
        rpcs: rpcs.length > 0 ? rpcs : eps.rpcs,
        jito: configGet('solana_jito_url') || eps.jito,
        flashbots: eps.flashbots,
      });
    } catch { res.status(500).json(getSolanaEndpoints()); }
  });

  app.post('/api/config/solana-endpoints', async (req: Request, res: Response) => {
    try {
      const { rpcs, jito } = req.body;
      if (rpcs !== undefined) {
        if (!Array.isArray(rpcs) || rpcs.length === 0 || !rpcs.every((u: unknown) => typeof u === 'string' && assertUrl(u))) {
          res.status(400).json({ success: false, error: 'rpcs must be a non-empty array of valid URLs' }); return;
        }
        for (const u of rpcs) {
          try { if (await isBlockedHost(new URL(u).hostname)) { res.status(403).json({ success: false, error: `Blocked host in rpcs: ${u}` }); return; } } catch {}
        }
        configSet('solana_rpcs', JSON.stringify(rpcs));
      }
      if (jito !== undefined) {
        if (typeof jito !== 'string' || !assertUrl(jito)) {
          res.status(400).json({ success: false, error: 'jito must be a valid URL' }); return;
        }
        try { if (await isBlockedHost(new URL(jito).hostname)) { res.status(403).json({ success: false, error: 'Blocked jito URL host' }); return; } } catch {}
        configSet('solana_jito_url', jito);
      }
      setSolanaEndpoints(rpcs, jito);
      res.json({ success: true });
    } catch { res.status(500).json({ success: false }); }
  });

  // ── generic config access ──────────────────────
  app.get('/api/config/:key', (req: Request, res: Response) => {
    try {
      const blockedRead = ['master_salt', 'master_verification', 'master_recovery_hash', 'master_password_hash'];
      if (blockedRead.includes(req.params.key)) {
        res.status(403).json({ error: 'Config key not readable' }); return;
      }
      res.json(configGet(req.params.key));
    } catch { res.status(500).json(null); }
  });

  app.post('/api/config/:key', (req: Request, res: Response) => {
    try {
      if (!ALLOWED_CONFIG_KEYS.has(req.params.key)) {
        res.status(403).json({ success: false, error: 'Config key not in allowlist' }); return;
      }
      if (req.body.value === undefined || req.body.value === null) {
        res.status(400).json({ success: false, error: 'value is required' }); return;
      }
      configSet(req.params.key, req.body.value);
      res.json({ success: true });
    } catch { res.status(500).json({ success: false }); }
  });

  // ── keys ────────────────────────────────────────
  function maskKey(value: string): string {
    if (value.length <= 8) return value.slice(0, 2) + '****';
    return value.slice(0, 4) + '****' + value.slice(-4);
  }

  app.get('/api/keys', (_req: Request, res: Response) => {
    try {
      const raw = configGet('api_keys');
      if (raw) {
        const parsed = JSON.parse(raw);
        res.json(Object.entries(parsed).map(([service, value]) => ({ service, value: maskKey(value as string) })));
        return;
      }
      res.json([]);
    } catch { res.status(500).json([]); }
  });

  app.get('/api/keys/:service', (req: Request, res: Response) => {
    try {
      const raw = configGet(`api_key:${req.params.service}`);
      res.json(raw ? maskKey(raw) : null);
    } catch { res.status(500).json(null); }
  });

  app.post('/api/keys/:service', (req: Request, res: Response) => {
    try {
      const { service } = req.params;
      const { apiKey } = req.body;
      if (apiKey === undefined || apiKey === null || (typeof apiKey === 'string' && apiKey.trim() === '')) {
        res.status(400).json({ success: false, error: 'apiKey is required' }); return;
      }
      if (!assertStr(apiKey, 1, 2048)) {
        res.status(400).json({ success: false, error: 'Invalid API key' }); return;
      }
      configSet(`api_key:${service}`, apiKey);
      const raw = configGet('api_keys');
      const map: Record<string, string> = raw ? JSON.parse(raw) : {};
      map[service] = apiKey;
      configSet('api_keys', JSON.stringify(map));
      res.json({ success: true });
    } catch { res.status(500).json({ success: false }); }
  });

  app.delete('/api/keys/:service', (req: Request, res: Response) => {
    try {
      const { service } = req.params;
      const raw = configGet('api_keys');
      if (raw) {
        const map: Record<string, string> = JSON.parse(raw);
        delete map[service];
        configSet('api_keys', JSON.stringify(map));
      }
      res.json({ success: true });
    } catch { res.status(500).json({ success: false }); }
  });
}
