import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockFs = vi.hoisted(() => ({
  existsSync: vi.fn(() => false),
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

import {
  initDatabase, setupPassword, verifyPassword, isPasswordSet,
  isAuthenticated, lockVault, hasRecoveryPhrase, resetWithRecovery,
  configGet, configSet, getWallets, addWallet, deleteWallet, exportWallet, exportWalletUnlocked,
  getPositions, addPosition, updatePosition, deletePosition,
  getTradeHistory, getTrackedWallets, addTrackedWallet, removeTrackedWallet,
  enqueueOperation, dequeueOperation, completeOperation,
  getPendingOperations, failStaleOperations,
  addKnownAddress, getKnownAddresses, getMasterKey,
} from '../database';

beforeEach(async () => {
  vi.clearAllMocks();
  await initDatabase();
});

describe('initDatabase / config', () => {
  it('creates database with all tables', async () => {
    expect(configGet('anything')).toBeNull();
  });

  it('configSet stores strings, configGet retrieves them', () => {
    configSet('test_key', 'test_value');
    expect(configGet('test_key')).toBe('test_value');
  });

  it('configSet overwrites existing keys', () => {
    configSet('key', 'v1');
    configSet('key', 'v2');
    expect(configGet('key')).toBe('v2');
  });

  it('configGet returns null for missing keys', () => {
    expect(configGet('nonexistent')).toBeNull();
  });
});

describe('authentication', () => {
  it('isPasswordSet returns false before setup', () => {
    expect(isPasswordSet()).toBe(false);
  });

  it('setupPassword returns success and recovery phrase', () => {
    const result = setupPassword('strong-password');
    expect(result.success).toBe(true);
    expect(result.recoveryPhrase).toBeDefined();
    expect(typeof result.recoveryPhrase).toBe('string');
    expect(result.recoveryPhrase!.split(' ').length).toBeGreaterThanOrEqual(12);
  });

  it('isPasswordSet returns true after setup', () => {
    setupPassword('strong-password');
    expect(isPasswordSet()).toBe(true);
  });

  it('verifyPassword succeeds with correct password', () => {
    setupPassword('strong-password');
    expect(isAuthenticated()).toBe(true);
    lockVault();
    expect(isAuthenticated()).toBe(false);
    const ok = verifyPassword('strong-password');
    expect(ok).toBe(true);
    expect(isAuthenticated()).toBe(true);
  });

  it('verifyPassword fails with wrong password', () => {
    setupPassword('strong-password');
    lockVault();
    const ok = verifyPassword('wrong-password');
    expect(ok).toBe(false);
    expect(isAuthenticated()).toBe(false);
  });

  it('lockVault clears authentication', () => {
    setupPassword('pwd');
    expect(isAuthenticated()).toBe(true);
    lockVault();
    expect(isAuthenticated()).toBe(false);
    expect(getMasterKey()).toBeNull();
  });

  it('hasRecoveryPhrase returns true after setup', () => {
    expect(hasRecoveryPhrase()).toBe(false);
    setupPassword('pwd');
    expect(hasRecoveryPhrase()).toBe(true);
  });

  it('resetWithRecovery restores access with correct phrase', () => {
    const { recoveryPhrase } = setupPassword('old-password');
    lockVault();
    const ok = resetWithRecovery(recoveryPhrase!, 'new-password');
    expect(ok).toBe(true);
    expect(isAuthenticated()).toBe(true);
    lockVault();
    expect(verifyPassword('new-password')).toBe(true);
  });

  it('resetWithRecovery fails with wrong phrase', () => {
    setupPassword('old-password');
    lockVault();
    const ok = resetWithRecovery('wrong phrase twelve words here', 'new-password');
    expect(ok).toBe(false);
    expect(isAuthenticated()).toBe(false);
  });
});

describe('wallets', () => {
  const testWallet = { id: 'w1', name: 'Test Wallet', address: 'abc123def456', chain: 'solana' };

  beforeEach(() => {
    setupPassword('test-password');
  });

  it('getWallets returns empty list initially', () => {
    const wallets = getWallets();
    expect(wallets).toEqual([]);
  });

  it('addWallet inserts a wallet', () => {
    const result = addWallet(testWallet);
    expect(result.success).toBe(true);
    const wallets = getWallets();
    expect(wallets).toHaveLength(1);
    expect(wallets[0].name).toBe('Test Wallet');
    expect(wallets[0].address).toBe('abc123def456');
    expect(wallets[0].hasKey).toBe(false);
  });

  it('addWallet with privateKey encrypts it when vault is unlocked', () => {
    const wallet = { ...testWallet, id: 'w2', privateKey: 'my-private-key' };
    const result = addWallet(wallet);
    expect(result.success).toBe(true);
    const wallets = getWallets();
    expect(wallets[0].hasKey).toBe(true);
  });

  it('addWallet encrypts private key even with different key name', () => {
    const wallet = { ...testWallet, id: 'w3', encryptedPrivateKey: 'pre-encrypted' };
    addWallet(wallet);
    const wallets = getWallets();
    expect(wallets[0].hasKey).toBe(true);
  });

  it('deleteWallet removes a wallet', () => {
    addWallet(testWallet);
    expect(getWallets()).toHaveLength(1);
    deleteWallet('w1');
    expect(getWallets()).toHaveLength(0);
  });

  it('exportWallet returns wallet with decrypted private key', () => {
    const wallet = { ...testWallet, id: 'w2', privateKey: 'my-private-key' };
    addWallet(wallet);
    const exported = exportWallet('w2', 'test-password');
    expect(exported).not.toBeNull();
    expect(exported!.name).toBe('Test Wallet');
    expect(exported!.privateKey).toBeDefined();
  });

  it('exportWallet returns null for non-existent wallet', () => {
    expect(exportWallet('nonexistent', 'pwd')).toBeNull();
  });

  it('exportWalletUnlocked decrypts with in-memory master key', () => {
    const wallet = { ...testWallet, id: 'w-ul', privateKey: 'ul-private-key' };
    addWallet(wallet);
    const exported = exportWalletUnlocked('w-ul');
    expect(exported).not.toBeNull();
    expect(exported!.privateKey).toBeDefined();
    expect(typeof exported!.privateKey).toBe('string');
  });

  it('exportWalletUnlocked returns null for non-existent wallet', () => {
    expect(exportWalletUnlocked('nonexistent')).toBeNull();
  });

  it('getWallets does not expose encrypted_private_key', () => {
    const wallet = { ...testWallet, id: 'w4', privateKey: 'secret-key' };
    addWallet(wallet);
    const wallets = getWallets();
    expect((wallets[0] as any).encrypted_private_key).toBeUndefined();
  });
});

describe('positions', () => {
  const testPos = {
    id: 'pos1',
    token_address: 'So11111111111111111111111111111111111111112',
    token_symbol: 'SOL',
    token_name: 'Solana',
    chain: 'solana',
    entry_price: 140,
    amount: 1.5,
    amount_usd: 210,
    current_price: 150,
    pnl_percent: 7.14,
    pnl_usd: 10.5,
    status: 'open',
    type: 'real' as const,
    created: Date.now(),
  };

  it('getPositions returns empty initially', () => {
    expect(getPositions()).toEqual([]);
  });

  it('getPositions filters by status', () => {
    const closedPos = { ...testPos, id: 'pos2', status: 'closed' };
    addPosition(testPos);
    addPosition(closedPos);
    expect(getPositions('open')).toHaveLength(1);
    expect(getPositions('closed')).toHaveLength(1);
    expect(getPositions()).toHaveLength(2);
  });

  it('addPosition inserts a position', () => {
    addPosition(testPos);
    const positions = getPositions();
    expect(positions).toHaveLength(1);
    expect(positions[0].token_symbol).toBe('SOL');
    expect(positions[0].entry_price).toBe(140);
  });

  it('updatePosition partial updates', () => {
    addPosition(testPos);
    updatePosition('pos1', { current_price: 160, pnl_percent: 14.28, pnl_usd: 30 });
    const positions = getPositions();
    expect(positions[0].current_price).toBe(160);
    expect(positions[0].pnl_percent).toBe(14.28);
  });

  it('updatePosition changes status', () => {
    addPosition(testPos);
    updatePosition('pos1', { status: 'closed' });
    expect(getPositions('open')).toHaveLength(0);
    expect(getPositions('closed')).toHaveLength(1);
  });

  it('deletePosition removes a position', () => {
    addPosition(testPos);
    expect(getPositions()).toHaveLength(1);
    deletePosition('pos1');
    expect(getPositions()).toHaveLength(0);
  });

  it('getTradeHistory returns empty by default (separate from positions)', () => {
    const t1 = { ...testPos, id: 'pos1' };
    const t2 = { ...testPos, id: 'pos2' };
    addPosition(t1);
    addPosition(t2);
    const history = getTradeHistory(10);
    expect(history).toEqual([]);
  });
});

describe('tracked wallets', () => {
  it('getTrackedWallets returns empty initially', () => {
    expect(getTrackedWallets()).toEqual([]);
  });

  it('addTrackedWallet inserts a wallet', () => {
    addTrackedWallet('addr1', 'Trader A', 'solana');
    const tracked = getTrackedWallets();
    expect(tracked).toHaveLength(1);
    expect(tracked[0].label).toBe('Trader A');
  });

  it('addTrackedWallet replaces existing (upsert)', () => {
    addTrackedWallet('addr1', 'Old Label', 'solana');
    addTrackedWallet('addr1', 'New Label', 'solana');
    const tracked = getTrackedWallets();
    expect(tracked).toHaveLength(1);
    expect(tracked[0].label).toBe('New Label');
  });

  it('removeTrackedWallet removes a wallet', () => {
    addTrackedWallet('addr1', 'A', 'solana');
    addTrackedWallet('addr2', 'B', 'solana');
    removeTrackedWallet('addr1');
    expect(getTrackedWallets()).toHaveLength(1);
    expect(getTrackedWallets()[0].address).toBe('addr2');
  });
});

describe('operation queue', () => {
  it('enqueueOperation creates a pending operation', () => {
    const id = enqueueOperation('buy', '{"token":"SOL"}');
    expect(id).toBeDefined();
    expect(id.startsWith('op_')).toBe(true);
  });

  it('getPendingOperations returns pending ops', () => {
    const id = enqueueOperation('sell', '{"position":"pos1"}');
    const pending = getPendingOperations();
    expect(pending).toHaveLength(1);
    expect(pending[0].type).toBe('sell');
    expect(pending[0].status).toBe('pending');
  });

  it('dequeueOperation marks as in_progress', () => {
    const id = enqueueOperation('buy', '{}');
    dequeueOperation(id);
    const pending = getPendingOperations();
    expect(pending).toHaveLength(1);
    expect(pending[0].status).toBe('in_progress');
  });

  it('completeOperation marks as completed', () => {
    const id = enqueueOperation('buy', '{}');
    dequeueOperation(id);
    completeOperation(id, 'completed');
    expect(getPendingOperations()).toHaveLength(0);
  });

  it('completeOperation marks as failed', () => {
    const id = enqueueOperation('buy', '{}');
    dequeueOperation(id);
    completeOperation(id, 'failed');
    expect(getPendingOperations()).toHaveLength(0);
  });

  it('failStaleOperations marks old in_progress as failed', async () => {
    const id = enqueueOperation('buy', '{}');
    dequeueOperation(id);
    await new Promise(r => setTimeout(r, 10));
    failStaleOperations(0); // timeout of 0ms — any in_progress is stale
    expect(getPendingOperations()).toHaveLength(0);
  });
});

describe('known addresses', () => {
  it('getKnownAddresses returns empty initially', () => {
    expect(getKnownAddresses()).toEqual([]);
  });

  it('addKnownAddress inserts a new address', () => {
    addKnownAddress('addr1');
    expect(getKnownAddresses()).toEqual(['addr1']);
  });

  it('addKnownAddress ignores duplicates', () => {
    addKnownAddress('addr1');
    addKnownAddress('addr1');
    expect(getKnownAddresses()).toEqual(['addr1']);
  });

  it('addKnownAddress inserts multiple unique addresses', () => {
    addKnownAddress('addr1');
    addKnownAddress('addr2');
    addKnownAddress('addr3');
    expect(getKnownAddresses()).toHaveLength(3);
  });
});
