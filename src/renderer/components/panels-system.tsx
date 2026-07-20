import { useState, useEffect } from 'react';

function PerfPanel() {
  const [latency, setLatency] = useState<Record<string, { avg: number; p95: number; count: number }>>({});
  const [rpcStats, setRpcStats] = useState<any[]>([]);

  useEffect(() => {
    loadStats();
    const interval = setInterval(loadStats, 5000);
    return () => clearInterval(interval);
  }, []);

  async function loadStats() {
    try {
      const l = await window.apex.perf.latency();
      if (l) setLatency(l);
      const r = await window.apex.perf.rpcStats();
      if (r) setRpcStats(r);
    } catch (err) {
      console.error(err);
    }
  }

  return (
    <div className="space-y-6 max-w-2xl mx-auto">
      <h2 className="text-lg font-semibold">Performance</h2>

      <div className="card">
        <h3 className="text-sm font-semibold mb-3">Sidecar Latency (ms)</h3>
        {Object.keys(latency).length === 0 ? (
          <p className="text-sm text-slate-500">No data yet. Execute some operations first.</p>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-slate-400 border-b border-slate-700">
                <th className="pb-2 font-medium">Method</th>
                <th className="pb-2 font-medium">Avg</th>
                <th className="pb-2 font-medium">P95</th>
                <th className="pb-2 font-medium">Calls</th>
              </tr>
            </thead>
            <tbody>
              {Object.entries(latency).map(([method, stats]) => (
                <tr key={method} className="border-b border-slate-800/50">
                  <td className="py-2 text-slate-200 font-mono text-xs">{method}</td>
                  <td className={`py-2 font-mono ${stats.avg > 1000 ? 'text-red-400' : stats.avg > 500 ? 'text-yellow-400' : 'text-green-400'}`}>
                    {stats.avg}ms
                  </td>
                  <td className={`py-2 font-mono ${stats.p95 > 2000 ? 'text-red-400' : stats.p95 > 1000 ? 'text-yellow-400' : 'text-green-400'}`}>
                    {stats.p95}ms
                  </td>
                  <td className="py-2 text-slate-400">{stats.count}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div className="card">
        <h3 className="text-sm font-semibold mb-3">RPC Connections</h3>
        {rpcStats.length === 0 ? (
          <p className="text-sm text-slate-500">No RPC connections.</p>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-slate-400 border-b border-slate-700">
                <th className="pb-2 font-medium">Chain</th>
                <th className="pb-2 font-medium">Status</th>
                <th className="pb-2 font-medium">Latency</th>
                <th className="pb-2 font-medium">Subscriptions</th>
              </tr>
            </thead>
            <tbody>
              {rpcStats.map((rpc: any) => (
                <tr key={rpc.chain} className="border-b border-slate-800/50">
                  <td className="py-2 text-slate-200">{rpc.chain}</td>
                  <td className={`py-2 ${rpc.connected ? 'text-green-400' : 'text-red-400'}`}>
                    {rpc.connected ? 'Connected' : 'Disconnected'}
                  </td>
                  <td className="py-2 font-mono text-slate-300">
                    {rpc.latencyMs > 0 ? `${rpc.latencyMs.toFixed(0)}ms` : '-'}
                  </td>
                  <td className="py-2 text-slate-400">{rpc.subscribed}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <button onClick={() => window.apex.perf.clearCache().catch(console.error)} className="btn-secondary text-sm">
        Clear Sidecar Cache
      </button>
    </div>
  );
}

function SettingsPanel({ addToast }: { addToast: (t: { title: string; body: string; type: string }) => void }) {
  const [rpcUrls, setRpcUrls] = useState<string[]>(['']);
  const [jitoUrl, setJitoUrl] = useState('');
  const [rpcConnected, setRpcConnected] = useState(false);
  const [rpcConnecting, setRpcConnecting] = useState(false);
  const [rpcTesting, setRpcTesting] = useState<Record<number, boolean>>({});
  const [rpcHealthy, setRpcHealthy] = useState(false);
  const [activeEndpoints, setActiveEndpoints] = useState<string[]>([]);
  const [paperState, setPaperState] = useState<any>(null);
  const [depositAmount, setDepositAmount] = useState('100');
  const [resetBalance, setResetBalance] = useState('1000');
  const [slippageInput, setSlippageInput] = useState('0.5');
  const [delayInput, setDelayInput] = useState('500');
  const [apiKeys, setApiKeys] = useState<Record<string, string>>({});
  const [keyInputs, setKeyInputs] = useState<Record<string, string>>({});
  const [showKeys, setShowKeys] = useState<Record<string, boolean>>({});
  const [copyCfg, setCopyCfg] = useState<any>(null);
  const [riskCfg, setRiskCfg] = useState<any>({});

  useEffect(() => {
    window.apex.paper.getState().then((s: any) => {
      setPaperState(s);
      if (s) { setSlippageInput(String(s.slippagePct ?? 0.5)); setDelayInput(String(s.tradeDelayMs ?? 500)); }
    }).catch(console.error);
    window.apex.config.getSolanaEndpoints().then((eps) => {
      setRpcUrls(eps.rpcs.length > 0 ? eps.rpcs : ['']);
      setJitoUrl(eps.jito);
    }).catch(console.error);
    refreshEndpoints();
    loadKeys();
    loadCopyCfg();
    loadRiskCfg();
  }, []);

  useEffect(() => {
    const poll = setInterval(refreshEndpoints, 10000);
    return () => clearInterval(poll);
  }, []);

  async function loadCopyCfg() {
    try {
      const cfg = await window.apex.copy.getConfig();
      setCopyCfg(cfg);
    } catch (err) {
      console.error(err);
    }
  }

  async function loadRiskCfg() {
    try {
      const keys = ['risk.take_profit_pct', 'risk.stop_loss_pct', 'risk.trailing_stop_pct', 'risk.position_size_sol'];
      const vals: Record<string, any> = {};
      for (const k of keys) {
        const v = await window.apex.config.get(k);
        vals[k] = v !== null && v !== undefined ? v : undefined;
      }
      setRiskCfg(vals);
    } catch (err) {
      console.error(err);
    }
  }

  async function loadKeys() {
    if (!window.apex.keys) { return; }
    try {
      const keys = await window.apex.keys.getAll();
      const map: Record<string, string> = {};
      for (const k of keys as any[]) {
        const service = k.service || (k.key && k.key.replace('api_key.', ''));
        if (service) {
          map[service] = k.value;
        }
      }
      setApiKeys(map);
    } catch (err) {
      console.error(err);
    }
  }

  async function saveKey(service: string) {
    const val = keyInputs[service];
    if (!val) return;
    try {
      const result = await window.apex.keys.set(service, val);
      if (!result?.success) { addToast({ title: 'API Key Error', body: `Failed to save ${service} key`, type: 'error' }); return; }
      setApiKeys((prev) => ({ ...prev, [service]: '********' }));
      setKeyInputs((prev) => ({ ...prev, [service]: '' }));
      setShowKeys((prev) => ({ ...prev, [service]: false }));
      addToast({ title: 'API Key', body: `${service} key saved`, type: 'success' });
    } catch (err) {
      addToast({ title: 'API Key Error', body: `Failed to save ${service} key`, type: 'error' });
    }
  }

  async function deleteKey(service: string) {
    try {
      await window.apex.keys.delete(service);
      setApiKeys((prev) => { const p = { ...prev }; delete p[service]; return p; });
    } catch (err) {
      console.error(err);
    }
  }

  function updateRpc(index: number, value: string) {
    setRpcUrls(prev => {
      const next = [...prev];
      next[index] = value;
      return next;
    });
  }

  function addRpc() {
    setRpcUrls(prev => [...prev, '']);
  }

  function removeRpc(index: number) {
    setRpcUrls(prev => prev.filter((_, i) => i !== index));
  }

  function moveRpc(index: number, direction: -1 | 1) {
    const target = index + direction;
    if (target < 0 || target >= rpcUrls.length) return;
    setRpcUrls(prev => {
      const next = [...prev];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  }

  async function refreshEndpoints() {
    try {
      const eps = await window.apex.config.getSolanaEndpoints();
      if (eps) {
        const list = [...eps.rpcs];
        if (eps.jito) list.push(`Jito: ${eps.jito}`);
        setActiveEndpoints(list);
        setRpcConnected(true);
        const stats: any[] = await window.apex.perf.rpcStats();
        setRpcHealthy(stats?.some((s: any) => s.status === 'connected'));
      }
    } catch { setActiveEndpoints([]); }
  }

  async function handleTestRpc(index: number) {
    const url = rpcUrls[index];
    if (!url) return;
    setRpcTesting(prev => ({ ...prev, [index]: true }));
    try {
      const result = await window.apex.rpc.test(url);
      if (result.reachable) {
        addToast({ title: 'RPC', body: `#${index + 1} ${url} — reachable`, type: 'success' });
      } else {
        addToast({ title: 'RPC', body: `#${index + 1} ${url} — ${result.error || 'unreachable'}`, type: 'error' });
      }
    } catch (err: any) {
      addToast({ title: 'RPC Error', body: err?.message || 'Test failed', type: 'error' });
    }
    setRpcTesting(prev => ({ ...prev, [index]: false }));
  }

  async function handleSave() {
    setRpcConnecting(true);
    try {
      const cleaned = rpcUrls.filter(u => u.trim().length > 0);
      await window.apex.config.setSolanaEndpoints(cleaned.length > 0 ? cleaned : undefined, jitoUrl || undefined);
      await refreshEndpoints();
      addToast({ title: 'RPC', body: 'Endpoints saved', type: 'success' });
    } catch (err: any) {
      addToast({ title: 'RPC Error', body: err?.message || 'Save failed', type: 'error' });
    }
    setRpcConnecting(false);
  }

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div>
        <h2 className="text-lg font-semibold mb-4">RPC Configuration</h2>
        <div className="card space-y-4">
          <div className="space-y-2">
            <label className="block text-sm text-slate-400">RPC URLs (failover order)</label>
            {rpcUrls.map((url, i) => (
              <div key={i} className="flex gap-1 items-center">
                <span className="text-xs text-slate-500 w-5">{i + 1}.</span>
                <input
                  type="text"
                  className="input flex-1 text-xs"
                  placeholder="https://api.mainnet-beta.solana.com"
                  value={url}
                  onChange={(e) => updateRpc(i, e.target.value)}
                />
                <button onClick={() => moveRpc(i, -1)} disabled={i === 0} className="btn-secondary text-xs px-1.5 py-0.5" title="Move up">↑</button>
                <button onClick={() => moveRpc(i, 1)} disabled={i === rpcUrls.length - 1} className="btn-secondary text-xs px-1.5 py-0.5" title="Move down">↓</button>
                <button onClick={() => handleTestRpc(i)} disabled={rpcTesting[i] || !url} className="btn-secondary text-xs px-2 py-0.5">
                  {rpcTesting[i] ? '...' : 'Test'}
                </button>
                <button onClick={() => removeRpc(i)} disabled={rpcUrls.length <= 1} className="btn-danger text-xs px-1.5 py-0.5" title="Remove">✕</button>
              </div>
            ))}
            <button onClick={addRpc} className="btn-secondary text-xs">+ Add RPC URL</button>
          </div>
          <div>
            <label className="block text-sm text-slate-400 mb-1">Jito Block Engine URL</label>
            <input type="text" className="input w-full" placeholder="https://mainnet.block-engine.jito.wtf" value={jitoUrl} onChange={(e) => setJitoUrl(e.target.value)} />
          </div>
          <div className="flex gap-2 items-center">
            <button onClick={handleSave} className="btn-primary" disabled={rpcConnecting}>
              {rpcConnecting ? 'Saving...' : 'Save Endpoints'}
            </button>
            {activeEndpoints.length > 0 && (
              <span className={`text-xs ${rpcHealthy ? 'text-green-400' : 'text-yellow-400'}`}>
                {rpcHealthy ? 'RPC reachable' : 'RPC unreachable'}
              </span>
            )}
          </div>
          {activeEndpoints.length > 0 && (
            <div className="text-xs text-slate-500 space-y-1">
              <p className="text-slate-400 font-medium">Active endpoints (failover order):</p>
              {activeEndpoints.map((e, i) => <p key={i} className="font-mono truncate">{i + 1}. {e}</p>)}
            </div>
          )}
        </div>
      </div>

      {copyCfg && (
        <div>
          <h2 className="text-lg font-semibold mb-4">Copy Trade Settings</h2>
          <div className="card space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm text-slate-400 mb-1">Copy Window (seconds)</label>
                <input type="number" className="input w-full" min={1} max={300} step={1}
                  value={Math.round(copyCfg.windowMs / 1000) || ''}
                  onChange={(e) => setCopyCfg({ ...copyCfg, windowMs: Math.max(1000, (parseInt(e.target.value) || 1) * 1000) })} />
              </div>
              <div>
                <label className="block text-sm text-slate-400 mb-1">Min Wallets to Trigger Buy</label>
                <input type="number" className="input w-full" min={1} max={50}
                  value={copyCfg.minWallets}
                  onChange={(e) => setCopyCfg({ ...copyCfg, minWallets: Math.max(1, parseInt(e.target.value) || 1) })} />
              </div>
              <div>
                <label className="block text-sm text-slate-400 mb-1">Default Slippage (%)</label>
                <input type="number" className="input w-full" min={0} max={100} step={0.5}
                  value={copyCfg.maxSlippagePct}
                  onChange={(e) => setCopyCfg({ ...copyCfg, maxSlippagePct: Math.max(0, parseFloat(e.target.value) || 0) })} />
              </div>
              <div>
                <label className="block text-sm text-slate-400 mb-1">Position Size (USD)</label>
                <input type="number" className="input w-full" min={1} max={10000}
                  value={copyCfg.positionSizeUsd}
                  onChange={(e) => setCopyCfg({ ...copyCfg, positionSizeUsd: Math.max(1, parseFloat(e.target.value) || 1) })} />
              </div>
            </div>
            <div className="flex items-center gap-4">
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={copyCfg.autoExecute}
                  onChange={(e) => setCopyCfg({ ...copyCfg, autoExecute: e.target.checked })} className="rounded bg-slate-700 border-slate-600" />
                <span>Auto-execute copy trades</span>
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={copyCfg.scanBeforeBuy}
                  onChange={(e) => setCopyCfg({ ...copyCfg, scanBeforeBuy: e.target.checked })} className="rounded bg-slate-700 border-slate-600" />
                <span>Scan before buying</span>
              </label>
              <button onClick={async () => {
                try {
                  await window.apex.copy.setConfig(copyCfg);
                  addToast({ title: 'Copy Config', body: 'Settings saved', type: 'success' });
                } catch (err) {
                  addToast({ title: 'Copy Config Error', body: String(err), type: 'error' });
                }
              }} className="btn-primary text-xs">Save</button>
            </div>
          </div>
        </div>
      )}

      <div>
        <h2 className="text-lg font-semibold mb-4">Risk Management</h2>
        <div className="card space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm text-slate-400 mb-1">Take Profit (%)</label>
              <input type="number" className="input w-full" value={riskCfg['risk.take_profit_pct'] ?? 100}
                onChange={(e) => setRiskCfg({ ...riskCfg, 'risk.take_profit_pct': parseFloat(e.target.value) || 0 })} />
            </div>
            <div>
              <label className="block text-sm text-slate-400 mb-1">Stop Loss (%)</label>
              <input type="number" className="input w-full" value={riskCfg['risk.stop_loss_pct'] ?? 30}
                onChange={(e) => setRiskCfg({ ...riskCfg, 'risk.stop_loss_pct': parseFloat(e.target.value) || 0 })} />
            </div>
            <div>
              <label className="block text-sm text-slate-400 mb-1">Trailing Stop (%)</label>
              <input type="number" className="input w-full" value={riskCfg['risk.trailing_stop_pct'] ?? 15} step={1}
                onChange={(e) => setRiskCfg({ ...riskCfg, 'risk.trailing_stop_pct': parseFloat(e.target.value) || 0 })} />
            </div>
            <div>
              <label className="block text-sm text-slate-400 mb-1">Position Size (SOL)</label>
              <input type="number" className="input w-full" value={riskCfg['risk.position_size_sol'] ?? 0.1} step={0.01}
                onChange={(e) => setRiskCfg({ ...riskCfg, 'risk.position_size_sol': parseFloat(e.target.value) || 0 })} />
            </div>
          </div>
          <button onClick={async () => {
            for (const [k, v] of Object.entries(riskCfg)) {
              if (v !== undefined && v !== null) {
                await window.apex.config.set(k, String(v));
              }
            }
            addToast({ title: 'Risk Config', body: 'Settings saved', type: 'success' });
          }} className="btn-primary text-xs">Save Risk Settings</button>
        </div>
      </div>

      <div>
        <h2 className="text-lg font-semibold mb-4">API Keys</h2>
        <div className="card space-y-3">
          <p className="text-xs text-slate-400">Manage API keys for external services. Stored encrypted in local database.</p>
          {['helius', 'quicknode', 'jito', 'goplus'].map((service) => (
            <div key={service} className="flex items-center gap-2">
              <span className="text-sm w-28 capitalize text-slate-300">{service}</span>
              {apiKeys[service] ? (
                <>
                  <span className="text-xs text-green-400 flex-1">Saved</span>
                  <button onClick={() => deleteKey(service)} className="btn-danger text-xs">Remove</button>
                </>
              ) : (
                <>
                  <input
                    type={showKeys[service] ? 'text' : 'password'}
                    className="input flex-1 text-xs"
                    placeholder="Enter API key..."
                    value={keyInputs[service] || ''}
                    onChange={(e) => setKeyInputs((prev) => ({ ...prev, [service]: e.target.value }))}
                  />
                  <button onClick={() => setShowKeys((prev) => ({ ...prev, [service]: !prev[service] }))} className="btn-secondary text-xs">
                    {showKeys[service] ? 'Hide' : 'Show'}
                  </button>
                  <button onClick={() => saveKey(service)} className="btn-primary text-xs">Save</button>
                </>
              )}
            </div>
          ))}
        </div>
      </div>

      {paperState && (
        <div>
          <h2 className="text-lg font-semibold mb-4">Paper Trading</h2>
          <div className="card space-y-4">
            <div className="grid grid-cols-2 gap-4 text-sm">
              <div>
                <span className="text-slate-400">Mode</span>
                <p className={`font-semibold ${paperState.mode === 'paper' ? 'text-green-400' : 'text-red-400'}`}>
                  {paperState.mode === 'paper' ? 'Paper Trading' : 'Live Trading'}
                </p>
              </div>
              <div>
                <span className="text-slate-400">Balance</span>
                <p className="font-semibold text-slate-200">${paperState.balance.toFixed(2)}</p>
              </div>
              <div>
                <span className="text-slate-400">PnL</span>
                <p className={`font-semibold ${paperState.pnl >= 0 ? 'text-green-400' : 'text-red-400'}`}>
                  ${paperState.pnl.toFixed(2)} ({paperState.pnlPercent >= 0 ? '+' : ''}{paperState.pnlPercent.toFixed(1)}%)
                </p>
              </div>
              <div>
                <span className="text-slate-400">Trades</span>
                <p className="font-semibold text-slate-200">{paperState.closedTrades} closed / {paperState.openTrades} open</p>
              </div>
            </div>

            <div className="flex gap-2 items-end">
              <div className="flex-1">
                <label className="block text-xs text-slate-400 mb-1">Deposit</label>
                <div className="flex gap-2">
                  <input type="number" className="input w-32" value={depositAmount} onChange={(e) => setDepositAmount(e.target.value)} />
                  <button onClick={async () => {
                    try {
                      await window.apex.paper.deposit(parseFloat(depositAmount) || 0);
                      const ps = await window.apex.paper.getState();
                      setPaperState(ps);
                    } catch (err) {
                      console.error(err);
                    }
                  }} className="btn-primary text-xs">Deposit</button>
                </div>
              </div>
              <div className="flex-1">
                <label className="block text-xs text-slate-400 mb-1">Reset Balance</label>
                <div className="flex gap-2">
                  <input type="number" className="input w-32" value={resetBalance} onChange={(e) => setResetBalance(e.target.value)} />
                  <button onClick={async () => {
                    try {
                      await window.apex.paper.reset(parseFloat(resetBalance) || 1000);
                      const ps = await window.apex.paper.getState();
                      setPaperState(ps);
                    } catch (err) {
                      console.error(err);
                    }
                  }} className="btn-danger text-xs">Reset</button>
                </div>
              </div>
            </div>

            <div className="pt-2 border-t border-slate-700 grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs text-slate-400 mb-1">Simulated Slippage (%)</label>
                <div className="flex gap-2">
                  <input type="number" className="input flex-1" value={slippageInput} onChange={(e) => setSlippageInput(e.target.value)} step={0.1} min={0} max={100} />
                  <button onClick={async () => {
                    try {
                      await window.apex.paper.setSlippage(parseFloat(slippageInput) || 0);
                      const ps = await window.apex.paper.getState();
                      setPaperState(ps);
                    } catch (err) {
                      console.error(err);
                    }
                  }} className="btn-secondary text-xs">Apply</button>
                </div>
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Trade Delay (ms)</label>
                <div className="flex gap-2">
                  <input type="number" className="input flex-1" value={delayInput} onChange={(e) => setDelayInput(e.target.value)} step={100} min={0} max={30000} />
                  <button onClick={async () => {
                    try {
                      await window.apex.paper.setDelay(parseInt(delayInput) || 0);
                      const ps = await window.apex.paper.getState();
                      setPaperState(ps);
                    } catch (err) {
                      console.error(err);
                    }
                  }} className="btn-secondary text-xs">Apply</button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export { PerfPanel, SettingsPanel };
