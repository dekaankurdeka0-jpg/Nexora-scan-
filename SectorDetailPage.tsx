import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Info } from 'lucide-react';
import type { SectorDetailResponse, SectorSummary } from '../types/market';
import { formatPct, formatPriceINR, formatVolume } from '../utils/formatters';
import type { AppRoute } from './DashboardPage';

interface SectorDetailPageProps {
  sectors: SectorSummary[];
  selectedSectorId: string;
  onSelectSectorId: (id: string) => void;
  onNavigate: (route: AppRoute, options?: { symbol?: string }) => void;
}

type StockFilterMode =
  | 'all'
  | 'strong'
  | 'weak'
  | 'volume_breakout'
  | 'vcp'
  | 'breakout'
  | 'retest'
  | 'near_52w'
  | 'matching_scanners';

type StockSortMode =
  | 'gainers'
  | 'losers'
  | 'highest_volume'
  | 'strongest_rs'
  | 'highest_score';

function SectorComparisonChart({
  data,
  sectorName,
}: {
  data: { date: string; sectorValue: number; niftyValue: number }[];
  sectorName: string;
}) {
  if (data.length < 2) {
    return (
      <div className="h-44 rounded-xl bg-[#090D16] border border-slate-800 flex items-center justify-center text-xs text-slate-500">
        Comparison chart unavailable for this sector
      </div>
    );
  }

  const allVals = data.flatMap((d) => [d.sectorValue, d.niftyValue]);
  const min = Math.min(...allVals);
  const max = Math.max(...allVals);
  const pad = Math.max(0.5, (max - min) * 0.12);
  const lo = min - pad;
  const hi = max + pad;
  const w = 640;
  const h = 180;

  const toPoints = (key: 'sectorValue' | 'niftyValue') =>
    data
      .map((d, i) => {
        const x = 16 + (i / (data.length - 1)) * (w - 76);
        const y = h - 22 - ((d[key] - lo) / Math.max(0.01, hi - lo)) * (h - 36);
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');

  const latest = data[data.length - 1];

  return (
    <div className="bg-[#090D16] border border-slate-800 rounded-xl p-4 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-medium text-slate-300">
          35-Session Relative Performance (Base = 100)
        </span>
        <div className="flex items-center gap-4 font-mono-num">
          <span className="text-sky-400">
            {sectorName}: {latest.sectorValue.toFixed(1)}
          </span>
          <span className="text-slate-400">NIFTY 50: {latest.niftyValue.toFixed(1)}</span>
        </div>
      </div>

      <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-44">
        <polyline fill="none" stroke="#64748B" strokeWidth="1.5" strokeDasharray="3 3" points={toPoints('niftyValue')} />
        <polyline fill="none" stroke="#38BDF8" strokeWidth="2.2" points={toPoints('sectorValue')} />
      </svg>

      <div className="flex items-center gap-5 text-[11px] text-slate-400">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-0.5 bg-sky-400 inline-block" />
          Sector Index / Basket
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-0.5 bg-slate-500 inline-block" />
          NIFTY 50 Benchmark
        </span>
      </div>
    </div>
  );
}

export function SectorDetailPage({
  sectors,
  selectedSectorId,
  onSelectSectorId,
  onNavigate,
}: SectorDetailPageProps) {
  const [detail, setDetail] = useState<SectorDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filterMode, setFilterMode] = useState<StockFilterMode>('all');
  const [sortMode, setSortMode] = useState<StockSortMode>('highest_score');

  const activeId = selectedSectorId || sectors[0]?.id || 'nifty_bank_idx';

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(`/api/sectors/${encodeURIComponent(activeId)}`);
        if (!res.ok) throw new Error('Unable to load sector analysis.');
        const json = (await res.json()) as SectorDetailResponse;
        if (!cancelled) setDetail(json);
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load sector details.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [activeId]);

  const filteredStocks = useMemo(() => {
    if (!detail) return [];
    const list = detail.stocks.filter((s) => {
      switch (filterMode) {
        case 'all':
          return true;
        case 'strong':
          return (s.relativeStrength ?? -1) > 0 && s.dailyTrend === 'UPTREND';
        case 'weak':
          return (s.changePct ?? 0) < 0 || s.dailyTrend === 'DOWNTREND';
        case 'volume_breakout':
          return s.hasVolumeBreakout;
        case 'vcp':
          return s.hasVcp;
        case 'breakout':
          return s.hasBreakout;
        case 'retest':
          return s.hasRetest;
        case 'near_52w':
          return s.near52wHigh;
        case 'matching_scanners':
          return s.scannerMatches.length > 0;
      }
    });

    return [...list].sort((a, b) => {
      switch (sortMode) {
        case 'gainers':
          return (b.changePct ?? -999) - (a.changePct ?? -999);
        case 'losers':
          return (a.changePct ?? 999) - (b.changePct ?? 999);
        case 'highest_volume':
          return (b.relVolume ?? -1) - (a.relVolume ?? -1);
        case 'strongest_rs':
          return (b.relativeStrength ?? -999) - (a.relativeStrength ?? -999);
        case 'highest_score':
          return b.setupScore - a.setupScore;
      }
    });
  }, [detail, filterMode, sortMode]);

  return (
    <div className="space-y-6">
      {/* Top Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => onNavigate('dashboard')}
            className="min-h-[38px] px-3 py-1.5 rounded-lg bg-[#111827] hover:bg-slate-800 border border-slate-800 text-xs text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Heatmap</span>
          </button>
          <div>
            <p className="text-xs text-slate-400">Sector &amp; Thematic Analysis</p>
            <h1 className="font-display text-xl sm:text-2xl font-bold text-white">
              {detail?.sector.name ?? 'Sector Explorer'}
            </h1>
          </div>
        </div>

        <select
          value={activeId}
          onChange={(e) => onSelectSectorId(e.target.value)}
          className="min-h-[42px] px-3 py-2 rounded-xl bg-[#111827] border border-slate-700 text-xs sm:text-sm text-white focus:outline-none focus:border-sky-500"
        >
          {sectors.map((s) => (
            <option key={s.id} value={s.id}>
              #{s.strengthRank} {s.name} ({s.dailyChangePct !== null ? formatPct(s.dailyChangePct) : 'N/A'})
            </option>
          ))}
        </select>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-200">
          {error}
        </div>
      )}

      {loading || !detail ? (
        <div className="space-y-4">
          <div className="h-36 rounded-2xl bg-[#111827] border border-slate-800 animate-pulse" />
          <div className="h-64 rounded-2xl bg-[#111827] border border-slate-800 animate-pulse" />
        </div>
      ) : (
        <>
          {/* Sector Header Metrics & Classification */}
          <section className="bg-[#111827] border border-slate-800/90 rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
              <span className="font-semibold text-sky-400">
                {detail.sector.classification === 'OFFICIAL_INDEX'
                  ? `Official Exchange Index (${detail.sector.officialIndexSymbol})`
                  : detail.sector.classification === 'THEMATIC_BASKET'
                    ? 'Custom Thematic Stock Basket'
                    : 'Industry Classification'}
              </span>
              <span>·</span>
              <span>Rotation Quadrant: <strong className="text-white">{detail.sector.quadrant}</strong></span>
              <span>·</span>
              <span>Strength Rank: <strong className="text-white">#{detail.sector.strengthRank}</strong></span>
              <span>·</span>
              <span>{detail.sector.dataQuality}</span>
            </div>

            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              {detail.sector.description}
            </p>
            {detail.sector.criteria && (
              <p className="text-xs text-sky-300 bg-sky-500/10 border border-sky-500/20 rounded-lg p-3">
                <strong>Basket Criteria:</strong> {detail.sector.criteria}
              </p>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 pt-2">
              <div className="p-3 rounded-xl bg-[#090D16] border border-slate-800">
                <p className="text-[11px] text-slate-400">Daily Change</p>
                <p
                  className={`font-mono-num text-lg font-bold mt-0.5 ${
                    (detail.sector.dailyChangePct ?? 0) >= 0 ? 'text-emerald-400' : 'text-red-400'
                  }`}
                >
                  {detail.sector.dailyChangePct !== null ? formatPct(detail.sector.dailyChangePct) : 'N/A'}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-[#090D16] border border-slate-800">
                <p className="text-[11px] text-slate-400">RS vs NIFTY (20D)</p>
                <p
                  className={`font-mono-num text-lg font-bold mt-0.5 ${
                    (detail.sector.relativeStrengthVsNifty ?? 0) >= 0 ? 'text-emerald-400' : 'text-red-400'
                  }`}
                >
                  {detail.sector.relativeStrengthVsNifty !== null
                    ? formatPct(detail.sector.relativeStrengthVsNifty)
                    : 'N/A'}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-[#090D16] border border-slate-800">
                <p className="text-[11px] text-slate-400">Sector Breadth</p>
                <p className="font-mono-num text-lg font-bold text-white mt-0.5">
                  <span className="text-emerald-400">{detail.sector.advancingCount}▲</span>{' '}
                  <span className="text-slate-600">/</span>{' '}
                  <span className="text-red-400">{detail.sector.decliningCount}▼</span>
                </p>
              </div>
              <div className="p-3 rounded-xl bg-[#090D16] border border-slate-800">
                <p className="text-[11px] text-slate-400">Volume Activity</p>
                <p className="font-mono-num text-lg font-bold text-sky-400 mt-0.5">
                  {detail.sector.volumeActivityRatio !== null ? `${detail.sector.volumeActivityRatio}x` : 'N/A'}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-[#090D16] border border-slate-800 col-span-2 sm:col-span-1">
                <p className="text-[11px] text-slate-400">Trend</p>
                <p className="font-mono-num text-lg font-bold text-white mt-0.5">
                  {detail.sector.trend}
                </p>
              </div>
            </div>

            <SectorComparisonChart data={detail.sectorChart} sectorName={detail.sector.name} />

            <div className="p-3 rounded-xl bg-[#090D16] border border-slate-800 flex items-start gap-2 text-xs text-slate-400">
              <Info className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
              <span>{detail.fiiDiiNote}</span>
            </div>
          </section>

          {/* Leaders, Volume Expansion, Breakout & VCP Snapshots */}
          <section className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
            {[
              { title: 'Strongest RS Leaders', rows: detail.strongestStocks, empty: 'No constituents loaded' },
              { title: 'Volume Expansion (>1.25x)', rows: detail.volumeExpansionStocks, empty: 'No volume spikes today' },
              { title: 'Breakout Candidates', rows: detail.breakoutCandidates, empty: 'No breakouts triggered' },
              { title: 'VCP Setups in Sector', rows: detail.vcpCandidates, empty: 'No VCP coils matched' },
            ].map((card) => (
              <div key={card.title} className="bg-[#111827] border border-slate-800/90 rounded-2xl p-4 space-y-3">
                <h2 className="text-sm font-bold text-white">{card.title}</h2>
                {card.rows.length === 0 ? (
                  <p className="text-xs text-slate-500 py-4">{card.empty}</p>
                ) : (
                  <div className="divide-y divide-slate-800/70 text-xs">
                    {card.rows.map((st) => (
                      <button
                        key={st.symbol}
                        type="button"
                        onClick={() => onNavigate('research', { symbol: st.symbol })}
                        className="w-full py-2 flex items-center justify-between gap-2 text-left hover:bg-slate-800/40 px-1 rounded cursor-pointer"
                      >
                        <div className="min-w-0">
                          <span className="font-semibold text-white">{st.symbol}</span>
                          <span className="text-slate-500 ml-1.5">Score {st.setupScore}</span>
                        </div>
                        <div className="font-mono-num text-right shrink-0">
                          <span className={(st.changePct ?? 0) >= 0 ? 'text-emerald-400' : 'text-red-400'}>
                            {st.changePct !== null ? formatPct(st.changePct) : '—'}
                          </span>
                          <span className="text-slate-500 ml-2">
                            {st.relVolume ? `${st.relVolume}x` : ''}
                          </span>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </section>

          {/* Complete Constituent Stocks Table with 9 Filters & 5 Sorts */}
          <section className="bg-[#111827] border border-slate-800/90 rounded-2xl p-5 space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-lg font-bold text-white">
                  Constituent Stocks ({filteredStocks.length} of {detail.stocks.length})
                </h2>
                <p className="text-xs text-slate-400">
                  Click any stock to open full Research charts &amp; trade setup breakdown
                </p>
              </div>

              <select
                value={sortMode}
                onChange={(e) => setSortMode(e.target.value as StockSortMode)}
                className="min-h-[38px] px-3 py-1.5 rounded-lg bg-[#090D16] border border-slate-800 text-xs text-white focus:outline-none focus:border-sky-500"
              >
                <option value="highest_score">Sort: Highest Setup Score</option>
                <option value="gainers">Sort: Top Gainers</option>
                <option value="losers">Sort: Top Losers</option>
                <option value="highest_volume">Sort: Highest Rel. Volume</option>
                <option value="strongest_rs">Sort: Strongest RS vs NIFTY</option>
              </select>
            </div>

            {/* 9 Stock Filters */}
            <div className="flex flex-wrap gap-1.5 text-xs">
              {(
                [
                  { id: 'all', label: 'All Stocks' },
                  { id: 'strong', label: 'Strong Stocks' },
                  { id: 'weak', label: 'Weak Stocks' },
                  { id: 'volume_breakout', label: 'Volume Breakout' },
                  { id: 'vcp', label: 'VCP Candidates' },
                  { id: 'breakout', label: 'Breakout Candidates' },
                  { id: 'retest', label: 'Retest Candidates' },
                  { id: 'near_52w', label: 'Near 52W High' },
                  { id: 'matching_scanners', label: 'Matching Scanners' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFilterMode(f.id)}
                  className={`min-h-[34px] px-3 py-1.5 rounded-md font-medium transition-colors cursor-pointer ${
                    filterMode === f.id
                      ? 'bg-sky-500 text-slate-950 font-semibold'
                      : 'bg-[#090D16] border border-slate-800 text-slate-300 hover:text-white'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            {filteredStocks.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400 border border-dashed border-slate-800 rounded-xl">
                No stocks in this sector match the active filter.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-[#090D16] border-b border-slate-800 text-slate-400">
                    <tr>
                      <th className="py-3 px-3 font-medium">Stock</th>
                      <th className="py-3 px-3 font-medium text-right">Price</th>
                      <th className="py-3 px-3 font-medium text-right">Daily %</th>
                      <th className="py-3 px-3 font-medium text-right">Volume / RelVol</th>
                      <th className="py-3 px-3 font-medium text-right">RS vs NIFTY</th>
                      <th className="py-3 px-3 font-medium">Daily / Weekly</th>
                      <th className="py-3 px-3 font-medium text-right">52W Range</th>
                      <th className="py-3 px-3 font-medium">Scanner Matches</th>
                      <th className="py-3 px-3 font-medium text-right">Score</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {filteredStocks.map((st) => (
                      <tr
                        key={st.symbol}
                        onClick={() => onNavigate('research', { symbol: st.symbol })}
                        className="hover:bg-slate-800/40 cursor-pointer"
                      >
                        <td className="py-3 px-3">
                          <div className="font-semibold text-white">{st.symbol}</div>
                          <div className="text-[11px] text-slate-400 truncate max-w-[170px]">{st.name}</div>
                        </td>
                        <td className="py-3 px-3 font-mono-num text-right text-white font-medium">
                          {st.price !== null ? formatPriceINR(st.price) : '—'}
                        </td>
                        <td
                          className={`py-3 px-3 font-mono-num text-right font-semibold ${
                            (st.changePct ?? 0) >= 0 ? 'text-emerald-400' : 'text-red-400'
                          }`}
                        >
                          {st.changePct !== null ? formatPct(st.changePct) : '—'}
                        </td>
                        <td className="py-3 px-3 font-mono-num text-right text-slate-300 whitespace-nowrap">
                          {st.volume !== null ? formatVolume(st.volume) : '—'}{' '}
                          <span className="text-sky-400">
                            {st.relVolume !== null ? `(${st.relVolume}x)` : ''}
                          </span>
                        </td>
                        <td
                          className={`py-3 px-3 font-mono-num text-right ${
                            (st.relativeStrength ?? 0) >= 0 ? 'text-emerald-300' : 'text-red-300'
                          }`}
                        >
                          {st.relativeStrength !== null ? formatPct(st.relativeStrength) : '—'}
                        </td>
                        <td className="py-3 px-3 text-slate-300 whitespace-nowrap">
                          {st.dailyTrend} / {st.weeklyTrend}
                        </td>
                        <td className="py-3 px-3 font-mono-num text-right text-slate-400 whitespace-nowrap">
                          {st.low52w && st.high52w
                            ? `${formatPriceINR(st.low52w)}–${formatPriceINR(st.high52w)}`
                            : '—'}
                        </td>
                        <td className="py-3 px-3 text-sky-300 max-w-[200px] truncate">
                          {st.scannerMatches.length > 0 ? st.scannerMatches.join(' · ') : '—'}
                        </td>
                        <td className="py-3 px-3 font-mono-num text-right font-bold text-white">
                          {st.setupScore}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
