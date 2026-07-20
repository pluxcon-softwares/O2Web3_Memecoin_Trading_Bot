import { Router, Request, Response } from 'express';
import {
  getPositions, getTradeHistory, configGet, configSet, getWallets, verifyPassword, exportWallet, exportWalletUnlocked,
} from '../../main/database';
import { assertPosNum, requireFields, sendError, swapRateLimitStore, SWAP_RATE_LIMIT, SWAP_RATE_WINDOW_MS } from './middleware';
import { solana, paperEngine, copyEngine, sniper, isSwapSessionValid, markSwapSessionAuthed } from './context';
import { broadcast } from '../ws';
import { logger } from '../../main/logger';
import { Position, TradeHistory } from './types';
import { WSOL_MINT, USDC_MINT, DEFAULT_SWAP_AMOUNT, LAMPORTS_PER_SOL, SOL_USD_ESTIMATE } from '../../main/constants';

const bs58: { decode(s: string): Uint8Array; encode(b: Uint8Array): string } = require('bs58');

export function registerTradingRoutes(app: Router) {
  // ── positions ───────────────────────────────────
  app.get('/api/positions', (_req: Request, res: Response) => {
    try { res.json(getPositions()); } catch { res.status(500).json([]); }
  });

  app.get('/api/positions/history', (_req: Request, res: Response) => {
    try { res.json(getTradeHistory()); } catch { res.status(500).json([]); }
  });

  app.post('/api/positions/panic-sell', async (req: Request, res: Response) => {
    try {
      if (req.body?.confirm !== true) {
        res.status(400).json({ success: false, error: 'Confirmation required. Set confirm: true to proceed.' });
        return;
      }
      const open = getPositions('open');
      const now = Date.now();
      for (const pos of open) {
        broadcast('trade:triggered', { positionId: pos.id, action: 'sell', reason: 'panic', timestamp: now });
      }
      try {
        const result = await sniper.sellAllPositions();
        res.json({ sold: (result as { sold?: number }).sold || 0, failed: (result as { failed?: number }).failed || 0 });
      } catch (sellErr: unknown) {
        logger.error('panic-sell execution failed', sellErr instanceof Error ? sellErr : new Error(String(sellErr)));
        res.json({ sold: 0, failed: open.length });
      }
    } catch (err: unknown) { res.status(500).json({ error: err instanceof Error ? err.message : 'Panic sell failed' }); }
  });

  app.post('/api/positions/:id/price', (req: Request, res: Response) => {
    try {
      const { id } = req.params;
      const { price } = req.body;
      const positions = getPositions();
      const pos = (positions as Position[]).find((p) => p.id === id);
      if (pos) {
        const pnlPct = pos.entry_price > 0 ? ((price - pos.entry_price) / pos.entry_price) * 100 : 0;
        const pnlUsd = pos.amount_usd * (pnlPct / 100);
        res.json({ id, current_price: price, pnl_percent: pnlPct, pnl_usd: pnlUsd });
        return;
      }
      res.json({ id, current_price: price, pnl_percent: 0, pnl_usd: 0 });
    } catch { res.status(500).json({ id: req.params.id, current_price: req.body.price, pnl_percent: 0, pnl_usd: 0 }); }
  });

  // ── deploy ──────────────────────────────────────
  app.get('/api/deploy/status', (_req: Request, res: Response) => {
    try {
      const step = configGet('deploy:step') || 'idle';
      res.json({ step, timestamp: Date.now(), progress: step === 'idle' ? 0 : step === 'deploying' ? 55 : 100 });
    } catch { res.status(500).json({ step: 'idle', timestamp: Date.now(), progress: 0 }); }
  });

  app.post('/api/deploy/run', async (_req: Request, res: Response) => {
    try {
      configSet('deploy:step', 'deploying');
      const blockhash = await solana.getLatestBlockhash();
      if (!blockhash) { res.status(500).json({ step: 'error', error: 'Could not get blockhash from RPC' }); return; }
      configSet('deploy:step', 'confirming');
      const wallets = getWallets();
      if (wallets.length === 0) { res.status(400).json({ step: 'error', error: 'No wallets configured' }); return; }
      broadcast('deploy:progress', { step: 'ready', progress: 100 });
      configSet('deploy:step', 'ready');
      res.json({ step: 'ready', blockhash, wallet: wallets[0]?.address || '' });
    } catch (err: unknown) {
      configSet('deploy:step', 'error');
      logger.error('deploy:run failed', err instanceof Error ? err : new Error(String(err)));
      res.status(500).json({ step: 'error', error: 'Deploy preparation failed' });
    }
  });

  app.post('/api/deploy/swap', async (req: Request, res: Response) => {
    try {
      const ip = req.ip || req.socket.remoteAddress || 'unknown';
      const swapAllowed = await swapRateLimitStore.check(ip, SWAP_RATE_LIMIT, SWAP_RATE_WINDOW_MS);
      if (!swapAllowed) {
        res.status(429).json({ step: 'error', error: 'Swap rate limit exceeded. Max 5 swaps per minute.' }); return;
      }

      const { tokenAddress, amountUsd, slippagePct, password } = req.body;
      if (!tokenAddress || typeof tokenAddress !== 'string') {
        res.status(400).json({ step: 'error', error: 'tokenAddress is required' }); return;
      }
      if (typeof amountUsd !== 'number' || amountUsd <= 0) {
        res.status(400).json({ step: 'error', error: 'amountUsd must be a positive number' }); return;
      }

      // Session-based password: allow password-less swaps for 5 minutes after last password auth
      if (!password || typeof password !== 'string') {
        if (!isSwapSessionValid()) {
          res.status(401).json({ step: 'error', error: 'Password required (re-authenticate after 5 min idle)' }); return;
        }
      } else {
        if (!verifyPassword(password)) {
          res.status(401).json({ step: 'error', error: 'Invalid password' }); return;
        }
        markSwapSessionAuthed();
      }

      const wallets = getWallets();
      if (wallets.length === 0) {
        res.status(400).json({ step: 'error', error: 'No wallets configured' }); return;
      }
      const wallet = wallets[0];
      const exported = password
        ? exportWallet(wallet.id, password)
        : exportWalletUnlocked(wallet.id);
      if (!exported || !exported.privateKey || typeof exported.privateKey !== 'string') {
        res.status(500).json({ step: 'error', error: 'Failed to decrypt wallet private key' }); return;
      }

      const solAmount = amountUsd / SOL_USD_ESTIMATE;
      const amountLamports = Math.round(solAmount * LAMPORTS_PER_SOL);
      const slippageBps = Math.round((slippagePct || 3) * 100);

      const quote = await solana.jupiterQuote(WSOL_MINT, tokenAddress, amountLamports, slippageBps);
      if (!quote) { res.status(500).json({ step: 'error', error: 'Failed to get Jupiter quote' }); return; }
      const swapTx = await solana.buildSwapTx(quote, wallet.address);
      if (!swapTx || !(swapTx as { swapTransaction?: string }).swapTransaction) {
        res.status(500).json({ step: 'error', error: 'Failed to build swap transaction' }); return;
      }

      const { Keypair, VersionedTransaction } = await import('@solana/web3.js');
      const secretKey = bs58.decode(exported.privateKey as string);
      const tx = VersionedTransaction.deserialize(Buffer.from((swapTx as { swapTransaction: string }).swapTransaction, 'base64'));
      tx.sign([Keypair.fromSecretKey(secretKey)]);
      const signedTx = Buffer.from(tx.serialize()).toString('base64');
      const signature = await solana.sendTx(signedTx);
      if (!signature) {
        res.status(500).json({ step: 'error', error: 'Transaction failed to send' }); return;
      }
      res.json({ step: 'done', txSignature: signature });
    } catch (err: unknown) {
      logger.error('deploy:swap failed', err instanceof Error ? err : new Error(String(err)));
      res.status(500).json({ step: 'error', error: 'Swap execution failed' });
    }
  });

  app.post('/api/deploy/reset', (_req: Request, res: Response) => {
    configSet('deploy:step', 'idle');
    res.json({ success: true });
  });

  app.get('/api/deploy/max-amount', async (_req: Request, res: Response) => {
    try {
      const wallets = getWallets();
      if (wallets.length === 0) { res.status(400).json({ maxUsd: 0, phase: 'idle', swapsExecuted: 0 }); return; }
      const balance = await solana.getBalance(wallets[0].address);
      const solBalance = balance / LAMPORTS_PER_SOL;
      const phase = solBalance < 1 ? 'micro' : solBalance < 10 ? 'small' : solBalance < 100 ? 'medium' : 'large';
      res.json({ maxUsd: Math.floor(solBalance * SOL_USD_ESTIMATE), phase, swapsExecuted: 0 });
    } catch {
      res.status(500).json({ maxUsd: 500, phase: 'micro', swapsExecuted: 0 });
    }
  });

  // ── paper trade ─────────────────────────────────
  function persistPaper() {
    try { configSet('paper_state', JSON.stringify(paperEngine.getState())); } catch (e: unknown) { logger.warn('persistPaper failed', { error: e instanceof Error ? e.message : String(e) }); }
  }

  app.get('/api/paper/state', (_req: Request, res: Response) => {
    try {
      const raw = configGet('paper_state');
      if (raw) {
        const saved = JSON.parse(raw);
        if (saved.slippagePct != null) paperEngine.setSlippage(saved.slippagePct);
        if (saved.tradeDelayMs != null) paperEngine.setDelay(saved.tradeDelayMs);
        if (saved.mode) paperEngine.setMode(saved.mode);
        if (saved.balance != null) paperEngine.setBalance(saved.balance);
      }
    } catch (e: unknown) { logger.warn('paper state load failed', { error: e instanceof Error ? e.message : String(e) }); }
    res.json(paperEngine.getState());
  });

  app.post('/api/paper/mode', (req: Request, res: Response) => {
    if (!['paper', 'live', 'conservative', 'aggressive'].includes(req.body.mode)) {
      res.status(400).json({ error: 'Invalid mode' }); return;
    }
    paperEngine.setMode(req.body.mode); persistPaper(); res.json(true);
  });
  app.post('/api/paper/reset', (req: Request, res: Response) => {
    if (!assertPosNum(req.body.balance)) { res.status(400).json({ error: 'balance must be a positive number' }); return; }
    paperEngine.reset(req.body.balance); persistPaper(); res.json(true);
  });
  app.post('/api/paper/deposit', (req: Request, res: Response) => {
    if (!assertPosNum(req.body.amount)) { res.status(400).json({ error: 'amount must be a positive number' }); return; }
    paperEngine.deposit(req.body.amount); persistPaper(); res.json(true);
  });
  app.post('/api/paper/withdraw', (req: Request, res: Response) => {
    if (!assertPosNum(req.body.amount)) { res.status(400).json({ error: 'amount must be a positive number' }); return; }
    paperEngine.withdraw(req.body.amount); persistPaper(); res.json(true);
  });
  app.post('/api/paper/slippage', (req: Request, res: Response) => {
    if (typeof req.body.pct !== 'number' || req.body.pct < 0 || req.body.pct > 100) {
      res.status(400).json({ error: 'slippage must be 0–100' }); return;
    }
    paperEngine.setSlippage(req.body.pct); persistPaper(); res.json(true);
  });
  app.post('/api/paper/delay', (req: Request, res: Response) => {
    if (!Number.isInteger(req.body.ms) || req.body.ms < 0 || req.body.ms > 3600000) {
      res.status(400).json({ error: 'delay must be 0–3600000ms' }); return;
    }
    paperEngine.setDelay(req.body.ms); persistPaper(); res.json(true);
  });

  // ── copy trade ──────────────────────────────────
  app.get('/api/copy/config', (_req: Request, res: Response) => {
    try { res.json(copyEngine.getConfig()); }
    catch (err: unknown) { res.status(500).json({ error: err instanceof Error ? err.message : 'Failed' }); }
  });

  app.post('/api/copy/config', (req: Request, res: Response) => {
    try {
      const body = req.body;
      const v = copyEngine.setConfig(body);
      if (!v.success) { res.status(400).json({ error: v.error }); return; }
      configSet('copy_config', JSON.stringify(copyEngine.getConfig()));
      res.json(copyEngine.getConfig());
    } catch (err: unknown) { res.status(500).json({ error: err instanceof Error ? err.message : 'Failed' }); }
  });

  app.get('/api/copy/triggers', (_req: Request, res: Response) => {
    try { res.json(copyEngine.getTriggers()); }
    catch (err: unknown) { res.status(500).json({ error: err instanceof Error ? err.message : 'Failed' }); }
  });

  // ── backtest ────────────────────────────────────
  app.post('/api/backtest/run', (req: Request, res: Response) => {
    try {
      const config = req.body.config;
      const positions = getPositions();
      const closed = (positions as Position[]).filter((p) => p.status === 'closed' && p.pnl_usd != null);
      if (closed.length > 0) {
        let wins = 0;
        let losses = 0;
        let totalWin = 0;
        let totalLoss = 0;
        let peak = 0;
        let maxDrawdown = 0;
        let cumPnl = 0;
        const trades = closed.map((t) => {
          const pnl = t.pnl_usd || 0;
          cumPnl += pnl;
          if (pnl >= 0) { wins++; totalWin += pnl; } else { losses++; totalLoss += Math.abs(pnl); }
          if (cumPnl > peak) peak = cumPnl;
          const dd = peak > 0 ? ((peak - cumPnl) / peak) * 100 : 0;
          if (dd > maxDrawdown) maxDrawdown = dd;
          return { ...t, pnl };
        });
        const total = wins + losses;
        const balance = config?.initialBalance || 1000;
        const finalBalance = balance + cumPnl;
        res.json({
          initialBalance: balance, finalBalance, totalPnl: cumPnl,
          totalPnlPercent: balance > 0 ? (cumPnl / balance) * 100 : 0,
          winRate: total > 0 ? (wins / total) * 100 : 0,
          totalTrades: total, maxDrawdownPercent: maxDrawdown,
          avgPnl: total > 0 ? cumPnl / total : 0, trades,
        });
        return;
      }
      res.status(400).json({ success: false, error: 'No closed positions with PnL data available for backtest' });
    } catch {
      res.status(500).json({ success: false, error: 'Backtest failed' });
    }
  });
}
