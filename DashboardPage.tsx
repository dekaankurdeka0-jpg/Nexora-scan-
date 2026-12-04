import { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  BookmarkCheck,
  Check,
  Clock,
  Edit3,
  Radar,
  Search,
  ShieldAlert,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import type {
  HourlyScannerResponse,
  MarketIndexQuote,
  MarketPulseResponse,
  ScannerMatch,
  SectorClassification,
  SectorRotationQuadrant,
  SectorSummary,
  StockRecord,
} from '../types/market';
import {
  formatDataQualityLabel,
  formatINR,
  formatPct,
  formatPriceINR,
} from '../utils/formatters';

export type AppRoute =
  | 'dashboard'
  | 'sectorDetail'
  | 'scanners'
  | 'hourly'
  | 'research'
  | 'chart'
  | 'watchlist'
  | 'journal'
  | 'risk'
  | 'backtest'
  | 'architecture';

import type { ChartScannerOverlay } from '../components/InteractiveTradingChart';

interface DashboardPageProps {
  pulse: MarketPulseResponse | null;
  sectors: SectorSummary[];
  stocks: StockRecord[];
  scannerMatches: ScannerMatch[];
  hourlyData: HourlyScannerResponse | null;
  onNavigate: (
    route: AppRoute,
    options?: {
      symbol?: string;
      category?: string;
      sectorId?: string;
      chartOverlay?: ChartScannerOverlay | null;
    }
  ) => void;
}

type SectorSortMode =
  | 'strongest'
  | 'weakest'
  | 'highest_rs'
  | 'volume_activity'
  | 'improving'
  | 'declining';

const TARGET_PRESETS = [2000, 3000, 5000, 10000];

function MiniSparkline({
  series,
  positive,
}: {
  series: { time: string; price: number }[];
  positive: boolean;
}) {
  if (series.length < 2) {
    return <div className="h-8 flex items-center text-[10px] text-slate-600">No intraday bars</div>;
  }
  const prices = series.map((p) => p.price);
  const min = Math.min(...prices);
  const max = Math.max(...prices);
  const span = Math.max(0.01, max - min);
  const w = 120;
  const h = 30;
  const pts = series
    .map((p, i) => {
      const x = (i / (series.length - 1)) * w;
      const y = h - ((p.price - min) / span) * (h - 4) - 2;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-8 overflow-visible">
      <polyline
        fill="none"
        stroke={positive ? '#10B981' : '#EF4444'}
        strokeWidth="1.6"
        points={pts}
      />
    </svg>
  );
}

function formatIndexValue(idx: MarketIndexQuote): string {
  if (idx.currentValue <= 0) return 'Unavailable';
  return idx.currentValue.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function formatIstTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'Asia/Kolkata',
    });
  } catch {
    return '';
  }
}

export function DashboardPage({
  pulse,
  sectors,
  stocks,
  scannerMatches,
  hourlyData,
  onNavigate,
}: DashboardPageProps) {
  const { profile, watchlist, journal, updateProfileSettings } = useAuth();
  const [editingTarget, setEditingTarget] = useState(false);
  const [targetInput, setTargetInput] = useState('');
  const [savingTarget, setSavingTarget] = useState(false);
  const [targetScope, setTargetScope] = useState<'today' | 'all'>('today');

  // Sector Heatmap controls
  const [sectorSearch, setSectorSearch] = useState('');
  const [sectorSort, setSectorSort] = useState<SectorSortMode>('strongest');
  const [classFilter, setClassFilter] = useState<'ALL' | SectorClassification>('ALL');
  const [quadrantFilter, setQuadrantFilter] = useState<'ALL' | SectorRotationQuadrant>('ALL');
  const [showAllSectors, setShowAllSectors] = useState(false);

  const todayStr = new Date().toISOString().slice(0, 10);

  const stats = useMemo(() => {
    const realizedTrades = journal.filter((j) => j.status === 'CLOSED' || j.status === 'PARTIAL');
    const winningTrades = realizedTrades.filter((j) => j.netPnl > 0).length;
    const losingTrades = realizedTrades.filter((j) => j.netPnl < 0).length;
    const totalPnl = realizedTrades.reduce((sum, j) => sum + j.netPnl, 0);
    const decided = winningTrades + losingTrades;
    const winRate = decided > 0 ? Math.round((winningTrades / decided) * 100) : 0;

    const todayPnl = realizedTrades
      .filter((j) => j.tradeDate === todayStr)
      .reduce((sum, j) => sum + j.netPnl, 0);

    return {
      totalTrades: journal.length,
      winningTrades,
      losingTrades,
      totalPnl,
      todayPnl,
      winRate,
    };
  }, [journal, todayStr]);

  const activeTarget = profile?.dailyProfitTarget ?? 0;
  const achievedProfit = targetScope === 'today' ? stats.todayPnl : stats.totalPnl;
  const remainingTarget = activeTarget > 0 ? Math.max(0, activeTarget - Math.max(0, achievedProfit)) : 0;
  const completionPct =
    activeTarget > 0 ? Math.min(100, Math.max(0, Math.round((achievedProfit / activeTarget) * 100))) : 0;

  async function handleSaveTarget(amount: number) {
    setSavingTarget(true);
    try {
      await updateProfileSettings({ dailyProfitTarget: Math.max(0, amount) });
      setEditingTarget(false);
    } finally {
      setSavingTarget(false);
    }
  }

  const filteredSectors = useMemo(() => {
    const q = sectorSearch.trim().toLowerCase();
    const list = sectors.filter((s) => {
      if (classFilter !== 'ALL' && s.classification !== classFilter) return false;
      if (quadrantFilter !== 'ALL' && s.quadrant !== quadrantFilter) return false;
      if (
        q &&
        !s.name.toLowerCase().includes(q) &&
        !s.description.toLowerCase().includes(q) &&
        !s.constituentSymbols.some((sym) => sym.toLowerCase().includes(q))
      ) {
        return false;
      }
      return true;
    });

    const sorted = [...list].sort((a, b) => {
      switch (sectorSort) {
        case 'strongest':
          return (b.dailyChangePct ?? -999) - (a.dailyChangePct ?? -999);
        case 'weakest':
          return (a.dailyChangePct ?? 999) - (b.dailyChangePct ?? 999);
        case 'highest_rs':
          return (b.relativeStrengthVsNifty ?? -999) - (a.relativeStrengthVsNifty ?? -999);
        case 'volume_activity':
          return (b.volumeActivityRatio ?? -999) - (a.volumeActivityRatio ?? -999);
        case 'improving':
          return (b.rsMomentum ?? -999) - (a.rsMomentum ?? -999);
        case 'declining':
          return (a.rsMomentum ?? 999) - (b.rsMomentum ?? 999);
      }
    });

    return sorted;
  }, [sectors, sectorSearch, sectorSort, classFilter, quadrantFilter]);

  const displayedSectors =
    showAllSectors || sectorSearch.trim().length > 0
      ? filteredSectors
      : filteredSectors.slice(0, 18);

  const featuredScanners = useMemo(() => scannerMatches.slice(0, 4), [scannerMatches]);
  const missingSlCount = useMemo(
    () => journal.filter((j) => j.status !== 'CLOSED' && (!j.stopLoss || j.stopLoss <= 0)).length,
    [journal]
  );

  return (
    <div className="space-y-6">
      {/* SECTION 1: HOMEPAGE — MARKET PULSE */}
      <section className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div>
            <p className="text-xs text-slate-400">
              Market Pulse · {pulse ? formatDataQualityLabel(pulse.dataQuality) : 'Loading'} ·{' '}
              {pulse?.lastUpdated ? `Updated ${formatIstTime(pulse.lastUpdated)} IST` : 'NSE/BSE'}
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight mt-0.5">
              Indian Market Pulse &amp; Swing Desk
            </h1>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onNavigate('scanners')}
              className="min-h-[40px] px-4 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold text-xs sm:text-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              12 Swing Scanners
            </button>
            <button
              type="button"
              onClick={() => onNavigate('backtest')}
              className="min-h-[40px] px-4 py-2 rounded-lg bg-[#111827] hover:bg-slate-800 border border-slate-700 text-slate-200 font-medium text-xs sm:text-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Backtesting Lab
            </button>
          </div>
        </div>

        {pulse?.staleWarning && (
          <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200">
            {pulse.staleWarning}
          </div>
        )}

        {/* Market Indices Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7 gap-3">
          {(pulse?.indices ?? []).map((idx) => {
            const positive = idx.changePoints >= 0;
            const isVix = idx.id === 'indiavix';
            const colorClass =
              idx.currentValue <= 0
                ? 'text-slate-500'
                : isVix
                  ? positive
                    ? 'text-amber-300'
                    : 'text-emerald-400'
                  : positive
                    ? 'text-emerald-400'
                    : 'text-red-400';

            return (
              <div
                key={idx.id}
                className="bg-[#111827] border border-slate-800/90 rounded-xl p-3.5 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-1 text-[10px] text-slate-400">
                  <span className="font-semibold text-slate-300 truncate">{idx.shortName}</span>
                  <span className="font-mono-num shrink-0">{idx.marketStatus}</span>
                </div>

                <div>
                  <p className="font-mono-num text-base sm:text-lg font-bold text-white">
                    {formatIndexValue(idx)}
                  </p>
                  <p className={`font-mono-num text-xs font-semibold ${colorClass}`}>
                    {idx.currentValue > 0
                      ? `${idx.changePoints >= 0 ? '+' : ''}${idx.changePoints.toFixed(1)} (${formatPct(idx.changePct)})`
                      : 'N/A'}
                  </p>
                </div>

                <MiniSparkline series={idx.intradaySeries} positive={positive} />

                <div className="flex items-center justify-between text-[10px] text-slate-500 pt-0.5 border-t border-slate-800/70">
                  <span className="font-mono-num">
                    Prev {idx.prevClose > 0 ? Math.round(idx.prevClose).toLocaleString('en-IN') : '—'}
                  </span>
                  <span>{idx.dataQuality}</span>
                </div>
              </div>
            );
          })}
        </div>

        {/* Market Condition Summary Bar */}
        {pulse?.marketCondition && (
          <div className="bg-[#111827] border border-slate-800/90 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="text-slate-400">Market Condition:</span>
                <span
                  className={`font-semibold ${
                    pulse.marketCondition.regime === 'BULLISH'
                      ? 'text-emerald-400'
                      : pulse.marketCondition.regime === 'CAUTIOUS_BEARISH'
                        ? 'text-red-400'
                        : 'text-amber-300'
                  }`}
                >
                  {pulse.marketCondition.regime.replace('_', ' ')}
                </span>
                <span className="text-slate-600">·</span>
                <span className="font-mono-num text-slate-300">
                  NIFTY vs 20D {formatPct(pulse.marketCondition.niftyVs20DmaPct)}
                </span>
                <span className="text-slate-600">·</span>
                <span className="font-mono-num text-slate-300">
                  50D {formatPct(pulse.marketCondition.niftyVs50DmaPct)}
                </span>
                <span className="text-slate-600">·</span>
                <span className="font-mono-num text-slate-300">
                  Breadth{' '}
                  <span className="text-emerald-400">{pulse.marketCondition.advances}A</span> /{' '}
                  <span className="text-red-400">{pulse.marketCondition.declines}D</span>
                </span>
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">
                {pulse.marketCondition.summary}
              </p>
            </div>

            <button
              type="button"
              onClick={() => onNavigate('sectorDetail', { sectorId: sectors[0]?.id })}
              className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-[#090D16] hover:bg-slate-800 border border-slate-700 text-xs font-medium text-sky-300 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Inspect Leading Sector →
            </button>
          </div>
        )}
      </section>

      {/* SECTION 2: COMPLETE SECTOR ROTATION HEATMAP */}
      <section className="bg-[#111827] border border-slate-800/90 rounded-2xl p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-3">
          <div>
            <p className="text-xs text-slate-400">
              Complete Indian Market Directory ({sectors.length} Official Indices, Industries &amp; Emerging Themes)
            </p>
            <h2 className="font-display text-xl font-bold text-white mt-0.5">
              Sector Rotation Heatmap
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={sectorSearch}
                onChange={(e) => setSectorSearch(e.target.value)}
                placeholder="Search AI, Water, Solar, PSU, Defence..."
                className="min-h-[38px] w-56 sm:w-64 pl-8 pr-3 py-1.5 rounded-lg bg-[#090D16] border border-slate-800 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-500"
              />
            </div>

            <select
              value={sectorSort}
              onChange={(e) => setSectorSort(e.target.value as SectorSortMode)}
              className="min-h-[38px] px-3 py-1.5 rounded-lg bg-[#090D16] border border-slate-800 text-xs text-white focus:outline-none focus:border-sky-500"
            >
              <option value="strongest">Sort: Strongest Sectors</option>
              <option value="weakest">Sort: Weakest Sectors</option>
              <option value="highest_rs">Sort: Highest Rel. Strength</option>
              <option value="volume_activity">Sort: Volume Activity</option>
              <option value="improving">Sort: Improving Momentum</option>
              <option value="declining">Sort: Declining Momentum</option>
            </select>
          </div>
        </div>

        {/* Classification & Rotation Quadrant Filter Strips */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'ALL', label: `All (${sectors.length})` },
                { id: 'OFFICIAL_INDEX', label: 'Official Exchange Indices' },
                { id: 'INDUSTRY', label: 'Industry Classifications' },
                { id: 'THEMATIC_BASKET', label: 'Custom Thematic Baskets' },
              ] as const
            ).map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setClassFilter(c.id)}
                className={`min-h-[32px] px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer ${
                  classFilter === c.id
                    ? 'bg-sky-500 text-slate-950 font-semibold'
                    : 'bg-[#090D16] border border-slate-800 text-slate-300 hover:text-white'
                }`}
              >
                {c.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(['ALL', 'LEADING', 'IMPROVING', 'WEAKENING', 'LAGGING'] as const).map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => setQuadrantFilter(q)}
                className={`min-h-[32px] px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                  quadrantFilter === q
                    ? 'bg-slate-800 text-sky-300 border border-sky-500/40'
                    : 'bg-[#090D16] text-slate-400 hover:text-slate-200'
                }`}
              >
                {q === 'ALL' ? 'All Quadrants' : q}
              </button>
            ))}
          </div>
        </div>

        {/* Heatmap Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {displayedSectors.map((sec) => {
            const toneStyles =
              sec.colorTone === 'GREEN'
                ? 'bg-emerald-500/10 border-emerald-500/30 hover:border-emerald-400/60'
                : sec.colorTone === 'RED'
                  ? 'bg-red-500/10 border-red-500/30 hover:border-red-400/60'
                  : sec.colorTone === 'NEUTRAL'
                    ? 'bg-[#090D16] border-slate-700 hover:border-slate-500'
                    : 'bg-slate-900/60 border-slate-800 hover:border-slate-700';

            const changeColor =
              sec.dailyChangePct === null
                ? 'text-slate-500'
                : sec.dailyChangePct > 0.15
                  ? 'text-emerald-400'
                  : sec.dailyChangePct < -0.15
                    ? 'text-red-400'
                    : 'text-slate-300';

            return (
              <button
                key={sec.id}
                type="button"
                onClick={() => onNavigate('sectorDetail', { sectorId: sec.id })}
                className={`text-left p-3.5 rounded-xl border transition-colors cursor-pointer space-y-2 ${toneStyles}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[10px] text-slate-400 truncate">
                      #{sec.strengthRank} ·{' '}
                      {sec.classification === 'OFFICIAL_INDEX'
                        ? 'Official Index'
                        : sec.classification === 'THEMATIC_BASKET'
                          ? 'Thematic Basket'
                          : 'Industry'}{' '}
                      · {sec.quadrant}
                    </p>
                    <h3 className="text-sm font-semibold text-white truncate mt-0.5">{sec.name}</h3>
                  </div>

                  <span className={`font-mono-num text-sm font-bold shrink-0 ${changeColor}`}>
                    {sec.dailyChangePct !== null ? formatPct(sec.dailyChangePct) : 'N/A'}
                  </span>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400 font-mono-num">
                  <span>
                    RS{' '}
                    <strong
                      className={
                        (sec.relativeStrengthVsNifty ?? 0) >= 0 ? 'text-emerald-300' : 'text-red-300'
                      }
                    >
                      {sec.relativeStrengthVsNifty !== null
                        ? formatPct(sec.relativeStrengthVsNifty)
                        : '—'}
                    </strong>
                  </span>
                  <span>
                    Vol{' '}
                    <strong className="text-slate-200">
                      {sec.volumeActivityRatio !== null ? `${sec.volumeActivityRatio}x` : '—'}
                    </strong>
                  </span>
                  <span>
                    <span className="text-emerald-400">{sec.advancingCount}▲</span>{' '}
                    <span className="text-red-400">{sec.decliningCount}▼</span>
                  </span>
                  <span className="text-slate-300">{sec.trend}</span>
                </div>
              </button>
            );
          })}
        </div>

        {filteredSectors.length > 18 && sectorSearch.trim().length === 0 && (
          <div className="flex justify-center pt-1">
            <button
              type="button"
              onClick={() => setShowAllSectors((prev) => !prev)}
              className="min-h-[38px] px-4 py-1.5 rounded-lg bg-[#090D16] hover:bg-slate-800 border border-slate-700 text-xs font-medium text-sky-300 cursor-pointer"
            >
              {showAllSectors
                ? 'Collapse Heatmap'
                : `Show All ${filteredSectors.length} Sectors & Themes`}
            </button>
          </div>
        )}
      </section>

      {missingSlCount > 0 && (
        <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs sm:text-sm text-amber-200">
            <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0" />
            <span>
              {missingSlCount} active journal {missingSlCount === 1 ? 'position has' : 'positions have'} no stop loss set. Review risk immediately.
            </span>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('journal')}
            className="text-xs font-semibold text-amber-300 hover:text-amber-200 whitespace-nowrap shrink-0 cursor-pointer"
          >
            Review Journal
          </button>
        </div>
      )}

      {/* SECTION 3: PERSONAL KPIs */}
      <section className="grid grid-cols-2 lg:grid-cols-5 gap-3 sm:gap-4">
        <div className="bg-[#111827] border border-slate-800/90 rounded-xl p-4 space-y-1">
          <p className="text-xs text-slate-400">Total Trades</p>
          <p className="font-mono-num text-xl sm:text-2xl font-bold text-white">
            {stats.totalTrades}
          </p>
          <p className="text-[11px] text-slate-500">Logged in private journal</p>
        </div>

        <div className="bg-[#111827] border border-slate-800/90 rounded-xl p-4 space-y-1">
          <p className="text-xs text-slate-400">Wins / Losses</p>
          <p className="font-mono-num text-xl sm:text-2xl font-bold text-white">
            <span className="text-emerald-400">{stats.winningTrades}</span>
            <span className="text-slate-600 mx-1">/</span>
            <span className="text-red-400">{stats.losingTrades}</span>
          </p>
          <p className="text-[11px] text-slate-500">Closed &amp; partial exits</p>
        </div>

        <div className="bg-[#111827] border border-slate-800/90 rounded-xl p-4 space-y-1">
          <p className="text-xs text-slate-400">Total Net P&amp;L</p>
          <p
            className={`font-mono-num text-xl sm:text-2xl font-bold ${
              stats.totalPnl >= 0 ? 'text-emerald-400' : 'text-red-400'
            }`}
          >
            {formatINR(stats.totalPnl, true)}
          </p>
          <p className="text-[11px] text-slate-500">After estimated charges</p>
        </div>

        <div className="bg-[#111827] border border-slate-800/90 rounded-xl p-4 space-y-1">
          <p className="text-xs text-slate-400">Win Rate</p>
          <p className="font-mono-num text-xl sm:text-2xl font-bold text-sky-400">
            {stats.winRate}%
          </p>
          <p className="text-[11px] text-slate-500">Realized accuracy</p>
        </div>

        <div className="col-span-2 lg:col-span-1 bg-[#111827] border border-slate-800/90 rounded-xl p-4 space-y-1">
          <p className="text-xs text-slate-400">Active Watchlist</p>
          <p className="font-mono-num text-xl sm:text-2xl font-bold text-white">
            {watchlist.length}
          </p>
          <button
            type="button"
            onClick={() => onNavigate('watchlist')}
            className="text-[11px] text-sky-400 hover:text-sky-300 font-medium cursor-pointer"
          >
            Watchlist &amp; alerts →
          </button>
        </div>
      </section>

      {/* Personal Profit Target + Dedicated Scanner Engines */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6">
        <div className="lg:col-span-7 bg-[#111827] border border-slate-800/90 rounded-2xl p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-xs text-slate-400">Personal Profit Target</p>
              <h2 className="font-display text-lg sm:text-xl font-bold text-white mt-0.5">
                {activeTarget > 0 ? formatINR(activeTarget) : 'Set Your Personal Target'}
              </h2>
            </div>

            <div className="flex items-center gap-2">
              <div className="flex items-center p-0.5 bg-[#090D16] border border-slate-800 rounded-lg text-xs">
                <button
                  type="button"
                  onClick={() => setTargetScope('today')}
                  className={`px-2.5 py-1 rounded-md font-medium cursor-pointer transition-colors ${
                    targetScope === 'today' ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Today
                </button>
                <button
                  type="button"
                  onClick={() => setTargetScope('all')}
                  className={`px-2.5 py-1 rounded-md font-medium cursor-pointer transition-colors ${
                    targetScope === 'all' ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Cumulative
                </button>
              </div>
              <button
                type="button"
                onClick={() => {
                  setTargetInput(activeTarget > 0 ? String(activeTarget) : '5000');
                  setEditingTarget((prev) => !prev);
                }}
                className="min-h-[36px] px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>{activeTarget > 0 ? 'Change Target' : 'Set Target'}</span>
              </button>
            </div>
          </div>

          {(editingTarget || activeTarget === 0) && (
            <div className="p-4 rounded-xl bg-[#090D16] border border-slate-800 space-y-3">
              <p className="text-xs text-slate-300">
                Choose any target amount independently (e.g. ₹2,000, ₹3,000, ₹5,000, ₹10,000 or custom):
              </p>
              <div className="flex flex-wrap gap-2">
                {TARGET_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    disabled={savingTarget}
                    onClick={() => handleSaveTarget(preset)}
                    className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-mono-num font-medium border transition-colors cursor-pointer ${
                      activeTarget === preset
                        ? 'bg-sky-500/20 border-sky-500 text-sky-300'
                        : 'bg-[#111827] border-slate-700 text-slate-300 hover:border-slate-500'
                    }`}
                  >
                    {formatINR(preset)}
                  </button>
                ))}
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const val = Number(targetInput);
                  if (!Number.isNaN(val) && val >= 0) {
                    void handleSaveTarget(val);
                  }
                }}
                className="flex flex-col sm:flex-row gap-2"
              >
                <input
                  type="number"
                  min={0}
                  step={100}
                  value={targetInput}
                  onChange={(e) => setTargetInput(e.target.value)}
                  placeholder="Enter custom target in ₹ (e.g. 7500)"
                  className="flex-1 min-h-[42px] px-3 py-2 rounded-lg bg-[#111827] border border-slate-700 text-sm font-mono-num text-white focus:outline-none focus:border-sky-500"
                />
                <button
                  type="submit"
                  disabled={savingTarget}
                  className="min-h-[42px] px-4 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Check className="w-4 h-4" />
                  Save Target
                </button>
              </form>
            </div>
          )}

          {activeTarget > 0 && (
            <div className="space-y-3">
              <div className="w-full h-3 rounded-full bg-[#090D16] border border-slate-800 overflow-hidden">
                <div
                  className={`h-full transition-all duration-300 ${
                    completionPct >= 100 ? 'bg-emerald-500' : 'bg-sky-500'
                  }`}
                  style={{ width: `${completionPct}%` }}
                />
              </div>

              <div className="grid grid-cols-3 gap-3 pt-1">
                <div>
                  <p className="text-xs text-slate-400">Achieved Profit</p>
                  <p
                    className={`font-mono-num text-base sm:text-lg font-semibold mt-0.5 ${
                      achievedProfit >= 0 ? 'text-emerald-400' : 'text-red-400'
                    }`}
                  >
                    {formatINR(achievedProfit, true)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-400">Remaining</p>
                  <p className="font-mono-num text-base sm:text-lg font-semibold text-slate-200 mt-0.5">
                    {formatINR(remainingTarget)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-400">Completion</p>
                  <p className="font-mono-num text-base sm:text-lg font-semibold text-sky-400 mt-0.5">
                    {completionPct}%
                  </p>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Dedicated Scanners Launcher */}
        <div className="lg:col-span-5 bg-[#111827] border border-slate-800/90 rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs text-slate-400">Direct Scanner Access</p>
              <h2 className="font-display text-lg font-bold text-white">6 Dedicated Engines</h2>
            </div>
            <Radar className="w-5 h-5 text-sky-400" />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            {[
              { label: 'Breakout Scanner', category: 'breakout' },
              { label: 'Volume Scanner', category: 'volume' },
              { label: 'Price Action', category: 'price_action' },
              { label: 'Trend Scanner', category: 'trend' },
              { label: 'Consolidation', category: 'consolidation' },
            ].map((item) => (
              <button
                key={item.category}
                type="button"
                onClick={() => onNavigate('scanners', { category: item.category })}
                className="min-h-[44px] px-3 py-2.5 rounded-xl bg-[#090D16] hover:bg-slate-800/80 border border-slate-800 text-left text-xs font-medium text-slate-200 flex items-center justify-between gap-2 transition-colors cursor-pointer"
              >
                <span className="truncate">{item.label}</span>
                <ArrowUpRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              </button>
            ))}

            <button
              type="button"
              onClick={() => onNavigate('hourly')}
              className="min-h-[44px] px-3 py-2.5 rounded-xl bg-sky-500/10 hover:bg-sky-500/20 border border-sky-500/30 text-left text-xs font-semibold text-sky-300 flex items-center justify-between gap-2 transition-colors cursor-pointer"
            >
              <span className="truncate">Hourly Breakout Lab</span>
              <Clock className="w-3.5 h-3.5 text-sky-400 shrink-0" />
            </button>
          </div>

          <div className="pt-2 border-t border-slate-800/80 flex items-center justify-between text-xs text-slate-400">
            <span>
              Universe: <strong className="text-slate-200">{stocks.length} NSE stocks</strong>
            </span>
            <span>
              Hourly Watch:{' '}
              <strong className="text-amber-300">
                {hourlyData?.candidates.length ?? 0} unconfirmed
              </strong>
            </span>
          </div>
        </div>
      </section>

      {/* Top Ranked Setup Candidates & Recent Trading Activity */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6">
        <div className="lg:col-span-7 bg-[#111827] border border-slate-800/90 rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-lg font-bold text-white">Top Ranked Swing Candidates</h2>
              <p className="text-xs text-slate-400">Scored 0–100 on trend, RS vs NIFTY &amp; volume</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('scanners')}
              className="text-xs font-medium text-sky-400 hover:text-sky-300 whitespace-nowrap cursor-pointer"
            >
              View all ({scannerMatches.length})
            </button>
          </div>

          <div className="divide-y divide-slate-800/80">
            {featuredScanners.map((match) => (
              <div
                key={match.id}
                className="py-3 first:pt-1 last:pb-1 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <button
                  type="button"
                  onClick={() =>
                    onNavigate('chart', {
                      symbol: match.symbol,
                      chartOverlay: {
                        setupName: match.setupName,
                        entryLow: match.entryLow,
                        entryHigh: match.entryHigh,
                        stopLoss: match.stopLoss,
                        target: match.target,
                        breakoutLevel: match.breakoutLevel,
                      },
                    })
                  }
                  className="space-y-0.5 min-w-0 text-left group cursor-pointer"
                >
                  <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-white group-hover:text-sky-300 transition-colors">
                    <span>{match.symbol}</span>
                    <span className="text-slate-500 font-normal">·</span>
                    <span className="text-sky-400 font-normal truncate">{match.setupName}</span>
                    <span className="text-slate-500 font-normal">·</span>
                    <span className="font-mono-num text-xs text-emerald-400">Score {match.setupScore}</span>
                  </div>
                  <p className="text-xs text-slate-400">
                    {match.breakoutStatus} · Entry {match.entryZone} · SL {formatPriceINR(match.stopLoss)}
                  </p>
                </button>

                <div className="flex items-center justify-between sm:justify-end gap-2 sm:gap-3 shrink-0">
                  <div className="text-left sm:text-right mr-1">
                    <p className="font-mono-num text-sm font-semibold text-white">
                      {formatPriceINR(match.ltp)}
                    </p>
                    <p
                      className={`font-mono-num text-xs ${
                        match.changePct >= 0 ? 'text-emerald-400' : 'text-red-400'
                      }`}
                    >
                      {formatPct(match.changePct)} · R:R 1:{match.riskRewardRatio}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onNavigate('chart', {
                        symbol: match.symbol,
                        chartOverlay: {
                          setupName: match.setupName,
                          entryLow: match.entryLow,
                          entryHigh: match.entryHigh,
                          stopLoss: match.stopLoss,
                          target: match.target,
                          breakoutLevel: match.breakoutLevel,
                        },
                      })
                    }
                    className="min-h-[36px] px-3 py-1.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/35 text-xs font-semibold text-sky-300 cursor-pointer"
                  >
                    Chart
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('research', { symbol: match.symbol })}
                    className="min-h-[36px] px-3 py-1.5 rounded-lg bg-[#090D16] hover:bg-slate-800 border border-slate-700 text-xs font-medium text-slate-200 cursor-pointer"
                  >
                    Research
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-5 bg-[#111827] border border-slate-800/90 rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-lg font-bold text-white">Recent Trading Activity</h2>
            <button
              type="button"
              onClick={() => onNavigate('journal')}
              className="text-xs font-medium text-sky-400 hover:text-sky-300 cursor-pointer"
            >
              Open Journal
            </button>
          </div>

          {journal.length === 0 ? (
            <div className="py-8 text-center space-y-3 border border-dashed border-slate-800 rounded-xl p-4">
              <p className="text-sm text-slate-300 font-medium">No trades logged yet</p>
              <p className="text-xs text-slate-500">
                Record your first swing entry with stop loss and target to track profit target progress.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('journal')}
                className="min-h-[38px] px-4 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold text-xs cursor-pointer"
              >
                Log First Trade
              </button>
            </div>
          ) : (
            <div className="divide-y divide-slate-800/80">
              {journal.slice(0, 5).map((entry) => (
                <div key={entry.id} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-sm font-semibold text-white">
                      {entry.netPnl >= 0 ? (
                        <TrendingUp className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                      ) : (
                        <TrendingDown className="w-3.5 h-3.5 text-red-400 shrink-0" />
                      )}
                      <span>{entry.symbol}</span>
                      <span className="text-xs font-normal text-slate-400">
                        · {entry.status} {entry.marginType ? `· ${entry.marginType}` : ''}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 truncate">
                      {entry.tradeDate} · {entry.setupName} · Qty {entry.quantity}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p
                      className={`font-mono-num text-sm font-semibold ${
                        entry.status === 'OPEN'
                          ? 'text-slate-300'
                          : entry.netPnl >= 0
                            ? 'text-emerald-400'
                            : 'text-red-400'
                      }`}
                    >
                      {entry.status === 'OPEN' ? 'Open' : formatINR(entry.netPnl, true)}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}

          {watchlist.length > 0 && (
            <div className="pt-3 border-t border-slate-800/80 flex items-center justify-between text-xs">
              <span className="inline-flex items-center gap-1.5 text-slate-400">
                <BookmarkCheck className="w-4 h-4 text-sky-400" />
                {watchlist.length} stocks tracked in watchlist
              </span>
              <button
                type="button"
                onClick={() => onNavigate('watchlist')}
                className="text-sky-400 hover:text-sky-300 font-medium cursor-pointer"
              >
                Open Watchlist
              </button>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
