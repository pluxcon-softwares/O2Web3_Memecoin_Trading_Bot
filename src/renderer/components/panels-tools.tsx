import { useState, useEffect, useRef } from 'react';
import { CumulativePnlChart, DailyPnlChart } from './charts';

function AnalyticsPanel() {
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<any>(null);

  useEffect(() => {
    window.apex.analytics.overview().then((r) => { setData(r); setLoading(false); }).catch(() => setLoading(false));
  }, []);

  if (loading) return <div className="flex items-center justify-center py-20"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-apex-500" /></div>;
  if (!data) return <div className="text-center py-20 text-slate-500">No trade data yet.</div>;

  const formatTime = (ms: number) => {
    const h = Math.floor(ms / 3600000);
    const m = Math.floor((ms % 3600000) / 60000);
    return h > 0 ? `${h}h ${m}m` : `${m}m`;
  };

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      <h2 className="text-lg font-semibold text-white">PnL Analytics</h2>

      <div className="grid grid-cols-5 gap-3">
        {[
          { label: 'Total PnL', value: `$${(data?.totalPnl ?? 0).toFixed(2)}`, cls: (data?.totalPnl ?? 0) >= 0 ? 'text-green-400' : 'text-red-400' },
          { label: 'Win Rate', value: `${(data?.winRate ?? 0).toFixed(1)}%`, cls: 'text-emerald-400' },
          { label: 'Total Trades', value: (data?.totalTrades ?? 0).toString(), cls: 'text-blue-400' },
          { label: 'Profit Factor', value: (data?.profitFactor ?? 0) === Infinity ? '∞' : (data?.profitFactor ?? 0).toFixed(2), cls: 'text-purple-400' },
          { label: 'Sharpe Ratio', value: (data?.sharpeRatio ?? 0).toFixed(2), cls: (data?.sharpeRatio ?? 0) >= 1 ? 'text-green-400' : 'text-yellow-400' },
        ].map((s) => (
          <div key={s.label} className="card">
            <p className="text-xs text-slate-400 mb-1">{s.label}</p>
            <p className={`text-xl font-bold ${s.cls}`}>{s.value}</p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-3 gap-4">
        <div className="card">
          <h3 className="text-sm font-semibold text-slate-300 mb-3">Performance</h3>
          <div className="space-y-2 text-sm">
            <div className="flex justify-between"><span className="text-slate-400">Avg Win</span><span className="text-green-400 font-mono">+${data.avgWin.toFixed(2)}</span></div>
            <div className="flex justify-between"><span className="text-slate-400">Avg Loss</span><span className="text-red-400 font-mono">-${data.avgLoss.toFixed(2)}</span></div>
            <div className="flex justify-between"><span className="text-slate-400">Avg Hold</span><span className="text-slate-200 font-mono">{formatTime(data.avgHoldTimeMs)}</span></div>
            <div className="flex justify-between"><span className="text-slate-400">Max Drawdown</span><span className="text-red-400 font-mono">-${data.maxDrawdown.toFixed(2)}</span></div>
            <div className="flex justify-between"><span className="text-slate-400">Wins</span><span className="text-green-400 font-mono">{data.wins}</span></div>
            <div className="flex justify-between"><span className="text-slate-400">Losses</span><span className="text-red-400 font-mono">{data.losses}</span></div>
          </div>
        </div>

        <div className="card">
          <h3 className="text-sm font-semibold text-slate-300 mb-3">PnL by Token</h3>
          {(data?.pnlByToken ?? []).length === 0 ? (
            <p className="text-xs text-slate-500">No data</p>
          ) : (
            <div className="space-y-1 text-sm max-h-48 overflow-y-auto">
              {data.pnlByToken.map((t: any) => (
                <div key={t.token} className="flex justify-between py-1 border-b border-slate-700/30 last:border-0">
                  <span className="text-slate-300">{t.token}</span>
                  <span className={`font-mono ${t.pnl >= 0 ? 'text-green-400' : 'text-red-400'}`}>
                    {t.pnl >= 0 ? '+' : ''}${t.pnl.toFixed(2)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="card">
          <h3 className="text-sm font-semibold text-slate-300 mb-3">Best / Worst</h3>
          <div className="space-y-3">
            <div>
              <p className="text-xs text-slate-500 mb-1">Best Trade</p>
              {data.bestTrade ? (
                <div className="flex justify-between text-sm">
                  <span className="text-slate-300">{data.bestTrade.token}</span>
                  <span className="text-green-400 font-mono">+${data.bestTrade.pnl.toFixed(2)}</span>
                </div>
              ) : <span className="text-xs text-slate-500">N/A</span>}
            </div>
            <div>
              <p className="text-xs text-slate-500 mb-1">Worst Trade</p>
              {data.worstTrade ? (
                <div className="flex justify-between text-sm">
                  <span className="text-slate-300">{data.worstTrade.token}</span>
                  <span className="text-red-400 font-mono">{data.worstTrade.pnl.toFixed(2)}</span>
                </div>
              ) : <span className="text-xs text-slate-500">N/A</span>}
            </div>
          </div>
        </div>
      </div>

      <CumulativePnlChart data={data.cumulativePnl} />
      <DailyPnlChart dailyPnl={data.dailyPnl} />
    </div>
  );
}

function PumpPanel({ addToast }: { addToast: (t: { title: string; body: string; type: string }) => void }) {
  const [tokens, setTokens] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  const scan = async () => {
    setLoading(true);
    try {
      const cached = await window.apex.pump.cached();
      if (cached.length > 0) { setTokens(cached); return; }
      const results = await window.apex.pump.scan();
      setTokens(results);
      addToast({ title: 'Pump Scan', body: `Found ${results.length} new tokens`, type: results.length > 0 ? 'success' : 'info' });
    } catch {
      addToast({ title: 'Scan Error', body: 'Failed to scan pump.fun tokens', type: 'error' });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-4 max-w-6xl mx-auto">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-white">Token Launch Monitor</h2>
        <button onClick={scan} disabled={loading} className="btn-primary text-xs">{loading ? 'Scanning...' : 'Scan Now'}</button>
      </div>

      {tokens.length === 0 ? (
        <div className="text-center py-20 text-slate-500 text-sm">No tokens found. Click Scan Now.</div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {tokens.map((t: any, i: number) => (
            <div key={t.address || i} className="card space-y-2">
              <div className="flex items-center justify-between">
                <div className="min-w-0 flex-1">
                  <p className="font-medium text-slate-200">{t.symbol}</p>
                  <p className="text-xs text-slate-400 truncate max-w-[200px]">{t.name}</p>
                  <p className="text-[10px] font-mono text-slate-500 truncate max-w-[200px] select-all cursor-pointer" title={t.address}>{t.address}</p>
                </div>
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-700 text-slate-300 shrink-0">{t.chain}</span>
              </div>
              <div className="grid grid-cols-2 gap-1 text-xs">
                <div><span className="text-slate-500">Price</span><p className="font-mono text-slate-300">${t.priceUsd?.toFixed(t.priceUsd < 0.001 ? 8 : 6) || '0'}</p></div>
                <div><span className="text-slate-500">Liquidity</span><p className="font-mono text-slate-300">${(t.liquidityUsd || 0).toLocaleString()}</p></div>
                <div><span className="text-slate-500">Volume 24h</span><p className="font-mono text-slate-300">${(t.volume24h || 0).toLocaleString()}</p></div>
                <div><span className="text-slate-500">Market Cap</span><p className="font-mono text-slate-300">${(t.marketCap || 0).toLocaleString()}</p></div>
              </div>
              <div className="flex gap-2 pt-1">
                {t.dexUrl && (
                  <a href={t.dexUrl} target="_blank" rel="noopener noreferrer" className="text-xs text-apex-400 hover:underline">View Chart</a>
                )}
                <button
                  onClick={async () => {
                    try {
                      const res = await window.apex.scan.token(t.address, 'solana');
                      const scanRes = res as any;
                      addToast({ title: 'Scan Result', body: `Score: ${scanRes?.score ?? 'N/A'} — ${scanRes?.isHoneypot ? '⚠️ Honeypot' : '✅ Safe'}`, type: scanRes?.isHoneypot ? 'warning' : 'success' });
                    } catch (err) {
                      console.error(err);
                    }
                  }}
                  className="text-xs text-slate-400 hover:text-white ml-auto"
                >
                  Quick Scan
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function AlertsPanel({ addToast }: { addToast: (t: { title: string; body: string; type: string }) => void }) {
  const [configs, setConfigs] = useState<any[]>([]);

  useEffect(() => { window.apex.alerts.getConfigs().then(setConfigs).catch(console.error); }, []);

  async function updateCfg(index: number, field: string, value: any) {
    const prev = configs;
    const updated = [...configs];
    (updated[index] as any)[field] = value;
    setConfigs(updated);
    try {
      await window.apex.alerts.saveConfigs(updated);
    } catch (err) {
      console.error(err);
      setConfigs(prev);
    }
  }

  async function testAlert(cfg: any) {
    try {
      await window.apex.alerts.test(cfg);
      addToast({ title: 'Test Alert Sent', body: `Check your ${cfg.channel} channel`, type: 'success' });
    } catch (err) {
      console.error(err);
      addToast({ title: 'Test Alert Failed', body: String(err), type: 'error' });
    }
  }

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <h2 className="text-lg font-semibold">Alerts</h2>
      <p className="text-xs text-slate-400">Configure alerts for trade events. Supports Discord, Telegram, and Email (SMTP).</p>
      {configs.map((cfg: any, i: number) => (
        <div key={cfg.channel} className="card space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold capitalize">{cfg.channel}</h3>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={cfg.enabled} onChange={(e) => updateCfg(i, 'enabled', e.target.checked)} className="rounded bg-slate-700 border-slate-600" />
              Enabled
            </label>
          </div>
          {cfg.channel === 'email' ? (
            <div className="space-y-3">
              <input type="text" className="input w-full text-xs font-mono" placeholder="SMTP Host (e.g. smtp.gmail.com)" value={cfg.smtpHost || ''} onChange={(e) => updateCfg(i, 'smtpHost', e.target.value)} />
              <div className="grid grid-cols-2 gap-2">
                <input type="number" className="input w-full text-xs font-mono" placeholder="Port (587)" value={cfg.smtpPort || 587} onChange={(e) => updateCfg(i, 'smtpPort', parseInt(e.target.value) || 587)} />
                <input type="text" className="input w-full text-xs font-mono" placeholder="SMTP User (email@..." value={cfg.smtpUser || ''} onChange={(e) => updateCfg(i, 'smtpUser', e.target.value)} />
              </div>
              <input type="password" className="input w-full text-xs font-mono" placeholder="SMTP Password / App Password" value={cfg.smtpPass || ''} onChange={(e) => updateCfg(i, 'smtpPass', e.target.value)} />
              <input type="text" className="input w-full text-xs font-mono" placeholder="Send alerts to email address" value={cfg.emailTo || ''} onChange={(e) => updateCfg(i, 'emailTo', e.target.value)} />
            </div>
          ) : (
            <input type="text" className="input w-full text-xs font-mono" placeholder="Webhook URL" value={cfg.webhookUrl} onChange={(e) => updateCfg(i, 'webhookUrl', e.target.value)} />
          )}
          <div className="flex flex-wrap gap-2">
            {['buy', 'sell', 'tp', 'sl', 'panic'].map((evt) => (
              <label key={evt} className="flex items-center gap-1 text-xs">
                <input type="checkbox" checked={cfg.notifyOn.includes(evt)} onChange={(e) => {
                  const events = e.target.checked ? [...cfg.notifyOn, evt] : cfg.notifyOn.filter((x: string) => x !== evt);
                  updateCfg(i, 'notifyOn', events);
                }} className="rounded bg-slate-700 border-slate-600" />
                {evt.toUpperCase()}
              </label>
            ))}
          </div>
          <button onClick={() => testAlert(cfg)} disabled={cfg.channel === 'email' ? !cfg.smtpHost || !cfg.emailTo : !cfg.webhookUrl} className="btn-secondary text-xs">Test</button>
        </div>
      ))}
      <div className="card">
        <h3 className="text-sm font-semibold text-slate-300 mb-3">Notification History</h3>
        <NotificationHistory />
      </div>
    </div>
  );
}

function NotificationHistory() {
  const [history, setHistory] = useState<any[]>([]);
  useEffect(() => {
    window.apex.notification.getHistory?.().then(setHistory).catch(() => {});
  }, []);
  if (history.length === 0) return <p className="text-xs text-slate-500">No notifications yet.</p>;
  return (
    <div className="space-y-2 max-h-48 overflow-y-auto text-xs">
      {history.map((n: any, i: number) => (
        <div key={i} className="flex justify-between py-1 border-b border-slate-700/30 last:border-0">
          <span className="text-slate-300">{n.title}: {n.body}</span>
          <span className="text-slate-500">{new Date(n.timestamp).toLocaleTimeString()}</span>
        </div>
      ))}
    </div>
  );
}

function MevPanel({ addToast }: { addToast: (t: { title: string; body: string; type: string }) => void }) {
  const [config, setConfig] = useState<any>(null);
  const [status, setStatus] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        const cfg = await window.apex.mev.getConfig();
        setConfig(cfg);
        await Promise.allSettled([
          window.apex.mev.checkJito().catch(() => {}),
          window.apex.mev.checkFlashbots().catch(() => {}),
        ]);
        const st = await window.apex.mev.getStatus().catch(() => null);
        setStatus(st);
      } catch (err) {
        console.error(err);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  if (loading) return <div className="flex items-center justify-center py-20"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-apex-500" /></div>;
  if (!config) return <div className="text-center py-20 text-slate-500">Failed to load MEV config.</div>;

  const toggle = async (key: string, value: any) => {
    try {
      const updated = await window.apex.mev.updateConfig({ [key]: value });
      setConfig(updated);
      const st = await window.apex.mev.getStatus();
      setStatus(st);
      addToast({ title: 'MEV Config', body: `${key} set to ${value}`, type: 'info' });
    } catch (err) {
      console.error(err);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      <h2 className="text-lg font-semibold text-white">MEV Protection Shield</h2>

      <div className="grid grid-cols-3 gap-4">
        <div className={`card ${status?.jitoAvailable ? 'border-green-700/50' : 'border-red-700/50'}`}>
          <div className="flex items-center gap-2 mb-2">
            <div className={`w-2 h-2 rounded-full ${status?.jitoAvailable ? 'bg-green-500' : 'bg-red-500'}`} />
            <h3 className="text-sm font-semibold text-slate-300">Jito</h3>
          </div>
          <p className="text-xs text-slate-400">Solana MEV protection via Jito Block Engine</p>
          <p className="text-xs mt-2">
            <span className="text-slate-500">Status: </span>
            <span className={status?.jitoAvailable ? 'text-green-400' : 'text-red-400'}>{status?.jitoAvailable ? 'Available' : 'Unreachable'}</span>
          </p>
        </div>
        <div className={`card ${status?.flashbotsAvailable ? 'border-green-700/50' : 'border-yellow-700/50'}`}>
          <div className="flex items-center gap-2 mb-2">
            <div className={`w-2 h-2 rounded-full ${status?.flashbotsAvailable ? 'bg-green-500' : 'bg-yellow-500'}`} />
            <h3 className="text-sm font-semibold text-slate-300">Flashbots</h3>
          </div>
          <p className="text-xs text-slate-400">EVM MEV protection via Flashbots Relay</p>
          <p className="text-xs mt-2">
            <span className="text-slate-500">Status: </span>
            <span className={status?.flashbotsAvailable ? 'text-green-400' : 'text-yellow-400'}>{status?.flashbotsAvailable ? 'Available' : 'Not Connected'}</span>
          </p>
        </div>
        <div className="card">
          <h3 className="text-sm font-semibold text-slate-300 mb-2">24h Bundle Stats</h3>
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div><span className="text-slate-500">Submitted</span><p className="font-mono text-slate-200">{status?.bundleCount24h || 0}</p></div>
            <div><span className="text-slate-500">Landed</span><p className="font-mono text-green-400">{status?.landedBundles24h || 0}</p></div>
            <div><span className="text-slate-500">Failed</span><p className="font-mono text-red-400">{status?.failedBundles24h || 0}</p></div>
            <div><span className="text-slate-500">Avg Tip</span><p className="font-mono text-slate-200">{status?.avgTipLamports?.toLocaleString() || 0} lamports</p></div>
          </div>
        </div>
      </div>

      <div className="card space-y-4">
        <h3 className="text-sm font-semibold text-slate-300">Configuration</h3>

        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm text-slate-200">Jito Bundles</p>
            <p className="text-xs text-slate-400">Submit transactions via Jito Block Engine for MEV protection</p>
          </div>
          <button
            onClick={() => toggle('jitoEnabled', !config.jitoEnabled)}
            className={`px-3 py-1 rounded text-xs font-medium ${config.jitoEnabled ? 'bg-green-900/50 text-green-400 border border-green-800' : 'bg-slate-700 text-slate-400 border border-slate-600'}`}
          >
            {config.jitoEnabled ? 'Enabled' : 'Disabled'}
          </button>
        </div>

        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm text-slate-200">Flashbots (EVM)</p>
            <p className="text-xs text-slate-400">Protect EVM transactions from sandwich attacks</p>
          </div>
          <button
            onClick={() => toggle('flashbotsEnabled', !config.flashbotsEnabled)}
            className={`px-3 py-1 rounded text-xs font-medium ${config.flashbotsEnabled ? 'bg-green-900/50 text-green-400 border border-green-800' : 'bg-slate-700 text-slate-400 border border-slate-600'}`}
          >
            {config.flashbotsEnabled ? 'Enabled' : 'Disabled'}
          </button>
        </div>

        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm text-slate-200">Bundle Mode</p>
            <p className="text-xs text-slate-400">Opportunistic = only when MEV risk detected; Always = bundle every tx</p>
          </div>
          <button
            onClick={() => toggle('bundleMode', config.bundleMode === 'opportunistic' ? 'always' : 'opportunistic')}
            className="px-3 py-1 rounded text-xs font-medium bg-slate-700 text-slate-300 border border-slate-600"
          >
            {config.bundleMode === 'opportunistic' ? 'Opportunistic' : 'Always'}
          </button>
        </div>

        <div>
          <label className="block text-sm text-slate-200 mb-1">Jito Tip (% of tx value)</label>
          <div className="flex items-center gap-2">
            <input
              type="number"
              className="input w-24"
              value={config.jitoTipPercent}
              onChange={(e) => toggle('jitoTipPercent', parseFloat(e.target.value) || 0)}
              step={0.05} min={0} max={5}
            />
            <span className="text-xs text-slate-400">%</span>
          </div>
        </div>

        <div>
          <label className="block text-sm text-slate-200 mb-1">Max Tip (lamports)</label>
          <div className="flex items-center gap-2">
            <input
              type="number"
              className="input w-36"
              value={config.jitoTipCapLamports}
              onChange={(e) => toggle('jitoTipCapLamports', parseInt(e.target.value) || 0)}
              step={1000} min={0}
            />
            <span className="text-xs text-slate-400">lamports (max {((config.jitoTipCapLamports || 0) / 1e9).toFixed(6)} SOL)</span>
          </div>
        </div>
      </div>
    </div>
  );
}

function SniperPanel({ addToast }: { addToast: (t: { title: string; body: string; type: string }) => void }) {
  const [config, setConfig] = useState<any>({ enabled: false, autoStart: false, buyAmountUsd: 50, maxSlippagePct: 15, maxRetries: 3, scanIntervalMs: 10000, minLiquidityUsd: 100, maxTokens: 20, walletId: null, walletRotation: [], autoExecute: false, useJito: false, jitoTipLamports: 10000, checkHoneypot: true, maxHoneypotScore: 40, takeProfitPct: 50, stopLossPct: 30, trailingStopLossPct: 15, checkBalance: true, minSolBalance: 0.01, useWebSocket: true, maxErrorsPerMinute: 10 });
  const [status, setStatus] = useState<any>({ running: false, enabled: false, detectedCount: 0 });
  const [detected, setDetected] = useState<any[]>([]);
  const [positions, setPositions] = useState<any[]>([]);
  const [log, setLog] = useState<any[]>([]);
  const [wallets, setWallets] = useState<any[]>([]);
  const [aggregatePnl, setAggregatePnl] = useState<any>(null);
  const [activeTab, setActiveTab] = useState('positions');
  const [sellAlling, setSellAlling] = useState(false);
  const [toggling, setToggling] = useState(false);
  const [sellingId, setSellingId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const debounceRef = useRef<any>(null);

  useEffect(() => {
    Promise.allSettled([
      window.apex.sniper.getConfig().then(setConfig),
      window.apex.sniper.getStatus().then(setStatus),
      window.apex.sniper.getDetected().then(setDetected),
      window.apex.sniper.getPositions().then(setPositions),
      window.apex.sniper.getLog().then(setLog),
      window.apex.sniper.getAggregatePnl().then(setAggregatePnl),
      window.apex.db.getWallets().then(setWallets),
    ]).finally(() => setLoading(false));
    const iv = setInterval(() => {
      window.apex.sniper.getPositions().then(setPositions).catch(() => {});
      window.apex.sniper.getAggregatePnl().then(setAggregatePnl).catch(() => {});
      window.apex.sniper.getLog().then(setLog).catch(() => {});
    }, 15000);
    return () => clearInterval(iv);
  }, []);

  const refresh = async () => {
    const results = await Promise.allSettled([
      window.apex.sniper.getStatus(),
      window.apex.sniper.getDetected(),
      window.apex.sniper.getPositions(),
      window.apex.sniper.getLog(),
      window.apex.sniper.getAggregatePnl(),
    ]);
    if (results[0].status === 'fulfilled') setStatus(results[0].value);
    if (results[1].status === 'fulfilled') setDetected(results[1].value);
    if (results[2].status === 'fulfilled') setPositions(results[2].value);
    if (results[3].status === 'fulfilled') setLog(results[3].value);
    if (results[4].status === 'fulfilled') setAggregatePnl(results[4].value);
  };

  const toggle = async () => {
    if (toggling) return;
    setToggling(true);
    try {
      const fresh = await window.apex.sniper.getStatus() as { running?: boolean };
      if (fresh.running) {
        await window.apex.sniper.stop();
        addToast({ title: 'Sniper Stopped', body: 'Bot deactivated', type: 'info' });
      } else {
        await window.apex.sniper.start();
        addToast({ title: 'Sniper Started', body: 'Scanning for new token launches...', type: 'success' });
      }
      await refresh();
    } catch { addToast({ title: 'Error', body: 'Failed to toggle sniper', type: 'error' }); }
    finally { setToggling(false); }
  };

  const updateConfig = (key: string, value: any) => {
    const next = { ...config, [key]: value };
    setConfig(next);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(async () => {
      try { await window.apex.sniper.setConfig(next); }
      catch { addToast({ title: 'Error', body: 'Failed to save config', type: 'error' }); }
    }, 300);
  };

  const handleSell = async (positionId: string) => {
    if (sellingId) return;
    setSellingId(positionId);
    try {
      const res: any = await window.apex.sniper.sellPosition(positionId);
      if (res.success) {
        addToast({ title: 'Sold', body: `Position sold. Tx: ${res.signature?.slice(0, 12)}...`, type: 'success' });
        await refresh();
      } else {
        addToast({ title: 'Sell Failed', body: 'Check logs for details', type: 'error' });
      }
    } catch { addToast({ title: 'Sell Error', body: 'Failed to execute sell', type: 'error' }); }
    finally { setSellingId(null); }
  };

  const handleSellAll = async () => {
    if (sellAlling) return;
    if (!window.confirm('Sell ALL open positions? This cannot be undone.')) return;
    setSellAlling(true);
    try {
      const res: any = await window.apex.sniper.sellAll();
      addToast({ title: 'Sell All', body: `Closed ${res.sold} / ${(res.sold || 0) + (res.failed || 0)} positions`, type: res.failed === 0 ? 'success' : 'warning' });
      await refresh();
    } catch { addToast({ title: 'Sell All Error', body: 'Failed to execute sell all', type: 'error' }); }
    finally { setSellAlling(false); }
  };

  return (
    <div className="space-y-4 max-w-6xl mx-auto">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-white">Sniper Bot</h2>
        <div className="flex items-center gap-3">
          {status.health && (
            <span className={`text-[10px] ${status.health.healthy ? 'text-green-400' : 'text-red-400'}`}>
              {status.health.wsConnected ? 'WS●' : ''}
              {!status.health.healthy ? ` ⚠${status.health.errorsLastMinute}e/min` : ''}
            </span>
          )}
          <span className={`text-xs font-medium ${status.running ? 'text-green-400' : 'text-slate-500'}`}>
            {status.running ? '● Running' : '○ Stopped'}
          </span>
          <button onClick={toggle} disabled={toggling} className={`btn-sm ${status.running ? 'btn-danger' : 'btn-primary'}`}>
            {toggling ? '...' : status.running ? 'Stop' : 'Start'}
          </button>
        </div>
      </div>
      <p className="text-xs text-slate-400">Monitors DexScreener for new token launches and auto-buys when liquidity thresholds are met.</p>

      <div className="card space-y-3">
        <h3 className="text-sm font-semibold text-white">Configuration</h3>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div>
            <label className="block text-xs text-slate-400 mb-1">Buy Amount (USD)</label>
            <input type="number" className="input w-full text-sm" value={config.buyAmountUsd} min={1} max={10000}
              onChange={(e) => updateConfig('buyAmountUsd', Math.max(1, parseFloat(e.target.value) || 50))} />
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1">Max Slippage (%)</label>
            <input type="number" className="input w-full text-sm" value={config.maxSlippagePct} min={0.1} max={100} step={0.1}
              onChange={(e) => updateConfig('maxSlippagePct', Math.max(0.1, parseFloat(e.target.value) || 15))} />
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1">Min Liquidity (USD)</label>
            <input type="number" className="input w-full text-sm" value={config.minLiquidityUsd} min={0} step={10}
              onChange={(e) => updateConfig('minLiquidityUsd', parseFloat(e.target.value) || 0)} />
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1">Max Tokens</label>
            <input type="number" className="input w-full text-sm" value={config.maxTokens} min={1} max={100}
              onChange={(e) => updateConfig('maxTokens', Math.max(1, parseInt(e.target.value) || 20))} />
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1">Wallet</label>
            <select className="input w-full text-sm" value={config.walletId || ''}
              onChange={(e) => updateConfig('walletId', e.target.value || null)}>
              <option value="">No wallet selected</option>
              {wallets.filter((w: any) => w.chain === 'solana').map((w: any) => (
                <option key={w.id} value={w.id}>{w.name || w.address?.slice(0, 8)}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1">Scan Interval (ms)</label>
            <input type="number" className="input w-full text-sm" value={config.scanIntervalMs} min={2000} max={60000} step={1000}
              onChange={(e) => updateConfig('scanIntervalMs', parseInt(e.target.value) || 10000)} />
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1">Jito Tip (lamports)</label>
            <input type="number" className="input w-full text-sm" value={config.jitoTipLamports} min={0} max={10000000} step={1000}
              onChange={(e) => updateConfig('jitoTipLamports', parseInt(e.target.value) || 0)} />
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1">Max Honeypot Score</label>
            <input type="number" className="input w-full text-sm" value={config.maxHoneypotScore} min={1} max={100}
              onChange={(e) => updateConfig('maxHoneypotScore', parseInt(e.target.value) || 40)} />
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1">Take Profit (%)</label>
            <input type="number" className="input w-full text-sm" value={config.takeProfitPct} min={1} max={1000}
              onChange={(e) => updateConfig('takeProfitPct', parseFloat(e.target.value) || 50)} />
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1">Stop Loss (%)</label>
            <input type="number" className="input w-full text-sm" value={config.stopLossPct} min={1} max={100}
              onChange={(e) => updateConfig('stopLossPct', parseFloat(e.target.value) || 30)} />
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1">Min SOL Balance</label>
            <input type="number" className="input w-full text-sm" value={config.minSolBalance} min={0} max={10} step={0.005}
              onChange={(e) => updateConfig('minSolBalance', parseFloat(e.target.value) || 0.01)} />
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1">Trailing SL (%)</label>
            <input type="number" className="input w-full text-sm" value={config.trailingStopLossPct} min={1} max={100}
              onChange={(e) => updateConfig('trailingStopLossPct', parseFloat(e.target.value) || 15)} />
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1">Max Retries</label>
            <input type="number" className="input w-full text-sm" value={config.maxRetries} min={1} max={10}
              onChange={(e) => updateConfig('maxRetries', parseInt(e.target.value) || 3)} />
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1">Max Errors/min</label>
            <input type="number" className="input w-full text-sm" value={config.maxErrorsPerMinute} min={1} max={100}
              onChange={(e) => updateConfig('maxErrorsPerMinute', parseInt(e.target.value) || 10)} />
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1">Wallet Rotation (IDs)</label>
            <select multiple className="input w-full text-sm h-20" value={config.walletRotation || []}
              onChange={(e) => {
                const opts = Array.from(e.target.selectedOptions, o => o.value);
                updateConfig('walletRotation', opts);
              }}>
              {wallets.filter((w: any) => w.chain === 'solana').map((w: any) => (
                <option key={w.id} value={w.id}>{w.name || w.address?.slice(0, 8)}</option>
              ))}
            </select>
          </div>
        </div>
        <div className="flex flex-wrap gap-4 pt-1">
          <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
            <input type="checkbox" className="checkbox" checked={!!config.autoStart}
              onChange={(e) => updateConfig('autoStart', e.target.checked)} />
            Auto-start on app launch
          </label>
          <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
            <input type="checkbox" className="checkbox" checked={!!config.autoExecute}
              onChange={(e) => updateConfig('autoExecute', e.target.checked)} />
            Auto-buy on detection
          </label>
          <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
            <input type="checkbox" className="checkbox" checked={!!config.useJito}
              onChange={(e) => updateConfig('useJito', e.target.checked)} />
            Use Jito bundles (priority)
          </label>
          <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
            <input type="checkbox" className="checkbox" checked={!!config.checkHoneypot}
              onChange={(e) => updateConfig('checkHoneypot', e.target.checked)} />
            Check honeypot
          </label>
          <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
            <input type="checkbox" className="checkbox" checked={!!config.checkBalance}
              onChange={(e) => updateConfig('checkBalance', e.target.checked)} />
            Check SOL balance before buy
          </label>
          <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
            <input type="checkbox" className="checkbox" checked={!!config.useWebSocket}
              onChange={(e) => updateConfig('useWebSocket', e.target.checked)} />
            WebSocket price feed
          </label>
        </div>
      </div>

      <div className="flex gap-2 border-b border-slate-700">
        <button className={`py-2 px-3 text-xs font-medium ${activeTab === 'positions' ? 'text-apex-400 border-b-2 border-apex-500' : 'text-slate-400'}`}
          onClick={() => setActiveTab('positions')}>Positions ({positions.filter((p: any) => p.status === 'open').length})</button>
        <button className={`py-2 px-3 text-xs font-medium ${activeTab === 'detected' ? 'text-apex-400 border-b-2 border-apex-500' : 'text-slate-400'}`}
          onClick={() => setActiveTab('detected')}>Detected ({detected.length})</button>
        <button className={`py-2 px-3 text-xs font-medium ${activeTab === 'log' ? 'text-apex-400 border-b-2 border-apex-500' : 'text-slate-400'}`}
          onClick={() => setActiveTab('log')}>Activity Log ({log.length})</button>
      </div>

      {activeTab === 'positions' && (
        <div className="space-y-3">
          {aggregatePnl && (
            <div className="card flex items-center gap-4 text-xs">
              <span className="text-slate-400">Aggregate PnL</span>
              <span className={`font-bold font-mono ${aggregatePnl.totalPnlUsd >= 0 ? 'text-green-400' : 'text-red-400'}`}>
                {aggregatePnl.totalPnlUsd >= 0 ? '+' : ''}{aggregatePnl.totalPnlPercent.toFixed(1)}% (${aggregatePnl.totalPnlUsd.toFixed(2)})
              </span>
              <span className="text-slate-500">Open: {aggregatePnl.openCount} / Closed: {aggregatePnl.closedCount}</span>
              <span className={`font-mono ${aggregatePnl.openPnlUsd >= 0 ? 'text-green-400' : 'text-red-400'}`}>
                Open: {aggregatePnl.openPnlUsd >= 0 ? '+' : ''}${aggregatePnl.openPnlUsd.toFixed(2)}
              </span>
              <span className={`font-mono ${aggregatePnl.closedPnlUsd >= 0 ? 'text-green-400' : 'text-red-400'}`}>
                Closed: {aggregatePnl.closedPnlUsd >= 0 ? '+' : ''}${aggregatePnl.closedPnlUsd.toFixed(2)}
              </span>
            </div>
          )}
          {positions.filter((p: any) => p.status === 'open').length > 0 && (
            <div className="flex justify-end">
              <button onClick={handleSellAll} disabled={sellAlling} className="text-xs px-3 py-1.5 rounded bg-red-900/40 text-red-400 hover:bg-red-800/60">
                {sellAlling ? 'Selling All...' : 'Sell All Open'}
              </button>
            </div>
          )}
          {positions.length === 0 ? (
            <div className="card text-center py-12 text-slate-500 text-sm">No positions yet. Enable auto-buy to start acquiring positions.</div>
          ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {positions.map((p: any) => (
              <div key={p.id} className={`card space-y-2 ${p.status === 'closed' ? 'opacity-60' : ''}`}>
                <div className="flex items-center justify-between">
                  <div>
                    <p className="font-medium text-slate-200">{p.symbol}</p>
                    <p className="text-xs text-slate-400 truncate max-w-[180px]">{p.name}</p>
                  </div>
                  <span className={`text-[10px] px-1.5 py-0.5 rounded ${p.status === 'open' ? 'bg-green-900/40 text-green-400' : 'bg-slate-700 text-slate-400'}`}>
                    {p.status === 'open' ? 'Open' : 'Closed'}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-1 text-xs">
                  <div><span className="text-slate-500">Entry</span><p className="font-mono text-slate-300">${p.entryPrice?.toFixed(p.entryPrice < 0.001 ? 8 : 6) || '0'}</p></div>
                  <div><span className="text-slate-500">Current</span><p className="font-mono text-slate-300">${p.currentPrice?.toFixed(p.currentPrice < 0.001 ? 8 : 6) || '0'}</p></div>
                  <div><span className="text-slate-500">Amount</span><p className="font-mono text-slate-300">{p.amount?.toFixed(4) || '0'}</p></div>
                  <div><span className="text-slate-500">Value</span><p className="font-mono text-slate-300">${(p.amountUsd || 0).toFixed(2)}</p></div>
                  <div><span className="text-slate-500">PnL %</span><p className={`font-mono ${p.pnlPercent >= 0 ? 'text-green-400' : 'text-red-400'}`}>{p.pnlPercent >= 0 ? '+' : ''}{p.pnlPercent?.toFixed(1) || '0'}%</p></div>
                  <div><span className="text-slate-500">PnL $</span><p className={`font-mono ${p.pnlUsd >= 0 ? 'text-green-400' : 'text-red-400'}`}>${(p.pnlUsd || 0).toFixed(2)}</p></div>
                </div>
                <div className="flex gap-2 pt-1 items-center">
                  <span className="text-[10px] text-slate-500">{new Date(p.boughtAt).toLocaleString()}</span>
                  {p.status === 'open' && (
                    <button onClick={() => handleSell(p.id)} disabled={sellingId !== null} className="text-[10px] px-2 py-1 rounded bg-red-900/40 text-red-400 hover:bg-red-800/60 ml-auto">{sellingId === p.id ? '...' : 'Sell'}</button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
        </div>
      )}

      {activeTab === 'detected' && (
        detected.length === 0 ? (
          <div className="card text-center py-12 text-slate-500 text-sm">No tokens detected yet. Start the sniper to begin scanning.</div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {detected.map((t: any, i: number) => (
              <div key={`${t.address}-${t.detectedAt || i}`} className="card space-y-2">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="font-medium text-slate-200">{t.symbol}</p>
                    <p className="text-xs text-slate-400 truncate max-w-[200px]">{t.name}</p>
                  </div>
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-700 text-slate-300">{t.chain}</span>
                </div>
                <div className="grid grid-cols-2 gap-1 text-xs">
                  <div><span className="text-slate-500">Price</span><p className="font-mono text-slate-300">${t.priceUsd?.toFixed(t.priceUsd < 0.001 ? 8 : 6) || '0'}</p></div>
                  <div><span className="text-slate-500">Liquidity</span><p className="font-mono text-slate-300">${(t.liquidityUsd || 0).toLocaleString()}</p></div>
                  <div><span className="text-slate-500">Volume 24h</span><p className="font-mono text-slate-300">${(t.volume24h || 0).toLocaleString()}</p></div>
                  <div><span className="text-slate-500">Market Cap</span><p className="font-mono text-slate-300">${(t.marketCap || 0).toLocaleString()}</p></div>
                </div>
                <div className="flex gap-2 pt-1">
                  {t.dexUrl && (
                    <a href={t.dexUrl} target="_blank" rel="noopener noreferrer" className="text-xs text-apex-400 hover:underline">View Chart</a>
                  )}
                  <span className="text-[10px] text-slate-500 ml-auto">
                    {new Date(t.detectedAt).toLocaleTimeString()}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )
      )}

      {activeTab === 'log' && (
        log.length === 0 ? (
          <div className="card text-center py-12 text-slate-500 text-sm">No activity yet.</div>
        ) : (
          <div className="space-y-1 max-h-[400px] overflow-y-auto">
            {log.map((entry: any) => (
              <div key={entry.id} className="flex items-center gap-3 px-3 py-2 rounded bg-slate-800/50 text-xs">
                <span className={`shrink-0 w-2 h-2 rounded-full ${
                  entry.type === 'detected' ? 'bg-blue-400' :
                  entry.type === 'bought' ? 'bg-green-400' :
                  entry.type === 'sold' ? 'bg-purple-400' :
                  entry.type === 'skipped' ? 'bg-yellow-400' :
                  entry.type === 'info' ? 'bg-slate-400' : 'bg-red-400'
                }`} />
                <span className="text-slate-500 shrink-0">{new Date(entry.timestamp).toLocaleTimeString()}</span>
                <span className="font-medium text-slate-300 shrink-0">{entry.symbol}</span>
                <span className="text-slate-400 truncate">{entry.message}</span>
              </div>
            ))}
          </div>
        )
      )}
    </div>
  );
}

export { AnalyticsPanel, PumpPanel, AlertsPanel, MevPanel, NotificationHistory, SniperPanel };
