/// <reference types="vite/client" />
/// <reference types="vitest" />

interface ApexAPI {
  db: {
    init: (password: string) => Promise<{ success: boolean; firstRun?: boolean; recoveryPhrase?: string; error?: string }>;
    checkAuth: () => Promise<{ authenticated: boolean; passwordSet: boolean }>;
    lock: () => Promise<{ success: boolean }>;
    hasRecoveryPhrase: () => Promise<{ exists: boolean }>;
    recoverWithPhrase: (phrase: string, newPassword: string) => Promise<{ success: boolean; error?: string }>;
    getWallets: () => Promise<unknown[]>;
    addWallet: (wallet: {
      address: string;
      label: string;
      chain: string;
      privateKey?: string;
      password?: string;
    }) => Promise<unknown>;
    exportWallet: (id: string, password: string) => Promise<{ success: boolean; privateKey?: string; error?: string }>;
    deleteWallet: (id: string) => Promise<boolean>;
  };
  rpc: {
    connect: (chain: string, wsUrl: string) => Promise<boolean>;
    test: (url: string) => Promise<{ reachable: boolean; error?: string }>;
    subscribeToken: (chain: string, tokenAddress: string) => Promise<boolean>;
    disconnect: (chain: string) => Promise<boolean>;
  };
  tracking: {
    getTracked: () => Promise<unknown[]>;
    addTracked: (address: string, label: string, chain: string) => Promise<unknown>;
    removeTracked: (address: string) => Promise<boolean>;
    smartScore: (address: string) => Promise<{ smart: boolean; score: number; txCount: number; activityDays: number; totalSolMoved: number }>;
    recordActivity: (activity: unknown) => Promise<{ filtered?: boolean; reason?: string; trigger?: unknown }>;
    onActivity: (callback: (activity: unknown) => void) => () => void;
  };
  copy: {
    getConfig: () => Promise<unknown>;
    setConfig: (partial: unknown) => Promise<unknown>;
    getTriggers: () => Promise<unknown[]>;
    onTrigger: (callback: (trigger: unknown) => void) => () => void;
  };
  scan: {
    token: (tokenAddress: string, chain: string) => Promise<unknown>;
    cached: (tokenAddress: string, chain: string) => Promise<unknown | null>;
  };
  positions: {
    getAll: () => Promise<unknown[]>;
    getHistory: () => Promise<unknown[]>;
    panicSell: () => Promise<unknown[]>;
    updatePrice: (positionId: string, currentPrice: number) => Promise<unknown | null>;
    onTriggered: (callback: (trade: unknown) => void) => () => void;
  };
  config: {
    get: (key: string) => Promise<string | null>;
    set: (key: string, value: string) => Promise<boolean>;
    getSolanaEndpoints: () => Promise<{ rpcs: string[]; jito: string; flashbots: string }>;
    setSolanaEndpoints: (rpcs?: string[], jito?: string) => Promise<{ success: boolean }>;
  };
  app: {
    getVersion: () => Promise<string>;
    touchActivity: () => void;
    getIdleTimeout: () => Promise<number>;
    setIdleTimeout: (ms: number) => Promise<{ success: boolean }>;
  };
  deploy: {
    getStatus: () => Promise<unknown>;
    run: () => Promise<unknown>;
    executeSwap: (req: unknown) => Promise<unknown>;
    reset: () => Promise<boolean>;
    getMaxAmount: () => Promise<{ maxUsd: number; swapsExecuted: number; phase: string }>;
  };
  paper: {
    getState: () => Promise<unknown>;
    setMode: (mode: 'paper' | 'live') => Promise<boolean>;
    reset: (balance?: number) => Promise<boolean>;
    deposit: (amount: number) => Promise<boolean>;
    withdraw: (amount: number) => Promise<{ success: boolean; error?: string }>;
    setSlippage: (pct: number) => Promise<boolean>;
    setDelay: (ms: number) => Promise<boolean>;
  };
  notification: {
    send: (title: string, body: string) => Promise<{ success: boolean; discord?: boolean; telegram?: boolean; error?: string }>;
    saveConfig: (cfg: { discordWebhook?: string; telegramBotToken?: string; telegramChatId?: string; enabled: boolean }) => Promise<{ success: boolean }>;
    getConfig: () => Promise<{ discordWebhook?: string; telegramBotToken?: string; telegramChatId?: string; enabled: boolean }>;
    onToast: (callback: (msg: { title: string; body: string; type: string }) => void) => () => void;
    getHistory: () => Promise<Array<{ title: string; body: string; timestamp: number }>>;
  };
  alerts: {
    getConfigs: () => Promise<unknown[]>;
    saveConfigs: (configs: unknown) => Promise<boolean>;
    test: (config: unknown) => Promise<boolean>;
  };
  backtest: {
    run: (config: unknown, data: unknown) => Promise<unknown>;
  };
  smart: {
    scan: () => Promise<unknown[]>;
    cached: () => Promise<unknown[]>;
  };
  chains: {
    getAll: () => Promise<unknown[]>;
    get: (chainId: string) => Promise<unknown>;
  };
  evm: {
    getBalance: (chain: string, address: string) => Promise<unknown>;
    gasPrice: (chain: string) => Promise<unknown>;
    blockNumber: (chain: string) => Promise<unknown>;
    getQuote: (chain: string, fromToken: string, toToken: string, amount: string, dex?: string) => Promise<unknown>;
    getTokenBalance: (chain: string, token: string, holder: string) => Promise<unknown>;
    getAllowance: (chain: string, token: string, owner: string, spender: string) => Promise<unknown>;
    buildApproveTx: (chain: string, token: string, spender: string, amount: string) => Promise<unknown>;
    buildDexSwapTx: (chain: string, fromToken: string, toToken: string, amount: string, minOut: string, dex: string, recipient: string, deadlineMinutes?: number) => Promise<unknown>;
    estimateGas: (chain: string, to: string, data: string, value?: string) => Promise<unknown>;
  };
  perf: {
    latency: () => Promise<Record<string, { avg: number; p95: number; count: number }>>;
    rpcStats: () => Promise<Array<{ chain: string; latencyMs: number; subscribed: number; connected: boolean }>>;
    clearCache: () => Promise<boolean>;
  };
  sidecar: {
    health: () => Promise<{ running: boolean; healthy: boolean }>;
    getBalance: (address: string) => Promise<{ balance: number }>;
    getQuote: (
      inputMint: string,
      outputMint: string,
      amount: number,
      slippageBps?: number
    ) => Promise<{
      inputMint: string;
      outputMint: string;
      inAmount: number;
      outAmount: number;
      route: unknown;
    }>;
    buildSwapTx: (
      quoteResponse: unknown,
      userPubkey: string,
      prioritizationFee?: number
    ) => Promise<{ base64Tx: string; blockhash: string; feePayer: string }>;
    sendTx: (base64Tx: string, privateKey: string) => Promise<{ signature: string }>;
    getTipAccounts: () => Promise<{ tipAccounts: string[] }>;
    submitBundle: (transactions: string[], tipPubkey: string) => Promise<{ bundleId: string; accepted: boolean }>;
    submitFlashbotsBundle: (transactions: string[], blockNumber?: number) => Promise<{ bundleId: string; accepted: boolean }>;
    ping: () => Promise<{ pong: boolean; timestamp: number }>;
  };
  keys: {
    getAll: () => Promise<Array<{ key: string; value: string }>>;
    get: (service: string) => Promise<string | null>;
    set: (service: string, apiKey: string) => Promise<{ success: boolean }>;
    delete: (service: string) => Promise<{ success: boolean }>;
  };
  price: {
    getSolHistory: () => Promise<[number, number][] | null>;
    getSolLive: () => Promise<number | null>;
    getTokenOhlcv: (tokenAddress: string, chain?: string) => Promise<{ candles: any[]; currentPrice: number } | null>;
    onUpdate: (callback: (data: { prices: Record<string, number>; timestamp: number }) => void) => () => void;
  };
  analytics: {
    overview: () => Promise<{
      totalPnl: number;
      totalPnlPercent: number;
      totalTrades: number;
      wins: number;
      losses: number;
      winRate: number;
      avgWin: number;
      avgLoss: number;
      profitFactor: number;
      maxDrawdown: number;
      avgHoldTimeMs: number;
      avgTradePnl: number;
      sharpeRatio: number;
      bestTrade: { symbol: string; pnl: number; pnlPercent: number } | null;
      worstTrade: { symbol: string; pnl: number; pnlPercent: number } | null;
      pnlByToken: { symbol: string; pnl: number; trades: number }[];
      dailyPnl: { date: string; pnl: number }[];
      cumulativePnl: { time: number; value: number }[];
    }>;
  };
  pump: {
    scan: () => Promise<unknown[]>;
    cached: () => Promise<unknown[]>;
  };
  mev: {
    getConfig: () => Promise<unknown>;
    updateConfig: (cfg: unknown) => Promise<unknown>;
    checkJito: () => Promise<boolean>;
    checkFlashbots: () => Promise<boolean>;
    getStatus: () => Promise<unknown>;
  };
  sniper: {
    getConfig: () => Promise<unknown>;
    setConfig: (cfg: unknown) => Promise<{ success: boolean }>;
    getStatus: () => Promise<unknown>;
    getDetected: () => Promise<unknown[]>;
    getLog: () => Promise<unknown[]>;
    getPositions: () => Promise<unknown[]>;
    sellPosition: (positionId: string) => Promise<{ success: boolean; signature?: string }>;
    sellAll: () => Promise<{ sold: number; failed: number }>;
    getAggregatePnl: () => Promise<{
      totalPnlUsd: number; totalPnlPercent: number;
      openPnlUsd: number; openPnlPercent: number;
      closedPnlUsd: number; closedPnlPercent: number;
      openCount: number; closedCount: number;
      totalInvested: number; totalReturned: number;
    }>;
    start: () => Promise<{ success: boolean }>;
    stop: () => Promise<{ success: boolean }>;
  };
  on: (channel: string, callback: (data: any) => void) => () => void;
  onSessionLocked: (callback: () => void) => () => void;
}

interface Window {
  apex: ApexAPI;
}
