import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';

vi.mock('lightweight-charts', () => {
  const setData = vi.fn();
  const fitContent = vi.fn();
  const applyOptions = vi.fn();
  const chartRemove = vi.fn();
  const mockSeries = { setData };
  const chart = {
    addSeries: vi.fn(() => mockSeries),
    remove: chartRemove,
    timeScale: () => ({ fitContent, borderColor: undefined }),
    applyOptions,
  };
  return {
    createChart: vi.fn(() => chart),
    ColorType: { Solid: 'solid' },
    AreaSeries: 'area',
    HistogramSeries: 'histogram',
    CandlestickSeries: 'candlestick',
    Time: 'time',
    __mock: { chart, mockSeries, setData, fitContent, applyOptions, chartRemove },
  };
});

import { CumulativePnlChart, DailyPnlChart, PortfolioDonut, TokenCandlestickChart } from '../charts';

function makePosition(overrides: Partial<any> = {}) {
  return {
    tokenAddress: 'So11111111111111111111111111111111',
    tokenSymbol: 'SOL',
    amountUsd: 100,
    currentPrice: 150,
    entryPrice: 140,
    pnlPercent: 7.14,
    pnlUsd: 7.14,
    ...overrides,
  };
}

describe('CumulativePnlChart', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns null when data has fewer than 2 points', () => {
    const { container } = render(<CumulativePnlChart data={[]} />);
    expect(container.innerHTML).toBe('');
  });

  it('returns null with exactly 1 data point', () => {
    const { container } = render(<CumulativePnlChart data={[{ time: 1, value: 10 }]} />);
    expect(container.innerHTML).toBe('');
  });

  it('renders card with heading when data has 2+ points', () => {
    const data = [
      { time: 1000, value: 0 },
      { time: 2000, value: 50 },
    ];
    render(<CumulativePnlChart data={data} />);
    expect(screen.getByText('Cumulative PnL')).toBeInTheDocument();
  });
});

describe('DailyPnlChart', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns null when dailyPnl is empty', () => {
    const { container } = render(<DailyPnlChart dailyPnl={[]} />);
    expect(container.innerHTML).toBe('');
  });

  it('renders card with heading when dailyPnl has data', () => {
    const dailyPnl = [
      { date: '2025-01-01', pnl: 100 },
      { date: '2025-01-02', pnl: -50 },
    ];
    render(<DailyPnlChart dailyPnl={dailyPnl} />);
    expect(screen.getByText('Daily PnL')).toBeInTheDocument();
  });
});

describe('PortfolioDonut', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns null when total amountUsd is 0', () => {
    const positions = [makePosition({ amountUsd: 0 })];
    const { container } = render(<PortfolioDonut positions={positions} />);
    expect(container.innerHTML).toBe('');
  });

  it('returns null for empty positions array', () => {
    const { container } = render(<PortfolioDonut positions={[]} />);
    expect(container.innerHTML).toBe('');
  });

  it('renders SVG donut chart when positions have value', () => {
    const positions = [
      makePosition({ tokenSymbol: 'SOL', amountUsd: 500 }),
      makePosition({ tokenSymbol: 'BONK', amountUsd: 300 }),
    ];
    const { container } = render(<PortfolioDonut positions={positions} />);
    expect(screen.getByText('Portfolio Distribution')).toBeInTheDocument();
    const svg = container.querySelector('svg');
    expect(svg).toBeInTheDocument();
    expect(screen.getByText('2')).toBeInTheDocument();
    expect(screen.getByText('positions')).toBeInTheDocument();
  });

  it('displays token symbols in legend', () => {
    const positions = [
      makePosition({ tokenSymbol: 'SOL', amountUsd: 500 }),
      makePosition({ tokenSymbol: 'BONK', amountUsd: 300 }),
    ];
    render(<PortfolioDonut positions={positions} />);
    expect(screen.getByText('SOL')).toBeInTheDocument();
    expect(screen.getByText('BONK')).toBeInTheDocument();
  });

  it('limits display to 8 tokens', () => {
    const positions = Array.from({ length: 10 }, (_, i) =>
      makePosition({ tokenSymbol: `TOKEN${i}`, amountUsd: 100 })
    );
    render(<PortfolioDonut positions={positions} />);
    expect(screen.getByText('TOKEN0')).toBeInTheDocument();
    expect(screen.getByText('TOKEN7')).toBeInTheDocument();
    expect(screen.queryByText('TOKEN8')).not.toBeInTheDocument();
  });
});

describe('TokenCandlestickChart', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('shows loading state initially', () => {
    (window.apex.price.getTokenOhlcv as any).mockReturnValue(new Promise(() => {}));
    const { container } = render(
      <TokenCandlestickChart tokenAddress="test-token" chain="solana" tokenSymbol="TEST" />
    );
    const pulse = container.querySelector('.animate-pulse');
    expect(pulse).toBeInTheDocument();
  });

  it('calls getTokenOhlcv with token address and chain', async () => {
    (window.apex.price.getTokenOhlcv as any).mockResolvedValue({ candles: [], currentPrice: 0 });
    render(<TokenCandlestickChart tokenAddress="my-token" chain="solana" tokenSymbol="TEST" />);
    expect(window.apex.price.getTokenOhlcv).toHaveBeenCalledWith('my-token', 'solana');
  });

  it('defaults chain to solana when not provided', async () => {
    (window.apex.price.getTokenOhlcv as any).mockResolvedValue({ candles: [], currentPrice: 0 });
    render(<TokenCandlestickChart tokenAddress="my-token" tokenSymbol="TEST" />);
    expect(window.apex.price.getTokenOhlcv).toHaveBeenCalledWith('my-token', 'solana');
  });

  it('shows no data message when candles < 2', async () => {
    (window.apex.price.getTokenOhlcv as any).mockResolvedValue({
      candles: [{ time: 1, open: 1, high: 1, low: 1, close: 1 }],
      currentPrice: 1,
    });
    render(<TokenCandlestickChart tokenAddress="tok" chain="solana" tokenSymbol="TOK" />);
    const noData = await screen.findByText(/No chart data/);
    expect(noData).toBeInTheDocument();
  });
});
