import { useEffect, useMemo, useState } from 'react';
import {
  Bookmark,
  BookmarkCheck,
  Calculator,
  CandlestickChart as CandlestickIcon,
  ChevronDown,
  ChevronUp,
  FileText,
  Search,
} from 'lucide-react';
import { CandlestickChart } from '../components/CandlestickChart';
import type { ChartScannerOverlay } from '../components/InteractiveTradingChart';
import { useAuth } from '../contexts/AuthContext';
import type {
  BreakoutRetestStatus,
  DataQuality,
  ScannerCategory,
  ScannerMatch,
  SetupDefinition,
  SetupId,
} from '../types/market';
import { formatDataQualityLabel, formatPct, formatPriceINR } from '../utils/formatters';
import type { AppRoute } from './DashboardPage';

interface ScannersPageProps {
  matches: ScannerMatch[];
  categories: { id: ScannerCategory; label: string; description: string }[];
  setups: SetupDefinition[];
  dataQuality?: DataQuality;
  initialCategory?: string;
  onNavigate: (
    route: AppRoute,
    options?: {
      symbol?: string;
      chartOverlay?: ChartScannerOverlay | null;
      riskPrefill?: { entry: number; sl: number; target: number; symbol: string };
    }
  ) => void;
}

const BREAKOUT_STATUS_OPTIONS: Array<'ALL' | BreakoutRetestStatus> = [
  'ALL',
  'Breakout confirmed',
  'Approaching breakout',
  'Retest candidate',
  'Retest confirmed',
  'Candidate',
  'Failed setup',
];

function getStatusColor(status: BreakoutRetestStatus): string {
  switch (status) {
    case 'Breakout confirmed':
    case 'Retest confirmed':
      return 'text-emerald-400';
    case 'Approaching breakout':
    case 'Retest candidate':
      return 'text-amber-300';
    case 'Failed setup':
      return 'text-red-400';
    default:
      return 'text-slate-300';
  }
}

export function ScannersPage({
  matches,
  categories,
  setups,
  dataQuality = 'DELAYED',
  initialCategory,
  onNavigate,
}: ScannersPageProps) {
  const { watchlist, scannerSetting, addToWatchlist, saveScannerSettings } = useAuth();
  const [activeCategory, setActiveCategory] = useState<string>(
    initialCategory || scannerSetting?.activeCategory || 'all'
  );
  const [activeSetup, setActiveSetup] = useState<SetupId | 'all'>('all');
  const [minRR, setMinRR] = useState<number>(scannerSetting?.minRiskReward ?? 1.5);
  const [statusFilter, setStatusFilter] = useState<'ALL' | BreakoutRetestStatus>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [addingSymbol, setAddingSymbol] = useState<string | null>(null);

  useEffect(() => {
    if (initialCategory) {
      setActiveCategory(initialCategory);
      setActiveSetup('all');
    }
  }, [initialCategory]);

  const visibleSetups = useMemo(() => {
    if (activeCategory === 'all') return setups;
    return setups.filter((s) => s.category === activeCategory);
  }, [setups, activeCategory]);

  const filteredMatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return matches.filter((m) => {
      if (activeCategory !== 'all' && m.category !== activeCategory) return false;
      if (activeSetup !== 'all' && m.setupId !== activeSetup) return false;
      if (statusFilter !== 'ALL' && m.breakoutStatus !== statusFilter) return false;
      if (m.riskRewardRatio < minRR) return false;
      if (
        q &&
        !m.symbol.toLowerCase().includes(q) &&
        !m.stockName.toLowerCase().includes(q) &&
        !m.setupName.toLowerCase().includes(q) &&
        !m.sector.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [matches, activeCategory, activeSetup, statusFilter, minRR, searchQuery]);

  const watchlistSymbols = useMemo(() => new Set(watchlist.map((w) => w.symbol)), [watchlist]);

  function handleSelectCategory(cat: string) {
    setActiveCategory(cat);
    setActiveSetup('all');
    void saveScannerSettings({
      activeCategory: cat,
      minRiskReward: minRR,
      preferredSetups: scannerSetting?.preferredSetups ?? [],
    });
  }

  async function handleAddWatchlist(match: ScannerMatch) {
    setAddingSymbol(match.id);
    try {
      await addToWatchlist({
        symbol: match.symbol,
        companyName: match.stockName,
        setupName: match.setupName,
        timeframe: match.timeframe,
        entryZone: match.entryZone,
        stopLoss: match.stopLoss,
        target: match.target,
        notes: match.matchReason,
      });
    } finally {
      setAddingSymbol(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <p className="text-xs text-slate-400">
            12 Swing Trading Setups · {formatDataQualityLabel(dataQuality)} · Setup Score &amp; Breakout Status
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight mt-0.5">
            Swing Scanners
          </h1>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('hourly')}
          className="min-h-[40px] px-4 py-2 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/30 text-sky-300 font-semibold text-xs sm:text-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          Open Special Hourly Breakout Lab →
        </button>
      </div>

      {/* 6 Dedicated Scanner Categories Switcher */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {categories.map((cat) => (
          <button
            key={cat.id}
            type="button"
            onClick={() => handleSelectCategory(cat.id)}
            className={`min-h-[40px] px-3.5 py-2 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              activeCategory === cat.id
                ? 'bg-sky-500 text-slate-950 font-semibold'
                : 'bg-[#111827] border border-slate-800 text-slate-300 hover:text-white hover:border-slate-700'
            }`}
          >
            {cat.label}
          </button>
        ))}
      </div>

      {/* Filters Bar */}
      <div className="bg-[#111827] border border-slate-800/90 rounded-2xl p-4 space-y-4">
        <div className="flex flex-col md:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter by NSE symbol, stock name, sector, or setup..."
              className="w-full min-h-[42px] pl-9 pr-3 py-2 rounded-lg bg-[#090D16] border border-slate-800 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-500"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'ALL' | BreakoutRetestStatus)}
            className="min-h-[42px] px-3 py-2 rounded-lg bg-[#090D16] border border-slate-800 text-xs sm:text-sm text-white focus:outline-none focus:border-sky-500"
          >
            {BREAKOUT_STATUS_OPTIONS.map((st) => (
              <option key={st} value={st}>
                {st === 'ALL' ? 'Status: All Stages' : st}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-2 shrink-0">
            <label htmlFor="min-rr-select" className="text-xs text-slate-400 whitespace-nowrap">
              Min R:R
            </label>
            <select
              id="min-rr-select"
              value={minRR}
              onChange={(e) => {
                const next = Number(e.target.value);
                setMinRR(next);
                void saveScannerSettings({
                  activeCategory,
                  minRiskReward: next,
                  preferredSetups: scannerSetting?.preferredSetups ?? [],
                });
              }}
              className="min-h-[42px] px-3 py-2 rounded-lg bg-[#090D16] border border-slate-800 text-sm font-mono-num text-white focus:outline-none focus:border-sky-500"
            >
              <option value={1.0}>1 : 1.0+</option>
              <option value={1.5}>1 : 1.5+</option>
              <option value={2.0}>1 : 2.0+</option>
              <option value={2.2}>1 : 2.2+</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setActiveSetup('all')}
            className={`min-h-[34px] px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
              activeSetup === 'all'
                ? 'bg-slate-800 text-white'
                : 'bg-[#090D16] text-slate-400 hover:text-slate-200'
            }`}
          >
            All ({visibleSetups.length})
          </button>
          {visibleSetups.map((setup) => (
            <button
              key={setup.id}
              type="button"
              onClick={() => setActiveSetup(setup.id)}
              className={`min-h-[34px] px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                activeSetup === setup.id
                  ? 'bg-slate-800 text-sky-300 border border-sky-500/40'
                  : 'bg-[#090D16] text-slate-400 hover:text-slate-200'
              }`}
            >
              {setup.name}
            </button>
          ))}
        </div>
      </div>

      {/* Results Count */}
      <div className="flex items-center justify-between text-xs text-slate-400">
        <span>
          Showing <strong className="text-slate-200 font-mono-num">{filteredMatches.length}</strong> qualifying swing setups (sorted by Setup Score)
        </span>
        <span>Unconfirmed setups are never marked confirmed prematurely</span>
      </div>

      {/* Empty State */}
      {filteredMatches.length === 0 ? (
        <div className="bg-[#111827] border border-dashed border-slate-800 rounded-2xl p-8 text-center space-y-3">
          <p className="text-base font-semibold text-white">
            {dataQuality === 'DISCONNECTED' && matches.length === 0
              ? 'Market Data Not Connected'
              : 'No stocks match the current setup criteria'}
          </p>
          <p className="text-xs text-slate-400 max-w-md mx-auto">
            {dataQuality === 'DISCONNECTED' && matches.length === 0
              ? 'No scan results are fabricated when live or delayed market feeds are disconnected and Demo Mode is off. Connect SmartAPI or retry the market feed.'
              : 'No stocks qualified for the active filter or setup conditions right now. Try lowering Min R:R or switching to All 12 Setups.'}
          </p>
          <button
            type="button"
            onClick={() => {
              setActiveCategory('all');
              setActiveSetup('all');
              setStatusFilter('ALL');
              setMinRR(1.0);
              setSearchQuery('');
            }}
            className="min-h-[40px] px-4 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold text-xs cursor-pointer"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 sm:gap-5">
          {filteredMatches.map((match) => {
            const isExpanded = expandedId === match.id;
            const inWatchlist = watchlistSymbols.has(match.symbol);

            return (
              <article
                key={match.id}
                className="bg-[#111827] border border-slate-800/90 rounded-2xl p-5 space-y-4"
              >
                {/* Header */}
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                      <span className="font-semibold text-sky-400">{match.setupName}</span>
                      <span aria-hidden="true">·</span>
                      <span className={`font-semibold ${getStatusColor(match.breakoutStatus)}`}>
                        {match.breakoutStatus}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{match.sector}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-num text-white">Score {match.setupScore}/100</span>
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
                      className="text-left group cursor-pointer max-w-full"
                    >
                      <h2 className="font-display text-lg font-bold text-white group-hover:text-sky-300 transition-colors truncate">
                        {match.stockName}{' '}
                        <span className="text-sm font-mono-num font-normal text-slate-400">
                          ({match.symbol} · {match.timeframe} · {match.dataQuality} · {match.lastUpdated.slice(11, 16)} UTC)
                        </span>
                      </h2>
                    </button>
                  </div>

                  <div className="text-right shrink-0">
                    <p className="font-mono-num text-lg font-bold text-white">
                      {formatPriceINR(match.ltp)}
                    </p>
                    <p
                      className={`font-mono-num text-xs font-medium ${
                        match.changePct >= 0 ? 'text-emerald-400' : 'text-red-400'
                      }`}
                    >
                      {formatPct(match.changePct)} · Vol {match.volumeRatio}x
                    </p>
                  </div>
                </div>

                {/* Trend & RS Bar */}
                <div className="flex flex-wrap items-center gap-4 text-[11px] font-mono-num text-slate-400">
                  <span>Daily: <strong className="text-slate-200">{match.dailyTrend}</strong></span>
                  <span>Weekly: <strong className="text-slate-200">{match.weeklyTrend}</strong></span>
                  <span>
                    RS vs NIFTY:{' '}
                    <strong className={match.relativeStrength >= 0 ? 'text-emerald-400' : 'text-red-400'}>
                      {formatPct(match.relativeStrength)}
                    </strong>
                  </span>
                  <span>Breakout Pivot: <strong className="text-amber-300">{formatPriceINR(match.breakoutLevel)}</strong></span>
                </div>

                {/* Trade Levels Grid */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 py-3 border-y border-slate-800/80">
                  <div>
                    <p className="text-[11px] text-slate-400">Entry Zone</p>
                    <p className="font-mono-num text-xs sm:text-sm font-semibold text-sky-300 mt-0.5">
                      {match.entryZone}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-slate-400">Stop Loss</p>
                    <p className="font-mono-num text-xs sm:text-sm font-semibold text-red-400 mt-0.5">
                      {formatPriceINR(match.stopLoss)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-slate-400">Target</p>
                    <p className="font-mono-num text-xs sm:text-sm font-semibold text-emerald-400 mt-0.5">
                      {formatPriceINR(match.target)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-slate-400">Risk : Reward</p>
                    <p className="font-mono-num text-xs sm:text-sm font-semibold text-white mt-0.5">
                      1 : {match.riskRewardRatio}
                    </p>
                  </div>
                </div>

                {/* Match Explanation */}
                <div className="space-y-2">
                  <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                    {match.matchReason}
                  </p>
                  <ul className="space-y-1 text-xs text-slate-400">
                    {match.conditionsMet.map((cond) => (
                      <li key={cond} className="flex items-start gap-2">
                        <span className="text-emerald-400 font-bold">✓</span>
                        <span>{cond}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {/* Chart Area */}
                <div>
                  <button
                    type="button"
                    onClick={() => setExpandedId(isExpanded ? null : match.id)}
                    className="w-full min-h-[38px] px-3 py-2 rounded-lg bg-[#090D16] hover:bg-slate-800/70 border border-slate-800 text-xs font-medium text-slate-200 flex items-center justify-between cursor-pointer"
                  >
                    <span>
                      {isExpanded ? 'Hide Technical Chart' : `View ${match.timeframe} Candlestick Chart`}
                    </span>
                    {isExpanded ? (
                      <ChevronUp className="w-4 h-4 text-slate-400" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-slate-400" />
                    )}
                  </button>

                  {isExpanded && (
                    <div className="mt-3">
                      <CandlestickChart
                        candles={match.candles}
                        entryLow={match.entryLow}
                        entryHigh={match.entryHigh}
                        breakoutLevel={match.breakoutLevel}
                        stopLoss={match.stopLoss}
                        target={match.target}
                        title={`${match.symbol} · ${match.timeframe}`}
                      />
                    </div>
                  )}
                </div>

                {/* Action Bar */}
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    disabled={addingSymbol === match.id}
                    onClick={() => handleAddWatchlist(match)}
                    className={`min-h-[40px] px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                      inWatchlist
                        ? 'bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/25'
                        : 'bg-sky-500 hover:bg-sky-400 text-slate-950'
                    }`}
                  >
                    {inWatchlist ? (
                      <>
                        <BookmarkCheck className="w-3.5 h-3.5" />
                        <span>Saved in Watchlist</span>
                      </>
                    ) : (
                      <>
                        <Bookmark className="w-3.5 h-3.5" />
                        <span>{addingSymbol === match.id ? 'Saving...' : 'Add to Watchlist'}</span>
                      </>
                    )}
                  </button>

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
                    className="min-h-[40px] px-3.5 py-2 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/35 text-xs font-semibold text-sky-300 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <CandlestickIcon className="w-3.5 h-3.5" />
                    <span>Open Chart</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onNavigate('research', { symbol: match.symbol })}
                    className="min-h-[40px] px-3.5 py-2 rounded-lg bg-[#090D16] hover:bg-slate-800 border border-slate-700 text-xs font-medium text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <FileText className="w-3.5 h-3.5 text-slate-400" />
                    <span>Stock Detail</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      onNavigate('risk', {
                        riskPrefill: {
                          symbol: match.symbol,
                          entry: match.entryHigh,
                          sl: match.stopLoss,
                          target: match.target,
                        },
                      })
                    }
                    className="min-h-[40px] px-3.5 py-2 rounded-lg bg-[#090D16] hover:bg-slate-800 border border-slate-700 text-xs font-medium text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Calculator className="w-3.5 h-3.5 text-slate-400" />
                    <span>Size Position</span>
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
