import { SolanaClient, isValidSolanaAddress } from './solana';
import { createContextLogger } from '../logger';

const log = createContextLogger('WalletMonitor');

interface TrackedWallet {
  address: string;
  label: string;
  chain: string;
  added: number;
}

export class WalletMonitor {
  private solana: SolanaClient;
  private tracked: Map<string, TrackedWallet> = new Map();
  private interval: ReturnType<typeof setInterval> | null = null;
  private lastSigs: Map<string, string> = new Map();
  private activityCallbacks: ((activity: any) => void)[] = [];

  constructor(solana: SolanaClient) {
    this.solana = solana;
  }

  start() {
    if (this.interval) return;
    this.interval = setInterval(() => this.poll(), 1500);
  }

  stop() {
    if (this.interval) { clearInterval(this.interval); this.interval = null; }
    this.lastSigs.clear();
    this.tracked.clear();
    this.activityCallbacks = [];
  }

  watch(address: string, label: string, chain: string) {
    if (chain === 'solana' && !isValidSolanaAddress(address)) {
      log.warn(`Cannot watch invalid Solana address: ${address}`);
      return;
    }
    this.tracked.set(address, { address, label, chain, added: Date.now() });
  }

  unwatch(address: string) {
    this.tracked.delete(address);
  }

  getTracked(): TrackedWallet[] {
    return Array.from(this.tracked.values());
  }

  onActivity(cb: (activity: any) => void) {
    this.activityCallbacks.push(cb);
  }

  private async poll() {
    for (const [address, wallet] of this.tracked) {
      try {
        const sigs = await this.solana.getSignaturesForAddress(address, 5);
        if (!sigs || sigs.length === 0) continue;
        const latest = sigs[0]?.signature;
        const prev = this.lastSigs.get(address);
        if (!latest || latest === prev) continue;
        this.lastSigs.set(address, latest);

        const tx = await this.solana.getTransaction(latest);
        if (!tx) continue;

        const preBalances = tx?.meta?.preBalances || [];
        const postBalances = tx?.meta?.postBalances || [];
        const solDiff = postBalances[0] - preBalances[0];
        const accountKeys = tx?.transaction?.message?.accountKeys?.map((k: any) => k.pubkey) || [];

        const preTokenBalances = tx?.meta?.preTokenBalances || [];
        const postTokenBalances = tx?.meta?.postTokenBalances || [];

        const preMap = new Map<string, number>();
        for (const b of preTokenBalances) {
          preMap.set(b.mint, b.uiTokenAmount?.uiAmount || 0);
        }

        const tokenTransfers = postTokenBalances
          .map((b: any) => ({
            mint: b.mint,
            preBalance: preMap.get(b.mint) || 0,
            balance: b.uiTokenAmount?.uiAmount || 0,
          }))
          .filter((t: { preBalance: number; balance: number }) => t.balance !== t.preBalance)
          .map(({ mint, balance }: { mint: string; preBalance: number; balance: number }) => ({ mint, balance }));

        const activity = {
          signature: latest,
          wallet: address,
          label: wallet.label,
          chain: wallet.chain,
          solChange: solDiff / 1e9,
          tokenTransfers,
          timestamp: tx?.blockTime ? tx.blockTime * 1000 : Date.now(),
          isBuy: solDiff < 0,
        };

        for (const cb of this.activityCallbacks) cb(activity);
      } catch { /* ignore */ }
    }
  }
}
