import { Router, Request, Response } from 'express';
import { solana, coingeckoCache } from './context';

export function registerSidecarRoutes(app: Router) {
  // ── sidecar ─────────────────────────────────────
  app.get('/api/sidecar/health', async (_req: Request, res: Response) => {
    try {
      const connected = await solana.checkConnection();
      res.json({ running: connected, healthy: connected });
    } catch { res.status(500).json({ running: false, healthy: false }); }
  });

  app.post('/api/sidecar/balance', async (req: Request, res: Response) => {
    try {
      const { address } = req.body;
      if (!address || typeof address !== 'string') {
        res.status(400).json({ balance: 0 }); return;
      }
      const balance = await solana.getBalance(address);
      res.json({ balance });
    } catch { res.status(500).json({ balance: 0 }); }
  });

  app.post('/api/sidecar/quote', async (req: Request, res: Response) => {
    try {
      const { inputMint, outputMint, amount, slippageBps } = req.body;
      if (!inputMint || typeof inputMint !== 'string' || !outputMint || typeof outputMint !== 'string' || typeof amount !== 'number' || amount <= 0) {
        res.status(400).json(null); return;
      }
      res.json(await solana.jupiterQuote(inputMint, outputMint, amount, slippageBps));
    } catch { res.status(500).json(null); }
  });

  app.post('/api/sidecar/swap-tx', async (req: Request, res: Response) => {
    try {
      const { quoteResponse, userPubkey, prioritizationFee } = req.body;
      if (!quoteResponse || typeof userPubkey !== 'string') {
        res.status(400).json(null); return;
      }
      res.json(await solana.buildSwapTx(quoteResponse, userPubkey, prioritizationFee));
    } catch { res.status(500).json(null); }
  });

  app.post('/api/sidecar/send-tx', async (req: Request, res: Response) => {
    try {
      const { base64Tx } = req.body;
      if (!base64Tx || typeof base64Tx !== 'string' || base64Tx.length < 100 || !/^[A-Za-z0-9+/=]+$/.test(base64Tx)) {
        res.status(400).json({ signature: '', error: 'Invalid base64 transaction' }); return;
      }
      const signature = await solana.sendTx(base64Tx);
      res.json({ signature: signature || '' });
    } catch { res.status(500).json({ signature: '' }); }
  });

  app.get('/api/sidecar/tip-accounts', async (_req: Request, res: Response) => {
    try {
      res.json(await solana.jitoGetTipAccounts());
    } catch { res.status(500).json({ tipAccounts: [] }); }
  });

  app.post('/api/sidecar/submit-bundle', async (req: Request, res: Response) => {
    try {
      const { transactions, tipPubkey } = req.body;
      if (!Array.isArray(transactions) || transactions.length === 0 || transactions.length > 5) {
        res.status(400).json({ bundleId: '', accepted: false, error: 'transactions must be 1-5 items' }); return;
      }
      res.json(await solana.submitJitoBundle(transactions, tipPubkey));
    } catch { res.status(500).json({ bundleId: '', accepted: false }); }
  });

  app.post('/api/sidecar/submit-flashbots-bundle', async (req: Request, res: Response) => {
    try {
      const { transactions, blockNumber } = req.body;
      if (!Array.isArray(transactions) || transactions.length === 0 || transactions.length > 5) {
        res.status(400).json({ bundleId: '', accepted: false, error: 'transactions must be 1-5 items' }); return;
      }
      if (typeof blockNumber !== 'number' || blockNumber <= 0) {
        res.status(400).json({ bundleId: '', accepted: false, error: 'Invalid blockNumber' }); return;
      }
      res.json(await solana.submitFlashbotsBundle(transactions, blockNumber));
    } catch { res.status(500).json({ bundleId: '', accepted: false }); }
  });

  app.get('/api/sidecar/ping', (_req: Request, res: Response) => {
    res.json({ pong: true, timestamp: Date.now() });
  });

  // ── perf ────────────────────────────────────────
  app.get('/api/perf/latency', async (_req: Request, res: Response) => {
    try {
      const samples: number[] = [];
      for (let i = 0; i < 5; i++) {
        const start = Date.now();
        await solana.checkConnection();
        samples.push(Date.now() - start);
      }
      samples.sort((a, b) => a - b);
      const avg = samples.reduce((a, b) => a + b, 0) / samples.length;
      const p95Idx = Math.floor(samples.length * 0.95);
      res.json({ solana: { avg: Math.round(avg), p95: samples[p95Idx] || 0, count: samples.length } });
    } catch { res.json({ solana: { avg: 0, p95: 0, count: 0 } }); }
  });

  app.get('/api/perf/rpc-stats', async (_req: Request, res: Response) => {
    try {
      const connected = await solana.checkConnection();
      res.json([{ chain: 'solana', rpc: 'mainnet-beta', connected, latencyMs: 0, subscribed: 0 }]);
    } catch { res.json([{ chain: 'solana', rpc: 'mainnet-beta', connected: false, latencyMs: 0, subscribed: 0 }]); }
  });

  app.post('/api/perf/clear-cache', (_req: Request, res: Response) => {
    coingeckoCache.data = null;
    coingeckoCache.ts = 0;
    res.json({ success: true });
  });
}
