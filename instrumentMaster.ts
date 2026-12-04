import type { InstrumentRecord } from '../types/market.ts';
import { logServerEvent } from './errorLogger.ts';
import { NSE_STOCK_UNIVERSE } from './sectorDirectory.ts';

// Official NSE/BSE Index instrument registry for Market Pulse & SmartAPI readiness
const INDEX_INSTRUMENTS: InstrumentRecord[] = [
  {
    symbol: '^NSEI',
    tradingSymbol: 'Nifty 50',
    name: 'NIFTY 50 Index',
    exchange: 'NSE',
    instrumentType: 'INDEX',
    smartApiToken: '99926000',
    lotSize: 1,
    tickSize: 0.05,
    sector: 'Broad Market Index',
    yahooSymbol: '^NSEI',
  },
  {
    symbol: '^NSEBANK',
    tradingSymbol: 'Nifty Bank',
    name: 'BANK NIFTY Index',
    exchange: 'NSE',
    instrumentType: 'INDEX',
    smartApiToken: '99926009',
    lotSize: 1,
    tickSize: 0.05,
    sector: 'Banking Index',
    yahooSymbol: '^NSEBANK',
  },
  {
    symbol: 'NIFTY_FIN_SERVICE.NS',
    tradingSymbol: 'Nifty Fin Service',
    name: 'NIFTY FINANCIAL SERVICES Index',
    exchange: 'NSE',
    instrumentType: 'INDEX',
    smartApiToken: '99926037',
    lotSize: 1,
    tickSize: 0.05,
    sector: 'Financial Services Index',
    yahooSymbol: 'NIFTY_FIN_SERVICE.NS',
  },
  {
    symbol: '^BSESN',
    tradingSymbol: 'SENSEX',
    name: 'BSE SENSEX Index',
    exchange: 'BSE',
    instrumentType: 'INDEX',
    smartApiToken: '99919000',
    lotSize: 1,
    tickSize: 0.05,
    sector: 'Broad Market Index',
    yahooSymbol: '^BSESN',
  },
  {
    symbol: 'NIFTY_MIDCAP_100.NS',
    tradingSymbol: 'NIFTY MIDCAP 100',
    name: 'NIFTY MIDCAP 100 Index',
    exchange: 'NSE',
    instrumentType: 'INDEX',
    smartApiToken: '99926011',
    lotSize: 1,
    tickSize: 0.05,
    sector: 'Midcap Index',
    yahooSymbol: 'NIFTY_MIDCAP_100.NS',
  },
  {
    symbol: '^CNXSC',
    tradingSymbol: 'NIFTY SMLCAP 100',
    name: 'NIFTY SMALLCAP 100 Index',
    exchange: 'NSE',
    instrumentType: 'INDEX',
    smartApiToken: '99926012',
    lotSize: 1,
    tickSize: 0.05,
    sector: 'Smallcap Index',
    yahooSymbol: '^CNXSC',
  },
  {
    symbol: '^INDIAVIX',
    tradingSymbol: 'INDIA VIX',
    name: 'India Volatility Index',
    exchange: 'NSE',
    instrumentType: 'INDEX',
    smartApiToken: '99926017',
    lotSize: 1,
    tickSize: 0.01,
    sector: 'Volatility Index',
    yahooSymbol: '^INDIAVIX',
  },
];

const instrumentMap = new Map<string, InstrumentRecord>();

function initializeInstrumentMaster(): void {
  if (instrumentMap.size > 0) return;

  for (const idx of INDEX_INSTRUMENTS) {
    instrumentMap.set(idx.symbol.toUpperCase(), idx);
  }

  for (const stock of NSE_STOCK_UNIVERSE) {
    const sym = stock.symbol.toUpperCase();
    instrumentMap.set(sym, {
      symbol: sym,
      tradingSymbol: `${sym}-EQ`,
      name: stock.name,
      exchange: 'NSE',
      instrumentType: 'EQ',
      smartApiToken: null, // Populated dynamically when SmartAPI ScripMaster sync runs
      lotSize: 1,
      tickSize: 0.05,
      sector: stock.sector,
      yahooSymbol: `${sym}.NS`,
    });
  }
}

initializeInstrumentMaster();

let scripMasterSyncedAt: string | null = null;

/**
 * Optionally enriches NSE EQ tokens from Angel One's public OpenAPI ScripMaster JSON
 * when SMARTAPI_LOAD_SCRIP_MASTER=true is configured on the server.
 */
export async function syncSmartApiScripMaster(): Promise<{
  synced: boolean;
  matchedTokens: number;
  error?: string;
}> {
  if (process.env.SMARTAPI_LOAD_SCRIP_MASTER !== 'true') {
    return { synced: false, matchedTokens: 0 };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const resp = await fetch(
      'https://margincalculator.angelbroking.com/OpenAPI_File/files/OpenAPIScripMaster.json',
      { signal: controller.signal }
    );
    clearTimeout(timer);
    if (!resp.ok) {
      throw new Error(`HTTP ${resp.status} loading SmartAPI ScripMaster`);
    }

    const rows = (await resp.json()) as Array<{
      token?: string;
      symbol?: string;
      name?: string;
      exch_seg?: string;
      lotsize?: string;
      tick_size?: string;
    }>;

    let matched = 0;
    for (const row of rows) {
      if (row.exch_seg !== 'NSE' || !row.symbol || !row.symbol.endsWith('-EQ') || !row.token) {
        continue;
      }
      const baseSymbol = row.symbol.slice(0, -3).toUpperCase();
      const existing = instrumentMap.get(baseSymbol);
      if (existing) {
        existing.smartApiToken = String(row.token);
        existing.lotSize = Number(row.lotsize) || 1;
        existing.tickSize = Number(row.tick_size) > 0 ? Number(row.tick_size) / 100 : 0.05;
        matched++;
      }
    }

    scripMasterSyncedAt = new Date().toISOString();
    logServerEvent('INFO', 'instrumentMaster', `Synced ${matched} SmartAPI NSE-EQ tokens.`);
    return { synced: true, matchedTokens: matched };
  } catch (err) {
    clearTimeout(timer);
    const msg = err instanceof Error ? err.message : String(err);
    logServerEvent('WARN', 'instrumentMaster', `ScripMaster sync skipped: ${msg}`);
    return { synced: false, matchedTokens: 0, error: msg };
  }
}

export function getAllInstruments(): InstrumentRecord[] {
  initializeInstrumentMaster();
  return Array.from(instrumentMap.values());
}

export function getInstrumentBySymbol(symbol: string): InstrumentRecord | null {
  initializeInstrumentMaster();
  const clean = symbol.trim().toUpperCase().replace(/-EQ$/, '');
  return instrumentMap.get(clean) ?? null;
}

export function searchInstruments(
  query: string,
  exchange?: 'NSE' | 'BSE'
): InstrumentRecord[] {
  initializeInstrumentMaster();
  const q = query.trim().toLowerCase();
  const list = Array.from(instrumentMap.values());
  return list.filter((item) => {
    if (exchange && item.exchange !== exchange) return false;
    if (!q) return true;
    return (
      item.symbol.toLowerCase().includes(q) ||
      item.tradingSymbol.toLowerCase().includes(q) ||
      item.name.toLowerCase().includes(q) ||
      item.sector.toLowerCase().includes(q)
    );
  });
}

export function getInstrumentMasterStats(): {
  totalInstruments: number;
  equityCount: number;
  indexCount: number;
  smartApiTokenCount: number;
  scripMasterSyncedAt: string | null;
} {
  initializeInstrumentMaster();
  const all = Array.from(instrumentMap.values());
  return {
    totalInstruments: all.length,
    equityCount: all.filter((i) => i.instrumentType === 'EQ').length,
    indexCount: all.filter((i) => i.instrumentType === 'INDEX').length,
    smartApiTokenCount: all.filter((i) => Boolean(i.smartApiToken)).length,
    scripMasterSyncedAt,
  };
}
