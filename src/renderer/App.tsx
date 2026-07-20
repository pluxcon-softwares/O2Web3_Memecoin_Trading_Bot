import { useState, useEffect, useCallback } from 'react';
import O2Web3Logo from './O2Web3Logo.jpg';
import { Dashboard, PositionsPanel, HistoryPanel, ScannerPanel, CopyTradingPanel, DeployPanel, BacktestPanel } from './components/panels-trading';
import { WalletPanel, TrackingPanel, SmartWalletsPanel, ChainsPanel } from './components/panels-wallets';
import { AnalyticsPanel, PumpPanel, AlertsPanel, MevPanel, SniperPanel } from './components/panels-tools';
import { PerfPanel, SettingsPanel } from './components/panels-system';
import ErrorBoundary from './components/ErrorBoundary';
import { createApexApi } from './api-client';

if (typeof window.apex === 'undefined') {
  (window as any).apex = createApexApi();
}

interface Toast {
  id: number;
  title: string;
  body: string;
  type: string;
}

let toastId = 0;

function useToast() {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const addToast = useCallback((t: Omit<Toast, 'id'>) => {
    const id = ++toastId;
    setToasts((prev) => [...prev, { ...t, id }]);
    setTimeout(() => setToasts((prev) => prev.filter((x) => x.id !== id)), 4000);
  }, []);
  return { toasts, addToast };
}

function ToastContainer({ toasts }: { toasts: Toast[] }) {
  if (toasts.length === 0) return null;
  return (
    <div className="fixed bottom-4 right-4 z-50 space-y-2 max-w-sm">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={`px-4 py-3 rounded-lg shadow-lg border text-sm animate-slide-up ${
            t.type === 'error' ? 'bg-red-900/90 border-red-700 text-red-200' :
            t.type === 'success' ? 'bg-green-900/90 border-green-700 text-green-200' :
            t.type === 'warning' ? 'bg-yellow-900/90 border-yellow-700 text-yellow-200' :
            'bg-slate-800/90 border-slate-600 text-slate-200'
          }`}
        >
          <p className="font-semibold">{t.title}</p>
          <p className="text-xs opacity-80">{t.body}</p>
        </div>
      ))}
    </div>
  );
}

function LoginScreen({ onUnlock }: { onUnlock: () => void }) {
  const [password, setPassword] = useState('');
  const [isFirstRun, setIsFirstRun] = useState(false);
  const [checking, setChecking] = useState(true);
  const [error, setError] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [recoveryPhrase, setRecoveryPhrase] = useState('');
  const [showRecovery, setShowRecovery] = useState(false);
  const [recoveryMode, setRecoveryMode] = useState(false);
  const [recoveryInput, setRecoveryInput] = useState('');
  const [recoveryNewPassword, setRecoveryNewPassword] = useState('');
  const [recoveryConfirmed, setRecoveryConfirmed] = useState('');
  const [phraseSaved, setPhraseSaved] = useState(false);

  useEffect(() => {
    window.apex.db.checkAuth().then((res: any) => {
      setIsFirstRun(!res.passwordSet);
      setChecking(false);
    }).catch(() => setChecking(false));
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (isFirstRun && password !== confirmPassword) {
      setError('Passwords do not match');
      return;
    }
    const result: any = await window.apex.db.init(password);
    if (result.success) {
      if (result.firstRun) {
        setRecoveryPhrase(result.recoveryPhrase || '');
        setShowRecovery(true);
        window.apex.notification.send('Welcome', 'O2Web3 is ready. Configure notifications in Settings.');
        return;
      }
      onUnlock();
    } else {
      setError(isFirstRun ? 'Failed to set password' : 'Wrong password');
    }
  };

  const handleRecoverySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (recoveryNewPassword !== recoveryConfirmed) {
      setError('New passwords do not match');
      return;
    }
    const result: any = await window.apex.db.recoverWithPhrase(recoveryInput, recoveryNewPassword);
    if (result.success) {
      onUnlock();
    } else {
      setError('Invalid recovery phrase. Check spelling and try again.');
    }
  };

  const handleFinishRecovery = () => {
    setPhraseSaved(true);
    setShowRecovery(false);
    onUnlock();
  };

  if (checking) {
    return (
      <div className="h-screen flex items-center justify-center bg-slate-950">
        <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-apex-500" />
      </div>
    );
  }

  // Recovery phrase display (shown once after first-time setup)
  if (showRecovery && recoveryPhrase) {
    return (
      <div className="h-screen flex items-center justify-center bg-slate-950">
        <div className="w-full max-w-md mx-auto p-8">
          <div className="text-center mb-6">
            <h1 className="text-2xl font-bold text-white mb-2">Recovery Phrase</h1>
            <p className="text-xs text-slate-400">
              Write down these 12 words in order. Keep them safe and private.
              If you forget your password, this is the <span className="text-yellow-400 font-semibold">only</span> way to recover your vault.
            </p>
          </div>
          <div className="bg-slate-800 border border-slate-700 rounded-lg p-4 mb-4">
            <div className="grid grid-cols-3 gap-2">
              {recoveryPhrase.split(' ').map((word, i) => (
                <div key={i} className="flex items-center gap-1 text-sm">
                  <span className="text-slate-500 w-5 text-right">{i + 1}.</span>
                  <span className="text-white font-mono font-semibold">{word}</span>
                </div>
              ))}
            </div>
          </div>
          <p className="text-xs text-slate-500 mb-4 text-center">
            Screenshots are not safe — anyone with this phrase can access your vault.
          </p>
          <button
            onClick={handleFinishRecovery}
            className="w-full py-3 bg-apex-500 hover:bg-apex-600 text-white font-semibold rounded-lg transition-colors"
          >
            I've saved my recovery phrase
          </button>
        </div>
      </div>
    );
  }

  // Recovery mode (forgot password)
  if (recoveryMode) {
    return (
      <div className="h-screen flex items-center justify-center bg-slate-950">
        <div className="w-full max-w-sm mx-auto p-8">
          <div className="text-center mb-8">
            <img src={O2Web3Logo} className="w-16 h-16 object-contain rounded-xl mx-auto mb-4" alt="O2Web3" />
            <h1 className="text-2xl font-bold text-white">Recover Vault</h1>
            <p className="text-slate-400 text-sm mt-1">Enter your 12-word recovery phrase</p>
          </div>
          <form onSubmit={handleRecoverySubmit} className="space-y-4">
            <div>
              <textarea
                value={recoveryInput}
                onChange={(e) => setRecoveryInput(e.target.value)}
                placeholder="Enter recovery phrase (12 words)"
                rows={3}
                className="w-full px-4 py-3 bg-slate-800 border border-slate-700 rounded-lg text-white text-sm placeholder-slate-500 focus:outline-none focus:border-apex-500"
              />
            </div>
            <div>
              <input
                type="password"
                value={recoveryNewPassword}
                onChange={(e) => setRecoveryNewPassword(e.target.value)}
                placeholder="New master password"
                className="w-full px-4 py-3 bg-slate-800 border border-slate-700 rounded-lg text-white text-sm placeholder-slate-500 focus:outline-none focus:border-apex-500"
              />
            </div>
            <div>
              <input
                type="password"
                value={recoveryConfirmed}
                onChange={(e) => setRecoveryConfirmed(e.target.value)}
                placeholder="Confirm new password"
                className="w-full px-4 py-3 bg-slate-800 border border-slate-700 rounded-lg text-white text-sm placeholder-slate-500 focus:outline-none focus:border-apex-500"
              />
            </div>
            {error && <p className="text-red-400 text-xs text-center">{error}</p>}
            <button
              type="submit"
              className="w-full py-3 bg-apex-500 hover:bg-apex-600 text-white font-semibold rounded-lg transition-colors"
            >
              Recover Vault
            </button>
            <button
              type="button"
              onClick={() => { setRecoveryMode(false); setError(''); }}
              className="w-full py-2 text-sm text-slate-400 hover:text-slate-300 transition-colors"
            >
              Back to login
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="h-screen flex items-center justify-center bg-slate-950">
      <div className="w-full max-w-sm mx-auto p-8">
        <div className="text-center mb-8">
          <img src={O2Web3Logo} className="w-16 h-16 object-contain rounded-xl mx-auto mb-4" alt="O2Web3" />
          <h1 className="text-2xl font-bold text-white">O2Web3</h1>
          <p className="text-slate-400 text-sm mt-1">
            {isFirstRun ? 'Create master password' : 'Enter master password'}
          </p>
        </div>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Master password"
              className="w-full px-4 py-3 bg-slate-800 border border-slate-700 rounded-lg text-white text-sm placeholder-slate-500 focus:outline-none focus:border-apex-500"
              autoFocus
            />
          </div>
          {isFirstRun && (
            <div>
              <input
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Confirm password"
                className="w-full px-4 py-3 bg-slate-800 border border-slate-700 rounded-lg text-white text-sm placeholder-slate-500 focus:outline-none focus:border-apex-500"
              />
            </div>
          )}
          {error && <p className="text-red-400 text-xs text-center">{error}</p>}
          <button
            type="submit"
            className="w-full py-3 bg-apex-500 hover:bg-apex-600 text-white font-semibold rounded-lg transition-colors"
          >
            {isFirstRun ? 'Create Vault' : 'Unlock'}
          </button>
          {!isFirstRun && (
            <div className="text-center">
              <button
                type="button"
                onClick={() => { setRecoveryMode(true); setError(''); }}
                className="text-xs text-slate-500 hover:text-yellow-400 transition-colors"
              >
                Forgot password? Recover with phrase
              </button>
            </div>
          )}
          {!isFirstRun && (
            <p className="text-xs text-slate-600 text-center mt-4 leading-relaxed">
              Tip: Export your wallet private keys from the Wallets panel after logging in.
              Without them, losing your password means losing access to those wallets.
            </p>
          )}
        </form>
      </div>
    </div>
  );
}

function App() {
  const [initialized, setInitialized] = useState(false);
  const [version, setVersion] = useState('');
  const [activeTab, setActiveTab] = useState(() => localStorage.getItem('apex_activeTab') || 'dashboard');

  useEffect(() => { localStorage.setItem('apex_activeTab', activeTab); }, [activeTab]);
  const [positions, setPositions] = useState<any[]>([]);
  const [paperState, setPaperState] = useState<any>(null);
  const { toasts, addToast } = useToast();
  const [locked, setLocked] = useState(false);

  const handleUnlock = useCallback(() => {
    setInitialized(true);
    setLocked(false);
    window.apex.positions.getAll().then(setPositions).catch(() => {});
    window.apex.paper.getState().then(setPaperState).catch(() => {});
    window.apex.app.getVersion().then(setVersion).catch(() => {});
  }, []);

  const handleLock = useCallback(() => {
    window.apex.db.lock().then(() => {
      setInitialized(false);
      setLocked(true);
    });
  }, []);

  const refreshPositions = useCallback(() => {
    window.apex.positions.getAll().then(setPositions);
  }, []);

  const refreshPaperState = useCallback(() => {
    window.apex.paper.getState().then(setPaperState);
  }, []);

  useEffect(() => {
    window.apex.db.checkAuth().then((res: any) => {
      if (res.authenticated) {
        handleUnlock();
      } else {
        setLocked(true);
      }
    }).catch(() => setLocked(true));

    const unsubTrade = window.apex.positions.onTriggered((trade: any) => {
      window.apex.positions.getAll().then(setPositions);
      const msg = trade.side === 'buy' ? `Bought ${trade.tokenSymbol}` : `Sold ${trade.tokenSymbol} (${trade.reason})`;
      addToast({ title: 'Trade Executed', body: msg, type: trade.side === 'buy' ? 'success' : 'warning' });
    });

    const unsubToast = window.apex.notification.onToast((msg) => {
      addToast(msg);
    });

    const unsubLock = window.apex.onSessionLocked(() => {
      setInitialized(false);
      setLocked(true);
    });

    return () => { unsubTrade(); unsubToast(); unsubLock(); };
  }, [handleUnlock, addToast]);

  // Real-time price updates via IPC
  useEffect(() => {
    return window.apex.price.onUpdate((data) => {
      setPositions((prev) =>
        prev.map((p) => {
          const newPrice = data.prices?.[p.tokenAddress as string] ?? data.prices?.SOL;
          if (newPrice && newPrice > 0) {
            const pnlPercent = p.entryPrice > 0 ? ((newPrice - p.entryPrice) / p.entryPrice) * 100 : 0;
            const pnlUsd = (pnlPercent / 100) * p.amountUsd;
            return { ...p, currentPrice: newPrice, pnlPercent, pnlUsd };
          }
          return p;
        })
      );
    });
  }, []);

  // Report user activity to prevent idle lock
  const handleActivity = useCallback(() => {
    window.apex.app.touchActivity();
  }, []);

  if (!initialized || locked) {
    return <LoginScreen onUnlock={handleUnlock} />;
  }

  const navGroups = [
    { label: 'Trading', items: [
      { id: 'positions', label: `Positions (${positions.length})` },
      { id: 'history', label: 'History' },
      { id: 'scanner', label: 'Scanner' },
      { id: 'copy', label: 'Copy Trade' },
    ]},
    { label: 'Wallets', items: [
      { id: 'wallets', label: 'Wallets' },
      { id: 'tracking', label: 'Tracking' },
      { id: 'smart', label: 'Smart Wallets' },
      { id: 'chains', label: 'Chains' },
    ]},
    { label: 'Tools', items: [
      { id: 'deploy', label: 'Deploy' },
      { id: 'backtest', label: 'Backtest' },
      { id: 'analytics', label: 'Analytics' },
      { id: 'pump', label: 'Pump Launch' },
      { id: 'sniper', label: 'Sniper Bot' },
      { id: 'alerts', label: 'Alerts' },
    ]},
    { label: 'System', items: [
      { id: 'mev', label: 'MEV Shield' },
      { id: 'perf', label: 'Performance' },
      { id: 'settings', label: 'Settings' },
    ]},
  ];

  return (
    <div className="h-screen flex flex-col" onPointerDown={handleActivity} onKeyDown={handleActivity}>
      <header className="bg-slate-900 border-b border-slate-800 px-6 py-3 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <img src={O2Web3Logo} className="w-8 h-8 object-contain rounded-lg" alt="O2Web3" />
          <h1 className="text-lg font-semibold text-white">O2Web3</h1>
          <span className="text-xs text-slate-500">v{version}</span>
        </div>
        <div className="flex items-center gap-3">
          {paperState && (
            <div className="flex items-center gap-2">
              <button
                onClick={async () => {
                  const newMode = paperState.mode === 'paper' ? 'live' : 'paper';
                  await window.apex.paper.setMode(newMode);
                  const ps = await window.apex.paper.getState();
                  setPaperState(ps);
                  addToast({ title: 'Trade Mode', body: `Switched to ${newMode} mode`, type: newMode === 'paper' ? 'info' : 'warning' });
                }}
                className={`badge text-xs cursor-pointer border ${
                  paperState.mode === 'paper'
                    ? 'bg-green-900/50 text-green-400 border-green-800'
                    : 'bg-red-900/50 text-red-400 border-red-800'
                }`}
              >
                {paperState.mode === 'paper' ? 'Paper' : 'Live'}
              </button>
              {paperState.mode === 'paper' && (
                <span className="text-xs text-slate-400">${paperState.balance.toFixed(2)}</span>
              )}
            </div>
          )}
          {positions.length > 0 && (
            <button
              onClick={async () => {
                if (confirm('Panic sell ALL positions?')) {
                  await window.apex.positions.panicSell();
                  const p = await window.apex.positions.getAll();
                  setPositions(p);
                  addToast({ title: 'Panic Sell', body: `Sold ${p.length > 0 ? 'some' : 'all'} positions`, type: 'warning' });
                }
              }}
              className="btn-danger text-xs"
            >
              Panic Sell ({positions.length})
            </button>
          )}
          <button onClick={handleLock} className="text-slate-400 hover:text-white text-xs border border-slate-700 rounded px-2 py-1" title="Lock vault">
            Lock
          </button>
        </div>
      </header>

      <nav className="bg-slate-900/50 border-b border-slate-800 px-6">
        <div className="flex gap-4">
          <button onClick={() => setActiveTab('dashboard')}
            className={`py-3 px-1 border-b-2 text-sm font-medium transition-colors ${activeTab === 'dashboard' ? 'border-apex-500 text-apex-400' : 'border-transparent text-slate-400 hover:text-slate-300'}`}>
            Dashboard
          </button>
          {navGroups.map((group) => (
            <div key={group.label} className="relative group">
              <button className={`py-3 px-1 border-b-2 text-sm font-medium transition-colors flex items-center gap-1 ${group.items.some((i) => activeTab === i.id) ? 'border-apex-500 text-apex-400' : 'border-transparent text-slate-400 hover:text-slate-300'}`}>
                {group.label}
                <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" /></svg>
              </button>
              <div className="absolute top-full left-0 mt-0 hidden group-hover:block bg-slate-800 border border-slate-700 rounded-lg shadow-xl py-1 min-w-[140px] z-50">
                {group.items.map((item) => (
                  <button key={item.id} onClick={() => setActiveTab(item.id)}
                    className={`block w-full text-left px-3 py-2 text-sm transition-colors ${activeTab === item.id ? 'text-apex-400 bg-slate-700/50' : 'text-slate-300 hover:bg-slate-700/30'}`}>
                    {item.label}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      </nav>

      <main className="flex-1 overflow-auto p-6">
        <ErrorBoundary>{activeTab === 'dashboard' && <Dashboard addToast={addToast} />}</ErrorBoundary>
        <ErrorBoundary>{activeTab === 'wallets' && <WalletPanel />}</ErrorBoundary>
        <ErrorBoundary>{activeTab === 'tracking' && <TrackingPanel addToast={addToast} />}</ErrorBoundary>
        <ErrorBoundary>{activeTab === 'copy' && <CopyTradingPanel addToast={addToast} />}</ErrorBoundary>
        <ErrorBoundary>{activeTab === 'scanner' && <ScannerPanel addToast={addToast} />}</ErrorBoundary>
        <ErrorBoundary>{activeTab === 'positions' && <PositionsPanel />}</ErrorBoundary>
        <ErrorBoundary>{activeTab === 'history' && <HistoryPanel />}</ErrorBoundary>
        <ErrorBoundary>{activeTab === 'deploy' && <DeployPanel addToast={addToast} />}</ErrorBoundary>
        <ErrorBoundary>{activeTab === 'perf' && <PerfPanel />}</ErrorBoundary>
        <ErrorBoundary>{activeTab === 'alerts' && <AlertsPanel addToast={addToast} />}</ErrorBoundary>
        <ErrorBoundary>{activeTab === 'backtest' && <BacktestPanel addToast={addToast} />}</ErrorBoundary>
        <ErrorBoundary>{activeTab === 'analytics' && <AnalyticsPanel />}</ErrorBoundary>
        <ErrorBoundary>{activeTab === 'pump' && <PumpPanel addToast={addToast} />}</ErrorBoundary>
        <ErrorBoundary>{activeTab === 'sniper' && <SniperPanel addToast={addToast} />}</ErrorBoundary>
        <ErrorBoundary>{activeTab === 'mev' && <MevPanel addToast={addToast} />}</ErrorBoundary>
        <ErrorBoundary>{activeTab === 'smart' && <SmartWalletsPanel addToast={addToast} />}</ErrorBoundary>
        <ErrorBoundary>{activeTab === 'chains' && <ChainsPanel />}</ErrorBoundary>
        <ErrorBoundary>{activeTab === 'settings' && <SettingsPanel addToast={addToast} />}</ErrorBoundary>
      </main>

      <ToastContainer toasts={toasts} />
    </div>
  );
}

export default App;
