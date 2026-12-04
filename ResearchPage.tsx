import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BellPlus,
  Bookmark,
  BookmarkCheck,
  Calculator,
  CandlestickChart as CandlestickIcon,
  CheckCircle2,
  FilePlus2,
  Search,
  TrendingUp,
} from 'lucide-react';
import type { ChartScannerOverlay } from '../components/InteractiveTradingChart';
import { CandlestickChart } from '../components/CandlestickChart';
import { useAuth } from '../contexts/AuthContext';
import type { ScannerMatch, SectorSummary, StockRecord } from '../types/market';
import type { AlertType } from '../types/user';
import { formatDataQualityLabel, formatPct, formatPriceINR, formatVolume } from '../utils/formatters';
import type { AppRoute } from './DashboardPage';

interface ResearchPageProps {
  stocks: StockRecord[];
  sectors: SectorSummary[];
  scannerMatches: ScannerMatch[];
  selectedSymbol: string;
  onSelectSymbol: (symbol: string) => void;
  onNavigate: (
    route: AppRoute,
    options?: {
      symbol?: string;
      sectorId?: string;
      chartOverlay?: ChartScannerOverlay | null;
      riskPrefill?: { symbol: string; entry: number; sl: number; target: number };
      journalPrefill?: {
        symbol: string;
        stockName: string;
        sector?: string;
        entry: number;
        sl: number;
        target: number;
        setupName: string;
      };
    }
  ) => void;
}

export function ResearchPage({
  stocks,
  sectors,
  scannerMatches,
  selectedSymbol,
  onSelectSymbol,
  onNavigate,
}: ResearchPageProps) {
  const { watchlist, addToWatchlist, createAlert } = useAuth();
  const [search, setSearch] = useState('');
  const [timeframe, setTimeframe] = useState<'daily' | 'weekly' | 'hourly' | 'intraday'>('daily');
  const [deepStock, setDeepStock] = useState<StockRecord | null>(null);
  const [loadingDeep, setLoadingDeep] = useState(false);
  const [savingWatch, setSavingWatch] = useState(false);

  // Add Alert inline composer
  const [showAlertForm, setShowAlertForm] = useState(false);
  const [alertType, setAlertType] = useState<AlertType>('PRICE_ABOVE');
  const [alertThreshold, setAlertThreshold] = useState('');
  const [alertNotes, setAlertNotes] = useState('');
  const [alertSaved, setAlertSaved] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function loadDetail() {
      if (!selectedSymbol) return;
      setLoadingDeep(true);
      try {
        const res = await fetch(`/api/market/stocks/${encodeURIComponent(selectedSymbol)}`);
        if (res.ok) {
          const json = (await res.json()) as { stock: StockRecord };
          if (!cancelled) {
            setDeepStock(json.stock);
          }
        }
      } finally {
        if (!cancelled) setLoadingDeep(false);
      }
    }
    void loadDetail();
    return () => {
      cancelled = true;
    };
  }, [selectedSymbol]);

  const activeStock = useMemo(() => {
    if (deepStock && deepStock.symbol === selectedSymbol) return deepStock;
    return stocks.find((s) => s.symbol === selectedSymbol) ?? stocks[0] ?? null;
  }, [deepStock, stocks, selectedSymbol]);

  const matchingSetups = useMemo(() => {
    if (!activeStock) return [];
    return scannerMatches.filter((m) => m.symbol === activeStock.symbol);
  }, [scannerMatches, activeStock]);

  const relatedSector = useMemo(() => {
    if (!activeStock) return null;
    return (
      sectors.find((sec) => sec.constituentSymbols.includes(activeStock.symbol)) ?? null
    );
  }, [sectors, activeStock]);

  const searchResults = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return [];
    return stocks
      .filter(
        (s) =>
          s.symbol.toLowerCase().includes(q) ||
          s.name.toLowerCase().includes(q) ||
          s.sector.toLowerCase().includes(q)
      )
      .slice(0, 8);
  }, [stocks, search]);

  useEffect(() => {
    setSearch('');
    setShowAlertForm(false);
    setAlertSaved(false);
  }, [selectedSymbol]);

  if (!activeStock) {
    return (
      <div className="p-8 rounded-2xl bg-[#111827] border border-slate-800 text-center text-sm text-slate-400">
        Loading NSE stock research dataset...
      </div>
    );
  }

  const inWatchlist = watchlist.some((w) => w.symbol === activeStock.symbol);
  const primarySetup = matchingSetups[0];
  const suggestedEntry = activeStock.ltp;
  const suggestedSl = primarySetup?.stopLoss ?? activeStock.supportLevels[0];
  const suggestedTarget = primarySetup?.target ?? activeStock.resistanceLevels[1];

  const chartCandles =
    timeframe === 'daily'
      ? activeStock.dailyCandles
      : timeframe === 'weekly'
        ? activeStock.weeklyCandles
        : timeframe === 'hourly'
          ? activeStock.hourlyCandles
          : activeStock.intradayCandles;

  const institutionalTotal = activeStock.shareholding
    ? Number((activeStock.shareholding.fii + activeStock.shareholding.dii).toFixed(1))
    : 0;

  async function handleSaveWatchlist() {
    setSavingWatch(true);
    try {
      await addToWatchlist({
        symbol: activeStock.symbol,
        companyName: activeStock.name,
        setupName: primarySetup?.setupName ?? 'Technical + Sector Research',
        timeframe: primarySetup?.timeframe ?? 'Daily',
        entryZone:
          primarySetup?.entryZone ??
          `${formatPriceINR(activeStock.ltp * 0.995)} – ${formatPriceINR(activeStock.ltp * 1.01)}`,
        stopLoss: suggestedSl,
        target: suggestedTarget,
        notes: activeStock.swingOutlook,
      });
    } finally {
      setSavingWatch(false);
    }
  }

  async function handleCreateAlert(e: React.FormEvent) {
    e.preventDefault();
    const num = Number(alertThreshold);
    if (!num || num <= 0) return;
    await createAlert({
      symbol: activeStock.symbol,
      stockName: activeStock.name,
      alertType,
      threshold: num,
      notes: alertNotes,
    });
    setAlertSaved(true);
    setShowAlertForm(false);
  }

  const directQuery = search.trim().toUpperCase().replace(/[^A-Z0-9_&-]/g, '');

  return (
    <div className="space-y-6">
      {/* Stock Selector & Lookup */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="relative w-full lg:max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && directQuery) {
                onSelectSymbol(searchResults[0]?.symbol || directQuery);
              }
            }}
            placeholder="Lookup any NSE stock (e.g. HAL, TRENT, WABAG, NETWEB)..."
            className="w-full min-h-[44px] pl-10 pr-4 py-2 rounded-xl bg-[#111827] border border-slate-800 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-500"
          />
          {search.trim().length > 0 && (
            <div className="absolute z-30 left-0 right-0 mt-1.5 bg-[#111827] border border-slate-700 rounded-xl shadow-xl divide-y divide-slate-800 overflow-hidden">
              {searchResults.map((item) => (
                <button
                  key={item.symbol}
                  type="button"
                  onClick={() => onSelectSymbol(item.symbol)}
                  className="w-full px-4 py-2.5 text-left hover:bg-slate-800 flex items-center justify-between gap-2 cursor-pointer"
                >
                  <div className="min-w-0">
                    <span className="text-sm font-semibold text-white">{item.symbol}</span>
                    <span className="text-xs text-slate-400 ml-2 truncate">{item.name}</span>
                  </div>
                  <span className="font-mono-num text-xs text-slate-300 shrink-0">
                    {formatPriceINR(item.ltp)}
                  </span>
                </button>
              ))}
              {directQuery && !searchResults.some((s) => s.symbol === directQuery) && (
                <button
                  type="button"
                  onClick={() => onSelectSymbol(directQuery)}
                  className="w-full px-4 py-2.5 text-left hover:bg-slate-800 text-xs text-sky-300 cursor-pointer"
                >
                  Fetch {directQuery}.NS directly →
                </button>
              )}
            </div>
          )}
        </div>

        {/* Quick Strip */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {stocks.slice(0, 8).map((s) => (
            <button
              key={s.symbol}
              type="button"
              onClick={() => onSelectSymbol(s.symbol)}
              className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                s.symbol === activeStock.symbol
                  ? 'bg-sky-500 text-slate-950 font-semibold'
                  : 'bg-[#111827] border border-slate-800 text-slate-300 hover:text-white'
              }`}
            >
              {s.symbol}
            </button>
          ))}
        </div>
      </div>

      {/* Company Overview Header Card */}
      <section className="bg-[#111827] border border-slate-800/90 rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
              <span className="font-semibold text-sky-400">{activeStock.exchange}</span>
              <span>·</span>
              <span>{activeStock.sector}</span>
              <span>·</span>
              <span>{activeStock.industry}</span>
              <span>·</span>
              <span>{formatDataQualityLabel(activeStock.dataQuality)}</span>
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
              {activeStock.name}{' '}
              <span className="font-mono-num text-lg font-normal text-slate-400">
                ({activeStock.symbol})
              </span>
            </h1>
            <p className="text-sm text-slate-300 max-w-3xl leading-relaxed">
              {activeStock.overview}
            </p>
          </div>

          <div className="flex flex-row md:flex-col items-baseline md:items-end justify-between gap-2 shrink-0">
            <p className="font-mono-num text-2xl sm:text-3xl font-bold text-white">
              {formatPriceINR(activeStock.ltp)}
            </p>
            <p
              className={`font-mono-num text-sm font-semibold ${
                activeStock.changePct >= 0 ? 'text-emerald-400' : 'text-red-400'
              }`}
            >
              {formatPct(activeStock.changePct)} · 52W {formatPriceINR(activeStock.low52w)} –{' '}
              {formatPriceINR(activeStock.high52w)}
            </p>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-slate-800/80">
          <button
            type="button"
            onClick={() =>
              onNavigate('chart', {
                symbol: activeStock.symbol,
                chartOverlay: primarySetup
                  ? {
                      setupName: primarySetup.setupName,
                      entryLow: primarySetup.entryLow,
                      entryHigh: primarySetup.entryHigh,
                      stopLoss: primarySetup.stopLoss,
                      target: primarySetup.target,
                      breakoutLevel: primarySetup.breakoutLevel,
                    }
                  : null,
              })
            }
            className="min-h-[40px] px-4 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <CandlestickIcon className="w-4 h-4" />
            <span>Full-Screen Chart</span>
          </button>

          <button
            type="button"
            disabled={savingWatch}
            onClick={handleSaveWatchlist}
            className={`min-h-[40px] px-4 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
              inWatchlist
                ? 'bg-emerald-500/15 border border-emerald-500/30 text-emerald-300'
                : 'bg-[#090D16] hover:bg-slate-800 border border-slate-700 text-slate-200'
            }`}
          >
            {inWatchlist ? <BookmarkCheck className="w-4 h-4" /> : <Bookmark className="w-4 h-4" />}
            <span>{inWatchlist ? 'In Watchlist' : 'Add to Watchlist'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setAlertThreshold(String(Math.round(activeStock.resistanceLevels[0] * 100) / 100));
              setAlertType('BREAKOUT_LEVEL');
              setShowAlertForm((prev) => !prev);
            }}
            className="min-h-[40px] px-4 py-2 rounded-lg bg-[#090D16] hover:bg-slate-800 border border-slate-700 text-xs font-medium text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <BellPlus className="w-4 h-4 text-sky-400" />
            <span>Add Alert</span>
          </button>

          <button
            type="button"
            onClick={() =>
              onNavigate('risk', {
                riskPrefill: {
                  symbol: activeStock.symbol,
                  entry: suggestedEntry,
                  sl: suggestedSl,
                  target: suggestedTarget,
                },
              })
            }
            className="min-h-[40px] px-4 py-2 rounded-lg bg-[#090D16] hover:bg-slate-800 border border-slate-700 text-xs font-medium text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Calculator className="w-4 h-4 text-slate-400" />
            <span>Size Position</span>
          </button>

          <button
            type="button"
            onClick={() =>
              onNavigate('journal', {
                journalPrefill: {
                  symbol: activeStock.symbol,
                  stockName: activeStock.name,
                  sector: activeStock.sector,
                  entry: suggestedEntry,
                  sl: suggestedSl,
                  target: suggestedTarget,
                  setupName: primarySetup?.setupName ?? 'Swing Research Setup',
                },
              })
            }
            className="min-h-[40px] px-4 py-2 rounded-lg bg-[#090D16] hover:bg-slate-800 border border-slate-700 text-xs font-medium text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <FilePlus2 className="w-4 h-4 text-slate-400" />
            <span>Add to Journal</span>
          </button>

          {alertSaved && (
            <span className="text-xs text-emerald-400 inline-flex items-center gap-1 ml-1">
              <CheckCircle2 className="w-4 h-4" /> Alert saved
            </span>
          )}
        </div>

        {/* Inline Add Alert Form */}
        {showAlertForm && (
          <form
            onSubmit={handleCreateAlert}
            className="p-4 rounded-xl bg-[#090D16] border border-slate-800 grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs"
          >
            <div>
              <label className="text-slate-400 block mb-1">Alert Condition</label>
              <select
                value={alertType}
                onChange={(e) => setAlertType(e.target.value as AlertType)}
                className="w-full min-h-[38px] px-3 py-1.5 rounded-lg bg-[#111827] border border-slate-700 text-white"
              >
                <option value="PRICE_ABOVE">Price Above (₹)</option>
                <option value="PRICE_BELOW">Price Below (₹)</option>
                <option value="BREAKOUT_LEVEL">Breakout Trigger (₹)</option>
                <option value="VOLUME_SPIKE">Volume Ratio &gt;= (x)</option>
              </select>
            </div>
            <div>
              <label className="text-slate-400 block mb-1">
                {alertType === 'VOLUME_SPIKE' ? 'Rel Volume Multiple (e.g. 1.8)' : 'Trigger Price (₹)'}
              </label>
              <input
                type="number"
                step="0.05"
                min="0.1"
                required
                value={alertThreshold}
                onChange={(e) => setAlertThreshold(e.target.value)}
                className="w-full min-h-[38px] px-3 py-1.5 rounded-lg bg-[#111827] border border-slate-700 text-white font-mono-num"
              />
            </div>
            <div>
              <label className="text-slate-400 block mb-1">Note</label>
              <input
                type="text"
                value={alertNotes}
                onChange={(e) => setAlertNotes(e.target.value)}
                placeholder="Optional note..."
                className="w-full min-h-[38px] px-3 py-1.5 rounded-lg bg-[#111827] border border-slate-700 text-white"
              />
            </div>
            <div className="flex items-end gap-2">
              <button
                type="submit"
                className="w-full min-h-[38px] px-4 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold cursor-pointer"
              >
                Save Alert
              </button>
            </div>
          </form>
        )}
      </section>

      {/* Price Chart + Technicals, DMAs & Sector Comparison */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-8 bg-[#111827] border border-slate-800/90 rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-lg font-bold text-white">
                Multi-Timeframe Chart &amp; DMAs {loadingDeep ? '(Syncing...)' : ''}
              </h2>
              <p className="text-xs text-slate-400">
                Vol {formatVolume(activeStock.volume)} vs 20D Avg {formatVolume(activeStock.avgVolume20d)} ({activeStock.relVolume}x)
              </p>
            </div>
            <div className="flex items-center p-1 bg-[#090D16] border border-slate-800 rounded-lg text-xs">
              {(
                [
                  { id: 'daily', label: 'Daily' },
                  { id: 'weekly', label: 'Weekly' },
                  { id: 'hourly', label: '1H' },
                  { id: 'intraday', label: '15m Intraday' },
                ] as const
              ).map((tf) => (
                <button
                  key={tf.id}
                  type="button"
                  onClick={() => setTimeframe(tf.id)}
                  className={`px-2.5 py-1.5 rounded-md font-medium cursor-pointer ${
                    timeframe === tf.id ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {tf.label}
                </button>
              ))}
            </div>
          </div>

          <CandlestickChart
            candles={chartCandles}
            breakoutLevel={primarySetup?.breakoutLevel}
            stopLoss={suggestedSl}
            target={suggestedTarget}
            height={295}
            title={`${activeStock.symbol} · ${timeframe.toUpperCase()}`}
          />

          {/* Scanner Matches & Setup Score Breakdown */}
          {matchingSetups.length > 0 && (
            <div className="pt-2 space-y-2">
              <h3 className="text-sm font-semibold text-white">
                Active Scanner Matches ({matchingSetups.length})
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                {matchingSetups.map((m) => (
                  <div key={m.id} className="p-3.5 rounded-xl bg-[#090D16] border border-slate-800 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-sky-400">{m.setupName}</span>
                      <span className="font-mono-num font-bold text-white">Score {m.setupScore}/100</span>
                    </div>
                    <p className="text-slate-300">{m.breakoutStatus} · Entry {m.entryZone}</p>
                    <p className="font-mono-num text-slate-400">
                      SL {formatPriceINR(m.stopLoss)} · Target {formatPriceINR(m.target)} · R:R 1:{m.riskRewardRatio}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="lg:col-span-4 bg-[#111827] border border-slate-800/90 rounded-2xl p-5 space-y-5">
          <div className="space-y-2">
            <h2 className="font-display text-lg font-bold text-white">Technicals &amp; Relative Strength</h2>
            <div className="divide-y divide-slate-800/80 text-xs">
              <div className="py-2 flex justify-between">
                <span className="text-slate-400">Daily / Weekly Trend</span>
                <span className="font-mono-num text-white">
                  {activeStock.dailyTrend} / {activeStock.weeklyTrend}
                </span>
              </div>
              <div className="py-2 flex justify-between">
                <span className="text-slate-400">RS vs NIFTY 50 (20D)</span>
                <span
                  className={`font-mono-num font-semibold ${
                    activeStock.relativeStrengthVsNifty >= 0 ? 'text-emerald-400' : 'text-red-400'
                  }`}
                >
                  {formatPct(activeStock.relativeStrengthVsNifty)}
                </span>
              </div>
              <div className="py-2 flex justify-between">
                <span className="text-slate-400">20 DMA</span>
                <span className="font-mono-num text-white">
                  {formatPriceINR(activeStock.dma20)}{' '}
                  <span className={activeStock.ltp >= activeStock.dma20 ? 'text-emerald-400' : 'text-red-400'}>
                    ({activeStock.ltp >= activeStock.dma20 ? 'Above' : 'Below'})
                  </span>
                </span>
              </div>
              <div className="py-2 flex justify-between">
                <span className="text-slate-400">50 DMA</span>
                <span className="font-mono-num text-white">{formatPriceINR(activeStock.dma50)}</span>
              </div>
              <div className="py-2 flex justify-between">
                <span className="text-slate-400">200 DMA</span>
                <span className="font-mono-num text-white">{formatPriceINR(activeStock.dma200)}</span>
              </div>
              <div className="py-2 flex justify-between">
                <span className="text-slate-400">RSI (14)</span>
                <span className="font-mono-num text-sky-400 font-semibold">{activeStock.rsi14}</span>
              </div>
            </div>
          </div>

          {relatedSector && (
            <div className="p-3.5 rounded-xl bg-[#090D16] border border-slate-800 space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Sector Comparison</span>
                <button
                  type="button"
                  onClick={() => onNavigate('sectorDetail', { sectorId: relatedSector.id })}
                  className="text-sky-400 hover:text-sky-300 font-medium cursor-pointer"
                >
                  Open Sector →
                </button>
              </div>
              <p className="font-semibold text-white">{relatedSector.name}</p>
              <p className="font-mono-num text-slate-300">
                Sector {relatedSector.dailyChangePct !== null ? formatPct(relatedSector.dailyChangePct) : 'N/A'} vs Stock {formatPct(activeStock.changePct)} · Rank #{relatedSector.strengthRank}
              </p>
            </div>
          )}

          <div className="space-y-2 pt-2 border-t border-slate-800/80">
            <h3 className="text-sm font-semibold text-white">Support &amp; Resistance</h3>
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div className="p-2.5 rounded-lg bg-[#090D16] border border-slate-800">
                <span className="text-slate-400 block">Support S1</span>
                <span className="font-mono-num text-sm font-semibold text-emerald-400">
                  {formatPriceINR(activeStock.supportLevels[0])}
                </span>
              </div>
              <div className="p-2.5 rounded-lg bg-[#090D16] border border-slate-800">
                <span className="text-slate-400 block">Resistance R1</span>
                <span className="font-mono-num text-sm font-semibold text-amber-300">
                  {formatPriceINR(activeStock.resistanceLevels[0])}
                </span>
              </div>
              <div className="p-2.5 rounded-lg bg-[#090D16] border border-slate-800">
                <span className="text-slate-400 block">Support S2</span>
                <span className="font-mono-num text-sm font-semibold text-emerald-400">
                  {formatPriceINR(activeStock.supportLevels[1])}
                </span>
              </div>
              <div className="p-2.5 rounded-lg bg-[#090D16] border border-slate-800">
                <span className="text-slate-400 block">Resistance R2</span>
                <span className="font-mono-num text-sm font-semibold text-amber-300">
                  {formatPriceINR(activeStock.resistanceLevels[1])}
                </span>
              </div>
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-sky-500/10 border border-sky-500/25 space-y-1">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-sky-300">
              <TrendingUp className="w-4 h-4" />
              <span>2–5 Day Swing Outlook</span>
            </div>
            <p className="text-xs text-slate-200 leading-relaxed">{activeStock.swingOutlook}</p>
          </div>
        </div>
      </section>

      {/* Fundamentals & Quarterly Results (honestly guarded if null) */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-6 bg-[#111827] border border-slate-800/90 rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-bold text-white">
              Fundamentals &amp; Shareholding
            </h2>
            <span className="text-[11px] text-slate-500">
              {activeStock.fundamentals ? 'Reference Snapshot' : 'No unverified feed'}
            </span>
          </div>

          {activeStock.fundamentals && activeStock.shareholding ? (
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                {[
                  { label: 'Market Cap', val: `₹${activeStock.marketCapCr.toLocaleString('en-IN')} Cr` },
                  { label: 'Stock P/E', val: `${activeStock.fundamentals.pe}x` },
                  { label: 'ROE / ROCE', val: `${activeStock.fundamentals.roe}% / ${activeStock.fundamentals.roce}%` },
                  { label: 'Sales / Profit YoY', val: `${activeStock.fundamentals.revenueGrowthYoY}% / ${activeStock.fundamentals.profitGrowthYoY}%` },
                ].map((m) => (
                  <div key={m.label} className="p-3 rounded-xl bg-[#090D16] border border-slate-800/80">
                    <span className="text-slate-400 block">{m.label}</span>
                    <span className="font-mono-num text-sm font-semibold text-white mt-0.5 block">
                      {m.val}
                    </span>
                  </div>
                ))}
              </div>

              <div className="space-y-2 pt-2 border-t border-slate-800/80 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-300 font-semibold">Promoter &amp; Institutional Holding</span>
                  <span className="font-mono-num text-slate-400">FII+DII: {institutionalTotal}%</span>
                </div>
                <div className="w-full h-2.5 rounded-full overflow-hidden flex bg-slate-800">
                  <div className="bg-sky-500" style={{ width: `${activeStock.shareholding.promoter}%` }} />
                  <div className="bg-emerald-500" style={{ width: `${activeStock.shareholding.fii}%` }} />
                  <div className="bg-amber-400" style={{ width: `${activeStock.shareholding.dii}%` }} />
                  <div className="bg-slate-600" style={{ width: `${activeStock.shareholding.public}%` }} />
                </div>
                <div className="flex flex-wrap gap-4 text-slate-400 font-mono-num">
                  <span>Promoter {activeStock.shareholding.promoter}%</span>
                  <span>FII {activeStock.shareholding.fii}%</span>
                  <span>DII {activeStock.shareholding.dii}%</span>
                  <span>Public {activeStock.shareholding.public}%</span>
                </div>
              </div>
            </div>
          ) : (
            <div className="p-4 rounded-xl bg-[#090D16] border border-dashed border-slate-800 text-xs text-slate-400 leading-relaxed">
              Detailed quarterly P&amp;L and shareholding filings are not bundled via the free delayed price API for {activeStock.symbol}. Technical charts (Daily/Weekly/1H/15m), 20/50/200 DMAs, Relative Strength, and all 12 Swing Scanners above use real market price data.
            </div>
          )}
        </div>

        <div className="lg:col-span-6 bg-[#111827] border border-slate-800/90 rounded-2xl p-5 space-y-5">
          <div className="space-y-2.5">
            <h2 className="font-display text-lg font-bold text-white">Key Catalysts</h2>
            <ul className="space-y-2 text-xs text-slate-300">
              {activeStock.catalysts.map((c) => (
                <li key={c} className="flex items-start gap-2">
                  <span className="text-emerald-400 font-bold mt-0.5">+</span>
                  <span className="leading-relaxed">{c}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="space-y-2.5 pt-3 border-t border-slate-800/80">
            <h3 className="text-base font-semibold text-white flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-400" />
              <span>Key Risks</span>
            </h3>
            <ul className="space-y-2 text-xs text-slate-300">
              {activeStock.risks.map((r) => (
                <li key={r} className="flex items-start gap-2">
                  <span className="text-amber-400 font-bold mt-0.5">!</span>
                  <span className="leading-relaxed">{r}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>
    </div>
  );
}
