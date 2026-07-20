const CHAINS: Record<string, { chainId: number; rpc: string }> = {
  ethereum: { chainId: 1, rpc: 'https://eth.llamarpc.com' },
  base: { chainId: 8453, rpc: 'https://base.llamarpc.com' },
  bsc: { chainId: 56, rpc: 'https://bsc.llamarpc.com' },
};

export class EvmClient {
  async getBalance(chain: string, address: string) {
    try {
      const r = await fetch(CHAINS[chain]?.rpc || CHAINS.ethereum.rpc, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_getBalance', params: [address, 'latest'] }),
      });
      const j: any = await r.json();
      return j?.result ?? '0x0';
    } catch { return '0x0'; }
  }

  async getGasPrice(chain: string) {
    try {
      const r = await fetch(CHAINS[chain]?.rpc || CHAINS.ethereum.rpc, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_gasPrice' }),
      });
      const j: any = await r.json();
      return j?.result ?? '0x0';
    } catch { return '0x0'; }
  }

  async getBlockNumber(chain: string) {
    try {
      const r = await fetch(CHAINS[chain]?.rpc || CHAINS.ethereum.rpc, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_blockNumber' }),
      });
      const j: any = await r.json();
      return parseInt(j?.result ?? '0', 16);
    } catch { return 0; }
  }

  async get1InchQuote(chain: string, fromToken: string, toToken: string, amount: string) {
    const chainId = CHAINS[chain]?.chainId || 1;
    try {
      const r = await fetch(`https://api.1inch.dev/swap/v5.2/${chainId}/quote?src=${encodeURIComponent(fromToken)}&dst=${encodeURIComponent(toToken)}&amount=${encodeURIComponent(String(amount))}&includeGas=true`);
      return r.ok ? r.json() : null;
    } catch { return null; }
  }
}

export { CHAINS };
