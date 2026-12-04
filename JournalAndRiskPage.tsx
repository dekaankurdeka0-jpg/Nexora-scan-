import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Cpu,
  ExternalLink,
  Plus,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import type { MarketProviderStatus, StockRecord } from '../types/market';
import type { JournalEntry, MarginType, TradeStatus } from '../types/user';
import {
  calculateJournalPnl,
  calculateRMultiple,
  estimateDeliveryCharges,
  formatDataQualityLabel,
  formatINR,
  formatPct,
  formatPriceINR,
} from '../utils/formatters';

interface JournalAndRiskPageProps {
  initialTab: 'journal' | 'analytics' | 'risk' | 'architecture';
  stocks: StockRecord[];
  providerStatus: MarketProviderStatus | null;
  riskPrefill?: { symbol: string; entry: number; sl: number; target: number } | null;
  journalPrefill?: {
    symbol: string;
    stockName: string;
    sector?: string;
    entry: number;
    sl: number;
    target: number;
    setupName: string;
  } | null;
}

const MISTAKE_TAGS = [
  'Planned Execution',
  'Chased Breakout',
  'Oversized Position',
  'Moved Stop Loss',
  'Exited Early',
  'No Volume Confirmation',
  'Ignored Market Trend',
  'MTF Overnight Overleverage',
];

function isValidHttpsUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function JournalAndRiskPage({
  initialTab,
  stocks,
  providerStatus,
  riskPrefill,
  journalPrefill,
}: JournalAndRiskPageProps) {
  const {
    profile,
    journal,
    createJournalEntry,
    updateJournalEntry,
    deleteJournalEntry,
    updateProfileSettings,
  } = useAuth();

  const [tab, setTab] = useState<'journal' | 'analytics' | 'risk' | 'architecture'>(initialTab);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  // --- JOURNAL FORM STATE ---
  const [showForm, setShowForm] = useState(false);
  const [editingEntry, setEditingEntry] = useState<JournalEntry | null>(null);
  const [symbol, setSymbol] = useState('HAL');
  const [stockName, setStockName] = useState('Hindustan Aeronautics Ltd');
  const [setupName, setSetupName] = useState('VCP Pattern');
  const [sector, setSector] = useState('Defence & Aerospace');
  const [tradeDate, setTradeDate] = useState(new Date().toISOString().slice(0, 10));
  const [status, setStatus] = useState<TradeStatus>('CLOSED');
  const [marginType, setMarginType] = useState<MarginType>('CASH');
  const [entryPrice, setEntryPrice] = useState('4485');
  const [exitPrice, setExitPrice] = useState('4690');
  const [quantity, setQuantity] = useState('15');
  const [stopLoss, setStopLoss] = useState('4370');
  const [target, setTarget] = useState('4760');
  const [partialExitQty, setPartialExitQty] = useState('0');
  const [partialExitPrice, setPartialExitPrice] = useState('0');
  const [manualCharges, setManualCharges] = useState<string>('');
  const [beforeCapital, setBeforeCapital] = useState(
    String(profile?.defaultCapital ?? 100000)
  );
  const [tradeReason, setTradeReason] = useState('');
  const [mistakesLessons, setMistakesLessons] = useState('');
  const [screenshotUrl, setScreenshotUrl] = useState('');
  const [mistakeTags, setMistakeTags] = useState<string[]>(['Planned Execution']);
  const [planCompliant, setPlanCompliant] = useState(true);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (journalPrefill) {
      setTab('journal');
      setShowForm(true);
      setEditingEntry(null);
      const found = stocks.find((s) => s.symbol === journalPrefill.symbol);
      setSymbol(journalPrefill.symbol);
      setStockName(journalPrefill.stockName);
      setSector(journalPrefill.sector ?? found?.sector ?? 'NSE Equity');
      setSetupName(journalPrefill.setupName);
      setStatus('OPEN');
      setMarginType('CASH');
      setEntryPrice(String(journalPrefill.entry));
      setExitPrice('0');
      setStopLoss(String(journalPrefill.sl));
      setTarget(String(journalPrefill.target));
      setPartialExitQty('0');
      setPartialExitPrice('0');
      setManualCharges('');
      setScreenshotUrl('');
      setMistakeTags(['Planned Execution']);
      setPlanCompliant(true);
      setFormError(null);
    }
  }, [journalPrefill, stocks]);

  const parsedEntry = Number(entryPrice) || 0;
  const parsedExit = Number(exitPrice) || 0;
  const parsedQty = Math.max(0, Number(quantity) || 0);
  const parsedSl = Number(stopLoss) || 0;
  const parsedTarget = Number(target) || 0;
  const parsedPartialQty = Math.max(0, Number(partialExitQty) || 0);
  const parsedPartialPrice = Number(partialExitPrice) || 0;
  const parsedBeforeCap = Math.max(0, Number(beforeCapital) || 0);

  const autoCharges = useMemo(() => {
    if (status === 'OPEN') return 0;
    const effectiveExit =
      status === 'PARTIAL' ? parsedPartialPrice : parsedExit || parsedPartialPrice;
    const effectiveQty = status === 'PARTIAL' ? parsedPartialQty : parsedQty;
    return estimateDeliveryCharges(parsedEntry, effectiveExit, effectiveQty, marginType, 4);
  }, [status, parsedEntry, parsedExit, parsedPartialPrice, parsedPartialQty, parsedQty, marginType]);

  const effectiveCharges =
    manualCharges !== '' ? Math.max(0, Number(manualCharges) || 0) : autoCharges;

  const pnlPreview = useMemo(
    () =>
      calculateJournalPnl({
        entryPrice: parsedEntry,
        exitPrice: parsedExit,
        quantity: parsedQty,
        partialExitQty: parsedPartialQty,
        partialExitPrice: parsedPartialPrice,
        charges: effectiveCharges,
        beforeCapital: parsedBeforeCap,
        status,
      }),
    [
      parsedEntry,
      parsedExit,
      parsedQty,
      parsedPartialQty,
      parsedPartialPrice,
      effectiveCharges,
      parsedBeforeCap,
      status,
    ]
  );

  const previewRMultiple = useMemo(() => {
    if (status === 'OPEN') return 0;
    const exitRef = status === 'PARTIAL' ? parsedPartialPrice : parsedExit || parsedPartialPrice;
    return calculateRMultiple(parsedEntry, exitRef, parsedSl);
  }, [status, parsedEntry, parsedExit, parsedPartialPrice, parsedSl]);

  const isSlMissing = parsedSl <= 0;

  function openNewTradeForm() {
    const firstStock = stocks[0];
    setEditingEntry(null);
    setSymbol(firstStock?.symbol ?? 'TRENT');
    setStockName(firstStock?.name ?? 'Trent Ltd');
    setSector(firstStock?.sector ?? 'Consumer Discretionary');
    setSetupName('VCP Pattern');
    setTradeDate(new Date().toISOString().slice(0, 10));
    setStatus('OPEN');
    setMarginType('CASH');
    setEntryPrice(String(firstStock?.ltp ?? 1000));
    setExitPrice('0');
    setQuantity('10');
    setStopLoss(String(firstStock?.supportLevels[0] ?? 950));
    setTarget(String(firstStock?.resistanceLevels[1] ?? 1120));
    setPartialExitQty('0');
    setPartialExitPrice('0');
    setManualCharges('');
    setBeforeCapital(String(profile?.defaultCapital ?? 100000));
    setTradeReason('');
    setMistakesLessons('');
    setScreenshotUrl('');
    setMistakeTags(['Planned Execution']);
    setPlanCompliant(true);
    setFormError(null);
    setShowForm(true);
  }

  function startEditing(entry: JournalEntry) {
    setEditingEntry(entry);
    setSymbol(entry.symbol);
    setStockName(entry.stockName);
    setSector(entry.sector ?? 'NSE Equity');
    setSetupName(entry.setupName);
    setTradeDate(entry.tradeDate);
    setStatus(entry.status);
    setMarginType(entry.marginType ?? 'CASH');
    setEntryPrice(String(entry.entryPrice));
    setExitPrice(String(entry.exitPrice));
    setQuantity(String(entry.quantity));
    setStopLoss(String(entry.stopLoss));
    setTarget(String(entry.target));
    setPartialExitQty(String(entry.partialExitQty));
    setPartialExitPrice(String(entry.partialExitPrice));
    setManualCharges(String(entry.charges));
    setBeforeCapital(String(entry.beforeCapital));
    setTradeReason(entry.tradeReason);
    setMistakesLessons(entry.mistakesLessons);
    setScreenshotUrl(entry.screenshotUrl ?? '');
    setMistakeTags(entry.mistakeTags ?? []);
    setPlanCompliant(entry.planCompliant ?? true);
    setFormError(null);
    setShowForm(true);
  }

  function toggleMistakeTag(tag: string) {
    setMistakeTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
    );
  }

  async function handleSaveJournal(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    if (parsedEntry <= 0 || parsedQty <= 0) {
      setFormError('Entry price and quantity must be greater than zero.');
      return;
    }
    if (!isValidHttpsUrl(screenshotUrl)) {
      setFormError('Screenshot URL must start with https:// or be left blank.');
      return;
    }

    setSubmitting(true);
    try {
      if (editingEntry) {
        await updateJournalEntry(editingEntry.id, editingEntry.status, {
          status,
          marginType,
          sector,
          exitPrice: parsedExit,
          stopLoss: parsedSl,
          target: parsedTarget,
          partialExitQty: parsedPartialQty,
          partialExitPrice: parsedPartialPrice,
          charges: effectiveCharges,
          grossPnl: pnlPreview.grossPnl,
          netPnl: pnlPreview.netPnl,
          rMultiple: previewRMultiple,
          afterCapital: pnlPreview.afterCapital,
          tradeReason,
          mistakesLessons,
          screenshotUrl: screenshotUrl.trim(),
          mistakeTags,
          planCompliant,
        });
      } else {
        await createJournalEntry({
          symbol,
          stockName,
          sector,
          setupName,
          tradeDate,
          status,
          marginType,
          entryPrice: parsedEntry,
          exitPrice: parsedExit,
          quantity: parsedQty,
          stopLoss: parsedSl,
          target: parsedTarget,
          partialExitQty: parsedPartialQty,
          partialExitPrice: parsedPartialPrice,
          charges: effectiveCharges,
          grossPnl: pnlPreview.grossPnl,
          netPnl: pnlPreview.netPnl,
          rMultiple: previewRMultiple,
          beforeCapital: parsedBeforeCap,
          afterCapital: pnlPreview.afterCapital,
          tradeReason,
          mistakesLessons,
          screenshotUrl: screenshotUrl.trim(),
          mistakeTags,
          planCompliant,
        });
      }
      setShowForm(false);
      setEditingEntry(null);
    } finally {
      setSubmitting(false);
    }
  }

  // --- PERFORMANCE ANALYTICS (Computed Strictly From Actual Journal Data) ---
  const analytics = useMemo(() => {
    const realizedTrades = journal.filter((j) => j.status === 'CLOSED' || j.status === 'PARTIAL');
    const closedTrades = journal.filter((j) => j.status === 'CLOSED');
    const sortedChrono = [...realizedTrades].sort((a, b) =>
      a.tradeDate.localeCompare(b.tradeDate)
    );

    const winners = realizedTrades.filter((t) => t.netPnl > 0);
    const losers = realizedTrades.filter((t) => t.netPnl < 0);
    const grossWins = winners.reduce((sum, t) => sum + t.netPnl, 0);
    const grossLosses = Math.abs(losers.reduce((sum, t) => sum + t.netPnl, 0));
    const totalNetPnl = realizedTrades.reduce((sum, t) => sum + t.netPnl, 0);
    const winRate =
      realizedTrades.length > 0
        ? Math.round((winners.length / realizedTrades.length) * 1000) / 10
        : 0;
    const avgWinner = winners.length > 0 ? grossWins / winners.length : 0;
    const avgLoser = losers.length > 0 ? -grossLosses / losers.length : 0;
    const profitFactor =
      grossLosses > 0
        ? Math.round((grossWins / grossLosses) * 100) / 100
        : grossWins > 0
          ? 99.9
          : 0;

    const rValues = realizedTrades
      .map((t) =>
        typeof t.rMultiple === 'number' && t.rMultiple !== 0
          ? t.rMultiple
          : calculateRMultiple(t.entryPrice, t.exitPrice || t.partialExitPrice, t.stopLoss)
      )
      .filter((r) => r !== 0);
    const avgR =
      rValues.length > 0
        ? Math.round((rValues.reduce((s, r) => s + r, 0) / rValues.length) * 100) / 100
        : 0;

    let bestTrade: JournalEntry | null = null;
    let worstTrade: JournalEntry | null = null;
    for (const t of realizedTrades) {
      if (!bestTrade || t.netPnl > bestTrade.netPnl) bestTrade = t;
      if (!worstTrade || t.netPnl < worstTrade.netPnl) worstTrade = t;
    }

    // Cumulative equity curve & max drawdown
    const startingCap = profile?.defaultCapital ?? 100000;
    let runningEq = startingCap;
    let peak = startingCap;
    let maxDrawdownRs = 0;
    let maxDrawdownPct = 0;
    const equityCurve = [{ label: 'Start', equity: startingCap }];

    for (const t of sortedChrono) {
      runningEq += t.netPnl;
      if (runningEq > peak) peak = runningEq;
      const dd = peak - runningEq;
      if (dd > maxDrawdownRs) {
        maxDrawdownRs = dd;
        maxDrawdownPct = peak > 0 ? (dd / peak) * 100 : 0;
      }
      equityCurve.push({ label: t.tradeDate, equity: Math.round(runningEq) });
    }

    // Groupings
    const bySetup = new Map<string, { count: number; wins: number; netPnl: number }>();
    const bySector = new Map<string, { count: number; wins: number; netPnl: number }>();
    const byMonth = new Map<string, { count: number; wins: number; netPnl: number }>();
    const byMargin = {
      CASH: { count: 0, wins: 0, netPnl: 0 },
      MTF: { count: 0, wins: 0, netPnl: 0 },
    };
    const mistakeCounts = new Map<string, number>();

    for (const t of realizedTrades) {
      const setup = t.setupName || 'Unspecified';
      const sEntry = bySetup.get(setup) ?? { count: 0, wins: 0, netPnl: 0 };
      sEntry.count += 1;
      if (t.netPnl > 0) sEntry.wins += 1;
      sEntry.netPnl += t.netPnl;
      bySetup.set(setup, sEntry);

      const sec = t.sector || 'Unspecified';
      const secEntry = bySector.get(sec) ?? { count: 0, wins: 0, netPnl: 0 };
      secEntry.count += 1;
      if (t.netPnl > 0) secEntry.wins += 1;
      secEntry.netPnl += t.netPnl;
      bySector.set(sec, secEntry);

      const month = t.tradeDate.slice(0, 7);
      const mEntry = byMonth.get(month) ?? { count: 0, wins: 0, netPnl: 0 };
      mEntry.count += 1;
      if (t.netPnl > 0) mEntry.wins += 1;
      mEntry.netPnl += t.netPnl;
      byMonth.set(month, mEntry);

      const mType: MarginType = t.marginType === 'MTF' ? 'MTF' : 'CASH';
      byMargin[mType].count += 1;
      if (t.netPnl > 0) byMargin[mType].wins += 1;
      byMargin[mType].netPnl += t.netPnl;
    }

    for (const t of journal) {
      for (const tag of t.mistakeTags ?? []) {
        mistakeCounts.set(tag, (mistakeCounts.get(tag) ?? 0) + 1);
      }
    }

    return {
      totalLogged: journal.length,
      closedCount: closedTrades.length,
      realizedCount: realizedTrades.length,
      totalNetPnl,
      winRate,
      avgWinner,
      avgLoser,
      profitFactor,
      avgR,
      maxDrawdownRs: Math.round(maxDrawdownRs),
      maxDrawdownPct: Math.round(maxDrawdownPct * 100) / 100,
      bestTrade,
      worstTrade,
      equityCurve,
      bySetup: Array.from(bySetup.entries()).sort((a, b) => b[1].netPnl - a[1].netPnl),
      bySector: Array.from(bySector.entries()).sort((a, b) => b[1].netPnl - a[1].netPnl),
      byMonth: Array.from(byMonth.entries()).sort((a, b) => b[0].localeCompare(a[0])),
      byMargin,
      mistakeFrequency: Array.from(mistakeCounts.entries()).sort((a, b) => b[1] - a[1]),
    };
  }, [journal, profile?.defaultCapital]);

  // --- RISK MANAGEMENT CALCULATOR STATE ---
  const [riskCapital, setRiskCapital] = useState(String(profile?.defaultCapital ?? 100000));
  const [riskPct, setRiskPct] = useState(String(profile?.defaultRiskPercent ?? 1.0));
  const [riskSymbol, setRiskSymbol] = useState(riskPrefill?.symbol ?? 'HAL');
  const [riskEntry, setRiskEntry] = useState(String(riskPrefill?.entry ?? 4485));
  const [riskSl, setRiskSl] = useState(String(riskPrefill?.sl ?? 4370));
  const [riskTarget, setRiskTarget] = useState(String(riskPrefill?.target ?? 4760));
  const [riskMarginType, setRiskMarginType] = useState<MarginType>('CASH');
  const [riskHoldDays, setRiskHoldDays] = useState('4');
  const [partialBookPct, setPartialBookPct] = useState('50');

  useEffect(() => {
    if (riskPrefill) {
      setRiskSymbol(riskPrefill.symbol);
      setRiskEntry(String(riskPrefill.entry));
      setRiskSl(String(riskPrefill.sl));
      setRiskTarget(String(riskPrefill.target));
    }
  }, [riskPrefill]);

  const riskMetrics = useMemo(() => {
    const cap = Math.max(0, Number(riskCapital) || 0);
    const pct = Math.max(0, Number(riskPct) || 0);
    const entry = Number(riskEntry) || 0;
    const sl = Number(riskSl) || 0;
    const tgt = Number(riskTarget) || 0;
    const holdDays = Math.max(1, Number(riskHoldDays) || 4);

    const maxRiskRupees = (cap * pct) / 100;
    const slMissing = sl <= 0;
    const slInvalid = !slMissing && entry > 0 && sl >= entry;
    const riskPerShare = entry > sl && sl > 0 ? entry - sl : 0;
    const qty = riskPerShare > 0 ? Math.floor(maxRiskRupees / riskPerShare) : 0;

    const positionValue = qty * entry;
    const marginRequired = riskMarginType === 'MTF' ? Math.round(positionValue * 0.25) : positionValue;
    const rewardPerShare = tgt > entry ? tgt - entry : 0;
    const rrRatio = riskPerShare > 0 ? rewardPerShare / riskPerShare : 0;
    const potentialGrossProfit = qty * rewardPerShare;
    const estimatedCharges = estimateDeliveryCharges(
      entry,
      tgt > 0 ? tgt : entry,
      qty,
      riskMarginType,
      holdDays
    );
    const netEstimatedProfit = potentialGrossProfit - estimatedCharges;
    const partialShareCount = Math.floor((qty * (Number(partialBookPct) || 0)) / 100);
    const partialTarget15 = entry + riskPerShare * 1.5;

    const excessiveRiskWarning = pct > 2;
    const capitalExceededWarning = marginRequired > cap && cap > 0;
    const mtfLeverageWarning = riskMarginType === 'MTF';

    return {
      maxRiskRupees,
      slMissing,
      slInvalid,
      riskPerShare,
      qty,
      positionValue,
      marginRequired,
      rrRatio,
      potentialGrossProfit,
      estimatedCharges,
      netEstimatedProfit,
      partialShareCount,
      partialTarget15,
      excessiveRiskWarning,
      capitalExceededWarning,
      mtfLeverageWarning,
    };
  }, [
    riskCapital,
    riskPct,
    riskEntry,
    riskSl,
    riskTarget,
    riskMarginType,
    riskHoldDays,
    partialBookPct,
  ]);

  // --- ACCOUNT SETTINGS STATE ---
  const [profileName, setProfileName] = useState(profile?.displayName ?? '');
  const [profileCap, setProfileCap] = useState(String(profile?.defaultCapital ?? 100000));
  const [profileRiskPct, setProfileRiskPct] = useState(String(profile?.defaultRiskPercent ?? 1.0));
  const [profileTarget, setProfileTarget] = useState(String(profile?.dailyProfitTarget ?? 0));
  const [settingsSaved, setSettingsSaved] = useState(false);

  useEffect(() => {
    if (profile) {
      setProfileName(profile.displayName);
      setProfileCap(String(profile.defaultCapital));
      setProfileRiskPct(String(profile.defaultRiskPercent));
      setProfileTarget(String(profile.dailyProfitTarget));
    }
  }, [profile]);

  async function handleSaveAccountSettings(e: React.FormEvent) {
    e.preventDefault();
    await updateProfileSettings({
      displayName: profileName,
      defaultCapital: Number(profileCap) || 0,
      defaultRiskPercent: Number(profileRiskPct) || 1,
      dailyProfitTarget: Number(profileTarget) || 0,
    });
    setSettingsSaved(true);
    setTimeout(() => setSettingsSaved(false), 2500);
  }

  return (
    <div className="space-y-6">
      {/* Segmented Sub-Navigation */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-[#111827] border border-slate-800 rounded-xl w-fit">
          {[
            { id: 'journal', label: 'Trading Journal' },
            { id: 'analytics', label: 'Performance Analytics' },
            { id: 'risk', label: 'Risk & Position Sizer' },
            { id: 'architecture', label: 'Account & Market Feeds' },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id as typeof tab)}
              className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                tab === item.id
                  ? 'bg-sky-500 text-slate-950 font-semibold'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {tab === 'journal' && (
          <button
            type="button"
            onClick={openNewTradeForm}
            className="min-h-[40px] px-4 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold text-xs sm:text-sm inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Log New Trade</span>
          </button>
        )}
      </div>

      {/* TAB 1: TRADING JOURNAL */}
      {tab === 'journal' && (
        <div className="space-y-5">
          {showForm && (
            <form
              onSubmit={handleSaveJournal}
              className="bg-[#111827] border border-slate-800 rounded-2xl p-5 sm:p-6 space-y-5"
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-lg font-bold text-white">
                  {editingEntry ? `Update Trade · ${editingEntry.symbol}` : 'Record Swing Trade'}
                </h2>
                <button
                  type="button"
                  onClick={() => setShowForm(false)}
                  className="text-xs text-slate-400 hover:text-white cursor-pointer"
                >
                  Cancel
                </button>
              </div>

              {formError && (
                <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-300">
                  {formError}
                </div>
              )}

              {isSlMissing && (
                <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 flex items-center gap-2 text-xs text-red-300">
                  <ShieldAlert className="w-4 h-4 text-red-400 shrink-0" />
                  <span>
                    Warning: Stop Loss is missing or ₹0. Never enter a swing trade without a defined stop loss.
                  </span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 text-xs">
                <div>
                  <label className="text-slate-400 block mb-1">NSE Symbol</label>
                  <input
                    type="text"
                    required
                    disabled={!!editingEntry}
                    value={symbol}
                    onChange={(e) => {
                      const sym = e.target.value.toUpperCase();
                      setSymbol(sym);
                      const found = stocks.find((s) => s.symbol === sym);
                      if (found) {
                        setStockName(found.name);
                        setSector(found.sector);
                      }
                    }}
                    className="w-full min-h-[40px] px-3 py-2 rounded-lg bg-[#090D16] border border-slate-700 text-white font-mono-num uppercase disabled:opacity-60"
                  />
                </div>
                <div>
                  <label className="text-slate-400 block mb-1">Stock Name</label>
                  <input
                    type="text"
                    required
                    disabled={!!editingEntry}
                    value={stockName}
                    onChange={(e) => setStockName(e.target.value)}
                    className="w-full min-h-[40px] px-3 py-2 rounded-lg bg-[#090D16] border border-slate-700 text-white disabled:opacity-60"
                  />
                </div>
                <div>
                  <label className="text-slate-400 block mb-1">Sector</label>
                  <input
                    type="text"
                    disabled={editingEntry?.status === 'CLOSED'}
                    value={sector}
                    onChange={(e) => setSector(e.target.value)}
                    className="w-full min-h-[40px] px-3 py-2 rounded-lg bg-[#090D16] border border-slate-700 text-white disabled:opacity-60"
                  />
                </div>
                <div>
                  <label className="text-slate-400 block mb-1">Setup / Strategy</label>
                  <input
                    type="text"
                    required
                    disabled={!!editingEntry}
                    value={setupName}
                    onChange={(e) => setSetupName(e.target.value)}
                    className="w-full min-h-[40px] px-3 py-2 rounded-lg bg-[#090D16] border border-slate-700 text-white disabled:opacity-60"
                  />
                </div>
                <div>
                  <label className="text-slate-400 block mb-1">Trade Date</label>
                  <input
                    type="date"
                    required
                    disabled={!!editingEntry}
                    value={tradeDate}
                    onChange={(e) => setTradeDate(e.target.value)}
                    className="w-full min-h-[40px] px-3 py-2 rounded-lg bg-[#090D16] border border-slate-700 text-white font-mono-num disabled:opacity-60"
                  />
                </div>
                <div>
                  <label className="text-slate-400 block mb-1">Status</label>
                  <select
                    value={status}
                    disabled={editingEntry?.status === 'CLOSED'}
                    onChange={(e) => setStatus(e.target.value as TradeStatus)}
                    className="w-full min-h-[40px] px-3 py-2 rounded-lg bg-[#090D16] border border-slate-700 text-white disabled:opacity-60"
                  >
                    <option value="OPEN">OPEN</option>
                    <option value="PARTIAL">PARTIAL PROFIT BOOKED</option>
                    <option value="CLOSED">CLOSED</option>
                  </select>
                </div>
                <div>
                  <label className="text-slate-400 block mb-1">Trade Mode</label>
                  <select
                    value={marginType}
                    disabled={editingEntry?.status === 'CLOSED'}
                    onChange={(e) => setMarginType(e.target.value as MarginType)}
                    className="w-full min-h-[40px] px-3 py-2 rounded-lg bg-[#090D16] border border-slate-700 text-white disabled:opacity-60"
                  >
                    <option value="CASH">Cash Delivery (1x)</option>
                    <option value="MTF">MTF Leveraged (~4x)</option>
                  </select>
                </div>
                <div>
                  <label className="text-slate-400 block mb-1">Entry Price (₹)</label>
                  <input
                    type="number"
                    step="0.05"
                    min="0.05"
                    required
                    disabled={!!editingEntry}
                    value={entryPrice}
                    onChange={(e) => setEntryPrice(e.target.value)}
                    className="w-full min-h-[40px] px-3 py-2 rounded-lg bg-[#090D16] border border-slate-700 text-white font-mono-num disabled:opacity-60"
                  />
                </div>
                <div>
                  <label className="text-slate-400 block mb-1">Quantity</label>
                  <input
                    type="number"
                    min="1"
                    required
                    disabled={!!editingEntry}
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                    className="w-full min-h-[40px] px-3 py-2 rounded-lg bg-[#090D16] border border-slate-700 text-white font-mono-num disabled:opacity-60"
                  />
                </div>
                <div>
                  <label className="text-slate-400 block mb-1">Final Exit Price (₹)</label>
                  <input
                    type="number"
                    step="0.05"
                    min="0"
                    disabled={editingEntry?.status === 'CLOSED'}
                    value={exitPrice}
                    onChange={(e) => setExitPrice(e.target.value)}
                    className="w-full min-h-[40px] px-3 py-2 rounded-lg bg-[#090D16] border border-slate-700 text-white font-mono-num disabled:opacity-60"
                  />
                </div>
                <div>
                  <label className="text-slate-400 block mb-1">Stop Loss (₹)</label>
                  <input
                    type="number"
                    step="0.05"
                    min="0"
                    disabled={editingEntry?.status === 'CLOSED'}
                    value={stopLoss}
                    onChange={(e) => setStopLoss(e.target.value)}
                    className={`w-full min-h-[40px] px-3 py-2 rounded-lg bg-[#090D16] border text-white font-mono-num disabled:opacity-60 ${
                      isSlMissing ? 'border-red-500/70' : 'border-slate-700'
                    }`}
                  />
                </div>
                <div>
                  <label className="text-slate-400 block mb-1">Target (₹)</label>
                  <input
                    type="number"
                    step="0.05"
                    min="0"
                    disabled={editingEntry?.status === 'CLOSED'}
                    value={target}
                    onChange={(e) => setTarget(e.target.value)}
                    className="w-full min-h-[40px] px-3 py-2 rounded-lg bg-[#090D16] border border-slate-700 text-white font-mono-num disabled:opacity-60"
                  />
                </div>
                <div>
                  <label className="text-slate-400 block mb-1">Partial Booked Qty</label>
                  <input
                    type="number"
                    min="0"
                    max={parsedQty}
                    disabled={editingEntry?.status === 'CLOSED'}
                    value={partialExitQty}
                    onChange={(e) => setPartialExitQty(e.target.value)}
                    className="w-full min-h-[40px] px-3 py-2 rounded-lg bg-[#090D16] border border-slate-700 text-white font-mono-num disabled:opacity-60"
                  />
                </div>
                <div>
                  <label className="text-slate-400 block mb-1">Partial Exit Price (₹)</label>
                  <input
                    type="number"
                    step="0.05"
                    min="0"
                    disabled={editingEntry?.status === 'CLOSED'}
                    value={partialExitPrice}
                    onChange={(e) => setPartialExitPrice(e.target.value)}
                    className="w-full min-h-[40px] px-3 py-2 rounded-lg bg-[#090D16] border border-slate-700 text-white font-mono-num disabled:opacity-60"
                  />
                </div>
                <div>
                  <label className="text-slate-400 block mb-1">
                    Charges (₹, Est. {formatINR(autoCharges)})
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    disabled={editingEntry?.status === 'CLOSED'}
                    value={manualCharges}
                    placeholder={String(autoCharges)}
                    onChange={(e) => setManualCharges(e.target.value)}
                    className="w-full min-h-[40px] px-3 py-2 rounded-lg bg-[#090D16] border border-slate-700 text-white font-mono-num disabled:opacity-60"
                  />
                </div>
                <div>
                  <label className="text-slate-400 block mb-1">Before-Trade Capital (₹)</label>
                  <input
                    type="number"
                    min="0"
                    disabled={!!editingEntry}
                    value={beforeCapital}
                    onChange={(e) => setBeforeCapital(e.target.value)}
                    className="w-full min-h-[40px] px-3 py-2 rounded-lg bg-[#090D16] border border-slate-700 text-white font-mono-num disabled:opacity-60"
                  />
                </div>
              </div>

              {/* Auto-Calculated Preview Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 p-3.5 rounded-xl bg-[#090D16] border border-slate-800 text-xs">
                <div>
                  <span className="text-slate-400 block">Gross P&amp;L</span>
                  <span
                    className={`font-mono-num text-sm font-bold ${
                      pnlPreview.grossPnl >= 0 ? 'text-emerald-400' : 'text-red-400'
                    }`}
                  >
                    {formatINR(pnlPreview.grossPnl, true)}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block">Charges</span>
                  <span className="font-mono-num text-sm font-semibold text-slate-200">
                    {formatINR(effectiveCharges)}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block">Net P&amp;L</span>
                  <span
                    className={`font-mono-num text-sm font-bold ${
                      pnlPreview.netPnl >= 0 ? 'text-emerald-400' : 'text-red-400'
                    }`}
                  >
                    {formatINR(pnlPreview.netPnl, true)}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block">R-Multiple</span>
                  <span
                    className={`font-mono-num text-sm font-bold ${
                      previewRMultiple >= 0 ? 'text-sky-300' : 'text-red-400'
                    }`}
                  >
                    {previewRMultiple > 0 ? `+${previewRMultiple}R` : `${previewRMultiple}R`}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block">After-Trade Capital</span>
                  <span className="font-mono-num text-sm font-bold text-white">
                    {formatINR(pnlPreview.afterCapital)}
                  </span>
                </div>
              </div>

              {/* Notes, Screenshot & Mistake Tags */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
                <div>
                  <label className="text-slate-400 block mb-1">Trade Reason &amp; Entry Trigger</label>
                  <textarea
                    rows={2}
                    value={tradeReason}
                    onChange={(e) => setTradeReason(e.target.value)}
                    placeholder="Why did you take this setup?"
                    className="w-full px-3 py-2 rounded-lg bg-[#090D16] border border-slate-700 text-white"
                  />
                </div>
                <div>
                  <label className="text-slate-400 block mb-1">Mistakes &amp; Lessons</label>
                  <textarea
                    rows={2}
                    value={mistakesLessons}
                    onChange={(e) => setMistakesLessons(e.target.value)}
                    placeholder="What worked well or needs improvement?"
                    className="w-full px-3 py-2 rounded-lg bg-[#090D16] border border-slate-700 text-white"
                  />
                </div>
                <div>
                  <label className="text-slate-400 block mb-1">
                    Chart Screenshot URL (https:// optional)
                  </label>
                  <input
                    type="url"
                    value={screenshotUrl}
                    onChange={(e) => setScreenshotUrl(e.target.value)}
                    placeholder="https://www.tradingview.com/x/..."
                    className="w-full min-h-[40px] px-3 py-2 rounded-lg bg-[#090D16] border border-slate-700 text-white"
                  />
                </div>
                <div className="flex items-end">
                  <label className="flex items-center gap-2.5 min-h-[40px] px-3 py-2 rounded-lg bg-[#090D16] border border-slate-700 w-full cursor-pointer">
                    <input
                      type="checkbox"
                      checked={planCompliant}
                      onChange={(e) => setPlanCompliant(e.target.checked)}
                      className="rounded accent-sky-500"
                    />
                    <span className="text-slate-200">
                      Followed original trading plan &amp; SL discipline
                    </span>
                  </label>
                </div>
              </div>

              <div className="space-y-1.5 text-xs">
                <p className="text-slate-400">Execution / Mistake Tags</p>
                <div className="flex flex-wrap gap-1.5">
                  {MISTAKE_TAGS.map((tag) => {
                    const active = mistakeTags.includes(tag);
                    return (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => toggleMistakeTag(tag)}
                        className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-medium cursor-pointer transition-colors ${
                          active
                            ? tag === 'Planned Execution'
                              ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                              : 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                            : 'bg-[#090D16] border-slate-800 text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {tag}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="submit"
                  disabled={submitting}
                  className="min-h-[42px] px-5 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold text-xs sm:text-sm cursor-pointer"
                >
                  {submitting ? 'Saving...' : editingEntry ? 'Update Trade' : 'Save Trade Entry'}
                </button>
              </div>
            </form>
          )}

          {/* Journal Records List */}
          {journal.length === 0 ? (
            <div className="bg-[#111827] border border-dashed border-slate-800 rounded-2xl p-8 text-center space-y-3">
              <p className="text-base font-semibold text-white">Your trading journal is empty</p>
              <p className="text-xs text-slate-400 max-w-md mx-auto">
                Log swing trades with Cash/MTF mode, stop loss, R-multiple, charges, screenshot links,
                and execution tags. Analytics compute automatically from your recorded trades.
              </p>
              <button
                type="button"
                onClick={openNewTradeForm}
                className="min-h-[40px] px-4 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold text-xs cursor-pointer"
              >
                Log First Trade
              </button>
            </div>
          ) : (
            <div className="bg-[#111827] border border-slate-800/90 rounded-2xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-[#090D16] border-b border-slate-800 text-slate-400">
                    <tr>
                      <th className="py-3 px-3 font-medium">Date</th>
                      <th className="py-3 px-3 font-medium">Stock &amp; Setup</th>
                      <th className="py-3 px-3 font-medium">Mode / Status</th>
                      <th className="py-3 px-3 font-medium text-right">Entry</th>
                      <th className="py-3 px-3 font-medium text-right">Exit / Partial</th>
                      <th className="py-3 px-3 font-medium text-right">Qty</th>
                      <th className="py-3 px-3 font-medium text-right">SL / Target</th>
                      <th className="py-3 px-3 font-medium text-right">R-Mult</th>
                      <th className="py-3 px-3 font-medium text-right">Net P&amp;L</th>
                      <th className="py-3 px-3 font-medium text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {journal.map((entry) => {
                      const rVal =
                        typeof entry.rMultiple === 'number' && entry.rMultiple !== 0
                          ? entry.rMultiple
                          : calculateRMultiple(
                              entry.entryPrice,
                              entry.exitPrice || entry.partialExitPrice,
                              entry.stopLoss
                            );
                      return (
                        <tr key={entry.id} className="hover:bg-slate-800/30">
                          <td className="py-3 px-3 font-mono-num text-slate-300 whitespace-nowrap">
                            {entry.tradeDate}
                          </td>
                          <td className="py-3 px-3">
                            <div className="font-semibold text-white flex items-center gap-1.5">
                              <span>{entry.symbol}</span>
                              {entry.screenshotUrl && isValidHttpsUrl(entry.screenshotUrl) && (
                                <a
                                  href={entry.screenshotUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  title="Open chart screenshot"
                                  className="text-sky-400 hover:text-sky-300"
                                >
                                  <ExternalLink className="w-3 h-3" />
                                </a>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-400 truncate max-w-[170px]">
                              {entry.setupName} · {entry.sector || 'NSE'}
                            </div>
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap">
                            <span
                              className={`font-medium ${
                                entry.status === 'CLOSED'
                                  ? 'text-slate-300'
                                  : entry.status === 'PARTIAL'
                                    ? 'text-sky-400'
                                    : 'text-amber-300'
                              }`}
                            >
                              {entry.status}
                            </span>
                            <div className="text-[10px] text-slate-500">
                              {entry.marginType === 'MTF' ? 'MTF Leverage' : 'Cash'}
                              {entry.planCompliant === false && ' · Plan Break'}
                            </div>
                          </td>
                          <td className="py-3 px-3 font-mono-num text-right text-slate-200">
                            {formatPriceINR(entry.entryPrice)}
                          </td>
                          <td className="py-3 px-3 font-mono-num text-right text-slate-200 whitespace-nowrap">
                            {entry.exitPrice > 0 ? formatPriceINR(entry.exitPrice) : '—'}
                            {entry.partialExitQty > 0 && (
                              <div className="text-[10px] text-sky-400">
                                Part {entry.partialExitQty} @{' '}
                                {formatPriceINR(entry.partialExitPrice)}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-3 font-mono-num text-right text-slate-200">
                            {entry.quantity}
                          </td>
                          <td className="py-3 px-3 font-mono-num text-right whitespace-nowrap">
                            <span className={entry.stopLoss > 0 ? 'text-red-400' : 'text-amber-400'}>
                              {entry.stopLoss > 0 ? formatPriceINR(entry.stopLoss) : 'NO SL'}
                            </span>
                            <span className="text-slate-600 mx-1">/</span>
                            <span className="text-emerald-400">
                              {entry.target > 0 ? formatPriceINR(entry.target) : '—'}
                            </span>
                          </td>
                          <td
                            className={`py-3 px-3 font-mono-num text-right ${
                              rVal >= 0 ? 'text-sky-300' : 'text-red-400'
                            }`}
                          >
                            {entry.status === 'OPEN'
                              ? '—'
                              : rVal > 0
                                ? `+${rVal}R`
                                : `${rVal}R`}
                          </td>
                          <td
                            className={`py-3 px-3 font-mono-num text-right font-semibold ${
                              entry.netPnl >= 0 ? 'text-emerald-400' : 'text-red-400'
                            }`}
                          >
                            {formatINR(entry.netPnl, true)}
                          </td>
                          <td className="py-3 px-3 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => startEditing(entry)}
                              className="text-sky-400 hover:text-sky-300 font-medium mr-2.5 cursor-pointer"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => void deleteJournalEntry(entry.id)}
                              aria-label={`Delete ${entry.symbol}`}
                              className="text-slate-500 hover:text-red-400 cursor-pointer inline-flex align-middle"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: PERFORMANCE ANALYTICS */}
      {tab === 'analytics' && (
        <div className="space-y-5">
          {analytics.realizedCount < 5 && (
            <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-start gap-2.5 text-xs text-amber-200">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <p className="leading-relaxed">
                <strong>Sample Size Notice:</strong> You currently have{' '}
                <strong className="font-mono-num">{analytics.realizedCount}</strong> realized/partial
                trade(s) logged. All metrics below are computed strictly from your actual personal journal—no
                synthetic trades are added. Statistical edge metrics stabilize after 20+ closed trades.
              </p>
            </div>
          )}

          {analytics.realizedCount === 0 ? (
            <div className="bg-[#111827] border border-dashed border-slate-800 rounded-2xl p-8 text-center space-y-3">
              <BarChart3 className="w-7 h-7 text-slate-500 mx-auto" />
              <p className="text-base font-semibold text-white">No closed trades to analyze yet</p>
              <p className="text-xs text-slate-400 max-w-md mx-auto">
                Close or partially book at least one trade in your Trading Journal to populate win rate,
                profit factor, R-multiple expectancy, max drawdown, and setup/sector breakdowns.
              </p>
              <button
                type="button"
                onClick={() => {
                  setTab('journal');
                  openNewTradeForm();
                }}
                className="min-h-[40px] px-4 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold text-xs cursor-pointer"
              >
                Log a Trade
              </button>
            </div>
          ) : (
            <>
              {/* Summary Metrics */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                <div className="bg-[#111827] border border-slate-800 rounded-xl p-3.5">
                  <p className="text-[11px] text-slate-400">Net Realized P&amp;L</p>
                  <p
                    className={`font-mono-num text-lg font-bold mt-0.5 ${
                      analytics.totalNetPnl >= 0 ? 'text-emerald-400' : 'text-red-400'
                    }`}
                  >
                    {formatINR(analytics.totalNetPnl, true)}
                  </p>
                </div>
                <div className="bg-[#111827] border border-slate-800 rounded-xl p-3.5">
                  <p className="text-[11px] text-slate-400">Win Rate</p>
                  <p className="font-mono-num text-lg font-bold text-white mt-0.5">
                    {analytics.winRate}%
                  </p>
                  <p className="text-[10px] text-slate-500">
                    {analytics.realizedCount} realized trades
                  </p>
                </div>
                <div className="bg-[#111827] border border-slate-800 rounded-xl p-3.5">
                  <p className="text-[11px] text-slate-400">Profit Factor</p>
                  <p className="font-mono-num text-lg font-bold text-sky-400 mt-0.5">
                    {analytics.profitFactor}
                  </p>
                  <p className="text-[10px] text-slate-500">Avg R: {analytics.avgR}R</p>
                </div>
                <div className="bg-[#111827] border border-slate-800 rounded-xl p-3.5">
                  <p className="text-[11px] text-slate-400">Avg Win / Loss</p>
                  <p className="font-mono-num text-sm font-bold text-white mt-1">
                    <span className="text-emerald-400">{formatINR(analytics.avgWinner)}</span>
                    <span className="text-slate-600 mx-1">/</span>
                    <span className="text-red-400">{formatINR(analytics.avgLoser)}</span>
                  </p>
                </div>
                <div className="bg-[#111827] border border-slate-800 rounded-xl p-3.5">
                  <p className="text-[11px] text-slate-400">Max Drawdown</p>
                  <p className="font-mono-num text-lg font-bold text-red-400 mt-0.5">
                    {formatINR(analytics.maxDrawdownRs)}
                  </p>
                  <p className="text-[10px] text-slate-500">
                    {formatPct(-analytics.maxDrawdownPct, false)} from peak
                  </p>
                </div>
                <div className="bg-[#111827] border border-slate-800 rounded-xl p-3.5">
                  <p className="text-[11px] text-slate-400">Best / Worst</p>
                  <p className="font-mono-num text-xs font-semibold text-emerald-400 mt-1 truncate">
                    {analytics.bestTrade
                      ? `${analytics.bestTrade.symbol} ${formatINR(analytics.bestTrade.netPnl, true)}`
                      : '—'}
                  </p>
                  <p className="font-mono-num text-xs font-semibold text-red-400 truncate">
                    {analytics.worstTrade
                      ? `${analytics.worstTrade.symbol} ${formatINR(analytics.worstTrade.netPnl, true)}`
                      : '—'}
                  </p>
                </div>
              </div>

              {/* Equity Curve SVG */}
              {analytics.equityCurve.length >= 2 && (
                <div className="bg-[#111827] border border-slate-800/90 rounded-2xl p-5 space-y-3">
                  <div className="flex items-center justify-between text-xs">
                    <h3 className="font-display text-base font-bold text-white">
                      Personal Account Equity Curve
                    </h3>
                    <span className="font-mono-num text-slate-300">
                      Current:{' '}
                      {formatINR(analytics.equityCurve[analytics.equityCurve.length - 1].equity)}
                    </span>
                  </div>
                  {(() => {
                    const vals = analytics.equityCurve.map((c) => c.equity);
                    const min = Math.min(...vals);
                    const max = Math.max(...vals);
                    const pad = Math.max(100, (max - min) * 0.12);
                    const lo = min - pad;
                    const hi = max + pad;
                    const w = 680;
                    const h = 150;
                    const pts = analytics.equityCurve
                      .map((c, idx) => {
                        const x = 14 + (idx / (analytics.equityCurve.length - 1)) * (w - 28);
                        const y = h - 14 - ((c.equity - lo) / Math.max(1, hi - lo)) * (h - 24);
                        return `${x.toFixed(1)},${y.toFixed(1)}`;
                      })
                      .join(' ');
                    const up =
                      analytics.equityCurve[analytics.equityCurve.length - 1].equity >=
                      analytics.equityCurve[0].equity;
                    return (
                      <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-40">
                        <polyline
                          fill="none"
                          stroke={up ? '#10B981' : '#EF4444'}
                          strokeWidth="2.4"
                          strokeLinejoin="round"
                          strokeLinecap="round"
                          points={pts}
                        />
                      </svg>
                    );
                  })()}
                </div>
              )}

              {/* Breakdowns Grid */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                {/* Setup Breakdown */}
                <div className="bg-[#111827] border border-slate-800/90 rounded-2xl p-5 space-y-3">
                  <h3 className="font-display text-base font-bold text-white">
                    Performance by Setup
                  </h3>
                  <div className="space-y-2 text-xs">
                    {analytics.bySetup.map(([name, s]) => (
                      <div
                        key={name}
                        className="p-3 rounded-xl bg-[#090D16] border border-slate-800/80 flex items-center justify-between gap-2"
                      >
                        <div>
                          <p className="font-medium text-white">{name}</p>
                          <p className="text-[11px] text-slate-400">
                            {s.count} trades · Win rate{' '}
                            {s.count > 0 ? Math.round((s.wins / s.count) * 100) : 0}%
                          </p>
                        </div>
                        <span
                          className={`font-mono-num font-bold ${
                            s.netPnl >= 0 ? 'text-emerald-400' : 'text-red-400'
                          }`}
                        >
                          {formatINR(s.netPnl, true)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Sector + Cash/MTF + Monthly */}
                <div className="bg-[#111827] border border-slate-800/90 rounded-2xl p-5 space-y-4">
                  <div className="space-y-2">
                    <h3 className="font-display text-base font-bold text-white">
                      Performance by Sector
                    </h3>
                    <div className="space-y-2 text-xs">
                      {analytics.bySector.map(([name, s]) => (
                        <div
                          key={name}
                          className="p-3 rounded-xl bg-[#090D16] border border-slate-800/80 flex items-center justify-between gap-2"
                        >
                          <div>
                            <p className="font-medium text-white">{name}</p>
                            <p className="text-[11px] text-slate-400">{s.count} trades</p>
                          </div>
                          <span
                            className={`font-mono-num font-bold ${
                              s.netPnl >= 0 ? 'text-emerald-400' : 'text-red-400'
                            }`}
                          >
                            {formatINR(s.netPnl, true)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3 text-xs pt-1">
                    <div className="p-3 rounded-xl bg-[#090D16] border border-slate-800/80">
                      <p className="text-slate-400">Cash Delivery</p>
                      <p
                        className={`font-mono-num text-sm font-bold mt-0.5 ${
                          analytics.byMargin.CASH.netPnl >= 0 ? 'text-emerald-400' : 'text-red-400'
                        }`}
                      >
                        {formatINR(analytics.byMargin.CASH.netPnl, true)}
                      </p>
                      <p className="text-[10px] text-slate-500">
                        {analytics.byMargin.CASH.count} trades
                      </p>
                    </div>
                    <div className="p-3 rounded-xl bg-[#090D16] border border-slate-800/80">
                      <p className="text-slate-400">MTF Leveraged</p>
                      <p
                        className={`font-mono-num text-sm font-bold mt-0.5 ${
                          analytics.byMargin.MTF.netPnl >= 0 ? 'text-emerald-400' : 'text-red-400'
                        }`}
                      >
                        {formatINR(analytics.byMargin.MTF.netPnl, true)}
                      </p>
                      <p className="text-[10px] text-slate-500">
                        {analytics.byMargin.MTF.count} trades
                      </p>
                    </div>
                  </div>

                  {analytics.mistakeFrequency.length > 0 && (
                    <div className="space-y-1.5 text-xs">
                      <p className="text-slate-400 font-medium">Execution &amp; Mistake Tags</p>
                      <div className="flex flex-wrap gap-1.5">
                        {analytics.mistakeFrequency.map(([tag, count]) => (
                          <span
                            key={tag}
                            className="px-2.5 py-1 rounded-lg bg-[#090D16] border border-slate-800 text-slate-300"
                          >
                            {tag} · <strong className="font-mono-num text-white">{count}</strong>
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* TAB 3: RISK MANAGEMENT & POSITION SIZER */}
      {tab === 'risk' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-6 bg-[#111827] border border-slate-800/90 rounded-2xl p-5 sm:p-6 space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs text-slate-400">Position Sizing &amp; Stop-Loss Discipline</p>
                <h2 className="font-display text-xl font-bold text-white mt-0.5">
                  Swing Risk Calculator ({riskSymbol})
                </h2>
              </div>

              <div className="flex items-center p-1 bg-[#090D16] border border-slate-800 rounded-lg text-xs">
                <button
                  type="button"
                  onClick={() => setRiskMarginType('CASH')}
                  className={`px-3 py-1.5 rounded-md font-medium cursor-pointer ${
                    riskMarginType === 'CASH' ? 'bg-slate-800 text-white' : 'text-slate-400'
                  }`}
                >
                  Cash (1x)
                </button>
                <button
                  type="button"
                  onClick={() => setRiskMarginType('MTF')}
                  className={`px-3 py-1.5 rounded-md font-medium cursor-pointer ${
                    riskMarginType === 'MTF' ? 'bg-amber-500/20 text-amber-300' : 'text-slate-400'
                  }`}
                >
                  MTF (~4x)
                </button>
              </div>
            </div>

            {riskMetrics.slMissing && (
              <div className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/30 flex items-start gap-2.5 text-xs text-red-300">
                <ShieldAlert className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                <span>
                  Stop loss is missing. Enter a valid stop loss below your entry price to compute safe
                  position quantity.
                </span>
              </div>
            )}

            {riskMetrics.slInvalid && (
              <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-start gap-2.5 text-xs text-amber-200">
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <span>
                  Stop loss must be strictly below entry price for long swing setups.
                </span>
              </div>
            )}

            {riskMetrics.excessiveRiskWarning && (
              <div className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/30 flex items-start gap-2.5 text-xs text-red-200">
                <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                <span>
                  Excessive Risk Warning: Risking {riskPct}% per trade exceeds standard 1%–2% swing
                  capital preservation discipline. A 5-loss streak would draw down{' '}
                  {(Number(riskPct) * 5).toFixed(1)}% of capital.
                </span>
              </div>
            )}

            {riskMetrics.mtfLeverageWarning && (
              <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-start gap-2.5 text-xs text-amber-200">
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <span>
                  MTF Leverage Warning: Margin Trading Facility amplifies overnight gap-down losses
                  and accrues daily interest (~16% p.a.) + pledge charges. Keep strict position size
                  capped to risk budget.
                </span>
              </div>
            )}

            {riskMetrics.capitalExceededWarning && (
              <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-start gap-2.5 text-xs text-amber-200">
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <span>
                  Cash/Margin required ({formatINR(riskMetrics.marginRequired)}) exceeds your entered
                  trading capital ({formatINR(Number(riskCapital) || 0)}). Widen SL or reduce risk %.
                </span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
              <div>
                <label className="text-slate-400 block mb-1">Trading Capital (₹)</label>
                <input
                  type="number"
                  min="0"
                  value={riskCapital}
                  onChange={(e) => setRiskCapital(e.target.value)}
                  className="w-full min-h-[42px] px-3 py-2 rounded-lg bg-[#090D16] border border-slate-700 text-white font-mono-num"
                />
              </div>
              <div>
                <label className="text-slate-400 block mb-1">Risk per Trade (%)</label>
                <input
                  type="number"
                  step="0.1"
                  min="0.1"
                  max="10"
                  value={riskPct}
                  onChange={(e) => setRiskPct(e.target.value)}
                  className="w-full min-h-[42px] px-3 py-2 rounded-lg bg-[#090D16] border border-slate-700 text-white font-mono-num"
                />
              </div>
              <div>
                <label className="text-slate-400 block mb-1">Entry Price (₹)</label>
                <input
                  type="number"
                  step="0.05"
                  min="0"
                  value={riskEntry}
                  onChange={(e) => setRiskEntry(e.target.value)}
                  className="w-full min-h-[42px] px-3 py-2 rounded-lg bg-[#090D16] border border-slate-700 text-white font-mono-num"
                />
              </div>
              <div>
                <label className="text-slate-400 block mb-1">Stop Loss (₹)</label>
                <input
                  type="number"
                  step="0.05"
                  min="0"
                  value={riskSl}
                  onChange={(e) => setRiskSl(e.target.value)}
                  className={`w-full min-h-[42px] px-3 py-2 rounded-lg bg-[#090D16] border text-white font-mono-num ${
                    riskMetrics.slMissing || riskMetrics.slInvalid
                      ? 'border-red-500'
                      : 'border-slate-700'
                  }`}
                />
              </div>
              <div>
                <label className="text-slate-400 block mb-1">Target Price (₹)</label>
                <input
                  type="number"
                  step="0.05"
                  min="0"
                  value={riskTarget}
                  onChange={(e) => setRiskTarget(e.target.value)}
                  className="w-full min-h-[42px] px-3 py-2 rounded-lg bg-[#090D16] border border-slate-700 text-white font-mono-num"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-slate-400 block mb-1">Hold (Days)</label>
                  <input
                    type="number"
                    min="1"
                    max="60"
                    value={riskHoldDays}
                    onChange={(e) => setRiskHoldDays(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-lg bg-[#090D16] border border-slate-700 text-white font-mono-num"
                  />
                </div>
                <div>
                  <label className="text-slate-400 block mb-1">Partial Split %</label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    value={partialBookPct}
                    onChange={(e) => setPartialBookPct(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-lg bg-[#090D16] border border-slate-700 text-white font-mono-num"
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6 bg-[#111827] border border-slate-800/90 rounded-2xl p-5 sm:p-6 space-y-5">
            <h2 className="font-display text-xl font-bold text-white">Calculated Position Plan</h2>

            <div className="grid grid-cols-2 gap-3.5">
              <div className="p-4 rounded-xl bg-[#090D16] border border-slate-800">
                <p className="text-xs text-slate-400">Recommended Quantity</p>
                <p className="font-mono-num text-2xl font-bold text-sky-400 mt-1">
                  {riskMetrics.qty} shares
                </p>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  {riskMarginType === 'MTF' ? 'MTF margin:' : 'Cash needed:'}{' '}
                  {formatINR(riskMetrics.marginRequired)} (Exp: {formatINR(riskMetrics.positionValue)})
                </p>
              </div>
              <div className="p-4 rounded-xl bg-[#090D16] border border-slate-800">
                <p className="text-xs text-slate-400">Max Risk Budget</p>
                <p className="font-mono-num text-2xl font-bold text-red-400 mt-1">
                  {formatINR(riskMetrics.maxRiskRupees)}
                </p>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Risk/share: {formatPriceINR(riskMetrics.riskPerShare)}
                </p>
              </div>
              <div className="p-4 rounded-xl bg-[#090D16] border border-slate-800">
                <p className="text-xs text-slate-400">Risk : Reward Ratio</p>
                <p
                  className={`font-mono-num text-2xl font-bold mt-1 ${
                    riskMetrics.rrRatio >= 1.5 ? 'text-emerald-400' : 'text-amber-300'
                  }`}
                >
                  1 : {riskMetrics.rrRatio.toFixed(2)}
                </p>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  {riskMetrics.rrRatio < 1.5 ? 'Below 1:1.5 threshold' : 'Favorable swing R:R'}
                </p>
              </div>
              <div className="p-4 rounded-xl bg-[#090D16] border border-slate-800">
                <p className="text-xs text-slate-400">Net Estimated P&amp;L (at Target)</p>
                <p
                  className={`font-mono-num text-2xl font-bold mt-1 ${
                    riskMetrics.netEstimatedProfit >= 0 ? 'text-emerald-400' : 'text-red-400'
                  }`}
                >
                  {formatINR(riskMetrics.netEstimatedProfit, true)}
                </p>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Est. charges: {formatINR(riskMetrics.estimatedCharges)} · Partial{' '}
                  {riskMetrics.partialShareCount} sh @ {formatPriceINR(riskMetrics.partialTarget15)}
                </p>
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-[#090D16] border border-slate-800/80 text-xs text-slate-400 leading-relaxed">
              Risk management enforces position sizing discipline and does not guarantee profits. All
              equity swing trades remain subject to overnight gap and market liquidity risk.
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: ACCOUNT SETTINGS & MARKET FEEDS / BROKER INTEGRATIONS */}
      {tab === 'architecture' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <form
            onSubmit={handleSaveAccountSettings}
            className="lg:col-span-6 bg-[#111827] border border-slate-800/90 rounded-2xl p-5 sm:p-6 space-y-4"
          >
            <h2 className="font-display text-lg font-bold text-white">
              Personal Account &amp; Risk Defaults
            </h2>
            <p className="text-xs text-slate-400">
              Account: <span className="text-slate-200">{profile?.email}</span> (Isolated private
              workspace)
            </p>

            <div className="space-y-3 text-xs">
              <div>
                <label className="text-slate-400 block mb-1">Display Name</label>
                <input
                  type="text"
                  value={profileName}
                  onChange={(e) => setProfileName(e.target.value)}
                  className="w-full min-h-[42px] px-3 py-2 rounded-lg bg-[#090D16] border border-slate-700 text-white"
                />
              </div>
              <div>
                <label className="text-slate-400 block mb-1">Personal Daily Profit Target (₹)</label>
                <input
                  type="number"
                  min="0"
                  value={profileTarget}
                  onChange={(e) => setProfileTarget(e.target.value)}
                  className="w-full min-h-[42px] px-3 py-2 rounded-lg bg-[#090D16] border border-slate-700 text-white font-mono-num"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-slate-400 block mb-1">Default Capital (₹)</label>
                  <input
                    type="number"
                    min="0"
                    value={profileCap}
                    onChange={(e) => setProfileCap(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-lg bg-[#090D16] border border-slate-700 text-white font-mono-num"
                  />
                </div>
                <div>
                  <label className="text-slate-400 block mb-1">Default Risk / Trade (%)</label>
                  <input
                    type="number"
                    step="0.1"
                    min="0.1"
                    max="10"
                    value={profileRiskPct}
                    onChange={(e) => setProfileRiskPct(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-lg bg-[#090D16] border border-slate-700 text-white font-mono-num"
                  />
                </div>
              </div>
            </div>

            <div className="flex items-center gap-3 pt-1">
              <button
                type="submit"
                className="min-h-[40px] px-4 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold text-xs cursor-pointer"
              >
                Save Account Defaults
              </button>
              {settingsSaved && (
                <span className="text-xs text-emerald-400 inline-flex items-center gap-1">
                  <CheckCircle2 className="w-4 h-4" /> Saved
                </span>
              )}
            </div>
          </form>

          <div className="lg:col-span-6 bg-[#111827] border border-slate-800/90 rounded-2xl p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-white">
                Market Data Providers &amp; Broker Readiness
              </h2>
              <Cpu className="w-5 h-5 text-sky-400" />
            </div>

            <div className="p-3.5 rounded-xl bg-[#090D16] border border-slate-800 text-xs space-y-1.5">
              <div className="flex justify-between">
                <span className="text-slate-400">Active Provider:</span>
                <span className="font-mono-num font-semibold text-sky-300">
                  {providerStatus?.activeProvider ?? 'YAHOO_DELAYED_PUBLIC'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Data Quality Label:</span>
                <span
                  className={`font-mono-num font-semibold ${
                    providerStatus?.activeQuality === 'DISCONNECTED'
                      ? 'text-red-400'
                      : 'text-amber-300'
                  }`}
                >
                  {providerStatus
                    ? formatDataQualityLabel(providerStatus.activeQuality)
                    : 'DELAYED (~15m)'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Demo Fallback Mode:</span>
                <span className="font-mono-num text-slate-200">
                  {providerStatus?.demoModeEnabled ? 'Enabled (Testing)' : 'Disabled (Production Safe)'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Instrument / Token Master:</span>
                <span className="font-mono-num text-slate-200">
                  {providerStatus?.instrumentCount ?? 0} NSE/BSE Instruments
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Cache / Stale / Errors:</span>
                <span className="font-mono-num text-slate-200">
                  {providerStatus?.cacheEntries ?? 0} cached · {providerStatus?.staleCount ?? 0} stale ·{' '}
                  {providerStatus?.recentErrorsCount ?? 0} errors
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Angel One SmartAPI:</span>
                <span className="font-mono-num text-slate-300">
                  {providerStatus?.smartApiSessionState ?? 'DISCONNECTED'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Live Order Execution:</span>
                <span className="font-mono-num text-slate-300">Disabled (Research Terminal)</span>
              </div>
            </div>

            <div className="space-y-2.5 text-xs">
              <p className="font-semibold text-white">
                Server-Side Broker API Setup (For Real-Time Exchange WebSocket Ticks):
              </p>
              {(providerStatus?.setupInstructions ?? []).map((item) => (
                <div
                  key={item.provider}
                  className="p-3 rounded-xl bg-[#090D16] border border-slate-800/80 space-y-1"
                >
                  <p className="font-semibold text-sky-300">{item.provider}</p>
                  <p className="font-mono-num text-[11px] text-slate-300">
                    Env: {item.envVars.join(', ')}
                  </p>
                  <p className="text-slate-400 leading-relaxed">{item.notes}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
