import { useMemo, useState } from 'react';
import {
  Activity,
  Bookmark,
  BookOpen,
  Calculator,
  Clock,
  Cpu,
  FileSearch,
  History,
  LayoutDashboard,
  Layers,
  LogOut,
  Radar,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import type { AppRoute } from '../pages/DashboardPage';
import type { DataQuality, StockRecord } from '../types/market';
import { formatDataQualityLabel, formatINR, formatPriceINR } from '../utils/formatters';

interface AppShellProps {
  activeRoute: AppRoute;
  stocks: StockRecord[];
  dataQuality: DataQuality;
  refreshing: boolean;
  onRefreshMarket: () => void;
  onNavigate: (route: AppRoute, options?: { symbol?: string; sectorId?: string }) => void;
  children: React.ReactNode;
}

const DESKTOP_NAV: { id: AppRoute; label: string; icon: typeof LayoutDashboard }[] = [
  { id: 'dashboard', label: 'Market Pulse & Heatmap', icon: LayoutDashboard },
  { id: 'sectorDetail', label: 'Sector Explorer', icon: Layers },
  { id: 'scanners', label: '12 Swing Scanners', icon: Radar },
  { id: 'hourly', label: 'Hourly Breakout Lab', icon: Clock },
  { id: 'research', label: 'Stock Detail', icon: FileSearch },
  { id: 'watchlist', label: 'Watchlist & Alerts', icon: Bookmark },
  { id: 'journal', label: 'Journal & Analytics', icon: BookOpen },
  { id: 'risk', label: 'Risk Calculator', icon: Calculator },
  { id: 'backtest', label: 'Backtesting Lab', icon: History },
  { id: 'architecture', label: 'Account & Market Feeds', icon: Cpu },
];

const MOBILE_TABS: { id: AppRoute; label: string; icon: typeof LayoutDashboard }[] = [
  { id: 'dashboard', label: 'Market', icon: LayoutDashboard },
  { id: 'scanners', label: 'Scanners', icon: Radar },
  { id: 'sectorDetail', label: 'Sectors', icon: Layers },
  { id: 'research', label: 'Stock', icon: FileSearch },
  { id: 'journal', label: 'Journal', icon: BookOpen },
];

export function AppShell({
  activeRoute,
  stocks,
  dataQuality,
  refreshing,
  onRefreshMarket,
  onNavigate,
  children,
}: AppShellProps) {
  const { profile, watchlist, alerts, logout } = useAuth();
  const [searchTerm, setSearchTerm] = useState('');
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);

  const searchMatches = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return [];
    return stocks
      .filter(
        (s) =>
          s.symbol.toLowerCase().includes(q) ||
          s.name.toLowerCase().includes(q) ||
          s.sector.toLowerCase().includes(q) ||
          s.industry.toLowerCase().includes(q)
      )
      .slice(0, 7);
  }, [stocks, searchTerm]);

  const directSymbolQuery = searchTerm.trim().toUpperCase().replace(/[^A-Z0-9_&-]/g, '');

  function selectStock(symbol: string) {
    setSearchTerm('');
    setMobileSearchOpen(false);
    onNavigate('chart', { symbol });
  }

  return (
    <div className="min-h-screen bg-[#090D16] text-slate-100 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-[#0D1320] border-r border-slate-800/80 z-30">
        <div className="h-16 px-6 flex items-center justify-between border-b border-slate-800/80">
          <button
            type="button"
            onClick={() => onNavigate('dashboard')}
            className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0 cursor-pointer"
          >
            NEXORA SCAN
          </button>
          <span className="text-[10px] font-mono-num text-sky-400">NSE</span>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {DESKTOP_NAV.map((item) => {
            const Icon = item.icon;
            const active = activeRoute === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`w-full min-h-[40px] px-3 py-2 rounded-xl text-sm font-medium flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                  active
                    ? 'bg-sky-500/15 text-sky-300 border border-sky-500/25'
                    : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/50 border border-transparent'
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.id === 'watchlist' && (watchlist.length > 0 || alerts.length > 0) && (
                  <span className="font-mono-num text-xs text-slate-400">
                    {watchlist.length}/{alerts.length}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-800/80 space-y-3">
          <div className="text-xs space-y-0.5">
            <p className="font-semibold text-white truncate">{profile?.displayName || 'Trader'}</p>
            <p className="text-slate-500 truncate">{profile?.email}</p>
            <p className="text-sky-400 font-mono-num">
              Target:{' '}
              {profile && profile.dailyProfitTarget > 0
                ? formatINR(profile.dailyProfitTarget)
                : 'Not set'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void logout()}
            className="w-full min-h-[38px] px-3 py-1.5 rounded-lg bg-[#090D16] hover:bg-slate-800 border border-slate-800 text-xs font-medium text-slate-300 flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Log Out</span>
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="sticky top-0 z-20 h-[52px] lg:h-16 bg-[#090D16]/90 backdrop-blur-md border-b border-slate-800/80 px-4 lg:px-8 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 lg:hidden">
            <button
              type="button"
              onClick={() => onNavigate('dashboard')}
              className="font-display text-base font-bold tracking-tight text-white whitespace-nowrap shrink-0 cursor-pointer"
            >
              NEXORA SCAN
            </button>
          </div>

          {/* Desktop Stock Search (Supports any NSE ticker) */}
          <div className="hidden lg:block relative w-full max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && directSymbolQuery) {
                  selectStock(searchMatches[0]?.symbol || directSymbolQuery);
                }
              }}
              placeholder="Search any NSE stock (e.g. HAL, TRENT, WABAG, NETWEB)..."
              className="w-full min-h-[40px] pl-10 pr-4 py-1.5 rounded-xl bg-[#111827] border border-slate-800 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-500"
            />
            {searchTerm.trim().length > 0 && (
              <div className="absolute left-0 right-0 mt-1.5 bg-[#111827] border border-slate-700 rounded-xl shadow-2xl divide-y divide-slate-800 overflow-hidden z-40">
                {searchMatches.map((s) => (
                  <button
                    key={s.symbol}
                    type="button"
                    onClick={() => selectStock(s.symbol)}
                    className="w-full px-4 py-2.5 text-left hover:bg-slate-800 flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <span className="text-sm font-semibold text-white">{s.symbol}</span>
                      <span className="text-xs text-slate-400 ml-2 truncate">{s.name}</span>
                    </div>
                    <span className="font-mono-num text-xs text-slate-300 shrink-0">
                      {formatPriceINR(s.ltp)}
                    </span>
                  </button>
                ))}
                {directSymbolQuery && !searchMatches.some((m) => m.symbol === directSymbolQuery) && (
                  <button
                    type="button"
                    onClick={() => selectStock(directSymbolQuery)}
                    className="w-full px-4 py-2.5 text-left hover:bg-slate-800 flex items-center justify-between text-xs text-sky-300 cursor-pointer"
                  >
                    <span>Open &ldquo;{directSymbolQuery}.NS&rdquo; Full Chart</span>
                    <span className="font-semibold">Chart →</span>
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Right Header Controls */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setMobileSearchOpen((prev) => !prev)}
              aria-label="Search NSE stocks"
              className="lg:hidden min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg bg-[#111827] border border-slate-800 text-slate-300 cursor-pointer"
            >
              {mobileSearchOpen ? <X className="w-4 h-4" /> : <Search className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={onRefreshMarket}
              disabled={refreshing}
              title="Refresh market prices and sector heatmap"
              className="min-h-[38px] px-2.5 sm:px-3 py-1.5 rounded-lg bg-[#111827] hover:bg-slate-800 border border-slate-800 text-xs text-slate-200 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-sky-400 ${refreshing ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">{refreshing ? 'Refreshing...' : 'Refresh'}</span>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('watchlist')}
              aria-label="Open Watchlist & Alerts"
              className={`lg:hidden min-h-[40px] px-2.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1 cursor-pointer ${
                activeRoute === 'watchlist'
                  ? 'bg-sky-500/20 border-sky-500/40 text-sky-300'
                  : 'bg-[#111827] border-slate-800 text-slate-300'
              }`}
            >
              <Bookmark className="w-3.5 h-3.5" />
              <span className="font-mono-num">{watchlist.length}</span>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('architecture')}
              className="hidden sm:inline-flex min-h-[38px] px-3 py-1.5 rounded-lg bg-[#111827] hover:bg-slate-800 border border-slate-800 text-xs text-slate-300 items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <Activity
                className={`w-3.5 h-3.5 ${
                  dataQuality === 'LIVE'
                    ? 'text-emerald-400'
                    : dataQuality === 'DELAYED'
                      ? 'text-sky-400'
                      : 'text-amber-400'
                }`}
              />
              <span>{formatDataQualityLabel(dataQuality)}</span>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('backtest')}
              aria-label="Backtesting Lab"
              className={`lg:hidden min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border cursor-pointer ${
                activeRoute === 'backtest'
                  ? 'bg-sky-500/20 border-sky-500/40 text-sky-300'
                  : 'bg-[#111827] border-slate-800 text-slate-300'
              }`}
            >
              <History className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => void logout()}
              aria-label="Log Out"
              className="lg:hidden min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg bg-[#111827] border border-slate-800 text-slate-300 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Mobile Expandable Search Panel */}
        {mobileSearchOpen && (
          <div className="lg:hidden px-4 py-3 bg-[#111827] border-b border-slate-800 space-y-2 z-20">
            <input
              type="text"
              autoFocus
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && directSymbolQuery) {
                  selectStock(searchMatches[0]?.symbol || directSymbolQuery);
                }
              }}
              placeholder="Search NSE symbol or company..."
              className="w-full min-h-[42px] px-3 py-2 rounded-lg bg-[#090D16] border border-slate-700 text-sm text-white"
            />
            {searchTerm.trim().length > 0 && (
              <div className="divide-y divide-slate-800 border border-slate-800 rounded-lg overflow-hidden">
                {searchMatches.map((s) => (
                  <button
                    key={s.symbol}
                    type="button"
                    onClick={() => selectStock(s.symbol)}
                    className="w-full px-3 py-2.5 text-left flex items-center justify-between text-xs bg-[#090D16] hover:bg-slate-800 cursor-pointer"
                  >
                    <span className="font-semibold text-white">
                      {s.symbol} <span className="font-normal text-slate-400">· {s.name}</span>
                    </span>
                    <span className="font-mono-num text-slate-300">{formatPriceINR(s.ltp)}</span>
                  </button>
                ))}
                {directSymbolQuery && !searchMatches.some((m) => m.symbol === directSymbolQuery) && (
                  <button
                    type="button"
                    onClick={() => selectStock(directSymbolQuery)}
                    className="w-full px-3 py-2.5 text-left flex items-center justify-between text-xs bg-[#090D16] text-sky-300 cursor-pointer"
                  >
                    <span>Open {directSymbolQuery}.NS Full Chart</span>
                    <span>→</span>
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 pb-24 lg:pb-10">
          {children}
        </main>
      </div>

      {/* Mobile Fixed Bottom Navigation Bar */}
      <nav
        aria-label="Mobile Navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#0D1320]/95 backdrop-blur-md border-t border-slate-800 pb-safe"
      >
        <div className="grid grid-cols-5 h-[58px] items-center">
          {MOBILE_TABS.map((tab) => {
            const Icon = tab.icon;
            const active =
              activeRoute === tab.id ||
              (tab.id === 'scanners' && activeRoute === 'hourly') ||
              (tab.id === 'journal' && (activeRoute === 'risk' || activeRoute === 'architecture'));
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onNavigate(tab.id)}
                className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors cursor-pointer ${
                  active ? 'text-sky-400' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
