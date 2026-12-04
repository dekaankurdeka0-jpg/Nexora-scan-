import { useState } from 'react';
import {
  Activity,
  ArrowRight,
  BookOpen,
  CandlestickChart,
  ShieldCheck,
  Target,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';

export function AuthScreen() {
  const { signInWithGoogle, authError } = useAuth();
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [submitting, setSubmitting] = useState(false);

  async function handleContinue() {
    setSubmitting(true);
    try {
      await signInWithGoogle();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#090D16] text-slate-100 flex flex-col justify-between px-4 py-8 sm:px-8">
      <header className="max-w-6xl w-full mx-auto flex items-center justify-between gap-4">
        <span className="font-display text-lg sm:text-xl font-bold tracking-tight text-white whitespace-nowrap shrink-0">
          NEXORA SCAN
        </span>
        <span className="text-xs text-slate-400 whitespace-nowrap">
          NSE Swing Research · Demo Data v1
        </span>
      </header>

      <main className="max-w-6xl w-full mx-auto my-auto py-8 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
        <section className="lg:col-span-7 space-y-6">
          <div className="space-y-3">
            <p className="text-xs font-medium text-sky-400 tracking-wide">
              Indian Equity Swing Trading Platform
            </p>
            <h1 className="font-display text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight text-white leading-tight max-w-2xl">
              Scan 12 institutional swing setups with disciplined risk control.
            </h1>
            <p className="text-sm sm:text-base text-slate-300 max-w-xl leading-relaxed">
              Built for 2–5 day NSE swing traders. Screen VCPs, Rocket Bases, and Hourly Sideways
              Breakout candidates, set your personal profit target, size every position, and keep a
              private trading journal.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
            <div className="p-4 rounded-xl bg-[#111827] border border-slate-800/80 space-y-1.5">
              <div className="flex items-center gap-2 text-sky-400">
                <CandlestickChart className="w-4 h-4 shrink-0" />
                <h2 className="text-sm font-semibold text-slate-100">12 Swing Scanners + Hourly Lab</h2>
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">
                Dedicated Breakout, Volume, Price Action, Trend, Consolidation, and 100-day Hourly
                Breakout Lab.
              </p>
            </div>

            <div className="p-4 rounded-xl bg-[#111827] border border-slate-800/80 space-y-1.5">
              <div className="flex items-center gap-2 text-emerald-400">
                <Target className="w-4 h-4 shrink-0" />
                <h2 className="text-sm font-semibold text-slate-100">Flexible Profit Targets</h2>
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">
                Set any personal profit target independently—₹2,000, ₹5,000, ₹10,000, or your custom
                amount.
              </p>
            </div>

            <div className="p-4 rounded-xl bg-[#111827] border border-slate-800/80 space-y-1.5">
              <div className="flex items-center gap-2 text-amber-400">
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <h2 className="text-sm font-semibold text-slate-100">Strict Account Isolation</h2>
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">
                Your watchlist, scanner settings, profit target, and journal entries are private to
                your account.
              </p>
            </div>

            <div className="p-4 rounded-xl bg-[#111827] border border-slate-800/80 space-y-1.5">
              <div className="flex items-center gap-2 text-slate-300">
                <BookOpen className="w-4 h-4 shrink-0" />
                <h2 className="text-sm font-semibold text-slate-100">Journal & Position Sizing</h2>
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">
                Auto-calculated Gross/Net P&amp;L, NSE charges, partial exits, and stop-loss risk
                alerts.
              </p>
            </div>
          </div>
        </section>

        <section className="lg:col-span-5">
          <div className="bg-[#111827] border border-slate-800 rounded-2xl p-6 sm:p-8 space-y-6">
            <div className="flex items-center gap-1 p-1 bg-[#090D16] rounded-lg border border-slate-800/80">
              <button
                type="button"
                onClick={() => setMode('login')}
                className={`flex-1 py-2 px-3 rounded-md text-sm font-medium transition-colors cursor-pointer ${
                  mode === 'login'
                    ? 'bg-slate-800 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Log In
              </button>
              <button
                type="button"
                onClick={() => setMode('signup')}
                className={`flex-1 py-2 px-3 rounded-md text-sm font-medium transition-colors cursor-pointer ${
                  mode === 'signup'
                    ? 'bg-slate-800 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Create Account
              </button>
            </div>

            <div className="space-y-2">
              <h2 className="font-display text-xl font-bold text-white">
                {mode === 'login' ? 'Sign in to your trading desk' : 'Create your personal NEXORA account'}
              </h2>
              <p className="text-sm text-slate-400">
                {mode === 'login'
                  ? 'Access your private watchlist, daily profit target, and trade journal.'
                  : 'Each trader receives an isolated workspace with independent profit targets and private records.'}
              </p>
            </div>

            {authError && (
              <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-300">
                {authError}
              </div>
            )}

            <button
              type="button"
              disabled={submitting}
              onClick={handleContinue}
              className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-sky-500 hover:bg-sky-400 disabled:opacity-60 text-slate-950 font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <span>
                {submitting
                  ? 'Connecting...'
                  : mode === 'login'
                    ? 'Log In with Google'
                    : 'Sign Up with Google'}
              </span>
              <ArrowRight className="w-4 h-4 shrink-0" />
            </button>

            <div className="pt-4 border-t border-slate-800/80 space-y-2 text-xs text-slate-400">
              <div className="flex items-start gap-2">
                <Activity className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <p className="leading-relaxed">
                  v1 Prototype uses clearly labeled <strong className="text-slate-200">Sample Demo NSE Data</strong>.
                  Live feed &amp; Angel One SmartAPI credentials remain isolated on the backend; live order execution is disabled.
                </p>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="max-w-6xl w-full mx-auto pt-4 border-t border-slate-800/60 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
        <span>NEXORA SCAN · Educational &amp; Research Workspace</span>
        <span>No guaranteed profits · Trading involves market risk</span>
      </footer>
    </div>
  );
}
