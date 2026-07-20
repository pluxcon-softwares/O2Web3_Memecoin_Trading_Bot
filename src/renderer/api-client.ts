/// <reference path="./env.d.ts" />

function apiBase(): string {
  return `http://${window.location.hostname}:${window.location.port === '5173' ? '3001' : window.location.port}`;
}

async function get(path: string): Promise<any> {
  const res = await fetch(`${apiBase()}${path}`);
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || `GET ${path} failed: ${res.status}`);
  }
  return res.json();
}

async function post(path: string, body?: any): Promise<any> {
  const res = await fetch(`${apiBase()}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    throw new Error(errBody.error || `POST ${path} failed: ${res.status}`);
  }
  return res.json();
}

async function del(path: string): Promise<any> {
  const res = await fetch(`${apiBase()}${path}`, { method: 'DELETE' });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || `DELETE ${path} failed: ${res.status}`);
  }
  return res.json();
}

// ── WebSocket event bus ─────────────────────────────
type EventHandler = (data: any) => void;
const eventListeners = new Map<string, Set<EventHandler>>();
let ws: WebSocket | null = null;
let wsReconnectTimer: ReturnType<typeof setTimeout> | null = null;
let wsConnected = false;

function connectWs() {
  if (ws && ws.readyState === WebSocket.OPEN) return;
  const wsUrl = `ws://${window.location.hostname}:${window.location.port === '5173' ? '3001' : window.location.port}/ws`;
  ws = new WebSocket(wsUrl);
  ws.onopen = () => { wsConnected = true; };
  ws.onmessage = (event) => {
    try {
      const msg = JSON.parse(event.data);
      if (msg.event) {
        const handlers = eventListeners.get(msg.event);
        if (handlers) handlers.forEach((h) => h(msg.data));
      }
    } catch { /* ignore */ }
  };
  ws.onclose = () => {
    wsConnected = false;
    ws = null;
    wsReconnectTimer = setTimeout(connectWs, 5000);
  };
  ws.onerror = () => { ws?.close(); };
}

function onEvent(event: string, cb: EventHandler): () => void {
  if (!eventListeners.has(event)) eventListeners.set(event, new Set());
  eventListeners.get(event)!.add(cb);
  if (!ws) connectWs();
  return () => {
    const handlers = eventListeners.get(event);
    if (handlers) { handlers.delete(cb); if (handlers.size === 0) eventListeners.delete(event); }
  };
}

connectWs();

// ── API object (matches ApexAPI interface) ──────────
const api: ApexAPI = {
  db: {
    init: (password) => post('/api/db/init', { password }),
    checkAuth: () => get('/api/db/check-auth'),
    lock: () => post('/api/db/lock'),
    hasRecoveryPhrase: () => get('/api/db/has-recovery-phrase'),
    recoverWithPhrase: (phrase, newPassword) => post('/api/db/recover-with-phrase', { phrase, newPassword }),
    getWallets: () => get('/api/wallets'),
    addWallet: (wallet) => post('/api/wallets', wallet),
    exportWallet: (id, password) => post(`/api/wallets/${id}/export`, { password }),
    deleteWallet: (id) => del(`/api/wallets/${id}`),
  },
  rpc: {
    connect: (chain, wsUrl) => post('/api/rpc/connect', { chain, wsUrl }),
    test: (url) => post('/api/rpc/test', { url }),
    subscribeToken: (chain, tokenAddress) => post('/api/rpc/subscribe-token', { chain, tokenAddress }),
    disconnect: (chain) => post('/api/rpc/disconnect', { chain }),
  },
  tracking: {
    getTracked: () => get('/api/tracking'),
    addTracked: (address, label, chain) => post('/api/tracking', { address, label, chain }),
    removeTracked: (address) => del(`/api/tracking/${address}`),
    smartScore: (address) => post(`/api/tracking/${address}/score`),
    recordActivity: (activity) => post('/api/tracking/activity', activity),
    onActivity: (cb) => onEvent('tracking:activity', cb),
  },
  copy: {
    getConfig: () => get('/api/copy/config'),
    setConfig: (partial) => post('/api/copy/config', partial),
    getTriggers: () => get('/api/copy/triggers'),
    onTrigger: (cb) => onEvent('copy:trigger', cb),
  },
  scan: {
    token: (tokenAddress, chain) => post('/api/scan/token', { tokenAddress, chain }),
    cached: () => get('/api/pump/cached'),
  },
  positions: {
    getAll: () => get('/api/positions'),
    getHistory: () => get('/api/positions/history'),
    panicSell: () => post('/api/positions/panic-sell', { confirm: true }),
    updatePrice: (id, price) => post(`/api/positions/${id}/price`, { price }),
    onTriggered: (cb) => onEvent('trade:triggered', cb),
  },
  config: {
    get: (key) => get(`/api/config/${key}`),
    set: (key, value) => post(`/api/config/${key}`, { value }),
    getSolanaEndpoints: () => get('/api/config/solana-endpoints'),
    setSolanaEndpoints: (rpcs, jito) => post('/api/config/solana-endpoints', { rpcs, jito }),
  },
  app: {
    getVersion: () => get('/api/app/version'),
    touchActivity: () => { post('/api/app/touch-activity', {}).catch(() => {}); },
    getIdleTimeout: () => get('/api/app/idle-timeout'),
    setIdleTimeout: (ms) => post('/api/app/idle-timeout', { timeoutMs: ms }),
  },
  deploy: {
    getStatus: () => get('/api/deploy/status'),
    run: () => post('/api/deploy/run'),
    executeSwap: (req) => post('/api/deploy/swap', req),
    reset: () => post('/api/deploy/reset'),
    getMaxAmount: () => get('/api/deploy/max-amount'),
  },
  paper: {
    getState: () => get('/api/paper/state'),
    setMode: (mode) => post('/api/paper/mode', { mode }),
    reset: (balance) => post('/api/paper/reset', { balance }),
    deposit: (amount) => post('/api/paper/deposit', { amount }),
    withdraw: (amount) => post('/api/paper/withdraw', { amount }),
    setSlippage: (pct) => post('/api/paper/slippage', { pct }),
    setDelay: (ms) => post('/api/paper/delay', { ms }),
  },
  notification: {
    send: (title, body) => post('/api/notification/send', { title, body }),
    saveConfig: (cfg) => post('/api/notification/config', cfg),
    getConfig: () => get('/api/notification/config'),
    onToast: (cb) => onEvent('toast', cb),
    getHistory: () => get('/api/notification/history'),
  },
  alerts: {
    getConfigs: () => get('/api/alerts/configs'),
    saveConfigs: (configs) => post('/api/alerts/configs', configs),
    test: (config) => post('/api/alerts/test', config),
  },
  backtest: {
    run: (config, data) => post('/api/backtest/run', { config, data }),
  },
  smart: {
    scan: () => get('/api/smart/scan'),
    cached: () => get('/api/smart/cached'),
  },
  price: {
    getSolHistory: () => get('/api/price/sol-history'),
    getSolLive: () => get('/api/price/sol-live'),
    getTokenOhlcv: (tokenAddress, chain) => get(`/api/price/token/${tokenAddress}?chain=${chain || 'solana'}`),
    onUpdate: (cb) => onEvent('price:update', cb),
  },
  analytics: {
    overview: () => get('/api/analytics/overview'),
  },
  pump: {
    scan: () => get('/api/pump/scan'),
    cached: () => get('/api/pump/cached'),
  },
  mev: {
    getConfig: () => get('/api/mev/config'),
    updateConfig: (cfg) => post('/api/mev/config', cfg),
    checkJito: () => post('/api/mev/check-jito'),
    checkFlashbots: () => post('/api/mev/check-flashbots'),
    getStatus: () => get('/api/mev/status'),
  },
  chains: {
    getAll: () => get('/api/chains'),
    get: (chainId) => get(`/api/chains/${chainId}`),
  },
  evm: {
    getBalance: (chain, address) => get(`/api/evm/${chain}/balance/${address}`),
    gasPrice: (chain) => get(`/api/evm/${chain}/gas-price`),
    blockNumber: (chain) => get(`/api/evm/${chain}/block-number`),
    getQuote: (chain, fromToken, toToken, amount, dex) => post(`/api/evm/${chain}/quote`, { fromToken, toToken, amount, dex }),
    getTokenBalance: (chain, token, holder) => get(`/api/evm/${chain}/token-balance/${token}/${holder}`),
    getAllowance: (chain, token, owner, spender) => post(`/api/evm/${chain}/allowance`, { token, owner, spender }),
    buildApproveTx: (chain, token, spender, amount) => post(`/api/evm/${chain}/approve-tx`, { token, spender, amount }),
    buildDexSwapTx: (chain, fromToken, toToken, amount, minOut, dex, recipient, deadlineMinutes) =>
      post(`/api/evm/${chain}/dex-swap-tx`, { fromToken, toToken, amount, minOut, dex, recipient, deadlineMinutes }),
    estimateGas: (chain, to, data, value) => post(`/api/evm/${chain}/estimate-gas`, { to, data, value }),
  },
  perf: {
    latency: () => get('/api/perf/latency'),
    rpcStats: () => get('/api/perf/rpc-stats'),
    clearCache: () => post('/api/perf/clear-cache'),
  },
  sidecar: {
    health: () => get('/api/sidecar/health'),
    getBalance: (address) => post('/api/sidecar/balance', { address }),
    getQuote: (inputMint, outputMint, amount, slippageBps) => post('/api/sidecar/quote', { inputMint, outputMint, amount, slippageBps }),
    buildSwapTx: (quoteResponse, userPubkey, prioritizationFee) => post('/api/sidecar/swap-tx', { quoteResponse, userPubkey, prioritizationFee }),
    sendTx: (base64Tx, privateKey) => post('/api/sidecar/send-tx', { base64Tx, privateKey }),
    getTipAccounts: () => get('/api/sidecar/tip-accounts'),
    submitBundle: (transactions, tipPubkey) => post('/api/sidecar/submit-bundle', { transactions, tipPubkey }),
    submitFlashbotsBundle: (transactions, blockNumber) => post('/api/sidecar/submit-flashbots-bundle', { transactions, blockNumber }),
    ping: () => get('/api/sidecar/ping'),
  },
  keys: {
    getAll: () => get('/api/keys'),
    get: (service) => get(`/api/keys/${service}`),
    set: (service, apiKey) => post(`/api/keys/${service}`, { apiKey }),
    delete: (service) => del(`/api/keys/${service}`),
  },
  sniper: {
    getConfig: () => get('/api/sniper/config'),
    setConfig: (cfg) => post('/api/sniper/config', cfg),
    getStatus: () => get('/api/sniper/status'),
    getDetected: () => get('/api/sniper/detected'),
    getLog: () => get('/api/sniper/log'),
    getPositions: () => get('/api/sniper/positions'),
    sellPosition: (positionId) => post(`/api/sniper/${positionId}/sell`),
    sellAll: () => post('/api/sniper/sell-all', { confirm: true }),
    getAggregatePnl: () => get('/api/sniper/aggregate-pnl'),
    start: () => post('/api/sniper/start'),
    stop: () => post('/api/sniper/stop'),
  },
  on: (channel, cb) => onEvent(channel, cb),
  onSessionLocked: (cb) => onEvent('session:locked', cb),
};

export function createApexApi(): ApexAPI {
  return api;
}
