import type {
  BacktestRequest,
  BacktestResponse,
  BacktestTrade,
  CandlePoint,
  SetupId,
} from '../types/market.ts';
import { chartToCandles, getYahooChartCached } from './liveMarketClient.ts';
import { SETUP_DEFINITIONS } from './scannerEngine.ts';

const BACKTEST_UNIVERSE = [
  'RELIANCE', 'HDFCBANK', 'ICICIBANK', 'SBIN', 'INFY', 'TCS', 'HAL', 'BEL', 'MAZDOCK',
  'TRENT', 'DIXON', 'KAYNES', 'PERSISTENT', 'KPITTECH', 'CGPOWER', 'POLYCAB', 'CUMMINSIND',
  'TVSMOTOR', 'TATAMOTORS', 'M&M', 'SUNPHARMA', 'MAXHEALTH', 'BSE', 'CDSL', 'ANGELONE',
  'INDHOTEL', 'RECLTD', 'PFC', 'ADANIPORTS', 'LT',
];

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function smaAt(candles: CandlePoint[], idx: number, period: number): number {
  const start = Math.max(0, idx - period + 1);
  let sum = 0;
  for (let k = start; k <= idx; k++) sum += candles[k].close;
  return sum / (idx - start + 1);
}

function avgVolAt(candles: CandlePoint[], idx: number, period: number): number {
  const start = Math.max(0, idx - period);
  const count = Math.max(1, idx - start);
  let sum = 0;
  for (let k = start; k < idx; k++) sum += candles[k].volume;
  return sum / count;
}

function swingRangePct(candles: CandlePoint[], from: number, to: number): number {
  if (to <= from) return 99;
  let hi = -Infinity;
  let lo = Infinity;
  for (let i = from; i <= to; i++) {
    if (candles[i].high > hi) hi = candles[i].high;
    if (candles[i].low < lo) lo = candles[i].low;
  }
  return lo > 0 ? ((hi - lo) / lo) * 100 : 99;
}

function checkSignalAtBar(
  strategyId: SetupId,
  candles: CandlePoint[],
  t: number
): boolean {
  if (t < 50) return false;
  const bar = candles[t];
  const prev = candles[t - 1];
  const prev2 = candles[t - 2];
  const dma20 = smaAt(candles, t, 20);
  const dma50 = smaAt(candles, t, 50);
  const avgVol = avgVolAt(candles, t, 20);
  const relVol = avgVol > 0 ? bar.volume / avgVol : 1;
  const chgPct = prev.close > 0 ? ((bar.close - prev.close) / prev.close) * 100 : 0;

  switch (strategyId) {
    case 'vcp_pattern': {
      const w1 = swingRangePct(candles, t - 28, t - 17);
      const w2 = swingRangePct(candles, t - 16, t - 7);
      const w3 = swingRangePct(candles, t - 6, t);
      const recentAvgVol = avgVolAt(candles, t, 5);
      return (
        bar.close > dma50 &&
        dma20 >= dma50 * 0.99 &&
        w1 > w2 &&
        w2 >= w3 * 0.9 &&
        w3 <= 7.5 &&
        recentAvgVol <= avgVol * 1.02
      );
    }
    case 'cup_and_handle': {
      let leftHigh = 0;
      let cupBot = Infinity;
      for (let i = t - 35; i < t - 8; i++) {
        if (candles[i].high > leftHigh) leftHigh = candles[i].high;
        if (candles[i].low < cupBot) cupBot = candles[i].low;
      }
      const cupDepth = leftHigh > 0 ? ((leftHigh - cupBot) / leftHigh) * 100 : 0;
      const handleSpread = swingRangePct(candles, t - 7, t);
      return (
        cupDepth >= 8 &&
        cupDepth <= 28 &&
        handleSpread <= 8 &&
        bar.close >= leftHigh * 0.94 &&
        bar.close > dma50
      );
    }
    case 'rocket_base': {
      const pStart = candles[t - 26].low;
      let pHi = 0;
      for (let i = t - 26; i < t - 8; i++) if (candles[i].high > pHi) pHi = candles[i].high;
      const gain = pStart > 0 ? ((pHi - pStart) / pStart) * 100 : 0;
      const shelf = swingRangePct(candles, t - 8, t);
      return gain >= 12 && shelf <= 7.5 && bar.close > dma20;
    }
    case 'pole_and_flag': {
      let pLo = Infinity;
      let pHi = 0;
      for (let i = t - 13; i < t - 5; i++) {
        if (candles[i].low < pLo) pLo = candles[i].low;
        if (candles[i].high > pHi) pHi = candles[i].high;
      }
      const pole = pLo > 0 ? ((pHi - pLo) / pLo) * 100 : 0;
      const flag = swingRangePct(candles, t - 5, t);
      return pole >= 7.5 && flag <= 6.5 && bar.close > dma20;
    }
    case 'double_breakout': {
      let h20 = 0;
      let h45 = 0;
      for (let i = t - 20; i < t; i++) if (candles[i].high > h20) h20 = candles[i].high;
      for (let i = t - 45; i < t - 20; i++) if (candles[i].high > h45) h45 = candles[i].high;
      return bar.close > Math.max(h20, h45) * 0.995 && relVol >= 1.25 && bar.close > bar.open;
    }
    case 'dma_pullback': {
      const d20 = ((bar.low - dma20) / dma20) * 100;
      const d50 = ((bar.low - dma50) / dma50) * 100;
      const touched = (d20 >= -2 && d20 <= 1.5) || (d50 >= -2 && d50 <= 1.5);
      return dma20 > dma50 && touched && bar.close > bar.open && bar.close >= prev.close;
    }
    case 'darvas_box': {
      const boxSpread = swingRangePct(candles, t - 15, t - 1);
      let boxHi = 0;
      for (let i = t - 15; i < t; i++) if (candles[i].high > boxHi) boxHi = candles[i].high;
      return boxSpread <= 11 && bar.close > dma50 && bar.close >= boxHi * 0.995;
    }
    case 'nr7_inside_bar': {
      const rLast = bar.high - bar.low;
      let min7 = rLast;
      for (let i = t - 6; i <= t; i++) min7 = Math.min(min7, candles[i].high - candles[i].low);
      return (
        rLast <= min7 * 1.03 &&
        bar.high <= prev.high &&
        bar.low >= prev.low &&
        bar.close > dma50
      );
    }
    case 'pdh_breakout': {
      const rng = Math.max(0.01, bar.high - bar.low);
      const str = (bar.close - bar.low) / rng;
      return bar.close > prev.high && str >= 0.65 && bar.close > dma20 && chgPct >= 1.2;
    }
    case 'volume_breakout': {
      return relVol >= 1.7 && chgPct >= 1.5 && bar.close > dma20;
    }
    case 'bullish_consolidation': {
      const spread = swingRangePct(candles, t - 7, t - 1);
      return spread <= 6.5 && bar.close > dma20 && dma20 >= dma50;
    }
    case 'hourly_sideways_breakout': {
      const priorBull =
        prev.open > 0 ? ((prev.close - prev.open) / prev.open) * 100 : 0;
      const prior2Bull =
        prev2.open > 0 ? ((prev2.close - prev2.open) / prev2.open) * 100 : 0;
      const daySpread = bar.low > 0 ? ((bar.high - bar.low) / bar.low) * 100 : 9;
      return Math.max(priorBull, prior2Bull) >= 2.2 && daySpread <= 2.6 && bar.close > dma20;
    }
  }
}

export async function runStrategyBacktest(
  req: BacktestRequest
): Promise<BacktestResponse> {
  const setup = SETUP_DEFINITIONS.find((s) => s.id === req.strategyId) ?? SETUP_DEFINITIONS[0];

  const stopLossPct = Math.max(0.5, Math.min(25, Number(req.stopLossPct) || 3));
  const targetPct = Math.max(1, Math.min(60, Number(req.targetPct) || 7));
  const initialCapital = Math.max(10000, Number(req.capital) || 100000);
  const posSizePct = Math.max(5, Math.min(100, Number(req.positionSizePct) || 20));
  const slippagePct = Math.max(0, Math.min(2, Number(req.slippagePct) || 0.1));
  const brokeragePct = Math.max(0, Math.min(1, Number(req.brokeragePct) || 0.12));

  const charts = await Promise.all(
    BACKTEST_UNIVERSE.map(async (sym) => ({
      symbol: sym,
      chart: await getYahooChartCached(sym, '2y', '1d', 'history2y'),
    }))
  );

  const validSeries = charts
    .filter((item) => item.chart && item.chart.closes.length >= 60)
    .map((item) => ({
      symbol: item.symbol,
      candles: chartToCandles(item.chart, false),
    }));

  const rawTrades: BacktestTrade[] = [];

  for (const series of validSeries) {
    const candles = series.candles;
    let cooldownUntil = 0;

    for (let t = 50; t < candles.length - 2; t++) {
      if (t < cooldownUntil) continue;
      const barDate = candles[t].date;
      if (req.startDate && barDate < req.startDate) continue;
      if (req.endDate && barDate > req.endDate) break;

      const matched = checkSignalAtBar(setup.id, candles, t);
      if (!matched) continue;

      const signalBar = candles[t];
      const nextBar = candles[t + 1];

      let entryPrice = 0;
      if (req.entryCondition === 'BREAKOUT_TRIGGER') {
        const triggerLevel = signalBar.high * 1.001;
        if (nextBar.high < triggerLevel) {
          continue; // Breakout did not trigger next day — realistic skip
        }
        entryPrice = Math.max(nextBar.open, triggerLevel) * (1 + slippagePct / 100);
      } else {
        entryPrice = nextBar.open * (1 + slippagePct / 100);
      }

      if (entryPrice <= 0) continue;

      const allocCapital = initialCapital * (posSizePct / 100);
      const qty = Math.max(1, Math.floor(allocCapital / entryPrice));
      const slPrice = entryPrice * (1 - stopLossPct / 100);
      const tgtPrice = entryPrice * (1 + targetPct / 100);
      const riskPerShare = Math.max(0.1, entryPrice - slPrice);

      let exitPrice = entryPrice;
      let exitDate = nextBar.date;
      let exitReason: BacktestTrade['exitReason'] = 'TIME_EXIT';
      let exitBarIdx = Math.min(candles.length - 1, t + 10);

      for (let hold = t + 1; hold <= Math.min(candles.length - 1, t + 10); hold++) {
        const b = candles[hold];
        // Realistic worst-case intraday ordering: check gap-down open or low <= SL before target
        if (b.open <= slPrice) {
          exitPrice = b.open * (1 - slippagePct / 100);
          exitDate = b.date;
          exitReason = 'STOP_LOSS';
          exitBarIdx = hold;
          break;
        }
        if (b.low <= slPrice) {
          exitPrice = slPrice * (1 - slippagePct / 100);
          exitDate = b.date;
          exitReason = 'STOP_LOSS';
          exitBarIdx = hold;
          break;
        }
        if (b.high >= tgtPrice) {
          exitPrice = tgtPrice * (1 - slippagePct / 100);
          exitDate = b.date;
          exitReason = 'TARGET';
          exitBarIdx = hold;
          break;
        }
        if (hold === Math.min(candles.length - 1, t + 10)) {
          exitPrice = b.close * (1 - slippagePct / 100);
          exitDate = b.date;
          exitReason = 'TIME_EXIT';
          exitBarIdx = hold;
        }
      }

      const grossPnl = (exitPrice - entryPrice) * qty;
      const turnover = (entryPrice + exitPrice) * qty;
      const charges = turnover * (brokeragePct / 100);
      const netPnl = grossPnl - charges;
      const returnPct = ((exitPrice - entryPrice) / entryPrice) * 100;
      const rMultiple = (exitPrice - entryPrice) / riskPerShare;

      rawTrades.push({
        symbol: series.symbol,
        entryDate: nextBar.date,
        exitDate,
        entryPrice: round2(entryPrice),
        exitPrice: round2(exitPrice),
        qty,
        grossPnl: round2(grossPnl),
        chargesAndSlippage: round2(charges),
        netPnl: round2(netPnl),
        returnPct: round2(returnPct),
        rMultiple: round2(rMultiple),
        exitReason,
      });

      cooldownUntil = exitBarIdx + 2;
    }
  }

  // Chronological equity curve
  const orderedTrades = [...rawTrades].sort((a, b) =>
    a.exitDate.localeCompare(b.exitDate)
  );

  let equity = initialCapital;
  let peakEquity = initialCapital;
  let maxDrawdownPct = 0;

  const equityCurve: { date: string; equity: number }[] = [
    {
      date: orderedTrades[0]?.entryDate ?? req.startDate,
      equity: round2(initialCapital),
    },
  ];

  for (const tr of orderedTrades) {
    equity += tr.netPnl;
    if (equity > peakEquity) peakEquity = equity;
    const dd = peakEquity > 0 ? ((peakEquity - equity) / peakEquity) * 100 : 0;
    if (dd > maxDrawdownPct) maxDrawdownPct = dd;
    equityCurve.push({
      date: tr.exitDate,
      equity: round2(equity),
    });
  }

  const wins = orderedTrades.filter((t) => t.netPnl > 0);
  const losses = orderedTrades.filter((t) => t.netPnl <= 0);
  const grossWins = wins.reduce((s, t) => s + t.netPnl, 0);
  const grossLosses = Math.abs(losses.reduce((s, t) => s + t.netPnl, 0));
  const netReturnRs = equity - initialCapital;
  const averageR = orderedTrades.length
    ? round2(
        orderedTrades.reduce((s, t) => s + t.rMultiple, 0) / orderedTrades.length
      )
    : 0;

  return {
    strategyName: setup.name,
    dataQuality: validSeries.length > 0 ? 'HISTORICAL' : 'DEMO',
    universeTested: validSeries.length,
    dateRange: { start: req.startDate, end: req.endDate },
    summary: {
      totalTrades: orderedTrades.length,
      wins: wins.length,
      losses: losses.length,
      winRatePct: orderedTrades.length
        ? round2((wins.length / orderedTrades.length) * 100)
        : 0,
      netReturnRs: round2(netReturnRs),
      netReturnPct: round2((netReturnRs / initialCapital) * 100),
      profitFactor:
        grossLosses > 0
          ? round2(grossWins / grossLosses)
          : grossWins > 0
            ? 99
            : 0,
      maxDrawdownPct: round2(maxDrawdownPct),
      averageR,
    },
    equityCurve,
    trades: orderedTrades.reverse().slice(0, 120),
    limitations: [
      `Tested across ${validSeries.length} liquid NSE equities over delayed/historical daily OHLCV bars (not tick-by-tick intraday order book data).`,
      'Strict walk-forward rule: pattern conditions are computed only through day t close; entries execute on day t+1 open or intraday trigger without look-ahead bias.',
      'Conservative conflict ordering assumes stop loss is hit before target if both prices fall within the same daily candle range.',
      'Delisted stocks are excluded (survivorship bias present in current index-constituent basket); past backtest returns do not guarantee future performance.',
    ],
  };
}
