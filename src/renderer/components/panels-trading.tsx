import { useState, useEffect, useRef } from 'react';
import { PriceChart, PortfolioDonut, TokenCandlestickChart } from './charts';

function Dashboard({ addToast }: { addToast: (t: { title: string; body: string; type: string }) => void }) {
  const [positions, setPositions] = useState<any[]>([]);
  const [history, setHistory] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    setError(null);
    Promise.all([
      window.apex.positions.getAll(),
      window.apex.positions.getHistory(),
    ])
      .then(([pos, hist]) => {
        setPositions(pos);
        setHistory(hist);
      })
      .catch((err) => {
        setError(String(err));
      })
      .finally(() => setLoading(false));
  }, []);

  const totalPnl = positions.reduce((s, p) => s + (p.pnlUsd || 0), 0);
  const sellTrades = history.filter((t: any) => t.side === 'sell');
  const wins = sellTrades.filter((t: any) => (t.amount_usd || 0) > 0 && t.reason === 'take_profit').length;
  const losses = sellTrades.filter((t: any) => t.reason === 'stop_loss' || t.reason === 'panic_sell' || t.reason === 'manual').length;
  const totalClosed = wins + losses;
  const winRate = totalClosed > 0 ? ((wins / totalClosed) * 100).toFixed(1) : '0.0';

  if (loading) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="grid grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="card">
              <div className="h-3 bg-slate-700 rounded w-20 mb-2" />
              <div className="h-7 bg-slate-700 rounded w-16" />
            </div>
          ))}
        </div>
        <div className="card"><div className="h-48 bg-slate-700 rounded" /></div>
        <div className="card"><div className="h-32 bg-slate-700 rounded" /></div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="card">
        <div className="text-center py-8">
          <p className="text-red-400 text-sm font-medium mb-1">Failed to load dashboard</p>
          <p className="text-xs text-slate-500">{error}</p>
          <button onClick={() => window.location.reload()} className="btn-secondary text-xs mt-3">Retry</button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-4 gap-4">
        {[
          { label: 'Position Count', value: positions.length.toString(), color: 'text-blue-400' },
          { label: 'Total PnL', value: `$${totalPnl.toFixed(2)}`, color: totalPnl >= 0 ? 'text-green-400' : 'text-red-400' },
          { label: 'Closed Trades', value: totalClosed.toString(), color: 'text-purple-400' },
          { label: 'Win Rate', value: `${winRate}%`, color: 'text-emerald-400' },
        ].map((stat) => (
          <div key={stat.label} className="card">
            <p className="text-xs text-slate-400 mb-1">{stat.label}</p>
            <p className={`text-2xl font-bold ${stat.color}`}>{stat.value}</p>
          </div>
        ))}
      </div>

      <div className="card">
        <h2 className="text-sm font-semibold text-slate-300 mb-4">Price Chart</h2>
        <PriceChart />
      </div>

      <div className="card">
        <h2 className="text-sm font-semibold text-slate-300 mb-4">Open Positions</h2>
        {positions.length === 0 ? (
          <div className="text-center py-12 text-slate-500 text-sm">No open positions.</div>
        ) : (
          <div className="space-y-2">
            {positions.map((p: any) => (
              <div key={p.id} className="flex items-center justify-between py-2 border-b border-slate-700/50 last:border-0">
                <div>
                  <p className="text-sm font-medium">{p.tokenSymbol}</p>
                  <p className="text-xs text-slate-400">{p.tokenName}</p>
                </div>
                <div className="text-right">
                  <p className={`text-sm font-mono ${p.pnlPercent >= 0 ? 'text-green-400' : 'text-red-400'}`}>
                    {p.pnlPercent >= 0 ? '+' : ''}{p.pnlPercent.toFixed(2)}%
                  </p>
                  <p className="text-xs text-slate-500">${p.amountUsd.toFixed(2)}</p>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
      <PortfolioDonut positions={positions} />
    </div>
  );
}

function ScannerPanel({ addToast }: { addToast: (t: { title: string; body: string; type: string }) => void }) {
  const [tokenAddress, setTokenAddress] = useState('');
  const [scanning, setScanning] = useState(false);
  const [result, setResult] = useState<any>(null);

  async function scan() {
    if (!tokenAddress) return;
    setScanning(true);
    try {
      const sr = await window.apex.scan.token(tokenAddress, 'solana') as any;
      setResult(sr);
      addToast({ title: 'Scan Complete', body: `Score: ${sr?.score ?? 0}/100`, type: (sr?.score ?? 0) >= 70 ? 'success' : (sr?.score ?? 0) >= 40 ? 'warning' : 'error' });
    } catch (err) {
      console.error(err);
      addToast({ title: 'Scan Failed', body: String(err), type: 'error' });
    }
    setScanning(false);
  }

  const riskColor = (level: string) => {
    switch (level) {
      case 'critical': return 'text-red-400 bg-red-900/20 border-red-800/50';
      case 'high': return 'text-orange-400 bg-orange-900/20 border-orange-800/50';
      case 'medium': return 'text-yellow-400 bg-yellow-900/20 border-yellow-800/50';
      default: return 'text-slate-400 bg-slate-800/50 border-slate-700/50';
    }
  };

  const scoreColor = (score: number) => {
    if (score >= 70) return 'text-green-400';
    if (score >= 40) return 'text-yellow-400';
    return 'text-red-400';
  };

  return (
    <div className="space-y-4">
      <div className="card">
        <h2 className="text-sm font-semibold mb-3">Token Contract Scanner</h2>
        <p className="text-xs text-slate-400 mb-3">Scan a token contract for rug risks before buying. Powered by GoPlus.</p>
        <div className="flex gap-2">
          <input type="text" className="input flex-1" placeholder="Token contract address" value={tokenAddress} onChange={(e) => setTokenAddress(e.target.value)} />
          <button onClick={scan} disabled={scanning} className="btn-primary">{scanning ? 'Scanning...' : 'Scan'}</button>
        </div>
      </div>

      {result && (
        <div className="card space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold">Scan Results</h3>
            <span className={`text-2xl font-bold ${scoreColor(result.score)}`}>{result.score}/100</span>
          </div>

          <div className="grid grid-cols-2 gap-3 text-sm">
            <div className="flex justify-between p-2 bg-slate-800/30 rounded">
              <span className="text-slate-400">Honeypot</span>
              <span className={result.isHoneypot ? 'text-red-400' : 'text-green-400'}>{result.isHoneypot ? 'YES' : 'No'}</span>
            </div>
            <div className="flex justify-between p-2 bg-slate-800/30 rounded">
              <span className="text-slate-400">Mint Authority</span>
              <span className={result.mintAuthority ? 'text-red-400' : 'text-green-400'}>{result.mintAuthority ? 'Active' : 'Renounced'}</span>
            </div>
            <div className="flex justify-between p-2 bg-slate-800/30 rounded">
              <span className="text-slate-400">Freeze Authority</span>
              <span className={result.freezeAuthority ? 'text-red-400' : 'text-green-400'}>{result.freezeAuthority ? 'Active' : 'None'}</span>
            </div>
            <div className="flex justify-between p-2 bg-slate-800/30 rounded">
              <span className="text-slate-400">Liquidity Locked</span>
              <span className={result.liquidityLocked ? 'text-green-400' : 'text-red-400'}>{result.liquidityLocked ? `Yes (${result.liquidityLockPercent.toFixed(1)}%)` : 'No'}</span>
            </div>
            {result.holderCount > 0 && (
              <div className="flex justify-between p-2 bg-slate-800/30 rounded">
                <span className="text-slate-400">Holders</span>
                <span className="text-slate-200">{result.holderCount}</span>
              </div>
            )}
            {result.top10HoldersPercent > 0 && (
              <div className="flex justify-between p-2 bg-slate-800/30 rounded">
                <span className="text-slate-400">Top 10 Holders</span>
                <span className={result.top10HoldersPercent > 20 ? 'text-red-400' : 'text-green-400'}>{result.top10HoldersPercent.toFixed(1)}%</span>
              </div>
            )}
          </div>

          {result.marketData && (
            <div>
              <h4 className="text-xs font-semibold text-slate-400 mb-2 uppercase">Market Data</h4>
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div className="flex justify-between p-2 bg-slate-800/30 rounded">
                  <span className="text-slate-400">Price</span>
                  <span className="text-slate-200">${result.marketData.priceUsd.toFixed(8)}</span>
                </div>
                <div className="flex justify-between p-2 bg-slate-800/30 rounded">
                  <span className="text-slate-400">Liquidity</span>
                  <span className="text-green-400">${result.marketData.liquidityUsd.toLocaleString()}</span>
                </div>
                <div className="flex justify-between p-2 bg-slate-800/30 rounded">
                  <span className="text-slate-400">24h Volume</span>
                  <span className="text-slate-200">${result.marketData.volume24h.toLocaleString()}</span>
                </div>
                <div className="flex justify-between p-2 bg-slate-800/30 rounded">
                  <span className="text-slate-400">Market Cap</span>
                  <span className="text-slate-200">${result.marketData.marketCap.toLocaleString()}</span>
                </div>
                <div className="flex justify-between p-2 bg-slate-800/30 rounded">
                  <span className="text-slate-400">24h Change</span>
                  <span className={result.marketData.priceChange24h >= 0 ? 'text-green-400' : 'text-red-400'}>
                    {result.marketData.priceChange24h >= 0 ? '+' : ''}{result.marketData.priceChange24h.toFixed(2)}%
                  </span>
                </div>
                <div className="flex justify-between p-2 bg-slate-800/30 rounded">
                  <span className="text-slate-400">FDV</span>
                  <span className="text-slate-200">${result.marketData.fdv.toLocaleString()}</span>
                </div>
              </div>
              {result.marketData.socials?.length > 0 && (
                <div className="flex gap-2 mt-2">
                  {result.marketData.socials.map((s: any, i: number) => (
                    <a key={i} href={s.url} target="_blank" rel="noopener noreferrer" className="text-xs text-apex-400 hover:underline">
                      {s.type}
                    </a>
                  ))}
                </div>
              )}
              {result.marketData.imageUrl && (
                <img src={result.marketData.imageUrl} alt="" className="w-12 h-12 rounded-full mt-2" onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }} />
              )}
            </div>
          )}

          {result.risks?.length > 0 && (
            <div>
              <h4 className="text-xs font-semibold text-slate-400 mb-2 uppercase">Risks Found</h4>
              <div className="space-y-1">
                {result.risks.map((risk: any, i: number) => (
                  <div key={i} className={`text-xs px-3 py-1.5 rounded border ${riskColor(risk.level)}`}>
                    <span className="font-medium uppercase">{risk.level}</span>: {risk.description}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function PositionsPanel() {
  const [positions, setPositions] = useState<any[]>([]);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  useEffect(() => { window.apex.positions.getAll().then(setPositions).catch(console.error); const i = setInterval(() => { window.apex.positions.getAll().then(setPositions).catch(console.error); }, 5000); return () => clearInterval(i); }, []);

  function toggleChart(id: string) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">Open Positions ({positions.length})</h2>
        {positions.length > 0 && (
          <button onClick={async () => { try { await window.apex.positions.panicSell(); setPositions([]); } catch (err) { console.error(err); } }} className="btn-danger text-sm">
            Panic Sell All
          </button>
        )}
      </div>

      {positions.length === 0 ? (
        <div className="card text-center py-12 text-slate-500 text-sm">No open positions.</div>
      ) : (
        <div className="grid gap-3">
          {positions.map((p: any) => (
            <div key={p.id} className="card">
              <div className="flex items-center justify-between mb-2">
                <div>
                  <h3 className="text-sm font-semibold">{p.tokenSymbol}</h3>
                  <p className="text-xs text-slate-400">{p.tokenName}</p>
                </div>
                <div className="text-right">
                  <p className={`text-lg font-bold font-mono ${p.pnlPercent >= 0 ? 'text-green-400' : 'text-red-400'}`}>
                    {p.pnlPercent >= 0 ? '+' : ''}{p.pnlPercent.toFixed(2)}%
                  </p>
                  <p className="text-xs text-slate-500">${p.pnlUsd.toFixed(2)}</p>
                </div>
              </div>
              <div className="grid grid-cols-4 gap-2 text-xs text-slate-400">
                <div>Entry: <span className="text-slate-200">${p.entryPrice?.toFixed(8)}</span></div>
                <div>Current: <span className="text-slate-200">${p.currentPrice?.toFixed(8)}</span></div>
                <div>Size: <span className="text-slate-200">{p.amount}</span></div>
                <div>Value: <span className="text-slate-200">${p.amountUsd?.toFixed(2)}</span></div>
              </div>
              <div className="grid grid-cols-3 gap-2 mt-2 text-xs">
                <div className="flex items-center gap-1">
                  <span className="text-slate-500">TP:</span>
                  <span className={p.takeProfitPrice > 0 && p.currentPrice >= p.takeProfitPrice ? 'text-green-400' : 'text-slate-300'}>
                    ${p.takeProfitPrice?.toFixed(8) || '-'}
                  </span>
                </div>
                <div className="flex items-center gap-1">
                  <span className="text-slate-500">SL:</span>
                  <span className={p.stopLossPrice > 0 && p.currentPrice <= p.stopLossPrice ? 'text-red-400' : 'text-slate-300'}>
                    ${p.stopLossPrice?.toFixed(8) || '-'}
                  </span>
                </div>
                <div className="flex items-center gap-1">
                  <span className="text-slate-500">Trail:</span>
                  <span className={p.trailingStopActive ? 'text-apex-400' : 'text-slate-500'}>
                    {p.trailingStopActive ? `${p.trailingStopPct}%` : 'Off'}
                  </span>
                </div>
              </div>
              <button onClick={() => toggleChart(p.id)} className="mt-2 text-xs text-apex-400 hover:text-apex-300 transition-colors">
                {expanded.has(p.id) ? 'Hide Chart' : 'Show Chart'}
              </button>
              {expanded.has(p.id) && (
                <div className="mt-3">
                  <TokenCandlestickChart
                    tokenAddress={p.tokenAddress}
                    chain={p.chain}
                    tokenSymbol={p.tokenSymbol}
                    height={220}
                  />
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function HistoryPanel() {
  const [trades, setTrades] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    setError(null);
    window.apex.positions.getHistory()
      .then(setTrades)
      .catch((err) => setError(String(err)))
      .finally(() => setLoading(false));
  }, []);

  const reasonColor = (r: string) => {
    switch (r) {
      case 'take_profit': return 'text-green-400';
      case 'stop_loss': return 'text-red-400';
      case 'panic_sell': return 'text-orange-400';
      default: return 'text-slate-300';
    }
  };

  return (
    <div className="space-y-4">
      <h2 className="text-lg font-semibold">Trade History ({trades.length})</h2>
      {loading && (
        <div className="card space-y-2 animate-pulse">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-10 bg-slate-700/50 rounded" />
          ))}
        </div>
      )}
      {error && (
        <div className="card">
          <div className="text-center py-8">
            <p className="text-red-400 text-sm font-medium mb-1">Failed to load trade history</p>
            <p className="text-xs text-slate-500">{error}</p>
          </div>
        </div>
      )}
      {!loading && !error && trades.length === 0 && (
        <div className="card text-center py-12">
          <p className="text-slate-500 text-sm">No trades yet.</p>
          <p className="text-xs text-slate-600 mt-1">Trades will appear here once you execute buys or sells.</p>
        </div>
      )}
      {!loading && !error && trades.length > 0 && (
        <div className="card overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-slate-400 border-b border-slate-700">
                <th className="pb-2 font-medium">Token</th>
                <th className="pb-2 font-medium">Side</th>
                <th className="pb-2 font-medium">Price</th>
                <th className="pb-2 font-medium">Amount</th>
                <th className="pb-2 font-medium">Value</th>
                <th className="pb-2 font-medium">Reason</th>
                <th className="pb-2 font-medium">Time</th>
              </tr>
            </thead>
            <tbody>
              {trades.map((t: any) => (
                <tr key={t.id} className="border-b border-slate-800/50">
                  <td className="py-2">{t.tokenSymbol}</td>
                  <td className={`py-2 ${t.side === 'buy' ? 'text-green-400' : 'text-red-400'}`}>{t.side}</td>
                  <td className="py-2 font-mono">${t.price.toFixed(8)}</td>
                  <td className="py-2">{t.amount}</td>
                  <td className="py-2">${t.amountUsd.toFixed(2)}</td>
                  <td className={`py-2 ${reasonColor(t.reason)}`}>{t.reason}</td>
                  <td className="py-2 text-slate-500">{new Date(t.timestamp).toLocaleTimeString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function DeployPanel({ addToast }: { addToast: (t: { title: string; body: string; type: string }) => void }) {
  const [status, setStatus] = useState<any>(null);
  const [running, setRunning] = useState(false);
  const [swapToken, setSwapToken] = useState('');
  const [swapAmount, setSwapAmount] = useState('10');
  const [swapSlippage, setSwapSlippage] = useState('3');
  const [password, setPassword] = useState('');
  const [swapping, setSwapping] = useState(false);
  const [maxAmount, setMaxAmount] = useState<any>(null);
  const [confirmDeploy, setConfirmDeploy] = useState(false);
  const [tradeMode, setTradeMode] = useState<string>('paper');

  useEffect(() => {
    window.apex.deploy.getStatus().then(setStatus).catch(console.error);
    window.apex.deploy.getMaxAmount().then(setMaxAmount).catch(console.error);
    window.apex.paper.getState().then((ps: any) => setTradeMode(ps?.mode || 'paper')).catch(console.error);
  }, []);

  async function runDeploy() {
    setRunning(true);
    setConfirmDeploy(false);
    try {
      const result = await window.apex.deploy.run() as any;
      setStatus(result);
      if (result.step === 'ready') {
        addToast({ title: 'Deployment', body: 'Mainnet deployment ready!', type: 'success' });
      } else if (result.step === 'error') {
        addToast({ title: 'Deployment Failed', body: result.error, type: 'error' });
      }
    } catch (err: any) {
      addToast({ title: 'Deployment Error', body: (err as any)?.message ?? String(err), type: 'error' });
    }
    setRunning(false);
  }

  async function executeSwap() {
    if (!swapToken || !password) return;
    setSwapping(true);
    try {
      const result = await window.apex.deploy.executeSwap({
        tokenAddress: swapToken,
        amountUsd: parseFloat(swapAmount) || 50,
        slippagePct: parseFloat(swapSlippage) || 3,
        password,
      }) as any;
      setStatus(result);
      if (result.step === 'done') {
        addToast({ title: 'Swap Executed', body: `TX: ${result.txSignature?.slice(0, 16)}...`, type: 'success' });
      } else if (result.step === 'error') {
        addToast({ title: 'Swap Failed', body: result.error, type: 'error' });
      }
    } catch (err: any) {
      addToast({ title: 'Swap Error', body: err.message, type: 'error' });
    }
    setSwapping(false);
  }

  async function resetDeploy() {
    try {
      await window.apex.deploy.reset();
      setStatus({ step: 'idle', timestamp: 0 });
    } catch (err) {
      console.error(err);
    }
  }

  const stepColor = (step: string) => {
    switch (step) {
      case 'ready': return 'text-green-400';
      case 'done': return 'text-green-400';
      case 'error': return 'text-red-400';
      case 'idle': return 'text-slate-400';
      default: return 'text-yellow-400';
    }
  };

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <h2 className="text-lg font-semibold">Mainnet Deployment</h2>

      {tradeMode === 'live' && (
        <div className="bg-red-900/30 border border-red-800/60 rounded-lg px-4 py-3 flex items-center gap-3">
          <span className="text-red-400 text-lg">⚠</span>
          <div>
            <p className="text-sm font-medium text-red-300">Live Mode Active</p>
            <p className="text-xs text-red-400/70">Real funds will be used for all trades. Switch to Paper mode in the header to practice risk-free.</p>
          </div>
        </div>
      )}

      <div className="card space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold">Status</h3>
          <span className={`text-sm font-medium capitalize ${stepColor(status?.step)}`}>
            {status?.step || 'idle'}
          </span>
        </div>

        {status?.error && (
          <div className="text-sm text-red-400 bg-red-900/20 border border-red-800/50 rounded p-3">
            {status.error}
          </div>
        )}

        {status?.balance !== undefined && (
          <div className="text-sm">
            <span className="text-slate-400">Wallet Balance:</span>{' '}
            <span className="text-slate-200">{status.balance} SOL</span>
          </div>
        )}

        {status?.quoteResult && (
          <div className="text-sm">
            <span className="text-slate-400">Test Quote:</span>{' '}
            <span className="text-slate-200">{status.quoteResult}</span>
          </div>
        )}

        {status?.txSignature && (
          <div className="text-sm">
            <span className="text-slate-400">Last TX:</span>{' '}
            <span className="text-apex-400 font-mono">{status.txSignature.slice(0, 32)}...</span>
          </div>
        )}
      </div>

      <div className="card space-y-4">
        <h3 className="text-sm font-semibold">Deployment Steps</h3>
        <ul className="space-y-3 text-sm">
          {[
            { label: 'Switch to Live mode', done: true },
            { label: 'Verify sidecar connectivity', done: status?.step !== 'idle' },
            { label: 'Check wallet balance', done: status?.balance !== undefined },
            { label: 'Test Jupiter quote', done: !!status?.quoteResult },
            { label: 'Ready for mainnet trading', done: status?.step === 'ready' || status?.step === 'done' },
          ].map((step, i) => (
            <li key={i} className="flex items-center gap-2">
              <span className={`w-5 h-5 rounded-full flex items-center justify-center text-xs ${
                step.done ? 'bg-green-900/50 text-green-400' : 'bg-slate-800 text-slate-500'
              }`}>
                {step.done ? '✓' : i + 1}
              </span>
              <span className={step.done ? 'text-slate-300' : 'text-slate-500'}>{step.label}</span>
            </li>
          ))}
        </ul>
      </div>

      {status?.step === 'ready' && (
        <div className="card space-y-4">
          <h3 className="text-sm font-semibold">Execute Swap</h3>
          {maxAmount && (
            <div className={`text-xs px-3 py-2 rounded ${
              maxAmount.phase === 'micro' ? 'bg-yellow-900/20 border border-yellow-800/50 text-yellow-300' :
              maxAmount.phase === 'intermediate' ? 'bg-blue-900/20 border border-blue-800/50 text-blue-300' :
              'bg-green-900/20 border border-green-800/50 text-green-300'
            }`}>
              Safety Limit: <strong>${maxAmount.maxUsd}</strong> per swap
              ({maxAmount.swapsExecuted} swaps done — phase: {maxAmount.phase})
            </div>
          )}
          <div>
            <label className="block text-xs text-slate-400 mb-1">Token Address</label>
            <input type="text" className="input w-full" placeholder="So1..." value={swapToken} onChange={(e) => setSwapToken(e.target.value)} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-slate-400 mb-1">Amount (USD) {maxAmount ? `max $${maxAmount.maxUsd}` : ''}</label>
              <input type="number" className="input w-full" value={swapAmount}
                onChange={(e) => setSwapAmount(e.target.value)}
                min={1} max={maxAmount?.maxUsd || 500} step={maxAmount?.maxUsd <= 10 ? 1 : 5} />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Slippage (%)</label>
              <input type="number" className="input w-full" value={swapSlippage} onChange={(e) => setSwapSlippage(e.target.value)} min={0.5} step={0.5} />
            </div>
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1">Wallet Password</label>
            <input type="password" className="input w-full" placeholder="Enter wallet password" value={password} onChange={(e) => setPassword(e.target.value)} />
          </div>
          <div className="flex gap-2">
            <button onClick={executeSwap}
              disabled={swapping || !swapToken || !password || (parseFloat(swapAmount) || 0) > (maxAmount?.maxUsd || 500)}
              className="btn-primary">
              {swapping ? 'Swapping...' : 'Buy Token'}
            </button>
            {(parseFloat(swapAmount) || 0) > (maxAmount?.maxUsd || 500) && (
              <p className="text-xs text-red-400 mt-1">Amount exceeds safety limit of ${maxAmount?.maxUsd}</p>
            )}
          </div>
        </div>
      )}

      <div className="flex gap-3 items-start">
        <div className="flex-1">
          {!confirmDeploy ? (
            <button onClick={() => setConfirmDeploy(true)} disabled={running} className="btn-primary">
              {running ? 'Running...' : status?.step === 'ready' || status?.step === 'done' ? 'Re-check' : 'Run Deployment Check'}
            </button>
          ) : (
            <div className="bg-yellow-900/30 border border-yellow-800/50 rounded p-3 space-y-2">
              <p className="text-xs text-yellow-300">Run deployment check? This will connect to Solana mainnet and verify RPC readiness.</p>
              <div className="flex gap-2">
                <button onClick={runDeploy} disabled={running} className="btn-primary text-xs">
                  {running ? 'Running...' : 'Confirm'}
                </button>
                <button onClick={() => setConfirmDeploy(false)} className="btn-secondary text-xs">Cancel</button>
              </div>
            </div>
          )}
        </div>
        <button onClick={resetDeploy} className="btn-secondary">Reset</button>
      </div>

      {maxAmount && (
        <div className="card">
          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-400">Position Size Limit</span>
            <span className={`text-sm font-semibold ${
              maxAmount.phase === 'micro' ? 'text-yellow-400' :
              maxAmount.phase === 'small' ? 'text-blue-400' :
              'text-green-400'
            }`}>
              ${maxAmount.maxUsd} max per swap
            </span>
          </div>
          <div className="mt-2 w-full bg-slate-800 rounded-full h-1.5">
            <div
              className={`h-1.5 rounded-full transition-all ${
                maxAmount.phase === 'micro' ? 'bg-yellow-500' :
                maxAmount.phase === 'small' ? 'bg-blue-500' :
                'bg-green-500'
              }`}
              style={{ width: `${Math.min(100, (maxAmount.swapsExecuted / 15) * 100)}%` }}
            />
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Phase: {maxAmount.phase} · {maxAmount.swapsExecuted} swaps executed
          </p>
        </div>
      )}
    </div>
  );
}

function BacktestPanel({ addToast }: { addToast: (t: { title: string; body: string; type: string }) => void }) {
  const [result, setResult] = useState<any>(null);
  const [config, setConfig] = useState({
    initialBalance: 1000, positionSizeUsd: 50, maxPositions: 5,
    takeProfitPercent: 100, stopLossPercent: 30, trailingStopPercent: 15,
    scanBeforeBuy: true, minScoreToTrade: 50,
  });

  async function runBacktest() {
    const sampleData = [
      {
        tokenAddress: 'So11111111111111111111111111111111111111112',
        tokenSymbol: 'SOL', tokenName: 'Solana', chain: 'solana',
        prices: Array.from({ length: 100 }, (_, i) => ({
          time: Date.now() - (100 - i) * 60000,
          price: 150 + Math.sin(i * 0.3) * 20 + (Math.random() - 0.5) * 5,
        })),
      },
      {
        tokenAddress: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
        tokenSymbol: 'USDC', tokenName: 'USD Coin', chain: 'solana',
        prices: Array.from({ length: 100 }, (_, i) => ({
          time: Date.now() - (100 - i) * 60000,
          price: 1 + (Math.random() - 0.5) * 0.02,
        })),
      },
    ];
    try {
      const r = await window.apex.backtest.run(config, sampleData);
      setResult(r);
    } catch (err) {
      addToast({ title: 'Backtest', body: err instanceof Error ? err.message : 'No closed positions with PnL data available', type: 'error' });
    }
  }

  return (
    <div className="space-y-6 max-w-2xl mx-auto">
      <h2 className="text-lg font-semibold">Backtesting</h2>
      <div className="card space-y-4">
        <div className="grid grid-cols-2 gap-3">
          {Object.entries(config).map(([key, val]) => (
            <div key={key}>
              <label className="block text-xs text-slate-400 mb-1 capitalize">{key.replace(/([A-Z])/g, ' $1')}</label>
              {typeof val === 'boolean' ? (
                <label className="flex items-center gap-2 text-sm cursor-pointer">
                  <input type="checkbox" checked={val} onChange={(e) => setConfig({ ...config, [key]: e.target.checked })} className="rounded bg-slate-700 border-slate-600" />
                  <span className="text-slate-300">{val ? 'On' : 'Off'}</span>
                </label>
              ) : (
                <input type="number" className="input w-full" value={val as any} onChange={(e) => setConfig({ ...config, [key]: parseFloat(e.target.value) || 0 })} />
              )}
            </div>
          ))}
        </div>
        <button onClick={runBacktest} className="btn-primary">Run Backtest</button>
      </div>

      {result && (
        <div className="card space-y-4">
          <h3 className="text-sm font-semibold">Results</h3>
          <div className="grid grid-cols-2 gap-3 text-sm">
            {[
              { label: 'Final Balance', value: `$${(result?.finalBalance ?? 0).toFixed(2)}`, color: (result?.finalBalance ?? 0) >= (result?.initialBalance ?? 0) ? 'text-green-400' : 'text-red-400' },
              { label: 'Total PnL', value: `${(result?.totalPnlPercent ?? 0) >= 0 ? '+' : ''}${(result?.totalPnlPercent ?? 0).toFixed(1)}%`, color: (result?.totalPnl ?? 0) >= 0 ? 'text-green-400' : 'text-red-400' },
              { label: 'Win Rate', value: `${(result?.winRate ?? 0).toFixed(1)}%`, color: (result?.winRate ?? 0) >= 50 ? 'text-green-400' : 'text-red-400' },
              { label: 'Total Trades', value: (result?.totalTrades ?? 0).toString(), color: 'text-slate-200' },
              { label: 'Max Drawdown', value: `${(result?.maxDrawdownPercent ?? 0).toFixed(1)}%`, color: 'text-red-400' },
              { label: 'Avg PnL/Trade', value: `$${(result?.avgPnl ?? 0).toFixed(2)}`, color: (result?.avgPnl ?? 0) >= 0 ? 'text-green-400' : 'text-red-400' },
            ].map((s) => (
              <div key={s.label} className="flex justify-between p-2 bg-slate-800/30 rounded">
                <span className="text-slate-400">{s.label}</span>
                <span className={`font-mono font-semibold ${s.color}`}>{s.value}</span>
              </div>
            ))}
          </div>
          {result.trades.length > 0 && (
            <div>
              <h4 className="text-xs font-semibold text-slate-400 mb-2 uppercase">Trades</h4>
              <div className="space-y-1 max-h-40 overflow-auto">
                {result.trades.map((t: any) => (
                  <div key={t.id} className="flex justify-between text-xs py-1 border-b border-slate-700/50">
                    <span>{t.token_symbol || t.tokenSymbol}</span>
                    <span className={t.pnl >= 0 ? 'text-green-400' : 'text-red-400'}>
                      ${t.pnl.toFixed(2)}
                    </span>
                    <span className="text-slate-500">{t.reason}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

interface CopyConfig {
  enabled: boolean;
  autoExecute: boolean;
  minWallets: number;
  windowMs: number;
  positionSizeUsd: number;
  maxSlippagePct: number;
  scanBeforeBuy: boolean;
  triggerTtlMs: number;
}

interface CopyTrigger {
  tokenAddress: string;
  walletCount: number;
  wallets: string[];
  totalBuyAmount: number;
  timestamp: number;
  executed: boolean;
  failed: boolean;
}

function CopyTradingPanel({ addToast }: { addToast: (t: { title: string; body: string; type: string }) => void }) {
  const [config, setConfig] = useState<CopyConfig | null>(null);
  const [triggers, setTriggers] = useState<CopyTrigger[]>([]);
  const [confirmAutoExec, setConfirmAutoExec] = useState(false);
  const [configError, setConfigError] = useState<string | null>(null);
  const [triggersError, setTriggersError] = useState<string | null>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    window.apex.copy.getConfig().then((d) => setConfig(d as CopyConfig)).catch((err: unknown) => setConfigError(String(err)));
    window.apex.copy.getTriggers().then((d) => setTriggers(d as CopyTrigger[])).catch((err: unknown) => setTriggersError(String(err)));
  }, []);

  if (configError && triggersError) return <div className="p-4 text-red-400 bg-red-900/20 border border-red-800/50 rounded">{configError || triggersError}</div>;

  if (!config) return (
    <div className="space-y-4 p-4 animate-pulse">
      <div className="h-6 bg-slate-800 rounded w-48" />
      <div className="grid grid-cols-2 gap-4">
        <div className="h-32 bg-slate-800 rounded" />
        <div className="h-32 bg-slate-800 rounded" />
        <div className="h-32 bg-slate-800 rounded" />
        <div className="h-32 bg-slate-800 rounded" />
      </div>
    </div>
  );

  const update = (partial: Record<string, unknown>) => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      window.apex.copy.setConfig(partial).then((d) => setConfig(d as CopyConfig)).catch((err: unknown) => {
        addToast({ title: 'Copy Config Error', body: String(err), type: 'error' });
      });
    }, 300);
  };

  return (
    <div className="space-y-6">
      <h3 className="text-lg font-semibold text-white">Copy Trade Engine</h3>

      <div className="grid grid-cols-2 gap-4">
        <div className="card">
          <div className="flex items-center justify-between mb-4">
            <h4 className="text-sm font-medium text-slate-300">Status</h4>
            <button
              onClick={() => update({ enabled: !config.enabled })}
              className={`badge text-xs cursor-pointer ${config.enabled ? 'bg-green-900/50 text-green-400' : 'bg-red-900/50 text-red-400'}`}
            >
              {config.enabled ? 'Enabled' : 'Disabled'}
            </button>
          </div>
          <div className="flex items-center justify-between mb-4">
            <span className="text-sm text-slate-400">Auto-Execute</span>
            <button
              onClick={() => {
                if (!config.autoExecute) {
                  setConfirmAutoExec(true);
                } else {
                  update({ autoExecute: false });
                }
              }}
              className={`badge text-xs cursor-pointer ${config.autoExecute ? 'bg-green-900/50 text-green-400' : 'bg-slate-700 text-slate-400'}`}
            >
              {config.autoExecute ? 'ON' : 'OFF'}
            </button>
          </div>
          {confirmAutoExec && (
            <div className="bg-yellow-900/30 border border-yellow-800/50 rounded p-3 text-xs space-y-2">
              <p className="text-yellow-300">Enable auto-execution? The bot will trade real funds when copy trade conditions are met.</p>
              <div className="flex gap-2">
                <button
                  onClick={() => { update({ autoExecute: true }); setConfirmAutoExec(false); }}
                  className="btn-primary text-xs"
                >
                  Confirm
                </button>
                <button
                  onClick={() => setConfirmAutoExec(false)}
                  className="btn-secondary text-xs"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="card">
          <h4 className="text-sm font-medium text-slate-300 mb-4">Trigger Settings</h4>
          <div className="space-y-3">
            <div>
              <label className="block text-xs text-slate-400 mb-1">Min Wallets ({config.minWallets})</label>
              <input
                type="range" min={1} max={10}
                className="range w-full"
                value={config.minWallets}
                onChange={(e) => update({ minWallets: parseInt(e.target.value) })}
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Window ({(config.windowMs / 1000).toFixed(0)}s)</label>
              <input
                type="range" min={2000} max={60000} step={1000}
                className="range w-full"
                value={config.windowMs}
                onChange={(e) => update({ windowMs: parseInt(e.target.value) })}
              />
            </div>
          </div>
        </div>

        <div className="card">
          <h4 className="text-sm font-medium text-slate-300 mb-4">Execution Settings</h4>
          <div className="space-y-3">
            <div>
              <label className="block text-xs text-slate-400 mb-1">Position Size (${config.positionSizeUsd})</label>
              <input
                type="range" min={5} max={500} step={5}
                className="range w-full"
                value={config.positionSizeUsd}
                onChange={(e) => update({ positionSizeUsd: parseInt(e.target.value) })}
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Max Slippage ({config.maxSlippagePct}%)</label>
              <input
                type="range" min={0.5} max={20} step={0.5}
                className="range w-full"
                value={config.maxSlippagePct}
                onChange={(e) => update({ maxSlippagePct: parseFloat(e.target.value) })}
              />
            </div>
            <div className="flex items-center justify-between">
              <span className="text-sm text-slate-400">Scan Before Buy</span>
              <button
                onClick={() => update({ scanBeforeBuy: !config.scanBeforeBuy })}
                className={`badge text-xs cursor-pointer ${config.scanBeforeBuy ? 'bg-green-900/50 text-green-400' : 'bg-slate-700 text-slate-400'}`}
              >
                {config.scanBeforeBuy ? 'ON' : 'OFF'}
              </button>
            </div>
          </div>
        </div>

        <div className="card">
          <h4 className="text-sm font-medium text-slate-300 mb-4">Recent Triggers</h4>
          {triggers.length === 0 ? (
            <p className="text-xs text-slate-500">No triggers yet. Track wallets to begin.</p>
          ) : (
            <div className="space-y-1 max-h-64 overflow-y-auto">
              {triggers.map((t, i) => (
                <div key={i} className="bg-slate-800/50 rounded p-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-200 font-mono">{t.tokenAddress?.slice(0, 8) ?? '???'}</span>
                    <span className={`${t.executed ? 'text-green-400' : t.failed ? 'text-red-400' : 'text-slate-500'}`}>
                      {t.executed ? 'Executed' : t.failed ? 'Failed' : 'Pending'}
                    </span>
                  </div>
                  <div className="text-slate-500 mt-1">
                    {t.walletCount ?? 0} wallets | ${(t.totalBuyAmount ?? 0).toFixed(0)} total
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <p className="text-xs text-slate-500">
        Track wallets in the Tracking panel, then monitor buy activity. When {config.minWallets}+ tracked wallets buy the same
        token within {(config.windowMs / 1000).toFixed(0)}s, a trigger fires{config.autoExecute ? ' and a trade is auto-executed.' : '.'}
        {config.scanBeforeBuy && ' Contracts are scanned for honeypots before execution.'}
      </p>
    </div>
  );
}

export { Dashboard, PositionsPanel, HistoryPanel, ScannerPanel, CopyTradingPanel, DeployPanel, BacktestPanel };
