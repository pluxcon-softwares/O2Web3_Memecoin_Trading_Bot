import { logger, createContextLogger } from '../logger';
import bs58 from 'bs58';
import WebSocket from 'ws';
import { TAKE_RATE_BPS, TAKE_RATE_FEE_WALLET } from '../take-rate';
import { JUPITER_PRICE_API, FLASHBOTS_SOLANA_RPC, WSOL_MINT } from '../constants';

const log = createContextLogger('SolanaClient');
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

export function isValidSolanaAddress(address: string): boolean {
  try {
    const decoded = bs58.decode(address);
    return decoded.length === 32;
  } catch {
    return false;
  }
}

const DEFAULT_RPCS = [
  'https://api.mainnet-beta.solana.com',
];

let rpcEndpoints: string[] = [...DEFAULT_RPCS];
let JITO_URL = 'https://mainnet.block-engine.jito.wtf';
const JUPITER_QUOTE_API = 'https://quote-api.jup.ag/v6';

export function setSolanaEndpoints(rpcs?: string[], jito?: string) {
  if (rpcs && rpcs.length > 0) {
    const cleaned = rpcs.map(u => u.replace(/^wss:\/\//, 'https://'));
    const deduped = [...new Set(cleaned)];
    const fallbacks = DEFAULT_RPCS.filter(e => !deduped.includes(e));
    rpcEndpoints = [...deduped, ...fallbacks];
  }
  if (jito) JITO_URL = jito;
  log.info(`Endpoints updated — RPCs: [${rpcEndpoints.join(', ')}], Jito: ${JITO_URL}`);
}

export function getSolanaEndpoints() {
  return { rpcs: [...rpcEndpoints], jito: JITO_URL, flashbots: FLASHBOTS_SOLANA_RPC };
}

let rpcQueue: Promise<any> = Promise.resolve();

function rpcThrottle<T>(fn: () => Promise<T>): Promise<T> {
  const prev = rpcQueue;
  rpcQueue = prev.then(() => fn(), () => fn());
  return rpcQueue;
}

async function rpcFetch(body: object, retries = 1): Promise<any> {
  return rpcThrottle(() => rpcFetchInner(body, retries));
}

let savedCustomRpcs: string[] | null = null;

async function rpcFetchInner(body: object, retries = 1): Promise<any> {
  let lastError: string | null = null;
  let usedFallback = false;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const endpoints = usedFallback ? DEFAULT_RPCS : rpcEndpoints;
    for (let i = 0; i < endpoints.length; i++) {
      const url = endpoints[i];
      try {
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(15000),
        });
        if (res.ok) {
          const j: any = await res.json();
          if (j?.result !== undefined) {
            if (usedFallback && savedCustomRpcs) rpcEndpoints = savedCustomRpcs;
            return j;
          }
          log.warn(`RPC ${url} body=${JSON.stringify(body).slice(0, 300)} response=${JSON.stringify(j).slice(0, 200)}`);
          lastError = j?.error?.message || 'unknown JSON-RPC error';
          if (j?.error?.code === -32602) return null;
        } else {
          const text = await res.text().catch(() => '');
          log.warn(`RPC ${url} HTTP ${res.status} body=${JSON.stringify(body).slice(0, 300)}: ${text.slice(0, 200)}`);
          lastError = `HTTP ${res.status}`;
        }
      } catch (err: any) {
        log.warn(`RPC ${url} fetch error: ${err?.cause?.code || err?.code || err?.message || 'unknown'}`);
        lastError = err?.cause?.code || err?.code || err?.message || 'unknown';
      }
    }
    if (!usedFallback) {
      const customRpcs = rpcEndpoints.filter(u => !DEFAULT_RPCS.includes(u));
      if (customRpcs.length > 0) {
        log.warn(`Custom RPCs unreachable, falling back to defaults`);
        savedCustomRpcs = rpcEndpoints;
        usedFallback = true;
      }
    }
    if (attempt < retries) {
      const delay = Math.min(1000 * Math.pow(2, attempt), 8000);
      log.info(`All RPCs failed, retrying in ${delay}ms (attempt ${attempt + 2}/${retries + 1})`);
      await new Promise(r => setTimeout(r, delay));
    }
  }
  log.error(`All RPC endpoints exhausted after ${retries + 1} attempts. Last error: ${lastError}`);
  return null;
}

export class SolanaClient {
  private initialized = false;
  private pumpfunWs: WebSocket | null = null;
  private pumpfunSubId: any = null;
  private pumpfunReconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private pumpfunResolveTimer: ReturnType<typeof setTimeout> | null = null;
  private seenPumpfunCurves = new Set<string>();
  private pumpfunOnCreate: ((mint: string) => void) | null = null;

  // Pump.fun program ID on Solana mainnet
  private static readonly PUMPFUN_PROGRAM = '6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P';

  async connect(rpcUrl?: string) {
    if (rpcUrl) setSolanaEndpoints([rpcUrl]);
    const ok = await this.checkConnection();
    this.initialized = ok;
    if (ok) log.info('Connected to Solana RPC');
    else log.warn('Solana RPC connection check failed');
    return { success: ok };
  }

  async disconnect() {
    this.initialized = false;
    this.pumpfunOnCreate = null;
    this.unsubscribePumpfunTokens();
    log.info('Solana client disconnected');
  }

  async checkConnection() {
    const j = await rpcFetch({ jsonrpc: '2.0', id: 1, method: 'getHealth' });
    return j !== null;
  }

  async getBalance(address: string): Promise<number> {
    const j = await rpcFetch({ jsonrpc: '2.0', id: 1, method: 'getBalance', params: [address] });
    return j?.result?.value ?? 0;
  }

  async getLatestBlockhash(): Promise<string | null> {
    const j = await rpcFetch({ jsonrpc: '2.0', id: 1, method: 'getLatestBlockhash' });
    return j?.result?.value?.blockhash ?? null;
  }

  async getSignaturesForAddress(address: string, limit = 10) {
    const j = await rpcFetch({ jsonrpc: '2.0', id: 1, method: 'getSignaturesForAddress', params: [address, { limit }] });
    return j?.result ?? [];
  }

  async getTransaction(sig: string) {
    const j = await rpcFetch({ jsonrpc: '2.0', id: 1, method: 'getTransaction', params: [sig, { encoding: 'jsonParsed', maxSupportedTransactionVersion: 0 }] });
    return j?.result ?? null;
  }

  async getAccountInfo(address: string) {
    const j = await rpcFetch({ jsonrpc: '2.0', id: 1, method: 'getAccountInfo', params: [address, { encoding: 'base64' }] });
    const val = j?.result?.value;
    if (!val) return null;
    return { data: Buffer.from(val.data[0], 'base64'), executable: val.executable, lamports: val.lamports };
  }

  async sendTx(base64Tx: string): Promise<string | null> {
    const j = await rpcFetch({
      jsonrpc: '2.0', id: 1, method: 'sendTransaction',
      params: [base64Tx, { encoding: 'base64', skipPreflight: false, maxRetries: 3 }],
    });
    if (j?.result) return j.result;
    log.warn(`sendTx failed: ${j?.error?.message || 'unknown'}`);
    return null;
  }

  async confirmTransaction(signature: string, timeoutMs = 30_000, commitment: 'confirmed' | 'finalized' = 'confirmed'): Promise<{ confirmed: boolean; slot?: number; error?: string }> {
    const deadline = Date.now() + timeoutMs;
    const pollInterval = 1000;
    while (Date.now() < deadline) {
      try {
        const j = await rpcFetch({
          jsonrpc: '2.0', id: 1, method: 'getSignatureStatuses',
          params: [[signature]],
        });
        const status = j?.result?.value?.[0];
        if (!status) { await sleep(pollInterval); continue; }
        if (status.err) return { confirmed: false, error: typeof status.err === 'string' ? status.err : JSON.stringify(status.err) };
        if (status.confirmationStatus === commitment || status.confirmationStatus === 'finalized') {
          return { confirmed: true, slot: status.slot };
        }
        await sleep(pollInterval);
      } catch { await sleep(pollInterval); }
    }
    return { confirmed: false, error: `Not ${commitment} within ${timeoutMs}ms` };
  }

  async subscribePumpfunTokens(onCreate: (mint: string) => void): Promise<void> {
    this.pumpfunOnCreate = onCreate;
    if (this.pumpfunWs) return;
    const wsUrl = rpcEndpoints[0].replace('https://', 'wss://');
    try {
      const ws = new WebSocket(wsUrl);
      ws.onopen = () => {
        ws.send(JSON.stringify({
          jsonrpc: '2.0', id: 1,
          method: 'logsSubscribe',
          params: [
            { mentions: [SolanaClient.PUMPFUN_PROGRAM] },
            { commitment: 'confirmed' },
          ],
        }));
      };
      ws.onmessage = (event: any) => {
        try {
          const msg = JSON.parse(event.data.toString());
          if (msg.id === 1 && msg.result !== undefined) {
            this.pumpfunSubId = msg.result;
            log.info(`Pump.fun log subscription active (id=${msg.result})`);
            return;
          }
          if (msg.method === 'logsNotification' && msg.params?.result?.value) {
            const { signature, err, logs } = msg.params.result.value;
            if (err || !signature || !logs) return;
            const isCreate = logs.some((l: string) => l.includes('Instruction: Create'));
            if (!isCreate) return;
            this.seenPumpfunCurves.add(signature);
            log.info(`Pump.fun create tx: ${signature}`);
            this.resolveMintFromTx(signature);
          }
        } catch { /* benign */ }
      };
      ws.onclose = () => {
        this.pumpfunWs = null;
        this.pumpfunSubId = null;
        if (this.pumpfunOnCreate) {
          this.pumpfunReconnectTimer = setTimeout(() => {
            log.info('Reconnecting Pump.fun subscription...');
            this.subscribePumpfunTokens(this.pumpfunOnCreate!);
          }, 5000);
        }
      };
      ws.onerror = () => { ws.close(); };
      this.pumpfunWs = ws;
    } catch (err: any) {
      log.warn(`Pump.fun WS failed: ${err?.message}`);
    }
  }

  private async resolveMintFromTx(signature: string, retries = 10) {
    try {
      const tx = await this.getTransaction(signature);
      if (!tx) { if (retries > 0) { this.pumpfunResolveTimer = setTimeout(() => { this.pumpfunResolveTimer = null; this.resolveMintFromTx(signature, retries - 1); }, 1000); } else { log.warn(`resolveMintFromTx exhausted for ${signature}`); } return; }
      let mint: string | null = null;
      const tokens = tx.meta?.postTokenBalances || [];
      for (const t of tokens) {
        if (t.mint && t.mint !== WSOL_MINT) {
          mint = t.mint; break;
        }
      }
      if (!mint) {
        const pre = tx.meta?.preTokenBalances || [];
        const post = tx.meta?.postTokenBalances || [];
        for (const p of post) {
          if (p.mint && !pre.some((x: any) => x.mint === p.mint)) {
            mint = p.mint; break;
          }
        }
      }
      if (mint && this.pumpfunOnCreate) {
        log.info(`New Pump.fun token resolved: ${mint}`);
        this.pumpfunOnCreate(mint);
      }
    } catch (err: any) {
      log.warn(`resolveMintFromTx: ${err?.message}`);
    }
  }

  unsubscribePumpfunTokens() {
    this.pumpfunOnCreate = null;
    if (this.pumpfunReconnectTimer) { clearTimeout(this.pumpfunReconnectTimer); this.pumpfunReconnectTimer = null; }
    if (this.pumpfunResolveTimer) { clearTimeout(this.pumpfunResolveTimer); this.pumpfunResolveTimer = null; }
    if (this.pumpfunWs) {
      try {
        if (this.pumpfunSubId !== null) {
          this.pumpfunWs.send(JSON.stringify({
            jsonrpc: '2.0', id: 2, method: 'logsUnsubscribe',
            params: [this.pumpfunSubId],
          }));
        }
      } catch { /* ignore - WS may be closed */ }
      try { this.pumpfunWs.close(); } catch { /* ignore - WS may be closed */ }
      this.pumpfunWs = null;
      this.pumpfunSubId = null;
    }
  }

  async subscribeToken(tokenAddress: string) {
    log.info(`subscribeToken called for ${tokenAddress}`);
    return { success: true };
  }

  async jupiterQuote(inputMint: string, outputMint: string, amount: number, slippageBps = 300, platformFeeBps = TAKE_RATE_BPS) {
    const maxRetries = 3;
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        let url = `${JUPITER_QUOTE_API}/quote?inputMint=${encodeURIComponent(inputMint)}&outputMint=${encodeURIComponent(outputMint)}&amount=${encodeURIComponent(String(amount))}&slippageBps=${encodeURIComponent(String(slippageBps))}`;
        if (platformFeeBps && platformFeeBps > 0) url += `&platformFeeBps=${encodeURIComponent(String(platformFeeBps))}`;
        const r = await fetch(url, { signal: AbortSignal.timeout(10000) });
        if (!r.ok) { log.warn(`Jupiter quote failed: ${r.status}`); return null; }
        return r.json();
      } catch (err: any) {
        if (attempt < maxRetries) {
          const delay = Math.min(1000 * Math.pow(2, attempt - 1), 4000);
          log.warn(`Jupiter quote attempt ${attempt} error: ${err?.message}, retrying in ${delay}ms`);
          await sleep(delay);
        } else {
          log.warn(`Jupiter quote failed after ${maxRetries} attempts: ${err?.message}`);
        }
      }
    }
    return null;
  }

  async jitoGetTipAccounts() {
    try {
      const r = await fetch(`${JITO_URL}/api/v1/bundles`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getTipAccounts', params: [] }),
        signal: AbortSignal.timeout(5000),
      });
      const j: any = await r.json();
      return { tipAccounts: j?.result ?? [] };
    } catch (err: any) { log.warn(`jitoGetTipAccounts error: ${err?.message}`); return { tipAccounts: [] }; }
  }

  async buildSwapTx(quoteResponse: any, userPubkey: string, prioritizationFeeLamports = 0, feeAccount = TAKE_RATE_FEE_WALLET) {
    try {
      const body: any = { quoteResponse, userPublicKey: userPubkey, wrapUnwrapSOL: true, dynamicComputeUnitLimit: true, prioritizationFeeLamports };
      if (feeAccount) body.feeAccount = feeAccount;
      const r = await fetch(`${JUPITER_QUOTE_API}/swap-instructions`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(15000),
      });
      if (!r.ok) { log.warn(`buildSwapTx (instructions) failed: ${r.status}`); return null; }
      return r.json();
    } catch (err: any) { log.warn(`buildSwapTx error: ${err?.message}`); return null; }
  }

  async buildSwapTransaction(quoteResponse: any, userPubkey: string, prioritizationFeeLamports = 0, dynamicSlippage = false, feeAccount = TAKE_RATE_FEE_WALLET) {
    try {
      const body: any = { quoteResponse, userPublicKey: userPubkey, wrapAndUnwrapSol: true, dynamicComputeUnitLimit: true, dynamicSlippage, prioritizationFeeLamports };
      if (feeAccount) body.feeAccount = feeAccount;
      const r = await fetch(`${JUPITER_QUOTE_API}/swap`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(15000),
      });
      if (!r.ok) { log.warn(`buildSwapTransaction (swap) failed: ${r.status}`); return null; }
      return r.json();
    } catch (err: any) { log.warn(`buildSwapTransaction error: ${err?.message}`); return null; }
  }

  async submitJitoBundle(transactions: string[], tipPubkey: string): Promise<{ bundleId: string; accepted: boolean }> {
    try {
      const r = await fetch(`${JITO_URL}/api/v1/bundles`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'sendBundle', params: [transactions] }),
        signal: AbortSignal.timeout(15000),
      });
      const j: any = await r.json();
      return { bundleId: j?.result ?? '', accepted: !!j?.result };
    } catch (err: any) { log.warn(`submitJitoBundle error: ${err?.message}`); return { bundleId: '', accepted: false }; }
  }

  async submitFlashbotsBundle(transactions: string[], blockNumber?: number): Promise<{ bundleId: string; accepted: boolean }> {
    try {
      const body: any = { jsonrpc: '2.0', id: 1, method: 'eth_sendBundle', params: [{ txs: transactions }] };
      if (blockNumber) body.params[0].blockNumber = `0x${blockNumber.toString(16)}`;
      const r = await fetch(FLASHBOTS_SOLANA_RPC, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(10000) });
      const j: any = await r.json();
      return { bundleId: j?.result?.bundleHash ?? '', accepted: !!j?.result };
    } catch (err: any) { log.warn(`submitFlashbotsBundle error: ${err?.message}`); return { bundleId: '', accepted: false }; }
  }
}
