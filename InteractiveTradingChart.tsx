import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CandlePoint } from '../types/market';
import { formatPriceINR, formatVolume } from '../utils/formatters';

export type ChartTimeframe = '60m' | '1H' | '15m' | '5m' | '1D' | '1W';

export type ChartTool =
  | 'pan'
  | 'crosshair'
  | 'trendline'
  | 'hline'
  | 'support'
  | 'resistance'
  | 'long'
  | 'short';

export interface ChartDrawingPoint {
  index: number;
  price: number;
}

export type ChartDrawing =
  | {
      id: string;
      type: 'trendline';
      p1: ChartDrawingPoint;
      p2: ChartDrawingPoint;
    }
  | {
      id: string;
      type: 'hline' | 'support' | 'resistance';
      price: number;
    }
  | {
      id: string;
      type: 'long' | 'short';
      startIndex: number;
      endIndex: number;
      entry: number;
      stopLoss: number;
      target: number;
    };

export interface ChartScannerOverlay {
  setupName?: string;
  entryLow?: number;
  entryHigh?: number;
  stopLoss?: number;
  target?: number;
  breakoutLevel?: number;
}

interface InteractiveTradingChartProps {
  candles: CandlePoint[];
  symbol: string;
  timeframe: ChartTimeframe;
  activeTool: ChartTool;
  drawings: ChartDrawing[];
  selectedDrawingId: string | null;
  onAddDrawing: (drawing: ChartDrawing) => void;
  onUpdateDrawing: (drawing: ChartDrawing) => void;
  onSelectDrawing: (id: string | null) => void;
  onToolComplete?: () => void;
  showDmas: boolean;
  scannerOverlay?: ChartScannerOverlay | null;
  showScannerOverlay: boolean;
  zoomSignal?: { seq: number; delta: number; reset?: boolean };
}

function roundTick(price: number): number {
  return Math.round(price * 20) / 20;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function distanceToSegment(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  if (dx === 0 && dy === 0) return Math.hypot(px - x1, py - y1);
  const t = clamp(((px - x1) * dx + (py - y1) * dy) / (dx * dx + dy * dy), 0, 1);
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

export function InteractiveTradingChart({
  candles,
  symbol,
  timeframe,
  activeTool,
  drawings,
  selectedDrawingId,
  onAddDrawing,
  onUpdateDrawing,
  onSelectDrawing,
  onToolComplete,
  showDmas,
  scannerOverlay,
  showScannerOverlay,
  zoomSignal,
}: InteractiveTradingChartProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [canvasSize, setCanvasSize] = useState({ width: 360, height: 420 });
  const [visibleCount, setVisibleCount] = useState<number>(60);
  const [rightIndex, setRightIndex] = useState<number>(Math.max(0, candles.length - 1));
  const [crosshairIdx, setCrosshairIdx] = useState<number | null>(null);
  const [crosshairY, setCrosshairY] = useState<number | null>(null);
  const [draftTrendStart, setDraftTrendStart] = useState<ChartDrawingPoint | null>(null);
  const [pointerPreview, setPointerPreview] = useState<ChartDrawingPoint | null>(null);

  // Reset viewport nicely whenever symbol/timeframe changes
  useEffect(() => {
    const len = candles.length;
    setVisibleCount(clamp(Math.min(len || 50, 65), 14, Math.max(len, 65)));
    setRightIndex(Math.max(0, len - 1));
    setCrosshairIdx(null);
    setCrosshairY(null);
    setDraftTrendStart(null);
    setPointerPreview(null);
  }, [symbol, timeframe, candles.length]);

  // Support external zoom + / - / reset buttons
  useEffect(() => {
    if (!zoomSignal || zoomSignal.seq === 0) return;
    if (zoomSignal.reset) {
      setVisibleCount(clamp(Math.min(candles.length || 50, 65), 14, Math.max(candles.length, 65)));
      setRightIndex(Math.max(0, candles.length - 1));
      return;
    }
    setVisibleCount((prev) => clamp(prev + zoomSignal.delta, 12, Math.max(candles.length, 40)));
  }, [zoomSignal, candles.length]);

  // ResizeObserver for crisp DPR rendering across mobile portrait/landscape & fullscreen
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 40 && rect.height > 80) {
        setCanvasSize({ width: Math.floor(rect.width), height: Math.floor(rect.height) });
      }
    };
    update();
    const obs = new ResizeObserver(update);
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  const layout = useMemo(() => {
    const padLeft = 8;
    const padRight = canvasSize.width < 460 ? 58 : 68;
    const padTop = 10;
    const timeAxisHeight = 22;
    const plotWidth = Math.max(60, canvasSize.width - padLeft - padRight);
    const usableHeight = Math.max(120, canvasSize.height - padTop - timeAxisHeight);
    const volHeight = Math.max(42, Math.round(usableHeight * 0.19));
    const volGap = 8;
    const priceHeight = Math.max(80, usableHeight - volHeight - volGap);
    const priceBottom = padTop + priceHeight;
    const volTop = priceBottom + volGap;
    const volBottom = volTop + volHeight;

    const totalLen = candles.length;
    const safeVisible = clamp(visibleCount, 12, Math.max(totalLen, 12));
    const maxRight = Math.max(0, totalLen - 1 + Math.round(safeVisible * 0.2));
    const minRight = Math.min(maxRight, Math.max(0, Math.min(totalLen - 1, safeVisible - 4)));
    const clampedRight = clamp(rightIndex, minRight, maxRight);
    const startIndex = clampedRight - safeVisible + 1;
    const step = plotWidth / safeVisible;

    let minPrice = Infinity;
    let maxPrice = -Infinity;
    let maxVol = 1;

    const visStart = Math.max(0, Math.floor(startIndex));
    const visEnd = Math.min(totalLen - 1, Math.ceil(clampedRight));

    for (let i = visStart; i <= visEnd; i++) {
      const c = candles[i];
      if (!c) continue;
      if (c.low < minPrice) minPrice = c.low;
      if (c.high > maxPrice) maxPrice = c.high;
      if (c.volume > maxVol) maxVol = c.volume;
      if (showDmas) {
        if (typeof c.dma20 === 'number') {
          minPrice = Math.min(minPrice, c.dma20);
          maxPrice = Math.max(maxPrice, c.dma20);
        }
        if (typeof c.dma50 === 'number') {
          minPrice = Math.min(minPrice, c.dma50);
          maxPrice = Math.max(maxPrice, c.dma50);
        }
      }
    }

    if (showScannerOverlay && scannerOverlay) {
      if (scannerOverlay.stopLoss && scannerOverlay.stopLoss > 0) {
        minPrice = Math.min(minPrice, scannerOverlay.stopLoss);
      }
      if (scannerOverlay.target && scannerOverlay.target > 0) {
        maxPrice = Math.max(maxPrice, scannerOverlay.target);
      }
    }

    // Also include visible long/short positions in scale so SL/Target stay readable
    for (const d of drawings) {
      if (d.type === 'long' || d.type === 'short') {
        if (d.endIndex >= visStart && d.startIndex <= visEnd) {
          minPrice = Math.min(minPrice, d.entry, d.stopLoss, d.target);
          maxPrice = Math.max(maxPrice, d.entry, d.stopLoss, d.target);
        }
      }
    }

    if (!Number.isFinite(minPrice) || !Number.isFinite(maxPrice)) {
      minPrice = 90;
      maxPrice = 110;
    }
    const pad = Math.max(0.25, (maxPrice - minPrice) * 0.09);
    minPrice -= pad;
    maxPrice += pad;

    return {
      padLeft,
      padRight,
      padTop,
      plotWidth,
      priceHeight,
      priceBottom,
      volTop,
      volBottom,
      volHeight,
      safeVisible,
      startIndex,
      clampedRight,
      step,
      minPrice,
      maxPrice,
      maxVol,
    };
  }, [
    canvasSize,
    candles,
    visibleCount,
    rightIndex,
    showDmas,
    scannerOverlay,
    showScannerOverlay,
    drawings,
  ]);

  const indexToX = useCallback(
    (idx: number) => layout.padLeft + (idx - layout.startIndex) * layout.step + layout.step / 2,
    [layout]
  );

  const xToIndex = useCallback(
    (x: number) => layout.startIndex + (x - layout.padLeft - layout.step / 2) / layout.step,
    [layout]
  );

  const priceToY = useCallback(
    (price: number) => {
      const ratio = (price - layout.minPrice) / Math.max(0.01, layout.maxPrice - layout.minPrice);
      return layout.priceBottom - ratio * layout.priceHeight;
    },
    [layout]
  );

  const yToPrice = useCallback(
    (y: number) => {
      const ratio = (layout.priceBottom - y) / Math.max(1, layout.priceHeight);
      return roundTick(layout.minPrice + ratio * (layout.maxPrice - layout.minPrice));
    },
    [layout]
  );

  // Canvas draw loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.floor(canvasSize.width * dpr);
    canvas.height = Math.floor(canvasSize.height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // 1. Background
    ctx.fillStyle = '#090D16';
    ctx.fillRect(0, 0, canvasSize.width, canvasSize.height);

    if (candles.length === 0) return;

    const plotRight = canvasSize.width - layout.padRight;

    // 2. Price gridlines & right Y-axis labels
    ctx.font = '10px "JetBrains Mono", monospace';
    const gridSteps = 5;
    for (let s = 0; s <= gridSteps; s++) {
      const ratio = s / gridSteps;
      const p = layout.minPrice + ratio * (layout.maxPrice - layout.minPrice);
      const y = priceToY(p);

      ctx.strokeStyle = '#162033';
      ctx.lineWidth = 1;
      ctx.setLineDash([2, 4]);
      ctx.beginPath();
      ctx.moveTo(layout.padLeft, y);
      ctx.lineTo(plotRight, y);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = '#64748B';
      const label = p >= 1000 ? p.toFixed(0) : p.toFixed(2);
      ctx.fillText(label, plotRight + 6, y + 3);
    }

    // 3. Scanner Overlay (optional)
    if (showScannerOverlay && scannerOverlay) {
      if (scannerOverlay.entryLow && scannerOverlay.entryHigh) {
        const yTop = priceToY(scannerOverlay.entryHigh);
        const yBot = priceToY(scannerOverlay.entryLow);
        ctx.fillStyle = 'rgba(56, 189, 248, 0.10)';
        ctx.fillRect(layout.padLeft, yTop, layout.plotWidth, Math.max(2, yBot - yTop));
      }
      if (scannerOverlay.breakoutLevel) {
        const y = priceToY(scannerOverlay.breakoutLevel);
        ctx.strokeStyle = 'rgba(245, 158, 11, 0.8)';
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(layout.padLeft, y);
        ctx.lineTo(plotRight, y);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      if (scannerOverlay.stopLoss) {
        const y = priceToY(scannerOverlay.stopLoss);
        ctx.strokeStyle = 'rgba(239, 68, 68, 0.75)';
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.moveTo(layout.padLeft, y);
        ctx.lineTo(plotRight, y);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      if (scannerOverlay.target) {
        const y = priceToY(scannerOverlay.target);
        ctx.strokeStyle = 'rgba(16, 185, 129, 0.75)';
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.moveTo(layout.padLeft, y);
        ctx.lineTo(plotRight, y);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }

    // 4. Clip plot region for candles, DMAs & drawings
    ctx.save();
    ctx.beginPath();
    ctx.rect(layout.padLeft, layout.padTop, layout.plotWidth, layout.priceHeight);
    ctx.clip();

    // Long / Short position shaded boxes (under candles)
    for (const d of drawings) {
      if (d.type !== 'long' && d.type !== 'short') continue;
      const x1 = indexToX(d.startIndex);
      const x2 = indexToX(d.endIndex);
      const bx = Math.min(x1, x2);
      const bw = Math.max(28, Math.abs(x2 - x1));
      const yEntry = priceToY(d.entry);
      const ySl = priceToY(d.stopLoss);
      const yTgt = priceToY(d.target);
      const isSelected = d.id === selectedDrawingId;

      // Profit zone
      const profitTop = Math.min(yEntry, yTgt);
      const profitH = Math.max(4, Math.abs(yTgt - yEntry));
      ctx.fillStyle = isSelected ? 'rgba(16, 185, 129, 0.25)' : 'rgba(16, 185, 129, 0.16)';
      ctx.fillRect(bx, profitTop, bw, profitH);

      // Risk / SL zone
      const riskTop = Math.min(yEntry, ySl);
      const riskH = Math.max(4, Math.abs(ySl - yEntry));
      ctx.fillStyle = isSelected ? 'rgba(239, 68, 68, 0.25)' : 'rgba(239, 68, 68, 0.16)';
      ctx.fillRect(bx, riskTop, bw, riskH);

      // Entry / Target / SL edges
      ctx.lineWidth = isSelected ? 1.8 : 1.2;
      ctx.strokeStyle = '#94A3B8';
      ctx.beginPath();
      ctx.moveTo(bx, yEntry);
      ctx.lineTo(bx + bw, yEntry);
      ctx.stroke();

      ctx.strokeStyle = '#10B981';
      ctx.beginPath();
      ctx.moveTo(bx, yTgt);
      ctx.lineTo(bx + bw, yTgt);
      ctx.stroke();

      ctx.strokeStyle = '#EF4444';
      ctx.beginPath();
      ctx.moveTo(bx, ySl);
      ctx.lineTo(bx + bw, ySl);
      ctx.stroke();

      // Handles when selected
      if (isSelected) {
        for (const [hx, hy, col] of [
          [bx + bw / 2, yTgt, '#10B981'],
          [bx + bw / 2, yEntry, '#E2E8F0'],
          [bx + bw / 2, ySl, '#EF4444'],
        ] as const) {
          ctx.fillStyle = col;
          ctx.beginPath();
          ctx.arc(hx, hy, 5, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Live R:R label inside box
      const riskAmt = Math.abs(d.entry - d.stopLoss);
      const rewardAmt = Math.abs(d.target - d.entry);
      const rr = riskAmt > 0 ? rewardAmt / riskAmt : 0;
      const riskPct = d.entry > 0 ? (riskAmt / d.entry) * 100 : 0;
      const rewPct = d.entry > 0 ? (rewardAmt / d.entry) * 100 : 0;

      ctx.fillStyle = '#F8FAFC';
      ctx.font = 'bold 10px "JetBrains Mono", monospace';
      ctx.fillText(
        `${d.type === 'long' ? 'LONG' : 'SHORT'} 1:${rr.toFixed(2)} (+${rewPct.toFixed(1)}% / -${riskPct.toFixed(1)}%)`,
        bx + 4,
        d.type === 'long' ? profitTop + 13 : riskTop + 13
      );
    }

    // 5. DMA Lines
    const visStart = Math.max(0, Math.floor(layout.startIndex) - 1);
    const visEnd = Math.min(candles.length - 1, Math.ceil(layout.clampedRight) + 1);

    if (showDmas) {
      const drawDma = (key: 'dma20' | 'dma50' | 'dma200', color: string) => {
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        let started = false;
        for (let i = visStart; i <= visEnd; i++) {
          const val = candles[i]?.[key];
          if (typeof val !== 'number') continue;
          const x = indexToX(i);
          const y = priceToY(val);
          if (!started) {
            ctx.moveTo(x, y);
            started = true;
          } else {
            ctx.lineTo(x, y);
          }
        }
        ctx.stroke();
      };
      drawDma('dma200', 'rgba(148, 163, 184, 0.65)');
      drawDma('dma50', 'rgba(167, 139, 250, 0.85)');
      drawDma('dma20', 'rgba(56, 189, 248, 0.9)');
    }

    // 6. Candlesticks
    const candleW = clamp(layout.step * 0.66, 2, 16);
    for (let i = visStart; i <= visEnd; i++) {
      const c = candles[i];
      if (!c) continue;
      const x = indexToX(i);
      const isUp = c.close >= c.open;
      const color = isUp ? '#10B981' : '#EF4444';

      const yH = priceToY(c.high);
      const yL = priceToY(c.low);
      const yO = priceToY(c.open);
      const yC = priceToY(c.close);

      ctx.strokeStyle = color;
      ctx.lineWidth = Math.max(1, Math.min(1.8, candleW * 0.22));
      ctx.beginPath();
      ctx.moveTo(x, yH);
      ctx.lineTo(x, yL);
      ctx.stroke();

      const bodyTop = Math.min(yO, yC);
      const bodyH = Math.max(1.5, Math.abs(yC - yO));
      ctx.fillStyle = color;
      ctx.fillRect(x - candleW / 2, bodyTop, candleW, bodyH);
    }

    // 7. Horizontal / Support / Resistance / Trendlines
    for (const d of drawings) {
      const isSelected = d.id === selectedDrawingId;
      if (d.type === 'hline' || d.type === 'support' || d.type === 'resistance') {
        const y = priceToY(d.price);
        ctx.strokeStyle =
          d.type === 'support' ? '#10B981' : d.type === 'resistance' ? '#EF4444' : '#38BDF8';
        ctx.lineWidth = isSelected ? 2.2 : 1.5;
        ctx.setLineDash(d.type === 'hline' ? [] : [6, 4]);
        ctx.beginPath();
        ctx.moveTo(layout.padLeft, y);
        ctx.lineTo(plotRight, y);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.fillStyle =
          d.type === 'support' ? '#10B981' : d.type === 'resistance' ? '#EF4444' : '#38BDF8';
        ctx.font = 'bold 10px "JetBrains Mono", monospace';
        const tag =
          d.type === 'support' ? 'SUP' : d.type === 'resistance' ? 'RES' : 'LINE';
        ctx.fillText(`${tag} ₹${d.price}`, layout.padLeft + 6, y - 5);
      } else if (d.type === 'trendline') {
        const x1 = indexToX(d.p1.index);
        const y1 = priceToY(d.p1.price);
        const x2 = indexToX(d.p2.index);
        const y2 = priceToY(d.p2.price);
        ctx.strokeStyle = isSelected ? '#FBBF24' : '#38BDF8';
        ctx.lineWidth = isSelected ? 2.4 : 1.8;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();

        for (const [px, py] of [
          [x1, y1],
          [x2, y2],
        ]) {
          ctx.fillStyle = '#090D16';
          ctx.strokeStyle = isSelected ? '#FBBF24' : '#38BDF8';
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.arc(px, py, isSelected ? 5 : 3.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
      }
    }

    // 8. In-progress Trendline Preview
    if (draftTrendStart) {
      const x1 = indexToX(draftTrendStart.index);
      const y1 = priceToY(draftTrendStart.price);
      ctx.fillStyle = '#38BDF8';
      ctx.beginPath();
      ctx.arc(x1, y1, 5, 0, Math.PI * 2);
      ctx.fill();

      if (pointerPreview) {
        const x2 = indexToX(pointerPreview.index);
        const y2 = priceToY(pointerPreview.price);
        ctx.strokeStyle = '#38BDF8';
        ctx.setLineDash([4, 4]);
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }

    ctx.restore();

    // 9. Right-Axis Price Tags for Horizontal Drawings & Current LTP
    const lastCandle = candles[candles.length - 1];
    if (lastCandle) {
      const ltpY = clamp(priceToY(lastCandle.close), layout.padTop + 8, layout.priceBottom - 8);
      ctx.fillStyle = lastCandle.close >= lastCandle.open ? '#059669' : '#DC2626';
      ctx.fillRect(plotRight + 2, ltpY - 8, layout.padRight - 4, 16);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 10px "JetBrains Mono", monospace';
      ctx.fillText(
        lastCandle.close >= 1000 ? lastCandle.close.toFixed(0) : lastCandle.close.toFixed(2),
        plotRight + 5,
        ltpY + 3
      );
    }

    for (const d of drawings) {
      if (d.type === 'hline' || d.type === 'support' || d.type === 'resistance') {
        const y = priceToY(d.price);
        if (y >= layout.padTop && y <= layout.priceBottom) {
          ctx.fillStyle =
            d.type === 'support' ? '#059669' : d.type === 'resistance' ? '#DC2626' : '#0284C7';
          ctx.fillRect(plotRight + 2, y - 7, layout.padRight - 4, 14);
          ctx.fillStyle = '#FFFFFF';
          ctx.font = '10px "JetBrains Mono", monospace';
          ctx.fillText(d.price >= 1000 ? d.price.toFixed(0) : d.price.toFixed(1), plotRight + 5, y + 3);
        }
      }
    }

    // 10. Volume Pane Divider & Volume Bars
    ctx.strokeStyle = '#1E293B';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(layout.padLeft, layout.volTop - 4);
    ctx.lineTo(canvasSize.width - 4, layout.volTop - 4);
    ctx.stroke();

    ctx.fillStyle = '#64748B';
    ctx.font = '9px "JetBrains Mono", monospace';
    ctx.fillText(`VOL ${formatVolume(layout.maxVol)}`, plotRight + 4, layout.volTop + 8);

    for (let i = visStart; i <= visEnd; i++) {
      const c = candles[i];
      if (!c) continue;
      const x = indexToX(i);
      const isUp = c.close >= c.open;
      const vh = Math.max(1.5, (c.volume / layout.maxVol) * (layout.volHeight - 4));
      ctx.fillStyle = isUp ? 'rgba(16, 185, 129, 0.48)' : 'rgba(239, 68, 68, 0.48)';
      ctx.fillRect(x - candleW / 2, layout.volBottom - vh, candleW, vh);
    }

    // 11. Time Axis Labels
    ctx.fillStyle = '#64748B';
    ctx.font = '10px "JetBrains Mono", monospace';
    const labelCount = canvasSize.width < 480 ? 4 : 6;
    for (let k = 0; k < labelCount; k++) {
      const idx = Math.round(
        visStart + (k / Math.max(1, labelCount - 1)) * Math.max(0, visEnd - visStart)
      );
      const c = candles[idx];
      if (!c) continue;
      const x = clamp(indexToX(idx) - 24, layout.padLeft, plotRight - 64);
      ctx.fillText(c.date.slice(0, 11), x, canvasSize.height - 6);
    }

    // 12. Crosshair Lines & Highlighted Price Tag
    if (crosshairIdx !== null && candles[crosshairIdx]) {
      const cx = indexToX(crosshairIdx);
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.55)';
      ctx.setLineDash([3, 3]);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cx, layout.padTop);
      ctx.lineTo(cx, layout.volBottom);
      ctx.stroke();

      if (crosshairY !== null && crosshairY >= layout.padTop && crosshairY <= layout.priceBottom) {
        ctx.beginPath();
        ctx.moveTo(layout.padLeft, crosshairY);
        ctx.lineTo(plotRight, crosshairY);
        ctx.stroke();

        const hp = yToPrice(crosshairY);
        ctx.fillStyle = '#334155';
        ctx.fillRect(plotRight + 2, crosshairY - 8, layout.padRight - 4, 16);
        ctx.fillStyle = '#F8FAFC';
        ctx.font = '10px "JetBrains Mono", monospace';
        ctx.fillText(hp >= 1000 ? hp.toFixed(0) : hp.toFixed(2), plotRight + 5, crosshairY + 3);
      }
      ctx.setLineDash([]);
    }
  }, [
    candles,
    canvasSize,
    layout,
    indexToX,
    priceToY,
    yToPrice,
    drawings,
    selectedDrawingId,
    draftTrendStart,
    pointerPreview,
    crosshairIdx,
    crosshairY,
    showDmas,
    scannerOverlay,
    showScannerOverlay,
  ]);

  // Helper: locate drawing near click/tap for selection or dragging position handles
  const findHitDrawing = useCallback(
    (x: number, y: number): { id: string; handle?: 'entry' | 'stopLoss' | 'target' } | null => {
      for (let i = drawings.length - 1; i >= 0; i--) {
        const d = drawings[i];
        if (d.type === 'hline' || d.type === 'support' || d.type === 'resistance') {
          if (Math.abs(y - priceToY(d.price)) <= 12) {
            return { id: d.id };
          }
        } else if (d.type === 'trendline') {
          const dist = distanceToSegment(
            x,
            y,
            indexToX(d.p1.index),
            priceToY(d.p1.price),
            indexToX(d.p2.index),
            priceToY(d.p2.price)
          );
          if (dist <= 12) return { id: d.id };
        } else if (d.type === 'long' || d.type === 'short') {
          const x1 = Math.min(indexToX(d.startIndex), indexToX(d.endIndex));
          const x2 = Math.max(x1 + 28, Math.max(indexToX(d.startIndex), indexToX(d.endIndex)));
          if (x >= x1 - 10 && x <= x2 + 10) {
            if (Math.abs(y - priceToY(d.target)) <= 12) return { id: d.id, handle: 'target' };
            if (Math.abs(y - priceToY(d.stopLoss)) <= 12) return { id: d.id, handle: 'stopLoss' };
            if (Math.abs(y - priceToY(d.entry)) <= 12) return { id: d.id, handle: 'entry' };
            const topY = Math.min(priceToY(d.target), priceToY(d.stopLoss));
            const botY = Math.max(priceToY(d.target), priceToY(d.stopLoss));
            if (y >= topY && y <= botY) return { id: d.id };
          }
        }
      }
      return null;
    },
    [drawings, indexToX, priceToY]
  );

  // Gesture refs
  const gestureRef = useRef<{
    mode: 'none' | 'pan' | 'pinch' | 'dragHandle';
    startX: number;
    startY: number;
    moved: boolean;
    startRightIndex: number;
    startPinchDist: number;
    startVisibleCount: number;
    handleDrawingId?: string;
    handleType?: 'entry' | 'stopLoss' | 'target';
  }>({
    mode: 'none',
    startX: 0,
    startY: 0,
    moved: false,
    startRightIndex: 0,
    startPinchDist: 0,
    startVisibleCount: 60,
  });

  function getCanvasCoords(clientX: number, clientY: number) {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return { x: clientX - rect.left, y: clientY - rect.top };
  }

  function handlePlacementOrTap(x: number, y: number) {
    const idx = clamp(Math.round(xToIndex(x)), 0, Math.max(0, candles.length - 1));
    const price = yToPrice(clamp(y, layout.padTop, layout.priceBottom));

    if (activeTool === 'pan' || activeTool === 'crosshair') {
      const hit = findHitDrawing(x, y);
      if (hit) {
        onSelectDrawing(hit.id);
      } else {
        onSelectDrawing(null);
      }
      setCrosshairIdx(idx);
      setCrosshairY(y);
      return;
    }

    if (activeTool === 'hline' || activeTool === 'support' || activeTool === 'resistance') {
      const created: ChartDrawing = {
        id: `${activeTool}-${Date.now()}`,
        type: activeTool,
        price,
      };
      onAddDrawing(created);
      onSelectDrawing(created.id);
      onToolComplete?.();
      return;
    }

    if (activeTool === 'trendline') {
      if (!draftTrendStart) {
        setDraftTrendStart({ index: idx, price });
        setPointerPreview({ index: idx, price });
      } else {
        const created: ChartDrawing = {
          id: `trend-${Date.now()}`,
          type: 'trendline',
          p1: draftTrendStart,
          p2: { index: idx, price },
        };
        onAddDrawing(created);
        onSelectDrawing(created.id);
        setDraftTrendStart(null);
        setPointerPreview(null);
        onToolComplete?.();
      }
      return;
    }

    if (activeTool === 'long' || activeTool === 'short') {
      const span = Math.max(8, Math.round(layout.safeVisible * 0.18));
      const entry = price;
      const risk = Math.max(0.5, roundTick(entry * 0.02));
      const reward = roundTick(risk * 2);
      const created: ChartDrawing =
        activeTool === 'long'
          ? {
              id: `long-${Date.now()}`,
              type: 'long',
              startIndex: idx,
              endIndex: idx + span,
              entry,
              stopLoss: roundTick(entry - risk),
              target: roundTick(entry + reward),
            }
          : {
              id: `short-${Date.now()}`,
              type: 'short',
              startIndex: idx,
              endIndex: idx + span,
              entry,
              stopLoss: roundTick(entry + risk),
              target: roundTick(Math.max(0.5, entry - reward)),
            };
      onAddDrawing(created);
      onSelectDrawing(created.id);
      onToolComplete?.();
    }
  }

  function startPointerAction(x: number, y: number) {
    // Check if dragging a selected position handle
    const hit = findHitDrawing(x, y);
    if (hit?.handle && hit.id === selectedDrawingId && (activeTool === 'pan' || activeTool === 'crosshair')) {
      gestureRef.current = {
        mode: 'dragHandle',
        startX: x,
        startY: y,
        moved: false,
        startRightIndex: layout.clampedRight,
        startPinchDist: 0,
        startVisibleCount: layout.safeVisible,
        handleDrawingId: hit.id,
        handleType: hit.handle,
      };
      return;
    }

    if (activeTool === 'crosshair') {
      const idx = clamp(Math.round(xToIndex(x)), 0, Math.max(0, candles.length - 1));
      setCrosshairIdx(idx);
      setCrosshairY(y);
    }

    gestureRef.current = {
      mode: activeTool === 'pan' ? 'pan' : 'none',
      startX: x,
      startY: y,
      moved: false,
      startRightIndex: layout.clampedRight,
      startPinchDist: 0,
      startVisibleCount: layout.safeVisible,
    };
  }

  function movePointerAction(x: number, y: number) {
    const g = gestureRef.current;
    if (Math.hypot(x - g.startX, y - g.startY) > 6) {
      g.moved = true;
    }

    if (g.mode === 'dragHandle' && g.handleDrawingId && g.handleType) {
      const existing = drawings.find((d) => d.id === g.handleDrawingId);
      if (existing && (existing.type === 'long' || existing.type === 'short')) {
        const nextPrice = yToPrice(clamp(y, layout.padTop, layout.priceBottom));
        if (g.handleType === 'entry') {
          const delta = nextPrice - existing.entry;
          onUpdateDrawing({
            ...existing,
            entry: nextPrice,
            stopLoss: roundTick(existing.stopLoss + delta),
            target: roundTick(existing.target + delta),
          });
        } else {
          onUpdateDrawing({
            ...existing,
            [g.handleType]: nextPrice,
          });
        }
      }
      return;
    }

    if (g.mode === 'pan') {
      const dx = x - g.startX;
      const barShift = dx / Math.max(2, layout.step);
      setRightIndex(g.startRightIndex - barShift);
      return;
    }

    if (activeTool === 'crosshair') {
      const idx = clamp(Math.round(xToIndex(x)), 0, Math.max(0, candles.length - 1));
      setCrosshairIdx(idx);
      setCrosshairY(y);
    }

    if (draftTrendStart) {
      const idx = clamp(Math.round(xToIndex(x)), 0, Math.max(0, candles.length - 1));
      const price = yToPrice(clamp(y, layout.padTop, layout.priceBottom));
      setPointerPreview({ index: idx, price });
    }
  }

  // Touch events (1-finger pan/draw + 2-finger pinch zoom)
  function onTouchStart(e: React.TouchEvent<HTMLCanvasElement>) {
    if (e.touches.length === 2) {
      const t0 = e.touches[0];
      const t1 = e.touches[1];
      const dist = Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY);
      gestureRef.current = {
        mode: 'pinch',
        startX: (t0.clientX + t1.clientX) / 2,
        startY: (t0.clientY + t1.clientY) / 2,
        moved: true,
        startRightIndex: layout.clampedRight,
        startPinchDist: Math.max(10, dist),
        startVisibleCount: layout.safeVisible,
      };
      return;
    }

    if (e.touches.length === 1) {
      const { x, y } = getCanvasCoords(e.touches[0].clientX, e.touches[0].clientY);
      startPointerAction(x, y);
    }
  }

  function onTouchMove(e: React.TouchEvent<HTMLCanvasElement>) {
    if (e.touches.length === 2 && gestureRef.current.mode === 'pinch') {
      const t0 = e.touches[0];
      const t1 = e.touches[1];
      const dist = Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY);
      const scale = gestureRef.current.startPinchDist / Math.max(10, dist);
      const nextCount = clamp(
        Math.round(gestureRef.current.startVisibleCount * scale),
        12,
        Math.max(candles.length, 40)
      );
      setVisibleCount(nextCount);
      return;
    }

    if (e.touches.length === 1) {
      const { x, y } = getCanvasCoords(e.touches[0].clientX, e.touches[0].clientY);
      movePointerAction(x, y);
    }
  }

  function onTouchEnd(e: React.TouchEvent<HTMLCanvasElement>) {
    const g = gestureRef.current;
    if (e.touches.length === 0 && !g.moved && g.mode !== 'pinch') {
      handlePlacementOrTap(g.startX, g.startY);
    }
    if (e.touches.length === 0) {
      gestureRef.current.mode = 'none';
    }
  }

  // Mouse events for desktop parity
  const mouseDownRef = useRef(false);
  function onMouseDown(e: React.MouseEvent<HTMLCanvasElement>) {
    mouseDownRef.current = true;
    const { x, y } = getCanvasCoords(e.clientX, e.clientY);
    startPointerAction(x, y);
  }
  function onMouseMove(e: React.MouseEvent<HTMLCanvasElement>) {
    const { x, y } = getCanvasCoords(e.clientX, e.clientY);
    if (mouseDownRef.current || activeTool === 'crosshair' || draftTrendStart) {
      movePointerAction(x, y);
    }
  }
  function onMouseUp(e: React.MouseEvent<HTMLCanvasElement>) {
    const g = gestureRef.current;
    if (mouseDownRef.current && !g.moved) {
      const { x, y } = getCanvasCoords(e.clientX, e.clientY);
      handlePlacementOrTap(x, y);
    }
    mouseDownRef.current = false;
    gestureRef.current.mode = 'none';
  }
  function onWheel(e: React.WheelEvent<HTMLCanvasElement>) {
    const delta = e.deltaY > 0 ? 6 : -6;
    setVisibleCount((prev) => clamp(prev + delta, 12, Math.max(candles.length, 40)));
  }

  const activeCandle =
    crosshairIdx !== null && candles[crosshairIdx]
      ? candles[crosshairIdx]
      : candles[candles.length - 1];

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-[#090D16] select-none">
      {/* Compact OHLCV + DMA Legend Strip */}
      {activeCandle && (
        <div className="px-3 py-1.5 border-b border-slate-800/80 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px] font-mono-num">
          <div className="flex flex-wrap items-center gap-2.5 text-slate-300">
            <span className="text-slate-400">{activeCandle.date}</span>
            <span>O {formatPriceINR(activeCandle.open)}</span>
            <span>H {formatPriceINR(activeCandle.high)}</span>
            <span>L {formatPriceINR(activeCandle.low)}</span>
            <span
              className={
                activeCandle.close >= activeCandle.open ? 'text-emerald-400 font-semibold' : 'text-red-400 font-semibold'
              }
            >
              C {formatPriceINR(activeCandle.close)}
            </span>
            <span className="text-slate-400">V {formatVolume(activeCandle.volume)}</span>
          </div>

          {showDmas && (
            <div className="flex items-center gap-2.5 text-[10px] text-slate-400">
              {typeof activeCandle.dma20 === 'number' && (
                <span className="text-sky-400">20D: {activeCandle.dma20.toFixed(1)}</span>
              )}
              {typeof activeCandle.dma50 === 'number' && (
                <span className="text-violet-400">50D: {activeCandle.dma50.toFixed(1)}</span>
              )}
              {typeof activeCandle.dma200 === 'number' && (
                <span className="text-slate-300">200D: {activeCandle.dma200.toFixed(1)}</span>
              )}
            </div>
          )}
        </div>
      )}

      {/* Placement Hint */}
      {activeTool !== 'pan' && activeTool !== 'crosshair' && (
        <div className="px-3 py-1 bg-sky-500/10 border-b border-sky-500/20 text-[11px] text-sky-300">
          {activeTool === 'trendline'
            ? draftTrendStart
              ? 'Trendline: Tap second point on chart to finish'
              : 'Trendline: Tap start point on chart'
            : activeTool === 'hline'
              ? 'Horizontal Line: Tap any price level on chart'
              : activeTool === 'support'
                ? 'Support Tool: Tap chart at your support level'
                : activeTool === 'resistance'
                  ? 'Resistance Tool: Tap chart at your resistance level'
                  : activeTool === 'long'
                    ? 'Long Position: Tap entry level on chart (drag handles or edit below)'
                    : 'Short Position: Tap entry level on chart (drag handles or edit below)'}
        </div>
      )}

      {/* Main Hardware-Accelerated Canvas */}
      <div
        ref={containerRef}
        className="flex-1 min-h-[260px] w-full relative overflow-hidden"
        style={{ touchAction: 'none', overscrollBehavior: 'contain' }}
      >
        <canvas
          ref={canvasRef}
          onTouchStart={onTouchStart}
          onTouchMove={onTouchMove}
          onTouchEnd={onTouchEnd}
          onMouseDown={onMouseDown}
          onMouseMove={onMouseMove}
          onMouseUp={onMouseUp}
          onMouseLeave={() => {
            mouseDownRef.current = false;
          }}
          onWheel={onWheel}
          className="w-full h-full block cursor-crosshair"
          style={{ touchAction: 'none' }}
        />
      </div>
    </div>
  );
}
