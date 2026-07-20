import { createContextLogger } from '../logger';
import { WSOL_MINT } from '../constants';
import { CopyConfig } from '../../server/routes/types';

const log = createContextLogger('CopyTrade');

const CONFIG_KEYS: (keyof CopyConfig)[] = ['enabled', 'autoExecute', 'minWallets', 'windowMs', 'positionSizeUsd', 'maxSlippagePct', 'scanBeforeBuy', 'triggerTtlMs'];

interface CopyTrigger {
  tokenAddress: string;
  walletCount: number;
  wallets: string[];
  totalBuyAmount: number;
  timestamp: number;
  executed: boolean;
  failed: boolean;
}

interface CopyBuyOptions {
  positionSizeUsd?: number;
  scanBeforeBuy?: boolean;
}

function validateCopyConfig(partial: Partial<CopyConfig>): { valid: boolean; error?: string } {
  if (partial.enabled !== undefined && typeof partial.enabled !== 'boolean') return { valid: false, error: 'enabled must be boolean' };
  if (partial.autoExecute !== undefined && typeof partial.autoExecute !== 'boolean') return { valid: false, error: 'autoExecute must be boolean' };
  if (partial.minWallets !== undefined && (typeof partial.minWallets !== 'number' || partial.minWallets < 1 || partial.minWallets > 50)) return { valid: false, error: 'minWallets must be 1–50' };
  if (partial.positionSizeUsd !== undefined && (typeof partial.positionSizeUsd !== 'number' || partial.positionSizeUsd <= 0)) return { valid: false, error: 'positionSizeUsd must be positive' };
  if (partial.maxSlippagePct !== undefined && (typeof partial.maxSlippagePct !== 'number' || partial.maxSlippagePct < 0 || partial.maxSlippagePct > 100)) return { valid: false, error: 'maxSlippagePct must be 0–100' };
  if (partial.windowMs !== undefined && (typeof partial.windowMs !== 'number' || partial.windowMs < 1000)) return { valid: false, error: 'windowMs must be at least 1000' };
  if (partial.scanBeforeBuy !== undefined && typeof partial.scanBeforeBuy !== 'boolean') return { valid: false, error: 'scanBeforeBuy must be boolean' };
  if (partial.triggerTtlMs !== undefined && (typeof partial.triggerTtlMs !== 'number' || partial.triggerTtlMs < 10_000 || partial.triggerTtlMs > 3_600_000)) return { valid: false, error: 'triggerTtlMs must be 10000–3600000 (10s–1h)' };
  return { valid: true };
}

export class CopyTradeEngine {
  private config: CopyConfig = {
    enabled: true,
    autoExecute: false,
    minWallets: 3,
    windowMs: 10000,
    positionSizeUsd: 50,
    maxSlippagePct: 3,
    scanBeforeBuy: true,
    triggerTtlMs: 300_000, // 5 min
  };

  private triggers: CopyTrigger[] = [];
  private tokenBuys = new Map<string, { wallets: Map<string, { ts: number; amount: number }>; totalAmount: number }>();
  private copyBuyCallback: ((tokenAddress: string, options: CopyBuyOptions) => Promise<string | null>) | null = null;
  private evictionInterval: ReturnType<typeof setInterval> | null = null;

  constructor() {
    this.evictionInterval = setInterval(() => this.evictStale(), 30_000);
  }

  stop() {
    if (this.evictionInterval) { clearInterval(this.evictionInterval); this.evictionInterval = null; }
  }

  getConfig(): CopyConfig { return { ...this.config }; }

  setConfig(partial: Partial<CopyConfig>) {
    const v = validateCopyConfig(partial);
    if (!v.valid) { log.warn(`setConfig rejected: ${v.error}`); return { success: false, error: v.error }; }
    const filtered: Partial<CopyConfig> = {};
    for (const key of CONFIG_KEYS) {
      if (key in partial) (filtered as any)[key] = (partial as any)[key];
    }
    Object.assign(this.config, filtered);
    return { success: true };
  }

  getTriggers(): CopyTrigger[] { return [...this.triggers]; }

  onCopyBuy(cb: (tokenAddress: string, options: CopyBuyOptions) => Promise<string | null>) {
    this.copyBuyCallback = cb;
  }

  recordBuy(activity: { wallet?: string; tokenTransfers?: { mint: string }[]; solChange?: number; isBuy?: boolean }): CopyTrigger | null {
    if (!this.config.enabled) return null;
    if (activity.isBuy === false) return null;

    const tokenAddress = this.extractTokenAddress(activity);
    if (!tokenAddress) return null;

    const walletAddress = activity?.wallet;
    if (!walletAddress) return null;

    const now = Date.now();
    let entry = this.tokenBuys.get(tokenAddress);
    if (!entry) {
      entry = { wallets: new Map(), totalAmount: 0 };
      this.tokenBuys.set(tokenAddress, entry);
    }

    const existing = entry.wallets.get(walletAddress);
    if (existing && (now - existing.ts) < this.config.windowMs) return null;

    const buyAmount = Math.abs(activity?.solChange || 0);
    entry.wallets.set(walletAddress, { ts: now, amount: buyAmount });
    entry.totalAmount += buyAmount;

    if (entry.wallets.size >= this.config.minWallets) {
      return this.fireTrigger(tokenAddress, entry, now);
    }

    return null;
  }

  private extractTokenAddress(activity: { tokenTransfers?: { mint: string }[] }): string | null {
    const transfers = activity?.tokenTransfers;
    if (!transfers || transfers.length === 0) return null;
    for (const t of transfers) {
      if (t.mint && t.mint !== WSOL_MINT) return t.mint;
    }
    return null;
  }

  private fireTrigger(tokenAddress: string, entry: { wallets: Map<string, { ts: number; amount: number }>; totalAmount: number }, now: number): CopyTrigger {
    const existing = this.triggers.find(t => t.tokenAddress === tokenAddress);
    if (existing) {
      if (existing.executed) return existing;
      existing.walletCount = entry.wallets.size;
      existing.wallets = Array.from(entry.wallets.keys());
      existing.totalBuyAmount = entry.totalAmount;
      existing.timestamp = now;
      return existing;
    }

    const trigger: CopyTrigger = {
      tokenAddress,
      walletCount: entry.wallets.size,
      wallets: Array.from(entry.wallets.keys()),
      totalBuyAmount: entry.totalAmount,
      timestamp: now,
      executed: false,
      failed: false,
    };

    this.triggers = [trigger, ...this.triggers].slice(0, 50);
    log.info(`Copy trade trigger: ${tokenAddress} — ${trigger.walletCount} wallets bought`);

    if (this.config.autoExecute && this.copyBuyCallback) {
      const opts: CopyBuyOptions = {
        positionSizeUsd: this.config.positionSizeUsd,
        scanBeforeBuy: this.config.scanBeforeBuy,
      };
      this.copyBuyCallback(tokenAddress, opts).then(sig => {
        trigger.executed = !!sig;
        if (!sig) { trigger.failed = true; log.warn(`Copy buy returned null for ${tokenAddress}`); }
      }).catch(err => {
        trigger.failed = true;
        log.error(`Copy buy failed for ${tokenAddress}: ${err?.message || err}`);
      });
    }

    return trigger;
  }

  private evictStale() {
    const now = Date.now();

    // Evict stale triggers by TTL
    if (this.config.triggerTtlMs > 0) {
      this.triggers = this.triggers.filter(t => (now - t.timestamp) < this.config.triggerTtlMs);
    }

    // Evict stale wallet entries and decrement totalAmount
    for (const [token, entry] of this.tokenBuys) {
      if (entry.wallets.size === 0) { this.tokenBuys.delete(token); continue; }
      let evictedAmount = 0;
      for (const [wallet, data] of entry.wallets) {
        if (now - data.ts > this.config.windowMs * 2) {
          evictedAmount += data.amount;
          entry.wallets.delete(wallet);
        }
      }
      if (evictedAmount > 0) {
        entry.totalAmount = Math.max(0, entry.totalAmount - evictedAmount);
      }
      if (entry.wallets.size === 0) this.tokenBuys.delete(token);
    }
  }
}
