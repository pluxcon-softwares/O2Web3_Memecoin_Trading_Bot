import { Router, Request, Response } from 'express';
import { isValidSolanaAddress } from '../../main/services/solana';
import { isBlockedHost, sendError } from './middleware';
import { solana } from './context';

export function registerRpcRoutes(app: Router) {
  app.post('/api/rpc/connect', async (req: Request, res: Response) => {
    try {
      const { chain, wsUrl } = req.body;
      if (wsUrl && typeof wsUrl === 'string') {
        if (!/^wss?:\/\/.+/.test(wsUrl)) { res.status(400).json({ error: 'Invalid wsUrl format' }); return; }
        try {
          const u = new URL(wsUrl);
          if (await isBlockedHost(u.hostname)) { res.status(403).json({ error: 'Blocked host' }); return; }
        } catch { res.status(400).json({ error: 'Invalid wsUrl' }); return; }
      }
      const r = await solana.connect(wsUrl);
      res.json(r);
    } catch (err: unknown) { sendError(res, 500, 'RPC connection failed', { error: err, context: 'POST /api/rpc/connect' }); }
  });

  app.post('/api/rpc/test', async (req: Request, res: Response) => {
    try {
      const { url } = req.body;
      if (!url || typeof url !== 'string') {
        res.status(400).json({ reachable: false, error: 'URL is required' });
        return;
      }
      let u: URL;
      try { u = new URL(url); } catch {
        res.status(400).json({ reachable: false, error: 'Invalid URL' });
        return;
      }
      if (u.protocol !== 'https:' && u.protocol !== 'http:') {
        res.status(400).json({ reachable: false, error: 'Only http/https URLs are allowed' });
        return;
      }
      if (await isBlockedHost(u.hostname)) {
        res.status(400).json({ reachable: false, error: 'URL points to a blocked/internal address' });
        return;
      }
      const target = url.replace(/^wss:\/\//, 'https://');
      const r = await fetch(target, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getHealth' }), signal: AbortSignal.timeout(10000) });
      if (!r.ok) { res.json({ reachable: false, error: `HTTP ${r.status}` }); return; }
      const j = (await r.json()) as { result?: string; error?: { message?: string } };
      res.json({ reachable: j?.result === 'ok', error: j?.error?.message || (j?.result === 'ok' ? undefined : 'Unexpected response') });
    } catch (err: unknown) { res.status(500).json({ reachable: false, error: (err instanceof Error ? err.message : String(err)) || 'Connection failed' }); }
  });

  app.post('/api/rpc/subscribe-token', async (req: Request, res: Response) => {
    try {
      const { chain, tokenAddress } = req.body;
      const r = await solana.subscribeToken(tokenAddress);
      res.json(r);
    } catch (err: unknown) { sendError(res, 500, 'Token subscription failed', { error: err, context: 'POST /api/rpc/subscribe-token' }); }
  });

  app.post('/api/rpc/disconnect', (_req: Request, res: Response) => {
    solana.disconnect();
    res.json(true);
  });

  // ── chains ──────────────────────────────────────
  app.get('/api/chains', (_req: Request, res: Response) => {
    res.json([
      { id: 'solana', name: 'Solana', icon: '◎', enabled: true, rpcUrl: '', dexName: 'Jupiter', nativeToken: 'SOL', type: 'solana' },
      { id: 'ethereum', name: 'Ethereum', icon: 'Ξ', enabled: true, rpcUrl: '', dexName: 'Uniswap V2/V3', nativeToken: 'ETH', type: 'evm' },
      { id: 'base', name: 'Base', icon: '⬡', enabled: true, rpcUrl: '', dexName: 'Uniswap V3', nativeToken: 'ETH', type: 'evm' },
      { id: 'bsc', name: 'BNB Chain', icon: '◆', enabled: true, rpcUrl: '', dexName: 'PancakeSwap', nativeToken: 'BNB', type: 'evm' },
    ]);
  });

  app.get('/api/chains/:id', (req: Request, res: Response) => {
    res.json({ id: req.params.id, name: req.params.id });
  });
}
