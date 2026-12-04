import { useMemo, useState } from 'react';
import type { CandlePoint } from '../types/market';
import { formatPriceINR, formatVolume } from '../utils/formatters';

interface CandlestickChartProps {
  candles: CandlePoint[];
  entryLow?: number;
  entryHigh?: number;
  stopLoss?: number;
  target?: number;
  breakoutLevel?: number;
  height?: number;
  title?: string;
}

export function CandlestickChart({
  candles,
  entryLow,
  entryHigh,
  stopLoss,
  target,
  breakoutLevel,
  height = 240,
  title,
}: CandlestickChartProps) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const visible = useMemo(() => candles.slice(-45), [candles]);

  const hasDma50 = useMemo(() => visible.some((c) => typeof c.dma50 === 'number'), [visible]);
  const hasDma200 = useMemo(() => visible.some((c) => typeof c.dma200 === 'number'), [visible]);

  const metrics = useMemo(() => {
    if (!visible.length) return null;
    const prices = visible.flatMap((c) => {
      const arr = [c.high, c.low];
      if (c.dma20) arr.push(c.dma20);
      if (c.dma50) arr.push(c.dma50);
      return arr;
    });
    if (stopLoss && stopLoss > 0) prices.push(stopLoss);
    if (target && target > 0) prices.push(target);
    if (entryHigh && entryHigh > 0) prices.push(entryHigh);
    if (breakoutLevel && breakoutLevel > 0) prices.push(breakoutLevel);

    const rawMin = Math.min(...prices);
    const rawMax = Math.max(...prices);
    const pad = Math.max(0.5, (rawMax - rawMin) * 0.08);
    const minPrice = rawMin - pad;
    const maxPrice = rawMax + pad;
    const maxVol = Math.max(...visible.map((c) => c.volume), 1);

    return { minPrice, maxPrice, maxVol };
  }, [visible, stopLoss, target, entryHigh, breakoutLevel]);

  if (!metrics || visible.length === 0) {
    return (
      <div className="h-48 rounded-xl bg-[#090D16] border border-slate-800/80 flex items-center justify-center text-xs text-slate-500">
        No chart bars available for this timeframe
      </div>
    );
  }

  const width = 680;
  const chartHeight = height;
  const priceAreaBottom = chartHeight - 44;
  const volAreaTop = chartHeight - 36;
  const volAreaHeight = 30;
  const padLeft = 8;
  const padRight = 68;
  const plotWidth = width - padLeft - padRight;
  const step = plotWidth / visible.length;
  const candleWidth = Math.max(3, Math.min(10, step * 0.62));

  const yForPrice = (price: number) => {
    const ratio = (price - metrics.minPrice) / Math.max(0.01, metrics.maxPrice - metrics.minPrice);
    return priceAreaBottom - ratio * (priceAreaBottom - 16);
  };

  const buildLinePoints = (key: 'dma20' | 'dma50' | 'dma200') =>
    visible
      .map((c, idx) => {
        const val = c[key];
        if (!val) return null;
        const x = padLeft + idx * step + step / 2;
        const y = yForPrice(val);
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .filter(Boolean)
      .join(' ');

  const dma20Points = buildLinePoints('dma20');
  const dma50Points = buildLinePoints('dma50');
  const dma200Points = buildLinePoints('dma200');
  const activeCandle = hoverIdx !== null ? visible[hoverIdx] : visible[visible.length - 1];

  return (
    <div className="w-full bg-[#090D16] border border-slate-800/80 rounded-xl p-3 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 text-slate-300 font-medium">
          {title && <span>{title}</span>}
          <span className="text-slate-500 font-mono-num">{activeCandle.date}</span>
        </div>
        <div className="flex flex-wrap items-center gap-3 font-mono-num text-[11px] text-slate-300">
          <span>O {formatPriceINR(activeCandle.open)}</span>
          <span>H {formatPriceINR(activeCandle.high)}</span>
          <span>L {formatPriceINR(activeCandle.low)}</span>
          <span className={activeCandle.close >= activeCandle.open ? 'text-emerald-400' : 'text-red-400'}>
            C {formatPriceINR(activeCandle.close)}
          </span>
          <span className="text-slate-400">Vol {formatVolume(activeCandle.volume)}</span>
        </div>
      </div>

      <div className="relative w-full overflow-hidden">
        <svg
          viewBox={`0 0 ${width} ${chartHeight}`}
          className="w-full h-auto select-none touch-pan-y"
          onMouseLeave={() => setHoverIdx(null)}
        >
          {[0, 0.33, 0.66, 1].map((r) => {
            const p = metrics.minPrice + r * (metrics.maxPrice - metrics.minPrice);
            const y = yForPrice(p);
            return (
              <g key={r}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  stroke="#1E293B"
                  strokeDasharray="2 4"
                  strokeWidth="1"
                />
                <text
                  x={width - padRight + 6}
                  y={y + 3}
                  fill="#64748B"
                  fontSize="10"
                  fontFamily="JetBrains Mono, monospace"
                >
                  {p >= 1000 ? Math.round(p) : p.toFixed(1)}
                </text>
              </g>
            );
          })}

          {entryLow && entryHigh && entryHigh >= entryLow && (
            <rect
              x={padLeft}
              y={yForPrice(entryHigh)}
              width={plotWidth}
              height={Math.max(2, yForPrice(entryLow) - yForPrice(entryHigh))}
              fill="#38BDF8"
              fillOpacity="0.12"
            />
          )}

          {breakoutLevel && breakoutLevel > 0 && (
            <line
              x1={padLeft}
              y1={yForPrice(breakoutLevel)}
              x2={width - padRight}
              y2={yForPrice(breakoutLevel)}
              stroke="#F59E0B"
              strokeDasharray="3 3"
              strokeWidth="1.1"
            />
          )}

          {target && target > 0 && (
            <g>
              <line
                x1={padLeft}
                y1={yForPrice(target)}
                x2={width - padRight}
                y2={yForPrice(target)}
                stroke="#10B981"
                strokeDasharray="4 3"
                strokeWidth="1.2"
              />
              <text
                x={width - padRight + 6}
                y={yForPrice(target) + 3}
                fill="#10B981"
                fontSize="10"
                fontFamily="JetBrains Mono, monospace"
              >
                T {Math.round(target)}
              </text>
            </g>
          )}

          {stopLoss && stopLoss > 0 && (
            <g>
              <line
                x1={padLeft}
                y1={yForPrice(stopLoss)}
                x2={width - padRight}
                y2={yForPrice(stopLoss)}
                stroke="#EF4444"
                strokeDasharray="4 3"
                strokeWidth="1.2"
              />
              <text
                x={width - padRight + 6}
                y={yForPrice(stopLoss) + 3}
                fill="#EF4444"
                fontSize="10"
                fontFamily="JetBrains Mono, monospace"
              >
                SL {Math.round(stopLoss)}
              </text>
            </g>
          )}

          {dma200Points && (
            <polyline fill="none" stroke="#94A3B8" strokeWidth="1.2" strokeOpacity="0.65" points={dma200Points} />
          )}
          {dma50Points && (
            <polyline fill="none" stroke="#A78BFA" strokeWidth="1.3" strokeOpacity="0.8" points={dma50Points} />
          )}
          {dma20Points && (
            <polyline fill="none" stroke="#38BDF8" strokeWidth="1.4" strokeOpacity="0.85" points={dma20Points} />
          )}

          {visible.map((c, idx) => {
            const xCenter = padLeft + idx * step + step / 2;
            const isUp = c.close >= c.open;
            const color = isUp ? '#10B981' : '#EF4444';
            const yHigh = yForPrice(c.high);
            const yLow = yForPrice(c.low);
            const yOpen = yForPrice(c.open);
            const yClose = yForPrice(c.close);
            const bodyTop = Math.min(yOpen, yClose);
            const bodyH = Math.max(2, Math.abs(yClose - yOpen));
            const volH = Math.max(2, (c.volume / metrics.maxVol) * volAreaHeight);

            return (
              <g
                key={c.date + idx}
                onMouseEnter={() => setHoverIdx(idx)}
                onClick={() => setHoverIdx(idx)}
                className="cursor-crosshair"
              >
                {hoverIdx === idx && (
                  <line
                    x1={xCenter}
                    y1={10}
                    x2={xCenter}
                    y2={chartHeight - 4}
                    stroke="#334155"
                    strokeWidth="1"
                  />
                )}
                <line x1={xCenter} y1={yHigh} x2={xCenter} y2={yLow} stroke={color} strokeWidth="1.2" />
                <rect
                  x={xCenter - candleWidth / 2}
                  y={bodyTop}
                  width={candleWidth}
                  height={bodyH}
                  fill={color}
                  rx="1"
                />
                <rect
                  x={xCenter - candleWidth / 2}
                  y={volAreaTop + (volAreaHeight - volH)}
                  width={candleWidth}
                  height={volH}
                  fill={color}
                  fillOpacity="0.35"
                />
                <rect x={padLeft + idx * step} y={0} width={step} height={chartHeight} fill="transparent" />
              </g>
            );
          })}
        </svg>
      </div>

      <div className="flex flex-wrap items-center gap-4 text-[11px] text-slate-400">
        {dma20Points && (
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-0.5 bg-sky-400 inline-block" />
            20 DMA
          </span>
        )}
        {hasDma50 && (
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-0.5 bg-violet-400 inline-block" />
            50 DMA
          </span>
        )}
        {hasDma200 && (
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-0.5 bg-slate-400 inline-block" />
            200 DMA
          </span>
        )}
        {breakoutLevel && breakoutLevel > 0 && (
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-0.5 bg-amber-400 inline-block" />
            Pivot
          </span>
        )}
        {stopLoss && stopLoss > 0 && (
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-0.5 bg-red-500 inline-block" />
            Stop Loss
          </span>
        )}
        {target && target > 0 && (
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-0.5 bg-emerald-500 inline-block" />
            Target
          </span>
        )}
      </div>
    </div>
  );
}
