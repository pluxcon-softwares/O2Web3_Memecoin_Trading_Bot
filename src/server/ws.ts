import { WebSocketServer, WebSocket } from 'ws';
import { IncomingMessage } from 'http';
import { isAuthenticated } from '../main/database';
import { logger } from '../main/logger';

let wss: WebSocketServer | null = null;
const listeners = new Map<string, Set<(data: any) => void>>();
let dexPriceHandler: ((pair: any) => void) | null = null;

export function initWebSocket(server: any) {
  wss = new WebSocketServer({ server, path: '/ws', maxPayload: 65536 });

  wss.on('error', (err) => {
    logger.error('WebSocket server error', err instanceof Error ? err : new Error(String(err)));
  });

  wss.on('connection', (ws: WebSocket, _req: IncomingMessage) => {
    // Require auth for WebSocket connections
    if (!isAuthenticated()) {
      ws.close(4001, 'Not authenticated');
      return;
    }

    const cleanups: Array<() => void> = [];
    let msgTokens = 30;
    let msgRefill: ReturnType<typeof setInterval> | null = setInterval(() => { msgTokens = Math.min(30, msgTokens + 1); }, 1000);
    let subCount = 0;
    const MAX_SUBS = 20;

    ws.on('message', (raw) => {
      if (msgTokens <= 0) return;
      msgTokens--;
      try {
        const msg = JSON.parse(raw.toString());
        if (msg.type === 'subscribe' && msg.channel) {
          if (subCount >= MAX_SUBS) return;
          if (!listeners.has(msg.channel)) listeners.set(msg.channel, new Set());
          const handler = (data: any) => {
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify({ event: msg.channel, data }));
            }
          };
          listeners.get(msg.channel)!.add(handler);
          subCount++;
          cleanups.push(() => { listeners.get(msg.channel)?.delete(handler); subCount--; });
        }
        if (msg.type === 'dex-price' && msg.pair && dexPriceHandler) {
          dexPriceHandler(msg.pair);
        }
      } catch { logger.debug('WS message parse/ignore', { data: raw.toString().slice(0, 100) }); }
    });

    ws.on('error', (err) => {
      logger.error('WebSocket client error', err instanceof Error ? err : new Error(String(err)));
    });

    ws.on('close', () => {
      for (const cleanup of cleanups) cleanup();
      cleanups.length = 0;
      if (msgRefill) { clearInterval(msgRefill); msgRefill = null; }
    });
  });
}

export function onDexPrice(cb: (pair: any) => void) {
  dexPriceHandler = cb;
}

export function broadcast(channel: string, data: any) {
  if (!wss) return;
  const msg = JSON.stringify({ event: channel, data });
  wss.clients.forEach((client) => {
    if (client.readyState === WebSocket.OPEN) {
      client.send(msg);
    }
  });
}

export function closeWebSocket() {
  if (wss) {
    wss.close();
    wss = null;
  }
}
