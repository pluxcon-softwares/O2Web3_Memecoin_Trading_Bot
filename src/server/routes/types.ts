// ── Database row types ──────────────────────────────
export interface Wallet {
  id: string;
  name: string;
  address: string;
  chain: string;
  hasKey: boolean;
  created: number;
}

export interface Position {
  id: string;
  token_address: string;
  token_symbol: string;
  token_name: string;
  chain: string;
  entry_price: number;
  amount: number;
  amount_usd: number;
  current_price: number;
  pnl_percent: number;
  pnl_usd: number;
  status: 'open' | 'closed';
  type: string;
  created: number;
  updated: number;
}

export interface TradeHistory {
  id: string;
  position_id: string;
  token_address: string;
  token_symbol: string;
  side: 'buy' | 'sell';
  price: number;
  amount: number;
  amount_usd: number;
  reason: string;
  timestamp: number;
}

export interface SmartWallet {
  address: string;
  label: string;
  chain: string;
  score: number;
  winRate: number;
  totalPnl: number;
  totalTrades: number;
  tokensHeld: string[];
  riskLevel: string;
}

// ── API response types ──────────────────────────────
export interface SmartScore {
  score: number;
  txCount: number;
  activityDays: number;
  totalSolMoved: number;
}

export interface TrackedWallet {
  address: string;
  label: string;
  chain: string;
  winRate: number;
  totalTrades: number;
  pnl: number;
}

export interface PumpToken {
  address: string;
  symbol: string;
  name: string;
  chain: string;
  priceUsd: number;
  liquidityUsd: number;
  volume24h: number;
  marketCap: number;
  dexUrl: string;
}

export interface DexScreenerPair {
  chainId: string;
  dexId: string;
  pairAddress: string;
  priceUsd: string;
  priceChange?: { h24?: string };
  volume?: { h24?: string };
  liquidity?: { usd?: number };
  fdv: string;
  baseToken?: { symbol?: string; name?: string };
  url?: string;
}

export interface DexScreenerToken {
  tokenAddress: string;
  chainId?: string;
}

// ── Config types ────────────────────────────────────
export interface SniperConfig {
  enabled: boolean;
  autoStart: boolean;
  buyAmountUsd: number;
  slippageBps: number;
}

export interface CopyConfig {
  enabled: boolean;
  autoExecute: boolean;
  minWallets: number;
  windowMs: number;
  positionSizeUsd: number;
  maxSlippagePct: number;
  scanBeforeBuy: boolean;
  triggerTtlMs: number;
}

export interface MevConfig {
  jitoEnabled: boolean;
  flashbotsEnabled: boolean;
  bundleMode: string;
  jitoTipPercent: number;
  jitoTipCapLamports: number;
}

export interface NotificationConfig {
  discordWebhook?: string;
  telegramBotToken?: string;
  telegramChatId?: string;
  enabled: boolean;
}

export interface AlertConfig {
  channel: 'discord' | 'telegram' | 'email';
  enabled: boolean;
  webhookUrl?: string;
  notifyOn?: string[];
}

// ── Coingecko cache ─────────────────────────────────
export interface CoinGeckoCache {
  data: [number, number][] | null;
  ts: number;
}

// ── Express body typing helpers ─────────────────────
export type PricedPosition = Position & { current_price: number };

export interface BacktestRequest {
  config?: {
    initialBalance?: number;
    [key: string]: unknown;
  };
  [key: string]: unknown;
}

export interface DeploySwapRequest {
  inputMint?: string;
  outputMint?: string;
  amount?: number;
  feePayer?: string;
}

export interface PriceUpdateRequest {
  price: number;
}

export interface PaperModeRequest {
  mode: 'paper' | 'live' | 'conservative' | 'aggressive';
}

export interface AmountRequest {
  amount: number;
}

export interface SlippageRequest {
  pct: number;
}

export interface DelayRequest {
  ms: number;
}

export interface CopyConfigRequest {
  enabled?: boolean;
  autoExecute?: boolean;
  minWallets?: number;
  windowMs?: number;
  positionSizeUsd?: number;
  maxSlippagePct?: number;
  scanBeforeBuy?: boolean;
}

export interface MevConfigRequest {
  jitoEnabled?: boolean;
  flashbotsEnabled?: boolean;
  jitoTipPercent?: number;
  jitoTipCapLamports?: number;
}
