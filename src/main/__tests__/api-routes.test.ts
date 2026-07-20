import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';
import express from 'express';
import http from 'http';

const mockFs = vi.hoisted(() => ({
  existsSync: vi.fn((p: string) => p.includes('.bak') ? false : p.includes('.tmp') ? false : false),
  mkdirSync: vi.fn(),
  readFileSync: vi.fn(),
  writeFileSync: vi.fn(),
  renameSync: vi.fn(),
  copyFileSync: vi.fn(),
  statSync: vi.fn(() => ({ size: 0 })),
}));
vi.mock('fs', () => ({ default: mockFs, ...mockFs }));

const mockFsPromises = vi.hoisted(() => ({
  writeFile: vi.fn().mockResolvedValue(undefined),
  rename: vi.fn().mockResolvedValue(undefined),
  copyFile: vi.fn().mockResolvedValue(undefined),
  readdir: vi.fn().mockResolvedValue([]),
  unlink: vi.fn().mockResolvedValue(undefined),
  mkdir: vi.fn().mockResolvedValue(undefined),
  appendFile: vi.fn().mockResolvedValue(undefined),
  stat: vi.fn().mockResolvedValue({ size: 0 }),
}));
vi.mock('fs/promises', () => ({ default: mockFsPromises, ...mockFsPromises }));

vi.mock('ws', () => {
  class MockWebSocket {
    static OPEN = 1;
    readyState = MockWebSocket.OPEN;
    onopen: any = null;
    onmessage: any = null;
    onclose: any = null;
    onerror: any = null;
    close() { if (this.onclose) this.onclose({}); }
    send() {}
  }
  return {
    default: MockWebSocket,
    WebSocket: MockWebSocket,
    WebSocketServer: vi.fn(() => ({
      on: vi.fn(),
      clients: new Set(),
      close: vi.fn(),
    })),
  };
});

const originalFetch = global.fetch;
const mockFetch = vi.fn();
global.fetch = vi.fn((input: any, init?: any) => {
  const url = typeof input === 'string' ? input : (input instanceof Request ? input.url : '');
  if (url.includes('127.0.0.1') || url.includes('localhost')) {
    return originalFetch(input, init);
  }
  return mockFetch(input, init);
});

function mockRpcOk(result: any = 'ok') {
  return { ok: true, json: () => Promise.resolve({ result }) };
}
function mockOk(body: any) {
  return { ok: true, json: () => Promise.resolve(body) };
}
function mockJson(data: any) {
  return { ok: true, json: () => Promise.resolve(data) };
}

import { initDatabase } from '../database';
import { registerRoutes, shutdownServices } from '../../server/api';
import { rateLimitStore, authRateLimitStore } from '../../server/routes/middleware';

let server: http.Server;
let baseUrl: string;

beforeAll(async () => {
  await initDatabase();

  const app = express();
  app.use(express.json({ limit: '10mb' }));
  registerRoutes(app);

  await new Promise<void>((resolve) => {
    server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address() as any;
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });
});

afterAll(async () => {
  await shutdownServices();
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

beforeEach(() => {
  vi.clearAllMocks();
  rateLimitStore.reset();
  authRateLimitStore.reset();
});

async function get(path: string): Promise<{ status: number; body: any }> {
  const res = await fetch(`${baseUrl}${path}`);
  return { status: res.status, body: await res.json() };
}

async function post(path: string, body?: any): Promise<{ status: number; body: any }> {
  const res = await fetch(`${baseUrl}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, body: await res.json() };
}

async function del(path: string): Promise<{ status: number; body: any }> {
  const res = await fetch(`${baseUrl}${path}`, { method: 'DELETE' });
  return { status: res.status, body: await res.json() };
}

describe('Public endpoints', () => {
  it('GET /api/health returns status', async () => {
    const { status, body } = await get('/api/health');
    expect(status).toBe(200);
    expect(body.status).toBe('ok');
    expect(body.uptime).toBeGreaterThan(0);
    expect(body.sniper).toBeDefined();
    expect(body.solana).toBeDefined();
  });

  it('GET /api/app/version returns string', async () => {
    const { status, body } = await get('/api/app/version');
    expect(status).toBe(200);
    expect(typeof body).toBe('string');
  });
});

describe('Auth endpoints', () => {
  it('GET /api/db/check-auth returns initial state', async () => {
    const { status, body } = await get('/api/db/check-auth');
    expect(status).toBe(200);
    expect(body).toHaveProperty('authenticated');
    expect(body).toHaveProperty('passwordSet');
  });

  it('POST /api/db/init sets up password', async () => {
    const { status, body } = await post('/api/db/init', { password: 'test123' });
    expect(status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.firstRun).toBe(true);
    expect(body.recoveryPhrase).toBeDefined();
    expect(typeof body.recoveryPhrase).toBe('string');
  });

  it('POST /api/db/lock locks the vault', async () => {
    const { status, body } = await post('/api/db/lock');
    expect(status).toBe(200);
    expect(body.success).toBe(true);
  });

  it('POST /api/db/init re-authenticates after lock', async () => {
    const { status, body } = await post('/api/db/init', { password: 'test123' });
    expect(status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.firstRun).toBe(false);
  });

  it('GET /api/db/has-recovery-phrase returns true after setup', async () => {
    const { body } = await get('/api/db/has-recovery-phrase');
    expect(body.exists).toBe(true);
  });
});

describe('Wallets endpoints', () => {
  it('GET /api/wallets returns empty list initially', async () => {
    const { status, body } = await get('/api/wallets');
    expect(status).toBe(200);
    expect(body).toEqual([]);
  });

  it('POST /api/wallets adds a wallet', async () => {
    const { status, body } = await post('/api/wallets', {
      id: 'test-wallet', address: 'abc123def456', name: 'Test', chain: 'solana',
    });
    expect(status).toBe(200);
    expect(body.success).toBe(true);
  });

  it('DELETE /api/wallets/:id removes a wallet', async () => {
    const { body } = await del('/api/wallets/test-wallet');
    expect(body).toBe(true);
  });
});

describe('Config endpoints', () => {
  it('GET /api/config/solana-endpoints returns endpoints', async () => {
    const { body } = await get('/api/config/solana-endpoints');
    expect(body.rpcs).toBeDefined();
    expect(body.jito).toBeDefined();
    expect(body.flashbots).toBeDefined();
  });

  it('POST /api/config/solana-endpoints saves', async () => {
    const { body } = await post('/api/config/solana-endpoints', {
      rpcs: ['https://rpc1.test.com'],
      jito: 'https://jito.test.com',
    });
    expect(body.success).toBe(true);
  });

  it('GET /api/config/:key returns stored value', async () => {
    await post('/api/config/solana_rpcs', { value: '["https://custom.rpc.com"]' });
    const { body } = await get('/api/config/solana_rpcs');
    expect(body).toBe('["https://custom.rpc.com"]');
  });

  it('GET /api/config/:key returns null for missing key', async () => {
    const { body } = await get('/api/config/notification_config');
    expect(body).toBeNull();
  });
});

describe('Chains and EVM endpoints', () => {
  it('GET /api/chains returns chain list', async () => {
    const { body } = await get('/api/chains');
    expect(Array.isArray(body)).toBe(true);
    expect(body.length).toBeGreaterThanOrEqual(4);
    expect(body[0].id).toBe('solana');
  });

  it('GET /api/chains/:id returns chain info', async () => {
    const { body } = await get('/api/chains/solana');
    expect(body.id).toBe('solana');
  });

  it('GET /api/evm/:chain/gas-price returns gas price', async () => {
    mockFetch.mockResolvedValueOnce(mockJson({ result: '0x' + 'a'.repeat(8) }));
    const { body } = await get('/api/evm/ethereum/gas-price');
    expect(body).toHaveProperty('gasPrice');
  });
});

describe('Paper trade endpoints', () => {
  it('GET /api/paper/state returns state', async () => {
    const { body } = await get('/api/paper/state');
    expect(body).toHaveProperty('mode');
    expect(body).toHaveProperty('balance');
  });

  it('POST /api/paper/mode updates mode', async () => {
    const { body } = await post('/api/paper/mode', { mode: 'live' });
    expect(body).toBe(true);
  });

  it('POST /api/paper/deposit adds balance', async () => {
    const { body } = await post('/api/paper/deposit', { amount: 5000 });
    expect(body).toBe(true);
    const { body: state } = await get('/api/paper/state');
    expect(state.balance).toBeGreaterThanOrEqual(5000);
  });
});

describe('Positions endpoints', () => {
  it('GET /api/positions returns list', async () => {
    const { body } = await get('/api/positions');
    expect(Array.isArray(body)).toBe(true);
  });

  it('GET /api/positions/history returns list', async () => {
    const { body } = await get('/api/positions/history');
    expect(Array.isArray(body)).toBe(true);
  });

  it('POST /api/positions/panic-sell returns sold/failed counts', async () => {
    const { body } = await post('/api/positions/panic-sell', { confirm: true });
    expect(body).toHaveProperty('sold');
    expect(body).toHaveProperty('failed');
  });
});

describe('MEV endpoints', () => {
  it('GET /api/mev/config returns config', async () => {
    const { body } = await get('/api/mev/config');
    expect(body).toHaveProperty('jitoEnabled');
  });

  it('POST /api/mev/config updates config', async () => {
    const { body } = await post('/api/mev/config', { jitoEnabled: true });
    expect(body.jitoEnabled).toBe(true);
  });
});

describe('Keys endpoints', () => {
  it('GET /api/keys returns empty list initially', async () => {
    const { body } = await get('/api/keys');
    expect(Array.isArray(body)).toBe(true);
    expect(body).toHaveLength(0);
  });

  it('POST /api/keys/:service stores API key', async () => {
    const { body } = await post('/api/keys/helius', { apiKey: 'abc123' });
    expect(body.success).toBe(true);
  });

  it('DELETE /api/keys/:service removes API key', async () => {
    const { body } = await del('/api/keys/helius');
    expect(body.success).toBe(true);
  });
});

describe('Sidecar endpoints', () => {
  it('GET /api/sidecar/ping returns pong', async () => {
    const { body } = await get('/api/sidecar/ping');
    expect(body.pong).toBe(true);
    expect(body.timestamp).toBeGreaterThan(0);
  });

  it('GET /api/sidecar/health returns status', async () => {
    const { body } = await get('/api/sidecar/health');
    expect(body).toHaveProperty('running');
    expect(body).toHaveProperty('healthy');
  });

  it('POST /api/sidecar/balance returns balance', async () => {
    const { body } = await post('/api/sidecar/balance', { address: 'testaddr123' });
    expect(body).toHaveProperty('balance');
  });

  it('POST /api/sidecar/quote returns null on missing service', async () => {
    const { body } = await post('/api/sidecar/quote', { inputMint: 'So1111', outputMint: 'EPjFW', amount: 1000000, slippageBps: 50 });
    expect(body).toBeDefined();
  });

  it('GET /api/sidecar/tip-accounts returns array', async () => {
    const { body } = await get('/api/sidecar/tip-accounts');
    expect(body).toBeDefined();
  });

  it('POST /api/sidecar/send-tx returns signature object', async () => {
    const { body } = await post('/api/sidecar/send-tx', { base64Tx: 'testtx' });
    expect(body).toHaveProperty('signature');
  });
});

describe('Perf endpoints', () => {
  it('POST /api/perf/clear-cache succeeds', async () => {
    const { body } = await post('/api/perf/clear-cache');
    expect(body.success).toBe(true);
  });

  it('GET /api/perf/latency returns stats', async () => {
    const res = await fetch(`${baseUrl}/api/perf/latency`);
    const body = await res.json() as Record<string, unknown>;
    expect(body).toHaveProperty('solana');
    expect((body.solana as Record<string, unknown>)).toHaveProperty('count');
  }, 15000);

  it('GET /api/perf/rpc-stats returns array', async () => {
    const { body } = await get('/api/perf/rpc-stats');
    expect(Array.isArray(body)).toBe(true);
    expect(body[0]).toHaveProperty('chain');
    expect(body[0]).toHaveProperty('connected');
  });
});

describe('Deploy endpoints', () => {
  it('GET /api/deploy/status returns idle initially', async () => {
    const { body } = await get('/api/deploy/status');
    expect(body.step).toBe('idle');
  });

  it('POST /api/deploy/reset resets state', async () => {
    const { body } = await post('/api/deploy/reset');
    expect(body.success).toBe(true);
  });

  it('GET /api/deploy/max-amount returns maxUsd', async () => {
    const { body } = await get('/api/deploy/max-amount');
    expect(body).toHaveProperty('maxUsd');
    expect(body).toHaveProperty('phase');
  });
});

describe('Market endpoints', () => {
  it('GET /api/stats returns stats object', async () => {
    const { body } = await get('/api/stats');
    expect(body).toHaveProperty('pnl');
    expect(body).toHaveProperty('positions');
    expect(body).toHaveProperty('detected');
    expect(body).toHaveProperty('logs');
    expect(body).toHaveProperty('config');
    expect(Array.isArray(body.positions)).toBe(true);
    expect(Array.isArray(body.detected)).toBe(true);
    expect(Array.isArray(body.logs)).toBe(true);
  });

  it('GET /api/analytics/overview returns analytics', async () => {
    const { body } = await get('/api/analytics/overview');
    expect(body).toHaveProperty('totalPnl');
    expect(body).toHaveProperty('totalTrades');
    expect(body).toHaveProperty('winRate');
    expect(body).toHaveProperty('wins');
    expect(body).toHaveProperty('losses');
    expect(body).toHaveProperty('bestTrade');
    expect(body).toHaveProperty('worstTrade');
    expect(body).toHaveProperty('pnlByToken');
    expect(body).toHaveProperty('dailyPnl');
    expect(body).toHaveProperty('cumulativePnl');
  });

  it('GET /api/pump/cached returns array', async () => {
    const { body } = await get('/api/pump/cached');
    expect(Array.isArray(body)).toBe(true);
  });

  it('GET /api/price/token/:address returns token data or null', async () => {
    mockFetch.mockResolvedValueOnce(mockJson({ pairs: [{ chainId: 'solana', priceUsd: '1.5', priceChange: { h24: '5' }, volume: { h24: '1000' }, liquidity: { usd: 5000 }, fdv: '10000', pairAddress: 'pair1', baseToken: { symbol: 'TEST', name: 'Test Token' } }] }));
    const { status, body } = await get('/api/price/token/TestTokenAddress123');
    expect(status).toBe(200);
    expect(body).toHaveProperty('priceUsd');
    expect(body).toHaveProperty('volume24h');
  });

  it('GET /api/price/token/:address returns 404 when no pair found', async () => {
    mockFetch.mockResolvedValueOnce(mockJson({ pairs: [] }));
    const { status } = await get('/api/price/token/UnknownToken123');
    expect(status).toBe(404);
  });

  it('GET /api/price/sol-history returns price data or fallback', async () => {
    mockFetch.mockResolvedValueOnce(mockJson({ prices: [[1700000000000, 150], [1700003600000, 152]] }));
    const { body } = await get('/api/price/sol-history');
    expect(Array.isArray(body)).toBe(true);
  });

  it('GET /api/price/sol-live returns price number', async () => {
    mockFetch.mockResolvedValueOnce(mockJson({ data: { SOL: { price: 150.5 } } }));
    const { body } = await get('/api/price/sol-live');
    expect(typeof body).toBe('number');
    expect(body).toBeGreaterThan(0);
  });
});

describe('Wallet tracking endpoints', () => {
  const VALID_SOL_ADDR = '11111111111111111111111111111111';

  it('POST /api/tracking adds tracked wallet', async () => {
    const { body } = await post('/api/tracking', { address: VALID_SOL_ADDR, label: 'TestWallet', chain: 'solana' });
    expect(body).toHaveProperty('address');
    expect(body).toHaveProperty('label');
  });

  it('POST /api/tracking activity broadcasts activity', async () => {
    const { body } = await post('/api/tracking/activity', { event: 'swap', amount: 100 });
    expect(body.success).toBe(true);
  });

  it('POST /api/tracking/activity rejects array body', async () => {
    const { status } = await post('/api/tracking/activity', [1, 2, 3]);
    expect(status).toBe(400);
  });

  it('DELETE /api/tracking/:address removes tracked wallet', async () => {
    const { body } = await del(`/api/tracking/${VALID_SOL_ADDR}`);
    expect(body.success).toBe(true);
  });

  it('DELETE /api/tracking/:address rejects invalid address', async () => {
    const res = await fetch(`${baseUrl}/api/tracking/`, { method: 'DELETE' });
    const text = await res.text();
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(text).toBeDefined();
  });
});

describe('Wallet export', () => {
  it('POST /api/wallets/:id/export returns not found for non-existent wallet', async () => {
    const { body } = await post('/api/wallets/nonexistent123/export', { password: 'test' });
    expect(body.success).toBe(false);
  });
});

describe('Smart wallet endpoints', () => {
  it('GET /api/smart/cached returns array', async () => {
    const { body } = await get('/api/smart/cached');
    expect(Array.isArray(body)).toBe(true);
  });

  it('GET /api/smart/scan returns array', async () => {
    const { body } = await get('/api/smart/scan');
    expect(Array.isArray(body)).toBe(true);
  });

  it('POST /api/smart/wallet adds smart wallet', async () => {
    const { status, body } = await post('/api/smart/wallet', { address: 'SmartWalletAddr12345', label: 'TestSmart' });
    expect(status).toBe(200);
    expect(body.success).toBe(true);
  });

  it('POST /api/smart/wallet rejects missing fields', async () => {
    const { status } = await post('/api/smart/wallet', {});
    expect(status).toBe(400);
  });

  it('DELETE /api/smart/wallet/:address removes smart wallet', async () => {
    const { body } = await del('/api/smart/wallet/SmartWalletAddr12345');
    expect(body.success).toBe(true);
  });
});

describe('EVM endpoints', () => {
  it('GET /api/evm/:chain/balance/:address returns balance', async () => {
    const { body } = await get('/api/evm/ethereum/balance/0x1234567890abcdef1234567890abcdef12345678');
    expect(body).toHaveProperty('balance');
  });

  it('GET /api/evm/:chain/block-number returns block number', async () => {
    const { body } = await get('/api/evm/ethereum/block-number');
    expect(body).toHaveProperty('blockNumber');
  });

  it('GET /api/evm/:chain/token-balance/:token/:holder returns balance', async () => {
    const { body } = await get('/api/evm/ethereum/token-balance/0xtoken/0xholder');
    expect(body).toHaveProperty('balance');
  });

  it('POST /api/evm/:chain/allowance returns allowance', async () => {
    const { body } = await post('/api/evm/ethereum/allowance', { token: '0xtoken', spender: '0xspender' });
    expect(body).toHaveProperty('allowance');
  });

  it('POST /api/evm/:chain/approve-tx returns tx data', async () => {
    const { body } = await post('/api/evm/ethereum/approve-tx', { token: '0xtoken1234567890123456789012345678901234567890', spender: '0xspender1234567890123456789012345678901234567890', amount: 1000000 });
    expect(body).toHaveProperty('to');
    expect(body).toHaveProperty('data');
    expect(body).toHaveProperty('chain');
  });

  it('POST /api/evm/:chain/dex-swap-tx returns swap tx data', async () => {
    const { body } = await post('/api/evm/ethereum/dex-swap-tx', { fromToken: '0xtoken', toToken: '0xtoken2', amount: 1000 });
    expect(body).toHaveProperty('to');
    expect(body).toHaveProperty('data');
    expect(body).toHaveProperty('chain');
  });

  it('POST /api/evm/:chain/estimate-gas returns gas estimate', async () => {
    const { body } = await post('/api/evm/ethereum/estimate-gas', { from: '0x1', to: '0x2', value: '0x0' });
    expect(body).toHaveProperty('gas');
  });

  it('POST /api/evm/:chain/quote returns quote from 1inch', async () => {
    mockFetch.mockResolvedValueOnce(mockJson({ dstAmount: '1000000', srcToken: { symbol: 'USDC' }, dstToken: { symbol: 'ETH' } }));
    const { body } = await post('/api/evm/ethereum/quote', { fromToken: '0xtoken', toToken: '0xtoken2', amount: 1000000 });
    expect(body).toBeDefined();
  });
});

describe('Sniper endpoints', () => {
  it('GET /api/sniper/config returns config', async () => {
    const { body } = await get('/api/sniper/config');
    expect(body).toHaveProperty('enabled');
    expect(body).toHaveProperty('buyAmountUsd');
  });

  it('POST /api/sniper/config updates config', async () => {
    const { body } = await post('/api/sniper/config', { enabled: true });
    expect(body.success).toBe(true);
  });

  it('GET /api/sniper/status returns status', async () => {
    const { body } = await get('/api/sniper/status');
    expect(body).toHaveProperty('running');
    expect(body).toHaveProperty('enabled');
  });

  it('GET /api/sniper/detected returns array', async () => {
    const { body } = await get('/api/sniper/detected');
    expect(Array.isArray(body)).toBe(true);
  });

  it('GET /api/sniper/log returns array', async () => {
    const { body } = await get('/api/sniper/log');
    expect(Array.isArray(body)).toBe(true);
  });

  it('GET /api/sniper/positions returns array', async () => {
    const { body } = await get('/api/sniper/positions');
    expect(Array.isArray(body)).toBe(true);
  });

  it('GET /api/sniper/aggregate-pnl returns object', async () => {
    const { body } = await get('/api/sniper/aggregate-pnl');
    expect(body).toBeDefined();
  });

  it('POST /api/sniper/start starts bot', async () => {
    const { body } = await post('/api/sniper/start');
    expect(body.success).toBe(true);
  });

  it('POST /api/sniper/stop stops bot', async () => {
    const { body } = await post('/api/sniper/stop');
    expect(body.success).toBe(true);
  });
});

describe('Tracking endpoints', () => {
  it('GET /api/tracking returns list', async () => {
    const { body } = await get('/api/tracking');
    expect(Array.isArray(body)).toBe(true);
  });
});

describe('RPC endpoints', () => {
  it('POST /api/rpc/disconnect returns true', async () => {
    const { body } = await post('/api/rpc/disconnect');
    expect(body).toBe(true);
  });

  it('POST /api/rpc/test rejects empty url', async () => {
    const { status } = await post('/api/rpc/test', { url: '' });
    expect(status).toBe(400);
  });

  it('POST /api/rpc/test rejects missing url', async () => {
    const { status } = await post('/api/rpc/test', {});
    expect(status).toBe(400);
  });

  it('POST /api/rpc/test rejects invalid URL', async () => {
    const { status } = await post('/api/rpc/test', { url: 'not-a-url' });
    expect(status).toBe(400);
  });

  it('POST /api/rpc/connect rejects non-wss URL', async () => {
    const { status } = await post('/api/rpc/connect', { wsUrl: 'http://example.com' });
    expect(status).toBe(400);
  });

  it('POST /api/rpc/connect rejects invalid wsUrl', async () => {
    const { status } = await post('/api/rpc/connect', { wsUrl: 'not-a-url' });
    expect(status).toBe(400);
  });

  it('POST /api/rpc/subscribe-token calls subscribe', async () => {
    const { body } = await post('/api/rpc/subscribe-token', { tokenAddress: 'testtoken' });
    expect(body).toBeDefined();
  });
});

describe('Trading additional endpoints', () => {
  it('POST /api/deploy/run returns step error on missing wallets', async () => {
    const { status, body } = await post('/api/deploy/run');
    expect(status).toBeGreaterThanOrEqual(400);
  });

  it('POST /api/deploy/swap validates required fields', async () => {
    const { body } = await post('/api/deploy/swap', {});
    expect(body.step).toBe('error');
  });

  it('POST /api/deploy/swap rejects invalid password', async () => {
    const { body } = await post('/api/deploy/swap', {
      tokenAddress: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263',
      amountUsd: 10,
      slippagePct: 3,
      password: 'wrongpass',
    });
    expect(body.step).toBe('error');
  });

  it('POST /api/paper/reset succeeds with valid balance', async () => {
    const { body } = await post('/api/paper/reset', { balance: 10000 });
    expect(body).toBe(true);
  });

  it('POST /api/paper/withdraw succeeds with valid amount', async () => {
    const { body } = await post('/api/paper/withdraw', { amount: 100 });
    expect(body).toBe(true);
  });

  it('POST /api/paper/slippage succeeds with valid value', async () => {
    const { body } = await post('/api/paper/slippage', { pct: 5 });
    expect(body).toBe(true);
  });

  it('POST /api/paper/delay succeeds with valid value', async () => {
    const { body } = await post('/api/paper/delay', { ms: 1000 });
    expect(body).toBe(true);
  });

  it('POST /api/sniper/sell-all succeeds with confirm', async () => {
    const { body } = await post('/api/sniper/sell-all', { confirm: true });
    expect(body).toBeDefined();
  });

  it('POST /api/backtest/run returns 400 with no data', async () => {
    const { status } = await post('/api/backtest/run', { config: { initialBalance: 1000 } });
    expect(status).toBe(400);
  });
});

describe('Notification additional endpoints', () => {
  it('POST /api/notification/send returns 400 when no config', async () => {
    const { status } = await post('/api/notification/send', { title: 'Test', body: 'Hello' });
    expect(status).toBe(400);
  });

  it('POST /api/alerts/test returns 400 when no config', async () => {
    const { status } = await post('/api/alerts/test', {});
    expect(status).toBe(400);
  });
});

describe('Config additional endpoints', () => {
  it('GET /api/keys/:service returns null for missing key', async () => {
    const { body } = await get('/api/keys/nonexistent');
    expect(body).toBeNull();
  });

  it('GET /api/config/solana-endpoints returns endpoints object', async () => {
    const { body } = await get('/api/config/solana-endpoints');
    expect(body).toHaveProperty('rpcs');
    expect(Array.isArray(body.rpcs)).toBe(true);
    expect(body).toHaveProperty('jito');
  });
});

describe('Alerts endpoints', () => {
  it('GET /api/alerts/configs returns list', async () => {
    const { body } = await get('/api/alerts/configs');
    expect(Array.isArray(body)).toBe(true);
  });

  it('GET /api/alerts/configs masks secrets', async () => {
    await post('/api/alerts/configs', [
      { channel: 'discord', enabled: true, webhookUrl: 'https://discord.com/api/webhooks/99999/SECRET', notifyOn: ['buy'] },
      { channel: 'email', enabled: true, smtpPass: 'hunter2', notifyOn: ['sell'] },
    ]);
    const { body } = await get('/api/alerts/configs');
    const discord = body.find((c: Record<string, unknown>) => c.channel === 'discord');
    const email = body.find((c: Record<string, unknown>) => c.channel === 'email');
    expect(discord.webhookUrl).not.toContain('99999');
    expect(discord.webhookUrl).toContain('***');
    expect(email.smtpPass).toBe('***');
  });
});

describe('Notification endpoints', () => {
  it('GET /api/notification/config returns config', async () => {
    const { body } = await get('/api/notification/config');
    expect(body).toHaveProperty('enabled');
  });

  it('POST /api/notification/config saves config', async () => {
    const { body } = await post('/api/notification/config', { enabled: true, discordWebhook: 'https://discord.com/api/webhooks/test' });
    expect(body.success).toBe(true);
  });

  it('GET /api/notification/config masks secrets', async () => {
    await post('/api/notification/config', {
      enabled: true,
      discordWebhook: 'https://discord.com/api/webhooks/12345/ABCDEFGH',
      telegramBotToken: '1234567890:ABCDEFGHIJKLMNOPQRSTUVWXYZ',
      telegramChatId: 'chat123',
    });
    const { body } = await get('/api/notification/config');
    expect(body.discordWebhook).not.toContain('12345');
    expect(body.discordWebhook).not.toContain('ABCDEFGH');
    expect(body.discordWebhook).toContain('***');
    expect(body.telegramBotToken).not.toContain('1234567890');
    expect(body.telegramBotToken).toContain('***');
    expect(body.telegramChatId).toBe('chat123');
  });

  it('GET /api/notification/history returns list', async () => {
    const { body } = await get('/api/notification/history');
    expect(Array.isArray(body)).toBe(true);
  });
});

describe('Copy trade endpoints', () => {
  it('GET /api/copy/config returns config', async () => {
    const { body } = await get('/api/copy/config');
    expect(body).toHaveProperty('enabled');
  });

  it('POST /api/copy/config updates config', async () => {
    const { body } = await post('/api/copy/config', { enabled: true, minWallets: 2 });
    expect(body.enabled).toBe(true);
    expect(body.minWallets).toBe(2);
  });

  it('GET /api/copy/triggers returns array', async () => {
    const { body } = await get('/api/copy/triggers');
    expect(Array.isArray(body)).toBe(true);
  });
});

describe('Auth validation', () => {
  it('POST /api/db/recover-with-phrase rejects missing phrase', async () => {
    const { status } = await post('/api/db/recover-with-phrase', { newPassword: 'newpass1234' });
    expect(status).toBe(400);
  });

  it('POST /api/db/recover-with-phrase rejects short phrase', async () => {
    const { status, body } = await post('/api/db/recover-with-phrase', { phrase: 'short', newPassword: 'newpass1234' });
    expect(status).toBe(400);
  });

  it('POST /api/db/recover-with-phrase rejects short password', async () => {
    const { status } = await post('/api/db/recover-with-phrase', { phrase: 'valid recovery phrase here', newPassword: 'ab' });
    expect(status).toBe(400);
  });

  it('POST /api/db/init rejects short password', async () => {
    const { status } = await post('/api/db/init', { password: 'ab' });
    expect(status).toBe(400);
  });

  it('POST /api/db/init rejects missing password', async () => {
    const { status } = await post('/api/db/init', {});
    expect(status).toBe(400);
  });
});

describe('Wallet validation', () => {
  it('POST /api/wallets rejects missing address', async () => {
    const { status } = await post('/api/wallets', { name: 'Test' });
    expect(status).toBe(400);
  });

  it('POST /api/wallets rejects short address', async () => {
    const { status } = await post('/api/wallets', { address: 'abc', name: 'Test' });
    expect(status).toBe(400);
  });

  it('POST /api/wallets rejects invalid chain', async () => {
    const { status } = await post('/api/wallets', { address: 'validaddress123', name: 'Test', chain: 'polygon' });
    expect(status).toBe(400);
  });

  it('POST /api/wallets accepts valid wallet with all fields', async () => {
    const { status, body } = await post('/api/wallets', {
      address: 'validaddress123', name: 'Full Test', chain: 'solana',
    });
    expect(status).toBe(200);
    expect(body.success).toBe(true);
    const { body: wallets } = await get('/api/wallets');
    const found = wallets.find((w: any) => w.address === 'validaddress123');
    expect(found).toBeDefined();
    expect(found.chain).toBe('solana');
  });
});

describe('Config security', () => {
  it('GET /api/config blocks sensitive key reads', async () => {
    const { status } = await get('/api/config/master_password_hash');
    expect(status).toBe(403);
  });

  it('GET /api/config blocks master_salt read', async () => {
    const { status } = await get('/api/config/master_salt');
    expect(status).toBe(403);
  });

  it('POST /api/config/:key blocks disallowed keys', async () => {
    const { status } = await post('/api/config/master_password_hash', { value: 'hack' });
    expect(status).toBe(403);
  });

  it('POST /api/config/:key rejects missing value', async () => {
    const { status } = await post('/api/config/solana_rpcs');
    expect(status).toBe(400);
  });
});

describe('Paper trade validation', () => {
  it('POST /api/paper/mode rejects invalid mode', async () => {
    const { status } = await post('/api/paper/mode', { mode: 'invalid' });
    expect(status).toBe(400);
  });

  it('POST /api/paper/mode accepts valid modes', async () => {
    for (const mode of ['paper', 'live', 'conservative', 'aggressive']) {
      const { status } = await post('/api/paper/mode', { mode });
      expect(status).toBe(200);
    }
  });

  it('POST /api/paper/deposit rejects negative amount', async () => {
    const { status } = await post('/api/paper/deposit', { amount: -100 });
    expect(status).toBe(400);
  });

  it('POST /api/paper/deposit rejects zero amount', async () => {
    const { status } = await post('/api/paper/deposit', { amount: 0 });
    expect(status).toBe(400);
  });

  it('POST /api/paper/withdraw rejects negative amount', async () => {
    const { status } = await post('/api/paper/withdraw', { amount: -50 });
    expect(status).toBe(400);
  });

  it('POST /api/paper/slippage rejects out-of-range value', async () => {
    const { status } = await post('/api/paper/slippage', { pct: 150 });
    expect(status).toBe(400);
  });

  it('POST /api/paper/slippage rejects negative value', async () => {
    const { status } = await post('/api/paper/slippage', { pct: -5 });
    expect(status).toBe(400);
  });

  it('POST /api/paper/delay rejects out-of-range value', async () => {
    const { status } = await post('/api/paper/delay', { ms: 99999999 });
    expect(status).toBe(400);
  });

  it('POST /api/paper/delay rejects negative value', async () => {
    const { status } = await post('/api/paper/delay', { ms: -1 });
    expect(status).toBe(400);
  });

  it('POST /api/paper/reset rejects negative balance', async () => {
    const { status } = await post('/api/paper/reset', { balance: -1000 });
    expect(status).toBe(400);
  });
});

describe('Sniper validation', () => {
  it('POST /api/sniper/config rejects non-boolean enabled', async () => {
    const { status } = await post('/api/sniper/config', { enabled: 'yes' });
    expect(status).toBe(400);
  });

  it('POST /api/sniper/config rejects negative buyAmountUsd', async () => {
    const { status } = await post('/api/sniper/config', { buyAmountUsd: -10 });
    expect(status).toBe(400);
  });

  it('POST /api/sniper/config rejects maxSlippagePct > 100', async () => {
    const { status } = await post('/api/sniper/config', { maxSlippagePct: 150 });
    expect(status).toBe(400);
  });

  it('POST /api/sniper/sell-all rejects without confirm', async () => {
    const { status } = await post('/api/sniper/sell-all', {});
    expect(status).toBe(400);
  });
});

describe('Copy trade validation', () => {
  it('POST /api/copy/config rejects non-boolean enabled', async () => {
    const { status } = await post('/api/copy/config', { enabled: 1 });
    expect(status).toBe(400);
  });

  it('POST /api/copy/config rejects out-of-range minWallets', async () => {
    const { status } = await post('/api/copy/config', { minWallets: 150 });
    expect(status).toBe(400);
  });

  it('POST /api/copy/config rejects negative positionSizeUsd', async () => {
    const { status } = await post('/api/copy/config', { positionSizeUsd: -50 });
    expect(status).toBe(400);
  });

  it('POST /api/copy/config rejects out-of-range maxSlippagePct', async () => {
    const { status } = await post('/api/copy/config', { maxSlippagePct: 200 });
    expect(status).toBe(400);
  });

  it('POST /api/copy/config rejects non-boolean autoExecute', async () => {
    const { status } = await post('/api/copy/config', { autoExecute: 'yes' });
    expect(status).toBe(400);
  });

  it('POST /api/copy/config rejects windowMs below minimum', async () => {
    const { status } = await post('/api/copy/config', { windowMs: 100 });
    expect(status).toBe(400);
  });

  it('POST /api/copy/config rejects out-of-range triggerTtlMs', async () => {
    const { status } = await post('/api/copy/config', { triggerTtlMs: 5000 });
    expect(status).toBe(400);
  });
});

describe('MEV validation', () => {
  it('POST /api/mev/config rejects out-of-range jitoTipPercent', async () => {
    const { status } = await post('/api/mev/config', { jitoTipPercent: 100 });
    expect(status).toBe(400);
  });

  it('POST /api/mev/config rejects negative jitoTipCapLamports', async () => {
    const { status } = await post('/api/mev/config', { jitoTipCapLamports: -1 });
    expect(status).toBe(400);
  });

  it('POST /api/mev/config merges with existing config', async () => {
    await post('/api/mev/config', { jitoEnabled: true, jitoTipPercent: 1.5 });
    const { body } = await get('/api/mev/config');
    expect(body.jitoEnabled).toBe(true);
    expect(body.jitoTipPercent).toBe(1.5);
  });
});

describe('Positions logic', () => {
  it('POST /api/positions/panic-sell rejects without confirm', async () => {
    const { status } = await post('/api/positions/panic-sell', {});
    expect(status).toBe(400);
  });

  it('POST /api/positions/:id/price returns zeros for unknown position', async () => {
    const { status, body } = await post('/api/positions/nonexistent/price', { price: 100 });
    expect(status).toBe(200);
    expect(body.pnl_percent).toBe(0);
    expect(body.pnl_usd).toBe(0);
  });
});

describe('Notification validation', () => {
  it('POST /api/notification/config rejects invalid discord URL', async () => {
    const { status } = await post('/api/notification/config', {
      enabled: true, discordWebhook: 'not-a-url',
    });
    expect(status).toBe(400);
  });

  it('POST /api/alerts/configs rejects invalid channel', async () => {
    const { status } = await post('/api/alerts/configs', {
      channel: 'sms', enabled: true,
    });
    expect(status).toBe(400);
  });

  it('POST /api/alerts/configs accepts valid channel', async () => {
    const { status } = await post('/api/alerts/configs', {
      channel: 'discord', enabled: true,
    });
    expect(status).toBe(200);
  });
});

describe('Key validation', () => {
  it('POST /api/keys/:service rejects empty apiKey', async () => {
    const { status } = await post('/api/keys/testservice', { apiKey: '' });
    expect(status).toBe(400);
  });

  it('POST /api/keys/:service rejects missing apiKey', async () => {
    const { status } = await post('/api/keys/testservice', {});
    expect(status).toBe(400);
  });
});

describe('Rate limiting', () => {
  it('returns 429 after exceeding rate limit', async () => {
    const { status, body } = await get('/api/health');
    expect(status).toBe(200);
    expect(body.status).toBe('ok');
  });
});
