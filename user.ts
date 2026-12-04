export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  dailyProfitTarget: number;
  defaultCapital: number;
  defaultRiskPercent: number;
  preferredTimeframe: 'All' | 'Daily' | '1H';
  preferredMinRR: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface WatchlistItem {
  id: string;
  uid: string;
  symbol: string;
  companyName: string;
  setupName: string;
  timeframe: string;
  entryZone: string;
  stopLoss: number;
  target: number;
  notes: string;
  dateAdded: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type TradeStatus = 'OPEN' | 'PARTIAL' | 'CLOSED';
export type MarginType = 'CASH' | 'MTF';

export interface JournalEntry {
  id: string;
  uid: string;
  symbol: string;
  stockName: string;
  setupName: string;
  sector?: string;
  tradeDate: string;
  status: TradeStatus;
  marginType?: MarginType;
  entryPrice: number;
  exitPrice: number;
  quantity: number;
  stopLoss: number;
  target: number;
  partialExitQty: number;
  partialExitPrice: number;
  charges: number;
  grossPnl: number;
  netPnl: number;
  rMultiple?: number;
  beforeCapital: number;
  afterCapital: number;
  tradeReason: string;
  mistakesLessons: string;
  screenshotUrl?: string;
  mistakeTags?: string[];
  planCompliant?: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ScannerSetting {
  uid: string;
  activeCategory: string;
  minRiskReward: number;
  preferredSetups: string[];
  updatedAt?: unknown;
}

export type AlertType = 'PRICE_ABOVE' | 'PRICE_BELOW' | 'VOLUME_SPIKE' | 'BREAKOUT_LEVEL';

export interface PriceAlert {
  id: string;
  uid: string;
  symbol: string;
  stockName: string;
  alertType: AlertType;
  threshold: number;
  notes: string;
  active: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}
