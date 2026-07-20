import { Router, Request, Response } from 'express';
import { getPositions } from '../../main/database';
import { sniper, pumpCache, coingeckoCache, COINGECKO_TTL } from './context';
import { getSolanaEndpoints } from '../../main/services/solana';
import { Position, DexScreenerPair, DexScreenerToken, PumpToken } from './types';
import { DEXSCREENER_API, DEXSCREENER_BASE_URL, JUPITER_PRICE_API } from '../../main/constants';

export function registerMarketRoutes(app: Router) {
  // ── stats ───────────────────────────────────────
  app.get('/api/stats', (_req: Request, res: Response) => {
    res.json({
      pnl: sniper.getAggregatePnl(),
      positions: sniper.getPositions().slice(0, 50),
      detected: sniper.getDetected().slice(0, 50),
      logs: sniper.getLog().slice(0, 50),
      config: sniper.getConfig(),
    });
  });

  // ── price ───────────────────────────────────────
  app.get('/api/price/sol-history', async (_req: Request, res: Response) => {
    try {
      const now = Date.now();
      if (coingeckoCache.data && (now - coingeckoCache.ts) < COINGECKO_TTL) {
        res.json(coingeckoCache.data);
        return;
      }
      const r = await fetch('https://api.coingecko.com/api/v3/coins/solana/market_chart?vs_currency=usd&days=1');
      if (!r.ok) {
        if (coingeckoCache.data) { res.json(coingeckoCache.data); return; }
        res.status(502).json([]);
        return;
      }
      const data = (await r.json()) as { prices?: [number, number][] };
      const prices: [number, number][] = (data.prices || []).map((p) => [p[0], p[1]]);
      coingeckoCache.data = prices;
      coingeckoCache.ts = now;
      res.json(prices);
    } catch {
      if (coingeckoCache.data) { res.json(coingeckoCache.data); return; }
      res.json([]);
    }
  });

  app.get('/api/price/sol-live', async (_req: Request, res: Response) => {
    try {
      const r = await fetch(`${JUPITER_PRICE_API}/price?ids=SOL`);
      if (!r.ok) { res.status(502).json(null); return; }
      const data = (await r.json()) as { data?: { SOL?: { price?: number } } };
      res.json(data?.data?.SOL?.price ?? null);
    } catch { res.status(500).json(null); }
  });

  app.get('/api/price/token/:address', async (req: Request, res: Response) => {
    try {
      const { address } = req.params;
      const chain = (req.query.chain as string) || 'solana';
      const chainMap: Record<string, string> = { solana: 'solana', ethereum: 'ethereum', base: 'base', bsc: 'bsc' };
      const c = chainMap[chain] || 'solana';
      const r = await fetch(`${DEXSCREENER_API}/latest/dex/tokens/${encodeURIComponent(address)}`);
      if (!r.ok) { res.status(502).json(null); return; }
      const data = (await r.json()) as { pairs?: DexScreenerPair[] };
      const pair = data?.pairs?.find((p) => p.chainId === c) || data?.pairs?.[0];
      if (!pair) { res.status(404).json(null); return; }
      res.json({
        priceUsd: parseFloat(pair.priceUsd || '0'),
        priceChange24h: parseFloat(pair.priceChange?.h24 || '0'),
        volume24h: parseFloat(pair.volume?.h24 || '0'),
        liquidityUsd: typeof pair.liquidity?.usd === 'number' ? pair.liquidity.usd : parseFloat(String(pair.liquidity?.usd || '0')),
        fdv: parseFloat(pair.fdv || '0'),
        pairAddress: pair.pairAddress,
        baseToken: pair.baseToken,
      });
    } catch { res.status(500).json(null); }
  });

  // ── analytics ───────────────────────────────────
  app.get('/api/analytics/overview', (_req: Request, res: Response) => {
    try {
      const closed = (getPositions('closed') as Position[]).filter((p) => p.pnl_usd != null);
      let wins = 0;
      let losses = 0;
      let totalWin = 0;
      let totalLoss = 0;
      let totalPnl = 0;
      let peak = 0;
      let maxDrawdown = 0;
      let cumPnl = 0;
      let bestPnl = -Infinity;
      let worstPnl = Infinity;
      let bestTradeToken = '';
      let worstTradeToken = '';
      const pnlByTokenMap = new Map<string, number>();
      const dailyMap = new Map<string, number>();
      const cumulativePnl: [number, number][] = [];

      for (const pos of closed) {
        const pnl = pos.pnl_usd || 0;
        cumPnl += pnl;
        totalPnl += pnl;
        if (pnl >= 0) { wins++; totalWin += pnl; } else { losses++; totalLoss += Math.abs(pnl); }
        if (pnl > bestPnl) { bestPnl = pnl; bestTradeToken = pos.token_symbol || ''; }
        if (pnl < worstPnl) { worstPnl = pnl; worstTradeToken = pos.token_symbol || ''; }
        const tokenKey = pos.token_symbol || pos.token_address || 'unknown';
        pnlByTokenMap.set(tokenKey, (pnlByTokenMap.get(tokenKey) || 0) + pnl);
        const day = new Date(pos.updated || pos.created || Date.now()).toISOString().slice(0, 10);
        dailyMap.set(day, (dailyMap.get(day) || 0) + pnl);
        if (cumPnl > peak) peak = cumPnl;
        const dd = peak > 0 ? ((peak - cumPnl) / peak) * 100 : 0;
        if (dd > maxDrawdown) maxDrawdown = dd;
        cumulativePnl.push([pos.updated || pos.created || Date.now(), cumPnl]);
      }

      const total = wins + losses;
      const avgHoldMs = closed.length > 0
        ? closed.reduce((s, p) => s + ((p.updated || 0) - (p.created || 0)), 0) / closed.length
        : 0;

      res.json({
        totalPnl, totalPnlPercent: 0, totalTrades: total, wins, losses,
        winRate: total > 0 ? (wins / total) * 100 : 0,
        avgWin: wins > 0 ? totalWin / wins : 0,
        avgLoss: losses > 0 ? totalLoss / losses : 0,
        profitFactor: totalLoss > 0 ? totalWin / totalLoss : totalWin > 0 ? Infinity : 0,
        maxDrawdown, avgHoldTimeMs: avgHoldMs,
        avgTradePnl: total > 0 ? totalPnl / total : 0,
        sharpeRatio: total > 1 ? (totalPnl / total) / (Math.sqrt(total) || 1) : 0,
        bestTrade: bestPnl > -Infinity ? { token: bestTradeToken, pnl: bestPnl } : null,
        worstTrade: worstPnl < Infinity ? { token: worstTradeToken, pnl: worstPnl } : null,
        pnlByToken: Array.from(pnlByTokenMap.entries()).map(([token, pnl]) => ({ token, pnl })),
        dailyPnl: Array.from(dailyMap.entries()).map(([date, pnl]) => ({ date, pnl })),
        cumulativePnl,
      });
    } catch (err: unknown) {
      res.status(500).json({ error: (err instanceof Error ? err.message : String(err)) || 'Analytics overview failed' });
    }
  });

  // ── pump ────────────────────────────────────────
  app.get('/api/pump/scan', async (_req: Request, res: Response) => {
    try {
      const result = await scanPumpTokens();
      res.json(result);
    } catch { res.status(500).json([]); }
  });

  app.get('/api/pump/cached', async (_req: Request, res: Response) => {
    try {
      if (pumpCache.length === 0) await scanPumpTokens();
      res.json(pumpCache);
    } catch { res.status(500).json([]); }
  });
}

async function scanPumpTokens(): Promise<PumpToken[]> {
  try {
    const boostRes = await fetch(`${DEXSCREENER_API}/token-boosts/latest/v1`, { signal: AbortSignal.timeout(8000) });
    if (!boostRes.ok) return pumpCache;
    const data = (await boostRes.json()) as DexScreenerToken[] | { data?: DexScreenerToken[] };
    const items = Array.isArray(data) ? data : (data?.data || []);
    const batch = items.slice(0, 60);
      const pairInfos = await Promise.allSettled(
        batch.map((t) =>
          fetch(`${DEXSCREENER_API}/latest/dex/tokens/${t.tokenAddress}`, { signal: AbortSignal.timeout(5000) })
            .then(r => r.json())
            .then((d: unknown) => (d as { pairs?: DexScreenerPair[] })?.pairs?.[0] || null)
            .catch(() => null)
        )
      );
      pumpCache.length = 0;
      const seen = new Set<string>();
      for (let i = 0; i < batch.length && pumpCache.length < 20; i++) {
        const token = batch[i];
        if (!token?.tokenAddress || seen.has(token.tokenAddress)) continue;
        const result = pairInfos[i];
        const pair = result.status === 'fulfilled' ? result.value : null;
      if (!pair || !['pumpfun', 'pumpswap'].includes(pair.dexId)) continue;
      seen.add(token.tokenAddress);
      pumpCache.push({
        address: token.tokenAddress,
        symbol: pair?.baseToken?.symbol || token.tokenAddress.slice(0, 6) || '???',
        name: pair?.baseToken?.name || '',
        chain: token.chainId || 'solana',
        priceUsd: parseFloat(pair?.priceUsd || '0'),
        liquidityUsd: pair?.liquidity?.usd || 0,
        volume24h: parseFloat(String(pair?.volume?.h24)) || 0,
        marketCap: parseFloat(String(pair?.fdv)) || 0,
        dexUrl: pair?.url || `${DEXSCREENER_BASE_URL}/${token.chainId || 'solana'}/${token.tokenAddress}`,
      });
    }
    return pumpCache;
  } catch { return pumpCache; }
}
