import type {
  CandlePoint,
  DataQuality,
  MarketIndexQuote,
  MarketProviderStatus,
  MarketPulseResponse,
  StockRecord,
  TrendDirection,
} from '../types/market.ts';
import { saveCandleSeries } from './candleStore.ts';
import { getDemoStocks } from './demoStocks.ts';
import { getRecentErrorCount, logServerEvent } from './errorLogger.ts';
import { getInstrumentMasterStats } from './instrumentMaster.ts';
import {
  chartToCandles,
  clearMarketCaches,
  computeRsi14,
  computeSma,
  getCacheDiagnostics,
  getIndianMarketStatus,
  getYahooChartCached,
  type YahooChartResult,
} from './liveMarketClient.ts';
import { NSE_STOCK_UNIVERSE, type StockUniverseEntry } from './sectorDirectory.ts';
import { isSmartApiConfigured, smartApiClient } from './smartApiClient.ts';

interface IndexDefinition {
  id: string;
  yahooSymbol: string;
  name: string;
  shortName: string;
}

const PULSE_INDICES: IndexDefinition[] = [
  { id: 'nifty50', yahooSymbol: '^NSEI', name: 'NIFTY 50', shortName: 'NIFTY 50' },
  { id: 'banknifty', yahooSymbol: '^NSEBANK', name: 'BANK NIFTY', shortName: 'BANK NIFTY' },
  {
    id: 'finnifty',
    yahooSymbol: 'NIFTY_FIN_SERVICE.NS',
    name: 'NIFTY FINANCIAL SERVICES',
    shortName: 'FIN NIFTY',
  },
  { id: 'sensex', yahooSymbol: '^BSESN', name: 'SENSEX', shortName: 'SENSEX' },
  {
    id: 'midcap100',
    yahooSymbol: 'NIFTY_MIDCAP_100.NS',
    name: 'NIFTY MIDCAP 100',
    shortName: 'MIDCAP 100',
  },
  { id: 'smallcap100', yahooSymbol: '^CNXSC', name: 'NIFTY SMALLCAP 100', shortName: 'SMALLCAP 100' },
  { id: 'indiavix', yahooSymbol: '^INDIAVIX', name: 'INDIA VIX', shortName: 'INDIA VIX' },
];

export function isDemoFallbackEnabled(): boolean {
  return process.env.ENABLE_DEMO_FALLBACK?.trim().toLowerCase() === 'true';
}

export function isFeedForcedDisconnected(): boolean {
  return process.env.MARKET_FEED_MODE?.trim().toLowerCase() === 'disconnected';
}

const demoReferenceMap = new Map<string, StockRecord>();
for (const d of getDemoStocks()) {
  demoReferenceMap.set(d.symbol, d);
}

const universeMap = new Map<string, StockUniverseEntry>();
for (const entry of NSE_STOCK_UNIVERSE) {
  universeMap.set(entry.symbol, entry);
}

let cachedUniverseStocks: StockRecord[] | null = null;
let cachedUniverseExpiresAt = 0;
let inflightUniversePromise: Promise<StockRecord[]> | null = null;
let lastUniverseDisconnected = false;

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function deriveTrend(ltp: number, dma20: number, dma50: number): TrendDirection {
  if (ltp > dma20 && dma20 >= dma50 * 0.99) return 'UPTREND';
  if (ltp < dma20 && dma20 <= dma50 * 1.01) return 'DOWNTREND';
  return 'SIDEWAYS';
}

function deriveWeeklyTrend(weeklyCandles: CandlePoint[]): TrendDirection {
  if (weeklyCandles.length < 10) return 'SIDEWAYS';
  const closes = weeklyCandles.map((c) => c.close);
  const last = closes[closes.length - 1];
  const sma10 = computeSma(closes, 10);
  const sma20 = computeSma(closes, 20);
  if (last > sma10 && sma10 >= sma20 * 0.99) return 'UPTREND';
  if (last < sma10 && sma10 <= sma20 * 1.01) return 'DOWNTREND';
  return 'SIDEWAYS';
}

function buildPivotSupportResistance(
  candles: CandlePoint[],
  ltp: number
): {
  supportLevels: [number, number];
  resistanceLevels: [number, number];
} {
  const recent20 = candles.slice(-20);
  const recent60 = candles.slice(-60);
  if (recent20.length === 0) {
    return {
      supportLevels: [round2(ltp * 0.97), round2(ltp * 0.94)],
      resistanceLevels: [round2(ltp * 1.03), round2(ltp * 1.07)],
    };
  }
  const low20 = Math.min(...recent20.map((c) => c.low));
  const low60 = Math.min(...recent60.map((c) => c.low));
  const high20 = Math.max(...recent20.map((c) => c.high));
  const high60 = Math.max(...recent60.map((c) => c.high));

  const s1 = round2(Math.min(ltp * 0.985, low20));
  const s2 = round2(Math.min(s1 * 0.98, low60));
  const r1 = round2(Math.max(ltp * 1.018, high20));
  const r2 = round2(Math.max(r1 * 1.035, high60));

  return {
    supportLevels: [s1, s2],
    resistanceLevels: [r1, r2],
  };
}

function computeReturnPct(closes: number[], barsAgo: number): number {
  if (closes.length < 2) return 0;
  const idx = Math.max(0, closes.length - 1 - barsAgo);
  const start = closes[idx];
  const end = closes[closes.length - 1];
  if (start <= 0) return 0;
  return ((end - start) / start) * 100;
}

function buildStockRecordFromCharts(
  entry: StockUniverseEntry,
  dailyChart: YahooChartResult,
  niftyReturn20d: number,
  weeklyChart: YahooChartResult | null,
  hourlyChart: YahooChartResult | null,
  intradayChart: YahooChartResult | null
): StockRecord {
  const dailyCandles = chartToCandles(dailyChart, false);
  const weeklyCandles = chartToCandles(weeklyChart, false);
  const hourlyCandles = chartToCandles(hourlyChart, true);
  const intradayCandles = chartToCandles(intradayChart, true);

  if (dailyCandles.length > 0) {
    saveCandleSeries(entry.symbol, 'daily', dailyCandles, dailyChart.dataQuality);
  }
  if (weeklyCandles.length > 0) {
    saveCandleSeries(entry.symbol, 'weekly', weeklyCandles, weeklyChart?.dataQuality ?? 'DELAYED');
  }
  if (hourlyCandles.length > 0) {
    saveCandleSeries(entry.symbol, 'hourly', hourlyCandles, hourlyChart?.dataQuality ?? 'DELAYED');
  }
  if (intradayCandles.length > 0) {
    saveCandleSeries(
      entry.symbol,
      'intraday',
      intradayCandles,
      intradayChart?.dataQuality ?? 'DELAYED'
    );
  }

  const closes = dailyChart.closes;
  const lastCandle = dailyCandles[dailyCandles.length - 1];
  const prevCandle = dailyCandles.length >= 2 ? dailyCandles[dailyCandles.length - 2] : lastCandle;

  const ltp = round2(dailyChart.regularMarketPrice || lastCandle?.close || 0);
  const prevClose = round2(prevCandle?.close || dailyChart.chartPreviousClose || ltp);
  const changePct = prevClose > 0 ? round2(((ltp - prevClose) / prevClose) * 100) : 0;

  const dma20 = computeSma(closes, 20);
  const dma50 = computeSma(closes, 50);
  const dma200 = computeSma(closes, 200);
  const rsi14 = computeRsi14(closes);

  const volSlice20 = dailyChart.volumes.slice(-21, -1);
  const avgVolume20d = volSlice20.length
    ? Math.round(volSlice20.reduce((a, b) => a + b, 0) / volSlice20.length)
    : Math.max(1, dailyChart.regularMarketVolume);
  const volume = Math.round(dailyChart.regularMarketVolume || lastCandle?.volume || 0);
  const relVolume = avgVolume20d > 0 ? round2(volume / avgVolume20d) : 1;

  const stockReturn20d = computeReturnPct(closes, 20);
  const relativeStrengthVsNifty = round2(stockReturn20d - niftyReturn20d);

  const high52w = round2(dailyChart.fiftyTwoWeekHigh || Math.max(...dailyChart.highs, ltp));
  const low52w = round2(dailyChart.fiftyTwoWeekLow || Math.min(...dailyChart.lows, ltp));

  const dailyTrend = deriveTrend(ltp, dma20, dma50);
  const weeklyTrend = weeklyCandles.length >= 10 ? deriveWeeklyTrend(weeklyCandles) : dailyTrend;

  const { supportLevels, resistanceLevels } = buildPivotSupportResistance(dailyCandles, ltp);
  const demoRef = demoReferenceMap.get(entry.symbol);

  const swingOutlook = `${entry.symbol} trades in a ${dailyTrend.toLowerCase()} (${changePct >= 0 ? '+' : ''}${changePct}%) with 20D relative strength ${relativeStrengthVsNifty >= 0 ? '+' : ''}${relativeStrengthVsNifty}% vs NIFTY 50, RSI(14) at ${rsi14}, and volume at ${relVolume}x its 20-day average.`;

  // Never inject fake fundamental ratios unless explicit demo reference is enabled;
  // only real delayed price/technical metrics and static descriptive business profile appear in production.
  const includeReferenceFundamentals = isDemoFallbackEnabled();

  return {
    symbol: entry.symbol,
    name: entry.name,
    exchange: 'NSE',
    sector: entry.sector,
    industry: entry.industry,
    themes: entry.themes,
    marketCapCr: includeReferenceFundamentals ? (demoRef?.marketCapCr ?? 0) : 0,
    ltp,
    prevClose,
    changePct,
    high52w,
    low52w,
    volume,
    avgVolume20d,
    relVolume,
    relativeStrengthVsNifty,
    dailyTrend,
    weeklyTrend,
    dma20,
    dma50,
    dma200,
    rsi14,
    overview: entry.overview,
    fundamentals: includeReferenceFundamentals ? (demoRef?.fundamentals ?? null) : null,
    quarterlyResults: includeReferenceFundamentals ? (demoRef?.quarterlyResults ?? []) : [],
    shareholding: includeReferenceFundamentals ? (demoRef?.shareholding ?? null) : null,
    supportLevels,
    resistanceLevels,
    catalysts: entry.catalysts,
    risks: entry.risks,
    swingOutlook,
    dailyCandles,
    weeklyCandles,
    hourlyCandles,
    intradayCandles,
    dataQuality: dailyChart.dataQuality,
    lastUpdated: new Date(dailyChart.fetchedAt).toISOString(),
  };
}

export async function getNiftyBenchmarkDaily(): Promise<YahooChartResult | null> {
  if (isFeedForcedDisconnected()) return null;
  return getYahooChartCached('^NSEI', '1y', '1d', 'daily');
}

export class RealMarketDataProvider {
  get activeQuality(): DataQuality {
    if (isFeedForcedDisconnected() || lastUniverseDisconnected) {
      return isDemoFallbackEnabled() ? 'DEMO' : 'DISCONNECTED';
    }
    if (
      cachedUniverseStocks &&
      cachedUniverseStocks.length > 0 &&
      cachedUniverseStocks.every((s) => s.dataQuality === 'DEMO')
    ) {
      return 'DEMO';
    }
    return 'DELAYED';
  }

  async refreshAll(): Promise<void> {
    clearMarketCaches();
    cachedUniverseStocks = null;
    cachedUniverseExpiresAt = 0;
    lastUniverseDisconnected = false;
    await this.getAllStocks();
  }

  async getAllStocks(): Promise<StockRecord[]> {
    if (isFeedForcedDisconnected()) {
      lastUniverseDisconnected = true;
      if (isDemoFallbackEnabled()) {
        return getDemoStocks();
      }
      return [];
    }

    const now = Date.now();
    if (cachedUniverseStocks && cachedUniverseExpiresAt > now) {
      return cachedUniverseStocks;
    }
    if (inflightUniversePromise) {
      return inflightUniversePromise;
    }

    inflightUniversePromise = (async () => {
      try {
        const niftyDaily = await getNiftyBenchmarkDaily();
        const niftyReturn20d = niftyDaily ? computeReturnPct(niftyDaily.closes, 20) : 0;

        const results = await Promise.all(
          NSE_STOCK_UNIVERSE.map(async (entry) => {
            const dailyChart = await getYahooChartCached(entry.symbol, '1y', '1d', 'daily');
            if (!dailyChart || dailyChart.closes.length === 0) {
              return null;
            }
            return buildStockRecordFromCharts(
              entry,
              dailyChart,
              niftyReturn20d,
              null,
              null,
              null
            );
          })
        );

        const validStocks = results.filter((s): s is StockRecord => s !== null);

        if (validStocks.length === 0) {
          lastUniverseDisconnected = true;
          logServerEvent(
            'WARN',
            'marketDataProvider',
            'Upstream market feed returned 0 symbols. Demo fallback is ' +
              (isDemoFallbackEnabled() ? 'ENABLED.' : 'DISABLED (returning disconnected state).')
          );

          if (isDemoFallbackEnabled()) {
            const fallback = getDemoStocks();
            cachedUniverseStocks = fallback;
            cachedUniverseExpiresAt = Date.now() + 60 * 1000;
            return fallback;
          }

          cachedUniverseStocks = [];
          cachedUniverseExpiresAt = Date.now() + 30 * 1000;
          return [];
        }

        lastUniverseDisconnected = false;
        cachedUniverseStocks = validStocks;
        cachedUniverseExpiresAt = Date.now() + 5 * 60 * 1000;
        return validStocks;
      } finally {
        inflightUniversePromise = null;
      }
    })();

    return inflightUniversePromise;
  }

  async getStockBySymbol(symbol: string): Promise<StockRecord | null> {
    const clean = symbol.trim().toUpperCase().replace(/[^A-Z0-9_&-]/g, '');
    if (!clean) return null;

    if (isFeedForcedDisconnected()) {
      return isDemoFallbackEnabled() ? (demoReferenceMap.get(clean) ?? null) : null;
    }

    const existingEntry = universeMap.get(clean);
    const entry: StockUniverseEntry = existingEntry ?? {
      symbol: clean,
      name: `${clean} (NSE Listed)`,
      sector: 'NSE Equity',
      industry: 'Listed Equity',
      themes: [],
      overview: `NSE-listed equity (${clean}.NS). Technical indicators, moving averages, and chart bars are fetched from real delayed market data.`,
      catalysts: ['Quarterly earnings & institutional volume activity'],
      risks: ['Market & sector cyclicality'],
    };

    const [niftyDaily, dailyChart, weeklyChart, hourlyChart, intradayChart] = await Promise.all([
      getNiftyBenchmarkDaily(),
      getYahooChartCached(clean, '1y', '1d', 'daily'),
      getYahooChartCached(clean, '2y', '1wk', 'weekly'),
      getYahooChartCached(clean, '1mo', '1h', 'hourly'),
      getYahooChartCached(clean, '5d', '15m', 'intraday'),
    ]);

    if (!dailyChart || dailyChart.closes.length === 0) {
      if (isDemoFallbackEnabled()) {
        return demoReferenceMap.get(clean) ?? null;
      }
      return null;
    }

    const niftyReturn20d = niftyDaily ? computeReturnPct(niftyDaily.closes, 20) : 0;
    return buildStockRecordFromCharts(
      entry,
      dailyChart,
      niftyReturn20d,
      weeklyChart,
      hourlyChart,
      intradayChart
    );
  }

  async getMarketPulse(): Promise<MarketPulseResponse> {
    const marketStatus = getIndianMarketStatus();

    if (isFeedForcedDisconnected()) {
      const demoActive = isDemoFallbackEnabled();
      return {
        indices: PULSE_INDICES.map((def) => ({
          id: def.id,
          symbol: def.yahooSymbol,
          name: def.name,
          shortName: def.shortName,
          currentValue: 0,
          changePoints: 0,
          changePct: 0,
          prevClose: 0,
          intradaySeries: [],
          trend: 'SIDEWAYS',
          marketStatus,
          lastUpdated: new Date().toISOString(),
          dataQuality: demoActive ? 'DEMO' : 'DISCONNECTED',
          sourceLabel: 'Market Data Not Connected',
        })),
        marketCondition: {
          regime: 'NEUTRAL_CHOPPY',
          niftyVs20DmaPct: 0,
          niftyVs50DmaPct: 0,
          vixLevel: 0,
          advances: 0,
          declines: 0,
          unchanged: 0,
          summary:
            'Market Data Not Connected. Live broker API credentials are not configured yet and delayed market feed is disabled or unreachable.',
        },
        dataQuality: demoActive ? 'DEMO' : 'DISCONNECTED',
        lastUpdated: new Date().toISOString(),
        staleWarning:
          'Market Data Not Connected — Configure Angel One SmartAPI credentials or enable the delayed market feed.',
      };
    }

    const [niftyDaily, ...indexIntradayCharts] = await Promise.all([
      getNiftyBenchmarkDaily(),
      ...PULSE_INDICES.map((idx) => getYahooChartCached(idx.yahooSymbol, '5d', '15m', 'intraday')),
    ]);

    const indices: MarketIndexQuote[] = [];
    let staleCount = 0;

    for (let i = 0; i < PULSE_INDICES.length; i++) {
      const def = PULSE_INDICES[i];
      const chart = indexIntradayCharts[i];

      if (!chart || chart.closes.length === 0) {
        staleCount++;
        indices.push({
          id: def.id,
          symbol: def.yahooSymbol,
          name: def.name,
          shortName: def.shortName,
          currentValue: 0,
          changePoints: 0,
          changePct: 0,
          prevClose: 0,
          intradaySeries: [],
          trend: 'SIDEWAYS',
          marketStatus,
          lastUpdated: new Date().toISOString(),
          dataQuality: 'DISCONNECTED',
          sourceLabel: 'Market Data Not Connected',
        });
        continue;
      }

      const intradayCandles = chartToCandles(chart, true);
      const latestDayPrefix = intradayCandles.length
        ? intradayCandles[intradayCandles.length - 1].date.slice(0, 5)
        : '';
      const sameDayBars = intradayCandles.filter((b) => b.date.startsWith(latestDayPrefix));
      const seriesBars = sameDayBars.length >= 4 ? sameDayBars : intradayCandles.slice(-26);

      const priorDayBars = intradayCandles.filter((b) => !b.date.startsWith(latestDayPrefix));
      const prevClose =
        priorDayBars.length > 0
          ? round2(priorDayBars[priorDayBars.length - 1].close)
          : round2(chart.chartPreviousClose || chart.closes[0]);

      const currentValue = round2(chart.regularMarketPrice || chart.closes[chart.closes.length - 1]);
      const changePoints = round2(currentValue - prevClose);
      const changePct = prevClose > 0 ? round2((changePoints / prevClose) * 100) : 0;

      const sma20Bar = computeSma(chart.closes, 20);
      const trend: TrendDirection =
        changePct > 0.25 && currentValue >= sma20Bar
          ? 'UPTREND'
          : changePct < -0.25 && currentValue <= sma20Bar
            ? 'DOWNTREND'
            : 'SIDEWAYS';

      indices.push({
        id: def.id,
        symbol: def.yahooSymbol,
        name: def.name,
        shortName: def.shortName,
        currentValue,
        changePoints,
        changePct,
        prevClose,
        intradaySeries: seriesBars.map((b) => ({
          time: b.date.slice(6),
          price: b.close,
        })),
        trend,
        marketStatus,
        lastUpdated: new Date(chart.fetchedAt).toISOString(),
        dataQuality: 'DELAYED',
        sourceLabel: 'NSE/BSE Delayed Feed (~15m)',
      });
    }

    const allDisconnected = staleCount === PULSE_INDICES.length;
    if (allDisconnected) {
      return {
        indices,
        marketCondition: {
          regime: 'NEUTRAL_CHOPPY',
          niftyVs20DmaPct: 0,
          niftyVs50DmaPct: 0,
          vixLevel: 0,
          advances: 0,
          declines: 0,
          unchanged: 0,
          summary:
            'Market Data Not Connected — Unable to reach upstream NSE/BSE feed right now and Demo Mode is disabled.',
        },
        dataQuality: isDemoFallbackEnabled() ? 'DEMO' : 'DISCONNECTED',
        lastUpdated: new Date().toISOString(),
        staleWarning:
          'Market Data Not Connected — Upstream feed unreachable. Real prices will resume automatically once connectivity returns.',
      };
    }

    const niftyQuote = indices[0];
    const vixQuote = indices.find((x) => x.id === 'indiavix');
    const niftyCloses = niftyDaily?.closes ?? [];
    const niftyDma20 = niftyCloses.length ? computeSma(niftyCloses, 20) : niftyQuote.currentValue;
    const niftyDma50 = niftyCloses.length ? computeSma(niftyCloses, 50) : niftyQuote.currentValue;
    const niftyVs20 =
      niftyDma20 > 0 ? round2(((niftyQuote.currentValue - niftyDma20) / niftyDma20) * 100) : 0;
    const niftyVs50 =
      niftyDma50 > 0 ? round2(((niftyQuote.currentValue - niftyDma50) / niftyDma50) * 100) : 0;

    const universeStocks = cachedUniverseStocks ?? (await this.getAllStocks());
    const advances = universeStocks.filter((s) => s.changePct > 0.05).length;
    const declines = universeStocks.filter((s) => s.changePct < -0.05).length;
    const unchanged = Math.max(0, universeStocks.length - advances - declines);

    const vixLevel = vixQuote?.currentValue ?? 0;
    let regime: 'BULLISH' | 'NEUTRAL_CHOPPY' | 'CAUTIOUS_BEARISH' = 'NEUTRAL_CHOPPY';
    if (niftyVs20 > 0 && niftyVs50 > 0 && advances >= declines && vixLevel < 18) {
      regime = 'BULLISH';
    } else if (niftyVs20 < -0.5 && niftyVs50 < 0) {
      regime = 'CAUTIOUS_BEARISH';
    }

    const regimeText =
      regime === 'BULLISH'
        ? `NIFTY 50 is trading ${niftyVs20 >= 0 ? '+' : ''}${niftyVs20}% above 20 DMA and ${niftyVs50 >= 0 ? '+' : ''}${niftyVs50}% above 50 DMA with healthy breadth (${advances} advances vs ${declines} declines). Favorable environment for swing breakouts.`
        : regime === 'CAUTIOUS_BEARISH'
          ? `NIFTY 50 sits below both 20 DMA (${niftyVs20}%) and 50 DMA (${niftyVs50}%) with ${declines} declines vs ${advances} advances. Prioritize defensive sizing and strict stop losses.`
          : `NIFTY 50 is consolidating near key DMAs (20 DMA ${niftyVs20 >= 0 ? '+' : ''}${niftyVs20}%, VIX ${vixLevel}). Be selective and focus on high relative-strength sector leaders.`;

    return {
      indices,
      marketCondition: {
        regime,
        niftyVs20DmaPct: niftyVs20,
        niftyVs50DmaPct: niftyVs50,
        vixLevel,
        advances,
        declines,
        unchanged,
        summary: regimeText,
      },
      dataQuality: 'DELAYED',
      lastUpdated: new Date().toISOString(),
      staleWarning:
        staleCount > 0
          ? `${staleCount} index quote(s) temporarily unavailable from upstream feed.`
          : null,
    };
  }
}

export const marketDataProvider = new RealMarketDataProvider();

export function getMarketProviderStatus(): MarketProviderStatus {
  const kiteConfigured = Boolean(process.env.KITE_API_KEY && process.env.KITE_ACCESS_TOKEN);
  const smartApiConfigured = isSmartApiConfigured();
  const smartState = smartApiClient.getState();
  const diag = getCacheDiagnostics();
  const instStats = getInstrumentMasterStats();
  const quality = marketDataProvider.activeQuality;

  const activeProvider: MarketProviderStatus['activeProvider'] =
    quality === 'DISCONNECTED'
      ? 'DISCONNECTED'
      : quality === 'DEMO'
        ? 'DEMO_FALLBACK'
        : 'YAHOO_DELAYED_PUBLIC';

  const smartApiSessionState: MarketProviderStatus['smartApiSessionState'] = smartState.authenticated
    ? 'AUTHENTICATED'
    : smartApiConfigured
      ? 'CONFIGURED_READY'
      : 'DISCONNECTED';

  return {
    activeProvider,
    activeQuality: quality,
    demoModeEnabled: isDemoFallbackEnabled(),
    kiteConfigured,
    smartApiConfigured,
    smartApiSessionState,
    liveOrderExecutionEnabled: false,
    feedModeLabel:
      activeProvider === 'DISCONNECTED'
        ? 'Market Data Not Connected'
        : activeProvider === 'DEMO_FALLBACK'
          ? 'Demo Mode (Enabled explicitly via ENABLE_DEMO_FALLBACK=true)'
          : 'Real NSE/BSE Delayed Market Data (~15m delayed OHLCV)',
    instrumentCount: instStats.totalInstruments,
    cacheEntries: diag.cacheEntries,
    staleCount: diag.staleCount,
    recentErrorsCount: getRecentErrorCount(),
    lastRefreshTime: diag.lastRefreshTime,
    setupInstructions: [
      {
        provider: 'Angel One SmartAPI (Live Quotes, Candles & WebSocket)',
        envVars: [
          'SMARTAPI_API_KEY',
          'SMARTAPI_CLIENT_CODE',
          'SMARTAPI_PIN',
          'SMARTAPI_TOTP_SECRET',
          'SMARTAPI_REDIRECT_URL',
        ],
        notes:
          'Configure these privately in server environment secrets (never in browser or chat). Once configured, SmartAPI handles session JWT, feedToken, 1D/1H/15m candles, and WebSocket quotes. Order execution remains disabled.',
      },
      {
        provider: 'Zerodha Kite Connect (Optional Alternative)',
        envVars: ['KITE_API_KEY', 'KITE_API_SECRET', 'KITE_ACCESS_TOKEN'],
        notes:
          'Optional server-side secrets for Zerodha Kite Connect live market data. Keys remain strictly on the Node.js backend.',
      },
    ],
  };
}
