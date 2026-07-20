import { DEXSCREENER_API } from '../constants';

const GOPLUS_BASE = 'https://api.gopluslabs.io/api/v1';
const RUGCHECK_BASE = 'https://api.rugcheck.xyz/v1';

interface ScanResult {
  score: number;
  isHoneypot: boolean;
  mintAuthority: boolean;
  freezeAuthority: boolean;
  liquidityLocked: boolean;
  liquidityLockPercent: number;
  holderCount: number;
  top10HoldersPercent: number;
  risks: { level: string; description: string }[];
  marketData?: {
    priceUsd: number;
    liquidityUsd: number;
    volume24h: number;
    marketCap: number;
    fdv: number;
    priceChange24h: number;
    socials: { type: string; url: string }[];
    imageUrl?: string;
  };
}

const cache = new Map<string, { result: ScanResult; ts: number }>();
const CACHE_TTL = 5 * 60 * 1000;

let cacheEvictInterval: ReturnType<typeof setInterval> | null = setInterval(() => {
  const now = Date.now();
  for (const [key, entry] of cache) {
    if (now - entry.ts > CACHE_TTL) cache.delete(key);
  }
}, 5 * 60 * 1000);

export class TokenScanner {
  static stopEviction(): void {
    if (cacheEvictInterval) { clearInterval(cacheEvictInterval); cacheEvictInterval = null; }
  }
  async scan(tokenAddress: string, chain = 'solana'): Promise<ScanResult> {
    const key = `${chain}:${tokenAddress}`;
    const cached = cache.get(key);
    if (cached && Date.now() - cached.ts < CACHE_TTL) return cached.result;

    const result: ScanResult = {
      score: 50,
      isHoneypot: false,
      mintAuthority: false,
      freezeAuthority: false,
      liquidityLocked: false,
      liquidityLockPercent: 0,
      holderCount: 0,
      top10HoldersPercent: 0,
      risks: [],
      marketData: undefined,
    };

    try {
      const goplusRes = await fetch(`${GOPLUS_BASE}/token_security/1?contract_addresses=${encodeURIComponent(tokenAddress)}`, { signal: AbortSignal.timeout(8000) });
      if (goplusRes.ok) {
        const goplus: any = await goplusRes.json();
        const data = goplus?.result?.[tokenAddress.toLowerCase()];
        if (data) {
          result.isHoneypot = data.is_honeypot === '1';
          result.mintAuthority = !!data.mint_authority;
          result.freezeAuthority = !!data.freeze_authority;
          result.holderCount = parseInt(data.holder_count || '0');
          result.top10HoldersPercent = parseFloat(data.top10_holder_percent || '0');
          if (data.lp_holder_count && data.lp_total_supply) {
            result.liquidityLocked = true;
            result.liquidityLockPercent = (parseInt(data.lp_holder_count) / parseInt(data.lp_total_supply)) * 100;
          }
          if (data.risks) result.risks = data.risks.slice(0, 10);
        }
      }
    } catch { /* ignore */ }

    try {
      const rugRes = await fetch(`${RUGCHECK_BASE}/tokens/${encodeURIComponent(tokenAddress)}/report`, { signal: AbortSignal.timeout(8000) });
      if (rugRes.ok) {
        const rug: any = await rugRes.json();
        if (rug?.risks) {
          for (const r of rug.risks) {
            result.risks.push({ level: r.level || 'medium', description: r.name || r.description || '' });
          }
        }
        if (rug?.score !== undefined) result.score = Math.round((1 - rug.score / 100) * 100);
      }
    } catch { /* ignore */ }

    if (result.isHoneypot) result.score = Math.min(result.score, 10);
    if (result.mintAuthority) result.score -= 20;
    if (result.freezeAuthority) result.score -= 15;
    if (result.top10HoldersPercent > 20) result.score -= 15;
    if (result.liquidityLocked) result.score += 20;
    result.score = Math.max(0, Math.min(100, result.score));

    try {
      const dexRes = await fetch(`${DEXSCREENER_API}/latest/dex/tokens/${tokenAddress}`, { signal: AbortSignal.timeout(5000) });
      if (dexRes.ok) {
        const dex: any = await dexRes.json();
        const pair = dex?.pairs?.[0];
        if (pair) {
          result.marketData = {
            priceUsd: parseFloat(pair.priceUsd || '0'),
            liquidityUsd: parseFloat(pair.liquidity?.usd || '0'),
            volume24h: parseFloat(pair.volume?.h24 || '0'),
            marketCap: parseFloat(pair.fdv || '0'),
            fdv: parseFloat(pair.fdv || '0'),
            priceChange24h: parseFloat(pair.priceChange?.h24 || '0'),
            socials: pair.info?.socials?.map((s: any) => ({ type: s.type, url: s.url })) || [],
            imageUrl: pair.info?.imageUrl || pair.baseToken?.logoURI,
          };
        }
      }
    } catch { /* ignore */ }

    cache.set(key, { result, ts: Date.now() });
    return result;
  }

  async cached(tokenAddress: string, chain = 'solana'): Promise<ScanResult | null> {
    return cache.get(`${chain}:${tokenAddress}`)?.result ?? null;
  }
}
