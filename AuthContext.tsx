import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from '../firebase';
import type {
  AlertType,
  JournalEntry,
  PriceAlert,
  ScannerSetting,
  UserProfile,
  WatchlistItem,
} from '../types/user';

const OWNER_DEFAULT_TARGET_EMAIL = 'ankurdd743@gmail.com';

interface AuthContextValue {
  user: User | null;
  profile: UserProfile | null;
  watchlist: WatchlistItem[];
  journal: JournalEntry[];
  alerts: PriceAlert[];
  scannerSetting: ScannerSetting | null;
  authReady: boolean;
  dataLoading: boolean;
  authError: string | null;
  signInWithGoogle: () => Promise<void>;
  logout: () => Promise<void>;
  updateProfileSettings: (updates: {
    displayName?: string;
    dailyProfitTarget?: number;
    defaultCapital?: number;
    defaultRiskPercent?: number;
    preferredTimeframe?: 'All' | 'Daily' | '1H';
    preferredMinRR?: number;
  }) => Promise<void>;
  addToWatchlist: (item: {
    symbol: string;
    companyName: string;
    setupName: string;
    timeframe: string;
    entryZone: string;
    stopLoss: number;
    target: number;
    notes?: string;
  }) => Promise<void>;
  updateWatchlistItem: (
    itemId: string,
    updates: {
      notes?: string;
      entryZone?: string;
      stopLoss?: number;
      target?: number;
      setupName?: string;
      timeframe?: string;
    }
  ) => Promise<void>;
  removeFromWatchlist: (itemId: string) => Promise<void>;
  createJournalEntry: (
    entry: Omit<JournalEntry, 'id' | 'uid' | 'createdAt' | 'updatedAt'>
  ) => Promise<void>;
  updateJournalEntry: (
    entryId: string,
    existingStatus: JournalEntry['status'],
    updates: Partial<Omit<JournalEntry, 'id' | 'uid' | 'createdAt' | 'updatedAt'>>
  ) => Promise<void>;
  deleteJournalEntry: (entryId: string) => Promise<void>;
  saveScannerSettings: (updates: {
    activeCategory: string;
    minRiskReward: number;
    preferredSetups: string[];
  }) => Promise<void>;
  createAlert: (alert: {
    symbol: string;
    stockName: string;
    alertType: AlertType;
    threshold: number;
    notes?: string;
  }) => Promise<void>;
  toggleAlertActive: (alertId: string, active: boolean) => Promise<void>;
  deleteAlert: (alertId: string) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function sanitizeDocId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return cleaned || 'item';
}

function sanitizeHttpsUrl(raw?: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  return /^https:\/\/.+/.test(trimmed) ? trimmed.slice(0, 500) : '';
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [watchlist, setWatchlist] = useState<WatchlistItem[]>([]);
  const [journal, setJournal] = useState<JournalEntry[]>([]);
  const [alerts, setAlerts] = useState<PriceAlert[]>([]);
  const [scannerSetting, setScannerSetting] = useState<ScannerSetting | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [dataLoading, setDataLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    const unsubAuth = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
      if (!firebaseUser) {
        setProfile(null);
        setWatchlist([]);
        setJournal([]);
        setAlerts([]);
        setScannerSetting(null);
        setDataLoading(false);
      }
    });
    return () => unsubAuth();
  }, []);

  useEffect(() => {
    if (!authReady || !user) return;

    let cancelled = false;
    setDataLoading(true);
    const uid = user.uid;
    const userDocPath = `users/${uid}`;
    const userRef = doc(db, 'users', uid);

    async function ensureUserProfile() {
      try {
        const snap = await getDoc(userRef);
        if (!snap.exists()) {
          const email = (user?.email || 'trader@nexorascan.app').slice(0, 254);
          const isOwnerAccount = email.toLowerCase() === OWNER_DEFAULT_TARGET_EMAIL;
          const displayName = (user?.displayName || email.split('@')[0] || 'Swing Trader').slice(0, 100);
          const initialTarget = isOwnerAccount ? 2000 : 0;

          await setDoc(userRef, {
            uid,
            email,
            displayName,
            dailyProfitTarget: initialTarget,
            defaultCapital: 100000,
            defaultRiskPercent: 1.0,
            preferredTimeframe: 'All',
            preferredMinRR: 1.5,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, userDocPath);
      }
    }

    void ensureUserProfile();

    const unsubProfile = onSnapshot(
      userRef,
      (snap) => {
        if (cancelled) return;
        if (snap.exists()) {
          setProfile(snap.data() as UserProfile);
        }
        setDataLoading(false);
      },
      (err) => {
        handleFirestoreError(err, OperationType.GET, userDocPath);
      }
    );

    const watchlistPath = `users/${uid}/watchlist`;
    const watchlistQuery = query(collection(db, watchlistPath), where('uid', '==', uid));
    const unsubWatchlist = onSnapshot(
      watchlistQuery,
      (snap) => {
        if (cancelled) return;
        const items: WatchlistItem[] = snap.docs.map((d) => ({
          ...(d.data() as Omit<WatchlistItem, 'id'>),
          id: d.id,
        }));
        items.sort((a, b) => (b.dateAdded || '').localeCompare(a.dateAdded || ''));
        setWatchlist(items);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, watchlistPath);
      }
    );

    const journalPath = `users/${uid}/journal`;
    const journalQuery = query(collection(db, journalPath), where('uid', '==', uid));
    const unsubJournal = onSnapshot(
      journalQuery,
      (snap) => {
        if (cancelled) return;
        const entries: JournalEntry[] = snap.docs.map((d) => ({
          ...(d.data() as Omit<JournalEntry, 'id'>),
          id: d.id,
        }));
        entries.sort((a, b) => (b.tradeDate || '').localeCompare(a.tradeDate || ''));
        setJournal(entries);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, journalPath);
      }
    );

    const alertsPath = `users/${uid}/alerts`;
    const alertsQuery = query(collection(db, alertsPath), where('uid', '==', uid));
    const unsubAlerts = onSnapshot(
      alertsQuery,
      (snap) => {
        if (cancelled) return;
        const items: PriceAlert[] = snap.docs.map((d) => ({
          ...(d.data() as Omit<PriceAlert, 'id'>),
          id: d.id,
        }));
        setAlerts(items);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, alertsPath);
      }
    );

    const settingsPath = `users/${uid}/scannerSettings/default`;
    const settingsRef = doc(db, 'users', uid, 'scannerSettings', 'default');
    const unsubSettings = onSnapshot(
      settingsRef,
      (snap) => {
        if (cancelled) return;
        if (snap.exists()) {
          setScannerSetting(snap.data() as ScannerSetting);
        } else {
          setScannerSetting(null);
        }
      },
      (err) => {
        handleFirestoreError(err, OperationType.GET, settingsPath);
      }
    );

    return () => {
      cancelled = true;
      unsubProfile();
      unsubWatchlist();
      unsubJournal();
      unsubAlerts();
      unsubSettings();
    };
  }, [authReady, user]);

  async function signInWithGoogle() {
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to sign in with Google.';
      setAuthError(msg);
    }
  }

  async function logout() {
    setAuthError(null);
    await signOut(auth);
  }

  async function updateProfileSettings(updates: {
    displayName?: string;
    dailyProfitTarget?: number;
    defaultCapital?: number;
    defaultRiskPercent?: number;
    preferredTimeframe?: 'All' | 'Daily' | '1H';
    preferredMinRR?: number;
  }) {
    if (!user) return;
    const path = `users/${user.uid}`;
    const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (updates.displayName !== undefined) {
      payload.displayName = updates.displayName.trim().slice(0, 100) || 'Swing Trader';
    }
    if (updates.dailyProfitTarget !== undefined) {
      payload.dailyProfitTarget = Math.max(0, Math.min(100000000, Number(updates.dailyProfitTarget) || 0));
    }
    if (updates.defaultCapital !== undefined) {
      payload.defaultCapital = Math.max(0, Math.min(1000000000, Number(updates.defaultCapital) || 0));
    }
    if (updates.defaultRiskPercent !== undefined) {
      payload.defaultRiskPercent = Math.max(0.1, Math.min(100, Number(updates.defaultRiskPercent) || 1));
    }
    if (updates.preferredTimeframe !== undefined) {
      payload.preferredTimeframe = updates.preferredTimeframe;
    }
    if (updates.preferredMinRR !== undefined) {
      payload.preferredMinRR = Math.max(0.5, Math.min(20, Number(updates.preferredMinRR) || 1.5));
    }

    try {
      await updateDoc(doc(db, 'users', user.uid), payload);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  }

  async function addToWatchlist(item: {
    symbol: string;
    companyName: string;
    setupName: string;
    timeframe: string;
    entryZone: string;
    stopLoss: number;
    target: number;
    notes?: string;
  }) {
    if (!user) return;
    const docId = sanitizeDocId(item.symbol.toUpperCase());
    const path = `users/${user.uid}/watchlist/${docId}`;
    const ref = doc(db, 'users', user.uid, 'watchlist', docId);
    const today = new Date().toISOString().slice(0, 10);

    try {
      const existing = await getDoc(ref);
      if (existing.exists()) {
        await updateDoc(ref, {
          setupName: item.setupName.slice(0, 100),
          timeframe: item.timeframe.slice(0, 32),
          entryZone: item.entryZone.slice(0, 64),
          stopLoss: Math.max(0, Number(item.stopLoss) || 0),
          target: Math.max(0, Number(item.target) || 0),
          notes: (item.notes ?? existing.data()?.notes ?? '').slice(0, 1000),
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(ref, {
          uid: user.uid,
          symbol: item.symbol.toUpperCase().slice(0, 24),
          companyName: item.companyName.slice(0, 120),
          setupName: item.setupName.slice(0, 100),
          timeframe: item.timeframe.slice(0, 32),
          entryZone: item.entryZone.slice(0, 64),
          stopLoss: Math.max(0, Number(item.stopLoss) || 0),
          target: Math.max(0, Number(item.target) || 0),
          notes: (item.notes || '').slice(0, 1000),
          dateAdded: today,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, path);
    }
  }

  async function updateWatchlistItem(
    itemId: string,
    updates: {
      notes?: string;
      entryZone?: string;
      stopLoss?: number;
      target?: number;
      setupName?: string;
      timeframe?: string;
    }
  ) {
    if (!user) return;
    const path = `users/${user.uid}/watchlist/${itemId}`;
    const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (updates.notes !== undefined) payload.notes = updates.notes.slice(0, 1000);
    if (updates.entryZone !== undefined) payload.entryZone = updates.entryZone.slice(0, 64);
    if (updates.stopLoss !== undefined) payload.stopLoss = Math.max(0, Number(updates.stopLoss) || 0);
    if (updates.target !== undefined) payload.target = Math.max(0, Number(updates.target) || 0);
    if (updates.setupName !== undefined) payload.setupName = updates.setupName.slice(0, 100);
    if (updates.timeframe !== undefined) payload.timeframe = updates.timeframe.slice(0, 32);

    try {
      await updateDoc(doc(db, 'users', user.uid, 'watchlist', itemId), payload);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  }

  async function removeFromWatchlist(itemId: string) {
    if (!user) return;
    const path = `users/${user.uid}/watchlist/${itemId}`;
    try {
      await deleteDoc(doc(db, 'users', user.uid, 'watchlist', itemId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  }

  async function createJournalEntry(
    entry: Omit<JournalEntry, 'id' | 'uid' | 'createdAt' | 'updatedAt'>
  ) {
    if (!user) return;
    const colRef = collection(db, 'users', user.uid, 'journal');
    const newDocRef = doc(colRef);
    const path = `users/${user.uid}/journal/${newDocRef.id}`;

    try {
      await setDoc(newDocRef, {
        uid: user.uid,
        symbol: entry.symbol.toUpperCase().replace(/[^A-Z0-9_&-]/g, '').slice(0, 24) || 'STOCK',
        stockName: entry.stockName.trim().slice(0, 120) || entry.symbol,
        setupName: entry.setupName.trim().slice(0, 100) || 'Discretionary',
        sector: (entry.sector || 'NSE Equity').trim().slice(0, 80),
        tradeDate: entry.tradeDate.slice(0, 32),
        status: entry.status,
        marginType: entry.marginType === 'MTF' ? 'MTF' : 'CASH',
        entryPrice: Math.max(0.01, Number(entry.entryPrice) || 0.01),
        exitPrice: Math.max(0, Number(entry.exitPrice) || 0),
        quantity: Math.max(1, Number(entry.quantity) || 1),
        stopLoss: Math.max(0, Number(entry.stopLoss) || 0),
        target: Math.max(0, Number(entry.target) || 0),
        partialExitQty: Math.min(Math.max(0, Number(entry.partialExitQty) || 0), Math.max(1, Number(entry.quantity) || 1)),
        partialExitPrice: Math.max(0, Number(entry.partialExitPrice) || 0),
        charges: Math.max(0, Number(entry.charges) || 0),
        grossPnl: Number(entry.grossPnl) || 0,
        netPnl: Number(entry.netPnl) || 0,
        rMultiple: Number(entry.rMultiple) || 0,
        beforeCapital: Math.max(0, Number(entry.beforeCapital) || 0),
        afterCapital: Math.max(0, Number(entry.afterCapital) || 0),
        tradeReason: (entry.tradeReason || '').slice(0, 1000),
        mistakesLessons: (entry.mistakesLessons || '').slice(0, 1000),
        screenshotUrl: sanitizeHttpsUrl(entry.screenshotUrl),
        mistakeTags: Array.isArray(entry.mistakeTags) ? entry.mistakeTags.slice(0, 10) : [],
        planCompliant: entry.planCompliant !== undefined ? Boolean(entry.planCompliant) : true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  }

  async function updateJournalEntry(
    entryId: string,
    existingStatus: JournalEntry['status'],
    updates: Partial<Omit<JournalEntry, 'id' | 'uid' | 'createdAt' | 'updatedAt'>>
  ) {
    if (!user) return;
    const path = `users/${user.uid}/journal/${entryId}`;
    const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };

    if (existingStatus === 'CLOSED') {
      if (updates.mistakesLessons !== undefined) {
        payload.mistakesLessons = updates.mistakesLessons.slice(0, 1000);
      }
      if (updates.tradeReason !== undefined) {
        payload.tradeReason = updates.tradeReason.slice(0, 1000);
      }
      if (updates.screenshotUrl !== undefined) {
        payload.screenshotUrl = sanitizeHttpsUrl(updates.screenshotUrl);
      }
      if (updates.mistakeTags !== undefined) {
        payload.mistakeTags = updates.mistakeTags.slice(0, 10);
      }
      if (updates.planCompliant !== undefined) {
        payload.planCompliant = Boolean(updates.planCompliant);
      }
    } else {
      if (updates.status !== undefined) payload.status = updates.status;
      if (updates.marginType !== undefined) payload.marginType = updates.marginType === 'MTF' ? 'MTF' : 'CASH';
      if (updates.sector !== undefined) payload.sector = updates.sector.slice(0, 80);
      if (updates.exitPrice !== undefined) payload.exitPrice = Math.max(0, Number(updates.exitPrice) || 0);
      if (updates.stopLoss !== undefined) payload.stopLoss = Math.max(0, Number(updates.stopLoss) || 0);
      if (updates.target !== undefined) payload.target = Math.max(0, Number(updates.target) || 0);
      if (updates.partialExitQty !== undefined) payload.partialExitQty = Math.max(0, Number(updates.partialExitQty) || 0);
      if (updates.partialExitPrice !== undefined) payload.partialExitPrice = Math.max(0, Number(updates.partialExitPrice) || 0);
      if (updates.charges !== undefined) payload.charges = Math.max(0, Number(updates.charges) || 0);
      if (updates.grossPnl !== undefined) payload.grossPnl = Number(updates.grossPnl) || 0;
      if (updates.netPnl !== undefined) payload.netPnl = Number(updates.netPnl) || 0;
      if (updates.rMultiple !== undefined) payload.rMultiple = Number(updates.rMultiple) || 0;
      if (updates.afterCapital !== undefined) payload.afterCapital = Math.max(0, Number(updates.afterCapital) || 0);
      if (updates.tradeReason !== undefined) payload.tradeReason = updates.tradeReason.slice(0, 1000);
      if (updates.mistakesLessons !== undefined) payload.mistakesLessons = updates.mistakesLessons.slice(0, 1000);
      if (updates.screenshotUrl !== undefined) payload.screenshotUrl = sanitizeHttpsUrl(updates.screenshotUrl);
      if (updates.mistakeTags !== undefined) payload.mistakeTags = updates.mistakeTags.slice(0, 10);
      if (updates.planCompliant !== undefined) payload.planCompliant = Boolean(updates.planCompliant);
    }

    try {
      await updateDoc(doc(db, 'users', user.uid, 'journal', entryId), payload);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  }

  async function deleteJournalEntry(entryId: string) {
    if (!user) return;
    const path = `users/${user.uid}/journal/${entryId}`;
    try {
      await deleteDoc(doc(db, 'users', user.uid, 'journal', entryId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  }

  async function saveScannerSettings(updates: {
    activeCategory: string;
    minRiskReward: number;
    preferredSetups: string[];
  }) {
    if (!user) return;
    const path = `users/${user.uid}/scannerSettings/default`;
    const ref = doc(db, 'users', user.uid, 'scannerSettings', 'default');

    try {
      const snap = await getDoc(ref);
      const data = {
        uid: user.uid,
        activeCategory: updates.activeCategory.slice(0, 64),
        minRiskReward: Math.max(0.5, Math.min(20, Number(updates.minRiskReward) || 1.5)),
        preferredSetups: updates.preferredSetups.slice(0, 12),
        updatedAt: serverTimestamp(),
      };
      if (snap.exists()) {
        await updateDoc(ref, {
          activeCategory: data.activeCategory,
          minRiskReward: data.minRiskReward,
          preferredSetups: data.preferredSetups,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(ref, data);
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, path);
    }
  }

  async function createAlert(alert: {
    symbol: string;
    stockName: string;
    alertType: AlertType;
    threshold: number;
    notes?: string;
  }) {
    if (!user) return;
    const colRef = collection(db, 'users', user.uid, 'alerts');
    const newDocRef = doc(colRef);
    const path = `users/${user.uid}/alerts/${newDocRef.id}`;

    try {
      await setDoc(newDocRef, {
        uid: user.uid,
        symbol: alert.symbol.toUpperCase().replace(/[^A-Z0-9_&-]/g, '').slice(0, 24) || 'STOCK',
        stockName: alert.stockName.trim().slice(0, 120) || alert.symbol,
        alertType: alert.alertType,
        threshold: Math.max(0.01, Number(alert.threshold) || 0.01),
        notes: (alert.notes || '').slice(0, 500),
        active: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  }

  async function toggleAlertActive(alertId: string, active: boolean) {
    if (!user) return;
    const path = `users/${user.uid}/alerts/${alertId}`;
    try {
      await updateDoc(doc(db, 'users', user.uid, 'alerts', alertId), {
        active,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  }

  async function deleteAlert(alertId: string) {
    if (!user) return;
    const path = `users/${user.uid}/alerts/${alertId}`;
    try {
      await deleteDoc(doc(db, 'users', user.uid, 'alerts', alertId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  }

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        watchlist,
        journal,
        alerts,
        scannerSetting,
        authReady,
        dataLoading,
        authError,
        signInWithGoogle,
        logout,
        updateProfileSettings,
        addToWatchlist,
        updateWatchlistItem,
        removeFromWatchlist,
        createJournalEntry,
        updateJournalEntry,
        deleteJournalEntry,
        saveScannerSettings,
        createAlert,
        toggleAlertActive,
        deleteAlert,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
