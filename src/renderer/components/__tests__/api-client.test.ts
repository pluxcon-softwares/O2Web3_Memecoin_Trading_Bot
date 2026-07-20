import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockFetch = vi.fn();
global.fetch = mockFetch;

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

const mockWs = new MockWebSocket();
vi.stubGlobal('WebSocket', vi.fn(() => mockWs));

beforeEach(() => {
  vi.clearAllMocks();
  mockWs.onopen = null;
  mockWs.onmessage = null;
  mockWs.onclose = null;
  mockWs.onerror = null;
  Object.defineProperty(window, 'location', {
    value: { hostname: 'localhost', port: '3001' },
    writable: true,
  });
});

import { createApexApi } from '../../api-client';

function okJson(data: any) {
  return { ok: true, json: () => Promise.resolve(data) };
}

describe('createApexApi', () => {
  it('returns an object with all expected top-level keys', () => {
    const api = createApexApi();
    const expectedKeys = [
      'db', 'rpc', 'tracking', 'copy', 'scan', 'positions', 'config',
      'app', 'deploy', 'paper', 'notification', 'alerts',
      'backtest', 'smart', 'price', 'analytics', 'pump',
      'mev', 'chains', 'evm', 'perf', 'sidecar', 'keys', 'sniper',
      'on', 'onSessionLocked',
    ];
    for (const key of expectedKeys) {
      expect(api).toHaveProperty(key);
    }
  });

  it('db.init: POST /api/db/init with password', async () => {
    mockFetch.mockResolvedValueOnce(okJson({ success: true, firstRun: true }));
    const api = createApexApi();
    const result = await api.db.init('mypass');
    expect(mockFetch).toHaveBeenCalledWith(
      'http://localhost:3001/api/db/init',
      expect.objectContaining({ method: 'POST', body: JSON.stringify({ password: 'mypass' }) })
    );
    expect(result).toEqual({ success: true, firstRun: true });
  });

  it('db.getWallets: GET /api/wallets', async () => {
    mockFetch.mockResolvedValueOnce(okJson([{ id: 'w1', address: 'abc' }]));
    const api = createApexApi();
    const result = await api.db.getWallets();
    expect(mockFetch).toHaveBeenCalledWith('http://localhost:3001/api/wallets');
    expect(result).toHaveLength(1);
    expect((result[0] as any).address).toBe('abc');
  });

  it('db.addWallet: POST /api/wallets', async () => {
    mockFetch.mockResolvedValueOnce(okJson({ success: true }));
    const api = createApexApi();
    const wallet = { address: 'abc', label: 'test', chain: 'solana', privateKey: 'key123' };
    const result = await api.db.addWallet(wallet);
    expect(mockFetch).toHaveBeenCalledWith(
      'http://localhost:3001/api/wallets',
      expect.objectContaining({ method: 'POST', body: JSON.stringify(wallet) })
    );
    expect(result).toEqual({ success: true });
  });

  it('db.deleteWallet: DELETE /api/wallets/:id', async () => {
    mockFetch.mockResolvedValueOnce(okJson(true));
    const api = createApexApi();
    const result = await api.db.deleteWallet('w1');
    expect(mockFetch).toHaveBeenCalledWith(
      'http://localhost:3001/api/wallets/w1',
      expect.objectContaining({ method: 'DELETE' })
    );
    expect(result).toBe(true);
  });

  it('rpc.test: POST /api/rpc/test', async () => {
    mockFetch.mockResolvedValueOnce(okJson({ reachable: true }));
    const api = createApexApi();
    const result = await api.rpc.test('https://rpc.example.com');
    expect(mockFetch).toHaveBeenCalledWith(
      'http://localhost:3001/api/rpc/test',
      expect.objectContaining({ method: 'POST', body: JSON.stringify({ url: 'https://rpc.example.com' }) })
    );
    expect(result).toEqual({ reachable: true });
  });

  it('tracking.getTracked: GET /api/tracking', async () => {
    mockFetch.mockResolvedValueOnce(okJson([{ address: 'abc' }]));
    const api = createApexApi();
    const result = await api.tracking.getTracked();
    expect(mockFetch).toHaveBeenCalledWith('http://localhost:3001/api/tracking');
    expect(result).toHaveLength(1);
  });

  it('copy.getConfig: GET /api/copy/config', async () => {
    mockFetch.mockResolvedValueOnce(okJson({ enabled: true }));
    const api = createApexApi();
    const result = await api.copy.getConfig();
    expect(result).toEqual({ enabled: true });
  });

  it('positions.getAll: GET /api/positions', async () => {
    mockFetch.mockResolvedValueOnce(okJson([]));
    const api = createApexApi();
    const result = await api.positions.getAll();
    expect(result).toEqual([]);
  });

  it('positions.panicSell: POST /api/positions/panic-sell', async () => {
    mockFetch.mockResolvedValueOnce(okJson([{ id: 'p1' }]));
    const api = createApexApi();
    const result = await api.positions.panicSell();
    expect(mockFetch).toHaveBeenCalledWith(
      'http://localhost:3001/api/positions/panic-sell',
      expect.objectContaining({ method: 'POST' })
    );
    expect(result).toHaveLength(1);
  });

  it('config.get: GET /api/config/:key', async () => {
    mockFetch.mockResolvedValueOnce(okJson('some-value'));
    const api = createApexApi();
    const result = await api.config.get('test-key');
    expect(mockFetch).toHaveBeenCalledWith('http://localhost:3001/api/config/test-key');
    expect(result).toBe('some-value');
  });

  it('config.getSolanaEndpoints: GET /api/config/solana-endpoints', async () => {
    mockFetch.mockResolvedValueOnce(okJson({ rpcs: ['https://rpc'], jito: 'https://jito', flashbots: 'https://flashbots' }));
    const api = createApexApi();
    const result = await api.config.getSolanaEndpoints();
    expect(result.rpcs).toContain('https://rpc');
  });

  it('app.getVersion: GET /api/app/version', async () => {
    mockFetch.mockResolvedValueOnce(okJson('1.0.0'));
    const api = createApexApi();
    const result = await api.app.getVersion();
    expect(result).toBe('1.0.0');
  });

  it('paper.getState: GET /api/paper/state', async () => {
    mockFetch.mockResolvedValueOnce(okJson({ mode: 'paper', balance: 10000 }));
    const api = createApexApi();
    const result = await api.paper.getState();
    expect(result).toEqual({ mode: 'paper', balance: 10000 });
  });

  it('price.getTokenOhlcv: GET /api/price/token/:address with chain', async () => {
    mockFetch.mockResolvedValueOnce(okJson({ candles: [], currentPrice: 0 }));
    const api = createApexApi();
    await api.price.getTokenOhlcv('token-addr', 'solana');
    expect(mockFetch).toHaveBeenCalledWith('http://localhost:3001/api/price/token/token-addr?chain=solana');
  });

  it('sniper.getConfig: GET /api/sniper/config', async () => {
    mockFetch.mockResolvedValueOnce(okJson({ enabled: false }));
    const api = createApexApi();
    const result = await api.sniper.getConfig();
    expect(result).toEqual({ enabled: false });
  });

  it('sniper.start: POST /api/sniper/start', async () => {
    mockFetch.mockResolvedValueOnce(okJson({ success: true }));
    const api = createApexApi();
    const result = await api.sniper.start();
    expect(result).toEqual({ success: true });
  });

  it('sidecar.ping: GET /api/sidecar/ping', async () => {
    mockFetch.mockResolvedValueOnce(okJson({ pong: true, timestamp: 123 }));
    const api = createApexApi();
    const result = await api.sidecar.ping();
    expect(result.pong).toBe(true);
  });

  it('handles HTTP errors gracefully', async () => {
    mockFetch.mockResolvedValueOnce({ ok: false, status: 404, statusText: 'Not Found', json: () => Promise.reject(new Error('Not JSON')) });
    const api = createApexApi();
    await expect(api.app.getVersion()).rejects.toThrow('GET /api/app/version failed: 404');
  });

  it('handles network errors gracefully', async () => {
    mockFetch.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    const api = createApexApi();
    await expect(api.app.getVersion()).rejects.toThrow('Failed to fetch');
  });

  it('api.on and onSessionLocked register WebSocket listeners', () => {
    const api = createApexApi();
    const unsub1 = api.on('price:update', vi.fn());
    const unsub2 = api.onSessionLocked(vi.fn());
    expect(typeof unsub1).toBe('function');
    expect(typeof unsub2).toBe('function');
    unsub1();
    unsub2();
  });
});
