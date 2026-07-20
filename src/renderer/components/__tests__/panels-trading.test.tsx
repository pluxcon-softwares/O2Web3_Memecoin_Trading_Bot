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
    CandlestickSeries: 'candlestick',
  };
});

import { Dashboard, ScannerPanel, PositionsPanel, HistoryPanel, DeployPanel, BacktestPanel, CopyTradingPanel } from '../panels-trading';

beforeEach(() => {
  vi.clearAllMocks();
});

describe('Dashboard', () => {
  it('shows loading state initially', () => {
    (window.apex.positions.getAll as any).mockReturnValue(new Promise(() => {}));
    (window.apex.positions.getHistory as any).mockReturnValue(new Promise(() => {}));
    const { container } = render(<Dashboard addToast={vi.fn()} />);
    const pulse = container.querySelector('.animate-pulse');
    expect(pulse).toBeInTheDocument();
  });

  it('shows error state on failure', async () => {
    (window.apex.positions.getAll as any).mockRejectedValue(new Error('API Error'));
    (window.apex.positions.getHistory as any).mockRejectedValue(new Error('API Error'));
    render(<Dashboard addToast={vi.fn()} />);
    await waitFor(() => {
      expect(screen.getByText('Failed to load dashboard')).toBeInTheDocument();
      expect(screen.getByText('Error: API Error')).toBeInTheDocument();
    });
  });

  it('loads positions and history on mount', async () => {
    (window.apex.positions.getAll as any).mockResolvedValue([]);
    (window.apex.positions.getHistory as any).mockResolvedValue([]);
    render(<Dashboard addToast={vi.fn()} />);
    await waitFor(() => {
      expect(window.apex.positions.getAll).toHaveBeenCalled();
      expect(window.apex.positions.getHistory).toHaveBeenCalled();
    });
  });
});

describe('ScannerPanel', () => {
  it('renders scan input and button', () => {
    render(<ScannerPanel addToast={vi.fn()} />);
    expect(screen.getByPlaceholderText('Token contract address')).toBeInTheDocument();
    expect(screen.getByText('Scan')).toBeInTheDocument();
  });

  it('calls scan.token on submit', async () => {
    (window.apex.scan.token as any).mockResolvedValue({ score: 85 });
    render(<ScannerPanel addToast={vi.fn()} />);
    const input = screen.getByPlaceholderText('Token contract address');
    fireEvent.change(input, { target: { value: 'test-token-addr' } });
    fireEvent.click(screen.getByText('Scan'));
    await waitFor(() => {
      expect(window.apex.scan.token).toHaveBeenCalledWith('test-token-addr', 'solana');
    });
  });
});

describe('PositionsPanel', () => {
  it('loads positions on mount', async () => {
    (window.apex.positions.getAll as any).mockResolvedValue([]);
    render(<PositionsPanel />);
    await waitFor(() => {
      expect(window.apex.positions.getAll).toHaveBeenCalled();
    });
  });

  it('shows panic sell button only with open positions', async () => {
    (window.apex.positions.getAll as any).mockResolvedValue([
      { id: 'p1', tokenSymbol: 'SOL', entryPrice: 140, currentPrice: 150, amountUsd: 100, pnlPercent: 7.14, pnlUsd: 10.5, status: 'open' },
    ]);
    render(<PositionsPanel />);
    await waitFor(() => {
      expect(screen.getByText('Panic Sell All')).toBeInTheDocument();
    });
  });

  it('hides panic sell button when no positions', async () => {
    (window.apex.positions.getAll as any).mockResolvedValue([]);
    render(<PositionsPanel />);
    await waitFor(() => {
      expect(screen.queryByText('Panic Sell All')).not.toBeInTheDocument();
    });
  });
});

describe('HistoryPanel', () => {
  it('loads trade history on mount', async () => {
    (window.apex.positions.getHistory as any).mockResolvedValue([]);
    render(<HistoryPanel />);
    await waitFor(() => {
      expect(window.apex.positions.getHistory).toHaveBeenCalled();
    });
  });
});

describe('DeployPanel', () => {
  it('renders deploy button', () => {
    render(<DeployPanel addToast={vi.fn()} />);
    expect(screen.getByText('Run Deployment Check')).toBeInTheDocument();
  });
});

describe('BacktestPanel', () => {
  const mockAddToast = vi.fn();
  it('renders backtest form', () => {
    render(<BacktestPanel addToast={mockAddToast} />);
    expect(screen.getByText('Run Backtest')).toBeInTheDocument();
  });

  it('calls backtest.run on submit', async () => {
    (window.apex.backtest.run as any).mockResolvedValue({ trades: [] });
    render(<BacktestPanel addToast={mockAddToast} />);
    fireEvent.click(screen.getByText('Run Backtest'));
    await waitFor(() => {
      expect(window.apex.backtest.run).toHaveBeenCalled();
    });
  });
});

describe('CopyTradingPanel', () => {
  it('renders copy trading config', async () => {
    render(<CopyTradingPanel addToast={vi.fn()} />);
    await waitFor(() => {
      expect(screen.getByText('Copy Trade Engine')).toBeInTheDocument();
    });
  });
});
