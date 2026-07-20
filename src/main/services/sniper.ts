const bs58: { decode(s: string): Uint8Array; encode(b: Uint8Array): string } = require('bs58');
import { SolanaClient } from './solana';
import { TokenScanner } from './scanner';
import { getWallets, exportWalletUnlocked, configSet, configGet, addPosition, updatePosition, getPositions, enqueueOperation, dequeueOperation, completeOperation, getPendingOperations, failStaleOperations, addKnownAddress, getKnownAddresses, addTradeHistory } from '../database';
import { sendNotification, NotificationConfig } from './notifications';
import { logger, createContextLogger } from '../logger';
import { TAKE_RATE_FEE_WALLET } from '../take-rate';
import { WSOL_MINT, DEXSCREENER_API, DEXSCREENER_BASE_URL, JUPITER_PRICE_API, SOL_USD_ESTIMATE } from '../constants';

const log = createContextLogger('SniperBot');
const COOLDOWN_MS = 60_000;
const RETRY_DELAY_MS = 2000;
const POSITION_UPDATE_INTERVAL_MS = 15_000;
const RATE_LIMIT_TOKENS = 10;
const RATE_LIMIT_WINDOW_MS = 60_000;
const NOTIFICATIONS_KEY = 'notification_config';
const DEXSCREENER_WS = 'wss://io.dexscreener.com/dex/solana';

function getSlippageBpsForAttempt(base: number, attempt: number): number {
  return Math.round((base + (attempt - 1) * 2) * 100);
}

export type LogType = 'detected' | 'bought' | 'sold' | 'skipped' | 'error' | 'security_fail' | 'info';

export interface SniperConfig {
  enabled: boolean;
  autoStart: boolean;
  buyAmountUsd: number;
  maxSlippagePct: number;
  maxRetries: number;
  scanIntervalMs: number;
  minLiquidityUsd: number;
  maxTokens: number;
  walletId: string | null;
  walletRotation: string[];
  autoExecute: boolean;
  useJito: boolean;
  jitoTipLamports: number;
  checkHoneypot: boolean;
  maxHoneypotScore: number;
  takeProfitPct: number;
  stopLossPct: number;
  trailingStopLossPct: number;
  checkBalance: boolean;
  minSolBalance: number;
  useWebSocket: boolean;
  maxErrorsPerMinute: number;
}

export interface SniperLogEntry {
  id: number;
  timestamp: number;
  tokenAddress: string;
  symbol: string;
  type: LogType;
  message: string;
  txSignature?: string;
}

export interface DetectedToken {
  address: string;
  symbol: string;
  name: string;
  chain: string;
  priceUsd: number;
  liquidityUsd: number;
  volume24h: number;
  marketCap: number;
  dexUrl: string;
  detectedAt: number;
  bought: boolean;
  securityScore?: number;
  txSignature?: string;
}

export interface SniperPosition {
  id: string;
  tokenAddress: string;
  symbol: string;
  name: string;
  chain: string;
  entryPrice: number;
  currentPrice: number;
  highestPrice: number;
  amount: number;
  amountUsd: number;
  pnlPercent: number;
  pnlUsd: number;
  status: 'open' | 'closed';
  buyTx: string;
  sellTx?: string;
  boughtAt: number;
  soldAt?: number;
  walletId: string;
}

export interface AggregatePnl {
  totalPnlUsd: number;
  totalPnlPercent: number;
  openPnlUsd: number;
  openPnlPercent: number;
  closedPnlUsd: number;
  closedPnlPercent: number;
  openCount: number;
  closedCount: number;
  totalInvested: number;
  totalReturned: number;
}

export interface HealthStatus {
  healthy: boolean;
  errorsLastMinute: number;
  maxErrorsPerMinute: number;
  circuitBreakerTripped: boolean;
  wsConnected: boolean;
}

function validateSniperConfig(p: Partial<SniperConfig>): { valid: boolean; error?: string } {
  if (p.enabled !== undefined && typeof p.enabled !== 'boolean') return { valid: false, error: 'enabled must be boolean' };
  if (p.autoStart !== undefined && typeof p.autoStart !== 'boolean') return { valid: false, error: 'autoStart must be boolean' };
  if (p.buyAmountUsd !== undefined && (typeof p.buyAmountUsd !== 'number' || p.buyAmountUsd <= 0)) return { valid: false, error: 'buyAmountUsd must be positive' };
  if (p.maxSlippagePct !== undefined && (typeof p.maxSlippagePct !== 'number' || p.maxSlippagePct < 0 || p.maxSlippagePct > 100)) return { valid: false, error: 'maxSlippagePct must be 0–100' };
  if (p.maxRetries !== undefined && (typeof p.maxRetries !== 'number' || p.maxRetries < 1)) return { valid: false, error: 'maxRetries must be ≥1' };
  if (p.scanIntervalMs !== undefined && (typeof p.scanIntervalMs !== 'number' || p.scanIntervalMs < 1000)) return { valid: false, error: 'scanIntervalMs must be ≥1000' };
  if (p.minLiquidityUsd !== undefined && (typeof p.minLiquidityUsd !== 'number' || p.minLiquidityUsd < 0)) return { valid: false, error: 'minLiquidityUsd must be ≥0' };
  if (p.maxTokens !== undefined && (typeof p.maxTokens !== 'number' || p.maxTokens < 1)) return { valid: false, error: 'maxTokens must be ≥1' };
  if (p.takeProfitPct !== undefined && (typeof p.takeProfitPct !== 'number' || p.takeProfitPct <= 0)) return { valid: false, error: 'takeProfitPct must be positive' };
  if (p.stopLossPct !== undefined && (typeof p.stopLossPct !== 'number' || p.stopLossPct <= 0)) return { valid: false, error: 'stopLossPct must be positive' };
  if (p.trailingStopLossPct !== undefined && (typeof p.trailingStopLossPct !== 'number' || p.trailingStopLossPct < 0)) return { valid: false, error: 'trailingStopLossPct must be ≥0' };
  if (p.jitoTipLamports !== undefined && (typeof p.jitoTipLamports !== 'number' || p.jitoTipLamports < 0)) return { valid: false, error: 'jitoTipLamports must be ≥0' };
  if (p.maxHoneypotScore !== undefined && (typeof p.maxHoneypotScore !== 'number' || p.maxHoneypotScore < 0 || p.maxHoneypotScore > 100)) return { valid: false, error: 'maxHoneypotScore must be 0–100' };
  if (p.maxErrorsPerMinute !== undefined && (typeof p.maxErrorsPerMinute !== 'number' || p.maxErrorsPerMinute < 1)) return { valid: false, error: 'maxErrorsPerMinute must be ≥1' };
  if (p.minSolBalance !== undefined && (typeof p.minSolBalance !== 'number' || p.minSolBalance < 0)) return { valid: false, error: 'minSolBalance must be ≥0' };
  if (p.useJito !== undefined && typeof p.useJito !== 'boolean') return { valid: false, error: 'useJito must be boolean' };
  if (p.checkHoneypot !== undefined && typeof p.checkHoneypot !== 'boolean') return { valid: false, error: 'checkHoneypot must be boolean' };
  if (p.checkBalance !== undefined && typeof p.checkBalance !== 'boolean') return { valid: false, error: 'checkBalance must be boolean' };
  if (p.useWebSocket !== undefined && typeof p.useWebSocket !== 'boolean') return { valid: false, error: 'useWebSocket must be boolean' };
  if (p.autoExecute !== undefined && typeof p.autoExecute !== 'boolean') return { valid: false, error: 'autoExecute must be boolean' };
  return { valid: true };
}

const DEFAULT_CONFIG: SniperConfig = {
  enabled: false,
  autoStart: false,
  buyAmountUsd: 50,
  maxSlippagePct: 15,
  maxRetries: 3,
  scanIntervalMs: 10000,
  minLiquidityUsd: 100,
  maxTokens: 20,
  walletId: null,
  walletRotation: [],
  autoExecute: false,
  useJito: false,
  jitoTipLamports: 10000,
  checkHoneypot: true,
  maxHoneypotScore: 40,
  takeProfitPct: 50,
  stopLossPct: 30,
  trailingStopLossPct: 15,
  checkBalance: true,
  minSolBalance: 0.01,
  useWebSocket: true,
  maxErrorsPerMinute: 10,
};

function parsePrivateKey(keyStr: string): Uint8Array {
  try { return bs58.decode(keyStr); } catch {}
  try {
    const hex = keyStr.startsWith('0x') ? keyStr.slice(2) : keyStr;
    return Buffer.from(hex, 'hex');
  } catch {}
  try { return Uint8Array.from(JSON.parse(keyStr)); } catch {}
  throw new Error('Unable to parse private key. Use base58, hex, or byte array.');
}

function sleep(ms: number) { return new Promise(r => setTimeout(r, ms)); }

class RateLimiter {
  private tokens: number;
  private lastRefill: number;
  private maxTokens: number;
  private windowMs: number;
  constructor(maxTokens: number, windowMs: number) {
    this.maxTokens = maxTokens; this.windowMs = windowMs;
    this.tokens = maxTokens; this.lastRefill = Date.now();
  }
  private refill() {
    const now = Date.now(); const elapsed = now - this.lastRefill;
    this.tokens = Math.min(this.maxTokens, this.tokens + (elapsed / this.windowMs) * this.maxTokens);
    this.lastRefill = now;
  }
  async acquire(): Promise<boolean> {
    this.refill();
    if (this.tokens >= 1) { this.tokens -= 1; return true; }
    await sleep(Math.min(Math.ceil((1 - this.tokens) * (this.windowMs / this.maxTokens)), 10_000));
    this.refill();
    if (this.tokens >= 1) { this.tokens -= 1; return true; }
    return false;
  }
}

export class SniperBot {
  private scanInterval: ReturnType<typeof setInterval> | null = null;
  private updateInterval: ReturnType<typeof setInterval> | null = null;
  private solMonitorInterval: ReturnType<typeof setInterval> | null = null;
  private ws: WebSocket | null = null;
  private wsReconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private wsBlocked = false;
  private config: SniperConfig = { ...DEFAULT_CONFIG };
  private detectedTokens: DetectedToken[] = [];
  private positions: SniperPosition[] = [];
  private log: SniperLogEntry[] = [];
  private nextLogId = 1;
  private knownAddresses = new Set<string>();
  private cooldowns = new Map<string, number>();
  private tokenCount = 0;
  private buying = false;
  private selling = new Set<string>();
  private rotIdx = 0;
  private solana: SolanaClient;
  private scanner: TokenScanner;
  private dexRateLimiter = new RateLimiter(RATE_LIMIT_TOKENS, RATE_LIMIT_WINDOW_MS);
  private shutdownRequested = false;
  private errorTimestamps: number[] = [];
  private circuitTripped = false;

  constructor(solana: SolanaClient, scanner: TokenScanner) {
    this.solana = solana;
    this.scanner = scanner;
  }

  getConfig() { return { ...this.config }; }

  setConfig(partial: Partial<SniperConfig>) {
    const v = validateSniperConfig(partial);
    if (!v.valid) { log.warn(`setConfig rejected: ${v.error}`); return { success: false, error: v.error }; }
    const wasEnabled = this.config.enabled;
    const prevJson = JSON.stringify(this.config);
    this.config = { ...this.config, ...partial };
    if (JSON.stringify(this.config) !== prevJson) {
      configSet('sniper_config', JSON.stringify(this.config));
    }
    if (this.config.enabled && !wasEnabled) this.start();
    if (!this.config.enabled && wasEnabled) this.stop();
    return { success: true };
  }

  getStatus() {
    return {
      running: this.scanInterval !== null,
      enabled: this.config.enabled,
      tokenCount: this.tokenCount,
      detectedCount: this.detectedTokens.length,
      positionCount: this.positions.filter(p => p.status === 'open').length,
      lastScan: this.log.length > 0 ? this.log[0].timestamp : null,
      walletConfigured: !!this.config.walletId || this.config.walletRotation.length > 0,
      autoExecute: this.config.autoExecute,
      solBalance: this._lastBalance,
      walletRotation: this.config.walletRotation,
      health: this.getHealth(),
    };
  }

  getHealth(): HealthStatus {
    const now = Date.now();
    while (this.errorTimestamps.length > 0 && this.errorTimestamps[0] < now - 60000) {
      this.errorTimestamps.shift();
    }
    return {
      healthy: !this.circuitTripped && this.errorTimestamps.length < this.config.maxErrorsPerMinute,
      errorsLastMinute: this.errorTimestamps.length,
      maxErrorsPerMinute: this.config.maxErrorsPerMinute,
      circuitBreakerTripped: this.circuitTripped,
      wsConnected: this.ws !== null && this.ws?.readyState === WebSocket.OPEN,
    };
  }

  private recordError() {
    this.errorTimestamps.push(Date.now());
    const now = Date.now();
    while (this.errorTimestamps.length > 0 && this.errorTimestamps[0] < now - 60000) {
      this.errorTimestamps.shift();
    }
    if (this.errorTimestamps.length >= this.config.maxErrorsPerMinute && !this.circuitTripped) {
      this.circuitTripped = true;
      log.error(`Circuit breaker tripped — ${this.errorTimestamps.length} errors in last minute`);
      this.addLog('error', '', '', `Circuit breaker tripped — ${this.errorTimestamps.length} errors/min. Stopping.`);
      this.stop();
    }
  }

  private async checkSolBalances() {
    if (this.shutdownRequested) return;
    const rows = getWallets();
    for (const row of rows) {
      if (!row.address) continue;
      try {
        const balance = await this.solana.getBalance(row.address);
        const sol = balance / 1e9;
        const minSol = this.config.minSolBalance;
        if (sol < minSol * 0.5) {
          log.warn(`Wallet ${row.id?.slice(0, 8)} critically low on SOL: ${sol.toFixed(4)} SOL (min: ${minSol})`);
          this.addLog('info', '', '', `⚠ Low SOL: ${row.id?.slice(0, 8)} has ${sol.toFixed(4)} SOL`);
        } else if (sol < minSol) {
          log.warn(`Wallet ${row.id?.slice(0, 8)} low on SOL: ${sol.toFixed(4)} SOL (min: ${minSol})`);
        }
      } catch { /* skip */ }
    }
  }

  getDetected() { return [...this.detectedTokens].sort((a, b) => b.detectedAt - a.detectedAt); }
  getLog() { return [...this.log].sort((a, b) => b.timestamp - a.timestamp); }
  getPositions() { return [...this.positions].sort((a, b) => b.boughtAt - a.boughtAt); }

  getAggregatePnl(): AggregatePnl {
    let totalInvested = 0, totalReturned = 0;
    let openPnlUsd = 0, openInvested = 0;
    let closedPnlUsd = 0, closedInvested = 0;
    let openCount = 0, closedCount = 0;

    for (const p of this.positions) {
      const invested = p.amountUsd;
      if (p.entryPrice <= 0) {
        if (p.status === 'open') { openCount++; openInvested += invested; }
        else { closedCount++; closedInvested += invested; }
        totalInvested += invested;
        continue;
      }
      const currentValue = invested * (p.currentPrice / p.entryPrice);
      const pnl = currentValue - invested;

      if (p.status === 'open') { openCount++; openPnlUsd += pnl; openInvested += invested; }
      else { closedCount++; closedPnlUsd += pnl; closedInvested += invested; }
      totalInvested += invested;
      totalReturned += currentValue;
    }
    const totalPnlUsd = totalReturned - totalInvested;
    return {
      totalPnlUsd,
      totalPnlPercent: totalInvested > 0 ? (totalPnlUsd / totalInvested) * 100 : 0,
      openPnlUsd,
      openPnlPercent: openInvested > 0 ? (openPnlUsd / openInvested) * 100 : 0,
      closedPnlUsd,
      closedPnlPercent: closedInvested > 0 ? (closedPnlUsd / closedInvested) * 100 : 0,
      openCount, closedCount, totalInvested, totalReturned,
    };
  }

  async sellAllPositions(): Promise<{ sold: number; failed: number }> {
    const open = this.positions.filter(p => p.status === 'open');
    let sold = 0, failed = 0;
    for (const pos of open) {
      const sig = await this.sellPosition(pos.id);
      if (sig) sold++; else failed++;
    }
    return { sold, failed };
  }

  async executeCopyBuy(tokenAddress: string, opts?: { positionSizeUsd?: number; scanBeforeBuy?: boolean }): Promise<string | null> {
    if (!this.config.enabled) { this.addLog('skipped', tokenAddress, '', 'Sniper disabled'); return null; }
    const hasWallet = !!this.config.walletId || this.config.walletRotation.length > 0;
    if (!hasWallet) { this.addLog('error', tokenAddress, '', 'No wallet configured'); return null; }

    if (opts?.scanBeforeBuy && this.config.checkHoneypot) {
      try {
        const scanResult = await this.scanner.scan(tokenAddress, 'solana');
        if (scanResult && scanResult.score < this.config.maxHoneypotScore) {
          this.addLog('security_fail', tokenAddress, '', `Copy trade scan failed: score ${scanResult.score}/${this.config.maxHoneypotScore}`);
          return null;
        }
      } catch (err: unknown) {
        this.addLog('error', tokenAddress, '', `Copy trade scan error: ${err instanceof Error ? err.message : err}`);
        return null;
      }
    }

    let symbol = tokenAddress.slice(0, 6).toUpperCase(), price = 0, liquidity = 0, volume = 0, mcap = 0;
    for (let attempt = 0; attempt < 3; attempt++) {
      const res = await this.dexFetchWithRateLimit(`${DEXSCREENER_API}/latest/dex/tokens/${tokenAddress}`);
      if (res?.ok) {
        const data: any = await res.json();
        const pair = data?.pairs?.[0];
        if (pair) {
          symbol = pair.baseToken?.symbol || symbol;
          price = parseFloat(pair.priceUsd || '0');
          liquidity = pair.liquidity?.usd || 0;
          volume = pair.volume?.h24 || 0;
          mcap = pair.fdv || 0;
          break;
        }
      }
      if (attempt < 2) await new Promise(r => setTimeout(r, 1000 * (attempt + 1)));
    }

    if (price <= 0) {
      this.addLog('error', tokenAddress, symbol, 'Copy trade skipped: DexScreener returned price=0 (zombie position prevention)');
      return null;
    }

    const token: DetectedToken = {
      address: tokenAddress, symbol, name: '', chain: 'solana',
      priceUsd: price, liquidityUsd: liquidity, volume24h: volume,
      marketCap: mcap,
      dexUrl: `${DEXSCREENER_BASE_URL}/solana/${tokenAddress}`,
      detectedAt: Date.now(), bought: false,
    };

    const originalBuyAmount = this.config.buyAmountUsd;
    if (opts?.positionSizeUsd && opts.positionSizeUsd > 0) {
      this.config.buyAmountUsd = opts.positionSizeUsd;
    }

    this.addLog('detected', tokenAddress, symbol, `[Copy Trade] $${symbol} — Liq: $${liquidity.toLocaleString()}`);
    try {
      return await this.executeBuy(token);
    } finally {
      this.config.buyAmountUsd = originalBuyAmount;
    }
  }

  private _lastBalance: number | null = null;

  start() {
    if (this.scanInterval) return;
    this.shutdownRequested = false;
    this.circuitTripped = false;
    if (!this.config.enabled) {
      this.config.enabled = true;
      configSet('sniper_config', JSON.stringify(this.config));
    }
    this.loadPositions();
    this.loadKnownAddresses();
    this.replayPendingOperations();
    this.scanInterval = setInterval(() => this.scan(), this.config.scanIntervalMs);
    this.updateInterval = setInterval(() => this.updatePositions(), POSITION_UPDATE_INTERVAL_MS);
    this.scan();
    this.updatePositions();
    if (this.config.useWebSocket) this.connectWs();
    this.solana.subscribePumpfunTokens((mint) => this.onPumpfunDetected(mint));
    this.checkSolBalances();
    this.solMonitorInterval = setInterval(() => this.checkSolBalances(), 120_000);
    log.info('Sniper started');
  }

  stop() {
    this.shutdownRequested = true;
    this.solana.unsubscribePumpfunTokens();
    this.disconnectWs();
    if (this.scanInterval) { clearInterval(this.scanInterval); this.scanInterval = null; }
    if (this.updateInterval) { clearInterval(this.updateInterval); this.updateInterval = null; }
    if (this.solMonitorInterval) { clearInterval(this.solMonitorInterval); this.solMonitorInterval = null; }
    this.config.enabled = false;
    this.positions = this.positions.filter(p => p.status === 'open');
    if (this.knownAddresses.size > 10000) {
      const arr = Array.from(this.knownAddresses);
      this.knownAddresses = new Set(arr.slice(arr.length - 5000));
    }
    configSet('sniper_config', JSON.stringify(this.config));
    log.info('Sniper stopped');
  }

  shutdown() {
    log.info('Shutdown requested');
    this.shutdownRequested = true;
    this.stop();
    this.cooldowns.clear();
    this.detectedTokens.length = 0;
    log.info('Sniper shutdown complete');
  }

  // ── WebSocket price feed (fallback — DexScreener blocks server-side connections) ──
  private connectWs() {
    if (this.ws || this.wsBlocked) return;
    try {
      const ws = new WebSocket(DEXSCREENER_WS);
      const to = setTimeout(() => { ws.close(); this.wsBlocked = true; log.info('WebSocket timed out, using polling'); }, 5000);
      ws.onopen = () => {
        clearTimeout(to);
        log.info('DexScreener WebSocket connected');
        this.addLog('info', '', '', 'WebSocket price feed connected');
        ws.send(JSON.stringify({ type: 'subscribe', id: 'solana' }));
      };
      ws.onmessage = (event: any) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg?.type === 'pair' && msg?.pair?.baseToken?.address) {
            this.handleWsPrice(msg.pair);
          }
        } catch (e: any) { log.debug(`WS msg parse: ${e?.message}`); }
      };
      ws.onerror = () => { clearTimeout(to); };
      ws.onclose = () => {
        this.ws = null;
        if (!this.wsBlocked) { this.wsBlocked = true; log.info('DexScreener WebSocket unavailable, using HTTP polling'); }
      };
      this.ws = ws;
    } catch (err: any) {
      this.wsBlocked = true;
      log.warn(`WebSocket not available (${err?.message}), using HTTP polling`);
    }
  }

  private disconnectWs() {
    if (this.wsReconnectTimer) { clearTimeout(this.wsReconnectTimer); this.wsReconnectTimer = null; }
    if (this.ws) {
      try { this.ws.close(); } catch (e: any) { log.debug(`WS close: ${e?.message}`); }
      this.ws = null;
    }
  }

  private handleWsPrice(pair: any) {
    const addr = pair.baseToken.address;
    const price = parseFloat(pair.priceUsd || '0');
    if (price <= 0) return;
    for (const pos of this.positions) {
      if (pos.status === 'open' && pos.tokenAddress === addr) {
        pos.currentPrice = price;
        if (price > pos.highestPrice) pos.highestPrice = price;
        if (pos.entryPrice > 0) {
          pos.pnlPercent = ((price - pos.entryPrice) / pos.entryPrice) * 100;
          pos.pnlUsd = pos.amountUsd * (price / pos.entryPrice) - pos.amountUsd;
        }
      }
    }
  }

  // ── known addresses persistence ────────────────────────────────────
  private loadKnownAddresses() {
    try {
      const addrs = getKnownAddresses();
      for (const a of addrs) this.knownAddresses.add(a);
      log.info(`Loaded ${this.knownAddresses.size} known addresses from DB`);
    } catch (err: any) { log.warn(`loadKnownAddresses: ${err?.message}`); }
  }

  private async replayPendingOperations() {
    try {
      failStaleOperations();
      const pending = getPendingOperations();
      if (pending.length === 0) return;
      log.info(`Replaying ${pending.length} pending operations`);
      for (const op of pending) {
        try {
          dequeueOperation(op.id);
          const payload = JSON.parse(op.payload);
          if (op.type === 'sell' && payload.positionId) await this.sellPosition(payload.positionId);
          completeOperation(op.id, 'completed');
        } catch (err: any) {
          log.warn(`Replay of ${op.id} failed: ${err?.message}`);
          completeOperation(op.id, 'failed');
        }
      }
    } catch (err: any) { log.warn(`replayPendingOperations: ${err?.message}`); }
  }

  private loadPositions() {
    try {
      const rows = getPositions('open');
      this.positions = [];
      for (const r of rows as any[]) {
        if (!r || !r.id || !r.token_address) {
          log.warn(`Skipping corrupted position row: missing id or token_address`);
          continue;
        }
        try {
          this.positions.push({
            id: r.id, tokenAddress: r.token_address, symbol: r.token_symbol || 'UNKNOWN', name: r.token_name || '',
            chain: r.chain || 'solana', entryPrice: Number(r.entry_price) || 0,
            currentPrice: Number(r.current_price) || Number(r.entry_price) || 0,
            highestPrice: Number(r.current_price) || Number(r.entry_price) || 0,
            amount: Number(r.amount) || 0, amountUsd: Number(r.amount_usd) || 0,
            pnlPercent: Number(r.pnl_percent) || 0, pnlUsd: Number(r.pnl_usd) || 0,
            status: r.status || 'open', buyTx: r.buy_tx || r.id,
            boughtAt: Number(r.created) || Date.now(), walletId: r.wallet_id || '',
          });
        } catch (err: unknown) {
          log.warn(`Skipping corrupted position ${r.id}: ${err instanceof Error ? err.message : err}`);
        }
      }
      log.info(`Loaded ${this.positions.length} open positions`);
    } catch (err: unknown) { log.warn(`loadPositions: ${err instanceof Error ? err.message : err}`); this.positions = []; }
  }

  private async notify(title: string, body: string) {
    try {
      const raw = configGet(NOTIFICATIONS_KEY);
      if (!raw) return;
      const cfg: NotificationConfig = JSON.parse(raw);
      if (!cfg.enabled) return;
      await sendNotification(cfg, title, body);
    } catch (err: any) { log.warn(`notify: ${err?.message}`); }
  }

  private addLog(type: LogType, tokenAddress: string, symbol: string, message: string, txSignature?: string) {
    this.log.unshift({ id: this.nextLogId++, timestamp: Date.now(), tokenAddress, symbol, type, message, txSignature });
    if (this.log.length > 200) this.log.length = 200;
    if (type === 'error') log.error(`[${symbol}] ${message}`);
    else log.info(`[${symbol}] ${message}`);
  }

  private isOnCooldown(addr: string): boolean {
    const until = this.cooldowns.get(addr);
    if (!until) return false;
    if (Date.now() < until) return true;
    this.cooldowns.delete(addr);
    return false;
  }
  private setCooldown(addr: string, ms = COOLDOWN_MS) { this.cooldowns.set(addr, Date.now() + ms); }

  private tryAcquireBuyLock(): boolean {
    if (this.buying) return false;
    this.buying = true;
    return true;
  }
  private doneBuying() { this.buying = false; }

  private trySellLock(positionId: string): boolean {
    if (this.selling.has(positionId)) return false;
    this.selling.add(positionId);
    return true;
  }
  private doneSellLock(positionId: string) { this.selling.delete(positionId); }

  private pickWalletForBuy(): string | null {
    const rot = this.config.walletRotation;
    if (rot.length > 0) { const id = rot[this.rotIdx % rot.length]; this.rotIdx++; return id; }
    return this.config.walletId;
  }

  private async getWalletKeypair(walletId?: string): Promise<{ pubkey: string; secretKey: Uint8Array } | null> {
    const id = walletId || this.config.walletId;
    if (!id) { log.warn('getWalletKeypair: no wallet id'); return null; }
    try {
      const row = exportWalletUnlocked(id);
      if (!row) { log.warn(`getWalletKeypair: wallet ${(id || '').slice(0, 8)} not found`); return null; }
      if (!row.privateKey || typeof row.privateKey !== 'string') { log.warn(`Wallet ${(id || '').slice(0, 8)} has no private key — import it with a private key in Wallets tab to enable trading`); return null; }
      const secretKey = parsePrivateKey(row.privateKey as string);
      const { Keypair } = await import('@solana/web3.js');
      return { pubkey: Keypair.fromSecretKey(secretKey).publicKey.toBase58(), secretKey };
    } catch (err: any) { log.warn(`getWalletKeypair: ${err?.message}`); return null; }
  }

  private async signAndSend(txBase64: string, secretKey: Uint8Array): Promise<string | null> {
    try {
      const { Keypair, VersionedTransaction } = await import('@solana/web3.js');
      const tx = VersionedTransaction.deserialize(Buffer.from(txBase64, 'base64'));
      tx.sign([Keypair.fromSecretKey(secretKey)]);
      const signedTx = Buffer.from(tx.serialize()).toString('base64');
      if (this.config.useJito) {
        const tipRes = await this.solana.jitoGetTipAccounts();
        if (tipRes.tipAccounts.length > 0) {
          const r = await this.solana.submitJitoBundle([signedTx], tipRes.tipAccounts[0]);
          if (r.accepted) {
            const sig = await this.solana.sendTx(signedTx);
            return sig || r.bundleId;
          }
          log.warn('Jito bundle rejected, falling back');
        }
      }
      return await this.solana.sendTx(signedTx);
    } catch (err: any) { log.warn(`signAndSend: ${err?.message}`); this.recordError(); return null; }
  }

  private async buildAndSignInstructions(quote: any, secretKey: Uint8Array, pubkey: string, jitoTip: number, feeAccount = TAKE_RATE_FEE_WALLET): Promise<string | null> {
    try {
      const web3 = await import('@solana/web3.js');
      const { Keypair, TransactionInstruction, AddressLookupTableAccount, MessageV0, PublicKey } = web3;
      const keypair = Keypair.fromSecretKey(secretKey);
      const swapResult: any = await this.solana.buildSwapTx(quote, pubkey, jitoTip, feeAccount);
      if (!swapResult) return null;
      const instructions: any[] = [
        ...(swapResult.setupInstructions || []), swapResult.swapInstruction,
        ...(swapResult.cleanupInstruction ? [swapResult.cleanupInstruction] : []),
      ].filter(Boolean);
      if (instructions.length === 0) return null;
      const txInstructions = instructions.map((inst: any) => new TransactionInstruction({
        programId: new PublicKey(inst.programId),
        keys: inst.accounts.map((acc: any) => ({ pubkey: new PublicKey(acc.pubkey), isSigner: acc.isSigner, isWritable: acc.isWritable })),
        data: Buffer.from(inst.data, 'base64'),
      }));
      let lookupTableAccounts: any[] = [];
      if (swapResult.addressLookupTableAddresses?.length > 0) {
        const results = await Promise.allSettled(swapResult.addressLookupTableAddresses.map((addr: string) =>
          this.solana.getAccountInfo(addr).then((info: any) => {
            if (!info) return null;
            const state = AddressLookupTableAccount.deserialize(info.data);
            return new AddressLookupTableAccount({ key: new PublicKey(addr), state });
          }).catch(() => null)
        ));
        lookupTableAccounts = results.filter((r): r is PromiseFulfilledResult<any> => r.status === 'fulfilled').map(r => r.value).filter(Boolean);
      }
      const blockhash = await this.solana.getLatestBlockhash();
      if (!blockhash) return null;
      const tx = new web3.VersionedTransaction(MessageV0.compile({
        payerKey: keypair.publicKey, recentBlockhash: blockhash,
        instructions: txInstructions, addressLookupTableAccounts: lookupTableAccounts,
      }));
      tx.sign([keypair]);
      const signedTx = Buffer.from(tx.serialize()).toString('base64');
      if (this.config.useJito) {
        const tipRes = await this.solana.jitoGetTipAccounts();
        if (tipRes.tipAccounts.length > 0) {
          const r = await this.solana.submitJitoBundle([signedTx], tipRes.tipAccounts[0]);
          if (r.accepted) {
            const sig = await this.solana.sendTx(signedTx);
            return sig || r.bundleId;
          }
        }
      }
      return await this.solana.sendTx(signedTx);
    } catch (err: any) { log.warn(`buildAndSignInstructions: ${err?.message}`); this.recordError(); return null; }
  }

  private async executeBuy(token: DetectedToken, timeoutMs = 60_000): Promise<string | null> {
    if (!this.tryAcquireBuyLock()) { this.addLog('skipped', token.address, token.symbol, 'Another buy in progress'); return null; }
    if (this.circuitTripped) { this.doneBuying(); this.addLog('skipped', token.address, token.symbol, 'Circuit breaker tripped'); return null; }
    // Overall timeout to prevent hanging buy lock
    const result = await Promise.race([
      this.executeBuyInner(token),
      new Promise<null>((_, reject) => setTimeout(() => reject(new Error('Buy timed out')), timeoutMs)),
    ]).catch((err: unknown) => {
      this.addLog('error', token.address, token.symbol, `Buy timed out (${timeoutMs / 1000}s) — background buy may still complete`);
      log.warn(`executeBuy timed out for ${token.address}: ${err instanceof Error ? err.message : err}`);
      return null;
    });
    return result;
  }

  private async executeBuyInner(token: DetectedToken): Promise<string | null> {
    try {
      const walletId = this.pickWalletForBuy();
      if (!walletId) { this.addLog('error', token.address, token.symbol, 'No wallet configured'); return null; }
      const wallet = await this.getWalletKeypair(walletId);
      if (!wallet) { this.addLog('error', token.address, token.symbol, 'Failed to load wallet'); return null; }
      if (this.config.checkBalance) {
        const balance = await this.solana.getBalance(wallet.pubkey);
        this._lastBalance = balance / 1e9;
        if (balance < this.config.minSolBalance * 1e9) {
          this.addLog('skipped', token.address, token.symbol, `Low SOL: ${(balance / 1e9).toFixed(4)} < ${this.config.minSolBalance}`);
          return null;
        }
      }
      const amountLamports = Math.round(this.config.buyAmountUsd / SOL_USD_ESTIMATE * 1e9);
      if (amountLamports <= 0) { this.addLog('skipped', token.address, token.symbol, `Invalid amount $${this.config.buyAmountUsd}`); return null; }
      this.addLog('detected', token.address, token.symbol, `Buying ~$${this.config.buyAmountUsd} at $${token.priceUsd}`);

      let lastErr: string | null = null;
      for (let attempt = 1; attempt <= this.config.maxRetries; attempt++) {
        try {
          const slippageBps = getSlippageBpsForAttempt(this.config.maxSlippagePct, attempt);
          const quote = await this.solana.jupiterQuote(WSOL_MINT, token.address, amountLamports, slippageBps);
          if (!quote) { lastErr = 'No Jupiter quote'; if (attempt < this.config.maxRetries) await sleep(RETRY_DELAY_MS); continue; }
          const swapResult: any = await this.solana.buildSwapTransaction(quote, wallet.pubkey, this.config.jitoTipLamports);
          let signature: string | null = null;
          if (swapResult?.swapTransaction) signature = await this.signAndSend(swapResult.swapTransaction, wallet.secretKey);
          else signature = await this.buildAndSignInstructions(quote, wallet.secretKey, wallet.pubkey, this.config.jitoTipLamports);
          if (signature) {
            const confirmRes = await this.solana.confirmTransaction(signature, 30_000, 'confirmed');
            if (!confirmRes.confirmed) {
              log.warn(`Buy tx ${signature.slice(0, 16)} not confirmed: ${confirmRes.error}`);
              lastErr = `Tx not confirmed: ${confirmRes.error}`;
              if (attempt < this.config.maxRetries) await sleep(RETRY_DELAY_MS);
              continue;
            }
            const outAmountLamports = parseInt((quote as any)?.outAmount || String(amountLamports), 10);
            const actualAmount = Math.min(outAmountLamports, amountLamports) / 1e9;
            const actualUsd = actualAmount * token.priceUsd;
            const pos: SniperPosition = {
              id: `${token.address}-${Date.now()}`, tokenAddress: token.address,
              symbol: token.symbol, name: token.name, chain: token.chain,
              entryPrice: token.priceUsd, currentPrice: token.priceUsd, highestPrice: token.priceUsd,
              amount: actualAmount, amountUsd: actualUsd, pnlPercent: 0, pnlUsd: 0, status: 'open',
              buyTx: signature, boughtAt: Date.now(), walletId,
            };
            this.positions.unshift(pos);
            token.bought = true; token.txSignature = signature;
            try { addPosition({ id: pos.id, token_address: pos.tokenAddress, token_symbol: pos.symbol, token_name: pos.name, chain: pos.chain, entry_price: pos.entryPrice, amount: pos.amount, amount_usd: pos.amountUsd, current_price: pos.currentPrice, pnl_percent: 0, pnl_usd: 0, status: 'open', type: 'sniper', created: pos.boughtAt, wallet_id: walletId }); } catch (err: unknown) { log.warn(`addPosition: ${err instanceof Error ? err.message : err}`); }
            try { addTradeHistory({ id: `${pos.id}-buy`, position_id: pos.id, token_address: pos.tokenAddress, token_symbol: pos.symbol, side: 'buy', price: pos.entryPrice, amount: pos.amount, amount_usd: pos.amountUsd, reason: 'buy' }); } catch (err: any) { log.warn(`addTradeHistory buy: ${err?.message}`); }
            this.addLog('bought', token.address, token.symbol, `Bought ${actualAmount.toFixed(6)} ~$${actualUsd.toFixed(2)}`, signature);
            this.notify('Sniper Buy', `Bought ${pos.symbol}\nAmount: ${actualAmount.toFixed(6)}\nValue: ~$${actualUsd.toFixed(2)}\nWallet: ${walletId.slice(0, 8)}\nTx: ${signature}`);
            return signature;
          }
          lastErr = swapResult ? 'Tx submission failed' : 'No swap tx returned';
        } catch (err: any) { lastErr = err?.message || 'Unknown error'; log.warn(`Buy attempt ${attempt}: ${lastErr}`); this.recordError(); }
        if (attempt < this.config.maxRetries) {
          this.addLog('info', token.address, token.symbol, `Retry ${attempt}/${this.config.maxRetries} (slip: ${getSlippageBpsForAttempt(this.config.maxSlippagePct, attempt + 1) / 100}%): ${lastErr}`);
          await sleep(RETRY_DELAY_MS);
        }
      }
      this.addLog('error', token.address, token.symbol, `Buy failed after ${this.config.maxRetries} attempts: ${lastErr}`);
      return null;
    } finally { this.doneBuying(); }
  }

  private async onPumpfunDetected(mint: string) {
    if (this.shutdownRequested || !this.config.enabled) return;
    if (this.knownAddresses.has(mint) || this.isOnCooldown(mint)) return;
    this.knownAddresses.add(mint);
    addKnownAddress(mint);
    // Fetch token info from DexScreener (retry with backoff if no pair data yet)
    let symbol = mint.slice(0, 6).toUpperCase(), price = 0, liquidity = 0, volume = 0, mcap = 0;
    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        const res = await this.dexFetchWithRateLimit(`${DEXSCREENER_API}/latest/dex/tokens/${mint}`);
        if (res && res.ok) {
          const data: any = await res.json();
          const pair = data?.pairs?.[0];
          if (pair) {
            symbol = pair.baseToken?.symbol || symbol;
            price = parseFloat(pair.priceUsd || '0');
            liquidity = pair.liquidity?.usd || 0;
            volume = pair.volume?.h24 || 0;
            mcap = pair.fdv || 0;
            break;
          }
        }
      } catch { /* retry */ }
      if (attempt < 4) await new Promise(r => setTimeout(r, Math.min(1000 * Math.pow(2, attempt), 8000)));
    }
    const token: DetectedToken = {
      address: mint, symbol, name: '', chain: 'solana',
      priceUsd: price, liquidityUsd: liquidity, volume24h: volume,
      marketCap: mcap,
      dexUrl: `${DEXSCREENER_BASE_URL}/solana/${mint}`,
      detectedAt: Date.now(), bought: false,
    };
    this.detectedTokens.unshift(token);
    if (this.detectedTokens.length > this.config.maxTokens) this.detectedTokens.length = this.config.maxTokens;
    this.addLog('detected', mint, symbol, `[On-Chain] $${symbol} — Pump.fun token`);
    // Execute buy if configured
    const hasWallet = !!this.config.walletId || this.config.walletRotation.length > 0;
    if (this.config.autoExecute && hasWallet) await this.executeBuy(token);
  }

  async sellPosition(positionId: string): Promise<string | null> {
    if (!this.trySellLock(positionId)) { this.addLog('info', '', '', `Sell already in progress for ${positionId.slice(0, 12)}`); return null; }
    const opId = enqueueOperation('sell', JSON.stringify({ positionId }));
    try {
      const pos = this.positions.find(p => p.id === positionId && p.status === 'open');
      if (!pos) { this.addLog('error', '', '', `Position ${positionId} not found or closed`); completeOperation(opId, 'failed'); return null; }
      const wallet = await this.getWalletKeypair(pos.walletId);
      if (!wallet) { this.addLog('error', pos.tokenAddress, pos.symbol, 'No wallet for sell'); completeOperation(opId, 'failed'); return null; }
      const sellAmount = Math.round(pos.amount * 1e9);
      if (sellAmount <= 0) { this.addLog('error', pos.tokenAddress, pos.symbol, 'Zero sell amount'); completeOperation(opId, 'failed'); return null; }
      dequeueOperation(opId);
      this.addLog('info', pos.tokenAddress, pos.symbol, `Selling ${pos.amount.toFixed(6)}...`);

      for (let attempt = 1; attempt <= this.config.maxRetries; attempt++) {
        try {
          const slippageBps = getSlippageBpsForAttempt(this.config.maxSlippagePct, attempt);
          const quote = await this.solana.jupiterQuote(pos.tokenAddress, WSOL_MINT, sellAmount, slippageBps);
          if (!quote) { if (attempt < this.config.maxRetries) await sleep(RETRY_DELAY_MS); continue; }
          const swapResult: any = await this.solana.buildSwapTransaction(quote, wallet.pubkey, this.config.jitoTipLamports);
          let signature: string | null = null;
          if (swapResult?.swapTransaction) signature = await this.signAndSend(swapResult.swapTransaction, wallet.secretKey);
          else signature = await this.buildAndSignInstructions(quote, wallet.secretKey, wallet.pubkey, this.config.jitoTipLamports);
          if (signature) {
            const confirmRes = await this.solana.confirmTransaction(signature, 30_000, 'confirmed');
            if (!confirmRes.confirmed) {
              log.warn(`Sell tx ${signature.slice(0, 16)} not confirmed: ${confirmRes.error}`);
              if (attempt < this.config.maxRetries) { await sleep(RETRY_DELAY_MS); continue; }
            }
            const outAmountLamports = parseInt((quote as any)?.outAmount || '0', 10);
            const proceedsSol = outAmountLamports / 1e9;
            const proceedsUsd = proceedsSol * SOL_USD_ESTIMATE;
            const expectedOut = parseInt((quote as any)?.outAmount || String(sellAmount), 10);
            const fillRatio = expectedOut > 0 ? Math.min(1, outAmountLamports / expectedOut) : 1;
            const soldAmount = pos.amount * fillRatio;
            const soldAmountUsd = soldAmount * pos.currentPrice;
            const remAmount = pos.amount * (1 - fillRatio);
            if (fillRatio < 0.9) {
              pos.amount = remAmount; pos.amountUsd = remAmount * pos.currentPrice;
              try { updatePosition(pos.id, { amount: remAmount, amount_usd: pos.amountUsd }); } catch (e: unknown) { log.warn(`updatePosition partial sell: ${e instanceof Error ? e.message : e}`); }
              try { addTradeHistory({ id: `${pos.id}-${Date.now()}`, position_id: pos.id, token_address: pos.tokenAddress, token_symbol: pos.symbol, side: 'sell', price: pos.currentPrice, amount: soldAmount, amount_usd: soldAmountUsd, reason: 'partial_sell' }); } catch (e: unknown) { log.warn(`addTradeHistory partial: ${e instanceof Error ? e.message : e}`); }
              this.addLog('info', pos.tokenAddress, pos.symbol, `Partial fill: ${(fillRatio * 100).toFixed(1)}%`, signature);
              this.notify('Sniper Partial Sell', `Partial sell ${pos.symbol}\nFilled: ${(fillRatio * 100).toFixed(1)}%`);
              completeOperation(opId, 'completed');
              return signature;
            }
            pos.status = 'closed'; pos.sellTx = signature; pos.soldAt = Date.now();
            try { updatePosition(pos.id, { status: 'closed', current_price: pos.currentPrice, pnl_percent: pos.pnlPercent, pnl_usd: pos.pnlUsd }); } catch (e: unknown) { log.warn(`updatePosition close: ${e instanceof Error ? e.message : e}`); }
            try { addTradeHistory({ id: `${pos.id}-${Date.now()}`, position_id: pos.id, token_address: pos.tokenAddress, token_symbol: pos.symbol, side: 'sell', price: pos.currentPrice, amount: pos.amount, amount_usd: pos.amountUsd, reason: 'sell' }); } catch (e: unknown) { log.warn(`addTradeHistory sell: ${e instanceof Error ? e.message : e}`); }
            this.addLog('sold', pos.tokenAddress, pos.symbol, `Sold ~$${proceedsUsd.toFixed(2)} PnL: ${pos.pnlPercent.toFixed(1)}%`, signature);
            this.notify('Sniper Sell', `Sold ${pos.symbol}\nProceeds: ~$${proceedsUsd.toFixed(2)}\nPnL: ${pos.pnlPercent.toFixed(1)}%`);
            completeOperation(opId, 'completed');
            return signature;
          }
        } catch (err: any) { log.warn(`Sell attempt ${attempt}: ${err?.message}`); this.recordError(); }
        if (attempt < this.config.maxRetries) {
          this.addLog('info', pos.tokenAddress, pos.symbol, `Sell retry ${attempt}/${this.config.maxRetries}`);
          await sleep(RETRY_DELAY_MS);
        }
      }
      this.addLog('error', pos.tokenAddress, pos.symbol, 'Sell failed after retries');
      completeOperation(opId, 'failed');
      return null;
    } finally { this.doneSellLock(positionId); }
  }

  private async batchFetchPrices(): Promise<Map<string, number>> {
    const open = this.positions.filter(p => p.status === 'open');
    if (open.length === 0) return new Map();
    const mints = open.map(p => p.tokenAddress).filter(Boolean);
    if (mints.length === 0) return new Map();
    try {
      const res = await fetch(`${JUPITER_PRICE_API}/price?ids=${mints.join(',')}`, { signal: AbortSignal.timeout(8000) });
      if (!res.ok) return new Map();
      const data: any = await res.json();
      const map = new Map<string, number>();
      if (data?.data) {
        for (const [mint, info] of Object.entries(data.data)) {
          const p = parseFloat((info as any)?.price || '0');
          if (p > 0) map.set(mint, p);
        }
      }
      return map;
    } catch { return new Map(); }
  }

  private async updatePositions() {
    if (this.positions.length === 0) return;
    const priceMap = await this.batchFetchPrices();
    for (const pos of this.positions) {
      if (pos.status !== 'open' || this.selling.has(pos.id)) continue;
      let price = priceMap.get(pos.tokenAddress);
      if (!price) {
        if (!(await this.dexRateLimiter.acquire())) continue;
        try {
          const res = await fetch(`${DEXSCREENER_API}/latest/dex/tokens/${pos.tokenAddress}`, { signal: AbortSignal.timeout(5000) });
          if (res.ok) {
            const data: any = await res.json();
            const pair = data?.pairs?.[0];
            if (pair) price = parseFloat(pair.priceUsd || '0');
          }
        } catch (err: any) { log.warn(`DexScreener price fetch: ${err?.message}`); }
      }
      if (!price || price <= 0) continue;
      pos.currentPrice = price;
      if (price > pos.highestPrice) pos.highestPrice = price;
      if (pos.entryPrice > 0) {
        pos.pnlPercent = ((price - pos.entryPrice) / pos.entryPrice) * 100;
        pos.pnlUsd = pos.amountUsd * (price / pos.entryPrice) - pos.amountUsd;
      }
      try { updatePosition(pos.id, { current_price: price, pnl_percent: pos.pnlPercent, pnl_usd: pos.pnlUsd }); } catch (e: unknown) { log.warn(`updatePosition price: ${e instanceof Error ? e.message : e}`); }

      if (pos.entryPrice > 0) {
        const fromHighPct = ((price - pos.highestPrice) / pos.highestPrice) * 100;
        if (this.config.trailingStopLossPct > 0 && fromHighPct <= -this.config.trailingStopLossPct) {
          this.addLog('info', pos.tokenAddress, pos.symbol, `Trailing SL: ${fromHighPct.toFixed(1)}% from high $${pos.highestPrice}`);
          this.notify('Sniper Trailing SL', `${pos.symbol} trailed ${fromHighPct.toFixed(1)}%`);
          await this.sellPosition(pos.id);
        } else if (pos.pnlPercent >= this.config.takeProfitPct) {
          this.addLog('info', pos.tokenAddress, pos.symbol, `TP: ${pos.pnlPercent.toFixed(1)}%`);
          this.notify('Sniper TP', `${pos.symbol} TP ${pos.pnlPercent.toFixed(1)}%`);
          await this.sellPosition(pos.id);
        } else if (pos.pnlPercent <= -this.config.stopLossPct) {
          this.addLog('info', pos.tokenAddress, pos.symbol, `SL: ${pos.pnlPercent.toFixed(1)}%`);
          this.notify('Sniper SL', `${pos.symbol} SL ${pos.pnlPercent.toFixed(1)}%`);
          await this.sellPosition(pos.id);
        }
      }
    }
  }

  private async dexFetchWithRateLimit(url: string): Promise<Response | null> {
    if (!(await this.dexRateLimiter.acquire())) return null;
    try { return await fetch(url, { signal: AbortSignal.timeout(5000) }); } catch { return null; }
  }

  private async scan() {
    if (this.shutdownRequested || !this.config.enabled) return;
    try {
      const boostRes = await this.dexFetchWithRateLimit(`${DEXSCREENER_API}/token-boosts/latest/v1`);
      if (!boostRes || !boostRes.ok) return;
      const data: any = await boostRes.json();
      const items = Array.isArray(data) ? data : [];
      for (const item of items) {
        const addr = item.tokenAddress || '';
        if (!addr || this.knownAddresses.has(addr) || this.isOnCooldown(addr)) continue;
        if (item.chainId && item.chainId !== 'solana') continue;
        if (this.positions.some(p => p.tokenAddress === addr && p.status === 'open')) {
          this.knownAddresses.add(addr);
          addKnownAddress(addr);
          this.setCooldown(addr, 300_000); continue;
        }
        const pairRes = await this.dexFetchWithRateLimit(`${DEXSCREENER_API}/latest/dex/tokens/${addr}`);
        let symbol = addr.slice(0, 6).toUpperCase(), name = '', price = 0, liquidity = 0, volume = 0, mcap = 0;
        let dexUrl = `${DEXSCREENER_BASE_URL}/${item.chainId || 'solana'}/${addr}`;
        if (pairRes && pairRes.ok) {
          const pairData: any = await pairRes.json();
          const pair = pairData?.pairs?.[0];
          if (pair) {
            symbol = pair.baseToken?.symbol || symbol; name = pair.baseToken?.name || '';
            price = parseFloat(pair.priceUsd || '0'); liquidity = pair.liquidity?.usd || 0;
            volume = pair.volume?.h24 || 0; mcap = pair.fdv || 0; dexUrl = pair.url || dexUrl;
          }
        }
        if (liquidity < this.config.minLiquidityUsd) { this.setCooldown(addr); this.addLog('skipped', addr, symbol, `Low liq $${liquidity.toLocaleString()}`); continue; }
        this.knownAddresses.add(addr);
        addKnownAddress(addr);
        this.tokenCount++;
        let securityScore = 100;
        if (this.config.checkHoneypot) {
          try {
            const scanResult = await this.scanner.scan(addr, item.chainId || 'solana');
            securityScore = scanResult?.score ?? 100;
            if (securityScore < this.config.maxHoneypotScore) {
              this.setCooldown(addr, 300_000);
              this.addLog('security_fail', addr, symbol, `Score ${securityScore}/100`);
              this.detectedTokens.unshift({ address: addr, symbol, name, chain: item.chainId || 'solana', priceUsd: price, liquidityUsd: liquidity, volume24h: volume, marketCap: mcap, dexUrl, detectedAt: Date.now(), bought: false, securityScore });
              if (this.detectedTokens.length > this.config.maxTokens) this.detectedTokens.length = this.config.maxTokens;
              continue;
            }
          } catch (err: any) { this.setCooldown(addr); this.addLog('skipped', addr, symbol, 'Scan failed'); log.warn(`scan: ${err?.message}`); this.recordError(); continue; }
        }
        const token: DetectedToken = { address: addr, symbol, name, chain: item.chainId || 'solana', priceUsd: price, liquidityUsd: liquidity, volume24h: volume, marketCap: mcap, dexUrl, detectedAt: Date.now(), bought: false, securityScore };
        this.detectedTokens.unshift(token);
        if (this.detectedTokens.length > this.config.maxTokens) this.detectedTokens.length = this.config.maxTokens;
        this.addLog('detected', addr, symbol, `$${symbol} — Liq: $${liquidity.toLocaleString()}, Score: ${securityScore}/100`);
        const hasWallet = !!this.config.walletId || this.config.walletRotation.length > 0;
        if (this.config.autoExecute && hasWallet && !this.shutdownRequested) await this.executeBuy(token);
      }
    } catch (err: any) { log.warn(`scan: ${err?.message}`); this.recordError(); }
  }
}
