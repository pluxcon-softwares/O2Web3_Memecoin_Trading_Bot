import { SolanaClient } from '../../main/services/solana';
import { EvmClient } from '../../main/services/evm';
import { TokenScanner } from '../../main/services/scanner';
import { WalletMonitor } from '../../main/services/mempool';
import { PaperTradeEngine } from '../../main/services/paper-trade';
import { CopyTradeEngine } from '../../main/services/copy-trade';
import { SniperBot } from '../../main/services/sniper';
import { PumpToken, CoinGeckoCache, SmartWallet } from './types';

export { TokenScanner };

export const solana = new SolanaClient();
export const evm = new EvmClient();
export const scanner = new TokenScanner();
export const mempool = new WalletMonitor(solana);
export const paperEngine = new PaperTradeEngine();
export const copyEngine = new CopyTradeEngine();
export const sniper = new SniperBot(solana, scanner);

export const pumpCache: PumpToken[] = [];
export const coingeckoCache: CoinGeckoCache = { data: null, ts: 0 };
export const COINGECKO_TTL = 60_000;

export const smartCacheState = { smartCache: [] as SmartWallet[], smartCacheTs: 0, SMART_CACHE_TTL: 120_000 };

export let activityBroadcastTokens = 5;
export function decActivityBroadcastTokens() { activityBroadcastTokens--; }
export function refillActivityBroadcastTokens() { activityBroadcastTokens = Math.min(5, activityBroadcastTokens + 1); }
export function getActivityBroadcastTokens() { return activityBroadcastTokens; }

export let priceInterval: ReturnType<typeof setInterval> | null = null;
export let cleanupInterval: ReturnType<typeof setInterval> | null = null;
export let activityBroadcastRefill: ReturnType<typeof setInterval> | null = null;

export function setPriceInterval(v: ReturnType<typeof setInterval> | null) { priceInterval = v; }
export function setCleanupInterval(v: ReturnType<typeof setInterval> | null) { cleanupInterval = v; }
export function setActivityBroadcastRefill(v: ReturnType<typeof setInterval> | null) { activityBroadcastRefill = v; }
export function getPriceInterval() { return priceInterval; }
export function getCleanupInterval() { return cleanupInterval; }
export function getActivityBroadcastRefill() { return activityBroadcastRefill; }

// ── Swap session state (H2: session-based password for swaps) ──
let swapSessionValid = false;
let swapSessionTimestamp = 0;
export function isSwapSessionValid(): boolean {
  if (!swapSessionValid) return false;
  if (Date.now() - swapSessionTimestamp > 5 * 60 * 1000) { swapSessionValid = false; return false; }
  return true;
}
export function markSwapSessionAuthed() { swapSessionValid = true; swapSessionTimestamp = Date.now(); }
export function resetSwapSession() { swapSessionValid = false; swapSessionTimestamp = 0; }
