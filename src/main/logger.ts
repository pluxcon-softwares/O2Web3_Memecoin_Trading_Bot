import fs from 'fs';
import fsPromises from 'fs/promises';
import path from 'path';

let requestIdCounter = 0;
export function generateRequestId(): string {
  requestIdCounter++;
  return `${Date.now().toString(36)}-${requestIdCounter.toString(36)}`;
}

function getLogDir(): string {
  return process.env.O2WEB3_DATA_DIR || path.join(process.cwd(), 'data');
}

async function ensureLogDir(): Promise<void> {
  const dir = path.join(getLogDir(), 'logs');
  await fsPromises.mkdir(dir, { recursive: true });
}

const MAX_LOG_BYTES = 10 * 1024 * 1024;
const ROTATION_COUNT = 5;

async function rotateLog(logFile: string): Promise<void> {
  try {
    let size = 0;
    try { size = (await fsPromises.stat(logFile)).size; } catch { return; }
    if (size <= MAX_LOG_BYTES) return;
    for (let i = ROTATION_COUNT; i > 0; i--) {
      const old = `${logFile}.${i - 1}`;
      const newName = `${logFile}.${i}`;
      try { await fsPromises.rename(old, newName); } catch { /* file doesn't exist */ }
    }
    await fsPromises.rename(logFile, `${logFile}.1`);
  } catch { /* silent */ }
}

async function writeToFile(level: string, msg: string, meta?: Record<string, unknown>): Promise<void> {
  try {
    await ensureLogDir();
    const logFile = path.join(getLogDir(), 'logs', 'o2web3.log');
    await rotateLog(logFile);
    const entry = JSON.stringify({
      ts: new Date().toISOString(),
      level,
      msg,
      ...(meta && Object.keys(meta).length ? { meta } : {}),
    });
    await fsPromises.appendFile(logFile, entry + '\n');
  } catch { /* silent */ }
}

const logFn = (level: string) => (msg: string, ...args: any[]) => {
  let meta: Record<string, unknown> | undefined;
  const plainArgs: string[] = [];
  for (const a of args) {
    if (a && typeof a === 'object' && !(a instanceof Error) && !Array.isArray(a)) {
      meta = { ...meta, ...a as Record<string, unknown> };
    } else if (a instanceof Error) {
      meta = { ...meta, error: a.message, stack: a.stack?.split('\n').slice(0, 3).join(';') };
    } else {
      plainArgs.push(String(a));
    }
  }
  const line = plainArgs.length > 0 ? msg + ' ' + plainArgs.join(' ') : msg;
  if (level === 'error') console.error(line);
  else if (level === 'warn') console.warn(line);
  else console.log(line);
  writeToFile(level, line, meta);
};

export const logger = {
  info: logFn('info'),
  warn: logFn('warn'),
  error: logFn('error'),
  debug: logFn('debug'),
};

export function createContextLogger(context: string) {
  return {
    info: (msg: string, ...args: any[]) => logger.info(`[${context}] ${msg}`, ...args),
    warn: (msg: string, ...args: any[]) => logger.warn(`[${context}] ${msg}`, ...args),
    error: (msg: string, ...args: any[]) => logger.error(`[${context}] ${msg}`, ...args),
    debug: (msg: string, ...args: any[]) => logger.debug(`[${context}] ${msg}`, ...args),
  };
}

export function shipLogs(_webhookUrl?: string) {
  // no-op: log shipping not available in server mode
}
