import type {
  ScannerMatch,
  SectorColorTone,
  SectorDetailResponse,
  SectorRotationQuadrant,
  SectorStockRow,
  SectorSummary,
  StockRecord,
  TrendDirection,
} from '../types/market.ts';
import { computeSma, getYahooChartCached } from './liveMarketClient.ts';
import { getNiftyBenchmarkDaily } from './marketDataProvider.ts';
import { SECTOR_DIRECTORY, type SectorDefinition } from './sectorDirectory.ts';

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function classifyQuadrant(
  rs: number | null,
  rsMom: number | null
): SectorRotationQuadrant {
  const r = rs ?? 0;
  const m = rsMom ?? 0;
  if (r >= 0 && m >= 0) return 'LEADING';
  if (r < 0 && m >= 0) return 'IMPROVING';
  if (r >= 0 && m < 0) return 'WEAKENING';
  return 'LAGGING';
}

function classifyColorTone(dailyChangePct: number | null): SectorColorTone {
  if (dailyChangePct === null) return 'GRAY';
  if (dailyChangePct > 0.15) return 'GREEN';
  if (dailyChangePct < -0.15) return 'RED';
  return 'NEUTRAL';
}

function computeReturnPct(closes: number[], barsAgo: number): number {
  if (closes.length < 2) return 0;
  const idx = Math.max(0, closes.length - 1 - barsAgo);
  const start = closes[idx];
  const end = closes[closes.length - 1];
  if (start <= 0) return 0;
  return ((end - start) / start) * 100;
}

function buildStockRow(
  stock: StockRecord,
  stockMatches: ScannerMatch[]
): SectorStockRow {
  const near52wHigh =
    stock.high52w > 0 && stock.ltp >= stock.high52w * 0.92;
  const topScore = stockMatches.length
    ? Math.max(...stockMatches.map((m) => m.setupScore))
    : Math.max(
        20,
        Math.min(
          75,
          Math.round(
            45 +
              (stock.dailyTrend === 'UPTREND' ? 12 : -5) +
              Math.max(-10, Math.min(15, stock.relativeStrengthVsNifty))
          )
        )
      );

  const hasVcp = stockMatches.some((m) => m.setupId === 'vcp_pattern');
  const hasVolumeBreakout =
    stock.relVolume >= 1.65 ||
    stockMatches.some((m) => m.setupId === 'volume_breakout');
  const hasBreakout = stockMatches.some(
    (m) =>
      m.breakoutStatus === 'Breakout confirmed' ||
      m.breakoutStatus === 'Approaching breakout'
  );
  const hasRetest = stockMatches.some(
    (m) =>
      m.breakoutStatus === 'Retest candidate' ||
      m.breakoutStatus === 'Retest confirmed'
  );

  return {
    symbol: stock.symbol,
    name: stock.name,
    price: stock.ltp,
    changePct: stock.changePct,
    volume: stock.volume,
    avgVolume20d: stock.avgVolume20d,
    relVolume: stock.relVolume,
    relativeStrength: stock.relativeStrengthVsNifty,
    dailyTrend: stock.dailyTrend,
    weeklyTrend: stock.weeklyTrend,
    high52w: stock.high52w,
    low52w: stock.low52w,
    near52wHigh,
    scannerMatches: stockMatches.map((m) => m.setupName),
    setupScore: topScore,
    hasVcp,
    hasBreakout,
    hasRetest,
    hasVolumeBreakout,
    dataQuality: stock.dataQuality,
  };
}

export async function getSectorDirectory(
  stocks: StockRecord[],
  matches: ScannerMatch[]
): Promise<SectorSummary[]> {
  const stockBySymbol = new Map<string, StockRecord>();
  for (const s of stocks) {
    stockBySymbol.set(s.symbol, s);
  }

  const niftyDaily = await getNiftyBenchmarkDaily();
  const niftyRet20 = niftyDaily ? computeReturnPct(niftyDaily.closes, 20) : 0;
  const niftyRet5 = niftyDaily ? computeReturnPct(niftyDaily.closes, 5) : 0;

  // Fetch official NSE sectoral index charts in parallel where declared
  const officialDefs = SECTOR_DIRECTORY.filter((d) => Boolean(d.officialIndexSymbol));
  const officialCharts = await Promise.all(
    officialDefs.map((d) =>
      getYahooChartCached(d.officialIndexSymbol as string, '3mo', '1d', 'daily')
    )
  );
  const officialChartMap = new Map<string, typeof officialCharts[number]>();
  officialDefs.forEach((d, idx) => {
    officialChartMap.set(d.id, officialCharts[idx]);
  });

  const summaries: SectorSummary[] = SECTOR_DIRECTORY.map((def: SectorDefinition) => {
    const members = def.constituentSymbols
      .map((sym) => stockBySymbol.get(sym))
      .filter((s): s is StockRecord => Boolean(s));

    const advancingCount = members.filter((s) => s.changePct > 0.05).length;
    const decliningCount = members.filter((s) => s.changePct < -0.05).length;

    const officialChart = officialChartMap.get(def.id) ?? null;

    let dailyChangePct: number | null = null;
    let relativeStrengthVsNifty: number | null = null;
    let rsMomentum: number | null = null;
    let trend: TrendDirection | 'UNAVAILABLE' = 'UNAVAILABLE';
    let dataQuality = members[0]?.dataQuality ?? 'DEMO';
    let lastUpdated = members[0]?.lastUpdated ?? new Date().toISOString();

    if (officialChart && officialChart.closes.length >= 2) {
      const closes = officialChart.closes;
      const lastClose = officialChart.regularMarketPrice || closes[closes.length - 1];
      const prevClose = closes[closes.length - 2];
      dailyChangePct =
        prevClose > 0 ? round2(((lastClose - prevClose) / prevClose) * 100) : 0;
      const ret20 = computeReturnPct(closes, 20);
      const ret5 = computeReturnPct(closes, 5);
      relativeStrengthVsNifty = round2(ret20 - niftyRet20);
      rsMomentum = round2(ret5 - niftyRet5);

      const dma20 = computeSma(closes, 20);
      const dma50 = computeSma(closes, 50);
      trend =
        lastClose > dma20 && dma20 >= dma50 * 0.99
          ? 'UPTREND'
          : lastClose < dma20 && dma20 <= dma50 * 1.01
            ? 'DOWNTREND'
            : 'SIDEWAYS';
      dataQuality = officialChart.dataQuality;
      lastUpdated = new Date(officialChart.fetchedAt).toISOString();
    } else if (members.length > 0) {
      dailyChangePct = round2(
        members.reduce((sum, m) => sum + m.changePct, 0) / members.length
      );
      relativeStrengthVsNifty = round2(
        members.reduce((sum, m) => sum + m.relativeStrengthVsNifty, 0) / members.length
      );

      // Compute 5-day return momentum across member candles
      const ret5Vals = members.map((m) => {
        const closes = m.dailyCandles.map((c) => c.close);
        return computeReturnPct(closes, 5);
      });
      const avgRet5 = ret5Vals.reduce((a, b) => a + b, 0) / ret5Vals.length;
      rsMomentum = round2(avgRet5 - niftyRet5);

      const upCount = members.filter((m) => m.dailyTrend === 'UPTREND').length;
      const downCount = members.filter((m) => m.dailyTrend === 'DOWNTREND').length;
      trend =
        upCount > members.length / 2
          ? 'UPTREND'
          : downCount > members.length / 2
            ? 'DOWNTREND'
            : 'SIDEWAYS';
    }

    const volumeActivityRatio =
      members.length > 0
        ? round2(members.reduce((sum, m) => sum + m.relVolume, 0) / members.length)
        : null;

    const matchBoost = members.reduce(
      (acc, m) => acc + matches.filter((x) => x.symbol === m.symbol).length,
      0
    );
    void matchBoost;

    return {
      id: def.id,
      name: def.name,
      classification: def.classification,
      officialIndexSymbol: def.officialIndexSymbol,
      criteria: def.criteria,
      description: def.description,
      dailyChangePct,
      relativeStrengthVsNifty,
      rsMomentum,
      volumeActivityRatio,
      advancingCount,
      decliningCount,
      totalConstituents: def.constituentSymbols.length,
      loadedConstituents: members.length,
      trend,
      strengthRank: 0,
      quadrant: classifyQuadrant(relativeStrengthVsNifty, rsMomentum),
      colorTone: classifyColorTone(dailyChangePct),
      dataQuality,
      lastUpdated,
      constituentSymbols: def.constituentSymbols,
    };
  });

  // Assign strengthRank (1 = strongest composite of RS + daily change)
  const ranked = [...summaries].sort((a, b) => {
    const scoreA = (a.relativeStrengthVsNifty ?? -99) * 0.65 + (a.dailyChangePct ?? -99) * 0.35;
    const scoreB = (b.relativeStrengthVsNifty ?? -99) * 0.65 + (b.dailyChangePct ?? -99) * 0.35;
    return scoreB - scoreA;
  });

  ranked.forEach((item, index) => {
    item.strengthRank = index + 1;
  });

  return ranked;
}

export async function getSectorDetail(
  sectorId: string,
  stocks: StockRecord[],
  matches: ScannerMatch[]
): Promise<SectorDetailResponse | null> {
  const def = SECTOR_DIRECTORY.find((d) => d.id === sectorId);
  if (!def) return null;

  const allSummaries = await getSectorDirectory(stocks, matches);
  const sector = allSummaries.find((s) => s.id === sectorId);
  if (!sector) return null;

  const stockBySymbol = new Map<string, StockRecord>();
  for (const s of stocks) {
    stockBySymbol.set(s.symbol, s);
  }

  const members = def.constituentSymbols
    .map((sym) => stockBySymbol.get(sym))
    .filter((s): s is StockRecord => Boolean(s));

  const memberMatches = matches.filter((m) =>
    def.constituentSymbols.includes(m.symbol)
  );

  const stockRows: SectorStockRow[] = members.map((m) =>
    buildStockRow(
      m,
      memberMatches.filter((x) => x.symbol === m.symbol)
    )
  );

  // Build normalized (Base 100) comparison chart: Sector vs NIFTY 50 over last 35 trading days
  const niftyDaily = await getNiftyBenchmarkDaily();
  const niftyCandles = niftyDaily
    ? niftyDaily.timestamps.slice(-35).map((ts, idx) => {
        const offset = niftyDaily.timestamps.length - Math.min(35, niftyDaily.timestamps.length);
        const close = niftyDaily.closes[offset + idx];
        const d = new Date(ts * 1000 + 5.5 * 60 * 60 * 1000);
        return {
          date: d.toISOString().slice(0, 10),
          close,
        };
      })
    : [];

  let sectorSeries: number[] = [];
  if (def.officialIndexSymbol) {
    const idxChart = await getYahooChartCached(def.officialIndexSymbol, '3mo', '1d', 'daily');
    if (idxChart && idxChart.closes.length >= 10) {
      sectorSeries = idxChart.closes.slice(-niftyCandles.length);
    }
  }

  if (sectorSeries.length === 0 && members.length > 0 && niftyCandles.length > 0) {
    // Equal-weight normalized basket series
    const len = niftyCandles.length;
    sectorSeries = Array.from({ length: len }, (_, i) => {
      let sum = 0;
      let count = 0;
      for (const m of members) {
        const slice = m.dailyCandles.slice(-len);
        if (slice.length === len && slice[0].close > 0) {
          sum += (slice[i].close / slice[0].close) * 100;
          count++;
        }
      }
      return count > 0 ? sum / count : 100;
    });
  }

  const niftyBase = niftyCandles[0]?.close || 1;
  const sectorBase = sectorSeries[0] || 1;
  const sectorChart = niftyCandles.map((n, idx) => ({
    date: n.date,
    niftyValue: round2((n.close / niftyBase) * 100),
    sectorValue: round2(((sectorSeries[idx] ?? sectorBase) / sectorBase) * 100),
  }));

  const strongestStocks = [...stockRows]
    .sort((a, b) => (b.relativeStrength ?? -99) - (a.relativeStrength ?? -99))
    .slice(0, 5);
  const weakestStocks = [...stockRows]
    .sort((a, b) => (a.relativeStrength ?? 99) - (b.relativeStrength ?? 99))
    .slice(0, 5);
  const volumeExpansionStocks = [...stockRows]
    .filter((s) => (s.relVolume ?? 0) >= 1.25)
    .sort((a, b) => (b.relVolume ?? 0) - (a.relVolume ?? 0))
    .slice(0, 5);
  const breakoutCandidates = stockRows.filter((s) => s.hasBreakout).slice(0, 6);
  const vcpCandidates = stockRows.filter((s) => s.hasVcp).slice(0, 6);

  return {
    sector,
    sectorChart,
    stocks: stockRows,
    strongestStocks,
    weakestStocks,
    volumeExpansionStocks,
    breakoutCandidates,
    vcpCandidates,
    scannerMatches: memberMatches,
    fiiDiiNote:
      'Exchange-level sector-wise daily FII/DII cash flow is not available via public delayed market feeds. Sector strength and rotation shown here are computed strictly from real price, breadth, relative strength vs NIFTY 50, and relative volume data.',
  };
}
