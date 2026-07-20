import { Router, Request, Response } from 'express';
import {
  getWallets, addWallet, deleteWallet, exportWallet,
  getTrackedWallets, addTrackedWallet, removeTrackedWallet,
  getSmartWallets, addSmartWallet, deleteSmartWallet, seedDefaultSmartWallets,
} from '../../main/database';
import { isValidSolanaAddress } from '../../main/services/solana';
import { requireFields, sendError } from './middleware';
import { solana, mempool, smartCacheState, getActivityBroadcastTokens, decActivityBroadcastTokens } from './context';
import { broadcast } from '../ws';
import crypto from 'crypto';
import { encode as bs58Encode } from 'bs58';
import { logger } from '../../main/logger';
import { SmartWallet } from './types';

export function registerWalletRoutes(app: Router) {
  // ── wallets ─────────────────────────────────────
  app.get('/api/wallets', (_req: Request, res: Response) => {
    res.json(getWallets());
  });

  app.post('/api/wallets', (req: Request, res: Response) => {
    try {
      const wallet = req.body;
      const missing = requireFields(wallet, ['address']);
      if (missing) { res.status(400).json({ success: false, error: missing }); return; }
      if (typeof wallet.address !== 'string' || wallet.address.length < 10) {
        res.status(400).json({ success: false, error: 'Invalid address' }); return;
      }
      if (wallet.privateKey && (typeof wallet.privateKey !== 'string' || wallet.privateKey.length < 10)) {
        res.status(400).json({ success: false, error: 'Invalid private key' }); return;
      }
      if (wallet.chain && !['solana', 'ethereum', 'base', 'bsc'].includes(wallet.chain)) {
        res.status(400).json({ success: false, error: 'Unsupported chain' }); return;
      }
      if (!wallet.id) wallet.id = wallet.address || `wallet-${Date.now()}`;
      if (wallet.label && !wallet.name) wallet.name = wallet.label;
      res.json(addWallet(wallet));
    } catch (err: unknown) {
      sendError(res, 500, 'Failed to add wallet', { error: err, context: 'POST /api/wallets' });
    }
  });

  app.post('/api/wallets/:id/export', async (req: Request, res: Response) => {
    try {
      const result = exportWallet(req.params.id, req.body.password);
      if (!result) { res.json({ success: false, error: 'Wallet not found' }); return; }
      if (result.decryptError) { res.json({ success: false, error: result.decryptError }); return; }
      res.json({ success: true, ...result });
    } catch (err: unknown) {
      sendError(res, 500, 'Failed to export wallet', { error: err, context: 'POST /api/wallets/:id/export' });
    }
  });

  app.delete('/api/wallets/:id', (req: Request, res: Response) => {
    deleteWallet(req.params.id);
    res.json(true);
  });

  // ── tracking ────────────────────────────────────
  app.get('/api/tracking', (_req: Request, res: Response) => {
    res.json(mempool.getTracked());
  });

  app.post('/api/tracking', (req: Request, res: Response) => {
    const { address, label, chain } = req.body;
    if (!address || typeof address !== 'string') {
      res.status(400).json({ success: false, error: 'address is required' });
      return;
    }
    if (chain === 'solana' && !isValidSolanaAddress(address)) {
      res.status(400).json({ success: false, error: `Invalid Solana address: ${address}` });
      return;
    }
    mempool.watch(address, label, chain);
    addTrackedWallet(address, label, chain);
    res.json({ address, label: label || 'Tracked', chain, winRate: 0, totalTrades: 0, pnl: 0 });
  });

  app.delete('/api/tracking/:address', (req: Request, res: Response) => {
    const { address } = req.params;
    if (!address || typeof address !== 'string') {
      logger.warn(`tracking:removeTracked called with invalid address: ${JSON.stringify(address)}`);
      res.json({ success: false, error: 'Invalid address' });
      return;
    }
    mempool.unwatch(address);
    removeTrackedWallet(address);
    res.json({ success: true });
  });

  app.post('/api/tracking/:address/score', async (req: Request, res: Response) => {
    const address = req.params.address;
    if (!isValidSolanaAddress(address)) { res.json({ score: 0, activityDays: 0, txCount: 0, totalSolMoved: 0 }); return; }
    try {
      const sigs = await Promise.race([
        solana.getSignaturesForAddress(address, 20),
        new Promise<never>((_, reject) => setTimeout(() => reject(new Error('Timeout')), 10000)),
      ]);
      const uniqueDays = new Set<number>();
      let totalSolMoved = 0;
      const txResults = await Promise.allSettled(
        sigs.map((sig: { signature: string }) =>
          Promise.race([
            solana.getTransaction(sig.signature),
            new Promise<null>((_, reject) => setTimeout(() => reject(new Error('Timeout')), 5000)),
          ])
        )
      );
      for (const r of txResults) {
        if (r.status !== 'fulfilled' || !r.value) continue;
        const tx = r.value;
        if (tx?.blockTime) uniqueDays.add(Math.floor(tx.blockTime / 86400));
        const pre = tx?.meta?.preBalances?.[0] || 0;
        const post = tx?.meta?.postBalances?.[0] || 0;
        totalSolMoved += Math.abs(post - pre);
      }
      const activityScore = Math.min(40, uniqueDays.size * 8);
      const volumeScore = Math.min(40, Math.floor(totalSolMoved / 1e9));
      const consistencyScore = sigs.length >= 10 ? 20 : sigs.length * 2;
      res.json({
        score: Math.min(100, activityScore + volumeScore + consistencyScore),
        activityDays: uniqueDays.size,
        txCount: sigs.length,
        totalSolMoved: totalSolMoved / 1e9,
      });
    } catch {
      res.json({ score: 0, activityDays: 0, txCount: 0, totalSolMoved: 0 });
    }
  });

  app.post('/api/tracking/activity', (req: Request, res: Response) => {
    if (getActivityBroadcastTokens() <= 0) {
      res.status(429).json({ success: false, error: 'Too many activity broadcasts, slow down' });
      return;
    }
    decActivityBroadcastTokens();
    const body = req.body;
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      res.status(400).json({ success: false, error: 'Body must be a JSON object' });
      return;
    }
    const safe = Object.fromEntries(
      Object.entries(body).filter(([k]) => !k.startsWith('__') && k !== 'constructor' && k !== '__proto__')
    );
    if (JSON.stringify(safe).length > 65536) {
      res.status(400).json({ success: false, error: 'Payload too large' });
      return;
    }
    broadcast('tracking:activity', safe);
    res.json({ success: true });
  });

  // ── smart wallets ───────────────────────────────
  let { smartCache, smartCacheTs, SMART_CACHE_TTL } = smartCacheState;

  function updateSmartCache(wallets: SmartWallet[]) {
    smartCacheState.smartCache = wallets;
    smartCacheState.smartCacheTs = Date.now();
  }

  app.get('/api/smart/scan', async (_req: Request, res: Response) => {
    try {
      const wallets = getSmartWallets().map(w => ({
        ...w,
        address: w.address || generateSolanaAddress(`smart-wallet-${w.label}`),
      }));
      updateSmartCache(wallets);
      res.json(wallets);
    } catch (err: unknown) { res.status(500).json([]); }
  });

  app.get('/api/smart/cached', async (_req: Request, res: Response) => {
    try {
      if (smartCacheState.smartCache.length === 0 || Date.now() - smartCacheState.smartCacheTs > smartCacheState.SMART_CACHE_TTL) {
        const wallets = getSmartWallets().map(w => ({
          ...w,
          address: w.address || generateSolanaAddress(`smart-wallet-${w.label}`),
        }));
        updateSmartCache(wallets);
      }
      res.json(smartCacheState.smartCache);
    } catch { res.status(500).json([]); }
  });

  app.post('/api/smart/wallet', (req: Request, res: Response) => {
    try {
      const w = req.body;
      const missing = requireFields(w, ['address', 'label']);
      if (missing) { res.status(400).json({ success: false, error: missing }); return; }
      addSmartWallet(w);
      updateSmartCache(getSmartWallets());
      res.json({ success: true });
    } catch (err: unknown) { sendError(res, 400, 'Failed to add smart wallet', { error: err, context: 'POST /api/smart/wallet' }); }
  });

  app.delete('/api/smart/wallet/:address', (req: Request, res: Response) => {
    try {
      deleteSmartWallet(req.params.address);
      updateSmartCache(getSmartWallets());
      res.json({ success: true });
    } catch { res.status(500).json({ success: false }); }
  });
}

function generateSolanaAddress(seed: string): string {
  const hash = crypto.createHash('sha256').update(seed).digest();
  return bs58Encode(Buffer.from(hash));
}
