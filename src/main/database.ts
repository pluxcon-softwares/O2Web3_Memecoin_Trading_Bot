import initSqlJs from 'sql.js';
import fs from 'fs';
import fsPromises from 'fs/promises';
import path from 'path';
import { deriveKey, generateSalt, encrypt as cryptoEncrypt, decrypt as cryptoDecrypt, hashVerificationToken, generateRecoveryPhrase, hashRecoveryPhrase } from './services/crypto';
import { logger, createContextLogger } from './logger';

function getDataDir(): string {
  return process.env.O2WEB3_DATA_DIR || path.join(process.cwd(), 'data');
}

let db: any; // sql.js Database — weak typing by design
let dbPath: string;
let dbDir: string;
let masterKey: Buffer | null = null;
let persistTimer: ReturnType<typeof setTimeout> | null = null;
let persistDirty = false;

function log(...args: any[]) {
  try { console.log('[DB]', ...args); } catch { /* console.log never throws */ }
}

export function getMasterKey(): Buffer | null {
  return masterKey;
}

export function isAuthenticated(): boolean {
  return masterKey !== null;
}

export async function initDatabase() {
  const SQL = await initSqlJs({
    locateFile: (file: string) => require.resolve('sql.js/dist/' + file),
  });
  dbDir = getDataDir();
  if (!fs.existsSync(dbDir)) fs.mkdirSync(dbDir, { recursive: true });
  dbPath = path.join(dbDir, 'o2web3.db');
  const tmpPath = dbPath + '.tmp';
  const bakPath = dbPath + '.bak';
  log('data dir:', dbDir);

  // Recover from interrupted write (.tmp exists but .db may be incomplete)
  if (fs.existsSync(tmpPath) && !fs.existsSync(dbPath)) {
    log('recovering from temp file');
    fs.renameSync(tmpPath, dbPath);
  }

  if (fs.existsSync(dbPath)) {
    log('loading existing db from', dbPath);
    const data = fs.readFileSync(dbPath);
    try {
      db = new SQL.Database(data);
      db.run('SELECT count(*) FROM sqlite_master'); // verify it's valid
    } catch {
      log('db file corrupted, attempting backup restore');
      if (fs.existsSync(bakPath) && fs.statSync(bakPath).size > 0) {
        fs.copyFileSync(bakPath, dbPath);
        const restored = fs.readFileSync(dbPath);
        db = new SQL.Database(restored);
      } else {
        log('no valid backup, creating fresh db');
        db = new SQL.Database();
      }
    }
    // Create a backup if none exists
    if (!fs.existsSync(bakPath)) {
      try { fs.copyFileSync(dbPath, bakPath); log('created initial backup'); } catch (e: unknown) { logger.error('Failed to create initial backup', { error: e instanceof Error ? e.message : String(e) }); }
    }
    } else {
      log('creating new db at', dbPath);
      db = new SQL.Database();
    }

  // Run integrity check on loaded database
  try {
    const integrity = db.exec('PRAGMA integrity_check');
    if (integrity?.[0]?.values?.[0]?.[0] !== 'ok') {
      log('integrity check failed, attempting backup restore');
      if (fs.existsSync(bakPath) && fs.statSync(bakPath).size > 0) {
        fs.copyFileSync(bakPath, dbPath);
        const restored = fs.readFileSync(dbPath);
        db = new SQL.Database(restored);
      }
    }
  } catch { /* safe to ignore */ }

  db.run(`CREATE TABLE IF NOT EXISTS config (key TEXT PRIMARY KEY, value TEXT)`);
  db.run(`CREATE TABLE IF NOT EXISTS wallets (id TEXT PRIMARY KEY, name TEXT, address TEXT, encrypted_private_key TEXT, chain TEXT, created INTEGER)`);
  db.run(`CREATE TABLE IF NOT EXISTS positions (id TEXT PRIMARY KEY, token_address TEXT, token_symbol TEXT, token_name TEXT, chain TEXT, entry_price REAL, amount REAL, amount_usd REAL, current_price REAL, pnl_percent REAL, pnl_usd REAL, status TEXT, type TEXT DEFAULT 'real', created INTEGER, updated INTEGER)`);
  db.run(`CREATE TABLE IF NOT EXISTS trade_history (id TEXT PRIMARY KEY, position_id TEXT, token_address TEXT, token_symbol TEXT, side TEXT, price REAL, amount REAL, amount_usd REAL, reason TEXT, timestamp INTEGER)`);
  db.run(`CREATE TABLE IF NOT EXISTS tracked_wallets (address TEXT PRIMARY KEY, label TEXT, chain TEXT, added INTEGER)`);
  db.run(`CREATE TABLE IF NOT EXISTS notification_history (id TEXT PRIMARY KEY, title TEXT, body TEXT, type TEXT, timestamp INTEGER)`);
  db.run(`CREATE TABLE IF NOT EXISTS api_keys (service TEXT PRIMARY KEY, value TEXT)`);
  db.run(`CREATE TABLE IF NOT EXISTS operation_queue (id TEXT PRIMARY KEY, type TEXT, payload TEXT, status TEXT DEFAULT 'pending', created INTEGER, updated INTEGER)`);
  db.run(`CREATE TABLE IF NOT EXISTS known_addresses (address TEXT PRIMARY KEY, first_seen INTEGER)`);
  db.run(`CREATE TABLE IF NOT EXISTS smart_wallets (address TEXT PRIMARY KEY, label TEXT, chain TEXT DEFAULT 'solana', score INTEGER DEFAULT 0, win_rate REAL DEFAULT 0, total_pnl REAL DEFAULT 0, total_trades INTEGER DEFAULT 0, tokens_held TEXT DEFAULT '[]', risk_level TEXT DEFAULT 'medium')`);

  runMigrations();

  await persist();
}

const MIGRATIONS: { version: number; sql: string[] }[] = [
  { version: 1, sql: ['ALTER TABLE positions ADD COLUMN wallet_id TEXT'] },
];

export function runMigrations() {
  const currentVersion = parseInt(configGet('schema_version') || '0', 10);
  const pending = MIGRATIONS.filter(m => m.version > currentVersion).sort((a, b) => a.version - b.version);
  for (const m of pending) {
    log(`running migration v${m.version}`);
    for (const sql of m.sql) {
      try { db.run(sql); } catch (e: unknown) { log(`migration v${m.version} failed: ${e instanceof Error ? e.message : String(e)}`); throw e; }
    }
    configSet('schema_version', String(m.version));
  }
}

let backupInterval: ReturnType<typeof setInterval> | null = null;

export function startAutoBackup(intervalMs = 300_000) {
  stopAutoBackup();
  backupInterval = setInterval(async () => {
    const bakPath = dbPath + '.bak';
    try {
      await fsPromises.copyFile(dbPath, `${bakPath}.${Date.now()}`);
      await rotateBackups(bakPath);
    } catch (e: unknown) { log('auto-backup failed', e instanceof Error ? e.message : String(e)); }
  }, intervalMs);
}

export function stopAutoBackup() {
  if (backupInterval) { clearInterval(backupInterval); backupInterval = null; }
}

function schedulePersist() {
  if (persistDirty) return;
  persistDirty = true;
  if (persistTimer) clearTimeout(persistTimer);
  persistTimer = setTimeout(() => {
    persistDirty = false;
    persist();
  }, 200);
}

// Auth: first-time setup or password verification
export function setupPassword(password: string): { success: boolean; recoveryPhrase?: string } {
  try {
    const salt = generateSalt();
    const key = deriveKey(password, salt);
    const token = hashVerificationToken(key);
    configSet('master_salt', salt.toString('hex'));
    configSet('master_verification', token);
    // Generate and store recovery phrase
    const phrase = generateRecoveryPhrase();
    const phraseHash = hashRecoveryPhrase(phrase);
    configSet('master_recovery_hash', phraseHash);
    masterKey = key;
    return { success: true, recoveryPhrase: phrase };
  } catch {
    return { success: false };
  }
}

export function verifyPassword(password: string): boolean {
  try {
    const saltHex = configGet('master_salt');
    if (!saltHex) return false;
    const salt = Buffer.from(saltHex, 'hex');
    const key = deriveKey(password, salt);
    const storedToken = configGet('master_verification');
    const computedToken = hashVerificationToken(key);
    if (storedToken !== computedToken) return false;
    masterKey = key;
    return true;
  } catch {
    return false;
  }
}

export function isPasswordSet(): boolean {
  return configGet('master_salt') !== null;
}

export function hasRecoveryPhrase(): boolean {
  return configGet('master_recovery_hash') !== null;
}

export function recoverWithPhrase(phrase: string): boolean {
  try {
    const storedHash = configGet('master_recovery_hash');
    if (!storedHash) return false;
    const computedHash = hashRecoveryPhrase(phrase);
    if (storedHash !== computedHash) return false;
    // Derive a new master key from the recovery phrase (same as password flow)
    const saltHex = configGet('master_salt');
    if (!saltHex) return false;
    // We need a new password - prompt user to set one
    return true;
  } catch {
    return false;
  }
}

export function resetWithRecovery(phrase: string, newPassword: string): boolean {
  try {
    const storedHash = configGet('master_recovery_hash');
    if (!storedHash) return false;
    const computedHash = hashRecoveryPhrase(phrase);
    if (storedHash !== computedHash) return false;
    // Valid recovery - generate new salt and key from new password
    const salt = generateSalt();
    const key = deriveKey(newPassword, salt);
    const token = hashVerificationToken(key);
    configSet('master_salt', salt.toString('hex'));
    configSet('master_verification', token);
    configSet('master_recovery_hash', storedHash); // keep same recovery phrase
    masterKey = key;
    return true;
  } catch {
    return false;
  }
}

export function lockVault() {
  masterKey = null;
}

// ── Session expiry ──────────────────────────────────
let lastActivity = Date.now();
let sessionTimeoutMs = 30 * 60 * 1000; // 30 min default

export function touchActivity() {
  lastActivity = Date.now();
}

export function getLastActivity(): number {
  return lastActivity;
}

export function getSessionTimeout(): number {
  return sessionTimeoutMs;
}

export function setSessionTimeout(ms: number): boolean {
  if (typeof ms !== 'number' || ms < 60_000 || ms > 24 * 60 * 60_000) return false;
  sessionTimeoutMs = ms;
  return true;
}

export function checkSessionExpiry(): boolean {
  if (!masterKey) return false;
  if (sessionTimeoutMs <= 0) return false;
  if (Date.now() - lastActivity > sessionTimeoutMs) {
    lockVault();
    return true;
  }
  return false;
}

const MAX_BACKUPS = 5;

let rotating = false;
async function rotateBackups(bakBase: string) {
  if (rotating) return;
  rotating = true;
  try {
    const dir = path.dirname(bakBase);
    const base = path.basename(bakBase);
    const existing = (await fsPromises.readdir(dir))
      .filter(f => f.startsWith(base + '.'))
      .sort();
    while (existing.length >= MAX_BACKUPS) {
      const oldest = existing.shift()!;
      try { await fsPromises.unlink(path.join(dir, oldest)); } catch { /* gone */ }
    }
  } catch { /* best-effort */ }
  finally { rotating = false; }
}

let persistQueue: Promise<void> = Promise.resolve();

async function persistInner() {
  if (!dbPath) return;
  const tmpPath = dbPath + '.tmp';
  const bakPath = dbPath + '.bak';
  try {
    const data = db.export();
    await fsPromises.writeFile(tmpPath, Buffer.from(data));
    await fsPromises.rename(tmpPath, dbPath);
    const tsBak = `${bakPath}.${Date.now()}`;
    try { await fsPromises.copyFile(dbPath, tsBak); } catch (e: unknown) { logger.warn('Backup copy failed', { error: e instanceof Error ? e.message : String(e) }); }
    await rotateBackups(bakPath);
  } catch (e) {
    log('persist failed', e);
    try {
      const stat = await fsPromises.stat(bakPath).catch(() => null);
      const dbStat = await fsPromises.stat(dbPath).catch(() => null);
      if (stat && stat.size > 0 && (!dbStat || dbStat.size === 0)) {
        log('restoring from backup');
        await fsPromises.copyFile(bakPath, dbPath);
      }
    } catch (e: unknown) { logger.error('Backup restore failed', { error: e instanceof Error ? e.message : String(e) }); }
  }
}

function persist() {
  persistQueue = persistQueue.then(() => persistInner()).catch((e: unknown) => { logger.error('Persist queue error', { error: e instanceof Error ? e.message : String(e) }); });
  return persistQueue;
}

function queryAll(sql: string, params?: any[]): any[] {
  const stmt = db.prepare(sql);
  if (params) stmt.bind(params);
  const rows: any[] = [];
  while (stmt.step()) {
    rows.push(stmt.getAsObject());
  }
  stmt.free();
  return rows;
}

function queryOne(sql: string, params?: any[]): any | null {
  const stmt = db.prepare(sql);
  if (params) stmt.bind(params);
  let row: any | null = null;
  if (stmt.step()) {
    row = stmt.getAsObject();
  }
  stmt.free();
  return row;
}

function runSql(sql: string, params?: any[]) {
  if (params) {
    db.run(sql, params);
  } else {
    db.run(sql);
  }
  schedulePersist();
}

export function persistNow(): Promise<void> {
  if (persistTimer) { clearTimeout(persistTimer); persistTimer = null; }
  persistDirty = false;
  return persist();
}

export function getConnection() {
  return db;
}

export function dbPing(): boolean {
  try {
    if (!db) return false;
    db.exec('SELECT 1');
    return true;
  } catch {
    return false;
  }
}

const SENSITIVE_CONFIG_PREFIXES = ['api_key:', 'api_keys', 'notification_config', 'alert_configs'];

function isSensitiveConfig(key: string): boolean {
  return SENSITIVE_CONFIG_PREFIXES.some(p => key.startsWith(p));
}

export function configGet(key: string): string | null {
  const row = queryOne('SELECT value FROM config WHERE key = ?', [key]);
  if (!row?.value) return null;
  if (isSensitiveConfig(key) && masterKey) {
    try { return cryptoDecrypt(row.value, masterKey); } catch { /* return raw if undecryptable */ }
  }
  return row.value;
}

export function configSet(key: string, value: string) {
  let stored = value;
  if (isSensitiveConfig(key) && masterKey) {
    stored = cryptoEncrypt(value, masterKey);
  }
  runSql('INSERT OR REPLACE INTO config (key, value) VALUES (?, ?)', [key, stored]);
  if (isSensitiveConfig(key)) persistNow();
}

export function getWallets() {
  const rows = queryAll('SELECT id, name, address, chain, created, encrypted_private_key FROM wallets');
  return rows.map((r) => ({ ...r, hasKey: !!r.encrypted_private_key, encrypted_private_key: undefined }));
}

const dbLog = createContextLogger('Database');

export function addWallet(wallet: { id: string; name: string; address: string; chain?: string; privateKey?: string; encryptedPrivateKey?: string }) {
  let encryptedKey = wallet.encryptedPrivateKey || null;
  if (wallet.privateKey) {
    if (masterKey) {
      try {
        encryptedKey = cryptoEncrypt(wallet.privateKey, masterKey);
    } catch (err: unknown) {
      dbLog.warn(`Failed to encrypt private key for wallet ${wallet.id?.slice(0, 8)}: ${err instanceof Error ? err.message : String(err)}`);
      }
    } else {
      dbLog.warn('Cannot encrypt private key: vault is locked. Unlock the app first.');
    }
  }
  runSql('INSERT INTO wallets (id, name, address, encrypted_private_key, chain, created) VALUES (?, ?, ?, ?, ?, ?)', [
    wallet.id, wallet.name, wallet.address, encryptedKey, wallet.chain || 'solana', Date.now()
  ]);
  persistNow();
  return { success: true };
}

export function deleteWallet(id: string) {
  runSql('DELETE FROM wallets WHERE id = ?', [id]);
  persistNow();
}

export function exportWallet(id: string, password: string): Record<string, unknown> | null {
  const row = queryOne('SELECT id, name, address, encrypted_private_key, chain, created FROM wallets WHERE id = ?', [id]);
  if (!row) return null;
  if (!row.encrypted_private_key) return row;
  // Verify password before decrypting
  if (!password) {
    row.decryptError = 'Password is required to export private key';
    return row;
  }
  const saltHex = configGet('master_salt');
  if (!saltHex) { row.decryptError = 'Vault not initialized'; return row; }
  const salt = Buffer.from(saltHex, 'hex');
  const derivedKey = deriveKey(password, salt);
  const storedToken = configGet('master_verification');
  const computedToken = hashVerificationToken(derivedKey);
  if (storedToken !== computedToken) {
    row.decryptError = 'Incorrect password';
    return row;
  }
  try {
    row.privateKey = cryptoDecrypt(row.encrypted_private_key, derivedKey);
    delete row.encrypted_private_key;
  } catch {
    row.decryptError = 'Failed to decrypt. Corrupted data.';
  }
  return row;
}

export function exportWalletUnlocked(id: string): Record<string, unknown> | null {
  const row = queryOne('SELECT id, name, address, encrypted_private_key, chain, created FROM wallets WHERE id = ?', [id]);
  if (!row) return null;
  if (!row.encrypted_private_key) return row;
  if (!masterKey) { row.decryptError = 'Vault is locked'; return row; }
  try {
    row.privateKey = cryptoDecrypt(row.encrypted_private_key, masterKey);
    delete row.encrypted_private_key;
  } catch {
    row.decryptError = 'Failed to decrypt. Corrupted data.';
  }
  return row;
}

export function getPositions(status?: string) {
  if (status) {
    return queryAll('SELECT * FROM positions WHERE status = ? ORDER BY created DESC', [status]);
  }
  return queryAll('SELECT * FROM positions ORDER BY created DESC');
}

export function getTradeHistory(limit = 100) {
  return queryAll('SELECT * FROM trade_history ORDER BY timestamp DESC LIMIT ?', [limit]);
}

export function addTradeHistory(entry: { id: string; position_id: string; token_address: string; token_symbol: string; side: string; price: number; amount: number; amount_usd: number; reason: string }) {
  runSql('INSERT INTO trade_history (id, position_id, token_address, token_symbol, side, price, amount, amount_usd, reason, timestamp) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', [
    entry.id, entry.position_id, entry.token_address, entry.token_symbol,
    entry.side, entry.price, entry.amount, entry.amount_usd, entry.reason, Date.now(),
  ]);
}

export function getTrackedWallets() {
  return queryAll('SELECT * FROM tracked_wallets');
}

export function addTrackedWallet(address: string, label: string, chain: string) {
  runSql('INSERT OR REPLACE INTO tracked_wallets (address, label, chain, added) VALUES (?, ?, ?, ?)', [address, label, chain, Date.now()]);
}

export function removeTrackedWallet(address: string) {
  runSql('DELETE FROM tracked_wallets WHERE address = ?', [address]);
}

export function addPosition(pos: { id: string; token_address: string; token_symbol: string; token_name: string; chain: string; entry_price: number; amount: number; amount_usd: number; current_price: number; pnl_percent: number; pnl_usd: number; status: string; type: string; created: number; wallet_id?: string }) {
  runSql('INSERT OR REPLACE INTO positions (id, token_address, token_symbol, token_name, chain, entry_price, amount, amount_usd, current_price, pnl_percent, pnl_usd, status, type, created, updated, wallet_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', [
    pos.id, pos.token_address, pos.token_symbol, pos.token_name, pos.chain,
    pos.entry_price, pos.amount, pos.amount_usd, pos.current_price,
    pos.pnl_percent, pos.pnl_usd, pos.status, pos.type, pos.created, Date.now(), pos.wallet_id || null,
  ]);
}

export function updatePosition(id: string, updates: { current_price?: number; pnl_percent?: number; pnl_usd?: number; status?: string; amount?: number; amount_usd?: number }) {
  const fields: string[] = [];
  const vals: (string | number)[] = [];
  if (updates.current_price !== undefined) { fields.push('current_price = ?'); vals.push(updates.current_price); }
  if (updates.pnl_percent !== undefined) { fields.push('pnl_percent = ?'); vals.push(updates.pnl_percent); }
  if (updates.pnl_usd !== undefined) { fields.push('pnl_usd = ?'); vals.push(updates.pnl_usd); }
  if (updates.status !== undefined) { fields.push('status = ?'); vals.push(updates.status); }
  if (updates.amount !== undefined) { fields.push('amount = ?'); vals.push(updates.amount); }
  if (updates.amount_usd !== undefined) { fields.push('amount_usd = ?'); vals.push(updates.amount_usd); }
  if (fields.length === 0) return;
  fields.push('updated = ?');
  vals.push(Date.now(), id);
  runSql(`UPDATE positions SET ${fields.join(', ')} WHERE id = ?`, vals);
}

export function deletePosition(id: string) {
  runSql('DELETE FROM positions WHERE id = ?', [id]);
}

export function getNotificationHistory() {
  return queryAll('SELECT * FROM notification_history ORDER BY timestamp DESC LIMIT 50');
}

// ── operation queue (crash recovery) ────────────────────────────────
export interface QueuedOperation {
  id: string;
  type: 'buy' | 'sell';
  payload: string;
  status: 'pending' | 'in_progress' | 'completed' | 'failed';
  created: number;
  updated: number;
}

export function enqueueOperation(type: 'buy' | 'sell', payload: string): string {
  const id = `op_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  runSql('INSERT INTO operation_queue (id, type, payload, status, created, updated) VALUES (?, ?, ?, ?, ?, ?)',
    [id, type, payload, 'pending', Date.now(), Date.now()]);
  log('enqueued operation', id, type);
  return id;
}

export function dequeueOperation(id: string) {
  runSql("UPDATE operation_queue SET status = 'in_progress', updated = ? WHERE id = ?", [Date.now(), id]);
}

export function completeOperation(id: string, status: 'completed' | 'failed') {
  runSql('UPDATE operation_queue SET status = ?, updated = ? WHERE id = ?', [status, Date.now(), id]);
}

export function getPendingOperations(): QueuedOperation[] {
  return queryAll("SELECT * FROM operation_queue WHERE status IN ('pending', 'in_progress') ORDER BY created ASC");
}

export function failStaleOperations(timeoutMs = 300_000) {
  runSql("UPDATE operation_queue SET status = 'failed', updated = ? WHERE status = 'in_progress' AND updated < ?", [Date.now(), Date.now() - timeoutMs]);
}

// ── known addresses (duplicate prevention across restarts) ──────────
export function addKnownAddress(address: string) {
  runSql('INSERT OR IGNORE INTO known_addresses (address, first_seen) VALUES (?, ?)', [address, Date.now()]);
}

export function getKnownAddresses(): string[] {
  return queryAll('SELECT address FROM known_addresses').map((r) => r.address as string);
}

// ── smart wallets ─────────────────────────────────
export interface SmartWalletRow {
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

export function getSmartWallets(): SmartWalletRow[] {
  const rows = queryAll('SELECT * FROM smart_wallets');
  return rows.map((r) => ({
    address: r.address,
    label: r.label,
    chain: r.chain || 'solana',
    score: r.score || 0,
    winRate: r.win_rate || 0,
    totalPnl: r.total_pnl || 0,
    totalTrades: r.total_trades || 0,
    tokensHeld: (() => { try { return JSON.parse(r.tokens_held || '[]'); } catch { return []; } })(),
    riskLevel: r.risk_level || 'medium',
  }));
}

export function addSmartWallet(w: SmartWalletRow) {
  runSql('INSERT OR REPLACE INTO smart_wallets (address, label, chain, score, win_rate, total_pnl, total_trades, tokens_held, risk_level) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)', [
    w.address, w.label, w.chain || 'solana', w.score || 0, w.winRate || 0, w.totalPnl || 0, w.totalTrades || 0, JSON.stringify(w.tokensHeld || []), w.riskLevel || 'medium',
  ]);
  persistNow();
}

export function deleteSmartWallet(address: string) {
  runSql('DELETE FROM smart_wallets WHERE address = ?', [address]);
  persistNow();
}

function genSeedAddress(label: string): string {
  try {
    const crypto = require('crypto');
    const bs58 = require('bs58');
    const hash = crypto.createHash('sha256').update(`smart-wallet-${label}`).digest();
    return bs58.encode(Buffer.from(hash));
  } catch { return `seed_${label.replace(/\s+/g, '_').toLowerCase()}`; }
}

export function seedDefaultSmartWallets() {
  const existing = getSmartWallets();
  if (existing.length > 0) return;
  const defaults: SmartWalletRow[] = [
    { address: genSeedAddress('SOL Swing Trader'), label: 'SOL Swing Trader', chain: 'solana', score: 92, winRate: 78, totalPnl: 4200, totalTrades: 145, tokensHeld: ['SOL', 'BONK'], riskLevel: 'low' },
    { address: genSeedAddress('Meme Early Buyer'), label: 'Meme Early Buyer', chain: 'solana', score: 87, winRate: 71, totalPnl: 3100, totalTrades: 98, tokensHeld: ['WIF', 'MYRO', 'SAMO'], riskLevel: 'medium' },
    { address: genSeedAddress('DeFi Yield Farmer'), label: 'DeFi Yield Farmer', chain: 'solana', score: 85, winRate: 65, totalPnl: 5600, totalTrades: 212, tokensHeld: ['RAY', 'ORCA', 'JUP'], riskLevel: 'low' },
    { address: genSeedAddress('New Token Hunter'), label: 'New Token Hunter', chain: 'solana', score: 78, winRate: 58, totalPnl: 1800, totalTrades: 320, tokensHeld: ['NEW', 'FRESH', 'MOON'], riskLevel: 'high' },
    { address: genSeedAddress('Blue Chip Holder'), label: 'Blue Chip Holder', chain: 'solana', score: 95, winRate: 82, totalPnl: 8900, totalTrades: 67, tokensHeld: ['SOL', 'USDC', 'PYTH'], riskLevel: 'low' },
    { address: genSeedAddress('Arbitrage Bot'), label: 'Arbitrage Bot', chain: 'solana', score: 90, winRate: 85, totalPnl: 12000, totalTrades: 450, tokensHeld: ['SOL', 'USDC'], riskLevel: 'low' },
    { address: genSeedAddress('NFT Flipper'), label: 'NFT Flipper', chain: 'solana', score: 72, winRate: 55, totalPnl: 2500, totalTrades: 180, tokensHeld: ['BONK', 'WIF'], riskLevel: 'high' },
    { address: genSeedAddress('Liquidity Provider'), label: 'Liquidity Provider', chain: 'solana', score: 81, winRate: 68, totalPnl: 4100, totalTrades: 95, tokensHeld: ['RAY', 'ORCA', 'SOL'], riskLevel: 'low' },
  ];
  for (const w of defaults) {
    addSmartWallet(w);
  }
}
