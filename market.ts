export type DataQuality = 'LIVE' | 'DELAYED' | 'HISTORICAL' | 'DEMO' | 'DISCONNECTED';

export type TrendDirection = 'UPTREND' | 'DOWNTREND' | 'SIDEWAYS';

export type SetupId =
  | 'vcp_pattern'
  | 'cup_and_handle'
  | 'rocket_base'
  | 'pole_and_flag'
  | 'double_breakout'
  | 'dma_pullback'
  | 'darvas_box'
  | 'nr7_inside_bar'
  | 'pdh_breakout'
  | 'volume_breakout'
  | 'bullish_consolidation'
  | 'hourly_sideways_breakout';

export type ScannerCategory =
  | 'all'
  | 'breakout'
  | 'volume'
  | 'price_action'
  | 'trend'
  | 'consolidation'
  | 'hourly_setup';

export type BreakoutRetestStatus =
  | 'Candidate'
  | 'Approaching breakout'
  | 'Breakout confirmed'
  | 'Retest candidate'
  | 'Retest confirmed'
  | 'Failed setup';

export interface SetupDefinition {
  id: SetupId;
  name: string;
  shortName: string;
  category: Exclude<ScannerCategory, 'all'>;
  timeframe: string;
  description: string;
  rulesSummary: string[];
  idealHoldDays: string;
}

export interface CandlePoint {
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  dma20?: number;
  dma50?: number;
  dma200?: number;
}

export interface QuarterlyResult {
  quarter: string;
  salesCr: number;
  operatingProfitCr: number;
  opmPct: number;
  netProfitCr: number;
}

export interface StockFundamentals {
  pe: number;
  pb: number;
  roe: number;
  roce: number;
  debtToEquity: number;
  eps: number;
  divYield: number;
  revenueGrowthYoY: number;
  profitGrowthYoY: number;
  salesCagr3Y: number;
  profitCagr3Y: number;
}

export interface ShareholdingPattern {
  promoter: number;
  fii: number;
  dii: number;
  public: number;
}

export interface MarketIndexQuote {
  id: string;
  symbol: string;
  name: string;
  shortName: string;
  currentValue: number;
  changePoints: number;
  changePct: number;
  prevClose: number;
  intradaySeries: { time: string; price: number }[];
  trend: TrendDirection;
  marketStatus: 'OPEN' | 'CLOSED';
  lastUpdated: string;
  dataQuality: DataQuality;
  sourceLabel: string;
}

export interface MarketPulseResponse {
  indices: MarketIndexQuote[];
  marketCondition: {
    regime: 'BULLISH' | 'NEUTRAL_CHOPPY' | 'CAUTIOUS_BEARISH';
    niftyVs20DmaPct: number;
    niftyVs50DmaPct: number;
    vixLevel: number;
    advances: number;
    declines: number;
    unchanged: number;
    summary: string;
  };
  dataQuality: DataQuality;
  lastUpdated: string;
  staleWarning: string | null;
}

export type SectorClassification = 'OFFICIAL_INDEX' | 'INDUSTRY' | 'THEMATIC_BASKET';
export type SectorRotationQuadrant = 'LEADING' | 'IMPROVING' | 'WEAKENING' | 'LAGGING';
export type SectorColorTone = 'GREEN' | 'RED' | 'NEUTRAL' | 'GRAY';

export interface SectorSummary {
  id: string;
  name: string;
  classification: SectorClassification;
  officialIndexSymbol?: string;
  criteria?: string;
  description: string;
  dailyChangePct: number | null;
  relativeStrengthVsNifty: number | null;
  rsMomentum: number | null;
  volumeActivityRatio: number | null;
  advancingCount: number;
  decliningCount: number;
  totalConstituents: number;
  loadedConstituents: number;
  trend: TrendDirection | 'UNAVAILABLE';
  strengthRank: number;
  quadrant: SectorRotationQuadrant;
  colorTone: SectorColorTone;
  dataQuality: DataQuality;
  lastUpdated: string;
  constituentSymbols: string[];
}

export interface SectorStockRow {
  symbol: string;
  name: string;
  price: number | null;
  changePct: number | null;
  volume: number | null;
  avgVolume20d: number | null;
  relVolume: number | null;
  relativeStrength: number | null;
  dailyTrend: TrendDirection | 'UNAVAILABLE';
  weeklyTrend: TrendDirection | 'UNAVAILABLE';
  high52w: number | null;
  low52w: number | null;
  near52wHigh: boolean;
  scannerMatches: string[];
  setupScore: number;
  hasVcp: boolean;
  hasBreakout: boolean;
  hasRetest: boolean;
  hasVolumeBreakout: boolean;
  dataQuality: DataQuality;
}

export interface SectorDetailResponse {
  sector: SectorSummary;
  sectorChart: { date: string; sectorValue: number; niftyValue: number }[];
  stocks: SectorStockRow[];
  strongestStocks: SectorStockRow[];
  weakestStocks: SectorStockRow[];
  volumeExpansionStocks: SectorStockRow[];
  breakoutCandidates: SectorStockRow[];
  vcpCandidates: SectorStockRow[];
  scannerMatches: ScannerMatch[];
  fiiDiiNote: string;
}

export interface StockRecord {
  symbol: string;
  name: string;
  exchange: 'NSE';
  sector: string;
  industry: string;
  themes: string[];
  marketCapCr: number;
  ltp: number;
  prevClose: number;
  changePct: number;
  high52w: number;
  low52w: number;
  volume: number;
  avgVolume20d: number;
  relVolume: number;
  relativeStrengthVsNifty: number;
  dailyTrend: TrendDirection;
  weeklyTrend: TrendDirection;
  dma20: number;
  dma50: number;
  dma200: number;
  rsi14: number;
  overview: string;
  fundamentals: StockFundamentals | null;
  quarterlyResults: QuarterlyResult[];
  shareholding: ShareholdingPattern | null;
  supportLevels: [number, number];
  resistanceLevels: [number, number];
  catalysts: string[];
  risks: string[];
  swingOutlook: string;
  dailyCandles: CandlePoint[];
  weeklyCandles: CandlePoint[];
  hourlyCandles: CandlePoint[];
  intradayCandles: CandlePoint[];
  dataQuality: DataQuality;
  lastUpdated: string;
}

export interface VcpEvaluation {
  priorUptrendPct: number;
  contractionsPct: number[];
  volumeDryUpRatio: number;
  pivotLevel: number;
  breakoutConfirmed: boolean;
}

export interface ScannerMatch {
  id: string;
  symbol: string;
  stockName: string;
  sector: string;
  setupId: SetupId;
  setupName: string;
  category: Exclude<ScannerCategory, 'all'>;
  timeframe: string;
  ltp: number;
  changePct: number;
  setupScore: number;
  dailyTrend: TrendDirection;
  weeklyTrend: TrendDirection;
  relativeStrength: number;
  volumeRatio: number;
  breakoutLevel: number;
  breakoutStatus: BreakoutRetestStatus;
  entryLow: number;
  entryHigh: number;
  entryZone: string;
  stopLoss: number;
  target: number;
  riskRewardRatio: number;
  matchReason: string;
  conditionsMet: string[];
  vcpDetails?: VcpEvaluation;
  candles: CandlePoint[];
  dataQuality: DataQuality;
  lastUpdated: string;
}

export type HourlySetupStatus =
  | 'CONSOLIDATING_CLOSE'
  | 'WATCHING_GAP_UP'
  | 'BREAKOUT_TRIGGER_DEMO';

export interface HourlyBreakoutCandidate {
  symbol: string;
  stockName: string;
  sector: string;
  ltp: number;
  prevDayBullishPct: number;
  prevDayVolumeRatio: number;
  hourlyConsolidationBars: number;
  hourlyRangePct: number;
  closeNearHighPct: number;
  gapUpWatchLevel: number;
  stopLoss: number;
  target: number;
  riskRewardRatio: number;
  status: HourlySetupStatus;
  breakoutConfirmed: false;
  confirmationRuleNote: string;
  matchSummary: string;
  hourlyCandles: CandlePoint[];
  dailyCandles: CandlePoint[];
  dataQuality: DataQuality;
  lastUpdated: string;
}

export interface HourlyHistoricalExample {
  id: number;
  tradeDate: string;
  symbol: string;
  sector: string;
  prevDayGainPct: number;
  hourlyTightnessPct: number;
  closePositionPct: number;
  nextDayGapPct: number;
  breakoutTriggered: boolean;
  holdDays: number;
  outcomePct: number;
  result: 'WIN' | 'LOSS' | 'NO_TRIGGER';
  notes: string;
}

export interface HourlyScannerResponse {
  dataQuality: DataQuality;
  disclaimer: string;
  candidates: HourlyBreakoutCandidate[];
  historicalExamples: HourlyHistoricalExample[];
  backtestSummary: {
    totalExamples: number;
    totalDaysCovered: number;
    triggeredCount: number;
    wins: number;
    losses: number;
    noTriggerCount: number;
    winRateOnTriggeredPct: number;
    avgWinPct: number;
    avgLossPct: number;
    expectancyPct: number;
  };
}

export interface BacktestRequest {
  strategyId: SetupId;
  startDate: string;
  endDate: string;
  entryCondition: 'NEXT_OPEN_ON_SIGNAL' | 'BREAKOUT_TRIGGER';
  stopLossPct: number;
  targetPct: number;
  capital: number;
  positionSizePct: number;
  slippagePct: number;
  brokeragePct: number;
}

export interface BacktestTrade {
  symbol: string;
  entryDate: string;
  exitDate: string;
  entryPrice: number;
  exitPrice: number;
  qty: number;
  grossPnl: number;
  chargesAndSlippage: number;
  netPnl: number;
  returnPct: number;
  rMultiple: number;
  exitReason: 'TARGET' | 'STOP_LOSS' | 'TIME_EXIT';
}

export interface BacktestResponse {
  strategyName: string;
  dataQuality: DataQuality;
  universeTested: number;
  dateRange: { start: string; end: string };
  summary: {
    totalTrades: number;
    wins: number;
    losses: number;
    winRatePct: number;
    netReturnRs: number;
    netReturnPct: number;
    profitFactor: number;
    maxDrawdownPct: number;
    averageR: number;
  };
  equityCurve: { date: string; equity: number }[];
  trades: BacktestTrade[];
  limitations: string[];
}

export interface InstrumentRecord {
  symbol: string;
  tradingSymbol: string;
  name: string;
  exchange: 'NSE' | 'BSE';
  instrumentType: 'EQ' | 'INDEX';
  smartApiToken: string | null;
  lotSize: number;
  tickSize: number;
  sector: string;
  yahooSymbol: string;
}

export interface ServerLogEntry {
  id: string;
  timestamp: string;
  level: 'INFO' | 'WARN' | 'ERROR';
  scope: string;
  message: string;
}

export interface MarketProviderStatus {
  activeProvider:
    | 'ZERODHA_KITE'
    | 'ANGEL_ONE_SMARTAPI'
    | 'YAHOO_DELAYED_PUBLIC'
    | 'DEMO_FALLBACK'
    | 'DISCONNECTED';
  activeQuality: DataQuality;
  demoModeEnabled: boolean;
  kiteConfigured: boolean;
  smartApiConfigured: boolean;
  smartApiSessionState: 'DISCONNECTED' | 'CONFIGURED_READY' | 'AUTHENTICATED';
  liveOrderExecutionEnabled: boolean;
  feedModeLabel: string;
  instrumentCount: number;
  cacheEntries: number;
  staleCount: number;
  recentErrorsCount: number;
  lastRefreshTime: string;
  setupInstructions: {
    provider: string;
    envVars: string[];
    notes: string;
  }[];
}
