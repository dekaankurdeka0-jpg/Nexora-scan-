import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  BookmarkCheck,
  Calculator,
  Crosshair,
  Eye,
  EyeOff,
  FileText,
  Layers,
  Maximize2,
  Minimize2,
  Minus,
  Move,
  Plus,
  RefreshCw,
  RotateCcw,
  Shield,
  SlidersHorizontal,
  Trash2,
  TrendingDown,
  TrendingUp,
  Undo2,
} from 'lucide-react';
import {
  InteractiveTradingChart,
  type ChartDrawing,
  type ChartScannerOverlay,
  type ChartTimeframe,
  type ChartTool,
} from '../components/InteractiveTradingChart';
import { useAuth } from '../contexts/AuthContext';
import type { CandlePoint, DataQuality, StockRecord } from '../types/market';
import { formatDataQualityLabel, formatPct, formatPriceINR } from '../utils/formatters';

interface ChartScreenPageProps {
  symbol: string;
  stocks: StockRecord[];
  timeframe: ChartTimeframe;
  scannerOverlay?: ChartScannerOverlay | null;
  dataQuality: DataQuality;
  onChangeTimeframe: (tf: ChartTimeframe) => void;
  onBack: () => void;
  onOpenResearch: (symbol: string) => void;
  onOpenRisk: (prefill: { symbol: string; entry: number; sl: number; target: number }) => void;
}

const TIMEFRAME_BUTTONS: { id: ChartTimeframe; label: string; badge?: string }[] = [
  { id: '60m', label: '60m' },
  { id: '1H', label: '1H' },
  { id: '15m', label: '15m' },
  { id: '5m', label: '5m' },
  { id: '1D', label: '1D' },
  { id: '1W', label: '1W' },
];

const DRAWING_TOOLS: { id: ChartTool; label: string; icon: typeof Move }[] = [
  { id: 'pan', label: 'Pan', icon: Move },
  { id: 'crosshair', label: 'Crosshair', icon: Crosshair },
  { id: 'trendline', label: 'Trendline', icon: TrendingUp },
  { id: 'hline', label: 'H-Line', icon: Minus },
  { id: 'support', label: 'Support', icon: Shield },
  { id: 'resistance', label: 'Resistance', icon: Layers },
  { id: 'long', label: 'Long Pos', icon: TrendingUp },
  { id: 'short', label: 'Short Pos', icon: TrendingDown },
];

function storageKey(symbol: string, tf: ChartTimeframe): string {
  const normalizedTf = tf === '1H' ? '60m' : tf;
  return `nexora_chart_drawings_v1_${symbol.toUpperCase()}_${normalizedTf}`;
}

export function ChartScreenPage({
  symbol,
  stocks,
  timeframe,
  scannerOverlay,
  dataQuality,
  onChangeTimeframe,
  onBack,
  onOpenResearch,
  onOpenRisk,
}: ChartScreenPageProps) {
  const { watchlist, addToWatchlist } = useAuth();
  const rootRef = useRef<HTMLDivElement | null>(null);

  const [candles, setCandles] = useState<CandlePoint[]>([]);
  const [seriesQuality, setSeriesQuality] = useState<DataQuality>(dataQuality);
  const [loading, setLoading] = useState<boolean>(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [fetchedStock, setFetchedStock] = useState<StockRecord | null>(null);

  const [activeTool, setActiveTool] = useState<ChartTool>('pan');
  const [showDmas, setShowDmas] = useState<boolean>(true);
  const [showScannerOverlay, setShowScannerOverlay] = useState<boolean>(Boolean(scannerOverlay));
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [zoomSignal, setZoomSignal] = useState({ seq: 0, delta: 0, reset: false });
  const [savingWatch, setSavingWatch] = useState(false);

  const [drawings, setDrawings] = useState<ChartDrawing[]>([]);
  const [selectedDrawingId, setSelectedDrawingId] = useState<string | null>(null);

  const stockMeta = useMemo(() => {
    const clean = symbol.toUpperCase();
    return (
      (fetchedStock && fetchedStock.symbol === clean ? fetchedStock : null) ||
      stocks.find((s) => s.symbol === clean) ||
      null
    );
  }, [fetchedStock, stocks, symbol]);

  const inWatchlist = useMemo(
    () => watchlist.some((w) => w.symbol === symbol.toUpperCase()),
    [watchlist, symbol]
  );

  // Sync scanner overlay visibility when overlay changes
  useEffect(() => {
    setShowScannerOverlay(Boolean(scannerOverlay));
  }, [scannerOverlay, symbol]);

  // Load persisted drawings from localStorage per symbol + timeframe
  useEffect(() => {
    try {
      const raw = localStorage.getItem(storageKey(symbol, timeframe));
      if (raw) {
        const parsed = JSON.parse(raw) as ChartDrawing[];
        if (Array.isArray(parsed)) {
          setDrawings(parsed);
        } else {
          setDrawings([]);
        }
      } else {
        setDrawings([]);
      }
    } catch {
      setDrawings([]);
    }
    setSelectedDrawingId(null);
  }, [symbol, timeframe]);

  const persistDrawings = useCallback(
    (next: ChartDrawing[]) => {
      try {
        localStorage.setItem(storageKey(symbol, timeframe), JSON.stringify(next));
      } catch {
        // Ignore storage quota errors silently
      }
    },
    [symbol, timeframe]
  );

  const loadChartData = useCallback(async () => {
    const cleanSym = symbol.toUpperCase();
    const apiTf = timeframe === '1H' ? '60m' : timeframe;
    setLoading(true);
    setFetchError(null);

    try {
      const [candleRes, stockRes] = await Promise.all([
        fetch(`/api/candles/${encodeURIComponent(cleanSym)}?timeframe=${encodeURIComponent(apiTf)}`),
        !stocks.some((s) => s.symbol === cleanSym)
          ? fetch(`/api/market/stocks/${encodeURIComponent(cleanSym)}`)
          : Promise.resolve(null),
      ]);

      if (stockRes && stockRes.ok) {
        const stockJson = (await stockRes.json()) as { stock: StockRecord };
        if (stockJson?.stock) {
          setFetchedStock(stockJson.stock);
        }
      }

      if (!candleRes.ok) {
        const errJson = (await candleRes.json().catch(() => ({}))) as {
          error?: string;
          dataQuality?: DataQuality;
        };
        if (errJson.dataQuality) setSeriesQuality(errJson.dataQuality);
        setCandles([]);
        setFetchError(
          errJson.error || `No ${timeframe} market candles available for ${cleanSym}.`
        );
        return;
      }

      const data = (await candleRes.json()) as {
        candles?: CandlePoint[];
        dataQuality?: DataQuality;
      };
      const list = Array.isArray(data.candles) ? data.candles : [];
      setCandles(list);
      if (data.dataQuality) {
        setSeriesQuality(data.dataQuality);
      }
      if (list.length === 0) {
        setFetchError(`No ${timeframe} candles returned for ${cleanSym}.`);
      }
    } catch (err) {
      setCandles([]);
      setFetchError(err instanceof Error ? err.message : 'Unable to fetch candles.');
    } finally {
      setLoading(false);
    }
  }, [symbol, timeframe, stocks]);

  useEffect(() => {
    void loadChartData();
  }, [loadChartData]);

  // Listen to native fullscreen changes (e.g. Escape key or Android back)
  useEffect(() => {
    const onFsChange = () => {
      if (!document.fullscreenElement) {
        // Leave CSS fullscreen untouched if explicitly toggled; sync only when exiting native
        setIsFullscreen((prev) => prev && false);
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  async function toggleFullscreen() {
    const next = !isFullscreen;
    setIsFullscreen(next);
    try {
      if (next && rootRef.current?.requestFullscreen && !document.fullscreenElement) {
        await rootRef.current.requestFullscreen();
      } else if (!next && document.fullscreenElement) {
        await document.exitFullscreen();
      }
    } catch {
      // iFrame / mobile browsers may restrict native fullscreen; CSS fixed inset-0 handles it seamlessly
    }
  }

  function handleAddDrawing(d: ChartDrawing) {
    setDrawings((prev) => {
      const next = [...prev, d];
      persistDrawings(next);
      return next;
    });
  }

  function handleUpdateDrawing(updated: ChartDrawing) {
    setDrawings((prev) => {
      const next = prev.map((item) => (item.id === updated.id ? updated : item));
      persistDrawings(next);
      return next;
    });
  }

  function handleDeleteSelected() {
    if (!selectedDrawingId) return;
    setDrawings((prev) => {
      const next = prev.filter((d) => d.id !== selectedDrawingId);
      persistDrawings(next);
      return next;
    });
    setSelectedDrawingId(null);
  }

  function handleUndoDrawing() {
    setDrawings((prev) => {
      if (prev.length === 0) return prev;
      const next = prev.slice(0, -1);
      persistDrawings(next);
      if (selectedDrawingId && !next.some((d) => d.id === selectedDrawingId)) {
        setSelectedDrawingId(null);
      }
      return next;
    });
  }

  function handleClearDrawings() {
    setDrawings([]);
    setSelectedDrawingId(null);
    persistDrawings([]);
  }

  async function handleToggleWatchlist() {
    setSavingWatch(true);
    try {
      const lastClose = candles[candles.length - 1]?.close ?? stockMeta?.ltp ?? 0;
      await addToWatchlist({
        symbol: symbol.toUpperCase(),
        companyName: stockMeta?.name || symbol.toUpperCase(),
        setupName: scannerOverlay?.setupName || 'Chart Study',
        timeframe,
        entryZone:
          scannerOverlay?.entryLow && scannerOverlay?.entryHigh
            ? `${formatPriceINR(scannerOverlay.entryLow)} – ${formatPriceINR(scannerOverlay.entryHigh)}`
            : formatPriceINR(lastClose),
        stopLoss:
          scannerOverlay?.stopLoss ??
          stockMeta?.supportLevels?.[0] ??
          Number((lastClose * 0.97).toFixed(2)),
        target:
          scannerOverlay?.target ??
          stockMeta?.resistanceLevels?.[1] ??
          Number((lastClose * 1.06).toFixed(2)),
        notes: `Saved from ${timeframe} Chart Screen`,
      });
    } finally {
      setSavingWatch(false);
    }
  }

  const selectedDrawing = useMemo(
    () => drawings.find((d) => d.id === selectedDrawingId) ?? null,
    [drawings, selectedDrawingId]
  );

  const latestCandle = candles[candles.length - 1];
  const prevCandle = candles.length >= 2 ? candles[candles.length - 2] : null;
  const displayPrice = stockMeta?.ltp ?? latestCandle?.close ?? 0;
  const displayChangePct =
    stockMeta?.changePct ??
    (latestCandle && prevCandle && prevCandle.close > 0
      ? ((latestCandle.close - prevCandle.close) / prevCandle.close) * 100
      : 0);

  return (
    <div
      ref={rootRef}
      className={`${
        isFullscreen ? 'fixed inset-0 z-50' : 'min-h-[100dvh]'
      } h-[100dvh] w-full bg-[#090D16] text-slate-100 flex flex-col overflow-hidden`}
    >
      {/* 1. Clean Top Header Bar */}
      <header className="shrink-0 bg-[#0D1320] border-b border-slate-800/90 px-2.5 sm:px-4 py-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onBack}
            aria-label="Back to previous screen"
            className="min-h-[38px] px-2.5 py-1.5 rounded-lg bg-[#111827] hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-slate-200 inline-flex items-center gap-1 shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span className="hidden xs:inline sm:inline">Back</span>
          </button>

          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h1 className="font-display text-sm sm:text-base font-bold text-white truncate">
                {symbol.toUpperCase()}
              </h1>
              <span className="text-[10px] font-mono-num text-sky-400 shrink-0">NSE</span>
              <span
                className={`text-[10px] font-mono-num shrink-0 ${
                  seriesQuality === 'LIVE'
                    ? 'text-emerald-400'
                    : seriesQuality === 'DISCONNECTED'
                      ? 'text-amber-400'
                      : 'text-slate-400'
                }`}
              >
                · {formatDataQualityLabel(seriesQuality)}
              </span>
            </div>
            <p className="text-[11px] text-slate-400 truncate max-w-[165px] sm:max-w-xs">
              {stockMeta?.name ?? `${symbol.toUpperCase()} Equity`}
              {scannerOverlay?.setupName ? ` · ${scannerOverlay.setupName}` : ''}
            </p>
          </div>
        </div>

        {/* Right Price & Compact Controls */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {displayPrice > 0 && (
            <div className="text-right mr-1">
              <p className="font-mono-num text-xs sm:text-sm font-bold text-white leading-tight">
                {formatPriceINR(displayPrice)}
              </p>
              <p
                className={`font-mono-num text-[10px] sm:text-[11px] font-semibold leading-tight ${
                  displayChangePct >= 0 ? 'text-emerald-400' : 'text-red-400'
                }`}
              >
                {formatPct(displayChangePct)}
              </p>
            </div>
          )}

          <button
            type="button"
            disabled={savingWatch}
            onClick={() => void handleToggleWatchlist()}
            title={inWatchlist ? 'Saved in Watchlist' : 'Add to Watchlist'}
            className={`min-h-[36px] min-w-[36px] px-2 rounded-lg border inline-flex items-center justify-center gap-1 text-xs cursor-pointer ${
              inWatchlist
                ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                : 'bg-[#111827] hover:bg-slate-800 border-slate-700 text-slate-300'
            }`}
          >
            {inWatchlist ? <BookmarkCheck className="w-4 h-4" /> : <Bookmark className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={() => onOpenResearch(symbol.toUpperCase())}
            title="Open Full Stock Detail"
            className="min-h-[36px] min-w-[36px] px-2 rounded-lg bg-[#111827] hover:bg-slate-800 border border-slate-700 text-slate-300 inline-flex items-center justify-center gap-1 text-xs cursor-pointer"
          >
            <FileText className="w-4 h-4" />
            <span className="hidden md:inline">Detail</span>
          </button>

          <button
            type="button"
            onClick={() => void toggleFullscreen()}
            aria-label={isFullscreen ? 'Exit Full Screen' : 'Full Screen Chart'}
            title={isFullscreen ? 'Exit Full Screen' : 'Full Screen Chart'}
            className={`min-h-[36px] min-w-[36px] px-2.5 rounded-lg border inline-flex items-center justify-center gap-1 text-xs font-medium cursor-pointer ${
              isFullscreen
                ? 'bg-sky-500 text-slate-950 border-sky-400'
                : 'bg-[#111827] hover:bg-slate-800 border-slate-700 text-slate-200'
            }`}
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            <span className="hidden sm:inline">{isFullscreen ? 'Exit FS' : 'Full Screen'}</span>
          </button>
        </div>
      </header>

      {/* 2. Prominent Timeframes Bar + Chart View Controls */}
      <div className="shrink-0 bg-[#0D1320]/70 border-b border-slate-800/80 px-2.5 sm:px-4 py-1.5 flex items-center justify-between gap-2 overflow-x-auto">
        <div className="flex items-center gap-1 shrink-0" role="group" aria-label="Timeframe Selector">
          {TIMEFRAME_BUTTONS.map((tf) => {
            const active = timeframe === tf.id;
            return (
              <button
                key={tf.id}
                type="button"
                onClick={() => onChangeTimeframe(tf.id)}
                className={`min-h-[32px] px-2.5 sm:px-3 py-1 rounded-md text-xs font-mono-num font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-sky-500 text-slate-950'
                    : 'bg-[#111827] border border-slate-800 text-slate-300 hover:text-white'
                }`}
              >
                {tf.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setShowDmas((v) => !v)}
            className={`min-h-[32px] px-2.5 py-1 rounded-md text-[11px] font-medium border inline-flex items-center gap-1 whitespace-nowrap cursor-pointer ${
              showDmas
                ? 'bg-sky-500/15 border-sky-500/40 text-sky-300'
                : 'bg-[#111827] border-slate-800 text-slate-400'
            }`}
          >
            <SlidersHorizontal className="w-3 h-3" />
            <span>DMAs</span>
          </button>

          {scannerOverlay && (
            <button
              type="button"
              onClick={() => setShowScannerOverlay((v) => !v)}
              className={`min-h-[32px] px-2.5 py-1 rounded-md text-[11px] font-medium border inline-flex items-center gap-1 whitespace-nowrap cursor-pointer ${
                showScannerOverlay
                  ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                  : 'bg-[#111827] border-slate-800 text-slate-400'
              }`}
            >
              {showScannerOverlay ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
              <span>Setup Levels</span>
            </button>
          )}

          <div className="flex items-center bg-[#111827] border border-slate-800 rounded-md overflow-hidden">
            <button
              type="button"
              onClick={() => setZoomSignal((s) => ({ seq: s.seq + 1, delta: -12, reset: false }))}
              aria-label="Zoom in"
              className="min-h-[30px] px-2 hover:bg-slate-800 text-slate-300 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setZoomSignal((s) => ({ seq: s.seq + 1, delta: 12, reset: false }))}
              aria-label="Zoom out"
              className="min-h-[30px] px-2 hover:bg-slate-800 text-slate-300 border-l border-slate-800 cursor-pointer"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setZoomSignal((s) => ({ seq: s.seq + 1, delta: 0, reset: true }))}
              aria-label="Reset zoom"
              className="min-h-[30px] px-2 hover:bg-slate-800 text-slate-300 border-l border-slate-800 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* 3. Mobile-Friendly Drawing & Position Tools Bar */}
      <div className="shrink-0 bg-[#0B101B] border-b border-slate-800/80 px-2.5 sm:px-4 py-1.5 flex items-center justify-between gap-2 overflow-x-auto">
        <div className="flex items-center gap-1 shrink-0" role="group" aria-label="Drawing Tools">
          {DRAWING_TOOLS.map((tool) => {
            const Icon = tool.icon;
            const active = activeTool === tool.id;
            return (
              <button
                key={tool.id}
                type="button"
                onClick={() => setActiveTool(tool.id)}
                className={`min-h-[32px] px-2.5 py-1 rounded-md text-[11px] font-medium inline-flex items-center gap-1 whitespace-nowrap cursor-pointer transition-colors ${
                  active
                    ? tool.id === 'long'
                      ? 'bg-emerald-500 text-slate-950 font-semibold'
                      : tool.id === 'short'
                        ? 'bg-red-500 text-white font-semibold'
                        : 'bg-sky-500 text-slate-950 font-semibold'
                    : 'bg-[#111827] border border-slate-800 text-slate-300 hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tool.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {drawings.length > 0 && (
            <>
              <button
                type="button"
                onClick={handleUndoDrawing}
                title="Undo last drawing"
                className="min-h-[32px] px-2 py-1 rounded-md bg-[#111827] border border-slate-800 text-[11px] text-slate-300 hover:text-white inline-flex items-center gap-1 cursor-pointer"
              >
                <Undo2 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Undo</span>
              </button>
              <button
                type="button"
                onClick={handleClearDrawings}
                title="Clear all drawings for this timeframe"
                className="min-h-[32px] px-2 py-1 rounded-md bg-[#111827] border border-slate-800 text-[11px] text-red-300 hover:bg-red-500/15 inline-flex items-center gap-1 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Clear ({drawings.length})</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* 4. Main Chart Area (fills remaining phone/desktop viewport) */}
      <div className="flex-1 min-h-0 flex flex-col relative">
        {loading ? (
          <div className="flex-1 flex flex-col items-center justify-center gap-3 text-xs text-slate-400">
            <RefreshCw className="w-5 h-5 text-sky-400 animate-spin" />
            <span>
              Loading {symbol.toUpperCase()} {timeframe} candlesticks...
            </span>
          </div>
        ) : fetchError || candles.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center p-6 text-center space-y-3">
            <p className="text-base font-semibold text-white">
              {seriesQuality === 'DISCONNECTED'
                ? 'Market Data Not Connected'
                : `Unable to load ${timeframe} candles`}
            </p>
            <p className="text-xs text-slate-400 max-w-md">
              {fetchError ||
                'No fabricated or placeholder candles are generated when real market candles are unavailable.'}
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void loadChartData()}
                className="min-h-[38px] px-4 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold text-xs inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Retry</span>
              </button>
              <button
                type="button"
                onClick={onBack}
                className="min-h-[38px] px-4 py-2 rounded-lg bg-[#111827] border border-slate-700 text-xs text-slate-200 cursor-pointer"
              >
                Back
              </button>
            </div>
          </div>
        ) : (
          <InteractiveTradingChart
            candles={candles}
            symbol={symbol.toUpperCase()}
            timeframe={timeframe}
            activeTool={activeTool}
            drawings={drawings}
            selectedDrawingId={selectedDrawingId}
            onAddDrawing={handleAddDrawing}
            onUpdateDrawing={handleUpdateDrawing}
            onSelectDrawing={setSelectedDrawingId}
            onToolComplete={() => setActiveTool('pan')}
            showDmas={showDmas}
            scannerOverlay={scannerOverlay}
            showScannerOverlay={showScannerOverlay}
            zoomSignal={zoomSignal}
          />
        )}
      </div>

      {/* 5. Selected Drawing / Long-Short Position Inspector Strip */}
      {selectedDrawing && (
        <div className="shrink-0 bg-[#0D1320] border-t border-slate-800 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
          {(selectedDrawing.type === 'long' || selectedDrawing.type === 'short') ? (
            <>
              <div className="flex flex-wrap items-center gap-2 font-mono-num">
                <span
                  className={`font-bold px-2 py-0.5 rounded ${
                    selectedDrawing.type === 'long'
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : 'bg-red-500/20 text-red-300'
                  }`}
                >
                  {selectedDrawing.type === 'long' ? 'LONG' : 'SHORT'}
                </span>

                <label className="inline-flex items-center gap-1 text-slate-400">
                  <span>Entry</span>
                  <input
                    type="number"
                    step="0.05"
                    value={selectedDrawing.entry}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      if (val > 0) handleUpdateDrawing({ ...selectedDrawing, entry: val });
                    }}
                    className="w-20 px-1.5 py-1 rounded bg-[#111827] border border-slate-700 text-white text-xs"
                  />
                </label>

                <label className="inline-flex items-center gap-1 text-red-400">
                  <span>SL</span>
                  <input
                    type="number"
                    step="0.05"
                    value={selectedDrawing.stopLoss}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      if (val > 0) handleUpdateDrawing({ ...selectedDrawing, stopLoss: val });
                    }}
                    className="w-20 px-1.5 py-1 rounded bg-[#111827] border border-slate-700 text-red-300 text-xs"
                  />
                </label>

                <label className="inline-flex items-center gap-1 text-emerald-400">
                  <span>Target</span>
                  <input
                    type="number"
                    step="0.05"
                    value={selectedDrawing.target}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      if (val > 0) handleUpdateDrawing({ ...selectedDrawing, target: val });
                    }}
                    className="w-20 px-1.5 py-1 rounded bg-[#111827] border border-slate-700 text-emerald-300 text-xs"
                  />
                </label>

                <span className="text-slate-300">
                  R:R 1:
                  {(
                    Math.abs(selectedDrawing.target - selectedDrawing.entry) /
                    Math.max(0.01, Math.abs(selectedDrawing.entry - selectedDrawing.stopLoss))
                  ).toFixed(2)}
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    onOpenRisk({
                      symbol: symbol.toUpperCase(),
                      entry: selectedDrawing.entry,
                      sl: selectedDrawing.stopLoss,
                      target: selectedDrawing.target,
                    })
                  }
                  className="min-h-[32px] px-2.5 py-1 rounded bg-sky-500/15 border border-sky-500/30 text-sky-300 inline-flex items-center gap-1 cursor-pointer"
                >
                  <Calculator className="w-3.5 h-3.5" />
                  <span>Size</span>
                </button>
                <button
                  type="button"
                  onClick={handleDeleteSelected}
                  className="min-h-[32px] px-2.5 py-1 rounded bg-red-500/15 border border-red-500/30 text-red-300 inline-flex items-center gap-1 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete</span>
                </button>
              </div>
            </>
          ) : selectedDrawing.type === 'trendline' ? (
            <>
              <span className="text-slate-300 font-mono-num">
                Trendline: ₹{selectedDrawing.p1.price} → ₹{selectedDrawing.p2.price}
              </span>
              <button
                type="button"
                onClick={handleDeleteSelected}
                className="min-h-[32px] px-2.5 py-1 rounded bg-red-500/15 border border-red-500/30 text-red-300 inline-flex items-center gap-1 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete Line</span>
              </button>
            </>
          ) : (selectedDrawing.type === 'hline' ||
              selectedDrawing.type === 'support' ||
              selectedDrawing.type === 'resistance') ? (
            (() => {
              const lineDrawing = selectedDrawing;
              return (
                <>
                  <div className="flex items-center gap-2 font-mono-num">
                    <span className="text-slate-300 uppercase">{lineDrawing.type}</span>
                    <input
                      type="number"
                      step="0.05"
                      value={lineDrawing.price}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        if (val > 0) handleUpdateDrawing({ ...lineDrawing, price: val });
                      }}
                      className="w-24 px-2 py-1 rounded bg-[#111827] border border-slate-700 text-white text-xs"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleDeleteSelected}
                    className="min-h-[32px] px-2.5 py-1 rounded bg-red-500/15 border border-red-500/30 text-red-300 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete</span>
                  </button>
                </>
              );
            })()
          ) : null}
        </div>
      )}
    </div>
  );
}
