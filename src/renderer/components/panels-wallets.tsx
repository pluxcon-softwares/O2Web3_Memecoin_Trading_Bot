import { useState, useEffect } from 'react';

const CHAINS = ['solana', 'ethereum', 'base', 'bsc'];

function WalletPanel() {
  const [address, setAddress] = useState('');
  const [label, setLabel] = useState('');
  const [chain, setChain] = useState('solana');
  const [privateKey, setPrivateKey] = useState('');
  const [importPassword, setImportPassword] = useState('');
  const [showKeyInput, setShowKeyInput] = useState(false);
  const [wallets, setWallets] = useState<any[]>([]);
  const [balances, setBalances] = useState<Record<string, string>>({});
  const [exportPw, setExportPw] = useState('');
  const [exportTarget, setExportTarget] = useState<string | null>(null);
  const [exportResult, setExportResult] = useState<string | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null);

  useEffect(() => { loadWallets(); }, []);

  async function loadWallets() {
    try {
      const w = await window.apex.db.getWallets();
      setWallets(w);
      for (const wk of w as any[]) {
        if (wk.chain === 'solana') {
          try { const b = await window.apex.sidecar.getBalance(wk.address); const lamports = typeof (b as any).balance === 'number' ? (b as any).balance : parseInt((b as any).balance) || 0; setBalances((prev) => ({ ...prev, [wk.id]: `${(lamports / 1e9).toFixed(4)} SOL` })); } catch {}
        } else {
          try { const b = await window.apex.evm.getBalance(wk.chain, wk.address); const raw = (b as any).balance; const wei = typeof raw === 'string' ? BigInt(raw) : BigInt(raw || 0); setBalances((prev) => ({ ...prev, [wk.id]: `${Number(wei) / 1e18} ETH` })); } catch {}
        }
      }
    } catch (err) {
      console.error('Failed to load wallets', err);
    }
  }

  async function addWallet() {
    if (!address) return;
    try {
      const payload: any = { address, label: label || 'My Wallet', chain };
      if (privateKey) {
        payload.privateKey = privateKey;
        if (importPassword) payload.password = importPassword;
      }
      await window.apex.db.addWallet(payload);
      setAddress(''); setLabel(''); setPrivateKey(''); setImportPassword(''); setShowKeyInput(false);
      await loadWallets();
    } catch (err) {
      console.error(err);
    }
  }

  async function handleDelete(id: string) {
    try {
      await window.apex.db.deleteWallet(id);
      setDeleteConfirm(null);
      await loadWallets();
    } catch (err) {
      console.error(err);
    }
  }

  async function handleExport(id: string) {
    if (!exportPw) return;
    try {
      const result = await window.apex.db.exportWallet(id, exportPw);
      if (result.success) {
        setExportResult(result.privateKey!);
      } else {
        console.error(result.error || 'Export failed');
      }
    } catch (err) {
      console.error(err);
    }
  }

  return (
    <div className="space-y-4">
      <div className="card space-y-3">
        <h2 className="text-sm font-semibold">Add Wallet</h2>
        <div className="flex gap-2">
          <input type="text" className="input flex-1" placeholder="Wallet address" value={address} onChange={(e) => setAddress(e.target.value)} />
          <input type="text" className="input w-36" placeholder="Label" value={label} onChange={(e) => setLabel(e.target.value)} />
          <select className="input w-32" value={chain} onChange={(e) => setChain(e.target.value)}>
            {CHAINS.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <button onClick={addWallet} className="btn-primary">Add</button>
        </div>
        <label className="flex items-center gap-2 text-xs text-slate-400">
          <input type="checkbox" checked={showKeyInput} onChange={(e) => setShowKeyInput(e.target.checked)} />
          Import private key (encrypted)
        </label>
        {showKeyInput && (
          <div className="flex gap-2">
            <input type="password" className="input flex-1" placeholder="Private key (hex/bs58)" value={privateKey} onChange={(e) => setPrivateKey(e.target.value)} />
            <input type="password" className="input w-44" placeholder="Encryption password (optional)" value={importPassword} onChange={(e) => setImportPassword(e.target.value)} />
          </div>
        )}
      </div>

      <h2 className="text-lg font-semibold">My Wallets ({wallets.length})</h2>
      {wallets.length === 0 ? (
        <div className="card text-center py-12 text-slate-500 text-sm">No wallets added yet.</div>
      ) : (
        <div className="space-y-2">
          {wallets.map((w: any) => (
            <div key={w.id} className="card">
              <div className="flex items-center justify-between">
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium">{w.label}</p>
                  <p className="text-xs text-slate-400 font-mono truncate">{w.address}</p>
                  <p className="text-xs text-slate-500">{balances[w.id] || '—'}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className={`badge ${w.hasKey ? 'bg-amber-700/50 text-amber-300' : 'bg-slate-700 text-slate-300'}`}>{w.chain}{w.hasKey ? ' 🔑' : ''}</span>
                  <button onClick={() => setExportTarget(w.id)} className="btn-secondary text-xs">Export</button>
                  {deleteConfirm === w.id ? (
                    <div className="flex gap-1">
                      <button onClick={() => handleDelete(w.id)} className="btn-danger text-xs">Confirm</button>
                      <button onClick={() => setDeleteConfirm(null)} className="btn-secondary text-xs">Cancel</button>
                    </div>
                  ) : (
                    <button onClick={() => setDeleteConfirm(w.id)} className="text-red-400 hover:text-red-300 text-xs">Delete</button>
                  )}
                </div>
              </div>
              {exportTarget === w.id && (
                <div className="mt-2 pt-2 border-t border-slate-700 flex gap-2">
                  <input type="password" className="input flex-1 text-xs" placeholder="Enter encryption password" value={exportPw} onChange={(e) => setExportPw(e.target.value)} />
                  <button onClick={() => handleExport(w.id)} className="btn-primary text-xs">Decrypt & Show</button>
                  <button onClick={() => { setExportTarget(null); setExportResult(null); setExportPw(''); }} className="btn-secondary text-xs">Cancel</button>
                </div>
              )}
              {exportResult && exportTarget === w.id && (
                <div className="mt-2 text-xs bg-slate-900 p-2 rounded border border-slate-600 break-all font-mono text-emerald-300">
                  Private Key: {exportResult}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function TrackingPanel({ addToast }: { addToast: (t: { title: string; body: string; type: string }) => void }) {
  const [address, setAddress] = useState('');
  const [label, setLabel] = useState('');
  const [tracked, setTracked] = useState<any[]>([]);
  const [scoringAddr, setScoringAddr] = useState<string | null>(null);

  useEffect(() => { window.apex.tracking.getTracked().then(setTracked).catch(console.error); }, []);

  async function add() {
    if (!address) return;
    try {
      const w: any = await window.apex.tracking.addTracked(address, label || 'Tracked', 'solana');
      if (w?.error) { console.warn('addTracked error:', w.error); return; }
      setTracked(prev => [...prev, w]);
      setAddress('');
      setLabel('');
    } catch (err) {
      console.error(err);
    }
  }

  async function remove(addr: string) {
    try {
      await window.apex.tracking.removeTracked(addr);
      setTracked(tracked.filter((t) => t.address !== addr));
    } catch (err) {
      console.error(err);
    }
  }

  async function checkScore(addr: string) {
    setScoringAddr(addr);
    try {
      const result = await window.apex.tracking.smartScore(addr);
      addToast({ title: 'Smart Score', body: `Score: ${result.score}/100 — ${result.txCount} txns, ${result.activityDays} active days`, type: result.score >= 50 ? 'success' : 'info' });
    } catch (err) {
      addToast({ title: 'Score Check Failed', body: String(err), type: 'error' });
    } finally {
      setScoringAddr(null);
    }
  }

  return (
    <div className="space-y-4">
      <div className="card">
        <h2 className="text-sm font-semibold mb-3">Track Wallet</h2>
        <div className="flex gap-2">
          <input type="text" className="input flex-1" placeholder="Wallet address" value={address} onChange={(e) => setAddress(e.target.value)} />
          <input type="text" className="input w-40" placeholder="Label" value={label} onChange={(e) => setLabel(e.target.value)} />
          <button onClick={add} className="btn-primary">Track</button>
        </div>
      </div>

      <h2 className="text-lg font-semibold">Tracked Wallets ({tracked.length})</h2>
      {tracked.length === 0 ? (
        <div className="card text-center py-12 text-slate-500 text-sm">No wallets being tracked.</div>
      ) : (
        <div className="space-y-2">
          {tracked.map((t: any) => (
            <div key={t.address} className="card flex items-center justify-between">
              <div className="flex-1">
                <p className="text-sm font-medium">{t.label}</p>
                <p className="text-xs text-slate-400 font-mono">{t.address}</p>
                <div className="flex gap-3 mt-1 text-xs text-slate-500">
                  <span>WR: {((t.winRate || 0) * 100).toFixed(0)}%</span>
                  <span>Trades: {t.totalTrades || 0}</span>
                  <span>PnL: ${(t.pnl || 0).toFixed(2)}</span>
                </div>
              </div>
              <div className="flex gap-2">
                <button onClick={() => checkScore(t.address)} disabled={scoringAddr === t.address} className="badge bg-apex-900/50 text-apex-400 border border-apex-800 cursor-pointer disabled:opacity-50 disabled:cursor-wait">
                  {scoringAddr === t.address ? 'Scoring...' : 'Score'}
                </button>
                <button onClick={() => remove(t.address)} className="badge bg-red-900/50 text-red-400 border border-red-800 cursor-pointer">
                  Remove
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function SmartWalletsPanel({ addToast }: { addToast: (t: { title: string; body: string; type: string }) => void }) {
  const [wallets, setWallets] = useState<any[]>([]);
  const [scanning, setScanning] = useState(false);

  useEffect(() => { window.apex.smart.cached().then(setWallets).catch(console.error); }, []);

  async function scan() {
    setScanning(true);
    try {
      const results = await window.apex.smart.scan();
      setWallets(results);
      addToast({ title: 'Smart Wallets', body: `Found ${results.length} smart wallets`, type: results.length > 0 ? 'success' : 'info' });
    } catch (err) {
      console.error(err);
    } finally {
      setScanning(false);
    }
  }

  async function trackWallet(w: any) {
    try {
      await window.apex.tracking.addTracked(w.address, w.label, w.chain);
      addToast({ title: 'Wallet Tracked', body: `${w.label} added to tracking`, type: 'success' });
    } catch (err) {
      console.error(err);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">Smart Wallets</h2>
        <button onClick={scan} disabled={scanning} className="btn-primary text-sm">{scanning ? 'Scanning...' : 'Discover Wallets'}</button>
      </div>
      <p className="text-xs text-slate-400">Analyzes trending tokens on Solana to find early-buyer wallets with high win rates.</p>
      {wallets.length === 0 ? (
        <div className="card text-center py-12 text-slate-500 text-sm">No smart wallets found. Run a discovery scan.</div>
      ) : (
        <div className="space-y-2">
          {wallets.map((w: any, i: number) => (
            <div key={w.address} className="card flex items-center justify-between">
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-medium">{w.label}</span>
                  <span className={`text-xs font-bold ${w.score >= 80 ? 'text-green-400' : w.score >= 50 ? 'text-yellow-400' : 'text-slate-400'}`}>
                    {w.score}/100
                  </span>
                </div>
                <p className="text-xs text-slate-400 font-mono truncate">{w.address}</p>
                <div className="flex gap-3 mt-1 text-xs text-slate-500">
                  <span>Trades: {w.totalTrades}</span>
                  <span>Tokens: {w.tokensHeld?.length || 0}</span>
                  <span>Chain: {w.chain}</span>
                </div>
              </div>
              <button onClick={() => trackWallet(w)} className="badge bg-apex-900/50 text-apex-400 border border-apex-800 cursor-pointer hover:bg-apex-900">
                Track
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function ChainsPanel() {
  const [chains, setChains] = useState<any[]>([]);
  const [gasChain, setGasChain] = useState('ethereum');
  const [gasTo, setGasTo] = useState('');
  const [gasEstimate, setGasEstimate] = useState<string | null>(null);
  const [allowChain, setAllowChain] = useState('ethereum');
  const [allowToken, setAllowToken] = useState('');
  const [allowOwner, setAllowOwner] = useState('');
  const [allowSpender, setAllowSpender] = useState('');
  const [allowResult, setAllowResult] = useState<string | null>(null);
  const [approveAmount, setApproveAmount] = useState('');

  useEffect(() => { window.apex.chains.getAll().then(setChains).catch(console.error); }, []);

  async function checkAllowance() {
    if (!allowToken || !allowOwner || !allowSpender) return;
    try {
      const r = await window.apex.evm.getAllowance(allowChain, allowToken, allowOwner, allowSpender);
      setAllowResult((r as any)?.allowance);
    } catch (err) {
      console.error(err);
    }
  }

  async function buildApprove() {
    if (!allowToken || !allowSpender || !approveAmount) return;
    try {
      const r = await window.apex.evm.buildApproveTx(allowChain, allowToken, allowSpender, approveAmount);
      console.log(`Approve tx built. Data: ${(r as any)?.data?.slice(0, 64)}... Send this to your wallet for signing.`);
    } catch (err) {
      console.error(err);
    }
  }

  async function estimateGas() {
    if (!gasTo) return;
    try {
      const r = await window.apex.evm.estimateGas(gasChain, gasTo, '0x', '0x0');
      setGasEstimate((r as any)?.gasEstimate);
    } catch (err) {
      console.error(err);
    }
  }

  return (
    <div className="space-y-4">
      <h2 className="text-lg font-semibold">Multi-Chain Support</h2>
      <p className="text-xs text-slate-400">Configured blockchain networks with DEX swap support (Uniswap V2/V3, PancakeSwap).</p>

      {/* Chain status cards */}
      <div className="grid gap-3">
        {chains.map((c: any) => (
          <div key={c.id} className="card">
            <div className="flex items-center justify-between mb-2">
              <div>
                <h3 className="text-sm font-semibold">{c.name}</h3>
                <p className="text-xs text-slate-400">{c.type === 'solana' ? 'Solana (Native)' : 'EVM (Compatible)'}</p>
              </div>
              <span className={`badge ${c.enabled ? 'bg-green-900/50 text-green-400 border-green-800' : 'bg-slate-800 text-slate-500 border-slate-700'}`}>
                {c.enabled ? 'Active' : 'Disabled'}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div><span className="text-slate-500">DEX:</span> <span className="text-slate-300">{c.dexName}</span></div>
              <div><span className="text-slate-500">Token:</span> <span className="text-slate-300">{c.nativeToken}</span></div>
              <div className="col-span-2">
                <span className="text-slate-500">RPC:</span>{' '}
                <span className="text-slate-300 font-mono text-[10px] break-all">{c.rpcUrl}</span>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Token Allowance & Approve */}
      <div className="card space-y-3">
        <h3 className="text-sm font-semibold">Token Allowance & Approve</h3>
        <div className="grid grid-cols-2 gap-2">
          <select className="input" value={allowChain} onChange={(e) => setAllowChain(e.target.value)}>
            {chains.filter((c: any) => c.type !== 'solana').map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <input type="text" className="input" placeholder="Token address" value={allowToken} onChange={(e) => setAllowToken(e.target.value)} />
          <input type="text" className="input" placeholder="Owner address" value={allowOwner} onChange={(e) => setAllowOwner(e.target.value)} />
          <input type="text" className="input" placeholder="Spender (router)" value={allowSpender} onChange={(e) => setAllowSpender(e.target.value)} />
        </div>
        <div className="flex gap-2">
          <button onClick={checkAllowance} className="btn-primary text-sm">Check Allowance</button>
          {allowResult !== null && <span className="text-xs text-slate-300 self-center">Allowance: {allowResult}</span>}
        </div>
        <div className="flex gap-2">
          <input type="text" className="input flex-1" placeholder="Amount to approve (wei)" value={approveAmount} onChange={(e) => setApproveAmount(e.target.value)} />
          <button onClick={buildApprove} className="btn-secondary text-sm">Build Approve Tx</button>
        </div>
      </div>

      {/* Gas Estimator */}
      <div className="card space-y-3">
        <h3 className="text-sm font-semibold">Gas Estimator</h3>
        <div className="flex gap-2">
          <select className="input w-32" value={gasChain} onChange={(e) => setGasChain(e.target.value)}>
            {chains.filter((c: any) => c.type !== 'solana').map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <input type="text" className="input flex-1" placeholder="Contract address" value={gasTo} onChange={(e) => setGasTo(e.target.value)} />
          <button onClick={estimateGas} className="btn-primary text-sm">Estimate Gas</button>
          {gasEstimate && <span className="text-xs text-slate-300 self-center">Gas: {gasEstimate}</span>}
        </div>
      </div>
    </div>
  );
}

export { WalletPanel, TrackingPanel, SmartWalletsPanel, ChainsPanel };
