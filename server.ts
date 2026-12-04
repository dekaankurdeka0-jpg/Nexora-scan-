import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { runStrategyBacktest } from './src/server/backtestEngine.ts';
import {
  getCandleStoreStats,
  getStoredCandleSeries,
  saveCandleSeries,
  type StoredTimeframe,
} from './src/server/candleStore.ts';
import { getRecentServerLogs, logServerEvent } from './src/server/errorLogger.ts';
import {
  getInstrumentBySymbol,
  getInstrumentMasterStats,
  searchInstruments,
  syncSmartApiScripMaster,
} from './src/server/instrumentMaster.ts';
import {
  chartToCandles,
  getYahooChartCached,
} from './src/server/liveMarketClient.ts';
import {
  getMarketProviderStatus,
  isFeedForcedDisconnected,
  marketDataProvider,
} from './src/server/marketDataProvider.ts';
import {
  runAllScanners,
  runHourlyBreakoutScanner,
  SCANNER_CATEGORIES,
  SETUP_DEFINITIONS,
} from './src/server/scannerEngine.ts';
import { getSectorDetail, getSectorDirectory } from './src/server/sectorEngine.ts';
import { smartApiClient } from './src/server/smartApiClient.ts';
import type { BacktestRequest, SetupId } from './src/types/market.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });
  app.use(express.json());

  // Health & Data Provider Status
  app.get('/api/health', (_req, res) => {
    const status = getMarketProviderStatus();
    res.json({
      status: 'ok',
      app: 'NEXORA SCAN',
      timestamp: new Date().toISOString(),
      dataQuality: status.activeQuality,
      provider: status,
      candleStore: getCandleStoreStats(),
      instrumentMaster: getInstrumentMasterStats(),
    });
  });

  app.get('/api/diagnostics', (_req, res) => {
    res.json({
      status: getMarketProviderStatus(),
      smartApiSession: smartApiClient.getState(),
      candleStore: getCandleStoreStats(),
      instrumentMaster: getInstrumentMasterStats(),
      recentLogs: getRecentServerLogs(25),
    });
  });

  // Download pre-packaged clean source ZIP when generated in workspace
  app.get('/api/export/download', (_req, res) => {
    const zipPath = '/tmp/nexora-scan-export.zip';
    if (!fs.existsSync(zipPath)) {
      res.status(404).json({ error: 'Export archive not found. Use AI Studio Download button to export source.' });
      return;
    }
    res.download(zipPath, 'nexora-scan-export.zip');
  });

  app.get('/api/integrations/status', (_req, res) => {
    res.json(getMarketProviderStatus());
  });

  // Alias preserved for backwards compatibility
  app.get('/api/integrations/smartapi/status', (_req, res) => {
    res.json(getMarketProviderStatus());
  });

  // Instrument & SmartAPI Token Master
  app.get('/api/instruments', (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q : '';
    const exchangeParam = typeof req.query.exchange === 'string' ? req.query.exchange.toUpperCase() : '';
    const exchange = exchangeParam === 'NSE' || exchangeParam === 'BSE' ? exchangeParam : undefined;
    const instruments = searchInstruments(q, exchange);
    res.json({
      stats: getInstrumentMasterStats(),
      count: instruments.length,
      instruments,
    });
  });

  app.get('/api/instruments/:symbol', (req, res) => {
    const clean = String(req.params.symbol || '').replace(/[^a-zA-Z0-9_^&-]/g, '');
    const inst = getInstrumentBySymbol(clean);
    if (!inst) {
      res.status(404).json({ error: `Instrument ${clean} not found in NSE/BSE master.` });
      return;
    }
    res.json({ instrument: inst });
  });

  // Cached Historical & Intraday Candles (Supports 1D, 1W, 1H/60m, 15m, 5m)
  app.get('/api/candles/:symbol', async (req, res) => {
    try {
      const symbolParam = String(req.params.symbol || '')
        .replace(/[^a-zA-Z0-9_&-]/g, '')
        .toUpperCase();
      if (!symbolParam) {
        res.status(400).json({ error: 'Valid NSE symbol required.' });
        return;
      }

      if (isFeedForcedDisconnected()) {
        res.status(503).json({
          error: `Market Data Not Connected: ${symbolParam} candles unavailable.`,
          dataQuality: marketDataProvider.activeQuality,
        });
        return;
      }

      const rawTf = String(req.query.timeframe || 'daily').toLowerCase();
      let timeframe: StoredTimeframe = 'daily';
      let range = '1y';
      let interval = '1d';
      let ttlKey: 'daily' | 'weekly' | 'hourly' | 'intraday' | 'fiveMin' = 'daily';
      let includeTime = false;

      if (rawTf === '1w' || rawTf === 'weekly') {
        timeframe = 'weekly';
        range = '2y';
        interval = '1wk';
        ttlKey = 'weekly';
      } else if (rawTf === '1h' || rawTf === '60m' || rawTf === 'hourly') {
        timeframe = 'hourly';
        range = '1mo';
        interval = '60m';
        ttlKey = 'hourly';
        includeTime = true;
      } else if (rawTf === '15m' || rawTf === 'intraday') {
        timeframe = '15m';
        range = '1mo';
        interval = '15m';
        ttlKey = 'intraday';
        includeTime = true;
      } else if (rawTf === '5m') {
        timeframe = '5m';
        range = '5d';
        interval = '5m';
        ttlKey = 'fiveMin';
        includeTime = true;
      }

      const cachedSeries = getStoredCandleSeries(symbolParam, timeframe);
      // Use cached series when fresh (< 60s for 5m/15m, < 5m for others)
      const maxAgeMs = timeframe === '5m' ? 60000 : timeframe === '15m' ? 90000 : 300000;
      if (
        cachedSeries &&
        cachedSeries.candles.length > 0 &&
        Date.now() - Date.parse(cachedSeries.updatedAt) < maxAgeMs
      ) {
        res.json(cachedSeries);
        return;
      }

      const chart = await getYahooChartCached(symbolParam, range, interval, ttlKey);
      if (!chart || chart.closes.length === 0) {
        res.status(404).json({
          error: `No ${timeframe} candles available for ${symbolParam}.`,
          dataQuality: marketDataProvider.activeQuality,
        });
        return;
      }

      const candles = chartToCandles(chart, includeTime);
      const saved = saveCandleSeries(symbolParam, timeframe, candles, chart.dataQuality);
      res.json(saved);
    } catch (err) {
      logServerEvent(
        'ERROR',
        'api/candles',
        err instanceof Error ? err.message : String(err)
      );
      res.status(500).json({ error: 'Failed to retrieve historical candles' });
    }
  });

  // Homepage Market Pulse (Indices, India VIX, Market Condition & Breadth)
  app.get('/api/market/pulse', async (_req, res) => {
    try {
      const pulse = await marketDataProvider.getMarketPulse();
      res.json(pulse);
    } catch (err) {
      logServerEvent('ERROR', 'api/market/pulse', err instanceof Error ? err.message : String(err));
      res.status(500).json({ error: 'Failed to load Market Pulse indices' });
    }
  });

  // Manual Market Refresh
  app.post('/api/market/refresh', async (_req, res) => {
    try {
      await marketDataProvider.refreshAll();
      const pulse = await marketDataProvider.getMarketPulse();
      res.json({ ok: true, refreshedAt: new Date().toISOString(), pulse });
    } catch (err) {
      logServerEvent('ERROR', 'api/market/refresh', err instanceof Error ? err.message : String(err));
      res.status(500).json({ error: 'Failed to refresh market data' });
    }
  });

  // Complete NSE Stock Universe
  app.get('/api/market/stocks', async (req, res) => {
    try {
      const stocks = await marketDataProvider.getAllStocks();
      const search = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
      const filtered = search
        ? stocks.filter(
            (s) =>
              s.symbol.toLowerCase().includes(search) ||
              s.name.toLowerCase().includes(search) ||
              s.sector.toLowerCase().includes(search) ||
              s.industry.toLowerCase().includes(search)
          )
        : stocks;

      res.json({
        dataQuality: marketDataProvider.activeQuality,
        lastUpdated: new Date().toISOString(),
        count: filtered.length,
        stocks: filtered,
      });
    } catch (err) {
      logServerEvent('ERROR', 'api/market/stocks', err instanceof Error ? err.message : String(err));
      res.status(500).json({ error: 'Failed to load market universe' });
    }
  });

  // Individual Stock Research (On-demand Daily + Weekly + 1H + 15m Intraday)
  app.get('/api/market/stocks/:symbol', async (req, res) => {
    try {
      const symbolParam = String(req.params.symbol || '').replace(/[^a-zA-Z0-9_&-]/g, '');
      const stock = await marketDataProvider.getStockBySymbol(symbolParam);
      if (!stock) {
        res.status(404).json({
          error:
            marketDataProvider.activeQuality === 'DISCONNECTED'
              ? `Market Data Not Connected: cannot load ${symbolParam}.`
              : `Stock ${symbolParam} could not be resolved on NSE.`,
          dataQuality: marketDataProvider.activeQuality,
        });
        return;
      }
      res.json({
        dataQuality: stock.dataQuality,
        stock,
      });
    } catch (err) {
      logServerEvent('ERROR', 'api/market/stocks/:symbol', err instanceof Error ? err.message : String(err));
      res.status(500).json({ error: 'Failed to load stock research' });
    }
  });

  // Sector & Industry Directory + Heatmap
  app.get('/api/sectors', async (_req, res) => {
    try {
      const stocks = await marketDataProvider.getAllStocks();
      const matches = runAllScanners(stocks);
      const sectors = await getSectorDirectory(stocks, matches);
      res.json({
        dataQuality: marketDataProvider.activeQuality,
        lastUpdated: new Date().toISOString(),
        count: sectors.length,
        sectors,
      });
    } catch (err) {
      logServerEvent('ERROR', 'api/sectors', err instanceof Error ? err.message : String(err));
      res.status(500).json({ error: 'Failed to load sector directory' });
    }
  });

  // Sector Analysis & Constituent Stocks
  app.get('/api/sectors/:id', async (req, res) => {
    try {
      const sectorId = String(req.params.id || '').replace(/[^a-zA-Z0-9_-]/g, '');
      const stocks = await marketDataProvider.getAllStocks();
      const matches = runAllScanners(stocks);
      const detail = await getSectorDetail(sectorId, stocks, matches);
      if (!detail) {
        res.status(404).json({ error: `Sector ${sectorId} not found` });
        return;
      }
      res.json(detail);
    } catch (err) {
      logServerEvent('ERROR', 'api/sectors/:id', err instanceof Error ? err.message : String(err));
      res.status(500).json({ error: 'Failed to load sector analysis' });
    }
  });

  // 12 Swing Trading Setups & 6 Scanner Categories
  app.get('/api/scanners', async (req, res) => {
    try {
      const stocks = await marketDataProvider.getAllStocks();
      const allMatches = runAllScanners(stocks);
      const category = typeof req.query.category === 'string' ? req.query.category : 'all';
      const setupId = typeof req.query.setup === 'string' ? req.query.setup : 'all';

      const filtered = allMatches.filter((m) => {
        if (category !== 'all' && m.category !== category) return false;
        if (setupId !== 'all' && m.setupId !== setupId) return false;
        return true;
      });

      res.json({
        dataQuality: marketDataProvider.activeQuality,
        lastUpdated: new Date().toISOString(),
        categories: SCANNER_CATEGORIES,
        setups: SETUP_DEFINITIONS,
        totalMatches: filtered.length,
        matches: filtered,
      });
    } catch (err) {
      logServerEvent('ERROR', 'api/scanners', err instanceof Error ? err.message : String(err));
      res.status(500).json({ error: 'Failed to run swing scanners' });
    }
  });

  // Dedicated Special Hourly Breakout Scanner
  app.get('/api/scanners/hourly-breakout', async (_req, res) => {
    try {
      const stocks = await marketDataProvider.getAllStocks();
      const payload = await runHourlyBreakoutScanner(stocks);
      res.json(payload);
    } catch (err) {
      logServerEvent('ERROR', 'api/scanners/hourly-breakout', err instanceof Error ? err.message : String(err));
      res.status(500).json({ error: 'Failed to run hourly breakout scanner' });
    }
  });

  // Walk-Forward Historical Backtester
  app.post('/api/backtest', async (req, res) => {
    try {
      const body = (req.body || {}) as Partial<BacktestRequest>;
      const validSetup = SETUP_DEFINITIONS.some((s) => s.id === body.strategyId)
        ? (body.strategyId as SetupId)
        : 'vcp_pattern';

      const payload: BacktestRequest = {
        strategyId: validSetup,
        startDate:
          typeof body.startDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.startDate)
            ? body.startDate
            : new Date(Date.now() - 365 * 86400000).toISOString().slice(0, 10),
        endDate:
          typeof body.endDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.endDate)
            ? body.endDate
            : new Date().toISOString().slice(0, 10),
        entryCondition:
          body.entryCondition === 'BREAKOUT_TRIGGER'
            ? 'BREAKOUT_TRIGGER'
            : 'NEXT_OPEN_ON_SIGNAL',
        stopLossPct: Number(body.stopLossPct) || 3,
        targetPct: Number(body.targetPct) || 7,
        capital: Number(body.capital) || 100000,
        positionSizePct: Number(body.positionSizePct) || 20,
        slippagePct: Number(body.slippagePct) || 0.1,
        brokeragePct: Number(body.brokeragePct) || 0.12,
      };

      const result = await runStrategyBacktest(payload);
      res.json(result);
    } catch (err) {
      logServerEvent('ERROR', 'api/backtest', err instanceof Error ? err.message : String(err));
      res.status(500).json({ error: 'Failed to run historical backtest' });
    }
  });

  return app;
}

async function startServer() {
  const app = createApp();
  const PORT = Number(process.env.PORT) || 3000;

  // Ensure unmatched /api/* endpoints return JSON 404 rather than HTML SPA fallback
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found' });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`NEXORA SCAN server running on http://localhost:${PORT}`);
    void syncSmartApiScripMaster();
    void marketDataProvider.getAllStocks().catch((err) => {
      logServerEvent(
        'WARN',
        'bootPrefetch',
        `Warm-up prefetch note: ${err instanceof Error ? err.message : String(err)}`
      );
    });
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  void startServer();
}
