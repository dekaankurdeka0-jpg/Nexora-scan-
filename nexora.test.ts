import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { createApp } from '../server.ts';
import {
  clearCandleStore,
  getStoredCandleSeries,
  normalizeAndValidateCandles,
  saveCandleSeries,
} from '../src/server/candleStore.ts';
import { clearServerLogs, getRecentServerLogs, logServerEvent } from '../src/server/errorLogger.ts';
import {
  getAllInstruments,
  getInstrumentBySymbol,
  searchInstruments,
} from '../src/server/instrumentMaster.ts';
import { getIndianMarketStatus } from '../src/server/liveMarketClient.ts';
import {
  isDemoFallbackEnabled,
  marketDataProvider,
} from '../src/server/marketDataProvider.ts';
import {
  evaluateStockForVcp,
  runAllScanners,
  runHourlyBreakoutScanner,
} from '../src/server/scannerEngine.ts';
import type { CandlePoint, StockRecord } from '../src/types/market.ts';

function buildSyntheticStock(symbol = 'TESTCO', candlesCount = 35): StockRecord {
  const dailyCandles: CandlePoint[] = [];
  let price = 100;
  for (let i = 0; i < candlesCount; i++) {
    const day = String(i + 1).padStart(2, '0');
    const close = Number((price + i * 0.4).toFixed(2));
    dailyCandles.push({
      date: `2026-10-${day}`,
      open: Number((close - 0.5).toFixed(2)),
      high: Number((close + 1.1).toFixed(2)),
      low: Number((close - 1.0).toFixed(2)),
      close,
      volume: 100000 + i * 1000,
    });
  }

  return {
    symbol,
    name: `${symbol} Ltd`,
    exchange: 'NSE',
    sector: 'IT & Software',
    industry: 'Software Services',
    themes: ['AI'],
    marketCapCr: 10000,
    ltp: dailyCandles[dailyCandles.length - 1].close,
    prevClose: dailyCandles[dailyCandles.length - 2].close,
    changePct: 1.4,
    high52w: 150,
    low52w: 85,
    volume: 250000,
    avgVolume20d: 110000,
    relVolume: 2.27,
    relativeStrengthVsNifty: 4.5,
    dailyTrend: 'UPTREND',
    weeklyTrend: 'UPTREND',
    dma20: 106,
    dma50: 100,
    dma200: 92,
    rsi14: 62,
    overview: 'Test stock',
    fundamentals: null,
    quarterlyResults: [],
    shareholding: null,
    supportLevels: [106, 102],
    resistanceLevels: [116, 122],
    catalysts: [],
    risks: [],
    swingOutlook: 'Uptrend test',
    dailyCandles,
    weeklyCandles: [],
    hourlyCandles: [],
    intradayCandles: [],
    dataQuality: 'DELAYED',
    lastUpdated: new Date().toISOString(),
  };
}

test('1. Firebase configuration & Firestore rules files exist and are valid', () => {
  const root = process.cwd();
  const configPath = path.join(root, 'firebase-applet-config.json');
  const rulesPath = path.join(root, 'firestore.rules');
  const blueprintPath = path.join(root, 'firebase-blueprint.json');

  assert.ok(fs.existsSync(configPath), 'firebase-applet-config.json must exist');
  assert.ok(fs.existsSync(rulesPath), 'firestore.rules must exist');
  assert.ok(fs.existsSync(blueprintPath), 'firebase-blueprint.json must exist');

  const cfg = JSON.parse(fs.readFileSync(configPath, 'utf8')) as Record<string, string>;
  assert.ok(cfg.projectId && cfg.firestoreDatabaseId, 'Firestore databaseId & projectId present');
  const rules = fs.readFileSync(rulesPath, 'utf8');
  assert.match(rules, /match \/users\/\{userId\}/, 'User isolation rule exists');
});

test('2. Instrument master resolves NSE equities & index SmartAPI tokens', () => {
  const all = getAllInstruments();
  assert.ok(all.length >= 100, `Expected >=100 instruments, got ${all.length}`);

  const nifty = getInstrumentBySymbol('^NSEI');
  assert.ok(nifty);
  assert.equal(nifty.instrumentType, 'INDEX');
  assert.equal(nifty.smartApiToken, '99926000');

  const hal = getInstrumentBySymbol('HAL');
  assert.ok(hal);
  assert.equal(hal.tradingSymbol, 'HAL-EQ');
  assert.equal(hal.exchange, 'NSE');

  const searched = searchInstruments('WABAG', 'NSE');
  assert.ok(searched.some((i) => i.symbol === 'WABAG'));
});

test('3. Candle data format validation rejects corrupt OHLCV and preserves valid candles', () => {
  clearCandleStore();
  const rawCandles: CandlePoint[] = [
    { date: '2026-11-01', open: 100, high: 105, low: 98, close: 103, volume: 50000 },
    { date: '2026-11-01', open: 100, high: 105, low: 98, close: 103, volume: 50000 }, // duplicate
    { date: '2026-11-02', open: 100, high: 90, low: 95, close: 92, volume: 1000 }, // invalid high < low
    { date: '2026-11-03', open: -5, high: 10, low: 1, close: 5, volume: 1000 }, // negative open
    { date: '2026-11-04', open: 104, high: 108, low: 103, close: 107.55, volume: 72000 },
  ];

  const valid = normalizeAndValidateCandles(rawCandles);
  assert.equal(valid.length, 2);
  assert.equal(valid[0].date, '2026-11-01');
  assert.equal(valid[1].close, 107.55);

  saveCandleSeries('TCS', 'daily', valid, 'DELAYED');
  const fetched = getStoredCandleSeries('TCS', 'daily');
  assert.ok(fetched);
  assert.equal(fetched.candles.length, 2);
  assert.equal(fetched.dataQuality, 'DELAYED');
});

test('4. Scanner calculations & genuine empty scan results (no fabricated matches)', async () => {
  // Empty stock list MUST return 0 matches, never fake matches
  const emptyMatches = runAllScanners([]);
  assert.equal(emptyMatches.length, 0);

  const emptyHourly = await runHourlyBreakoutScanner([]);
  assert.equal(emptyHourly.candidates.length, 0);
  assert.equal(emptyHourly.dataQuality, 'DISCONNECTED');

  // Stock with < 25 candles must not fabricate VCP setup
  const shortStock = buildSyntheticStock('SHORTCO', 10);
  assert.equal(evaluateStockForVcp(shortStock), null);

  // Stock with valid trend/volume evaluates cleanly with bounded 0-100 score
  const validStock = buildSyntheticStock('TESTCO', 35);
  const matches = runAllScanners([validStock]);
  for (const m of matches) {
    assert.ok(m.setupScore >= 0 && m.setupScore <= 100);
    assert.ok(m.lastUpdated.length >= 20);
    assert.equal(m.symbol, 'TESTCO');
  }
});

test('5. Data timestamp handling & Demo Mode default disabled safeguard', () => {
  const status = getIndianMarketStatus();
  assert.ok(status === 'OPEN' || status === 'CLOSED');

  const prevDemoEnv = process.env.ENABLE_DEMO_FALLBACK;
  delete process.env.ENABLE_DEMO_FALLBACK;
  assert.equal(isDemoFallbackEnabled(), false, 'Demo fallback must default to disabled');
  if (prevDemoEnv !== undefined) process.env.ENABLE_DEMO_FALLBACK = prevDemoEnv;
});

test('6. Server error logger redacts secrets & bounds log entries', () => {
  clearServerLogs();
  logServerEvent('ERROR', 'testScope', 'Failed with Bearer secretToken12345 api_key=MYKEY');
  const logs = getRecentServerLogs(5);
  assert.equal(logs.length, 1);
  assert.ok(!logs[0].message.includes('secretToken12345'));
  assert.ok(!logs[0].message.includes('MYKEY'));
  assert.match(logs[0].message, /\[REDACTED\]/);
});

test('7. Backend Express API endpoints: health, diagnostics, instruments, disconnected mode & 404 errors', async () => {
  const prevMode = process.env.MARKET_FEED_MODE;
  const prevDemo = process.env.ENABLE_DEMO_FALLBACK;
  // Force disconnected mode so test runs deterministically offline without hitting external network
  process.env.MARKET_FEED_MODE = 'disconnected';
  process.env.ENABLE_DEMO_FALLBACK = 'false';

  const app = createApp();
  const server = app.listen(0);
  const { port } = server.address() as AddressInfo;
  const base = `http://127.0.0.1:${port}`;

  try {
    // Health endpoint
    const healthRes = await fetch(`${base}/api/health`);
    assert.equal(healthRes.status, 200);
    const health = (await healthRes.json()) as {
      status: string;
      dataQuality: string;
      provider: { demoModeEnabled: boolean };
    };
    assert.equal(health.status, 'ok');
    assert.equal(health.dataQuality, 'DISCONNECTED');
    assert.equal(health.provider.demoModeEnabled, false);

    // Diagnostics endpoint
    const diagRes = await fetch(`${base}/api/diagnostics`);
    assert.equal(diagRes.status, 200);
    const diag = (await diagRes.json()) as { smartApiSession: { authenticated: boolean } };
    assert.equal(diag.smartApiSession.authenticated, false);

    // Instruments endpoint
    const instRes = await fetch(`${base}/api/instruments?q=HAL`);
    assert.equal(instRes.status, 200);
    const inst = (await instRes.json()) as { count: number; instruments: Array<{ symbol: string }> };
    assert.ok(inst.count >= 1);
    assert.ok(inst.instruments.some((x) => x.symbol === 'HAL'));

    // Disconnected Market Pulse & Empty Scanners (no fake prices!)
    const pulseRes = await fetch(`${base}/api/market/pulse`);
    assert.equal(pulseRes.status, 200);
    const pulse = (await pulseRes.json()) as { dataQuality: string; staleWarning: string | null };
    assert.equal(pulse.dataQuality, 'DISCONNECTED');
    assert.match(pulse.staleWarning ?? '', /Market Data Not Connected/);

    const scanRes = await fetch(`${base}/api/scanners`);
    assert.equal(scanRes.status, 200);
    const scan = (await scanRes.json()) as { totalMatches: number; matches: unknown[] };
    assert.equal(scan.totalMatches, 0);
    assert.equal(scan.matches.length, 0);

    // Error handling: non-existent sector returns 404 cleanly
    const badSectorRes = await fetch(`${base}/api/sectors/nonexistent_sector_xyz`);
    assert.equal(badSectorRes.status, 404);

    // Error handling: disconnected stock detail returns 404 with honest message
    const badStockRes = await fetch(`${base}/api/market/stocks/HAL`);
    assert.equal(badStockRes.status, 404);

    // Error handling: disconnected /api/candles returns 503 honestly instead of fake candles
    const candleRes = await fetch(`${base}/api/candles/HAL?timeframe=60m`);
    assert.equal(candleRes.status, 503);
    const candleErr = (await candleRes.json()) as { dataQuality: string; error: string };
    assert.equal(candleErr.dataQuality, 'DISCONNECTED');
    assert.match(candleErr.error, /Market Data Not Connected/);

    // Candle store persists 5m and 15m series cleanly
    saveCandleSeries('HAL', '5m', [{ date: '11-28 14:15', open: 4200, high: 4215, low: 4195, close: 4210, volume: 12000 }], 'DELAYED');
    saveCandleSeries('HAL', '15m', [{ date: '11-28 14:15', open: 4200, high: 4220, low: 4190, close: 4212, volume: 36000 }], 'DELAYED');
    assert.equal(getStoredCandleSeries('HAL', '5m')?.candles.length, 1);
    assert.equal(getStoredCandleSeries('HAL', '15m')?.candles.length, 1);
  } finally {
    server.close();
    if (prevMode === undefined) delete process.env.MARKET_FEED_MODE;
    else process.env.MARKET_FEED_MODE = prevMode;
    if (prevDemo === undefined) delete process.env.ENABLE_DEMO_FALLBACK;
    else process.env.ENABLE_DEMO_FALLBACK = prevDemo;
  }
});
