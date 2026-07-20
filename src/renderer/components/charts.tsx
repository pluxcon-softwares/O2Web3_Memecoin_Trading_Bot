import { useState, useEffect, useRef } from 'react';
import { createChart, ColorType, AreaSeries, HistogramSeries, CandlestickSeries, Time } from 'lightweight-charts';

function PriceChart() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!ref.current) return;
    const chart = createChart(ref.current, {
      width: ref.current.clientWidth,
      height: 300,
      layout: {
        background: { type: ColorType.Solid, color: 'transparent' },
        textColor: '#94a3b8',
      },
      grid: {
        vertLines: { color: '#1e293b' },
        horzLines: { color: '#1e293b' },
      },
      crosshair: { mode: 0 },
      timeScale: {
        borderColor: '#334155',
        timeVisible: true,
      },
      rightPriceScale: { borderColor: '#334155' },
    });

    const series = chart.addSeries(AreaSeries, {
      lineColor: '#8b5cf6',
      topColor: 'rgba(139, 92, 246, 0.3)',
      bottomColor: 'rgba(139, 92, 246, 0.0)',
    });

    let destroyed = false;
    let liveData: { time: number; value: number }[] = [];
    let lastTs = 0;

    async function loadHistory() {
      try {
        const prices = await window.apex.price.getSolHistory();
        if (destroyed || !prices) return;
        const seen = new Set<number>();
        liveData = prices.reduce((acc: { time: number; value: number }[], [ts, price]: [number, number]) => {
          const t = Math.floor(ts / 1000);
          if (!seen.has(t)) { seen.add(t); acc.push({ time: t, value: price }); }
          return acc;
        }, []);
        if (liveData.length > 0) lastTs = liveData[liveData.length - 1].time;
        series.setData(liveData as any);
      } catch (err) {
        console.error(err);
      }
    }

    async function pollLivePrice() {
      if (destroyed) return;
      try {
        const price = await window.apex.price.getSolLive();
        if (!price || price <= 0) return;

        const now = Math.floor(Date.now() / 1000);
        if (now - lastTs >= 60) {
          liveData.push({ time: now, value: price });
          const cutoff = now - 86400;
          while (liveData.length > 0 && liveData[0].time < cutoff) {
            liveData.shift();
          }
          lastTs = now;
          series.setData([...liveData] as any);
          chart.timeScale().fitContent();
        }
      } catch (err) {
        console.error(err);
      }
    }

    loadHistory();
    const livePoll = setInterval(pollLivePrice, 30_000);

    const handleResize = () => {
      if (ref.current && chart) {
        chart.applyOptions({ width: ref.current.clientWidth });
      }
    };
    window.addEventListener('resize', handleResize);

    return () => {
      destroyed = true;
      clearInterval(livePoll);
      window.removeEventListener('resize', handleResize);
      chart.remove();
    };
  }, []);

  return <div ref={ref} className="w-full" />;
}

function PortfolioDonut({ positions }: { positions: any[] }) {
  const total = positions.reduce((s, p) => s + (p.amountUsd || 0), 0);
  if (total === 0) return null;
  const tokens = positions.filter(p => p.amountUsd > 0).slice(0, 8);
  const colors = ['#8b5cf6', '#3b82f6', '#22c55e', '#f59e0b', '#ef4444', '#ec4899', '#14b8a6', '#84cc16'];
  let cumulativePercent = 0;

  return (
    <div className="card">
      <h3 className="text-sm font-semibold text-slate-300 mb-3">Portfolio Distribution</h3>
      <div className="flex items-center gap-6">
        <svg width="140" height="140" viewBox="0 0 140 140">
          {tokens.map((t, i) => {
            const pct = (t.amountUsd / total) * 100;
            const startAngle = (cumulativePercent / 100) * 360;
            cumulativePercent += pct;
            const endAngle = (cumulativePercent / 100) * 360;
            const x1 = 70 + 60 * Math.cos((startAngle * Math.PI) / 180);
            const y1 = 70 + 60 * Math.sin((startAngle * Math.PI) / 180);
            const x2 = 70 + 60 * Math.cos((endAngle * Math.PI) / 180);
            const y2 = 70 + 60 * Math.sin((endAngle * Math.PI) / 180);
            const largeArc = pct > 50 ? 1 : 0;
            return (
              <path key={t.tokenSymbol} d={`M 70 70 L ${x1} ${y1} A 60 60 0 ${largeArc} 1 ${x2} ${y2} Z`} fill={colors[i % colors.length]} stroke="#0f172a" strokeWidth="1" />
            );
          })}
          <circle cx="70" cy="70" r="35" fill="#0f172a" />
          <text x="70" y="74" textAnchor="middle" fill="#94a3b8" fontSize="16" fontWeight="bold">{positions.length}</text>
          <text x="70" y="86" textAnchor="middle" fill="#64748b" fontSize="10">positions</text>
        </svg>
        <div className="space-y-1">
          {tokens.map((t, i) => (
            <div key={t.tokenSymbol} className="flex items-center gap-2 text-xs">
              <span className="w-2 h-2 rounded-full" style={{ background: colors[i % colors.length] }} />
              <span className="text-slate-300">{t.tokenSymbol}</span>
              <span className="text-slate-500">${t.amountUsd?.toFixed(0) || '0'}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function CumulativePnlChart({ data }: { data: { time: number; value: number }[] }) {
  const chartRef = useRef<HTMLDivElement>(null);
  const chartInstance = useRef<ReturnType<typeof createChart> | null>(null);

  useEffect(() => {
    if (!chartRef.current || data.length < 2) return;
    const chart = createChart(chartRef.current, {
      width: chartRef.current.clientWidth,
      height: 200,
      layout: { background: { type: ColorType.Solid, color: 'transparent' }, textColor: '#94a3b8' },
      grid: { vertLines: { color: '#1e293b' }, horzLines: { color: '#1e293b' } },
      crosshair: { mode: 0 },
      rightPriceScale: { borderColor: '#334155' },
      timeScale: { borderColor: '#334155', visible: true },
    });
    chartInstance.current = chart;
    const series = chart.addSeries(AreaSeries, { lineColor: '#22c55e', topColor: '#22c55e40', bottomColor: '#22c55e05', lineWidth: 2 });
    series.setData(data as any);
    chart.timeScale().fitContent();
    const handleResize = () => { if (chartRef.current) chart.applyOptions({ width: chartRef.current.clientWidth }); };
    window.addEventListener('resize', handleResize);
    return () => { window.removeEventListener('resize', handleResize); chart.remove(); };
  }, [data]);

  if (data.length < 2) return null;
  return <div className="card"><h3 className="text-sm font-semibold text-slate-300 mb-3">Cumulative PnL</h3><div ref={chartRef} /></div>;
}

function DailyPnlChart({ dailyPnl }: { dailyPnl: { date: string; pnl: number }[] }) {
  const chartRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!chartRef.current || dailyPnl.length === 0) return;
    const chart = createChart(chartRef.current, {
      width: chartRef.current.clientWidth,
      height: 200,
      layout: { background: { type: ColorType.Solid, color: 'transparent' }, textColor: '#94a3b8' },
      grid: { vertLines: { color: '#1e293b' }, horzLines: { color: '#1e293b' } },
      crosshair: { mode: 0 },
      rightPriceScale: { borderColor: '#334155' },
      timeScale: { borderColor: '#334155', visible: true },
    });
    const series = chart.addSeries(HistogramSeries, { color: '#22c55e', priceFormat: { type: 'volume' } });
    const maxAbs = Math.max(...dailyPnl.map(d => Math.abs(d.pnl)), 1);
    series.setData(dailyPnl.map(d => ({
      time: (new Date(d.date).getTime() / 1000) as any,
      value: d.pnl,
      color: d.pnl >= 0 ? '#22c55e' : '#ef4444',
    })));
    chart.timeScale().fitContent();
    const handleResize = () => { if (chartRef.current) chart.applyOptions({ width: chartRef.current.clientWidth }); };
    window.addEventListener('resize', handleResize);
    return () => { window.removeEventListener('resize', handleResize); chart.remove(); };
  }, [dailyPnl]);

  if (dailyPnl.length === 0) return null;
  return <div className="card"><h3 className="text-sm font-semibold text-slate-300 mb-3">Daily PnL</h3><div ref={chartRef} /></div>;
}

function TokenCandlestickChart({ tokenAddress, chain, tokenSymbol, height = 250 }: { tokenAddress: string; chain?: string; tokenSymbol?: string; height?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const [candles, setCandles] = useState<any[]>([]);
  const [currentPrice, setCurrentPrice] = useState<number>(0);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let destroyed = false;
    async function load() {
      setLoading(true);
      try {
        const data = await window.apex.price.getTokenOhlcv(tokenAddress, chain || 'solana');
        if (destroyed) return;
        if (data?.candles) setCandles(data.candles);
        if (data?.currentPrice) setCurrentPrice(data.currentPrice);
      } catch (err) {
        console.error(err);
      } finally {
        setLoading(false);
      }
    }
    load();
    const poll = setInterval(load, 60_000);
    return () => { destroyed = true; clearInterval(poll); };
  }, [tokenAddress, chain]);

  useEffect(() => {
    if (!ref.current || candles.length < 2) return;
    const chart = createChart(ref.current, {
      width: ref.current.clientWidth,
      height,
      layout: { background: { type: ColorType.Solid, color: 'transparent' }, textColor: '#94a3b8' },
      grid: { vertLines: { color: '#1e293b' }, horzLines: { color: '#1e293b' } },
      crosshair: { mode: 0 },
      rightPriceScale: { borderColor: '#334155', scaleMargins: { top: 0.1, bottom: 0.3 } },
      timeScale: { borderColor: '#334155', timeVisible: true, secondsVisible: false },
    });
    const series = chart.addSeries(CandlestickSeries, {
      upColor: '#22c55e',
      downColor: '#ef4444',
      borderDownColor: '#ef4444',
      borderUpColor: '#22c55e',
      wickDownColor: '#ef4444',
      wickUpColor: '#22c55e',
    });
    series.setData(candles as any);
    chart.timeScale().fitContent();
    const handleResize = () => { if (ref.current) chart.applyOptions({ width: ref.current.clientWidth }); };
    window.addEventListener('resize', handleResize);
    return () => { window.removeEventListener('resize', handleResize); chart.remove(); };
  }, [candles, height]);

  if (loading) {
    return (
      <div className="card">
        <div className="animate-pulse h-[250px] bg-slate-800/50 rounded" />
      </div>
    );
  }

  if (candles.length < 2) {
    return (
      <div className="card text-center py-8">
        <p className="text-sm text-slate-500">No chart data for {tokenSymbol || tokenAddress}</p>
        <p className="text-xs text-slate-600 mt-1">Token may be too new or lacks liquidity</p>
      </div>
    );
  }

  const last = candles[candles.length - 1];
  const changePct = candles.length > 1 && candles[0].open !== 0 ? ((last.close - candles[0].open) / candles[0].open) * 100 : 0;

  return (
    <div className="card">
      <div className="flex items-center justify-between mb-2">
        <div className="flex items-center gap-2">
          <h3 className="text-sm font-semibold">{tokenSymbol || 'Token'} Chart</h3>
          <span className={`text-xs font-mono ${changePct >= 0 ? 'text-green-400' : 'text-red-400'}`}>
            {changePct >= 0 ? '+' : ''}{changePct.toFixed(2)}%
          </span>
        </div>
        <span className="text-sm font-mono text-slate-200">${currentPrice || last.close}</span>
      </div>
      <div ref={ref} />
    </div>
  );
}

export { PriceChart, PortfolioDonut, CumulativePnlChart, DailyPnlChart, TokenCandlestickChart };
