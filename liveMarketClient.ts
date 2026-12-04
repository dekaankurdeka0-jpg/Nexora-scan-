import type { CandlePoint, DataQuality } from '../types/market.ts';
import { logServerEvent } from './errorLogger.ts';

export interface YahooChartResult {
  symbol: string;
  timestamps: number[];
  opens: number[];
  highs: number[];
  lows: number[];
  closes: number[];
  volumes: number[];
  regularMarketPrice: number;
  regularMarketVolume: number;
  chartPreviousClose: number;
  fiftyTwoWeekHigh: number;
  fiftyTwoWeekLow: number;
  dataQuality: DataQuality;
  fetchedAt: number;
}

interface CacheItem {
  value: YahooChartResult;
  expiresAt: number;
}

const chartCache = new Map<string, CacheItem>();
let lastRefreshIso: string | null = null;

const TTL_BY_KEY: Record<string, number> = {
  fiveMin: 45_000,
  intraday: 60_000,
  hourly: 120_000,
  daily: 300_000,
  weekly: 600_000,
  history2y: 900_000,
};

function toYahooTicker(symbol: string): string {
  const clean = symbol.trim().toUpperCase();
  if (clean.startsWith('^') || clean.endsWith('.NS') || clean.endsWith('.BO')) {
    return clean;
  }
  return `${clean}.NS`;
}

export function clearMarketCaches(): void {
  chartCache.clear();
}

export function getCacheDiagnostics(): {
  cacheEntries: number;
  staleCount: number;
  lastRefreshTime: string;
} {
  const now = Date.now();
  let staleCount = 0;
  for (const entry of chartCache.values()) {
    if (entry.expiresAt <= now) staleCount++;
  }
  return {
    cacheEntries: chartCache.size,
    staleCount,
    lastRefreshTime: lastRefreshIso ?? new Date().toISOString(),
  };
}

export function getIndianMarketStatus(): 'OPEN' | 'CLOSED' {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(new Date());

  const weekday = parts.find((p) => p.type === 'weekday')?.value ?? '';
  const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? '0');
  const minute = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');

  if (weekday === 'Sat' || weekday === 'Sun') return 'CLOSED';
  const totalMinutes = hour * 60 + minute;
  return totalMinutes >= 9 * 60 + 15 && totalMinutes <= 15 * 60 + 30 ? 'OPEN' : 'CLOSED';
}

export function computeSma(values: number[], period: number): number {
  if (values.length === 0) return 0;
  const slice = values.slice(-Math.min(period, values.length));
  const sum = slice.reduce((acc, v) => acc + v, 0);
  return Math.round((sum / slice.length) * 100) / 100;
}

export function computeRsi14(values: number[]): number {
  if (values.length < 15) return 50;
  const recent = values.slice(-15);
  let gains = 0;
  let losses = 0;
  for (let i = 1; i < recent.length; i++) {
    const diff = recent[i] - recent[i - 1];
    if (diff >= 0) gains += diff;
    else losses += Math.abs(diff);
  }
  const avgGain = gains / 14;
  const avgLoss = losses / 14;
  if (avgLoss === 0) return 100;
  const rs = avgGain / avgLoss;
  return Math.round((100 - 100 / (1 + rs)) * 100) / 100;
}

function formatIstDate(tsSeconds: number, includeTime: boolean): string {
  const date = new Date(tsSeconds * 1000);
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date);

  const dd = parts.find((p) => p.type === 'day')?.value ?? '01';
  const mm = parts.find((p) => p.type === 'month')?.value ?? '01';
  const yyyy = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const hh = parts.find((p) => p.type === 'hour')?.value ?? '09';
  const min = parts.find((p) => p.type === 'minute')?.value ?? '15';

  if (includeTime) {
    // Expected format for intraday series slicing: "DD/MM HH:mm"
    return `${dd}/${mm} ${hh}:${min}`;
  }
  return `${yyyy}-${mm}-${dd}`;
}

export function chartToCandles(
  chart: YahooChartResult | null,
  includeTime = false,
): CandlePoint[] {
  if (!chart || chart.timestamps.length === 0) return [];
  const candles: CandlePoint[] = [];
  for (let i = 0; i < chart.timestamps.length; i++) {
    const open = chart.opens[i];
    const high = chart.highs[i];
    const low = chart.lows[i];
    const close = chart.closes[i];
    const volume = chart.volumes[i] ?? 0;
    if (
      !Number.isFinite(open) ||
      !Number.isFinite(high) ||
      !Number.isFinite(low) ||
      !Number.isFinite(close) ||
      open <= 0 ||
      close <= 0
    ) {
      continue;
    }
    candles.push({
      date: formatIstDate(chart.timestamps[i], includeTime),
      open: Math.round(open * 100) / 100,
      high: Math.round(high * 100) / 100,
      low: Math.round(low * 100) / 100,
      close: Math.round(close * 100) / 100,
      volume: Math.max(0, Math.round(volume)),
    });
  }
  return candles;
}

interface YahooApiResponse {
  chart?: {
    result?: Array<{
      meta?: {
        regularMarketPrice?: number;
        regularMarketVolume?: number;
        previousClose?: number;
        chartPreviousClose?: number;
        fiftyTwoWeekHigh?: number;
        fiftyTwoWeekLow?: number;
      };
      timestamp?: number[];
      indicators?: {
        quote?: Array<{
          open?: Array<number | null>;
          high?: Array<number | null>;
          low?: Array<number | null>;
          close?: Array<number | null>;
          volume?: Array<number | null>;
        }>;
      };
    }>;
  };
}

export async function getYahooChartCached(
  symbol: string,
  range: string,
  interval: string,
  ttlKey = 'daily',
): Promise<YahooChartResult | null> {
  if (process.env.MARKET_FEED_MODE?.trim().toLowerCase() === 'disconnected') {
    return null;
  }

  const yahooTicker = toYahooTicker(symbol);
  const cacheKey = `${yahooTicker}:${range}:${interval}`;
  const cached = chartCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }

  const hosts = ['query1.finance.yahoo.com', 'query2.finance.yahoo.com'];
  for (const host of hosts) {
    try {
      const url = `https://${host}/v8/finance/chart/${encodeURIComponent(
        yahooTicker,
      )}?range=${encodeURIComponent(range)}&interval=${encodeURIComponent(
        interval,
      )}&includePrePost=false`;

      const res = await fetch(url, {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36',
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(8000),
      });

      if (!res.ok) continue;

      const json = (await res.json()) as YahooApiResponse;
      const result = json.chart?.result?.[0];
      const ts = result?.timestamp ?? [];
      const q = result?.indicators?.quote?.[0];
      if (!result || !q || ts.length === 0) continue;

      const timestamps: number[] = [];
      const opens: number[] = [];
      const highs: number[] = [];
      const lows: number[] = [];
      const closes: number[] = [];
      const volumes: number[] = [];

      for (let i = 0; i < ts.length; i++) {
        const o = q.open?.[i];
        const h = q.high?.[i];
        const l = q.low?.[i];
        const c = q.close?.[i];
        const v = q.volume?.[i] ?? 0;
        if (
          o != null &&
          h != null &&
          l != null &&
          c != null &&
          Number.isFinite(o) &&
          Number.isFinite(h) &&
          Number.isFinite(l) &&
          Number.isFinite(c) &&
          c > 0
        ) {
          timestamps.push(ts[i]);
          opens.push(Math.round(o * 100) / 100);
          highs.push(Math.round(h * 100) / 100);
          lows.push(Math.round(l * 100) / 100);
          closes.push(Math.round(c * 100) / 100);
          volumes.push(Math.max(0, Math.round(v)));
        }
      }

      if (closes.length === 0) continue;

      const meta = result.meta;
      const lastClose = closes[closes.length - 1];
      const prevClose =
        closes.length > 1 ? closes[closes.length - 2] : meta?.previousClose ?? lastClose;

      const parsed: YahooChartResult = {
        symbol: yahooTicker,
        timestamps,
        opens,
        highs,
        lows,
        closes,
        volumes,
        regularMarketPrice: meta?.regularMarketPrice ?? lastClose,
        regularMarketVolume: meta?.regularMarketVolume ?? volumes[volumes.length - 1] ?? 0,
        chartPreviousClose: meta?.previousClose ?? prevClose ?? meta?.chartPreviousClose ?? lastClose,
        fiftyTwoWeekHigh: meta?.fiftyTwoWeekHigh ?? Math.max(...highs),
        fiftyTwoWeekLow: meta?.fiftyTwoWeekLow ?? Math.min(...lows),
        dataQuality: 'DELAYED',
        fetchedAt: Date.now(),
      };

      const ttl = TTL_BY_KEY[ttlKey] ?? 300_000;
      chartCache.set(cacheKey, { value: parsed, expiresAt: Date.now() + ttl });
      lastRefreshIso = new Date().toISOString();
      return parsed;
    } catch (err) {
      logServerEvent(
        'WARN',
        'liveMarketClient',
        `Fetch retry on ${host} for ${yahooTicker}: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  return cached ? cached.value : null;
}
