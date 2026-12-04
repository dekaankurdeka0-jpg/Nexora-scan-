import { useMemo, useState } from 'react';
import {
  AlertCircle,
  Bookmark,
  BookmarkCheck,
  CandlestickChart as CandlestickIcon,
  Clock,
  FileText,
  Search,
} from 'lucide-react';
import { CandlestickChart } from '../components/CandlestickChart';
import type { ChartScannerOverlay, ChartTimeframe } from '../components/InteractiveTradingChart';
import { useAuth } from '../contexts/AuthContext';
import type { HourlyScannerResponse } from '../types/market';
import { formatPct, formatPriceINR } from '../utils/formatters';
import type { AppRoute } from './DashboardPage';

interface HourlyBreakoutPageProps {
  data: HourlyScannerResponse | null;
  loading: boolean;
  onNavigate: (
    route: AppRoute,
    options?: {
      symbol?: string;
      chartTimeframe?: ChartTimeframe;
      chartOverlay?: ChartScannerOverlay | null;
    }
  ) => void;
}

export function HourlyBreakoutPage({ data, loading, onNavigate }: HourlyBreakoutPageProps) {
  const { watchlist, addToWatchlist } = useAuth();
  const [selectedSymbol, setSelectedSymbol] = useState<string>('HAL');
  const [chartMode, setChartMode] = useState<'hourly' | 'daily'>('hourly');
  const [historyFilter, setHistoryFilter] = useState<'ALL' | 'WIN' | 'LOSS' | 'NO_TRIGGER'>('ALL');
  const [historySearch, setHistorySearch] = useState('');

  const watchlistSymbols = useMemo(() => new Set(watchlist.map((w) => w.symbol)), [watchlist]);

  const activeCandidate = useMemo(() => {
    if (!data?.candidates.length) return null;
    return data.candidates.find((c) => c.symbol === selectedSymbol) ?? data.candidates[0];
  }, [data, selectedSymbol]);

  const filteredHistory = useMemo(() => {
    if (!data?.historicalExamples) return [];
    const q = historySearch.trim().toLowerCase();
    return data.historicalExamples.filter((ex) => {
      if (historyFilter !== 'ALL' && ex.result !== historyFilter) return false;
      if (q && !ex.symbol.toLowerCase().includes(q) && !ex.sector.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [data, historyFilter, historySearch]);

  if (loading || !data) {
    return (
      <div className="space-y-4">
        <div className="h-24 rounded-2xl bg-[#111827] border border-slate-800 animate-pulse" />
        <div className="h-72 rounded-2xl bg-[#111827] border border-slate-800 animate-pulse" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <p className="text-xs text-sky-400 font-medium">
            Special Strategy Scanner ·{' '}
            {data.dataQuality === 'LIVE'
              ? 'LIVE Broker Feed'
              : data.dataQuality === 'DELAYED'
                ? 'NSE Delayed Daily + 1H Candles'
                : data.dataQuality === 'DISCONNECTED'
                  ? 'Market Data Not Connected'
                  : 'Demo Mode'}
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight mt-0.5">
            Hourly Sideways After Bullish Candle Lab
          </h1>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('scanners')}
          className="min-h-[40px] px-4 py-2 rounded-lg bg-[#111827] hover:bg-slate-800 border border-slate-700 text-xs font-medium text-slate-200 whitespace-nowrap shrink-0 cursor-pointer"
        >
          Back to All 12 Scanners
        </button>
      </div>

      {/* 4-Stage Strategy Rule & Strict Confirmation Guard */}
      <section className="bg-[#111827] border border-slate-800/90 rounded-2xl p-5 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {[
            {
              step: '01. Prev Day Impulse',
              desc: 'Identify a strong bullish candle (+3%+) with expanding volume on the previous trading day.',
            },
            {
              step: '02. Hourly Sideways',
              desc: 'Track stocks holding tight sideways range on 1-hour candles without giving back prior gains.',
            },
            {
              step: '03. Closing Tightness',
              desc: 'Filter candidates remaining tightly compressed in the upper quartile near market close.',
            },
            {
              step: '04. Next-Day Gap-Up Watch',
              desc: 'Wait for next trading day gap-up open above hourly range high before confirming entry.',
            },
          ].map((rule) => (
            <div key={rule.step} className="p-3.5 rounded-xl bg-[#090D16] border border-slate-800/80 space-y-1">
              <p className="text-xs font-semibold text-sky-400">{rule.step}</p>
              <p className="text-xs text-slate-300 leading-relaxed">{rule.desc}</p>
            </div>
          ))}
        </div>

        <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-start gap-2.5 text-xs text-amber-200">
          <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
          <p className="leading-relaxed">
            <strong>Strict Confirmation Discipline:</strong> {data.disclaimer}
          </p>
        </div>
      </section>

      {/* Qualifying Stocks List + Interactive Hourly/Daily Chart */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-5 space-y-3">
          <h2 className="font-display text-lg font-bold text-white">
            Qualifying Pre-Breakout Candidates ({data.candidates.length})
          </h2>
          <div className="space-y-3">
            {data.candidates.map((cand) => {
              const selected = activeCandidate?.symbol === cand.symbol;
              const inWatch = watchlistSymbols.has(cand.symbol);

              return (
                <div
                  key={cand.symbol}
                  onClick={() => setSelectedSymbol(cand.symbol)}
                  className={`p-4 rounded-xl border transition-colors cursor-pointer space-y-2.5 ${
                    selected
                      ? 'bg-slate-800/70 border-sky-500/60'
                      : 'bg-[#111827] border-slate-800/90 hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2 text-xs text-amber-300 font-medium">
                        <Clock className="w-3.5 h-3.5 shrink-0" />
                        <span>Unconfirmed · Awaiting Next-Day Gap-Up</span>
                      </div>
                      <h3 className="font-display text-base font-bold text-white mt-0.5">
                        {cand.symbol}{' '}
                        <span className="text-xs font-normal text-slate-400">
                          · {cand.stockName}
                        </span>
                      </h3>
                    </div>
                    <p className="font-mono-num text-sm font-bold text-white">
                      {formatPriceINR(cand.ltp)}
                    </p>
                  </div>

                  <div className="grid grid-cols-3 gap-2 text-xs">
                    <div>
                      <span className="text-slate-500 block">Prev Bull Day</span>
                      <span className="font-mono-num text-emerald-400 font-medium">
                        +{cand.prevDayBullishPct}% ({cand.prevDayVolumeRatio}x vol)
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">1H Range</span>
                      <span className="font-mono-num text-slate-200 font-medium">
                        {cand.hourlyRangePct}% ({cand.hourlyConsolidationBars} bars)
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Gap-Up Trigger</span>
                      <span className="font-mono-num text-sky-300 font-medium">
                        &gt; {formatPriceINR(cand.gapUpWatchLevel)}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void addToWatchlist({
                          symbol: cand.symbol,
                          companyName: cand.stockName,
                          setupName: 'Hourly Sideways After Bullish Candle Breakout',
                          timeframe: 'Daily + 1H',
                          entryZone: `Gap-up > ${formatPriceINR(cand.gapUpWatchLevel)}`,
                          stopLoss: cand.stopLoss,
                          target: cand.target,
                          notes: cand.confirmationRuleNote,
                        });
                      }}
                      className={`min-h-[34px] px-3 py-1 rounded-md text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer ${
                        inWatch
                          ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                          : 'bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold'
                      }`}
                    >
                      {inWatch ? <BookmarkCheck className="w-3.5 h-3.5" /> : <Bookmark className="w-3.5 h-3.5" />}
                      <span>{inWatch ? 'In Watchlist' : 'Watchlist'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onNavigate('chart', {
                          symbol: cand.symbol,
                          chartTimeframe: '60m',
                          chartOverlay: {
                            setupName: 'Hourly Sideways Breakout',
                            entryLow: cand.gapUpWatchLevel,
                            entryHigh: cand.gapUpWatchLevel * 1.006,
                            stopLoss: cand.stopLoss,
                            target: cand.target,
                            breakoutLevel: cand.gapUpWatchLevel,
                          },
                        });
                      }}
                      className="min-h-[34px] px-3 py-1 rounded-md bg-sky-500/15 border border-sky-500/35 text-xs font-semibold text-sky-300 hover:bg-sky-500/25 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <CandlestickIcon className="w-3.5 h-3.5" />
                      <span>Chart</span>
                    </button>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onNavigate('research', { symbol: cand.symbol });
                      }}
                      className="min-h-[34px] px-3 py-1 rounded-md bg-[#090D16] border border-slate-700 text-xs text-slate-200 hover:text-white inline-flex items-center gap-1 cursor-pointer"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      <span>Research</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Selected Candidate Chart & Confirmation Panel */}
        <div className="lg:col-span-7 bg-[#111827] border border-slate-800/90 rounded-2xl p-5 space-y-4">
          {activeCandidate && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-xl font-bold text-white">
                    {activeCandidate.stockName} ({activeCandidate.symbol})
                  </h2>
                  <p className="text-xs text-slate-400">
                    Close Position: {activeCandidate.closeNearHighPct}% of range · R:R 1:{activeCandidate.riskRewardRatio}
                  </p>
                </div>

                <div className="flex items-center p-1 bg-[#090D16] border border-slate-800 rounded-lg text-xs">
                  <button
                    type="button"
                    onClick={() => setChartMode('hourly')}
                    className={`px-3 py-1.5 rounded-md font-medium cursor-pointer ${
                      chartMode === 'hourly' ? 'bg-slate-800 text-white' : 'text-slate-400'
                    }`}
                  >
                    1H Consolidation
                  </button>
                  <button
                    type="button"
                    onClick={() => setChartMode('daily')}
                    className={`px-3 py-1.5 rounded-md font-medium cursor-pointer ${
                      chartMode === 'daily' ? 'bg-slate-800 text-white' : 'text-slate-400'
                    }`}
                  >
                    Daily Bullish Context
                  </button>
                </div>
              </div>

              <CandlestickChart
                candles={chartMode === 'hourly' ? activeCandidate.hourlyCandles : activeCandidate.dailyCandles}
                entryLow={activeCandidate.gapUpWatchLevel}
                entryHigh={activeCandidate.gapUpWatchLevel * 1.006}
                stopLoss={activeCandidate.stopLoss}
                target={activeCandidate.target}
                height={270}
                title={`${activeCandidate.symbol} · ${chartMode === 'hourly' ? 'Hourly (1H)' : 'Daily'}`}
              />

              <div className="grid grid-cols-3 gap-3 p-3.5 rounded-xl bg-[#090D16] border border-slate-800/80 text-xs">
                <div>
                  <span className="text-slate-400 block">Gap-Up Watch Level</span>
                  <span className="font-mono-num text-sm font-semibold text-sky-300">
                    {formatPriceINR(activeCandidate.gapUpWatchLevel)}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block">Invalidation / SL</span>
                  <span className="font-mono-num text-sm font-semibold text-red-400">
                    {formatPriceINR(activeCandidate.stopLoss)}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block">Swing Target</span>
                  <span className="font-mono-num text-sm font-semibold text-emerald-400">
                    {formatPriceINR(activeCandidate.target)}
                  </span>
                </div>
              </div>

              <p className="text-xs text-slate-300 leading-relaxed">
                {activeCandidate.matchSummary}
              </p>
              <p className="text-xs text-amber-300 leading-relaxed">
                {activeCandidate.confirmationRuleNote}
              </p>
            </>
          )}
        </div>
      </section>

      {/* 100-Example / 100-Day Historical Test Log */}
      <section className="bg-[#111827] border border-slate-800/90 rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <p className="text-xs text-slate-400">
              Strategy Validation Log · Curated 100-Day Reference Study (For live walk-forward tests, open Backtesting Lab)
            </p>
            <h2 className="font-display text-xl font-bold text-white">
              100 Examples Across 100 Trading Days
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={historySearch}
                onChange={(e) => setHistorySearch(e.target.value)}
                placeholder="Search symbol..."
                className="min-h-[38px] pl-8 pr-3 py-1.5 rounded-lg bg-[#090D16] border border-slate-800 text-xs text-white focus:outline-none focus:border-sky-500"
              />
            </div>

            <div className="flex items-center p-1 bg-[#090D16] border border-slate-800 rounded-lg text-xs">
              {(['ALL', 'WIN', 'LOSS', 'NO_TRIGGER'] as const).map((status) => (
                <button
                  key={status}
                  type="button"
                  onClick={() => setHistoryFilter(status)}
                  className={`px-2.5 py-1 rounded-md font-medium cursor-pointer ${
                    historyFilter === status ? 'bg-slate-800 text-white' : 'text-slate-400'
                  }`}
                >
                  {status === 'NO_TRIGGER' ? 'No Trigger' : status}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <div className="p-3 rounded-xl bg-[#090D16] border border-slate-800/80">
            <p className="text-[11px] text-slate-400">Examples / Days</p>
            <p className="font-mono-num text-base font-bold text-white mt-0.5">
              {data.backtestSummary.totalExamples} / {data.backtestSummary.totalDaysCovered}d
            </p>
          </div>
          <div className="p-3 rounded-xl bg-[#090D16] border border-slate-800/80">
            <p className="text-[11px] text-slate-400">Gap-Up Triggered</p>
            <p className="font-mono-num text-base font-bold text-sky-400 mt-0.5">
              {data.backtestSummary.triggeredCount}
            </p>
          </div>
          <div className="p-3 rounded-xl bg-[#090D16] border border-slate-800/80">
            <p className="text-[11px] text-slate-400">Skipped (No Trigger)</p>
            <p className="font-mono-num text-base font-bold text-slate-300 mt-0.5">
              {data.backtestSummary.noTriggerCount}
            </p>
          </div>
          <div className="p-3 rounded-xl bg-[#090D16] border border-slate-800/80">
            <p className="text-[11px] text-slate-400">Win Rate (Triggered)</p>
            <p className="font-mono-num text-base font-bold text-emerald-400 mt-0.5">
              {data.backtestSummary.winRateOnTriggeredPct}%
            </p>
          </div>
          <div className="p-3 rounded-xl bg-[#090D16] border border-slate-800/80">
            <p className="text-[11px] text-slate-400">Avg Win / Loss</p>
            <p className="font-mono-num text-base font-bold text-white mt-0.5">
              <span className="text-emerald-400">+{data.backtestSummary.avgWinPct}%</span>
              <span className="text-slate-600 mx-1">/</span>
              <span className="text-red-400">{data.backtestSummary.avgLossPct}%</span>
            </p>
          </div>
          <div className="p-3 rounded-xl bg-[#090D16] border border-slate-800/80">
            <p className="text-[11px] text-slate-400">Expectancy / Trade</p>
            <p className="font-mono-num text-base font-bold text-emerald-400 mt-0.5">
              +{data.backtestSummary.expectancyPct}%
            </p>
          </div>
        </div>

        {/* 100-Row Responsive Table */}
        <div className="overflow-x-auto max-h-[460px] overflow-y-auto border border-slate-800/80 rounded-xl">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="sticky top-0 bg-[#090D16] border-b border-slate-800 text-slate-400">
              <tr>
                <th className="py-2.5 px-3 font-medium">#</th>
                <th className="py-2.5 px-3 font-medium">Date</th>
                <th className="py-2.5 px-3 font-medium">Symbol</th>
                <th className="py-2.5 px-3 font-medium text-right">Prev Day</th>
                <th className="py-2.5 px-3 font-medium text-right">1H Band</th>
                <th className="py-2.5 px-3 font-medium text-right">Next Gap</th>
                <th className="py-2.5 px-3 font-medium text-right">Hold</th>
                <th className="py-2.5 px-3 font-medium text-right">Outcome</th>
                <th className="py-2.5 px-3 font-medium">Status</th>
                <th className="py-2.5 px-3 font-medium min-w-[220px]">Observation</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {filteredHistory.map((row) => (
                <tr key={row.id} className="hover:bg-slate-800/30">
                  <td className="py-2.5 px-3 font-mono-num text-slate-500">{row.id}</td>
                  <td className="py-2.5 px-3 font-mono-num text-slate-300 whitespace-nowrap">{row.tradeDate}</td>
                  <td className="py-2.5 px-3 font-semibold text-white whitespace-nowrap">{row.symbol}</td>
                  <td className="py-2.5 px-3 font-mono-num text-right text-emerald-400">
                    +{row.prevDayGainPct}%
                  </td>
                  <td className="py-2.5 px-3 font-mono-num text-right text-slate-300">
                    {row.hourlyTightnessPct}%
                  </td>
                  <td
                    className={`py-2.5 px-3 font-mono-num text-right ${
                      row.nextDayGapPct >= 0.5 ? 'text-sky-300' : 'text-slate-400'
                    }`}
                  >
                    {formatPct(row.nextDayGapPct)}
                  </td>
                  <td className="py-2.5 px-3 font-mono-num text-right text-slate-300">
                    {row.holdDays > 0 ? `${row.holdDays}d` : '—'}
                  </td>
                  <td
                    className={`py-2.5 px-3 font-mono-num text-right font-semibold ${
                      row.result === 'WIN'
                        ? 'text-emerald-400'
                        : row.result === 'LOSS'
                          ? 'text-red-400'
                          : 'text-slate-500'
                    }`}
                  >
                    {row.result === 'NO_TRIGGER' ? '0.00%' : formatPct(row.outcomePct)}
                  </td>
                  <td className="py-2.5 px-3 whitespace-nowrap">
                    <span
                      className={`font-medium ${
                        row.result === 'WIN'
                          ? 'text-emerald-400'
                          : row.result === 'LOSS'
                            ? 'text-red-400'
                            : 'text-amber-300'
                      }`}
                    >
                      {row.result === 'NO_TRIGGER' ? 'Skipped' : row.result}
                    </span>
                  </td>
                  <td className="py-2.5 px-3 text-slate-400">{row.notes}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
