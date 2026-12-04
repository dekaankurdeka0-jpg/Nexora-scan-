import fs from 'fs';
import path from 'path';
import type { CandlePoint, DataQuality } from '../types/market.ts';
import { logServerEvent } from './errorLogger.ts';

export type StoredTimeframe = 'daily' | 'weekly' | 'hourly' | 'intraday' | '15m' | '5m';

export interface StoredCandleSeries {
  symbol: string;
  timeframe: StoredTimeframe;
  candles: CandlePoint[];
  updatedAt: string;
  dataQuality: DataQuality;
}

const memoryStore = new Map<string, StoredCandleSeries>();

function getDiskCacheDir(): string | null {
  const raw = process.env.MARKET_CACHE_DIR?.trim();
  if (!raw) return null;
  return path.resolve(process.cwd(), raw);
}

export function validateCandlePoint(c: CandlePoint): boolean {
  if (!c || typeof c.date !== 'string' || c.date.trim().length === 0) return false;
  const nums = [c.open, c.high, c.low, c.close, c.volume];
  if (nums.some((n) => typeof n !== 'number' || !Number.isFinite(n))) return false;
  if (c.open <= 0 || c.high <= 0 || c.low <= 0 || c.close <= 0 || c.volume < 0) return false;
  if (c.high < c.low) return false;
  return true;
}

export function normalizeAndValidateCandles(candles: CandlePoint[]): CandlePoint[] {
  const seenDates = new Set<string>();
  const valid: CandlePoint[] = [];
  for (const c of candles) {
    if (!validateCandlePoint(c)) continue;
    if (seenDates.has(c.date)) continue;
    seenDates.add(c.date);
    valid.push({
      date: c.date,
      open: Math.round(c.open * 100) / 100,
      high: Math.round(c.high * 100) / 100,
      low: Math.round(c.low * 100) / 100,
      close: Math.round(c.close * 100) / 100,
      volume: Math.max(0, Math.round(c.volume)),
      dma20: c.dma20,
      dma50: c.dma50,
      dma200: c.dma200,
    });
  }
  return valid;
}

function storeKey(symbol: string, timeframe: StoredTimeframe): string {
  return `${symbol.trim().toUpperCase()}::${timeframe}`;
}

export function saveCandleSeries(
  symbol: string,
  timeframe: StoredTimeframe,
  candles: CandlePoint[],
  dataQuality: DataQuality
): StoredCandleSeries {
  const cleanSymbol = symbol.trim().toUpperCase().replace(/[^A-Z0-9_&-]/g, '');
  const cleanCandles = normalizeAndValidateCandles(candles);
  const record: StoredCandleSeries = {
    symbol: cleanSymbol,
    timeframe,
    candles: cleanCandles,
    updatedAt: new Date().toISOString(),
    dataQuality,
  };
  memoryStore.set(storeKey(cleanSymbol, timeframe), record);

  const cacheDir = getDiskCacheDir();
  if (cacheDir && cleanSymbol) {
    try {
      fs.mkdirSync(cacheDir, { recursive: true });
      const fileName = `${cleanSymbol}_${timeframe}.json`;
      const resolved = path.resolve(cacheDir, fileName);
      if (resolved.startsWith(cacheDir + path.sep)) {
        fs.writeFileSync(resolved, JSON.stringify(record));
      }
    } catch (err) {
      logServerEvent(
        'WARN',
        'candleStore',
        `Optional disk cache write skipped for ${cleanSymbol}: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  }

  return record;
}

export function getStoredCandleSeries(
  symbol: string,
  timeframe: StoredTimeframe
): StoredCandleSeries | null {
  const cleanSymbol = symbol.trim().toUpperCase().replace(/[^A-Z0-9_&-]/g, '');
  if (!cleanSymbol) return null;

  const mem = memoryStore.get(storeKey(cleanSymbol, timeframe));
  if (mem) return mem;

  const cacheDir = getDiskCacheDir();
  if (cacheDir) {
    try {
      const fileName = `${cleanSymbol}_${timeframe}.json`;
      const resolved = path.resolve(cacheDir, fileName);
      if (resolved.startsWith(cacheDir + path.sep) && fs.existsSync(resolved)) {
        const parsed = JSON.parse(fs.readFileSync(resolved, 'utf8')) as StoredCandleSeries;
        if (parsed && Array.isArray(parsed.candles)) {
          memoryStore.set(storeKey(cleanSymbol, timeframe), parsed);
          return parsed;
        }
      }
    } catch {
      return null;
    }
  }

  return null;
}

export function clearCandleStore(): void {
  memoryStore.clear();
}

export function getCandleStoreStats(): {
  seriesCount: number;
  totalCandles: number;
  diskPersistenceEnabled: boolean;
} {
  let totalCandles = 0;
  for (const series of memoryStore.values()) {
    totalCandles += series.candles.length;
  }
  return {
    seriesCount: memoryStore.size,
    totalCandles,
    diskPersistenceEnabled: Boolean(getDiskCacheDir()),
  };
}
