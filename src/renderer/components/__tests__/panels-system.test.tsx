import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';

vi.mock('../../O2Web3Logo.jpg', () => ({ default: 'o2web3-logo.jpg' }));

import { PerfPanel, SettingsPanel } from '../panels-system';

beforeEach(() => {
  vi.clearAllMocks();
});

describe('PerfPanel', () => {
  it('loads latency and rpc stats on mount', async () => {
    (window.apex.perf.latency as any).mockResolvedValue({});
    (window.apex.perf.rpcStats as any).mockResolvedValue([]);
    render(<PerfPanel />);
    await waitFor(() => {
      expect(window.apex.perf.latency).toHaveBeenCalled();
      expect(window.apex.perf.rpcStats).toHaveBeenCalled();
    });
  });

  it('shows no data state when empty', async () => {
    (window.apex.perf.latency as any).mockResolvedValue({});
    (window.apex.perf.rpcStats as any).mockResolvedValue([]);
    render(<PerfPanel />);
    await waitFor(() => {
      expect(screen.getByText('No data yet. Execute some operations first.')).toBeInTheDocument();
      expect(screen.getByText('No RPC connections.')).toBeInTheDocument();
    });
  });

  it('displays latency stats', async () => {
    (window.apex.perf.latency as any).mockResolvedValue({
      'checkConnection': { avg: 150, p95: 300, count: 5 },
    });
    (window.apex.perf.rpcStats as any).mockResolvedValue([]);
    render(<PerfPanel />);
    await waitFor(() => {
      expect(screen.getByText('checkConnection')).toBeInTheDocument();
      expect(screen.getByText('150ms')).toBeInTheDocument();
      expect(screen.getByText('300ms')).toBeInTheDocument();
      expect(screen.getByText('5')).toBeInTheDocument();
    });
  });

  it('shows RPC connection stats', async () => {
    (window.apex.perf.latency as any).mockResolvedValue({});
    (window.apex.perf.rpcStats as any).mockResolvedValue([
      { chain: 'solana', rpc: 'mainnet-beta', connected: true, latency: 120, lastCheck: Date.now() },
    ]);
    render(<PerfPanel />);
    await waitFor(() => {
      expect(screen.getByText('solana')).toBeInTheDocument();
      expect(screen.getByText('Connected')).toBeInTheDocument();
    });
  });

  it('clear cache button calls perf.clearCache', async () => {
    (window.apex.perf.latency as any).mockResolvedValue({});
    (window.apex.perf.rpcStats as any).mockResolvedValue([]);
    render(<PerfPanel />);
    const btn = screen.getByText('Clear Sidecar Cache');
    fireEvent.click(btn);
    expect(window.apex.perf.clearCache).toHaveBeenCalled();
  });
});

describe('SettingsPanel', () => {
  const addToast = vi.fn();

  beforeEach(() => {
    (window.apex.paper.getState as any).mockResolvedValue({ mode: 'paper', balance: 10000, slippagePct: 0.5, tradeDelayMs: 500, pnl: 0, pnlPercent: 0 });
    (window.apex.config.getSolanaEndpoints as any).mockResolvedValue({
      rpcs: ['https://api.mainnet-beta.solana.com'],
      jito: 'https://mainnet.block-engine.jito.wtf',
      flashbots: 'https://solana-relay.flashbots.net',
    });
    (window.apex.perf.rpcStats as any).mockResolvedValue([{ chain: 'solana', status: 'connected' }]);
    (window.apex.keys.getAll as any).mockResolvedValue([]);
    (window.apex.copy.getConfig as any).mockResolvedValue({ enabled: true, minWallets: 3, positionSizeUsd: 50, autoExecute: false });
    (window.apex.config.get as any).mockResolvedValue(null);
  });

  it('loads endpoints, paper state, and keys on mount', async () => {
    render(<SettingsPanel addToast={addToast} />);
    await waitFor(() => {
      expect(window.apex.config.getSolanaEndpoints).toHaveBeenCalled();
      expect(window.apex.paper.getState).toHaveBeenCalled();
      expect(window.apex.keys.getAll).toHaveBeenCalled();
    });
  });

  it('displays RPC URLs', async () => {
    render(<SettingsPanel addToast={addToast} />);
    await waitFor(() => {
      const inputs = screen.getAllByDisplayValue('https://api.mainnet-beta.solana.com');
      expect(inputs.length).toBeGreaterThanOrEqual(1);
    });
  });

  it('adds a new RPC URL field', async () => {
    render(<SettingsPanel addToast={addToast} />);
    await waitFor(() => {
      expect(screen.getByText('+ Add RPC URL')).toBeInTheDocument();
    });
    fireEvent.click(screen.getByText('+ Add RPC URL'));
    const inputs = screen.getAllByPlaceholderText(/https?:\/\/.*/);
    expect(inputs.length).toBeGreaterThanOrEqual(2);
  });

  it('tests RPC connection', async () => {
    (window.apex.rpc.test as any).mockResolvedValue({ reachable: true });
    render(<SettingsPanel addToast={addToast} />);
    await waitFor(() => {
      expect(screen.getByText('Test')).toBeInTheDocument();
    });
    const testBtn = screen.getAllByText('Test')[0];
    fireEvent.click(testBtn);
    await waitFor(() => {
      expect(window.apex.rpc.test).toHaveBeenCalled();
    });
  });

  it('saves RPC endpoints', async () => {
    render(<SettingsPanel addToast={addToast} />);
    await waitFor(() => {
      expect(screen.getByText('Save Endpoints')).toBeInTheDocument();
    });
    fireEvent.click(screen.getByText('Save Endpoints'));
    await waitFor(() => {
      expect(window.apex.config.setSolanaEndpoints).toHaveBeenCalled();
    });
  });

  it('displays paper trade state', async () => {
    render(<SettingsPanel addToast={addToast} />);
    await waitFor(() => {
      expect(screen.getAllByDisplayValue('100').length).toBeGreaterThanOrEqual(1);
    });
  });

  it('paper deposit button triggers deposit', async () => {
    (window.apex.paper.deposit as any).mockResolvedValue(true);
    render(<SettingsPanel addToast={addToast} />);
    await waitFor(() => {
      const btns = screen.getAllByRole('button', { name: 'Deposit' });
      expect(btns.length).toBeGreaterThanOrEqual(1);
      fireEvent.click(btns[0]);
    });
    await waitFor(() => {
      expect(window.apex.paper.deposit).toHaveBeenCalled();
    });
  });

  it('paper reset button triggers reset', async () => {
    (window.apex.paper.reset as any).mockResolvedValue(true);
    render(<SettingsPanel addToast={addToast} />);
    await waitFor(() => {
      expect(screen.getByText('Reset')).toBeInTheDocument();
    });
    fireEvent.click(screen.getByText('Reset'));
    await waitFor(() => {
      expect(window.apex.paper.reset).toHaveBeenCalled();
    });
  });

  it('renders API key section', async () => {
    render(<SettingsPanel addToast={addToast} />);
    await waitFor(() => {
      expect(screen.getByText('API Keys')).toBeInTheDocument();
    });
  });

  it('shows copy trade settings section', async () => {
    render(<SettingsPanel addToast={addToast} />);
    await waitFor(() => {
      expect(screen.getByText('Copy Trade Settings')).toBeInTheDocument();
    });
  });
});
