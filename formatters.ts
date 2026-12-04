import type { DataQuality } from '../types/market';
import type { MarginType } from '../types/user';

export function formatINR(amount: number, showSign = false): string {
  const abs = Math.abs(amount);
  const formatted = abs.toLocaleString('en-IN', {
    minimumFractionDigits: abs > 0 && abs < 100 && !Number.isInteger(abs) ? 2 : 0,
    maximumFractionDigits: 2,
  });
  if (amount < 0) return `-₹${formatted}`;
  if (showSign && amount > 0) return `+₹${formatted}`;
  return `₹${formatted}`;
}

export function formatPriceINR(price: number): string {
  return `₹${price.toLocaleString('en-IN', {
    minimumFractionDigits: price < 500 ? 1 : 0,
    maximumFractionDigits: 2,
  })}`;
}

export function formatPct(val: number, showSign = true): string {
  const fixed = val.toFixed(2);
  if (showSign && val > 0) return `+${fixed}%`;
  return `${fixed}%`;
}

export function formatVolume(vol: number): string {
  if (vol >= 10000000) return `${(vol / 10000000).toFixed(2)} Cr`;
  if (vol >= 100000) return `${(vol / 100000).toFixed(2)} L`;
  if (vol >= 1000) return `${(vol / 1000).toFixed(1)} K`;
  return String(vol);
}

export function formatDataQualityLabel(q: DataQuality): string {
  switch (q) {
    case 'LIVE':
      return 'LIVE';
    case 'DELAYED':
      return 'DELAYED (~15m)';
    case 'HISTORICAL':
      return 'HISTORICAL';
    case 'DEMO':
      return 'DEMO MODE';
    case 'DISCONNECTED':
      return 'Market Data Not Connected';
  }
}

export function estimateDeliveryCharges(
  entryPrice: number,
  exitPrice: number,
  quantity: number,
  marginType: MarginType = 'CASH',
  estimatedHoldDays = 4
): number {
  if (entryPrice <= 0 || quantity <= 0) return 0;
  const effectiveExit = exitPrice > 0 ? exitPrice : entryPrice;
  const buyVal = entryPrice * quantity;
  const sellVal = effectiveExit * quantity;
  const turnover = buyVal + sellVal;
  // Indian NSE delivery / MTF estimate: STT (0.1% each side), stamp, exchange + SEBI + DP + GST
  const stt = turnover * 0.001;
  const stamp = buyVal * 0.00015;
  const exchangeTxn = turnover * 0.0000322;
  const dpAndGst = exitPrice > 0 ? 18.5 : 0;
  // MTF typically funds ~75% of position at ~14-18% p.a. + pledge charges (~₹40)
  const mtfInterest =
    marginType === 'MTF'
      ? buyVal * 0.75 * (0.16 / 365) * Math.max(1, estimatedHoldDays) + 40
      : 0;
  return Math.round((stt + stamp + exchangeTxn + dpAndGst + mtfInterest) * 100) / 100;
}

export function calculateRMultiple(
  entryPrice: number,
  exitPrice: number,
  stopLoss: number
): number {
  if (entryPrice <= 0 || exitPrice <= 0 || stopLoss <= 0 || entryPrice <= stopLoss) {
    return 0;
  }
  const risk = entryPrice - stopLoss;
  return Math.round(((exitPrice - entryPrice) / risk) * 100) / 100;
}

export function calculateJournalPnl(params: {
  entryPrice: number;
  exitPrice: number;
  quantity: number;
  partialExitQty: number;
  partialExitPrice: number;
  charges: number;
  beforeCapital: number;
  status: 'OPEN' | 'PARTIAL' | 'CLOSED';
}): { grossPnl: number; netPnl: number; afterCapital: number } {
  const {
    entryPrice,
    exitPrice,
    quantity,
    partialExitQty,
    partialExitPrice,
    charges,
    beforeCapital,
    status,
  } = params;

  let gross = 0;
  const safePartialQty = Math.min(Math.max(0, partialExitQty), quantity);

  if (status === 'OPEN') {
    gross = 0;
  } else if (status === 'PARTIAL') {
    if (safePartialQty > 0 && partialExitPrice > 0) {
      gross = (partialExitPrice - entryPrice) * safePartialQty;
    }
  } else {
    const remainingQty = Math.max(0, quantity - safePartialQty);
    const partialGain =
      safePartialQty > 0 && partialExitPrice > 0
        ? (partialExitPrice - entryPrice) * safePartialQty
        : 0;
    const finalExitPrice = exitPrice > 0 ? exitPrice : entryPrice;
    const remainingGain = remainingQty > 0 ? (finalExitPrice - entryPrice) * remainingQty : 0;
    gross = partialGain + remainingGain;
  }

  const grossPnl = Math.round(gross * 100) / 100;
  const netPnl = Math.round((grossPnl - Math.max(0, charges)) * 100) / 100;
  const afterCapital = Math.round((Math.max(0, beforeCapital) + netPnl) * 100) / 100;

  return { grossPnl, netPnl, afterCapital };
}
