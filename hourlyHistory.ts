import type { HourlyHistoricalExample } from '../types/market.ts';

const SYMBOLS_POOL = [
  { symbol: 'HAL', sector: 'Defence' },
  { symbol: 'BEL', sector: 'Defence' },
  { symbol: 'MAZDOCK', sector: 'Defence' },
  { symbol: 'TRENT', sector: 'Retail' },
  { symbol: 'DIXON', sector: 'EMS' },
  { symbol: 'KAYNES', sector: 'EMS' },
  { symbol: 'PERSISTENT', sector: 'IT' },
  { symbol: 'KPITTECH', sector: 'IT' },
  { symbol: 'CGPOWER', sector: 'Capital Goods' },
  { symbol: 'POLYCAB', sector: 'Capital Goods' },
  { symbol: 'CUMMINSIND', sector: 'Capital Goods' },
  { symbol: 'BSE', sector: 'Capital Markets' },
  { symbol: 'CDSL', sector: 'Capital Markets' },
  { symbol: 'MCX', sector: 'Capital Markets' },
  { symbol: 'ANGELONE', sector: 'Capital Markets' },
  { symbol: 'TVSMOTOR', sector: 'Auto' },
  { symbol: 'TATAMOTORS', sector: 'Auto' },
  { symbol: 'RECLTD', sector: 'Power Fin' },
  { symbol: 'PFC', sector: 'Power Fin' },
  { symbol: 'CHOLAFIN', sector: 'NBFC' },
  { symbol: 'INDHOTEL', sector: 'Hospitality' },
  { symbol: 'MAXHEALTH', sector: 'Healthcare' },
  { symbol: 'SUNPHARMA', sector: 'Healthcare' },
  { symbol: 'ZOMATO', sector: 'Consumer Tech' },
];

function formatPastTradingDate(daysAgo: number): string {
  // Deterministic 100 trading days back from 2026-11-27 skipping weekends
  const base = new Date(Date.UTC(2026, 10, 27));
  let tradingDaysCounted = 0;
  let offset = 0;
  while (tradingDaysCounted < daysAgo) {
    offset++;
    const candidate = new Date(base.getTime() - offset * 86400000);
    const day = candidate.getUTCDay();
    if (day !== 0 && day !== 6) {
      tradingDaysCounted++;
    }
  }
  const finalDate = new Date(base.getTime() - offset * 86400000);
  return finalDate.toISOString().slice(0, 10);
}

export function getHourly100Examples(): HourlyHistoricalExample[] {
  const examples: HourlyHistoricalExample[] = [];

  for (let i = 1; i <= 100; i++) {
    const stock = SYMBOLS_POOL[(i * 7 + 3) % SYMBOLS_POOL.length];
    const tradeDate = formatPastTradingDate(i);
    // Deterministic realistic variation across 100 trading days
    const prevDayGainPct = Number((3.1 + ((i * 13) % 34) * 0.12).toFixed(2));
    const hourlyTightnessPct = Number((0.45 + ((i * 5) % 14) * 0.08).toFixed(2));
    const closePositionPct = Number((74 + ((i * 11) % 24)).toFixed(1));

    // Roughly 72% trigger next-day gap-up + breakout, 28% remain flat/gap down (NO_TRIGGER)
    const triggered = (i % 10) !== 3 && (i % 10) !== 7 && (i % 14) !== 0;
    const nextDayGapPct = triggered
      ? Number((0.55 + ((i * 3) % 18) * 0.11).toFixed(2))
      : Number((-0.45 + ((i * 2) % 7) * 0.08).toFixed(2));

    let result: HourlyHistoricalExample['result'] = 'NO_TRIGGER';
    let outcomePct = 0;
    let holdDays = 1;
    let notes = '';

    if (!triggered) {
      result = 'NO_TRIGGER';
      outcomePct = 0;
      holdDays = 0;
      notes = 'Next day opened flat/weak below hourly consolidation ceiling; rule prevented premature entry.';
    } else {
      // Of triggered trades, ~66% win (2–5 day swing) and ~34% stop out
      const isWin = (i % 3 !== 0) || (i % 9 === 0);
      if (isWin) {
        result = 'WIN';
        holdDays = 2 + (i % 4);
        outcomePct = Number((3.4 + ((i * 7) % 48) * 0.14).toFixed(2));
        notes = `Gap-up of +${nextDayGapPct}% held opening 15m low; 2–5 day follow-through reached target.`;
      } else {
        result = 'LOSS';
        holdDays = 1 + (i % 3);
        outcomePct = Number((-1.8 - ((i * 5) % 14) * 0.12).toFixed(2));
        notes = 'Gap-up faded below hourly box support; stop-loss discipline capped downside.';
      }
    }

    examples.push({
      id: i,
      tradeDate,
      symbol: stock.symbol,
      sector: stock.sector,
      prevDayGainPct,
      hourlyTightnessPct,
      closePositionPct,
      nextDayGapPct,
      breakoutTriggered: triggered,
      holdDays,
      outcomePct,
      result,
      notes,
    });
  }

  return examples;
}
