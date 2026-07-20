// ── Chain & Wallet ──────────────────────────────────────────
export type ChainType = 'solana' | 'base' | 'ethereum' | 'bsc';

export interface Wallet {
  id: string;
  address: string;
  label: string;
  chain: ChainType;
  encryptedPrivateKey?: string;
  createdAt: number;
}

export interface TrackedWallet {
  address: string;
  label: string;
  chain: ChainType;
  addedAt: number;
  winRate: number;
  totalTrades: number;
  pnl: number;
  lastActive: number;
}

// ── Tokens & Prices ─────────────────────────────────────────
export interface Token {
  address: string;
  symbol: string;
  name: string;
  chain: ChainType;
  price: number;
  priceChange5m: number;
  priceChange1h: number;
  marketCap?: number;
  liquidity?: number;
  volume24h?: number;
}

// ── Wallet Activity / Copy-Trade ────────────────────────────
export interface WalletActivity {
  walletAddress: string;
  walletLabel: string;
  tokenAddress: string;
  tokenSymbol: string;
  txType: 'buy' | 'sell';
  amount: number;
  amountUsd: number;
  timestamp: number;
  signature: string;
  chain: ChainType;
}

export interface CopyTradeTrigger {
  tokenAddress: string;
  tokenSymbol: string;
  chain: ChainType;
  buyCount: number;
  totalBuyAmount: number;
  firstBuyAt: number;
  lastBuyAt: number;
  wallets: string[];
  score: number;
  scaleFactor?: number;
}

// ── Positions & Risk ────────────────────────────────────────
export interface Position {
  id: string;
  tokenAddress: string;
  tokenSymbol: string;
  tokenName: string;
  chain: ChainType;
  entryPrice: number;
  amount: number;
  amountUsd: number;
  currentPrice: number;
  pnlPercent: number;
  pnlUsd: number;
  openedAt: number;
  takeProfitPrice: number;
  stopLossPrice: number;
  trailingStopActive: boolean;
  trailingStopPct: number;
  highestPrice: number;
  status: PositionStatus;
}

export type PositionStatus = 'open' | 'partial' | 'closed' | 'sl_hit' | 'tp_hit';

export interface TradeHistory {
  id: string;
  positionId: string;
  tokenAddress: string;
  tokenSymbol: string;
  chain: ChainType;
  side: 'buy' | 'sell';
  price: number;
  amount: number;
  amountUsd: number;
  timestamp: number;
  txSignature: string;
  reason: TradeReason;
}

export type TradeReason =
  | 'manual'
  | 'copy_trade'
  | 'take_profit'
  | 'stop_loss'
  | 'trailing_stop'
  | 'panic_sell';

// ── Contract Scan Results ───────────────────────────────────
export interface ContractScanResult {
  tokenAddress: string;
  chain: ChainType;
  scannedAt: number;
  isHoneypot: boolean;
  mintAuthority: string | null;
  freezeAuthority: string | null;
  liquidityLocked: boolean;
  liquidityLockPercent: number;
  top10HoldersPercent: number;
  holderCount: number;
  isRenounced: boolean;
  hasSocials: boolean;
  score: number;
  risks: ContractRisk[];
  rawData: Record<string, unknown>;
  marketData?: TokenMarketData;
}

export interface TokenMarketData {
  priceUsd: number;
  priceNative: number;
  liquidityUsd: number;
  volume24h: number;
  marketCap: number;
  fdv: number;
  priceChange24h: number;
  socials: { url: string; type: string }[];
  imageUrl?: string;
  dexUrl?: string;
}

export interface ContractRisk {
  level: 'critical' | 'high' | 'medium' | 'low';
  category: string;
  description: string;
}

// ── Config ──────────────────────────────────────────────────
export interface TradeConfig {
  maxTrackedWallets: number;
  copyTradeWindowMs: number;
  minTrackedWalletsBuy: number;
  defaultSlippage: number;
  defaultPositionSize: number;
  takeProfitPercent: number;
  stopLossPercent: number;
  trailingStopPercent: number;
  maxPositions: number;
  minScoreToTrade: number;
  scanBeforeBuy: boolean;
}

export interface RpcConfig {
  chain: ChainType;
  wsUrl: string;
  httpUrl: string;
}

// ── Hardware Wallet ─────────────────────────────────────────
export type WalletDevice = 'ledger' | 'software';

export interface WalletAccount {
  path: string;
  address: string;
  chain: string;
  deviceType: WalletDevice;
}

export interface HwStatus {
  connected: boolean;
  deviceType: WalletDevice | null;
}

// ── Alerts ──────────────────────────────────────────────────
export type AlertChannel = 'discord' | 'telegram' | 'email';
export type AlertEventType = 'buy' | 'sell' | 'tp' | 'sl' | 'panic' | 'scan' | 'signal';

export interface AlertConfig {
  channel: AlertChannel;
  webhookUrl: string;
  enabled: boolean;
  notifyOn: AlertEventType[];
  smtpHost?: string;
  smtpPort?: number;
  smtpUser?: string;
  smtpPass?: string;
  emailTo?: string;
}

export interface AlertMessage {
  title: string;
  body: string;
  level: 'info' | 'success' | 'warning' | 'error';
  fields?: Array<{ name: string; value: string; inline?: boolean }>;
}

// ── Backtesting ─────────────────────────────────────────────
export interface BacktestConfig {
  initialBalance: number;
  positionSizeUsd: number;
  maxPositions: number;
  takeProfitPercent: number;
  stopLossPercent: number;
  trailingStopPercent: number;
  scanBeforeBuy: boolean;
  minScoreToTrade: number;
}

export interface BacktestResult {
  startDate: number;
  endDate: number;
  initialBalance: number;
  finalBalance: number;
  totalPnl: number;
  totalPnlPercent: number;
  totalTrades: number;
  wins: number;
  losses: number;
  winRate: number;
  avgPnl: number;
  maxDrawdown: number;
  maxDrawdownPercent: number;
  trades: BacktestTrade[];
}

export interface BacktestTrade extends TradeHistory {
  simulatedPnl: number;
  simulatedPnlPercent: number;
}

// ── Social Sentiment ───────────────────────────────────────
export interface SocialSignal {
  tokenAddress: string;
  tokenSymbol: string;
  tokenName: string;
  chain: string;
  source: 'twitter' | 'discord' | 'coingecko' | 'dexscreener' | 'manual';
  score: number;
  mentions: number;
  volume24h?: number;
  priceChange5m?: number;
  detectedAt: number;
  reason: string;
}

// ── Chain Config ───────────────────────────────────────────
export interface ChainConfig {
  id: string;
  name: string;
  type: 'solana' | 'evm';
  rpcUrl: string;
  wsUrl: string;
  explorer: string;
  nativeToken: string;
  nativeDecimals: number;
  enabled: boolean;
  dexName: string;
  dexRouter?: string;
}

// ── Trade Mode ──────────────────────────────────────────────
export type TradeMode = 'paper' | 'live';

export interface PaperState {
  mode: TradeMode;
  balance: number;
  initialBalance: number;
  pnl: number;
  pnlPercent: number;
  openTrades: number;
  closedTrades: number;
  slippagePct?: number;
  tradeDelayMs?: number;
}

// ── Smart Wallets ────────────────────────────────────────────
export interface SmartWallet {
  address: string;
  label: string;
  score: number;
  winRate: number;
  totalTrades: number;
  pnl: number;
  tokensHeld: string[];
  discoveredAt: number;
  chain: string;
}

export interface TrendingToken {
  tokenAddress: string;
  chainId: string;
  name: string;
  symbol: string;
  icon?: string;
  priceUsd?: number;
  liquidityUsd?: number;
  volume24h?: number;
  marketCap?: number;
  fdv?: number;
  priceChange24h?: number;
  socials?: { type: string; url: string }[];
  score: number;
}
