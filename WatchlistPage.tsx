import { useMemo, useState } from 'react';
import {
  Bell,
  BellOff,
  BookmarkPlus,
  Calculator,
  CandlestickChart as CandlestickIcon,
  FileText,
  Save,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import type { StockRecord } from '../types/market';
import type { AlertType } from '../types/user';
import { formatPct, formatPriceINR } from '../utils/formatters';
import type { AppRoute } from './DashboardPage';

interface WatchlistPageProps {
  stocks: StockRecord[];
  onNavigate: (
    route: AppRoute,
    options?: {
      symbol?: string;
      riskPrefill?: { symbol: string; entry: number; sl: number; target: number };
    }
  ) => void;
}

export function WatchlistPage({ stocks, onNavigate }: WatchlistPageProps) {
  const {
    watchlist,
    alerts,
    addToWatchlist,
    updateWatchlistItem,
    removeFromWatchlist,
    createAlert,
    toggleAlertActive,
    deleteAlert,
  } = useAuth();
  const [selectedAddSymbol, setSelectedAddSymbol] = useState(stocks[0]?.symbol || 'HAL');
  const [notesDrafts, setNotesDrafts] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  // Alert creation form
  const [alertSymbol, setAlertSymbol] = useState(stocks[0]?.symbol || 'HAL');
  const [alertType, setAlertType] = useState<AlertType>('PRICE_ABOVE');
  const [alertThreshold, setAlertThreshold] = useState('');
  const [alertNote, setAlertNote] = useState('');
  const [savingAlert, setSavingAlert] = useState(false);

  const stockMap = useMemo(() => {
    const m = new Map<string, StockRecord>();
    for (const s of stocks) m.set(s.symbol, s);
    return m;
  }, [stocks]);

  async function handleQuickAdd() {
    const stock = stockMap.get(selectedAddSymbol);
    if (!stock) return;
    setAdding(true);
    try {
      await addToWatchlist({
        symbol: stock.symbol,
        companyName: stock.name,
        setupName: 'Manual Watchlist Pick',
        timeframe: 'Daily',
        entryZone: `${formatPriceINR(stock.ltp * 0.995)} – ${formatPriceINR(stock.ltp * 1.01)}`,
        stopLoss: stock.supportLevels[0],
        target: stock.resistanceLevels[1],
        notes: '',
      });
    } finally {
      setAdding(false);
    }
  }

  async function handleSaveNotes(itemId: string) {
    setSavingId(itemId);
    try {
      await updateWatchlistItem(itemId, {
        notes: notesDrafts[itemId] ?? '',
      });
    } finally {
      setSavingId(null);
    }
  }

  async function handleCreateAlert(e: React.FormEvent) {
    e.preventDefault();
    const num = Number(alertThreshold);
    if (!num || num <= 0) return;
    const stock = stockMap.get(alertSymbol);
    setSavingAlert(true);
    try {
      await createAlert({
        symbol: alertSymbol,
        stockName: stock?.name ?? alertSymbol,
        alertType,
        threshold: num,
        notes: alertNote,
      });
      setAlertThreshold('');
      setAlertNote('');
    } finally {
      setSavingAlert(false);
    }
  }

  return (
    <div className="space-y-8">
      {/* WATCHLIST SECTION */}
      <section className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <p className="text-xs text-slate-400">Private Cloud Watchlist · Isolated Per Account</p>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight mt-0.5">
              Swing Watchlist ({watchlist.length})
            </h1>
          </div>

          <div className="flex items-center gap-2">
            <select
              value={selectedAddSymbol}
              onChange={(e) => setSelectedAddSymbol(e.target.value)}
              className="min-h-[40px] max-w-[240px] px-3 py-2 rounded-lg bg-[#111827] border border-slate-700 text-xs sm:text-sm text-white focus:outline-none focus:border-sky-500"
            >
              {stocks.map((s) => (
                <option key={s.symbol} value={s.symbol}>
                  {s.symbol} — {s.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={adding}
              onClick={handleQuickAdd}
              className="min-h-[40px] px-4 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold text-xs sm:text-sm inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <BookmarkPlus className="w-4 h-4" />
              <span>{adding ? 'Adding...' : 'Add Stock'}</span>
            </button>
          </div>
        </div>

        {watchlist.length === 0 ? (
          <div className="bg-[#111827] border border-dashed border-slate-800 rounded-2xl p-8 text-center space-y-3">
            <p className="text-base font-semibold text-white">Your private watchlist is empty</p>
            <p className="text-xs text-slate-400 max-w-md mx-auto">
              Add stocks from the 12 Swing Scanners, Stock Detail, or the quick selector above to
              track entry zones, stop losses, and personal setup notes.
            </p>
            <button
              type="button"
              onClick={() => onNavigate('scanners')}
              className="min-h-[40px] px-4 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold text-xs cursor-pointer"
            >
              Browse Swing Scanners
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {watchlist.map((item) => {
              const liveStock = stockMap.get(item.symbol);
              const currentNotes = notesDrafts[item.id] ?? item.notes ?? '';
              const isDirty = notesDrafts[item.id] !== undefined && notesDrafts[item.id] !== item.notes;

              return (
                <article
                  key={item.id}
                  className="bg-[#111827] border border-slate-800/90 rounded-2xl p-5 space-y-4"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-xs text-slate-400">
                        <span className="font-semibold text-sky-400">{item.setupName}</span>
                        <span aria-hidden="true">·</span>
                        <span>{item.timeframe}</span>
                        <span aria-hidden="true">·</span>
                        <span>Added {item.dateAdded}</span>
                      </div>
                      <h2 className="font-display text-lg font-bold text-white mt-0.5 truncate">
                        {item.symbol}{' '}
                        <span className="text-sm font-normal text-slate-400">
                          · {item.companyName}
                        </span>
                      </h2>
                      {liveStock && (
                        <p className="text-xs font-mono-num text-slate-300 mt-0.5">
                          LTP {formatPriceINR(liveStock.ltp)}{' '}
                          <span className={liveStock.changePct >= 0 ? 'text-emerald-400' : 'text-red-400'}>
                            ({formatPct(liveStock.changePct)})
                          </span>
                        </p>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => void removeFromWatchlist(item.id)}
                      aria-label={`Remove ${item.symbol}`}
                      className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg bg-[#090D16] hover:bg-red-500/15 border border-slate-800 hover:border-red-500/40 text-slate-400 hover:text-red-400 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="grid grid-cols-3 gap-3 py-3 border-y border-slate-800/80 text-xs">
                    <div>
                      <span className="text-slate-400 block">Entry Zone</span>
                      <span className="font-mono-num text-sm font-semibold text-sky-300 mt-0.5 block">
                        {item.entryZone}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-400 block">Stop Loss</span>
                      <span className="font-mono-num text-sm font-semibold text-red-400 mt-0.5 block">
                        {item.stopLoss > 0 ? formatPriceINR(item.stopLoss) : 'Missing'}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-400 block">Target</span>
                      <span className="font-mono-num text-sm font-semibold text-emerald-400 mt-0.5 block">
                        {item.target > 0 ? formatPriceINR(item.target) : '—'}
                      </span>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <label className="text-xs text-slate-400 block">Personal Setup Notes</label>
                    <textarea
                      rows={2}
                      value={currentNotes}
                      onChange={(e) =>
                        setNotesDrafts((prev) => ({ ...prev, [item.id]: e.target.value }))
                      }
                      placeholder="Write entry trigger, volume condition, or invalidation notes..."
                      className="w-full px-3 py-2 rounded-lg bg-[#090D16] border border-slate-800 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-500"
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onNavigate('chart', { symbol: item.symbol })}
                        className="min-h-[38px] px-3 py-1.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/35 text-xs font-semibold text-sky-300 inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <CandlestickIcon className="w-3.5 h-3.5" />
                        <span>Chart</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onNavigate('research', { symbol: item.symbol })}
                        className="min-h-[38px] px-3 py-1.5 rounded-lg bg-[#090D16] hover:bg-slate-800 border border-slate-700 text-xs font-medium text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <FileText className="w-3.5 h-3.5 text-slate-400" />
                        <span>Research</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          onNavigate('risk', {
                            riskPrefill: {
                              symbol: item.symbol,
                              entry: liveStock?.ltp ?? (item.stopLoss > 0 ? Number((item.stopLoss * 1.04).toFixed(1)) : 100),
                              sl: item.stopLoss,
                              target: item.target,
                            },
                          })
                        }
                        className="min-h-[38px] px-3 py-1.5 rounded-lg bg-[#090D16] hover:bg-slate-800 border border-slate-700 text-xs font-medium text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Calculator className="w-3.5 h-3.5 text-slate-400" />
                        <span>Size Position</span>
                      </button>
                    </div>

                    <button
                      type="button"
                      disabled={!isDirty || savingId === item.id}
                      onClick={() => handleSaveNotes(item.id)}
                      className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                        isDirty
                          ? 'bg-sky-500 hover:bg-sky-400 text-slate-950'
                          : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                      }`}
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>{savingId === item.id ? 'Saving...' : 'Save Note'}</span>
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* PRIVATE PRICE / VOLUME / BREAKOUT ALERTS */}
      <section className="bg-[#111827] border border-slate-800/90 rounded-2xl p-5 sm:p-6 space-y-5">
        <div>
          <p className="text-xs text-slate-400">Private Firestore Alerts · Checked Against Real Delayed Prices</p>
          <h2 className="font-display text-xl font-bold text-white mt-0.5">
            Price, Volume &amp; Breakout Alerts ({alerts.length})
          </h2>
        </div>

        <form onSubmit={handleCreateAlert} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
          <div>
            <label className="text-slate-400 block mb-1">NSE Symbol</label>
            <select
              value={alertSymbol}
              onChange={(e) => setAlertSymbol(e.target.value)}
              className="w-full min-h-[40px] px-3 py-2 rounded-lg bg-[#090D16] border border-slate-700 text-white"
            >
              {stocks.map((s) => (
                <option key={s.symbol} value={s.symbol}>
                  {s.symbol} ({formatPriceINR(s.ltp)})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-slate-400 block mb-1">Condition</label>
            <select
              value={alertType}
              onChange={(e) => setAlertType(e.target.value as AlertType)}
              className="w-full min-h-[40px] px-3 py-2 rounded-lg bg-[#090D16] border border-slate-700 text-white"
            >
              <option value="PRICE_ABOVE">Price Above (₹)</option>
              <option value="PRICE_BELOW">Price Below (₹)</option>
              <option value="BREAKOUT_LEVEL">Breakout Above (₹)</option>
              <option value="VOLUME_SPIKE">Rel. Volume &gt;= (x)</option>
            </select>
          </div>
          <div>
            <label className="text-slate-400 block mb-1">
              {alertType === 'VOLUME_SPIKE' ? 'Volume Multiple (x)' : 'Trigger Price (₹)'}
            </label>
            <input
              type="number"
              step="0.05"
              min="0.1"
              required
              value={alertThreshold}
              onChange={(e) => setAlertThreshold(e.target.value)}
              placeholder={alertType === 'VOLUME_SPIKE' ? '1.8' : 'e.g. 4650'}
              className="w-full min-h-[40px] px-3 py-2 rounded-lg bg-[#090D16] border border-slate-700 text-white font-mono-num"
            />
          </div>
          <div>
            <label className="text-slate-400 block mb-1">Note</label>
            <input
              type="text"
              value={alertNote}
              onChange={(e) => setAlertNote(e.target.value)}
              placeholder="Setup trigger note..."
              className="w-full min-h-[40px] px-3 py-2 rounded-lg bg-[#090D16] border border-slate-700 text-white"
            />
          </div>
          <div className="flex items-end">
            <button
              type="submit"
              disabled={savingAlert}
              className="w-full min-h-[40px] px-4 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold cursor-pointer"
            >
              {savingAlert ? 'Creating...' : 'Create Alert'}
            </button>
          </div>
        </form>

        {alerts.length === 0 ? (
          <p className="text-xs text-slate-500 py-4 text-center border border-dashed border-slate-800 rounded-xl">
            No private alerts configured yet. Create price, volume spike, or breakout level triggers above.
          </p>
        ) : (
          <div className="divide-y divide-slate-800/80 text-xs">
            {alerts.map((al) => {
              const live = stockMap.get(al.symbol);
              let triggered = false;
              let currentReading = '—';

              if (live) {
                if (al.alertType === 'PRICE_ABOVE' || al.alertType === 'BREAKOUT_LEVEL') {
                  triggered = live.ltp >= al.threshold;
                  currentReading = `LTP ${formatPriceINR(live.ltp)}`;
                } else if (al.alertType === 'PRICE_BELOW') {
                  triggered = live.ltp <= al.threshold;
                  currentReading = `LTP ${formatPriceINR(live.ltp)}`;
                } else if (al.alertType === 'VOLUME_SPIKE') {
                  triggered = live.relVolume >= al.threshold;
                  currentReading = `Vol ${live.relVolume}x`;
                }
              }

              return (
                <div
                  key={al.id}
                  className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onNavigate('research', { symbol: al.symbol })}
                        className="font-semibold text-white hover:text-sky-300 cursor-pointer"
                      >
                        {al.symbol}
                      </button>
                      <span className="text-slate-500">·</span>
                      <span className="text-sky-300 font-mono-num">
                        {al.alertType.replace('_', ' ')}{' '}
                        {al.alertType === 'VOLUME_SPIKE'
                          ? `${al.threshold}x`
                          : formatPriceINR(al.threshold)}
                      </span>
                      <span className="text-slate-500">·</span>
                      <span
                        className={`font-semibold ${
                          !al.active
                            ? 'text-slate-500'
                            : triggered
                              ? 'text-emerald-400'
                              : 'text-amber-300'
                        }`}
                      >
                        {!al.active ? 'PAUSED' : triggered ? 'TRIGGERED' : 'WATCHING'}
                      </span>
                    </div>
                    <p className="text-slate-400">
                      Current: <span className="font-mono-num text-slate-200">{currentReading}</span>
                      {al.notes ? ` · ${al.notes}` : ''}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => void toggleAlertActive(al.id, !al.active)}
                      className="min-h-[34px] px-3 py-1 rounded-lg bg-[#090D16] hover:bg-slate-800 border border-slate-700 text-slate-300 inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      {al.active ? <BellOff className="w-3.5 h-3.5" /> : <Bell className="w-3.5 h-3.5" />}
                      <span>{al.active ? 'Pause' : 'Resume'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void deleteAlert(al.id)}
                      aria-label="Delete alert"
                      className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg bg-[#090D16] hover:bg-red-500/15 border border-slate-700 text-slate-400 hover:text-red-400 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
