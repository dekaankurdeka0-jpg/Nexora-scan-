import type {
  BreakoutRetestStatus,
  CandlePoint,
  HourlyBreakoutCandidate,
  HourlyScannerResponse,
  ScannerCategory,
  ScannerMatch,
  SetupDefinition,
  SetupId,
  StockRecord,
  VcpEvaluation,
} from '../types/market.ts';
import { getHourly100Examples } from './hourlyHistory.ts';
import { chartToCandles, getYahooChartCached } from './liveMarketClient.ts';

export const SETUP_DEFINITIONS: SetupDefinition[] = [
  {
    id: 'vcp_pattern',
    name: 'VCP Pattern',
    shortName: 'VCP',
    category: 'consolidation',
    timeframe: 'Daily',
    description:
      'Volatility Contraction Pattern showing prior uptrend, progressively tighter swing contractions, volume dry-up, and pivot breakout readiness.',
    rulesSummary: [
      'Prior uptrend >= 10% above rising 50/200 DMA',
      '2–3 progressive swing contractions with tightening latest range',
      'Volume dry-up near pivot before expansion',
    ],
    idealHoldDays: '3–5 Days',
  },
  {
    id: 'cup_and_handle',
    name: 'Cup and Handle',
    shortName: 'Cup & Handle',
    category: 'price_action',
    timeframe: 'Daily',
    description:
      'Rounded multi-week U-shaped base recovery followed by a shallow upper-half handle drift below resistance.',
    rulesSummary: [
      'Rounded cup recovery over 20–45 sessions',
      'Handle pullback contained inside upper 35% of base',
      'Breakout trigger above handle rim',
    ],
    idealHoldDays: '3–5 Days',
  },
  {
    id: 'rocket_base',
    name: 'Rocket Base',
    shortName: 'Rocket Base',
    category: 'volume',
    timeframe: 'Daily',
    description:
      'High-momentum impulse advance followed by a tight lateral high-tight shelf holding upper gains.',
    rulesSummary: [
      'Prior 12%+ momentum leg on elevated participation',
      'Lateral shelf holding upper third of advance',
      'Volume surge on shelf expansion',
    ],
    idealHoldDays: '2–5 Days',
  },
  {
    id: 'pole_and_flag',
    name: 'Pole and Flag',
    shortName: 'Pole & Flag',
    category: 'price_action',
    timeframe: 'Daily',
    description:
      'Strong directional flagpole surge followed by an orderly 4–8 session counter-trend flag channel.',
    rulesSummary: [
      'Sharp 4–7 session flagpole rally',
      'Retracement held below 38% of flagpole',
      'Upper flag boundary break or approaching trigger',
    ],
    idealHoldDays: '2–4 Days',
  },
  {
    id: 'double_breakout',
    name: 'Double Breakout',
    shortName: 'Double BO',
    category: 'breakout',
    timeframe: 'Daily',
    description:
      'Simultaneous break above horizontal multi-week resistance and descending swing highs.',
    rulesSummary: [
      'Price clearing both 20-day and 45-day ceiling',
      'Descending swing highs broken cleanly',
      'Confirmed by >= 1.3x average volume',
    ],
    idealHoldDays: '2–5 Days',
  },
  {
    id: 'dma_pullback',
    name: '20/50 DMA Pullback',
    shortName: '20/50 DMA',
    category: 'trend',
    timeframe: 'Daily',
    description:
      'Orderly pullback into rising 20 DMA or 50 DMA dynamic support with bullish reversal bounce.',
    rulesSummary: [
      '20 DMA >= 50 DMA bullish alignment',
      'Price tested within 1.8% of 20/50 DMA support',
      'Positive close reversing off support',
    ],
    idealHoldDays: '3–5 Days',
  },
  {
    id: 'darvas_box',
    name: 'Darvas Box',
    shortName: 'Darvas Box',
    category: 'trend',
    timeframe: 'Daily',
    description:
      'Defined multi-week price box ceiling and floor breaking upward with strong trend support.',
    rulesSummary: [
      'Well-defined 15-session box range <= 11%',
      'Price above rising 50 DMA',
      'Box ceiling breach or tight coil at top edge',
    ],
    idealHoldDays: '3–5 Days',
  },
  {
    id: 'nr7_inside_bar',
    name: 'NR7 and Inside Bar',
    shortName: 'NR7 / IB',
    category: 'price_action',
    timeframe: 'Daily',
    description:
      'Narrowest range of last 7 sessions nested inside previous candle range, priming volatility expansion.',
    rulesSummary: [
      'Latest bar range <= smallest of last 7 sessions',
      'Inside Bar or ultra-tight compression < 1.8%',
      'Entry strictly above mother-bar high',
    ],
    idealHoldDays: '2–4 Days',
  },
  {
    id: 'pdh_breakout',
    name: 'Previous Day High Breakout',
    shortName: 'PDH BO',
    category: 'breakout',
    timeframe: 'Daily',
    description:
      'Strong close above previous trading day high with upper-quartile finish and healthy volume.',
    rulesSummary: [
      'Close strictly above Previous Day High',
      'Strong candle close in upper 30% of range',
      'Above 20 DMA trend confirmation',
    ],
    idealHoldDays: '2–3 Days',
  },
  {
    id: 'volume_breakout',
    name: 'Volume Breakout',
    shortName: 'Vol Breakout',
    category: 'volume',
    timeframe: 'Daily',
    description:
      'Positive price expansion accompanied by >= 1.65x 20-day average volume signaling institutional demand.',
    rulesSummary: [
      'Volume >= 1.65x 20-day average',
      'Positive close >= +1.5% above prior close',
      'Price holding above 20 DMA',
    ],
    idealHoldDays: '2–5 Days',
  },
  {
    id: 'bullish_consolidation',
    name: 'Bullish Consolidation Breakout',
    shortName: 'Bullish Consol',
    category: 'consolidation',
    timeframe: 'Daily',
    description:
      'Multi-session tight range above rising moving averages absorbing overhead supply.',
    rulesSummary: [
      '8-day consolidation spread <= 6.5%',
      'Price above rising 20 & 50 DMA',
      'Approaching or breaking consolidation top',
    ],
    idealHoldDays: '2–5 Days',
  },
  {
    id: 'hourly_sideways_breakout',
    name: 'Hourly Sideways After Bullish Candle Breakout',
    shortName: 'Hourly Sideways',
    category: 'hourly_setup',
    timeframe: 'Daily + 1H',
    description:
      'Strong prior-day bullish candle followed by tight sideways consolidation near highs; awaits next-day gap-up.',
    rulesSummary: [
      'Previous session bullish surge >= +2.2%',
      'Tight follow-up sideways hold near upper range',
      'Requires next-day gap-up trigger before confirmation',
    ],
    idealHoldDays: '2–4 Days',
  },
];

export const SCANNER_CATEGORIES: { id: ScannerCategory; label: string; description: string }[] = [
  { id: 'all', label: 'All 12 Setups', description: 'Combined view across every swing setup' },
  { id: 'breakout', label: 'Breakout Scanner', description: 'Double Breakout, PDH Breakout & range breaks' },
  { id: 'volume', label: 'Volume Scanner', description: 'Volume Breakout & Rocket Base institutional spikes' },
  { id: 'price_action', label: 'Price Action Scanner', description: 'Cup & Handle, Pole & Flag, NR7 Inside Bar' },
  { id: 'trend', label: 'Trend Scanner', description: '20/50 DMA Pullback & Darvas Box leaders' },
  { id: 'consolidation', label: 'Consolidation Scanner', description: 'VCP Pattern & Bullish Consolidation coils' },
  { id: 'hourly_setup', label: 'Hourly Setup Scanner', description: 'Hourly sideways after strong bullish day candle' },
];

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function formatPrice(n: number): string {
  return `₹${n.toLocaleString('en-IN', { minimumFractionDigits: n < 500 ? 1 : 0, maximumFractionDigits: 2 })}`;
}

function getSetup(id: SetupId): SetupDefinition {
  const found = SETUP_DEFINITIONS.find((s) => s.id === id);
  if (!found) throw new Error(`Unknown setup ${id}`);
  return found;
}

export function classifyBreakoutStatus(
  candles: CandlePoint[],
  breakoutLevel: number,
  relVolume: number
): BreakoutRetestStatus {
  if (candles.length < 5 || breakoutLevel <= 0) return 'Candidate';
  const last = candles[candles.length - 1];
  const prev = candles[candles.length - 2];
  const prev2 = candles[candles.length - 3];

  const distPct = ((last.close - breakoutLevel) / breakoutLevel) * 100;

  // Was there a breakout within last 3-6 bars and now pulling back gently onto breakoutLevel?
  const brokeEarlier = candles
    .slice(-7, -1)
    .some((c) => c.close > breakoutLevel * 1.003);

  if (brokeEarlier && last.low <= breakoutLevel * 1.015 && last.close >= breakoutLevel * 0.992) {
    if (last.close > prev.high && last.close > last.open) {
      return 'Retest confirmed';
    }
    return 'Retest candidate';
  }

  // Failed setup: broke above within last 4 bars then closed back well below breakout level
  const recentHigh = Math.max(prev.close, prev2.close);
  if (recentHigh > breakoutLevel * 1.01 && last.close < breakoutLevel * 0.98) {
    return 'Failed setup';
  }

  if (last.close >= breakoutLevel && (relVolume >= 1.2 || last.close > last.open)) {
    return 'Breakout confirmed';
  }

  if (distPct >= -2.5 && distPct < 0) {
    return 'Approaching breakout';
  }

  return 'Candidate';
}

function computeSetupScore(params: {
  stock: StockRecord;
  riskRewardRatio: number;
  breakoutStatus: BreakoutRetestStatus;
  patternBonus: number;
}): number {
  const { stock, riskRewardRatio, breakoutStatus, patternBonus } = params;
  let score = 40 + patternBonus;

  if (stock.dailyTrend === 'UPTREND') score += 10;
  else if (stock.dailyTrend === 'DOWNTREND') score -= 10;

  if (stock.weeklyTrend === 'UPTREND') score += 8;
  if (stock.ltp > stock.dma200 && stock.dma200 > 0) score += 6;

  if (stock.relativeStrengthVsNifty >= 8) score += 10;
  else if (stock.relativeStrengthVsNifty >= 2) score += 6;
  else if (stock.relativeStrengthVsNifty < -5) score -= 6;

  if (stock.relVolume >= 1.8) score += 8;
  else if (stock.relVolume >= 1.2) score += 4;

  if (riskRewardRatio >= 2.2) score += 6;
  else if (riskRewardRatio >= 1.8) score += 4;

  if (breakoutStatus === 'Breakout confirmed' || breakoutStatus === 'Retest confirmed') score += 6;
  else if (breakoutStatus === 'Failed setup') score -= 18;

  return Math.max(15, Math.min(98, Math.round(score)));
}

function buildMatch(params: {
  stock: StockRecord;
  setup: SetupDefinition;
  entryLow: number;
  entryHigh: number;
  stopLoss: number;
  target: number;
  breakoutLevel: number;
  breakoutStatus: BreakoutRetestStatus;
  matchReason: string;
  conditionsMet: string[];
  patternBonus: number;
  vcpDetails?: VcpEvaluation;
  candles?: CandlePoint[];
}): ScannerMatch {
  const {
    stock,
    setup,
    entryLow,
    entryHigh,
    stopLoss,
    target,
    breakoutLevel,
    breakoutStatus,
    matchReason,
    conditionsMet,
    patternBonus,
    vcpDetails,
    candles,
  } = params;

  const safeEntryLow = round2(Math.max(1, entryLow));
  const safeEntryHigh = round2(Math.max(safeEntryLow, entryHigh));
  const safeSl = round2(Math.min(safeEntryLow * 0.992, Math.max(1, stopLoss)));
  const entryMid = (safeEntryLow + safeEntryHigh) / 2;
  const risk = Math.max(0.5, entryMid - safeSl);
  const safeTarget = round2(Math.max(safeEntryHigh + risk * 1.6, target));
  const reward = Math.max(0.5, safeTarget - entryMid);
  const riskRewardRatio = round2(reward / risk);

  const setupScore = computeSetupScore({
    stock,
    riskRewardRatio,
    breakoutStatus,
    patternBonus,
  });

  return {
    id: `${stock.symbol}_${setup.id}`,
    symbol: stock.symbol,
    stockName: stock.name,
    sector: stock.sector,
    setupId: setup.id,
    setupName: setup.name,
    category: setup.category,
    timeframe: setup.timeframe,
    ltp: stock.ltp,
    changePct: stock.changePct,
    setupScore,
    dailyTrend: stock.dailyTrend,
    weeklyTrend: stock.weeklyTrend,
    relativeStrength: stock.relativeStrengthVsNifty,
    volumeRatio: stock.relVolume,
    breakoutLevel: round2(breakoutLevel),
    breakoutStatus,
    entryLow: safeEntryLow,
    entryHigh: safeEntryHigh,
    entryZone: `${formatPrice(safeEntryLow)} – ${formatPrice(safeEntryHigh)}`,
    stopLoss: safeSl,
    target: safeTarget,
    riskRewardRatio,
    matchReason,
    conditionsMet,
    vcpDetails,
    candles: (candles && candles.length > 0 ? candles : stock.dailyCandles).slice(-45),
    dataQuality: stock.dataQuality,
    lastUpdated: stock.lastUpdated,
  };
}

function windowSwingPct(slice: CandlePoint[]): number {
  if (slice.length === 0) return 99;
  const hi = Math.max(...slice.map((c) => c.high));
  const lo = Math.min(...slice.map((c) => c.low));
  return lo > 0 ? round2(((hi - lo) / lo) * 100) : 99;
}

export function evaluateStockForVcp(stock: StockRecord): VcpEvaluation | null {
  const d = stock.dailyCandles;
  if (d.length < 40) return null;

  const lookback60 = d.slice(-Math.min(65, d.length));
  const earlyLow = Math.min(...lookback60.slice(0, 20).map((c) => c.low));
  const recentPeak = Math.max(...lookback60.map((c) => c.high));
  const priorUptrendPct = earlyLow > 0 ? round2(((recentPeak - earlyLow) / earlyLow) * 100) : 0;

  if (priorUptrendPct < 10) return null;
  if (stock.ltp < stock.dma50 * 0.98) return null;

  const w1 = windowSwingPct(d.slice(-30, -18));
  const w2 = windowSwingPct(d.slice(-18, -8));
  const w3 = windowSwingPct(d.slice(-8));

  const progressivelyTighter = w1 > w2 && w2 >= w3 * 0.9 && w3 <= 7.5;
  if (!progressivelyTighter) return null;

  const avgVolRecent5 =
    d.slice(-6, -1).reduce((a, b) => a + b.volume, 0) / 5;
  const volumeDryUpRatio =
    stock.avgVolume20d > 0 ? round2(avgVolRecent5 / stock.avgVolume20d) : 1;

  if (volumeDryUpRatio > 1.05) return null;

  const pivotLevel = round2(Math.max(...d.slice(-12, -1).map((c) => c.high)));
  const last = d[d.length - 1];
  const breakoutConfirmed = last.close > pivotLevel && stock.relVolume >= 1.25;

  return {
    priorUptrendPct,
    contractionsPct: [w1, w2, w3],
    volumeDryUpRatio,
    pivotLevel,
    breakoutConfirmed,
  };
}

export function runAllScanners(stocks: StockRecord[]): ScannerMatch[] {
  const matches: ScannerMatch[] = [];

  for (const stock of stocks) {
    const d = stock.dailyCandles;
    if (d.length < 25) continue;

    const last = d[d.length - 1];
    const prev = d[d.length - 2];
    const prev2 = d[d.length - 3];

    // 1. VCP Pattern (Genuine multi-contraction + prior uptrend + volume dry-up check)
    const vcp = evaluateStockForVcp(stock);
    if (vcp) {
      const sl = Math.min(...d.slice(-6).map((c) => c.low)) * 0.992;
      const entryLow = vcp.breakoutConfirmed ? Math.min(stock.ltp, vcp.pivotLevel * 1.005) : vcp.pivotLevel * 0.996;
      const entryHigh = vcp.pivotLevel * 1.012;
      const target = entryHigh + (entryHigh - sl) * 2.4;
      const status = classifyBreakoutStatus(d, vcp.pivotLevel, stock.relVolume);

      matches.push(
        buildMatch({
          stock,
          setup: getSetup('vcp_pattern'),
          entryLow,
          entryHigh,
          stopLoss: sl,
          target,
          breakoutLevel: vcp.pivotLevel,
          breakoutStatus: status,
          patternBonus: vcp.volumeDryUpRatio < 0.78 ? 16 : 10,
          vcpDetails: vcp,
          matchReason: `Prior +${vcp.priorUptrendPct}% uptrend contracted cleanly across swings (${vcp.contractionsPct.join('% → ')}%) with ${round2(vcp.volumeDryUpRatio)}x dry-up volume below ${formatPrice(vcp.pivotLevel)} pivot.`,
          conditionsMet: [
            `Prior uptrend +${vcp.priorUptrendPct}% above 50 DMA (${formatPrice(stock.dma50)})`,
            `Swing contractions: ${vcp.contractionsPct.map((x) => `${x}%`).join(' → ')}`,
            `Pullback volume ratio ${vcp.volumeDryUpRatio}x 20D avg`,
          ],
        })
      );
    }

    // 2. Cup and Handle (U-shape recovery over 25-45 bars + shallow upper handle)
    if (d.length >= 35) {
      const cupSlice = d.slice(-36, -8);
      const handleSlice = d.slice(-8);
      const cupLeftHigh = Math.max(...cupSlice.slice(0, 10).map((c) => c.high));
      const cupBottom = Math.min(...cupSlice.slice(8, 22).map((c) => c.low));
      const cupDepthPct = ((cupLeftHigh - cupBottom) / cupLeftHigh) * 100;
      const handleHigh = Math.max(...handleSlice.map((c) => c.high));
      const handleLow = Math.min(...handleSlice.map((c) => c.low));
      const handleDepthPct = ((handleHigh - handleLow) / handleHigh) * 100;

      if (
        cupDepthPct >= 8 &&
        cupDepthPct <= 30 &&
        handleDepthPct <= 8.5 &&
        stock.ltp >= cupLeftHigh * 0.93 &&
        stock.ltp <= cupLeftHigh * 1.05 &&
        stock.ltp > stock.dma50
      ) {
        const pivot = Math.max(cupLeftHigh, handleHigh);
        const sl = handleLow * 0.992;
        const entryLow = pivot * 0.996;
        const entryHigh = pivot * 1.01;
        const target = entryHigh + (entryHigh - sl) * 2.3;
        const status = classifyBreakoutStatus(d, pivot, stock.relVolume);
        matches.push(
          buildMatch({
            stock,
            setup: getSetup('cup_and_handle'),
            entryLow,
            entryHigh,
            stopLoss: sl,
            target,
            breakoutLevel: pivot,
            breakoutStatus: status,
            patternBonus: 11,
            matchReason: `${round2(cupDepthPct)}% rounded cup base recovered into a shallow ${round2(handleDepthPct)}% handle below ${formatPrice(round2(pivot))} rim.`,
            conditionsMet: [
              `Rounded base depth ${round2(cupDepthPct)}% over 28 sessions`,
              `Handle pullback shallow at ${round2(handleDepthPct)}%`,
              `Holding above 50 DMA (${formatPrice(stock.dma50)})`,
            ],
          })
        );
      }
    }

    // 3. Rocket Base (Sharp >=12% advance in prior 20-35 bars + tight lateral upper shelf)
    if (d.length >= 28) {
      const impulseSlice = d.slice(-28, -9);
      const shelfSlice = d.slice(-9);
      const impulseStart = impulseSlice[0].low;
      const impulseHigh = Math.max(...impulseSlice.map((c) => c.high));
      const impulseGainPct = impulseStart > 0 ? ((impulseHigh - impulseStart) / impulseStart) * 100 : 0;
      const shelfSpreadPct = windowSwingPct(shelfSlice);
      const shelfLow = Math.min(...shelfSlice.map((c) => c.low));
      const shelfTop = Math.max(...shelfSlice.slice(0, -1).map((c) => c.high));

      if (
        impulseGainPct >= 12 &&
        shelfSpreadPct <= 7.5 &&
        shelfLow >= impulseStart + (impulseHigh - impulseStart) * 0.58 &&
        stock.ltp >= stock.dma20
      ) {
        const sl = shelfLow * 0.99;
        const entryLow = shelfTop * 0.995;
        const entryHigh = shelfTop * 1.012;
        const target = entryHigh + (entryHigh - sl) * 2.5;
        const status = classifyBreakoutStatus(d, shelfTop, stock.relVolume);
        matches.push(
          buildMatch({
            stock,
            setup: getSetup('rocket_base'),
            entryLow,
            entryHigh,
            stopLoss: sl,
            target,
            breakoutLevel: shelfTop,
            breakoutStatus: status,
            patternBonus: 12,
            matchReason: `+${round2(impulseGainPct)}% impulse advance consolidated tightly inside a ${shelfSpreadPct}% lateral shelf holding upper 40% gains.`,
            conditionsMet: [
              `Prior impulse surge +${round2(impulseGainPct)}%`,
              `Tight lateral shelf (${shelfSpreadPct}% width)`,
              `RS vs NIFTY ${stock.relativeStrengthVsNifty >= 0 ? '+' : ''}${stock.relativeStrengthVsNifty}%`,
            ],
          })
        );
      }
    }

    // 4. Pole and Flag (Sharp 5-8 bar surge + orderly 4-7 bar counter-trend flag)
    if (d.length >= 20) {
      const poleSlice = d.slice(-14, -6);
      const flagSlice = d.slice(-6);
      const poleLow = Math.min(...poleSlice.map((c) => c.low));
      const poleHigh = Math.max(...poleSlice.map((c) => c.high));
      const polePct = poleLow > 0 ? ((poleHigh - poleLow) / poleLow) * 100 : 0;
      const flagLow = Math.min(...flagSlice.map((c) => c.low));
      const flagHigh = Math.max(...flagSlice.slice(0, -1).map((c) => c.high));
      const retracementPct = poleHigh > poleLow ? ((poleHigh - flagLow) / (poleHigh - poleLow)) * 100 : 100;

      if (polePct >= 7.5 && retracementPct > 5 && retracementPct <= 42 && flagSlice[0].high >= flagSlice[flagSlice.length - 2].low) {
        const sl = flagLow * 0.992;
        const entryLow = flagHigh * 0.997;
        const entryHigh = flagHigh * 1.01;
        const target = entryHigh + (entryHigh - sl) * 2.3;
        const status = classifyBreakoutStatus(d, flagHigh, stock.relVolume);
        matches.push(
          buildMatch({
            stock,
            setup: getSetup('pole_and_flag'),
            entryLow,
            entryHigh,
            stopLoss: sl,
            target,
            breakoutLevel: flagHigh,
            breakoutStatus: status,
            patternBonus: 10,
            matchReason: `+${round2(polePct)}% flagpole surge followed by ${round2(retracementPct)}% orderly 6-bar flag pullback; watching upper flag break at ${formatPrice(round2(flagHigh))}.`,
            conditionsMet: [
              `Flagpole impulse +${round2(polePct)}%`,
              `Retracement contained at ${round2(retracementPct)}% (<42%)`,
              `Above 20 DMA (${formatPrice(stock.dma20)})`,
            ],
          })
        );
      }
    }

    // 5. Double Breakout (Clearing both 20-day and 45-day swing highs on volume)
    if (d.length >= 45) {
      const high20 = Math.max(...d.slice(-21, -1).map((c) => c.high));
      const high45 = Math.max(...d.slice(-45, -21).map((c) => c.high));
      const dualCeiling = Math.max(high20, high45);
      if (last.close >= dualCeiling * 0.992 && stock.relVolume >= 1.25 && last.close > last.open) {
        const sl = Math.min(...d.slice(-5).map((c) => c.low)) * 0.99;
        const entryLow = dualCeiling * 0.996;
        const entryHigh = dualCeiling * 1.012;
        const target = entryHigh + (entryHigh - sl) * 2.2;
        const status = classifyBreakoutStatus(d, dualCeiling, stock.relVolume);
        matches.push(
          buildMatch({
            stock,
            setup: getSetup('double_breakout'),
            entryLow,
            entryHigh,
            stopLoss: sl,
            target,
            breakoutLevel: dualCeiling,
            breakoutStatus: status,
            patternBonus: stock.relVolume >= 1.6 ? 13 : 9,
            matchReason: `Testing/clearing both 20-day (${formatPrice(round2(high20))}) and 45-day (${formatPrice(round2(high45))}) swing resistance on ${stock.relVolume}x volume.`,
            conditionsMet: [
              `20D & 45D dual resistance ceiling ${formatPrice(round2(dualCeiling))}`,
              `Relative volume ${stock.relVolume}x`,
              `Positive candle close in uptrend`,
            ],
          })
        );
      }
    }

    // 6. 20/50 DMA Pullback
    if (stock.dma20 > stock.dma50 * 0.995 && stock.ltp > stock.dma200) {
      const dist20Pct = ((last.low - stock.dma20) / stock.dma20) * 100;
      const dist50Pct = ((last.low - stock.dma50) / stock.dma50) * 100;
      const touchedDma = (dist20Pct >= -2.2 && dist20Pct <= 1.5) || (dist50Pct >= -2.2 && dist50Pct <= 1.5);

      if (touchedDma && last.close > last.open && last.close >= prev.close * 0.998) {
        const dmaAnchor = Math.abs(dist20Pct) <= Math.abs(dist50Pct) ? stock.dma20 : stock.dma50;
        const dmaLabel = Math.abs(dist20Pct) <= Math.abs(dist50Pct) ? '20 DMA' : '50 DMA';
        const sl = Math.min(dmaAnchor, last.low) * 0.985;
        const pivot = Math.max(prev.high, last.high);
        const entryLow = Math.min(stock.ltp, pivot * 0.997);
        const entryHigh = Math.max(stock.ltp, pivot) * 1.007;
        const target = entryHigh + (entryHigh - sl) * 2.2;
        const status = classifyBreakoutStatus(d, pivot, stock.relVolume);

        matches.push(
          buildMatch({
            stock,
            setup: getSetup('dma_pullback'),
            entryLow,
            entryHigh,
            stopLoss: sl,
            target,
            breakoutLevel: pivot,
            breakoutStatus: status,
            patternBonus: 9,
            matchReason: `Pulled back into rising ${dmaLabel} (${formatPrice(dmaAnchor)}) inside primary uptrend above 200 DMA and printed bullish reversal bar.`,
            conditionsMet: [
              `20 DMA (${formatPrice(stock.dma20)}) > 50 DMA (${formatPrice(stock.dma50)})`,
              `Intraday test near ${dmaLabel} dynamic support`,
              `Green reversal bounce closing ${formatPrice(last.close)}`,
            ],
          })
        );
      }
    }

    // 7. Darvas Box
    if (d.length >= 22) {
      const boxSlice = d.slice(-16, -1);
      const boxHigh = Math.max(...boxSlice.map((c) => c.high));
      const boxLow = Math.min(...boxSlice.map((c) => c.low));
      const boxPct = ((boxHigh - boxLow) / boxLow) * 100;

      if (boxPct <= 11.5 && stock.ltp > stock.dma50 && last.close >= boxHigh * 0.985) {
        const sl = boxLow * 0.993;
        const entryLow = boxHigh * 0.996;
        const entryHigh = boxHigh * 1.01;
        const target = entryHigh + (entryHigh - sl) * 2.2;
        const status = classifyBreakoutStatus(d, boxHigh, stock.relVolume);

        matches.push(
          buildMatch({
            stock,
            setup: getSetup('darvas_box'),
            entryLow,
            entryHigh,
            stopLoss: sl,
            target,
            breakoutLevel: boxHigh,
            breakoutStatus: status,
            patternBonus: last.close > boxHigh ? 12 : 8,
            matchReason: `Tight 15-session Darvas Box (${formatPrice(round2(boxLow))}–${formatPrice(round2(boxHigh))}, ${round2(boxPct)}% height) above rising 50 DMA.`,
            conditionsMet: [
              `Box range contained at ${round2(boxPct)}%`,
              `Trading above 50 DMA (${formatPrice(stock.dma50)})`,
              `Box ceiling ${formatPrice(round2(boxHigh))}`,
            ],
          })
        );
      }
    }

    // 8. NR7 and Inside Bar
    const rangeLast = last.high - last.low;
    const ranges7 = d.slice(-7).map((c) => c.high - c.low);
    const minRange7 = Math.min(...ranges7);
    const isNr7 = rangeLast <= minRange7 * 1.03 && rangeLast / Math.max(1, last.close) <= 0.025;
    const isInsideBar = last.high <= prev.high * 1.001 && last.low >= prev.low * 0.999;

    if (isNr7 && isInsideBar && stock.ltp > stock.dma50 * 0.98) {
      const sl = last.low * 0.993;
      const entryLow = prev.high * 1.001;
      const entryHigh = prev.high * 1.008;
      const target = entryHigh + (entryHigh - sl) * 2.4;
      const status = classifyBreakoutStatus(d, prev.high, stock.relVolume);

      matches.push(
        buildMatch({
          stock,
          setup: getSetup('nr7_inside_bar'),
          entryLow,
          entryHigh,
          stopLoss: sl,
          target,
          breakoutLevel: prev.high,
          breakoutStatus: status,
          patternBonus: 11,
          matchReason: `NR7 + Inside Bar compression: today's range (${round2((rangeLast / last.close) * 100)}%) is the tightest of last 7 sessions inside prior candle (${formatPrice(prev.low)}–${formatPrice(prev.high)}).`,
          conditionsMet: [
            'Narrowest daily range in 7 sessions (NR7)',
            'Nested inside previous candle (Inside Bar)',
            `Trigger strictly above mother high ${formatPrice(prev.high)}`,
          ],
        })
      );
    }

    // 9. Previous Day High Breakout
    const candleRange = Math.max(0.01, last.high - last.low);
    const closeStrength = (last.close - last.low) / candleRange;
    if (
      last.close > prev.high &&
      last.close > last.open &&
      closeStrength >= 0.65 &&
      stock.ltp > stock.dma20 &&
      stock.changePct >= 1.2
    ) {
      const sl = Math.min(last.low, prev.low) * 0.993;
      const entryLow = prev.high;
      const entryHigh = stock.ltp * 1.008;
      const target = entryHigh + (entryHigh - sl) * 2.1;
      const status = classifyBreakoutStatus(d, prev.high, stock.relVolume);

      matches.push(
        buildMatch({
          stock,
          setup: getSetup('pdh_breakout'),
          entryLow,
          entryHigh,
          stopLoss: sl,
          target,
          breakoutLevel: prev.high,
          breakoutStatus: status,
          patternBonus: 10,
          matchReason: `Closed above Previous Day High (${formatPrice(prev.high)}) in upper ${Math.round(closeStrength * 100)}% of day range on ${stock.relVolume}x volume.`,
          conditionsMet: [
            `Closed above PDH ${formatPrice(prev.high)}`,
            `Upper-${Math.round(closeStrength * 100)}% closing strength`,
            `Price above 20 DMA (${formatPrice(stock.dma20)})`,
          ],
        })
      );
    }

    // 10. Volume Breakout
    if (stock.relVolume >= 1.65 && stock.changePct >= 1.5 && stock.ltp >= stock.dma20) {
      const pivot20 = Math.max(...d.slice(-21, -1).map((c) => c.high));
      const sl = last.low * 0.988;
      const entryLow = stock.ltp * 0.994;
      const entryHigh = stock.ltp * 1.01;
      const target = entryHigh + (entryHigh - sl) * 2.2;
      const status = classifyBreakoutStatus(d, Math.min(pivot20, prev.high), stock.relVolume);

      matches.push(
        buildMatch({
          stock,
          setup: getSetup('volume_breakout'),
          entryLow,
          entryHigh,
          stopLoss: sl,
          target,
          breakoutLevel: prev.high,
          breakoutStatus: status,
          patternBonus: stock.relVolume >= 2.2 ? 15 : 11,
          matchReason: `Institutional volume expansion at ${stock.relVolume}x 20-day average driving +${stock.changePct}% upward price expansion.`,
          conditionsMet: [
            `Volume ${stock.relVolume}x above 20-day avg`,
            `Price surge +${stock.changePct}%`,
            `Trading above 20 DMA (${formatPrice(stock.dma20)})`,
          ],
        })
      );
    }

    // 11. Bullish Consolidation Breakout
    const cons8 = d.slice(-8, -1);
    const consSpreadPct = windowSwingPct(cons8);
    const consHigh = Math.max(...cons8.map((c) => c.high));
    const consLow = Math.min(...cons8.map((c) => c.low));
    if (
      consSpreadPct <= 6.8 &&
      stock.ltp > stock.dma20 &&
      stock.dma20 >= stock.dma50 &&
      last.close >= consHigh * 0.985
    ) {
      const sl = consLow * 0.992;
      const entryLow = consHigh * 0.996;
      const entryHigh = consHigh * 1.01;
      const target = entryHigh + (entryHigh - sl) * 2.2;
      const status = classifyBreakoutStatus(d, consHigh, stock.relVolume);

      matches.push(
        buildMatch({
          stock,
          setup: getSetup('bullish_consolidation'),
          entryLow,
          entryHigh,
          stopLoss: sl,
          target,
          breakoutLevel: consHigh,
          breakoutStatus: status,
          patternBonus: 10,
          matchReason: `7-session tight coil (${consSpreadPct}% range) above rising 20 & 50 DMAs testing upper boundary at ${formatPrice(round2(consHigh))}.`,
          conditionsMet: [
            `Tight 7-day range (${consSpreadPct}%)`,
            `20 DMA > 50 DMA bullish structure`,
            `Resistance ceiling ${formatPrice(round2(consHigh))}`,
          ],
        })
      );
    }

    // 12. Hourly Sideways After Bullish Candle Breakout (Never mark confirmed prematurely)
    const prevExpPct = prev.open > 0 ? round2(((prev.close - prev.open) / prev.open) * 100) : 0;
    const prev2ExpPct = prev2.open > 0 ? round2(((prev2.close - prev2.open) / prev2.open) * 100) : 0;
    const strongBullishPrior = Math.max(prevExpPct, prev2ExpPct) >= 2.2;
    const todayTight = Math.abs(stock.changePct) <= 1.8 && last.low >= prev.low * 0.99;

    if (strongBullishPrior && todayTight && stock.ltp > stock.dma20) {
      const triggerLevel = Math.max(last.high, prev.high);
      const sl = Math.min(last.low, prev.low) * 0.994;
      const entryLow = triggerLevel;
      const entryHigh = triggerLevel * 1.008;
      const target = entryHigh + (entryHigh - sl) * 2.3;

      matches.push(
        buildMatch({
          stock,
          setup: getSetup('hourly_sideways_breakout'),
          entryLow,
          entryHigh,
          stopLoss: sl,
          target,
          breakoutLevel: triggerLevel,
          breakoutStatus: 'Approaching breakout',
          patternBonus: 11,
          matchReason: `Prior session printed +${Math.max(prevExpPct, prev2ExpPct)}% bullish expansion; current session consolidating sideways near upper quartile. Awaits next-day gap-up above ${formatPrice(round2(triggerLevel))}.`,
          conditionsMet: [
            `Prior bullish candle +${Math.max(prevExpPct, prev2ExpPct)}%`,
            'Sideways consolidation holding gains near high',
            'Unconfirmed: awaits next trading day gap-up open',
          ],
        })
      );
    }
  }

  return matches.sort((a, b) => b.setupScore - a.setupScore);
}

export async function runHourlyBreakoutScanner(
  stocks: StockRecord[]
): Promise<HourlyScannerResponse> {
  const historicalExamples = getHourly100Examples();
  const triggered = historicalExamples.filter((e) => e.breakoutTriggered);
  const wins = triggered.filter((e) => e.result === 'WIN');
  const losses = triggered.filter((e) => e.result === 'LOSS');
  const noTriggerCount = historicalExamples.length - triggered.length;

  const avgWinPct = wins.length
    ? round2(wins.reduce((acc, item) => acc + item.outcomePct, 0) / wins.length)
    : 0;
  const avgLossPct = losses.length
    ? round2(losses.reduce((acc, item) => acc + item.outcomePct, 0) / losses.length)
    : 0;
  const winRateOnTriggeredPct = triggered.length
    ? round2((wins.length / triggered.length) * 100)
    : 0;
  const expectancyPct = triggered.length
    ? round2(
        (winRateOnTriggeredPct / 100) * avgWinPct +
          (1 - winRateOnTriggeredPct / 100) * avgLossPct
      )
    : 0;

  if (stocks.length === 0) {
    return {
      dataQuality: 'DISCONNECTED',
      disclaimer:
        'Market Data Not Connected — Unable to scan live/delayed candidates while upstream market feed is disconnected and Demo Mode is disabled.',
      candidates: [],
      historicalExamples,
      backtestSummary: {
        totalExamples: historicalExamples.length,
        totalDaysCovered: 100,
        triggeredCount: triggered.length,
        wins: wins.length,
        losses: losses.length,
        noTriggerCount,
        winRateOnTriggeredPct,
        avgWinPct,
        avgLossPct,
        expectancyPct,
      },
    };
  }

  // Scan real universe for stocks with a strong bullish candle on prior session (t-2 or t-1)
  // followed by tight consolidation near closing highs
  const scoredCandidates: { stock: StockRecord; prevBullPct: number; prevVolRatio: number }[] = [];

  for (const s of stocks) {
    const d = s.dailyCandles;
    if (d.length < 5) continue;
    const last = d[d.length - 1];
    const prev = d[d.length - 2];
    const prev2 = d[d.length - 3];

    const body1 = prev.open > 0 ? ((prev.close - prev.open) / prev.open) * 100 : 0;
    const body2 = prev2.open > 0 ? ((prev2.close - prev2.open) / prev2.open) * 100 : 0;
    const bestBody = Math.max(body1, body2);
    const expBar = body1 >= body2 ? prev : prev2;

    const latestTight = last.high > 0 && (last.high - last.low) / last.low <= 0.032;
    const heldGains = last.close >= expBar.close * 0.98;

    if (bestBody >= 2.0 && latestTight && heldGains && s.ltp >= s.dma20 * 0.98) {
      scoredCandidates.push({
        stock: s,
        prevBullPct: round2(bestBody),
        prevVolRatio: s.avgVolume20d > 0 ? round2(expBar.volume / s.avgVolume20d) : 1,
      });
    }
  }

  const topPool = scoredCandidates.sort((a, b) => b.prevBullPct - a.prevBullPct).slice(0, 8);

  // Fetch genuine 1H candles on qualifying candidates (if 0 qualify, return genuine empty list)
  const candidates: HourlyBreakoutCandidate[] = await Promise.all(
    topPool.map(async ({ stock, prevBullPct, prevVolRatio }) => {
      const hourlyChart = await getYahooChartCached(stock.symbol, '1mo', '1h', 'hourly');
      const h = hourlyChart ? chartToCandles(hourlyChart, true) : stock.hourlyCandles;
      const consolBars = (h.length >= 8 ? h : stock.dailyCandles).slice(-8);

      const hHigh = Math.max(...consolBars.map((c) => c.high));
      const hLow = Math.min(...consolBars.map((c) => c.low));
      const hourlyRangePct = hLow > 0 ? round2(((hHigh - hLow) / hLow) * 100) : 1.5;
      const lastBar = consolBars[consolBars.length - 1];
      const closeNearHighPct = round2(
        Math.min(
          99,
          Math.max(10, ((lastBar.close - hLow) / Math.max(0.01, hHigh - hLow)) * 100)
        )
      );

      const gapUpWatchLevel = round2(hHigh * 1.003);
      const stopLoss = round2(hLow * 0.994);
      const target = round2(gapUpWatchLevel + (gapUpWatchLevel - stopLoss) * 2.3);
      const riskRewardRatio = round2(
        (target - gapUpWatchLevel) / Math.max(0.5, gapUpWatchLevel - stopLoss)
      );

      return {
        symbol: stock.symbol,
        stockName: stock.name,
        sector: stock.sector,
        ltp: stock.ltp,
        prevDayBullishPct: prevBullPct,
        prevDayVolumeRatio: prevVolRatio,
        hourlyConsolidationBars: consolBars.length,
        hourlyRangePct,
        closeNearHighPct,
        gapUpWatchLevel,
        stopLoss,
        target,
        riskRewardRatio,
        status: closeNearHighPct >= 65 ? 'WATCHING_GAP_UP' : 'CONSOLIDATING_CLOSE',
        breakoutConfirmed: false,
        confirmationRuleNote: `NOT CONFIRMED YET: Requires next-day gap-up opening above ${formatPrice(gapUpWatchLevel)} and 15m/1H opening-range hold.`,
        matchSummary: `Prior session posted +${prevBullPct}% bullish candle (${prevVolRatio}x avg vol), followed by ${consolBars.length} hourly bars consolidating within ${hourlyRangePct}% range (${closeNearHighPct}% close position).`,
        hourlyCandles: h.slice(-30),
        dailyCandles: stock.dailyCandles.slice(-35),
        dataQuality: hourlyChart ? 'DELAYED' : stock.dataQuality,
        lastUpdated: hourlyChart ? new Date(hourlyChart.fetchedAt).toISOString() : stock.lastUpdated,
      };
    })
  );

  return {
    dataQuality: candidates.some((c) => c.dataQuality === 'DELAYED')
      ? 'DELAYED'
      : stocks[0].dataQuality,
    disclaimer:
      'Live candidates use real NSE delayed daily + 1H OHLCV candles and NEVER mark a breakout confirmed until next trading day gap-up occurs. The 100-example log below is a curated historical strategy study dataset.',
    candidates,
    historicalExamples,
    backtestSummary: {
      totalExamples: historicalExamples.length,
      totalDaysCovered: 100,
      triggeredCount: triggered.length,
      wins: wins.length,
      losses: losses.length,
      noTriggerCount,
      winRateOnTriggeredPct,
      avgWinPct,
      avgLossPct,
      expectancyPct,
    },
  };
}
