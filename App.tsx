import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { AppShell } from './components/AppShell';
import { AuthScreen } from './components/AuthScreen';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { BacktestPage } from './pages/BacktestPage';
import { ChartScreenPage } from './pages/ChartScreenPage';
import { DashboardPage, type AppRoute } from './pages/DashboardPage';
import { HourlyBreakoutPage } from './pages/HourlyBreakoutPage';
import { JournalAndRiskPage } from './pages/JournalAndRiskPage';
import { ResearchPage } from './pages/ResearchPage';
import { ScannersPage } from './pages/ScannersPage';
import { SectorDetailPage } from './pages/SectorDetailPage';
import { WatchlistPage } from './pages/WatchlistPage';
import type {
  ChartScannerOverlay,
  ChartTimeframe,
} from './components/InteractiveTradingChart';
import type {
  HourlyScannerResponse,
  MarketProviderStatus,
  MarketPulseResponse,
  ScannerCategory,
  ScannerMatch,
  SectorSummary,
  SetupDefinition,
  StockRecord,
} from './types/market';

const VALID_CHART_TIMEFRAMES: ChartTimeframe[] = ['60m', '1H', '15m', '5m', '1D', '1W'];

function loadSavedSymbol(): string {
  try {
    const v = localStorage.getItem('nexora_chart_symbol');
    if (v && /^[A-Z0-9_&-]{1,24}$/.test(v)) return v;
  } catch {
    // ignore
  }
  return 'HAL';
}

function loadSavedTimeframe(): ChartTimeframe {
  try {
    const v = localStorage.getItem('nexora_chart_timeframe') as ChartTimeframe | null;
    if (v && VALID_CHART_TIMEFRAMES.includes(v)) return v;
  } catch {
    // ignore
  }
  return '1D';
}

function PlatformContent() {
  const { user, authReady, dataLoading } = useAuth();
  const [route, setRoute] = useState<AppRoute>('dashboard');
  const [previousRoute, setPreviousRoute] = useState<AppRoute>('scanners');
  const [selectedSymbol, setSelectedSymbol] = useState<string>(loadSavedSymbol);
  const [chartTimeframe, setChartTimeframe] = useState<ChartTimeframe>(loadSavedTimeframe);
  const [chartOverlay, setChartOverlay] = useState<ChartScannerOverlay | null>(null);
  const [selectedSectorId, setSelectedSectorId] = useState<string>('nifty_it');
  const [scannerCategoryPrefill, setScannerCategoryPrefill] = useState<string | undefined>(
    undefined
  );
  const [riskPrefill, setRiskPrefill] = useState<{
    symbol: string;
    entry: number;
    sl: number;
    target: number;
  } | null>(null);
  const [journalPrefill, setJournalPrefill] = useState<{
    symbol: string;
    stockName: string;
    sector?: string;
    entry: number;
    sl: number;
    target: number;
    setupName: string;
  } | null>(null);

  const [pulse, setPulse] = useState<MarketPulseResponse | null>(null);
  const [sectors, setSectors] = useState<SectorSummary[]>([]);
  const [stocks, setStocks] = useState<StockRecord[]>([]);
  const [scannerMatches, setScannerMatches] = useState<ScannerMatch[]>([]);
  const [scannerCategories, setScannerCategories] = useState<
    { id: ScannerCategory; label: string; description: string }[]
  >([]);
  const [setupDefinitions, setSetupDefinitions] = useState<SetupDefinition[]>([]);
  const [hourlyData, setHourlyData] = useState<HourlyScannerResponse | null>(null);
  const [providerStatus, setProviderStatus] = useState<MarketProviderStatus | null>(null);
  const [marketLoading, setMarketLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [marketError, setMarketError] = useState<string | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem('nexora_chart_symbol', selectedSymbol);
    } catch {
      // ignore
    }
  }, [selectedSymbol]);

  useEffect(() => {
    try {
      localStorage.setItem('nexora_chart_timeframe', chartTimeframe);
    } catch {
      // ignore
    }
  }, [chartTimeframe]);

  const loadMarketData = useCallback(async () => {
    setMarketLoading(true);
    setMarketError(null);
    try {
      const [pulseRes, sectorsRes, stocksRes, scannersRes, hourlyRes, statusRes] =
        await Promise.all([
          fetch('/api/market/pulse'),
          fetch('/api/sectors'),
          fetch('/api/market/stocks'),
          fetch('/api/scanners'),
          fetch('/api/scanners/hourly-breakout'),
          fetch('/api/integrations/status'),
        ]);

      if (!stocksRes.ok || !scannersRes.ok || !hourlyRes.ok || !pulseRes.ok || !sectorsRes.ok) {
        throw new Error('Failed to fetch NSE market data from backend.');
      }

      const [pulseJson, sectorsJson, stocksJson, scannersJson, hourlyJson, statusJson] =
        await Promise.all([
          pulseRes.json() as Promise<MarketPulseResponse>,
          sectorsRes.json() as Promise<{ sectors: SectorSummary[] }>,
          stocksRes.json() as Promise<{ stocks: StockRecord[] }>,
          scannersRes.json() as Promise<{
            matches: ScannerMatch[];
            categories: { id: ScannerCategory; label: string; description: string }[];
            setups: SetupDefinition[];
          }>,
          hourlyRes.json() as Promise<HourlyScannerResponse>,
          statusRes.ok
            ? (statusRes.json() as Promise<MarketProviderStatus>)
            : Promise.resolve(null),
        ]);

      setPulse(pulseJson);
      setSectors(sectorsJson.sectors || []);
      setStocks(stocksJson.stocks || []);
      setScannerMatches(scannersJson.matches || []);
      setScannerCategories(scannersJson.categories || []);
      setSetupDefinitions(scannersJson.setups || []);
      setHourlyData(hourlyJson);
      setProviderStatus(statusJson);
    } catch (err) {
      setMarketError(err instanceof Error ? err.message : 'Unable to load market data.');
    } finally {
      setMarketLoading(false);
    }
  }, []);

  async function handleRefreshMarket() {
    setRefreshing(true);
    try {
      await fetch('/api/market/refresh', { method: 'POST' });
      await loadMarketData();
    } finally {
      setRefreshing(false);
    }
  }

  useEffect(() => {
    if (user) {
      void loadMarketData();
    }
  }, [user, loadMarketData]);

  function handleNavigate(
    nextRoute: AppRoute,
    options?: {
      symbol?: string;
      sectorId?: string;
      category?: string;
      chartOverlay?: ChartScannerOverlay | null;
      chartTimeframe?: ChartTimeframe;
      riskPrefill?: { symbol: string; entry: number; sl: number; target: number };
      journalPrefill?: {
        symbol: string;
        stockName: string;
        sector?: string;
        entry: number;
        sl: number;
        target: number;
        setupName: string;
      };
    }
  ) {
    if (nextRoute === 'chart' && route !== 'chart') {
      setPreviousRoute(route);
    }
    if (options?.symbol) {
      setSelectedSymbol(options.symbol.toUpperCase());
    }
    if (nextRoute === 'chart') {
      if (options?.chartOverlay !== undefined) {
        setChartOverlay(options.chartOverlay);
      } else if (options?.symbol && options.symbol.toUpperCase() !== selectedSymbol) {
        setChartOverlay(null);
      }
      if (options?.chartTimeframe) {
        setChartTimeframe(options.chartTimeframe);
      }
    }
    if (options?.sectorId) {
      setSelectedSectorId(options.sectorId);
    }
    if (options?.category) {
      setScannerCategoryPrefill(options.category);
    } else if (nextRoute !== 'scanners') {
      setScannerCategoryPrefill(undefined);
    }
    if (options?.riskPrefill) {
      setRiskPrefill(options.riskPrefill);
    }
    if (options?.journalPrefill) {
      setJournalPrefill(options.journalPrefill);
    }
    setRoute(nextRoute);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#090D16] flex items-center justify-center text-sm text-slate-400">
        Initializing NEXORA SCAN...
      </div>
    );
  }

  if (!user) {
    return <AuthScreen />;
  }

  const activeQuality = pulse?.dataQuality ?? providerStatus?.activeQuality ?? 'DELAYED';

  if (route === 'chart') {
    return (
      <ChartScreenPage
        symbol={selectedSymbol}
        stocks={stocks}
        timeframe={chartTimeframe}
        scannerOverlay={chartOverlay}
        dataQuality={activeQuality}
        onChangeTimeframe={setChartTimeframe}
        onBack={() => setRoute(previousRoute === 'chart' ? 'scanners' : previousRoute)}
        onOpenResearch={(sym) => handleNavigate('research', { symbol: sym })}
        onOpenRisk={(prefill) => handleNavigate('risk', { riskPrefill: prefill })}
      />
    );
  }

  return (
    <AppShell
      activeRoute={route}
      stocks={stocks}
      dataQuality={activeQuality}
      refreshing={refreshing}
      onRefreshMarket={() => void handleRefreshMarket()}
      onNavigate={handleNavigate}
    >
      {marketError && (
        <div className="mb-5 p-4 rounded-xl bg-red-500/10 border border-red-500/30 flex items-center justify-between gap-3 text-xs text-red-200">
          <span>{marketError}</span>
          <button
            type="button"
            onClick={() => void loadMarketData()}
            className="px-3 py-1.5 rounded-lg bg-red-500/20 hover:bg-red-500/30 font-semibold cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {pulse?.staleWarning && (
        <div className="mb-5 p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center gap-2.5 text-xs text-amber-200">
          <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
          <span>{pulse.staleWarning}</span>
        </div>
      )}

      {(marketLoading || dataLoading) && stocks.length === 0 ? (
        <div className="space-y-4">
          <div className="h-28 rounded-2xl bg-[#111827] border border-slate-800 animate-pulse" />
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="h-56 rounded-2xl bg-[#111827] border border-slate-800 animate-pulse" />
            <div className="h-56 rounded-2xl bg-[#111827] border border-slate-800 animate-pulse" />
          </div>
        </div>
      ) : (
        <>
          {route === 'dashboard' && (
            <DashboardPage
              pulse={pulse}
              sectors={sectors}
              stocks={stocks}
              scannerMatches={scannerMatches}
              hourlyData={hourlyData}
              onNavigate={handleNavigate}
            />
          )}

          {route === 'sectorDetail' && (
            <SectorDetailPage
              sectors={sectors}
              selectedSectorId={selectedSectorId}
              onSelectSectorId={setSelectedSectorId}
              onNavigate={handleNavigate}
            />
          )}

          {route === 'scanners' && (
            <ScannersPage
              matches={scannerMatches}
              categories={scannerCategories}
              setups={setupDefinitions}
              dataQuality={activeQuality}
              initialCategory={scannerCategoryPrefill}
              onNavigate={handleNavigate}
            />
          )}

          {route === 'hourly' && (
            <HourlyBreakoutPage
              data={hourlyData}
              loading={marketLoading}
              onNavigate={handleNavigate}
            />
          )}

          {route === 'research' && (
            <ResearchPage
              stocks={stocks}
              sectors={sectors}
              scannerMatches={scannerMatches}
              selectedSymbol={selectedSymbol}
              onSelectSymbol={setSelectedSymbol}
              onNavigate={handleNavigate}
            />
          )}

          {route === 'watchlist' && (
            <WatchlistPage stocks={stocks} onNavigate={handleNavigate} />
          )}

          {(route === 'journal' || route === 'risk' || route === 'architecture') && (
            <JournalAndRiskPage
              initialTab={route}
              stocks={stocks}
              providerStatus={providerStatus}
              riskPrefill={riskPrefill}
              journalPrefill={journalPrefill}
            />
          )}

          {route === 'backtest' && <BacktestPage setups={setupDefinitions} />}
        </>
      )}
    </AppShell>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <PlatformContent />
      </AuthProvider>
    </ErrorBoundary>
  );
}
