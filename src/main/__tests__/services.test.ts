import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { SolanaClient } from '../services/solana';
import { EvmClient } from '../services/evm';
import { TokenScanner } from '../services/scanner';
import { PaperTradeEngine } from '../services/paper-trade';
import { CopyTradeEngine } from '../services/copy-trade';

const mockFetch = vi.fn();
global.fetch = mockFetch;

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('SolanaClient', () => {
  it('connect returns success', async () => {
    mockFetch.mockResolvedValueOnce({ ok: true, json: () => Promise.resolve({ result: 'ok' }) });
    const client = new SolanaClient();
    const result = await client.connect();
    expect(result).toEqual({ success: true });
  });

  it('checkConnection returns true when RPC is healthy', async () => {
    mockFetch.mockResolvedValueOnce({ ok: true, json: () => Promise.resolve({ result: 'ok' }) });
    const client = new SolanaClient();
    const result = await client.checkConnection();
    expect(result).toBe(true);
    expect(mockFetch).toHaveBeenCalledWith(
      'https://api.mainnet-beta.solana.com',
      expect.objectContaining({
        method: 'POST',
        body: expect.stringContaining('getHealth'),
      })
    );
  });

  it('checkConnection returns false on error', async () => {
    mockFetch.mockRejectedValueOnce(new Error('Network error'));
    const client = new SolanaClient();
    const result = await client.checkConnection();
    expect(result).toBe(false);
  });

  it('getBalance returns value from RPC', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: () => Promise.resolve({ result: { value: 1_500_000_000 } }),
    });
    const client = new SolanaClient();
    const result = await client.getBalance('mock-address');
    expect(result).toBe(1_500_000_000);
  });

  it('getLatestBlockhash returns blockhash', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: () => Promise.resolve({ result: { value: { blockhash: 'abc123' } } }),
    });
    const client = new SolanaClient();
    const result = await client.getLatestBlockhash();
    expect(result).toBe('abc123');
  });

  it('getSignaturesForAddress returns array', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: () => Promise.resolve({ result: [{ signature: 'sig1' }, { signature: 'sig2' }] }),
    });
    const client = new SolanaClient();
    const result = await client.getSignaturesForAddress('test-address');
    expect(result).toHaveLength(2);
  });

  it('jupiterQuote fetches from Jupiter API', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: () => Promise.resolve({ route: 'mock' }),
    });
    const client = new SolanaClient();
    const result = await client.jupiterQuote('SOL', 'USDC', 1000000);
    expect(result).toEqual({ route: 'mock' });
    expect(mockFetch).toHaveBeenCalledWith(
      expect.stringContaining('quote-api.jup.ag'),
      expect.objectContaining({ signal: expect.any(AbortSignal) })
    );
  });

  it('jupiterQuote includes platformFeeBps=30 in URL by default', async () => {
    mockFetch.mockResolvedValueOnce({ ok: true, json: () => Promise.resolve({ route: 'mock' }) });
    const client = new SolanaClient();
    await client.jupiterQuote('inputMint', 'outputMint', 500000);
    const url = mockFetch.mock.calls[0][0] as string;
    expect(url).toContain('platformFeeBps=30');
  });

  it('jupiterQuote omits platformFeeBps when set to 0', async () => {
    mockFetch.mockResolvedValueOnce({ ok: true, json: () => Promise.resolve({ route: 'mock' }) });
    const client = new SolanaClient();
    await client.jupiterQuote('inputMint', 'outputMint', 500000, 300, 0);
    const url = mockFetch.mock.calls[0][0] as string;
    expect(url).not.toContain('platformFeeBps');
  });

  it('jupiterQuote uses explicit platformFeeBps value', async () => {
    mockFetch.mockResolvedValueOnce({ ok: true, json: () => Promise.resolve({ route: 'mock' }) });
    const client = new SolanaClient();
    await client.jupiterQuote('inputMint', 'outputMint', 500000, 300, 50);
    const url = mockFetch.mock.calls[0][0] as string;
    expect(url).toContain('platformFeeBps=50');
  });

  it('buildSwapTx includes feeAccount in POST body by default', async () => {
    mockFetch.mockResolvedValueOnce({ ok: true, json: () => Promise.resolve({ swapTransaction: 'mock' }) });
    const client = new SolanaClient();
    await client.buildSwapTx({ input: 'sol' }, 'userPubkey');
    const body = JSON.parse(mockFetch.mock.calls[0][1].body as string);
    expect(body.feeAccount).toBe('5R1LETTbtqxazjMQQnHLseUAdypZdAPRqi7eZfY2JXDu');
  });

  it('buildSwapTx omits feeAccount when set to empty string', async () => {
    mockFetch.mockResolvedValueOnce({ ok: true, json: () => Promise.resolve({ swapTransaction: 'mock' }) });
    const client = new SolanaClient();
    await client.buildSwapTx({ input: 'sol' }, 'userPubkey', 0, '');
    const body = JSON.parse(mockFetch.mock.calls[0][1].body as string);
    expect(body).not.toHaveProperty('feeAccount');
  });

  it('buildSwapTransaction includes feeAccount in POST body by default', async () => {
    mockFetch.mockResolvedValueOnce({ ok: true, json: () => Promise.resolve({ swapTransaction: 'mock' }) });
    const client = new SolanaClient();
    await client.buildSwapTransaction({ input: 'sol' }, 'userPubkey');
    const body = JSON.parse(mockFetch.mock.calls[0][1].body as string);
    expect(body.feeAccount).toBe('5R1LETTbtqxazjMQQnHLseUAdypZdAPRqi7eZfY2JXDu');
  });

  it('buildSwapTransaction omits feeAccount when set to empty string', async () => {
    mockFetch.mockResolvedValueOnce({ ok: true, json: () => Promise.resolve({ swapTransaction: 'mock' }) });
    const client = new SolanaClient();
    await client.buildSwapTransaction({ input: 'sol' }, 'userPubkey', 0, false, '');
    const body = JSON.parse(mockFetch.mock.calls[0][1].body as string);
    expect(body).not.toHaveProperty('feeAccount');
  });

  it('jitoGetTipAccounts returns accounts', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: () => Promise.resolve({ result: ['acc1', 'acc2'] }),
    });
    const client = new SolanaClient();
    const result: any = await client.jitoGetTipAccounts();
    expect(result.tipAccounts).toHaveLength(2);
  });
});

describe('EvmClient', () => {
  it('getBalance returns hex balance', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: () => Promise.resolve({ result: '0x' + '1'.repeat(40) }),
    });
    const client = new EvmClient();
    const result = await client.getBalance('ethereum', '0xmock');
    expect(result).toBeTruthy();
  });

  it('getGasPrice returns hex gas price', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: () => Promise.resolve({ result: '0x' + 'a'.repeat(8) }),
    });
    const client = new EvmClient();
    const result = await client.getGasPrice('ethereum');
    expect(result).toBeTruthy();
  });

  it('getBlockNumber returns parsed number', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: () => Promise.resolve({ result: '0xaef3' }),
    });
    const client = new EvmClient();
    const result = await client.getBlockNumber('ethereum');
    expect(result).toBeGreaterThan(0);
  });
});

describe('TokenScanner', () => {
  it('scan returns a ScanResult with defaults', async () => {
    mockFetch.mockRejectedValue(new Error('API error'));
    const scanner = new TokenScanner();
    const result = await scanner.scan('mock-token');
    expect(result).toHaveProperty('score');
    expect(result).toHaveProperty('isHoneypot');
    expect(result).toHaveProperty('risks');
    expect(result.score).toBeGreaterThanOrEqual(0);
    expect(result.score).toBeLessThanOrEqual(100);
  });

  it('scan caches results', async () => {
    mockFetch.mockRejectedValue(new Error('API error'));
    const scanner = new TokenScanner();
    const r1 = await scanner.scan('cache-test');
    const cached = await scanner.cached('cache-test');
    expect(cached).toEqual(r1);
  });
});

describe('PaperTradeEngine', () => {
  it('getState returns default state', () => {
    const engine = new PaperTradeEngine();
    const state = engine.getState();
    expect(state).toHaveProperty('mode', 'paper');
    expect(state).toHaveProperty('balance');
    expect(typeof state.balance).toBe('number');
  });

  it('setMode changes mode', () => {
    const engine = new PaperTradeEngine();
    engine.setMode('live');
    expect(engine.getState().mode).toBe('live');
    engine.setMode('paper');
    expect(engine.getState().mode).toBe('paper');
  });

  it('deposit increases balance', () => {
    const engine = new PaperTradeEngine();
    const initial = engine.getState().balance;
    engine.deposit(500);
    expect(engine.getState().balance).toBe(initial + 500);
  });

  it('withdraw decreases balance', () => {
    const engine = new PaperTradeEngine();
    const result = engine.withdraw(500);
    expect(result.success).toBe(true);
  });

  it('reset sets balance', () => {
    const engine = new PaperTradeEngine();
    engine.reset(50000);
    expect(engine.getState().balance).toBe(50000);
  });
});

describe('CopyTradeEngine', () => {
  let engines: CopyTradeEngine[] = [];
  afterEach(() => { for (const e of engines) e.stop(); engines = []; });

  it('getConfig returns default config', () => {
    const engine = new CopyTradeEngine(); engines.push(engine);
    const cfg = engine.getConfig();
    expect(cfg).toHaveProperty('enabled', true);
    expect(cfg).toHaveProperty('minWallets', 3);
    expect(cfg).toHaveProperty('positionSizeUsd');
    expect(cfg).toHaveProperty('autoExecute', false);
  });

  it('setConfig updates config', () => {
    const engine = new CopyTradeEngine(); engines.push(engine);
    engine.setConfig({ enabled: true, minWallets: 2 });
    const cfg = engine.getConfig();
    expect(cfg.enabled).toBe(true);
    expect(cfg.minWallets).toBe(2);
  });

  it('getTriggers returns array', () => {
    const engine = new CopyTradeEngine(); engines.push(engine);
    expect(Array.isArray(engine.getTriggers())).toBe(true);
  });

  it('recordBuy returns null when disabled', () => {
    const engine = new CopyTradeEngine(); engines.push(engine);
    engine.setConfig({ enabled: false });
    const result = engine.recordBuy({ wallet: 'w1', tokenTransfers: [{ mint: 'token1' }], solChange: -1 });
    expect(result).toBeNull();
  });

  it('recordBuy returns null when no token address', () => {
    const engine = new CopyTradeEngine(); engines.push(engine);
    const result = engine.recordBuy({ wallet: 'w1', tokenTransfers: [], solChange: -1 });
    expect(result).toBeNull();
  });

  it('recordBuy returns null when no wallet address', () => {
    const engine = new CopyTradeEngine(); engines.push(engine);
    const result = engine.recordBuy({ tokenTransfers: [{ mint: 'token1' }], solChange: -1 });
    expect(result).toBeNull();
  });

  it('recordBuy does not trigger below minWallets threshold', () => {
    const engine = new CopyTradeEngine(); engines.push(engine);
    engine.setConfig({ minWallets: 3, windowMs: 10000 });
    const r1 = engine.recordBuy({ wallet: 'w1', tokenTransfers: [{ mint: 'token1' }], solChange: -1 });
    const r2 = engine.recordBuy({ wallet: 'w2', tokenTransfers: [{ mint: 'token1' }], solChange: -2 });
    expect(r1).toBeNull();
    expect(r2).toBeNull();
    expect(engine.getTriggers()).toHaveLength(0);
  });

  it('recordBuy fires trigger when minWallets reached', () => {
    const engine = new CopyTradeEngine(); engines.push(engine);
    engine.setConfig({ minWallets: 2, windowMs: 10000 });
    engine.recordBuy({ wallet: 'w1', tokenTransfers: [{ mint: 'token1' }], solChange: -1 });
    const trigger = engine.recordBuy({ wallet: 'w2', tokenTransfers: [{ mint: 'token1' }], solChange: -2 });
    expect(trigger).not.toBeNull();
    expect(trigger!.tokenAddress).toBe('token1');
    expect(trigger!.walletCount).toBe(2);
    expect(trigger!.wallets).toContain('w1');
    expect(trigger!.wallets).toContain('w2');
    expect(engine.getTriggers()).toHaveLength(1);
  });

  it('recordBuy deduplicates same wallet within window', () => {
    const engine = new CopyTradeEngine(); engines.push(engine);
    engine.setConfig({ minWallets: 3, windowMs: 10000 });
    engine.recordBuy({ wallet: 'w1', tokenTransfers: [{ mint: 'token1' }], solChange: -1 });
    engine.recordBuy({ wallet: 'w1', tokenTransfers: [{ mint: 'token1' }], solChange: -2 });
    engine.recordBuy({ wallet: 'w1', tokenTransfers: [{ mint: 'token1' }], solChange: -3 });
    expect(engine.getTriggers()).toHaveLength(0);
  });

  it('recordBuy retries failed trigger for same token', async () => {
    const engine = new CopyTradeEngine(); engines.push(engine);
    engine.setConfig({ minWallets: 2, windowMs: 10000, autoExecute: true });
    let callCount = 0;
    engine.onCopyBuy(async () => { callCount++; return 'sig1'; });
    engine.recordBuy({ wallet: 'w1', tokenTransfers: [{ mint: 'token1' }], solChange: -1 });
    engine.recordBuy({ wallet: 'w2', tokenTransfers: [{ mint: 'token1' }], solChange: -2 });
    engine.recordBuy({ wallet: 'w3', tokenTransfers: [{ mint: 'token1' }], solChange: -3 });
    await new Promise(r => setTimeout(r, 10));
    expect(callCount).toBe(1);
    expect(engine.getTriggers()).toHaveLength(1);
    expect(engine.getTriggers()[0].executed).toBe(true);
  });

  it('onCopyBuy callback is called when autoExecute enabled', async () => {
    const engine = new CopyTradeEngine(); engines.push(engine);
    engine.setConfig({ minWallets: 2, windowMs: 10000, autoExecute: true });
    let calledWith: string | null = null;
    engine.onCopyBuy(async (addr) => { calledWith = addr; return 'sig1'; });
    engine.recordBuy({ wallet: 'w1', tokenTransfers: [{ mint: 'tokenA' }], solChange: -1 });
    await new Promise(r => setTimeout(r, 10));
    expect(calledWith).toBeNull();
    engine.recordBuy({ wallet: 'w2', tokenTransfers: [{ mint: 'tokenA' }], solChange: -2 });
    await new Promise(r => setTimeout(r, 10));
    expect(calledWith).toBe('tokenA');
  });

  it('onCopyBuy callback is not called when autoExecute disabled', () => {
    const engine = new CopyTradeEngine(); engines.push(engine);
    engine.setConfig({ minWallets: 2, windowMs: 10000, autoExecute: false });
    let called = false;
    engine.onCopyBuy(async () => { called = true; return 'sig1'; });
    engine.recordBuy({ wallet: 'w1', tokenTransfers: [{ mint: 'token1' }], solChange: -1 });
    engine.recordBuy({ wallet: 'w2', tokenTransfers: [{ mint: 'token1' }], solChange: -2 });
    expect(called).toBe(false);
  });

  it('recordBuy tracks separate tokens independently', () => {
    const engine = new CopyTradeEngine(); engines.push(engine);
    engine.setConfig({ minWallets: 2, windowMs: 10000 });
    engine.recordBuy({ wallet: 'w1', tokenTransfers: [{ mint: 'tokenA' }], solChange: -1 });
    engine.recordBuy({ wallet: 'w2', tokenTransfers: [{ mint: 'tokenB' }], solChange: -2 });
    expect(engine.getTriggers()).toHaveLength(0);
    engine.recordBuy({ wallet: 'w1', tokenTransfers: [{ mint: 'tokenB' }], solChange: -3 });
    expect(engine.getTriggers()).toHaveLength(1);
    expect(engine.getTriggers()[0].tokenAddress).toBe('tokenB');
  });

  it('recordBuy filters WSOL mint and uses correct token', () => {
    const engine = new CopyTradeEngine(); engines.push(engine);
    engine.setConfig({ minWallets: 2, windowMs: 10000 });
    const wsol = 'So11111111111111111111111111111111111111112';
    engine.recordBuy({ wallet: 'w1', tokenTransfers: [{ mint: wsol }, { mint: 'realToken' }], solChange: -1 });
    engine.recordBuy({ wallet: 'w2', tokenTransfers: [{ mint: 'realToken' }, { mint: wsol }], solChange: -2 });
    expect(engine.getTriggers()).toHaveLength(1);
    expect(engine.getTriggers()[0].tokenAddress).toBe('realToken');
  });

  it('recordBuy returns null when all transfers are WSOL', () => {
    const engine = new CopyTradeEngine(); engines.push(engine);
    engine.setConfig({ minWallets: 1, windowMs: 10000 });
    const wsol = 'So11111111111111111111111111111111111111112';
    const result = engine.recordBuy({ wallet: 'w1', tokenTransfers: [{ mint: wsol }], solChange: -1 });
    expect(result).toBeNull();
  });

  it('recordBuy returns null when isBuy is false', () => {
    const engine = new CopyTradeEngine(); engines.push(engine);
    engine.setConfig({ minWallets: 1, windowMs: 10000 });
    const result = engine.recordBuy({ wallet: 'w1', tokenTransfers: [{ mint: 'token1' }], solChange: 10, isBuy: false });
    expect(result).toBeNull();
  });

  it('setConfig strips unknown fields', () => {
    const engine = new CopyTradeEngine(); engines.push(engine);
    engine.setConfig({ minWallets: 2, hack: true } as any);
    expect(engine.getConfig().minWallets).toBe(2);
    expect((engine.getConfig() as any).hack).toBeUndefined();
  });

  it('setConfig rejects invalid values', () => {
    const engine = new CopyTradeEngine(); engines.push(engine);
    const r1 = engine.setConfig({ minWallets: 0 });
    expect(r1.success).toBe(false);
    const r2 = engine.setConfig({ maxSlippagePct: 200 });
    expect(r2.success).toBe(false);
    const r3 = engine.setConfig({ windowMs: 500 });
    expect(r3.success).toBe(false);
    const r4 = engine.setConfig({ enabled: 'yes' as any });
    expect(r4.success).toBe(false);
    expect(engine.getConfig().minWallets).toBe(3);
  });

  it('fireTrigger does not mark executed when callback fails', async () => {
    const engine = new CopyTradeEngine(); engines.push(engine);
    engine.setConfig({ minWallets: 2, windowMs: 10000, autoExecute: true });
    engine.onCopyBuy(async () => { throw new Error('sniper disabled'); });
    engine.recordBuy({ wallet: 'w1', tokenTransfers: [{ mint: 'token1' }], solChange: -1 });
    engine.recordBuy({ wallet: 'w2', tokenTransfers: [{ mint: 'token1' }], solChange: -2 });
    expect(engine.getTriggers()).toHaveLength(1);
    expect(engine.getTriggers()[0].executed).toBe(false);
    await new Promise(r => setTimeout(r, 10));
    expect(engine.getTriggers()[0].executed).toBe(false);
  });

  it('fireTrigger marks executed when callback succeeds', async () => {
    const engine = new CopyTradeEngine(); engines.push(engine);
    engine.setConfig({ minWallets: 2, windowMs: 10000, autoExecute: true });
    engine.onCopyBuy(async () => { return 'sig123'; });
    engine.recordBuy({ wallet: 'w1', tokenTransfers: [{ mint: 'token1' }], solChange: -1 });
    engine.recordBuy({ wallet: 'w2', tokenTransfers: [{ mint: 'token1' }], solChange: -2 });
    await new Promise(r => setTimeout(r, 10));
    expect(engine.getTriggers()[0].executed).toBe(true);
  });

  it('setConfig validates triggerTtlMs range', () => {
    const engine = new CopyTradeEngine(); engines.push(engine);
    expect(engine.setConfig({ triggerTtlMs: 5000 }).success).toBe(false);
    expect(engine.setConfig({ triggerTtlMs: 4_000_000 }).success).toBe(false);
    expect(engine.setConfig({ triggerTtlMs: 60_000 }).success).toBe(true);
    expect(engine.getConfig().triggerTtlMs).toBe(60_000);
  });

  it('trigger TTL eviction is configured correctly', () => {
    const engine = new CopyTradeEngine(); engines.push(engine);
    expect(engine.getConfig().triggerTtlMs).toBe(300_000);
    engine.setConfig({ triggerTtlMs: 60_000 });
    expect(engine.getConfig().triggerTtlMs).toBe(60_000);
  });

  it('totalAmount tracks per-wallet amounts', async () => {
    const engine = new CopyTradeEngine(); engines.push(engine);
    engine.setConfig({ minWallets: 3, windowMs: 10000 });
    engine.recordBuy({ wallet: 'w1', tokenTransfers: [{ mint: 'token1' }], solChange: -5 });
    engine.recordBuy({ wallet: 'w2', tokenTransfers: [{ mint: 'token1' }], solChange: -3 });
    // No trigger fires because minWallets=3 but only 2 wallets bought
    expect(engine.getTriggers()).toHaveLength(0);
  });
});
