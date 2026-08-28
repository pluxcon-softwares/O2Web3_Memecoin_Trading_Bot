import { Request, Response } from 'express';
import { isAuthenticated, touchActivity, checkSessionExpiry } from '../../main/database';
import { logger } from '../../main/logger';
import { broadcast } from '../ws';

export const NOTIFICATIONS_KEY = 'notification_config';

export const ALLOWED_CONFIG_KEYS = new Set([
  'solana_rpcs', 'solana_jito_url', 'sniper_config', 'copy_config', 'mev_config',
  'notification_config', 'alert_configs', 'paper_state', 'deploy:step',
  'risk.take_profit_pct', 'risk.stop_loss_pct', 'risk.trailing_stop_pct', 'risk.position_size_sol',
]);

// ── input validation helpers ──────────────────────────
export function requireFields(body: Record<string, unknown>, fields: string[]): string | null {
  for (const f of fields) {
    if (body?.[f] === undefined || body?.[f] === null || (typeof body[f] === 'string' && body[f].trim() === ''))
      return `${f} is required`;
  }
  return null;
}
export function validate(body: Record<string, unknown>, rules: Record<string, { type: string; required?: boolean; min?: number; max?: number; pattern?: RegExp }>): string | null {
  for (const [field, rule] of Object.entries(rules)) {
    const val = body?.[field];
    if (rule.required && (val === undefined || val === null || (typeof val === 'string' && val.trim() === ''))) {
      return `${field} is required`;
    }
    if (val === undefined || val === null) continue;
    if (rule.type === 'string' && typeof val !== 'string') return `${field} must be a string`;
    if (rule.type === 'number' && (typeof val !== 'number' || !isFinite(val))) return `${field} must be a number`;
    if (rule.type === 'boolean' && typeof val !== 'boolean') return `${field} must be a boolean`;
    if (rule.type === 'string') {
      if (rule.min !== undefined && (val as string).length < rule.min) return `${field} must be at least ${rule.min} characters`;
      if (rule.max !== undefined && (val as string).length > rule.max) return `${field} must be at most ${rule.max} characters`;
      if (rule.pattern && !rule.pattern.test(val as string)) return `${field} is invalid`;
    }
    if (rule.type === 'number') {
      const num = val as number;
      if (rule.min !== undefined && num < rule.min) return `${field} must be at least ${rule.min}`;
      if (rule.max !== undefined && num > rule.max) return `${field} must be at most ${rule.max}`;
    }
  }
  return null;
}

export function assertStr(v: unknown, min = 1, max = 4096): boolean {
  return typeof v === 'string' && v.length >= min && v.length <= max;
}
export function assertPosNum(v: unknown, max = 1e15): boolean {
  return typeof v === 'number' && isFinite(v) && v > 0 && v <= max;
}
export function assertBool(v: unknown): boolean {
  return v === true || v === false;
}
export function assertUrl(v: string): boolean {
  try { const u = new URL(v); return u.protocol === 'https:' || u.protocol === 'http:'; } catch { return false; }
}

// ── SSRF protection ────────────────────────────────
export function isBlockedIP(ip: string): boolean {
  if (/^127\.\d+\.\d+\.\d+$/.test(ip)) return true;
  if (/^10\.\d+\.\d+\.\d+$/.test(ip)) return true;
  if (/^172\.(1[6-9]|2\d|3[01])\.\d+\.\d+$/.test(ip)) return true;
  if (/^192\.168\.\d+\.\d+$/.test(ip)) return true;
  if (/^169\.254\.\d+\.\d+$/.test(ip)) return true;
  if (/^0\.0\.0\.0$/.test(ip)) return true;
  if (ip === '::1' || ip === '0:0:0:0:0:0:0:1' || ip === '[::1]') return true;
  if (ip === '::' || ip === '0:0:0:0:0:0:0:0') return true;
  if (/^fe80:/i.test(ip)) return true;
  if (/^fc00:/i.test(ip) || /^fd00:/i.test(ip)) return true;
  return false;
}

export async function isBlockedHost(hostname: string): Promise<boolean> {
  const blockedNames = ['localhost', 'host.docker.internal', 'metadata.google.internal'];
  if (blockedNames.includes(hostname.toLowerCase())) return true;
  try {
    const dns = await import('dns');
    const { address } = await dns.promises.lookup(hostname, 4);
    return isBlockedIP(address);
  } catch {
    if (/^127\.\d+/.test(hostname)) return true;
    if (/^10\./.test(hostname)) return true;
    if (/^192\.168\./.test(hostname)) return true;
    if (/^169\.254\./.test(hostname)) return true;
    if (/^0\./.test(hostname)) return true;
    return false;
  }
}

// ── rate limiting ──────────────────────────────────
export class RateLimitStore {
  private map = new Map<string, { count: number; resetAt: number }>();
  private queue: Array<() => void> = [];
  private locked = false;
  private async acquire(): Promise<void> {
    if (!this.locked) { this.locked = true; return; }
    return new Promise<void>(resolve => this.queue.push(resolve));
  }
  private release(): void {
    const next = this.queue.shift();
    if (next) { next(); } else { this.locked = false; }
  }
  async check(ip: string, limit: number, windowMs: number): Promise<boolean> {
    await this.acquire();
    try {
      const now = Date.now();
      let entry = this.map.get(ip);
      if (!entry || now > entry.resetAt) {
        entry = { count: 0, resetAt: now + windowMs };
        this.map.set(ip, entry);
      }
      entry.count++;
      return entry.count <= limit;
    } finally { this.release(); }
  }
  clean(now: number): void {
    for (const [ip, entry] of this.map) {
      if (now > entry.resetAt) this.map.delete(ip);
    }
  }
  reset(): void {
    this.map.clear();
  }
}

export const rateLimitStore = new RateLimitStore();
export const RATE_LIMIT = 100;
export const RATE_WINDOW_MS = 60_000;

export const authRateLimitStore = new RateLimitStore();
export const AUTH_RATE_LIMIT = 10;
export const AUTH_RATE_WINDOW_MS = 60_000;

export const swapRateLimitStore = new RateLimitStore();
export const SWAP_RATE_LIMIT = 5;
export const SWAP_RATE_WINDOW_MS = 60_000;

export function requireAuth(req: Request, res: Response, next: () => void) {
  // Static asset / SPA shell requests don't require auth — the client-side
  // login gate and authenticated API routes enforce the vault lock.
  if (!req.path.startsWith('/api/')) {
    next();
    return;
  }
  if (!isAuthenticated()) {
    res.status(401).json({ error: 'Not authenticated' });
    return;
  }
  if (checkSessionExpiry()) {
    broadcast('session:locked', {});
    res.status(401).json({ error: 'Session expired' });
    return;
  }
  touchActivity();
  next();
}

export async function rateLimit(req: Request, res: Response, next: () => void) {
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  const allowed = await rateLimitStore.check(ip, RATE_LIMIT, RATE_WINDOW_MS);
  if (!allowed) {
    res.status(429).json({ error: 'Rate limit exceeded, try again in 60s' });
    return;
  }
  next();
}
export async function authRateLimit(req: Request, res: Response, next: () => void) {
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  const allowed = await authRateLimitStore.check(ip, AUTH_RATE_LIMIT, AUTH_RATE_WINDOW_MS);
  if (!allowed) {
    res.status(429).json({ success: false, error: 'Too many auth attempts, try again in 60s' });
    return;
  }
  next();
}

// ── error helper ───────────────────────────────────
export function sendError(res: Response, status: number, error: string, log?: { error: unknown; context?: string }) {
  if (log) {
    const ctx = log.context || '';
    if (log.error instanceof Error) logger.error(`${ctx} ${log.error.message}`, log.error);
    else logger.error(`${ctx} ${String(log.error)}`);
  }
  res.status(status).json({ success: false, error });
}
