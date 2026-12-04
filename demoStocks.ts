import type { CandlePoint, StockRecord } from '../types/market.ts';

type PatternProfile =
  | 'vcp'
  | 'cup_handle'
  | 'rocket_base'
  | 'pole_flag'
  | 'double_breakout'
  | 'dma_pullback'
  | 'darvas_box'
  | 'nr7_inside'
  | 'pdh_breakout'
  | 'volume_breakout'
  | 'bullish_consolidation'
  | 'hourly_sideways';

interface StockSeed {
  symbol: string;
  name: string;
  sector: string;
  industry: string;
  marketCapCr: number;
  basePrice: number;
  changePct: number;
  high52wMult: number;
  low52wMult: number;
  avgVolume20d: number;
  rsi14: number;
  profile: PatternProfile;
  secondaryProfile?: PatternProfile;
  overview: string;
  fundamentals: StockRecord['fundamentals'];
  quarterlyResults: StockRecord['quarterlyResults'];
  shareholding: StockRecord['shareholding'];
  catalysts: string[];
  risks: string[];
  swingOutlook: string;
}

const TRADING_DATES_35 = [
  '2026-10-12', '2026-10-13', '2026-10-14', '2026-10-15', '2026-10-16',
  '2026-10-19', '2026-10-20', '2026-10-21', '2026-10-22', '2026-10-23',
  '2026-10-26', '2026-10-27', '2026-10-28', '2026-10-29', '2026-10-30',
  '2026-11-02', '2026-11-03', '2026-11-04', '2026-11-05', '2026-11-06',
  '2026-11-09', '2026-11-10', '2026-11-11', '2026-11-12', '2026-11-13',
  '2026-11-16', '2026-11-17', '2026-11-18', '2026-11-19', '2026-11-20',
  '2026-11-23', '2026-11-24', '2026-11-25', '2026-11-26', '2026-11-27',
];

const HOURLY_SLOTS_24 = [
  '11-24 09:15', '11-24 10:15', '11-24 11:15', '11-24 12:15', '11-24 13:15', '11-24 14:15', '11-24 15:15',
  '11-25 09:15', '11-25 10:15', '11-25 11:15', '11-25 12:15', '11-25 13:15', '11-25 14:15', '11-25 15:15',
  '11-26 09:15', '11-26 10:15', '11-26 11:15', '11-26 12:15', '11-26 13:15', '11-26 14:15', '11-26 15:15',
  '11-27 09:15', '11-27 10:15', '11-27 11:15',
];

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function buildDailyCandles(seed: StockSeed): CandlePoint[] {
  const p = seed.basePrice;
  const avgVol = seed.avgVolume20d;
  const candles: CandlePoint[] = [];

  for (let i = 0; i < TRADING_DATES_35.length; i++) {
    const t = i / 34;
    let relClose = 0.90 + t * 0.10;
    let spread = 0.018;
    let volMult = 0.95 + ((i * 7) % 5) * 0.08;
    let bodyBias = 0.004;

    switch (seed.profile) {
      case 'vcp': {
        // 3 progressively tighter contractions from 12% -> 6% -> 2.4%
        if (i < 12) {
          relClose = 0.92 + Math.sin(i * 0.65) * 0.055;
          spread = 0.028;
        } else if (i < 24) {
          relClose = 0.955 + Math.sin((i - 12) * 0.7) * 0.028;
          spread = 0.016;
          volMult = 0.72;
        } else if (i < 33) {
          relClose = 0.985 + Math.sin((i - 24) * 0.8) * 0.009;
          spread = 0.009;
          volMult = 0.55;
        } else {
          relClose = i === 33 ? 0.992 : 1.006;
          spread = 0.012;
          volMult = i === 34 ? 1.85 : 0.65;
          bodyBias = 0.012;
        }
        break;
      }
      case 'cup_handle': {
        if (i < 22) {
          // Rounded cup u-shape
          const u = (i - 11) / 11;
          relClose = 0.89 + u * u * 0.095;
          spread = 0.02;
        } else if (i < 33) {
          // Shallow handle drift
          relClose = 0.985 - ((i - 22) % 6) * 0.003;
          spread = 0.011;
          volMult = 0.65;
        } else {
          relClose = i === 33 ? 0.994 : 1.008;
          volMult = i === 34 ? 1.95 : 0.8;
          bodyBias = 0.013;
        }
        break;
      }
      case 'rocket_base': {
        if (i < 14) {
          relClose = 0.79 + (i / 13) * 0.19;
          spread = 0.026;
          volMult = 1.6;
          bodyBias = 0.015;
        } else if (i < 33) {
          relClose = 0.975 + Math.sin(i * 0.5) * 0.012;
          spread = 0.012;
          volMult = 0.68;
        } else {
          relClose = 1.005;
          volMult = 2.1;
          bodyBias = 0.016;
        }
        break;
      }
      case 'pole_flag': {
        if (i < 18) {
          relClose = 0.86 + (i / 18) * 0.04;
        } else if (i < 25) {
          // Sharp pole surge
          relClose = 0.90 + ((i - 18) / 6) * 0.105;
          volMult = 1.8;
          bodyBias = 0.016;
        } else if (i < 33) {
          // Tight downward sloping flag
          relClose = 1.005 - ((i - 25) / 8) * 0.02;
          spread = 0.011;
          volMult = 0.62;
          bodyBias = -0.002;
        } else {
          relClose = i === 33 ? 0.994 : 1.012;
          volMult = 1.9;
          bodyBias = 0.015;
        }
        break;
      }
      case 'double_breakout': {
        if (i < 15) {
          relClose = 0.91 + Math.sin(i * 0.45) * 0.055;
        } else if (i < 24) {
          relClose = 0.96 - ((i - 15) * 0.004);
        } else if (i < 33) {
          relClose = 0.94 + ((i - 24) / 8) * 0.055;
        } else {
          relClose = i === 33 ? 0.996 : 1.014;
          volMult = 2.05;
          bodyBias = 0.017;
        }
        break;
      }
      case 'dma_pullback': {
        if (i < 25) {
          relClose = 0.87 + (i / 25) * 0.14;
          bodyBias = 0.007;
        } else if (i < 33) {
          // Orderly pullback toward rising 20 DMA
          relClose = 1.01 - ((i - 25) / 7) * 0.035;
          volMult = 0.7;
          bodyBias = -0.003;
        } else {
          relClose = i === 33 ? 0.985 : 1.002;
          volMult = 1.45;
          bodyBias = 0.012;
        }
        break;
      }
      case 'darvas_box': {
        if (i < 14) {
          relClose = 0.85 + (i / 14) * 0.12;
        } else if (i < 33) {
          // Strict box ceiling 1.00, floor 0.955
          relClose = 0.976 + Math.sin((i - 14) * 0.85) * 0.019;
          spread = 0.013;
          volMult = 0.82;
        } else {
          relClose = i === 33 ? 0.995 : 1.011;
          volMult = 1.88;
          bodyBias = 0.015;
        }
        break;
      }
      case 'nr7_inside': {
        if (i < 27) {
          relClose = 0.91 + (i / 27) * 0.08;
          spread = 0.02;
        } else if (i < 33) {
          relClose = 0.99 + Math.sin(i) * 0.008;
          spread = 0.014;
        } else if (i === 33) {
          // Mother bar
          relClose = 0.995;
          spread = 0.022;
        } else {
          // NR7 + Inside bar coiled day
          relClose = 0.998;
          spread = 0.0055;
          volMult = 0.58;
          bodyBias = 0.003;
        }
        break;
      }
      case 'pdh_breakout': {
        if (i < 33) {
          relClose = 0.91 + (i / 33) * 0.075;
          spread = 0.015;
        } else if (i === 33) {
          relClose = 0.986;
          spread = 0.012;
          volMult = 1.05;
        } else {
          relClose = 1.009;
          spread = 0.016;
          volMult = 1.78;
          bodyBias = 0.018;
        }
        break;
      }
      case 'volume_breakout': {
        if (i < 33) {
          relClose = 0.92 + Math.sin(i * 0.4) * 0.025 + (i / 33) * 0.05;
          volMult = 0.85;
        } else if (i === 33) {
          relClose = 0.982;
          volMult = 1.05;
        } else {
          relClose = 1.018;
          spread = 0.02;
          volMult = 2.95;
          bodyBias = 0.024;
        }
        break;
      }
      case 'bullish_consolidation': {
        if (i < 20) {
          relClose = 0.88 + (i / 20) * 0.11;
          bodyBias = 0.008;
        } else if (i < 34) {
          relClose = 0.99 + Math.sin((i - 20) * 0.7) * 0.009;
          spread = 0.01;
          volMult = 0.68;
        } else {
          relClose = 1.007;
          volMult = 1.65;
          bodyBias = 0.012;
        }
        break;
      }
      case 'hourly_sideways': {
        if (i < 32) {
          relClose = 0.89 + (i / 32) * 0.07;
          spread = 0.016;
        } else if (i === 32) {
          // Strong bullish candle on previous trading day
          relClose = 0.996;
          spread = 0.015;
          volMult = 2.15;
          bodyBias = 0.036;
        } else {
          // Tight consolidation near previous high awaiting next-day gap-up
          relClose = i === 33 ? 0.998 : 1.001;
          spread = 0.007;
          volMult = 0.72;
          bodyBias = 0.002;
        }
        break;
      }
    }

    const close = round2(p * relClose);
    const open = round2(close / (1 + bodyBias));
    const high = round2(Math.max(open, close) * (1 + spread * 0.48));
    const low = round2(Math.min(open, close) * (1 - spread * 0.48));
    const volume = Math.round(avgVol * volMult);

    candles.push({
      date: TRADING_DATES_35[i],
      open,
      high,
      low,
      close,
      volume,
    });
  }

  // Compute 20 DMA and 50 DMA approximation
  for (let i = 0; i < candles.length; i++) {
    const start20 = Math.max(0, i - 19);
    const slice20 = candles.slice(start20, i + 1);
    const dma20 = slice20.reduce((sum, c) => sum + c.close, 0) / slice20.length;
    const dma50 = dma20 * 0.962;
    candles[i].dma20 = round2(dma20);
    candles[i].dma50 = round2(dma50);
  }

  return candles;
}

function buildHourlyCandles(seed: StockSeed, dailyCandles: CandlePoint[]): CandlePoint[] {
  const lastDaily = dailyCandles[dailyCandles.length - 1];
  const prevDaily = dailyCandles[dailyCandles.length - 2];
  const p = lastDaily.close;
  const hourlyVolBase = Math.round(seed.avgVolume20d / 6.5);
  const candles: CandlePoint[] = [];

  for (let i = 0; i < HOURLY_SLOTS_24.length; i++) {
    let close = p;
    let open = p;
    let spread = 0.0055;
    let volMult = 0.85;

    if (seed.profile === 'hourly_sideways' || seed.secondaryProfile === 'hourly_sideways') {
      if (i < 14) {
        // Prior day surge into close
        const frac = i / 13;
        close = round2(prevDaily.low * (0.97 + frac * 0.032));
        open = round2(close * 0.996);
        volMult = i > 8 ? 1.85 : 1.05;
        spread = 0.007;
      } else {
        // 10 consecutive sideways hourly candles near the high & near closing
        const oscillation = Math.sin((i - 14) * 1.1) * 0.0028;
        close = round2(p * (0.9985 + oscillation));
        open = round2(p * (0.9982 - oscillation * 0.5));
        spread = 0.0032;
        volMult = i >= 20 ? 0.58 : 0.68;
      }
    } else {
      const trend = (i / 23) * 0.025;
      const wave = Math.sin(i * 0.65) * 0.004;
      close = round2(p * (0.976 + trend + wave));
      open = round2(close * (1 - ((i % 3 === 0 ? 1 : -1) * 0.002)));
      spread = 0.005;
      volMult = i > 20 ? 1.35 : 0.9;
    }

    const high = round2(Math.max(open, close) * (1 + spread));
    const low = round2(Math.min(open, close) * (1 - spread));

    candles.push({
      date: HOURLY_SLOTS_24[i],
      open,
      high,
      low,
      close,
      volume: Math.round(hourlyVolBase * volMult),
      dma20: round2(p * 0.989),
    });
  }

  return candles;
}

const STOCK_SEEDS: StockSeed[] = [
  {
    symbol: 'TRENT',
    name: 'Trent Ltd',
    sector: 'Retail & Consumer',
    industry: 'Apparel & Lifestyle Retail',
    marketCapCr: 234500,
    basePrice: 6640,
    changePct: 2.15,
    high52wMult: 1.09,
    low52wMult: 0.64,
    avgVolume20d: 1450000,
    rsi14: 64.2,
    profile: 'vcp',
    secondaryProfile: 'bullish_consolidation',
    overview: 'Tata Group flagship apparel and value-fashion retailer operating Westside, Zudio, and Star Bazaar across India with rapid store-rollout economics.',
    fundamentals: { pe: 118.4, pb: 39.2, roe: 31.5, roce: 29.8, debtToEquity: 0.14, eps: 56.1, divYield: 0.08, revenueGrowthYoY: 39.4, profitGrowthYoY: 46.2, salesCagr3Y: 44.0, profitCagr3Y: 61.5 },
    quarterlyResults: [
      { quarter: 'Q2 FY27', salesCr: 4320, operatingProfitCr: 710, opmPct: 16.4, netProfitCr: 425 },
      { quarter: 'Q1 FY27', salesCr: 4105, operatingProfitCr: 668, opmPct: 16.3, netProfitCr: 392 },
      { quarter: 'Q4 FY26', salesCr: 3890, operatingProfitCr: 612, opmPct: 15.7, netProfitCr: 356 },
      { quarter: 'Q3 FY26', salesCr: 3680, operatingProfitCr: 585, opmPct: 15.9, netProfitCr: 334 },
      { quarter: 'Q2 FY26', salesCr: 3100, operatingProfitCr: 475, opmPct: 15.3, netProfitCr: 290 },
    ],
    shareholding: { promoter: 37.0, fii: 27.8, dii: 16.4, public: 18.8 },
    catalysts: ['Zudio crossing 620+ pan-India stores with steady same-store sales growth', 'Operating leverage driving EBITDA margin expansion above 16%'],
    risks: ['Premium valuation multiple increases sensitivity to any SSSG slowdown', 'Rising urban discretionary retail competition'],
    swingOutlook: 'Tight 3-stage volatility contraction near upper resistance with dry-up in pullback volume; favorable 2–5 day momentum setup above breakout pivot.',
  },
  {
    symbol: 'HAL',
    name: 'Hindustan Aeronautics Ltd',
    sector: 'Defence & Aerospace',
    industry: 'Aerospace & Defence Systems',
    marketCapCr: 298400,
    basePrice: 4485,
    changePct: 2.84,
    high52wMult: 1.11,
    low52wMult: 0.68,
    avgVolume20d: 2150000,
    rsi14: 66.8,
    profile: 'hourly_sideways',
    secondaryProfile: 'pdh_breakout',
    overview: 'Navratna aerospace and defence PSU engaged in design, manufacturing, and overhaul of combat aircraft, helicopters, and avionics.',
    fundamentals: { pe: 36.8, pb: 9.4, roe: 27.6, roce: 34.2, debtToEquity: 0.0, eps: 121.8, divYield: 0.85, revenueGrowthYoY: 16.8, profitGrowthYoY: 22.4, salesCagr3Y: 13.5, profitCagr3Y: 21.8 },
    quarterlyResults: [
      { quarter: 'Q2 FY27', salesCr: 6420, operatingProfitCr: 1840, opmPct: 28.7, netProfitCr: 1580 },
      { quarter: 'Q1 FY27', salesCr: 5110, operatingProfitCr: 1390, opmPct: 27.2, netProfitCr: 1410 },
      { quarter: 'Q4 FY26', salesCr: 14950, operatingProfitCr: 4520, opmPct: 30.2, netProfitCr: 4180 },
      { quarter: 'Q3 FY26', salesCr: 6950, operatingProfitCr: 1710, opmPct: 24.6, netProfitCr: 1440 },
      { quarter: 'Q2 FY26', salesCr: 5500, operatingProfitCr: 1490, opmPct: 27.1, netProfitCr: 1290 },
    ],
    shareholding: { promoter: 71.6, fii: 11.9, dii: 9.2, public: 7.3 },
    catalysts: ['Tejas Mk1A delivery ramp-up following engine supply stabilization', 'Multi-year order book visibility exceeding ₹1.1 lakh crore'],
    risks: ['Supply-chain dependency for imported jet engines', 'Execution lumps across quarterly defence deliveries'],
    swingOutlook: 'Strong prior-day institutional expansion candle followed by tight hourly consolidation holding near closing highs; watch next-day gap-up continuation.',
  },
  {
    symbol: 'BEL',
    name: 'Bharat Electronics Ltd',
    sector: 'Defence & Aerospace',
    industry: 'Defence Electronics',
    marketCapCr: 221000,
    basePrice: 304,
    changePct: 3.12,
    high52wMult: 1.07,
    low52wMult: 0.66,
    avgVolume20d: 18400000,
    rsi14: 67.5,
    profile: 'cup_handle',
    secondaryProfile: 'volume_breakout',
    overview: 'Leading Navratna defence electronics supplier providing radar systems, electronic warfare suites, tactical communications, and missile electronics.',
    fundamentals: { pe: 43.2, pb: 12.1, roe: 26.4, roce: 33.8, debtToEquity: 0.0, eps: 7.03, divYield: 0.72, revenueGrowthYoY: 20.2, profitGrowthYoY: 28.6, salesCagr3Y: 16.4, profitCagr3Y: 24.5 },
    quarterlyResults: [
      { quarter: 'Q2 FY27', salesCr: 4980, operatingProfitCr: 1385, opmPct: 27.8, netProfitCr: 1120 },
      { quarter: 'Q1 FY27', salesCr: 4420, operatingProfitCr: 1090, opmPct: 24.7, netProfitCr: 890 },
      { quarter: 'Q4 FY26', salesCr: 8890, operatingProfitCr: 2410, opmPct: 27.1, netProfitCr: 1920 },
      { quarter: 'Q3 FY26', salesCr: 5770, operatingProfitCr: 1580, opmPct: 27.4, netProfitCr: 1310 },
      { quarter: 'Q2 FY26', salesCr: 4140, operatingProfitCr: 1110, opmPct: 26.8, netProfitCr: 870 },
    ],
    shareholding: { promoter: 51.1, fii: 17.6, dii: 21.4, public: 9.9 },
    catalysts: ['Steady indigenous radar and air-defence order inflows', 'Expanding non-defence smart city and metro automation revenue'],
    risks: ['Procurement timeline shifts from Ministry of Defence', 'Margin normalization on large turnkey contracts'],
    swingOutlook: 'Clean rounded base with shallow handle pullback on declining turnover; volume expansion on handle breakout indicates institutional accumulation.',
  },
  {
    symbol: 'DIXON',
    name: 'Dixon Technologies (India) Ltd',
    sector: 'Electronics Manufacturing',
    industry: 'EMS & Consumer Electronics',
    marketCapCr: 94200,
    basePrice: 15720,
    changePct: 2.45,
    high52wMult: 1.06,
    low52wMult: 0.54,
    avgVolume20d: 480000,
    rsi14: 68.1,
    profile: 'rocket_base',
    overview: 'India’s largest domestic Electronics Manufacturing Services provider producing smartphones, laptops, telecom gear, and appliances under PLI schemes.',
    fundamentals: { pe: 112.5, pb: 38.4, roe: 31.8, roce: 36.2, debtToEquity: 0.21, eps: 139.7, divYield: 0.04, revenueGrowthYoY: 74.5, profitGrowthYoY: 68.2, salesCagr3Y: 46.2, profitCagr3Y: 41.8 },
    quarterlyResults: [
      { quarter: 'Q2 FY27', salesCr: 12150, operatingProfitCr: 485, opmPct: 4.0, netProfitCr: 342 },
      { quarter: 'Q1 FY27', salesCr: 9650, operatingProfitCr: 390, opmPct: 4.0, netProfitCr: 276 },
      { quarter: 'Q4 FY26', salesCr: 8120, operatingProfitCr: 328, opmPct: 4.0, netProfitCr: 224 },
      { quarter: 'Q3 FY26', salesCr: 7480, operatingProfitCr: 295, opmPct: 3.9, netProfitCr: 198 },
      { quarter: 'Q2 FY26', salesCr: 6960, operatingProfitCr: 278, opmPct: 4.0, netProfitCr: 203 },
    ],
    shareholding: { promoter: 32.9, fii: 23.4, dii: 24.8, public: 18.9 },
    catalysts: ['Smartphone export & IT hardware PLI capacity commissioning', 'Backward integration into display modules improving unit economics'],
    risks: ['Thin assembly EBITDA margins (~4%) sensitive to working capital cycles', 'High valuation leaves low room for order delays'],
    swingOutlook: 'High-momentum impulse leg followed by tight lateral rocket base above rising 20 DMA; breakout trigger targets fresh swing expansion.',
  },
  {
    symbol: 'PERSISTENT',
    name: 'Persistent Systems Ltd',
    sector: 'Information Technology',
    industry: 'Digital Engineering & ER&D',
    marketCapCr: 89600,
    basePrice: 5810,
    changePct: 1.92,
    high52wMult: 1.07,
    low52wMult: 0.62,
    avgVolume20d: 620000,
    rsi14: 61.9,
    profile: 'pole_flag',
    overview: 'Mid-cap digital engineering and enterprise software leader with strong BFSI, healthcare, and hi-tech cloud transformation deal wins.',
    fundamentals: { pe: 58.2, pb: 15.6, roe: 26.9, roce: 32.4, debtToEquity: 0.04, eps: 99.8, divYield: 0.48, revenueGrowthYoY: 21.4, profitGrowthYoY: 27.1, salesCagr3Y: 26.8, profitCagr3Y: 31.2 },
    quarterlyResults: [
      { quarter: 'Q2 FY27', salesCr: 3040, operatingProfitCr: 538, opmPct: 17.7, netProfitCr: 368 },
      { quarter: 'Q1 FY27', salesCr: 2890, operatingProfitCr: 502, opmPct: 17.4, netProfitCr: 342 },
      { quarter: 'Q4 FY26', salesCr: 2750, operatingProfitCr: 472, opmPct: 17.2, netProfitCr: 318 },
      { quarter: 'Q3 FY26', salesCr: 2640, operatingProfitCr: 454, opmPct: 17.2, netProfitCr: 304 },
      { quarter: 'Q2 FY26', salesCr: 2504, operatingProfitCr: 428, opmPct: 17.1, netProfitCr: 289 },
    ],
    shareholding: { promoter: 31.0, fii: 25.1, dii: 26.8, public: 17.1 },
    catalysts: ['Consistent $500M+ quarterly TCV bookings', 'Margin expansion from platform-led AI engineering deals'],
    risks: ['US IT discretionary spending slowdown', 'INR appreciation headwinds'],
    swingOutlook: 'Crisp flagpole rally followed by orderly 7-day downward flag on contracting volume; upper flag trendline break triggers next swing leg.',
  },
  {
    symbol: 'CGPOWER',
    name: 'CG Power and Industrial Solutions',
    sector: 'Capital Goods',
    industry: 'Power Transmission & Motors',
    marketCapCr: 112400,
    basePrice: 736,
    changePct: 3.45,
    high52wMult: 1.08,
    low52wMult: 0.59,
    avgVolume20d: 4100000,
    rsi14: 65.4,
    profile: 'double_breakout',
    overview: 'Murugappa Group industrial and power systems manufacturer leading transformers, switchgear, industrial motors, and OSAT semiconductor initiatives.',
    fundamentals: { pe: 94.1, pb: 28.4, roe: 32.1, roce: 41.5, debtToEquity: 0.01, eps: 7.82, divYield: 0.2, revenueGrowthYoY: 22.6, profitGrowthYoY: 29.8, salesCagr3Y: 36.2, profitCagr3Y: 48.0 },
    quarterlyResults: [
      { quarter: 'Q2 FY27', salesCr: 2490, operatingProfitCr: 378, opmPct: 15.2, netProfitCr: 274 },
      { quarter: 'Q1 FY27', salesCr: 2340, operatingProfitCr: 351, opmPct: 15.0, netProfitCr: 252 },
      { quarter: 'Q4 FY26', salesCr: 2280, operatingProfitCr: 332, opmPct: 14.6, netProfitCr: 239 },
      { quarter: 'Q3 FY26', salesCr: 2140, operatingProfitCr: 310, opmPct: 14.5, netProfitCr: 221 },
      { quarter: 'Q2 FY26', salesCr: 2030, operatingProfitCr: 294, opmPct: 14.5, netProfitCr: 211 },
    ],
    shareholding: { promoter: 58.1, fii: 15.8, dii: 11.4, public: 14.7 },
    catalysts: ['Power transformer capacity expansion capturing grid capex cycle', 'Railway propulsion & Kavach tender pipeline'],
    risks: ['Copper and CRGO steel price volatility', 'Long-gestation semiconductor OSAT capex'],
    swingOutlook: 'Double bottom neckline cleared simultaneously with multi-week descending trendline on 2x volume.',
  },
  {
    symbol: 'POLYCAB',
    name: 'Polycab India Ltd',
    sector: 'Capital Goods',
    industry: 'Cables & Wires',
    marketCapCr: 106800,
    basePrice: 7095,
    changePct: 1.65,
    high52wMult: 1.07,
    low52wMult: 0.67,
    avgVolume20d: 510000,
    rsi14: 56.8,
    profile: 'dma_pullback',
    overview: 'India’s largest manufacturer of wires, cables, and fast-moving electrical goods (FMEG) benefitting from infrastructure, renewables, and real estate demand.',
    fundamentals: { pe: 53.4, pb: 11.8, roe: 22.9, roce: 29.4, debtToEquity: 0.02, eps: 132.8, divYield: 0.42, revenueGrowthYoY: 23.1, profitGrowthYoY: 19.5, salesCagr3Y: 26.0, profitCagr3Y: 29.4 },
    quarterlyResults: [
      { quarter: 'Q2 FY27', salesCr: 5620, operatingProfitCr: 745, opmPct: 13.3, netProfitCr: 512 },
      { quarter: 'Q1 FY27', salesCr: 5180, operatingProfitCr: 684, opmPct: 13.2, netProfitCr: 468 },
      { quarter: 'Q4 FY26', salesCr: 5590, operatingProfitCr: 762, opmPct: 13.6, netProfitCr: 553 },
      { quarter: 'Q3 FY26', salesCr: 4890, operatingProfitCr: 642, opmPct: 13.1, netProfitCr: 441 },
      { quarter: 'Q2 FY26', salesCr: 4565, operatingProfitCr: 608, opmPct: 13.3, netProfitCr: 428 },
    ],
    shareholding: { promoter: 65.2, fii: 12.1, dii: 9.8, public: 12.9 },
    catalysts: ['Export cables demand surge across US and Middle East', 'FMEG segment margin turnaround toward breakeven+'],
    risks: ['Sharp copper volatility impacting short-term distributor stocking', 'Intensifying domestic wire competition'],
    swingOutlook: 'Controlled 4% pullback directly into rising 20 DMA support with bullish reversal wick and fresh buying volume.',
  },
  {
    symbol: 'CUMMINSIND',
    name: 'Cummins India Ltd',
    sector: 'Capital Goods',
    industry: 'Industrial Engines & Gensets',
    marketCapCr: 98400,
    basePrice: 3550,
    changePct: 2.08,
    high52wMult: 1.09,
    low52wMult: 0.65,
    avgVolume20d: 690000,
    rsi14: 63.0,
    profile: 'darvas_box',
    overview: 'Market leader in high-horsepower diesel/gas generator sets, industrial engines, and data-center backup power solutions.',
    fundamentals: { pe: 51.8, pb: 14.9, roe: 28.4, roce: 36.8, debtToEquity: 0.01, eps: 68.5, divYield: 1.05, revenueGrowthYoY: 19.6, profitGrowthYoY: 26.4, salesCagr3Y: 22.1, profitCagr3Y: 31.0 },
    quarterlyResults: [
      { quarter: 'Q2 FY27', salesCr: 2560, operatingProfitCr: 515, opmPct: 20.1, netProfitCr: 455 },
      { quarter: 'Q1 FY27', salesCr: 2410, operatingProfitCr: 482, opmPct: 20.0, netProfitCr: 425 },
      { quarter: 'Q4 FY26', salesCr: 2340, operatingProfitCr: 468, opmPct: 20.0, netProfitCr: 412 },
      { quarter: 'Q3 FY26', salesCr: 2290, operatingProfitCr: 448, opmPct: 19.6, netProfitCr: 398 },
      { quarter: 'Q2 FY26', salesCr: 2140, operatingProfitCr: 404, opmPct: 18.9, netProfitCr: 360 },
    ],
    shareholding: { promoter: 51.0, fii: 18.4, dii: 20.2, public: 10.4 },
    catalysts: ['Hyperscale data center backup power demand in India', 'CPCB IV+ transition supporting higher realization'],
    risks: ['Global export slowdown in powergen markets', 'Cyclical industrial capex pauses'],
    swingOutlook: 'Clean 3-week Darvas Box between ₹3,390 and ₹3,550; decisive close above box ceiling on 1.8x volume confirms box breakout.',
  },
  {
    symbol: 'KAYNES',
    name: 'Kaynes Technology India Ltd',
    sector: 'Electronics Manufacturing',
    industry: 'IoT & Industrial EMS',
    marketCapCr: 38200,
    basePrice: 5960,
    changePct: 0.42,
    high52wMult: 1.12,
    low52wMult: 0.55,
    avgVolume20d: 440000,
    rsi14: 59.3,
    profile: 'nr7_inside',
    overview: 'End-to-end IoT-enabled integrated electronics manufacturer serving automotive, aerospace, railways, and industrial verticals.',
    fundamentals: { pe: 108.2, pb: 14.5, roe: 14.8, roce: 18.2, debtToEquity: 0.16, eps: 55.1, divYield: 0.0, revenueGrowthYoY: 54.0, profitGrowthYoY: 62.5, salesCagr3Y: 49.0, profitCagr3Y: 64.2 },
    quarterlyResults: [
      { quarter: 'Q2 FY27', salesCr: 615, operatingProfitCr: 91, opmPct: 14.8, netProfitCr: 64 },
      { quarter: 'Q1 FY27', salesCr: 542, operatingProfitCr: 76, opmPct: 14.0, netProfitCr: 54 },
      { quarter: 'Q4 FY26', salesCr: 638, operatingProfitCr: 95, opmPct: 14.9, netProfitCr: 81 },
      { quarter: 'Q3 FY26', salesCr: 509, operatingProfitCr: 70, opmPct: 13.8, netProfitCr: 45 },
      { quarter: 'Q2 FY26', salesCr: 399, operatingProfitCr: 54, opmPct: 13.5, netProfitCr: 39 },
    ],
    shareholding: { promoter: 57.8, fii: 14.2, dii: 16.5, public: 11.5 },
    catalysts: ['Strong ₹5,400 Cr+ order book across EV, aerospace, and industrial EMS', 'High-margin PCB & OSAT plant ramp-up'],
    risks: ['Elevated working capital days', 'Execution risk on greenfield capex'],
    swingOutlook: 'Narrowest range of last 7 sessions (NR7) nested completely inside prior day range; coiled for directional expansion above mother bar high.',
  },
  {
    symbol: 'TVSMOTOR',
    name: 'TVS Motor Company Ltd',
    sector: 'Automobiles',
    industry: 'Two & Three Wheelers',
    marketCapCr: 121500,
    basePrice: 2560,
    changePct: 2.34,
    high52wMult: 1.08,
    low52wMult: 0.69,
    avgVolume20d: 1350000,
    rsi14: 63.7,
    profile: 'pdh_breakout',
    overview: 'Leading Indian two-wheeler and EV scooter manufacturer with strong domestic premiumization and export presence across Africa and LATAM.',
    fundamentals: { pe: 51.2, pb: 14.1, roe: 28.1, roce: 24.5, debtToEquity: 0.35, eps: 50.0, divYield: 0.35, revenueGrowthYoY: 16.4, profitGrowthYoY: 24.8, salesCagr3Y: 19.2, profitCagr3Y: 38.5 },
    quarterlyResults: [
      { quarter: 'Q2 FY27', salesCr: 9420, operatingProfitCr: 1110, opmPct: 11.8, netProfitCr: 695 },
      { quarter: 'Q1 FY27', salesCr: 8650, operatingProfitCr: 995, opmPct: 11.5, netProfitCr: 610 },
      { quarter: 'Q4 FY26', salesCr: 8290, operatingProfitCr: 938, opmPct: 11.3, netProfitCr: 540 },
      { quarter: 'Q3 FY26', salesCr: 8245, operatingProfitCr: 924, opmPct: 11.2, netProfitCr: 593 },
      { quarter: 'Q2 FY26', salesCr: 8092, operatingProfitCr: 900, opmPct: 11.1, netProfitCr: 557 },
    ],
    shareholding: { promoter: 50.3, fii: 21.4, dii: 19.6, public: 8.7 },
    catalysts: ['iQube EV market share gains and export recovery', 'EBITDA margin sustained near 11.8%'],
    risks: ['Competitive pricing in electric 2-wheelers', 'Rural demand sensitivity'],
    swingOutlook: 'Decisive close above Previous Day High with strong body ratio and above-average participation.',
  },
  {
    symbol: 'BSE',
    name: 'BSE Ltd',
    sector: 'Capital Markets',
    industry: 'Stock Exchange & Clearing',
    marketCapCr: 74200,
    basePrice: 5480,
    changePct: 4.82,
    high52wMult: 1.05,
    low52wMult: 0.42,
    avgVolume20d: 3200000,
    rsi14: 71.4,
    profile: 'volume_breakout',
    overview: 'Asia’s oldest stock exchange driving rapid market share gains in equity derivatives, StAR MF mutual fund distribution, and clearing services.',
    fundamentals: { pe: 64.5, pb: 19.8, roe: 32.4, roce: 40.1, debtToEquity: 0.0, eps: 84.9, divYield: 0.31, revenueGrowthYoY: 88.2, profitGrowthYoY: 112.4, salesCagr3Y: 42.5, profitCagr3Y: 68.0 },
    quarterlyResults: [
      { quarter: 'Q2 FY27', salesCr: 765, operatingProfitCr: 432, opmPct: 56.5, netProfitCr: 348 },
      { quarter: 'Q1 FY27', salesCr: 618, operatingProfitCr: 334, opmPct: 54.0, netProfitCr: 265 },
      { quarter: 'Q4 FY26', salesCr: 488, operatingProfitCr: 245, opmPct: 50.2, netProfitCr: 198 },
      { quarter: 'Q3 FY26', salesCr: 431, operatingProfitCr: 212, opmPct: 49.2, netProfitCr: 162 },
      { quarter: 'Q2 FY26', salesCr: 406, operatingProfitCr: 192, opmPct: 47.3, netProfitCr: 164 },
    ],
    shareholding: { promoter: 0.0, fii: 16.4, dii: 18.9, public: 64.7 },
    catalysts: ['Sensex & Bankex derivatives premium turnover scaling', 'StAR MF platform processing record monthly SIPs'],
    risks: ['SEBI regulatory changes on F&O lot sizes and expiry rules', 'Sharp cyclicality in market trading volumes'],
    swingOutlook: '2.95x 20-day average volume surge pushing price cleanly out of multi-week range.',
  },
  {
    symbol: 'CDSL',
    name: 'Central Depository Services (India)',
    sector: 'Capital Markets',
    industry: 'Depository & Market Infrastructure',
    marketCapCr: 34800,
    basePrice: 1665,
    changePct: 2.18,
    high52wMult: 1.09,
    low52wMult: 0.56,
    avgVolume20d: 2600000,
    rsi14: 62.6,
    profile: 'bullish_consolidation',
    overview: 'India’s largest depository by active demat accounts, benefiting structurally from retail equity participation and KYC/e-voting services.',
    fundamentals: { pe: 62.4, pb: 21.0, roe: 34.6, roce: 43.2, debtToEquity: 0.0, eps: 26.7, divYield: 0.72, revenueGrowthYoY: 41.2, profitGrowthYoY: 48.0, salesCagr3Y: 31.4, profitCagr3Y: 35.8 },
    quarterlyResults: [
      { quarter: 'Q2 FY27', salesCr: 332, operatingProfitCr: 204, opmPct: 61.4, netProfitCr: 162 },
      { quarter: 'Q1 FY27', salesCr: 274, operatingProfitCr: 165, opmPct: 60.2, netProfitCr: 134 },
      { quarter: 'Q4 FY26', salesCr: 241, operatingProfitCr: 142, opmPct: 58.9, netProfitCr: 129 },
      { quarter: 'Q3 FY26', salesCr: 214, operatingProfitCr: 128, opmPct: 59.8, netProfitCr: 107 },
      { quarter: 'Q2 FY26', salesCr: 235, operatingProfitCr: 144, opmPct: 61.3, netProfitCr: 109 },
    ],
    shareholding: { promoter: 15.0, fii: 16.2, dii: 23.4, public: 45.4 },
    catalysts: ['Demat account additions crossing 14+ crore milestone', 'High-margin annual issuer & transaction fees'],
    risks: ['Equity market correction reducing IPO & pledge activity', 'Regulatory fee cap revisions'],
    swingOutlook: '14-session tight upper-range consolidation holding above 20 DMA with rising buyer absorption.',
  },
  {
    symbol: 'MAZDOCK',
    name: 'Mazagon Dock Shipbuilders Ltd',
    sector: 'Defence & Aerospace',
    industry: 'Naval Shipbuilding',
    marketCapCr: 91200,
    basePrice: 4520,
    changePct: 1.45,
    high52wMult: 1.15,
    low52wMult: 0.58,
    avgVolume20d: 1850000,
    rsi14: 65.1,
    profile: 'hourly_sideways',
    secondaryProfile: 'vcp',
    overview: 'Premier defence shipyard building stealth destroyers, frigates, and Scorpene-class submarines for the Indian Navy.',
    fundamentals: { pe: 36.2, pb: 13.8, roe: 39.2, roce: 48.5, debtToEquity: 0.0, eps: 124.8, divYield: 0.65, revenueGrowthYoY: 31.4, profitGrowthYoY: 42.8, salesCagr3Y: 32.0, profitCagr3Y: 49.5 },
    quarterlyResults: [
      { quarter: 'Q2 FY27', salesCr: 2810, operatingProfitCr: 525, opmPct: 18.7, netProfitCr: 585 },
      { quarter: 'Q1 FY27', salesCr: 2490, operatingProfitCr: 465, opmPct: 18.7, netProfitCr: 696 },
      { quarter: 'Q4 FY26', salesCr: 3104, operatingProfitCr: 524, opmPct: 16.9, netProfitCr: 663 },
      { quarter: 'Q3 FY26', salesCr: 2362, operatingProfitCr: 539, opmPct: 22.8, netProfitCr: 627 },
      { quarter: 'Q2 FY26', salesCr: 2138, operatingProfitCr: 356, opmPct: 16.7, netProfitCr: 410 },
    ],
    shareholding: { promoter: 84.8, fii: 3.1, dii: 2.8, public: 9.3 },
    catalysts: ['P-75I submarine and next-gen destroyer contract pipeline', 'Zero-debt cash-rich balance sheet'],
    risks: ['PSU OFS supply overhang', 'Lumpy milestone revenue recognition'],
    swingOutlook: 'Yesterday delivered +3.8% expansion candle on 2.1x volume; today spent 7 hourly bars consolidating in a 0.6% band near day highs.',
  },
  {
    symbol: 'KPITTECH',
    name: 'KPIT Technologies Ltd',
    sector: 'Information Technology',
    industry: 'Automotive Software & SDV',
    marketCapCr: 42100,
    basePrice: 1540,
    changePct: 2.25,
    high52wMult: 1.16,
    low52wMult: 0.72,
    avgVolume20d: 1420000,
    rsi14: 60.4,
    profile: 'hourly_sideways',
    secondaryProfile: 'dma_pullback',
    overview: 'Pure-play automotive engineering partner specializing in Software-Defined Vehicles (SDV), EV powertrains, and autonomous driving middleware.',
    fundamentals: { pe: 55.8, pb: 17.4, roe: 31.2, roce: 37.9, debtToEquity: 0.02, eps: 27.6, divYield: 0.44, revenueGrowthYoY: 21.8, profitGrowthYoY: 32.4, salesCagr3Y: 34.5, profitCagr3Y: 47.0 },
    quarterlyResults: [
      { quarter: 'Q2 FY27', salesCr: 1495, operatingProfitCr: 312, opmPct: 20.9, netProfitCr: 208 },
      { quarter: 'Q1 FY27', salesCr: 1380, operatingProfitCr: 288, opmPct: 20.9, netProfitCr: 204 },
      { quarter: 'Q4 FY26', salesCr: 1318, operatingProfitCr: 273, opmPct: 20.7, netProfitCr: 164 },
      { quarter: 'Q3 FY26', salesCr: 1257, operatingProfitCr: 258, opmPct: 20.5, netProfitCr: 155 },
      { quarter: 'Q2 FY26', salesCr: 1227, operatingProfitCr: 248, opmPct: 20.2, netProfitCr: 157 },
    ],
    shareholding: { promoter: 39.5, fii: 23.4, dii: 16.8, public: 20.3 },
    catalysts: ['European and Asian OEM SDV architecture multi-year deals', 'Steady EBITDA margin expansion above 20.8%'],
    risks: ['European automotive OEM R&D budget deferrals', 'Client concentration among top 10 OEMs'],
    swingOutlook: 'Prior session bullish impulse candle held gains cleanly across hourly sessions into market close; gap-up opening above ₹1,552 opens quick swing momentum.',
  },
  {
    symbol: 'RECLTD',
    name: 'REC Ltd',
    sector: 'Financials & Power',
    industry: 'Power Infrastructure Finance',
    marketCapCr: 142000,
    basePrice: 540,
    changePct: 1.95,
    high52wMult: 1.14,
    low52wMult: 0.68,
    avgVolume20d: 8900000,
    rsi14: 58.6,
    profile: 'vcp',
    overview: 'Maharatna NBFC financing power generation, transmission, renewable energy, and state distribution reforms across India.',
    fundamentals: { pe: 9.4, pb: 1.95, roe: 21.8, roce: 9.8, debtToEquity: 5.8, eps: 57.4, divYield: 3.1, revenueGrowthYoY: 18.4, profitGrowthYoY: 21.2, salesCagr3Y: 13.8, profitCagr3Y: 18.6 },
    quarterlyResults: [
      { quarter: 'Q2 FY27', salesCr: 13680, operatingProfitCr: 4820, opmPct: 35.2, netProfitCr: 4038 },
      { quarter: 'Q1 FY27', salesCr: 13090, operatingProfitCr: 4410, opmPct: 33.7, netProfitCr: 3460 },
      { quarter: 'Q4 FY26', salesCr: 12640, operatingProfitCr: 4920, opmPct: 38.9, netProfitCr: 4079 },
      { quarter: 'Q3 FY26', salesCr: 12070, operatingProfitCr: 4180, opmPct: 34.6, netProfitCr: 3308 },
      { quarter: 'Q2 FY26', salesCr: 11550, operatingProfitCr: 3980, opmPct: 34.5, netProfitCr: 3331 },
    ],
    shareholding: { promoter: 52.6, fii: 20.8, dii: 15.2, public: 11.4 },
    catalysts: ['Renewable energy loan book targeting 30% share by 2030', 'Zero net NPA with continued stressed-asset recoveries'],
    risks: ['Discom payment delays', 'Borrowing cost fluctuations'],
    swingOutlook: 'Tight volatility contraction beneath ₹546 resistance with higher lows on daily structure.',
  },
  {
    symbol: 'PFC',
    name: 'Power Finance Corporation Ltd',
    sector: 'Financials & Power',
    industry: 'Power Infrastructure Finance',
    marketCapCr: 158000,
    basePrice: 478,
    changePct: 2.12,
    high52wMult: 1.13,
    low52wMult: 0.69,
    avgVolume20d: 9400000,
    rsi14: 60.2,
    profile: 'double_breakout',
    overview: 'India’s largest power sector financier supporting generation, green energy corridors, and infrastructure modernization.',
    fundamentals: { pe: 8.9, pb: 1.82, roe: 20.6, roce: 9.5, debtToEquity: 5.6, eps: 53.7, divYield: 2.95, revenueGrowthYoY: 16.2, profitGrowthYoY: 19.8, salesCagr3Y: 12.9, profitCagr3Y: 17.4 },
    quarterlyResults: [
      { quarter: 'Q2 FY27', salesCr: 25750, operatingProfitCr: 8920, opmPct: 34.6, netProfitCr: 7215 },
      { quarter: 'Q1 FY27', salesCr: 24730, operatingProfitCr: 8410, opmPct: 34.0, netProfitCr: 7182 },
      { quarter: 'Q4 FY26', salesCr: 24140, operatingProfitCr: 8190, opmPct: 33.9, netProfitCr: 7556 },
      { quarter: 'Q3 FY26', salesCr: 23590, operatingProfitCr: 7850, opmPct: 33.3, netProfitCr: 6294 },
      { quarter: 'Q2 FY26', salesCr: 22160, operatingProfitCr: 7420, opmPct: 33.5, netProfitCr: 6022 },
    ],
    shareholding: { promoter: 56.0, fii: 18.4, dii: 15.9, public: 9.7 },
    catalysts: ['Double-digit loan book expansion across solar & transmission', 'Attractive valuation vs ROE'],
    risks: ['Regulatory rate changes', 'State utility receivables'],
    swingOutlook: 'Double confirmation of horizontal resistance breakout and falling trendline break on strong volume.',
  },
  {
    symbol: 'CHOLAFIN',
    name: 'Cholamandalam Investment & Finance',
    sector: 'Financials',
    industry: 'NBFC & Vehicle Finance',
    marketCapCr: 118500,
    basePrice: 1410,
    changePct: 1.75,
    high52wMult: 1.10,
    low52wMult: 0.72,
    avgVolume20d: 1950000,
    rsi14: 58.1,
    profile: 'dma_pullback',
    overview: 'Murugappa Group diversified NBFC leader in vehicle finance, home equity, SME lending, and consumer loans.',
    fundamentals: { pe: 30.2, pb: 5.6, roe: 19.8, roce: 11.4, debtToEquity: 6.4, eps: 46.7, divYield: 0.14, revenueGrowthYoY: 32.1, profitGrowthYoY: 26.8, salesCagr3Y: 27.5, profitCagr3Y: 30.2 },
    quarterlyResults: [
      { quarter: 'Q2 FY27', salesCr: 6290, operatingProfitCr: 1320, opmPct: 21.0, netProfitCr: 963 },
      { quarter: 'Q1 FY27', salesCr: 5830, operatingProfitCr: 1265, opmPct: 21.7, netProfitCr: 942 },
      { quarter: 'Q4 FY26', salesCr: 5490, operatingProfitCr: 1390, opmPct: 25.3, netProfitCr: 1058 },
      { quarter: 'Q3 FY26', salesCr: 5020, operatingProfitCr: 1180, opmPct: 23.5, netProfitCr: 876 },
      { quarter: 'Q2 FY26', salesCr: 4760, operatingProfitCr: 1030, opmPct: 21.6, netProfitCr: 760 },
    ],
    shareholding: { promoter: 50.4, fii: 26.5, dii: 16.2, public: 6.9 },
    catalysts: ['30%+ AUM growth backed by secured vehicle & LAP book', 'Improving net interest margin as rate cycle eases'],
    risks: ['Credit cost uptick in unsecured / small-ticket segments', 'Elevated leverage typical of NBFCs'],
    swingOutlook: 'Low-volume retracement kissing the rising 20/50 DMA cluster with immediate bullish follow-through.',
  },
  {
    symbol: 'MCX',
    name: 'Multi Commodity Exchange of India',
    sector: 'Capital Markets',
    industry: 'Commodity Derivatives Exchange',
    marketCapCr: 31800,
    basePrice: 6230,
    changePct: 3.64,
    high52wMult: 1.07,
    low52wMult: 0.48,
    avgVolume20d: 640000,
    rsi14: 68.9,
    profile: 'cup_handle',
    overview: 'India’s dominant commodity derivatives exchange with near-monopoly market share in bullion, energy, and base-metal futures and options.',
    fundamentals: { pe: 58.6, pb: 21.2, roe: 34.1, roce: 42.6, debtToEquity: 0.0, eps: 106.3, divYield: 0.16, revenueGrowthYoY: 72.4, profitGrowthYoY: 168.0, salesCagr3Y: 28.4, profitCagr3Y: 24.0 },
    quarterlyResults: [
      { quarter: 'Q2 FY27', salesCr: 286, operatingProfitCr: 180, opmPct: 62.9, netProfitCr: 154 },
      { quarter: 'Q1 FY27', salesCr: 234, operatingProfitCr: 133, opmPct: 56.8, netProfitCr: 111 },
      { quarter: 'Q4 FY26', salesCr: 181, operatingProfitCr: 105, opmPct: 58.0, netProfitCr: 88 },
      { quarter: 'Q3 FY26', salesCr: 192, operatingProfitCr: -20, opmPct: -10.4, netProfitCr: -5 },
      { quarter: 'Q2 FY26', salesCr: 166, operatingProfitCr: -19, opmPct: -11.4, netProfitCr: -19 },
    ],
    shareholding: { promoter: 0.0, fii: 22.8, dii: 55.4, public: 21.8 },
    catalysts: ['Record gold, silver, and crude options ADT', 'Post-platform-migration operating leverage'],
    risks: ['Commodity volatility cooling down', 'New exchange competition'],
    swingOutlook: 'Well-formed cup and handle near ₹6,240 pivot; breakout supported by institutional volume.',
  },
  {
    symbol: 'INDHOTEL',
    name: 'Indian Hotels Company Ltd',
    sector: 'Hospitality & Leisure',
    industry: 'Hotels & Resorts',
    marketCapCr: 108400,
    basePrice: 762,
    changePct: 1.88,
    high52wMult: 1.07,
    low52wMult: 0.62,
    avgVolume20d: 3100000,
    rsi14: 63.4,
    profile: 'darvas_box',
    overview: 'Tata Group hospitality powerhouse operating Taj, SeleQtions, Vivanta, and Ginger hotels with asset-light management contract expansion.',
    fundamentals: { pe: 69.2, pb: 10.6, roe: 16.4, roce: 19.2, debtToEquity: 0.03, eps: 11.0, divYield: 0.23, revenueGrowthYoY: 27.3, profitGrowthYoY: 42.1, salesCagr3Y: 54.0, profitCagr3Y: 78.0 },
    quarterlyResults: [
      { quarter: 'Q2 FY27', salesCr: 1826, operatingProfitCr: 501, opmPct: 27.4, netProfitCr: 555 },
      { quarter: 'Q1 FY27', salesCr: 1550, operatingProfitCr: 450, opmPct: 29.0, netProfitCr: 248 },
      { quarter: 'Q4 FY26', salesCr: 1905, operatingProfitCr: 660, opmPct: 34.6, netProfitCr: 418 },
      { quarter: 'Q3 FY26', salesCr: 1964, operatingProfitCr: 732, opmPct: 37.3, netProfitCr: 452 },
      { quarter: 'Q2 FY26', salesCr: 1433, operatingProfitCr: 355, opmPct: 24.8, netProfitCr: 167 },
    ],
    shareholding: { promoter: 38.1, fii: 27.4, dii: 18.6, public: 15.9 },
    catalysts: ['Strong winter wedding & corporate MICE ARR growth', '300+ pipeline hotels driving fee-based growth'],
    risks: ['Seasonal Q1/Q2 occupancy moderation', 'High valuation multiple'],
    swingOutlook: 'Tight Darvas Box breakout above ₹755 with rising volume and clean 20 DMA support underneath.',
  },
  {
    symbol: 'MAXHEALTH',
    name: 'Max Healthcare Institute Ltd',
    sector: 'Healthcare',
    industry: 'Multi-Specialty Hospitals',
    marketCapCr: 102600,
    basePrice: 1055,
    changePct: 2.04,
    high52wMult: 1.06,
    low52wMult: 0.65,
    avgVolume20d: 1750000,
    rsi14: 61.5,
    profile: 'pole_flag',
    overview: 'One of India’s largest private hospital networks with industry-leading ARPOB and brownfield bed expansion across NCR, Maharashtra, and UP.',
    fundamentals: { pe: 74.1, pb: 10.4, roe: 14.9, roce: 18.6, debtToEquity: 0.14, eps: 14.2, divYield: 0.14, revenueGrowthYoY: 22.8, profitGrowthYoY: 18.4, salesCagr3Y: 21.0, profitCagr3Y: 32.5 },
    quarterlyResults: [
      { quarter: 'Q2 FY27', salesCr: 2110, operatingProfitCr: 562, opmPct: 26.6, netProfitCr: 349 },
      { quarter: 'Q1 FY27', salesCr: 1935, operatingProfitCr: 498, opmPct: 25.7, netProfitCr: 295 },
      { quarter: 'Q4 FY26', salesCr: 1790, operatingProfitCr: 492, opmPct: 27.5, netProfitCr: 311 },
      { quarter: 'Q3 FY26', salesCr: 1682, operatingProfitCr: 465, opmPct: 27.6, netProfitCr: 338 },
      { quarter: 'Q2 FY26', salesCr: 1718, operatingProfitCr: 472, opmPct: 27.5, netProfitCr: 336 },
    ],
    shareholding: { promoter: 23.7, fii: 56.8, dii: 12.1, public: 7.4 },
    catalysts: ['Brownfield bed additions in Dwarka, Lucknow, and Nagpur', 'Rising international medical tourism revenue'],
    risks: ['CGHS pricing caps', 'Acquisition integration costs'],
    swingOutlook: 'Flag breakout above ₹1,045 after a sharp institutional impulse leg; clean risk-reward below flag low.',
  },
  {
    symbol: 'SUNPHARMA',
    name: 'Sun Pharmaceutical Industries',
    sector: 'Healthcare',
    industry: 'Specialty & Generic Pharma',
    marketCapCr: 446000,
    basePrice: 1860,
    changePct: 0.62,
    high52wMult: 1.06,
    low52wMult: 0.74,
    avgVolume20d: 2100000,
    rsi14: 59.1,
    profile: 'nr7_inside',
    overview: 'India’s largest pharmaceutical company with a high-margin global specialty dermatology and ophthalmology portfolio alongside domestic leadership.',
    fundamentals: { pe: 40.4, pb: 6.7, roe: 17.6, roce: 20.8, debtToEquity: 0.04, eps: 46.0, divYield: 0.72, revenueGrowthYoY: 11.4, profitGrowthYoY: 27.9, salesCagr3Y: 13.2, profitCagr3Y: 41.0 },
    quarterlyResults: [
      { quarter: 'Q2 FY27', salesCr: 13290, operatingProfitCr: 3939, opmPct: 29.6, netProfitCr: 3040 },
      { quarter: 'Q1 FY27', salesCr: 12650, operatingProfitCr: 3608, opmPct: 28.5, netProfitCr: 2836 },
      { quarter: 'Q4 FY26', salesCr: 11980, operatingProfitCr: 3035, opmPct: 25.3, netProfitCr: 2655 },
      { quarter: 'Q3 FY26', salesCr: 12380, operatingProfitCr: 3477, opmPct: 28.1, netProfitCr: 2524 },
      { quarter: 'Q2 FY26', salesCr: 12190, operatingProfitCr: 3179, opmPct: 26.1, netProfitCr: 2376 },
    ],
    shareholding: { promoter: 54.5, fii: 18.0, dii: 19.2, public: 8.3 },
    catalysts: ['Ilumya and Winlevi specialty ramp-up driving margin expansion', 'Outperformance in Indian chronic therapies'],
    risks: ['USFDA plant inspection observations', 'Specialty R&D spend elevation'],
    swingOutlook: 'Tight NR7 Inside Bar coiled near all-time range highs; low-risk entry on break above mother candle high.',
  },
  {
    symbol: 'TATAMOTORS',
    name: 'Tata Motors Ltd',
    sector: 'Automobiles',
    industry: 'PV, EV & Commercial Vehicles',
    marketCapCr: 312000,
    basePrice: 848,
    changePct: 2.65,
    high52wMult: 1.38,
    low52wMult: 0.89,
    avgVolume20d: 12400000,
    rsi14: 55.4,
    profile: 'pdh_breakout',
    overview: 'Global automotive leader owning Jaguar Land Rover alongside India’s dominant commercial vehicle and passenger EV franchise.',
    fundamentals: { pe: 9.8, pb: 3.4, roe: 32.8, roce: 21.4, debtToEquity: 0.92, eps: 86.5, divYield: 0.71, revenueGrowthYoY: 4.5, profitGrowthYoY: 14.2, salesCagr3Y: 20.5, profitCagr3Y: 45.0 },
    quarterlyResults: [
      { quarter: 'Q2 FY27', salesCr: 101450, operatingProfitCr: 11730, opmPct: 11.6, netProfitCr: 3450 },
      { quarter: 'Q1 FY27', salesCr: 108048, operatingProfitCr: 15785, opmPct: 14.6, netProfitCr: 5692 },
      { quarter: 'Q4 FY26', salesCr: 119986, operatingProfitCr: 17135, opmPct: 14.3, netProfitCr: 17528 },
      { quarter: 'Q3 FY26', salesCr: 110577, operatingProfitCr: 15418, opmPct: 13.9, netProfitCr: 7145 },
      { quarter: 'Q2 FY26', salesCr: 105128, operatingProfitCr: 13767, opmPct: 13.1, netProfitCr: 3832 },
    ],
    shareholding: { promoter: 42.6, fii: 20.5, dii: 16.4, public: 20.5 },
    catalysts: ['Planned demerger unlocking CV and PV/JLR value', 'JLR net-debt-zero target and Defender mix'],
    risks: ['Luxury demand moderation in China & Europe', 'Domestic PV inventory normalization'],
    swingOutlook: 'Mean-reversion reversal clearing Previous Day High with 1.8x volume surge.',
  },
  {
    symbol: 'ZOMATO',
    name: 'Zomato Ltd (Eternal)',
    sector: 'Consumer Tech',
    industry: 'Food Delivery & Quick Commerce',
    marketCapCr: 256000,
    basePrice: 282,
    changePct: 3.92,
    high52wMult: 1.07,
    low52wMult: 0.51,
    avgVolume20d: 48000000,
    rsi14: 66.2,
    profile: 'volume_breakout',
    overview: 'India’s leading food delivery and quick-commerce (Blinkit) platform scaling dark-store density and B2B Hyperpure supplies.',
    fundamentals: { pe: 285.0, pb: 11.9, roe: 4.5, roce: 5.2, debtToEquity: 0.03, eps: 0.99, divYield: 0.0, revenueGrowthYoY: 68.5, profitGrowthYoY: 388.0, salesCagr3Y: 82.0, profitCagr3Y: 95.0 },
    quarterlyResults: [
      { quarter: 'Q2 FY27', salesCr: 4799, operatingProfitCr: 226, opmPct: 4.7, netProfitCr: 176 },
      { quarter: 'Q1 FY27', salesCr: 4206, operatingProfitCr: 177, opmPct: 4.2, netProfitCr: 253 },
      { quarter: 'Q4 FY26', salesCr: 3562, operatingProfitCr: 86, opmPct: 2.4, netProfitCr: 175 },
      { quarter: 'Q3 FY26', salesCr: 3288, operatingProfitCr: 51, opmPct: 1.6, netProfitCr: 138 },
      { quarter: 'Q2 FY26', salesCr: 2848, operatingProfitCr: -47, opmPct: -1.7, netProfitCr: 36 },
    ],
    shareholding: { promoter: 0.0, fii: 52.5, dii: 17.8, public: 29.7 },
    catalysts: ['Blinkit GOV doubling YoY with improving contribution margin', 'Going-out ticketing vertical scaling'],
    risks: ['Quick commerce dark-store competitive intensity', 'High multiple sensitivity'],
    swingOutlook: 'Heavy institutional volume expansion (~3x 20D avg) clearing multi-week resistance.',
  },
  {
    symbol: 'JIOFIN',
    name: 'Jio Financial Services Ltd',
    sector: 'Financials',
    industry: 'Digital NBFC & Asset Management',
    marketCapCr: 214000,
    basePrice: 336,
    changePct: 2.41,
    high52wMult: 1.17,
    low52wMult: 0.69,
    avgVolume20d: 16200000,
    rsi14: 62.1,
    profile: 'rocket_base',
    overview: 'Reliance-backed diversified financial services platform expanding across lending, payments, insurance broking, and BlackRock asset management JV.',
    fundamentals: { pe: 132.0, pb: 1.54, roe: 1.4, roce: 1.8, debtToEquity: 0.0, eps: 2.54, divYield: 0.0, revenueGrowthYoY: 14.0, profitGrowthYoY: 3.1, salesCagr3Y: 22.0, profitCagr3Y: 18.0 },
    quarterlyResults: [
      { quarter: 'Q2 FY27', salesCr: 694, operatingProfitCr: 552, opmPct: 79.5, netProfitCr: 689 },
      { quarter: 'Q1 FY27', salesCr: 418, operatingProfitCr: 311, opmPct: 74.4, netProfitCr: 313 },
      { quarter: 'Q4 FY26', salesCr: 418, operatingProfitCr: 311, opmPct: 74.4, netProfitCr: 311 },
      { quarter: 'Q3 FY26', salesCr: 414, operatingProfitCr: 310, opmPct: 74.9, netProfitCr: 294 },
      { quarter: 'Q2 FY26', salesCr: 608, operatingProfitCr: 512, opmPct: 84.2, netProfitCr: 668 },
    ],
    shareholding: { promoter: 47.1, fii: 17.5, dii: 12.6, public: 22.8 },
    catalysts: ['Jio BlackRock mutual fund & broking license rollout', 'Secured lending book ramp-up'],
    risks: ['Early-stage operating scale relative to market cap', 'Regulatory timelines'],
    swingOutlook: 'Tight rocket-base shelf holding gains after sharp initial rally; clean breakout structure.',
  },
  {
    symbol: 'ANGELONE',
    name: 'Angel One Ltd',
    sector: 'Capital Markets',
    industry: 'Retail Broking & Wealth Tech',
    marketCapCr: 28400,
    basePrice: 3145,
    changePct: 2.75,
    high52wMult: 1.24,
    low52wMult: 0.65,
    avgVolume20d: 1650000,
    rsi14: 64.9,
    profile: 'bullish_consolidation',
    secondaryProfile: 'hourly_sideways',
    overview: 'Technology-led retail broking and wealth distribution fintech operating SuperApp and SmartAPI developer ecosystem across India.',
    fundamentals: { pe: 21.8, pb: 5.4, roe: 31.5, roce: 28.4, debtToEquity: 0.62, eps: 144.2, divYield: 1.15, revenueGrowthYoY: 44.6, profitGrowthYoY: 39.2, salesCagr3Y: 49.0, profitCagr3Y: 54.0 },
    quarterlyResults: [
      { quarter: 'Q2 FY27', salesCr: 1515, operatingProfitCr: 605, opmPct: 39.9, netProfitCr: 423 },
      { quarter: 'Q1 FY27', salesCr: 1405, operatingProfitCr: 424, opmPct: 30.2, netProfitCr: 293 },
      { quarter: 'Q4 FY26', salesCr: 1357, operatingProfitCr: 482, opmPct: 35.5, netProfitCr: 340 },
      { quarter: 'Q3 FY26', salesCr: 1059, operatingProfitCr: 368, opmPct: 34.7, netProfitCr: 260 },
      { quarter: 'Q2 FY26', salesCr: 1048, operatingProfitCr: 417, opmPct: 39.8, netProfitCr: 304 },
    ],
    shareholding: { promoter: 35.6, fii: 16.4, dii: 14.2, public: 33.8 },
    catalysts: ['Client base scaling above 2.7 crore with MTF & wealth monetization', 'AMC and credit distribution diversification'],
    risks: ['F&O regulatory volume impact', 'Customer acquisition cost cycles'],
    swingOutlook: 'Constructive bullish consolidation right under ₹3,165 supply zone with hourly sideways tightness.',
  },
];

export function getDemoStocks(): StockRecord[] {
  return STOCK_SEEDS.map((seed) => {
    const dailyCandles = buildDailyCandles(seed);
    const hourlyCandles = buildHourlyCandles(seed, dailyCandles);
    const latest = dailyCandles[dailyCandles.length - 1];
    const ltp = latest.close;
    const dma20 = latest.dma20 ?? round2(ltp * 0.98);
    const dma50 = latest.dma50 ?? round2(ltp * 0.945);
    const dma200 = round2(ltp * 0.855);

    const recentLows = dailyCandles.slice(-10).map((c) => c.low);
    const recentHighs = dailyCandles.slice(-15).map((c) => c.high);
    const s1 = round2(Math.min(...recentLows.slice(-5)));
    const s2 = round2(Math.min(...recentLows) * 0.985);
    const r1 = round2(Math.max(...recentHighs) * 1.005);
    const r2 = round2(r1 * 1.055);

    const prevClose = dailyCandles[dailyCandles.length - 2]?.close ?? round2(ltp / (1 + seed.changePct / 100));
    const relVolume = seed.avgVolume20d > 0 ? round2(latest.volume / seed.avgVolume20d) : 1;

    return {
      symbol: seed.symbol,
      name: seed.name,
      exchange: 'NSE',
      sector: seed.sector,
      industry: seed.industry,
      themes: [seed.sector, seed.industry],
      marketCapCr: seed.marketCapCr,
      ltp,
      prevClose,
      changePct: seed.changePct,
      high52w: round2(ltp * seed.high52wMult),
      low52w: round2(ltp * seed.low52wMult),
      volume: latest.volume,
      avgVolume20d: seed.avgVolume20d,
      relVolume,
      relativeStrengthVsNifty: round2(seed.changePct),
      dailyTrend: ltp > dma20 && dma20 >= dma50 * 0.99 ? 'UPTREND' : ltp < dma20 ? 'DOWNTREND' : 'SIDEWAYS',
      weeklyTrend: ltp > dma50 ? 'UPTREND' : 'SIDEWAYS',
      dma20,
      dma50,
      dma200,
      rsi14: seed.rsi14,
      overview: seed.overview,
      fundamentals: seed.fundamentals,
      quarterlyResults: seed.quarterlyResults,
      shareholding: seed.shareholding,
      supportLevels: [s1, s2],
      resistanceLevels: [r1, r2],
      catalysts: seed.catalysts,
      risks: seed.risks,
      swingOutlook: seed.swingOutlook,
      dailyCandles,
      weeklyCandles: [],
      hourlyCandles,
      intradayCandles: [],
      dataQuality: 'DEMO',
      lastUpdated: new Date().toISOString(),
    };
  });
}
