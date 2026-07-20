import { Router } from 'express';
import {
  configGet, configSet, getWallets, persistNow,
  getTrackedWallets, seedDefaultSmartWallets, removeTrackedWallet,
} from '../main/database';
import { setSolanaEndpoints } from '../main/services/solana';
import { isValidSolanaAddress } from '../main/services/solana';
import { logger } from '../main/logger';
import { broadcast } from './ws';
import { JUPITER_PRICE_API } from '../main/constants';

import {
  solana, sniper, mempool, scanner,
  paperEngine, copyEngine,
  pumpCache, coingeckoCache,
  setCleanupInterval, setActivityBroadcastRefill, setPriceInterval,
  getPriceInterval, getCleanupInterval, getActivityBroadcastRefill,
  TokenScanner,
} from './routes/context';
import {
  rateLimit, authRateLimit, requireAuth,
  rateLimitStore, authRateLimitStore,
} from './routes/middleware';
import { registerAuthRoutes } from './routes/auth';
import { registerWalletRoutes } from './routes/wallets';
import { registerRpcRoutes } from './routes/rpc';
import { registerSniperRoutes } from './routes/sniper';
import { registerTradingRoutes } from './routes/trading';
import { registerConfigRoutes } from './routes/config';
import { registerMarketRoutes } from './routes/market';
import { registerNotificationRoutes } from './routes/notifications';
import { registerEvmRoutes } from './routes/evm';
import { registerMevRoutes } from './routes/mev';
import { registerSidecarRoutes } from './routes/sidecar';

function startPricePusher() {
  if (getPriceInterval()) return;
  let running = false;
  const interval = setInterval(async () => {
    if (running) return;
    running = true;
    try {
      const res = await fetch(`${JUPITER_PRICE_API}/price?ids=SOL`);
      if (res.ok) {
        const data: any = await res.json();
        const price = data?.data?.SOL?.price ?? 0;
        broadcast('price:update', { prices: { SOL: price }, timestamp: Date.now() });
      }
    } catch { /* ignore */ }
    finally { running = false; }
  }, 30000);
  setPriceInterval(interval);
}

export async function shutdownServices() {
  logger.info('Shutting down all services...');
  try { sniper.shutdown(); } catch (err: any) { logger.warn('sniper.shutdown error', err?.message); }
  try { mempool.stop(); } catch (err: any) { logger.warn('mempool.stop error', err?.message); }
  try { copyEngine.stop(); } catch (err: any) { logger.warn('copyEngine.stop error', err?.message); }
  try { await solana.disconnect(); } catch (err: any) { logger.warn('solana.disconnect error', err?.message); }
  try { TokenScanner.stopEviction(); } catch (err: any) { logger.warn('scanner.stopEviction error', err?.message); }
  const pi = getPriceInterval();
  if (pi) { clearInterval(pi); setPriceInterval(null); }
  const ci = getCleanupInterval();
  if (ci) { clearInterval(ci); setCleanupInterval(null); }
  const abr = getActivityBroadcastRefill();
  if (abr) { clearInterval(abr); setActivityBroadcastRefill(null); }
  try { await persistNow(); } catch (err: any) { logger.warn('persist error on shutdown', err?.message); }
  logger.info('All services shut down');
}

function loadInitialState() {
  try {
    let rpcs: string[] | undefined;
    const savedRpcs = configGet('solana_rpcs');
    if (savedRpcs) {
      try { rpcs = JSON.parse(savedRpcs); } catch { /* ignore */ }
    } else {
      const oldSingle = configGet('solana_rpc') || configGet('rpc.solana');
      if (oldSingle) {
        rpcs = [oldSingle];
        configSet('solana_rpcs', JSON.stringify(rpcs));
      }
    }
    let savedJito = configGet('solana_jito_url');
    if (rpcs || savedJito) setSolanaEndpoints(rpcs, savedJito || undefined);
  } catch { /* use defaults */ }

  try {
    const raw = configGet('paper_state');
    if (raw) {
      const saved = JSON.parse(raw);
      if (saved.slippagePct != null) paperEngine.setSlippage(saved.slippagePct);
      if (saved.tradeDelayMs != null) paperEngine.setDelay(saved.tradeDelayMs);
      if (saved.mode) paperEngine.setMode(saved.mode);
      if (saved.balance != null) paperEngine.setBalance(saved.balance);
    }
  } catch { /* use defaults */ }

  try {
    const raw = configGet('copy_config');
    if (raw) {
      const parsed = JSON.parse(raw);
      const v = copyEngine.setConfig(parsed);
      if (!v.success) logger.warn(`Invalid copy config from DB: ${v.error}`);
    }
  } catch { /* use defaults */ }

  try {
    const tracked = getTrackedWallets();
    for (const w of tracked) {
      if (w.chain === 'solana' && !isValidSolanaAddress(w.address)) {
        removeTrackedWallet(w.address);
        continue;
      }
      mempool.watch(w.address, w.label, w.chain);
    }
    mempool.start();
  } catch { /* use empty tracking list */ }

  mempool.onActivity((activity) => {
    if (activity.isBuy) {
      const trigger = copyEngine.recordBuy(activity);
      if (trigger) broadcast('copy:trigger', trigger);
    }
  });
  copyEngine.onCopyBuy((tokenAddress, opts) => sniper.executeCopyBuy(tokenAddress, opts));

  try {
    const raw = configGet('sniper_config');
    if (raw) {
      const cfg = JSON.parse(raw);
      const v = sniper.setConfig(cfg);
      if (!v.success) logger.warn(`Invalid sniper config from DB: ${v.error}`);
      else if (cfg.autoStart && cfg.enabled) sniper.start();
    }
  } catch { logger.warn('Failed to load sniper config'); }

  seedDefaultSmartWallets();
}

export function registerRoutes(app: Router) {
  app.use(rateLimit);
  loadInitialState();
  startPricePusher();

  // Register public auth routes (no auth required)
  registerAuthRoutes(app);

  // Authenticated routes below
  app.use(requireAuth);

  // Register all authenticated route modules
  registerWalletRoutes(app);
  registerRpcRoutes(app);
  registerSniperRoutes(app);
  registerTradingRoutes(app);
  registerConfigRoutes(app);
  registerMarketRoutes(app);
  registerNotificationRoutes(app);
  registerEvmRoutes(app);
  registerMevRoutes(app);
  registerSidecarRoutes(app);

  // Clean stale rate limit entries every 5 min
  const ci = setInterval(() => {
    const now = Date.now();
    rateLimitStore.clean(now);
    authRateLimitStore.clean(now);
  }, 300_000);
  setCleanupInterval(ci);
}
