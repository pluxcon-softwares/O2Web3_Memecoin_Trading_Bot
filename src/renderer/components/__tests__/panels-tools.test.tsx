import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';

vi.mock('../../O2Web3Logo.jpg', () => ({ default: 'o2web3-logo.jpg' }));
vi.mock('lightweight-charts', () => {
  const setData = vi.fn();
  const fitContent = vi.fn();
  const chart = {
    addSeries: vi.fn(() => ({ setData })),
    remove: vi.fn(),
    timeScale: () => ({ fitContent, borderColor: undefined }),
    applyOptions: vi.fn(),
  };
  return {
    createChart: vi.fn(() => chart),
    ColorType: { Solid: 'solid' },
    AreaSeries: 'area',
    HistogramSeries: 'histogram',
  };
});

import { AnalyticsPanel, PumpPanel, AlertsPanel, MevPanel, SniperPanel } from '../panels-tools';

const addToast = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
});

describe('AnalyticsPanel', () => {
  it('loads overview on mount', async () => {
    (window.apex.analytics.overview as any).mockResolvedValue({
      totalPnl: 0, totalPnlPercent: 0, totalTrades: 0, wins: 0, losses: 0,
      winRate: 0, avgWin: 0, avgLoss: 0, profitFactor: 0, maxDrawdown: 0,
      avgHoldTimeMs: 0, avgTradePnl: 0, sharpeRatio: 0,
      bestTrade: null, worstTrade: null, pnlByToken: [], dailyPnl: [], cumulativePnl: [],
    });
    render(<AnalyticsPanel />);
    await waitFor(() => {
      expect(window.apex.analytics.overview).toHaveBeenCalled();
    });
  });

  it('shows loading spinner initially', () => {
    (window.apex.analytics.overview as any).mockReturnValue(new Promise(() => {}));
    const { container } = render(<AnalyticsPanel />);
    const spinner = container.querySelector('.animate-spin');
    expect(spinner).toBeInTheDocument();
  });

  it('shows empty state when no data', async () => {
    (window.apex.analytics.overview as any).mockResolvedValue(null);
    render(<AnalyticsPanel />);
    await waitFor(() => {
      expect(screen.getByText('No trade data yet.')).toBeInTheDocument();
    });
  });

  it('displays PnL stats', async () => {
    (window.apex.analytics.overview as any).mockResolvedValue({
      totalPnl: 1250.5, totalPnlPercent: 12.5, totalTrades: 50, wins: 30, losses: 20,
      winRate: 60, avgWin: 100, avgLoss: 50, profitFactor: 3, maxDrawdown: 15,
      avgHoldTimeMs: 7200000, avgTradePnl: 25, sharpeRatio: 1.5,
      bestTrade: { symbol: 'SOL', pnl: 500, pnlPercent: 50 },
      worstTrade: { symbol: 'BONK', pnl: -200, pnlPercent: -30 },
      pnlByToken: [{ symbol: 'SOL', pnl: 800, trades: 20 }],
      dailyPnl: [{ date: '2025-01-01', pnl: 100 }],
      cumulativePnl: [{ time: 1704067200, value: 100 }],
    });
    render(<AnalyticsPanel />);
    await waitFor(() => {
      expect(screen.getByText('$1250.50')).toBeInTheDocument();
      expect(screen.getByText('60.0%')).toBeInTheDocument();
      expect(screen.getByText('50')).toBeInTheDocument();
    });
  });
});

describe('PumpPanel', () => {
  it('renders pump panel and scans on button click', async () => {
    (window.apex.pump.cached as any).mockResolvedValue([]);
    (window.apex.pump.scan as any).mockResolvedValue([]);
    render(<PumpPanel addToast={addToast} />);
    expect(screen.getByText('Token Launch Monitor')).toBeInTheDocument();
    expect(screen.getByText('Scan Now')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Scan Now'));
    await waitFor(() => {
      expect(window.apex.pump.scan).toHaveBeenCalled();
    });
  });
});

describe('AlertsPanel', () => {
  it('loads alert configs on mount', async () => {
    (window.apex.alerts.getConfigs as any).mockResolvedValue([]);
    render(<AlertsPanel addToast={addToast} />);
    await waitFor(() => {
      expect(window.apex.alerts.getConfigs).toHaveBeenCalled();
    });
  });
});

describe('MevPanel', () => {
  it('loads MEV config on mount', async () => {
    (window.apex.mev.getConfig as any).mockResolvedValue({});
    render(<MevPanel addToast={addToast} />);
    await waitFor(() => {
      expect(window.apex.mev.getConfig).toHaveBeenCalled();
    });
  });
});

describe('SniperPanel', () => {
  it('loads sniper config on mount', async () => {
    (window.apex.sniper.getConfig as any).mockResolvedValue({
      enabled: false, buyAmountUsd: 50, maxSlippagePct: 15,
      minLiquidityUsd: 100, maxTokens: 20,
    });
    (window.apex.sniper.getStatus as any).mockResolvedValue({
      running: false, enabled: false, detectedCount: 0, positionCount: 0,
    });
    render(<SniperPanel addToast={addToast} />);
    await waitFor(() => {
      expect(window.apex.sniper.getConfig).toHaveBeenCalled();
      expect(window.apex.sniper.getStatus).toHaveBeenCalled();
    });
  });

  it('calls sniper.start when Start is clicked', async () => {
    (window.apex.sniper.getConfig as any).mockResolvedValue({ enabled: true, buyAmountUsd: 50 });
    (window.apex.sniper.getStatus as any).mockResolvedValue({ running: false, enabled: true, detectedCount: 0, positionCount: 0 });
    (window.apex.sniper.start as any).mockResolvedValue({ success: true });
    render(<SniperPanel addToast={addToast} />);
    await waitFor(() => {
      const btn = screen.queryByText('Start');
      if (btn) fireEvent.click(btn);
    });
    await waitFor(() => {
      expect(window.apex.sniper.start).toHaveBeenCalled();
    });
  });

  it('displays positions when loaded', async () => {
    (window.apex.sniper.getConfig as any).mockResolvedValue({ enabled: true, buyAmountUsd: 50 });
    (window.apex.sniper.getStatus as any).mockResolvedValue({ running: false, enabled: true, detectedCount: 0, positionCount: 1 });
    (window.apex.sniper.getPositions as any).mockResolvedValue([
      { id: 'sp1', symbol: 'SOL', name: 'Solana', entryPrice: 140, currentPrice: 150, amountUsd: 100, amount: 1, pnlPercent: 7.14, pnlUsd: 10, status: 'open', boughtAt: new Date().toISOString() },
    ]);
    (window.apex.sniper.getLog as any).mockResolvedValue([]);
    (window.apex.sniper.getDetected as any).mockResolvedValue([]);
    render(<SniperPanel addToast={addToast} />);
    await waitFor(() => {
      expect(screen.getByText('SOL')).toBeInTheDocument();
    });
  });
});
