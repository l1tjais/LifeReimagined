import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';
import { Bar, BarChart, ResponsiveContainer, Tooltip as RechartsTooltip, XAxis, YAxis } from 'recharts';
import { useStore } from '../../lib/store';
import { useToast } from '../../ui/Toast';
import { Button, Chip, Icon, Ring, Segmented, Toggle } from '../../ui/bits';
import type { IconName } from '../../ui/bits';
import { AnimatedNumber, Celebration, Shimmer, SpotlightCard } from '../../ui/Animate';
import { Tip } from '../../ui/Tooltip';
import { easeSilk, springGentle, springSoft } from '../../ui/motion';
import { GlassSelect, GlassSlider } from '../../ui/Controls';
import { Field, Sheet, TextArea, TextInput } from '../../ui/Sheet';
import { prettyDate, todayISO, parseHHMM } from '../../lib/date';
import { money, uid } from '../../lib/format';
import { PALETTES } from '../../lib/palettes';
import { requestNotificationPermission } from '../../lib/notifications';
import { getSavedSyncUrl, ingestTransferData, pullFromSyncHost } from '../../lib/sync';
import { hapticSuccess, hapticTap, hapticTick, isAndroidNative, syncSystemBars, useAndroidBackButton, useIsCompact } from '../../lib/native';
import { QrScannerSheet } from '../../ui/QrSync';
import type { AppData, DayZeroBaseline, HabitKind } from '../../types';

const DRAFT_KEY = 'lr-onboarding-draft-v1';
const TOTAL_STEPS = 11; // 0 = Welcome, 1..9 = Chapters, 10 = Day 0 Summary

interface DraftBill { id: string; name: string; amount: string; day: string }
interface DraftSub { id: string; name: string; amount: string }
interface DraftBudget { id: string; category: string; limit: string }
interface DraftDebt { id: string; name: string; total: string }
interface DraftHabit { id: string; name: string; kind: HabitKind; icon: IconName; target: number; color: string; keystone: boolean }
interface DraftPerson { id: string; name: string; contact: 'call' | 'text' | 'meet'; cadence: 'weekly' | 'monthly' }

interface OnboardingDraft {
  step: number;
  name: string;
  currency: string;
  locationSet: boolean;
  locationLat?: number;
  locationLon?: number;
  notificationsSet: boolean;
  screenHours: number | null;
  outdoorNow: number | null;
  sleepNow: number | null;
  why: string;
  income: string;
  payday: string;
  hourlyValue: string;
  cashOnHand: string;
  debts: DraftDebt[];
  bills: DraftBill[];
  subs: DraftSub[];
  budgets: DraftBudget[];
  currentWeight: string;
  goalWeight: string;
  heightCm: string;
  sleepGoal: number;
  waterGoal: number;
  outdoorGoal: number;
  outdoorCustom: string;
  sunset: string;
  guardEnabled: boolean;
  softCurtainEnabled: boolean;
  watchedSites: string[];
  habits: DraftHabit[];
  people: DraftPerson[];
  firstWin: string | null;
}

const DEFAULT_DRAFT: OnboardingDraft = {
  step: 0,
  name: '',
  currency: 'EUR',
  locationSet: false,
  notificationsSet: false,
  screenHours: null,
  outdoorNow: null,
  sleepNow: null,
  why: '',
  income: '',
  payday: '',
  hourlyValue: '',
  cashOnHand: '',
  debts: [],
  bills: [],
  subs: [],
  budgets: [],
  currentWeight: '',
  goalWeight: '',
  heightCm: '',
  sleepGoal: 8,
  waterGoal: 8,
  outdoorGoal: 20,
  outdoorCustom: '',
  sunset: '22:00',
  guardEnabled: true,
  softCurtainEnabled: true,
  watchedSites: [],
  habits: [],
  people: [],
  firstWin: null,
};

const BILL_PRESETS = ['Rent', 'Electricity', 'Internet', 'Phone', 'Gym'];
const SUB_PRESETS = ['Spotify', 'Netflix', 'YouTube', 'iCloud / Drive', 'ChatGPT / AI', 'Gaming'];
const FIRST_WIN_OPTIONS: { id: string; title: string; area: 'health' | 'personal' }[] = [
  { id: 'walk', title: 'Take a 10-minute walk outside', area: 'health' },
  { id: 'water', title: 'Drink a full glass of water right now', area: 'health' },
  { id: 'sunset', title: 'Close the PC at digital sunset', area: 'personal' },
];
const BUDGET_PRESETS = ['Groceries', 'Eating out', 'Transport', 'Fun', 'Health'];
const SITE_PRESETS = ['youtube.com', 'reddit.com', 'x.com', 'instagram.com', 'tiktok.com', 'news.ycombinator.com'];
const MOBILE_APP_PRESETS = ['Instagram', 'TikTok', 'YouTube', 'Reddit', 'X / Twitter', 'Chrome / Feeds'];
const HABIT_PRESETS: { name: string; kind: HabitKind; icon: IconName; target: number; color: string }[] = [
  { name: 'Morning walk', kind: 'movement', icon: 'Walk', target: 5, color: 'accent' },
  { name: 'Drink water', kind: 'water', icon: 'GlassFilled', target: 7, color: 'accent' },
  { name: 'Read 20 pages', kind: 'sleep', icon: 'Book', target: 5, color: 'sand' },
  { name: 'Lights out on time', kind: 'sleep', icon: 'MoonStars', target: 6, color: 'sand' },
  { name: 'Stretch 10 min', kind: 'movement', icon: 'Stretching', target: 4, color: 'good' },
];

const CHAPTER_META: Record<number, { icon: IconName; tone: string; soft: string; eyebrow: string; title: string; subtitle: string }> = {
  1: { icon: 'Sparkles', tone: 'var(--accent)', soft: 'var(--accent-soft)', eyebrow: '1 of 9 · Appearance', title: 'Look & feel', subtitle: 'Pick your mood right now — the whole screen transforms live.' },
  2: { icon: 'Home', tone: 'var(--accent)', soft: 'var(--accent-soft)', eyebrow: '2 of 9 · Basics', title: 'You & your environment', subtitle: 'Optional permissions stay strictly on your device.' },
  3: { icon: 'Activity', tone: 'var(--sand)', soft: 'var(--sand-soft)', eyebrow: '3 of 9 · Day 0 Honesty Check', title: 'Where you are right now', subtitle: 'Good or bad — no bluffing. Saved once as your real starting point.' },
  4: { icon: 'Wallet', tone: 'var(--accent)', soft: 'var(--accent-soft)', eyebrow: '4 of 9 · Money (1/3)', title: 'Income & value of time', subtitle: 'Every field is optional. Leave blank if you prefer to fill it later.' },
  5: { icon: 'TrendingUp', tone: 'var(--good)', soft: 'var(--good-soft)', eyebrow: '5 of 9 · Money (2/3)', title: 'Cash on hand & debts', subtitle: 'Know your exact starting point instead of guessing.' },
  6: { icon: 'Wallet', tone: 'var(--sand)', soft: 'var(--sand-soft)', eyebrow: '6 of 9 · Money (3/3)', title: 'Fixed bills & budgets', subtitle: 'Watch your real free-to-spend split update live as you add items.' },
  7: { icon: 'Scale', tone: 'var(--good)', soft: 'var(--good-soft)', eyebrow: '7 of 9 · Health', title: 'Body & health baseline', subtitle: 'Only what you type is saved — no fake weight history.' },
  8: { icon: 'MoonStars', tone: 'var(--accent)', soft: 'var(--accent-soft)', eyebrow: '8 of 9 · Rhythms', title: 'Guardrails & digital sunset', subtitle: 'Calm boundaries that pull you away from the screen.' },
  9: { icon: 'Heart', tone: 'var(--sand)', soft: 'var(--sand-soft)', eyebrow: '9 of 9 · Life', title: 'Habits & people who matter', subtitle: 'Start small. Star one habit as your ★ keystone.' },
  10: { icon: 'Sun', tone: 'var(--good)', soft: 'var(--good-soft)', eyebrow: 'Day 0 Snapshot', title: 'Ready to begin Day 1', subtitle: 'Your honest starting baseline. Nothing invented.' },
};

const MOTES = [
  { left: '12%', bottom: '18%', size: 4, delay: 0.4, dur: 5.2 },
  { left: '22%', bottom: '12%', size: 3, delay: 1.0, dur: 6.1 },
  { left: '34%', bottom: '20%', size: 5, delay: 0.2, dur: 5.6 },
  { left: '46%', bottom: '14%', size: 3, delay: 1.3, dur: 6.4 },
  { left: '58%', bottom: '18%', size: 4, delay: 0.7, dur: 5.0 },
  { left: '70%', bottom: '11%', size: 5, delay: 0.9, dur: 5.8 },
  { left: '82%', bottom: '22%', size: 3, delay: 0.5, dur: 6.2 },
  { left: '88%', bottom: '15%', size: 4, delay: 1.5, dur: 5.4 },
  { left: '27%', bottom: '8%', size: 3, delay: 1.1, dur: 6.7 },
  { left: '64%', bottom: '9%', size: 4, delay: 0.3, dur: 5.9 },
];

const parseDec = (raw: string): number | null => {
  const clean = raw.trim().replace(',', '.');
  if (!clean) return null;
  const n = parseFloat(clean);
  return Number.isFinite(n) ? n : null;
};

const loadDraft = (): OnboardingDraft => {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<OnboardingDraft>;
      return {
        ...DEFAULT_DRAFT,
        ...parsed,
        subs: parsed.subs ?? [],
        firstWin: parsed.firstWin ?? null,
      };
    }
  } catch { /* ignore */ }
  return DEFAULT_DRAFT;
};

function stepHasInput(step: number, d: OnboardingDraft): boolean {
  switch (step) {
    case 1:
    case 8:
    case 10:
      return true;
    case 2:
      return Boolean(d.name.trim() || d.locationSet || d.notificationsSet);
    case 3:
      return Boolean(d.screenHours !== null || d.outdoorNow !== null || d.sleepNow !== null || d.why.trim());
    case 4:
      return Boolean(d.income.trim() || d.payday.trim() || d.hourlyValue.trim());
    case 5:
      return Boolean(d.cashOnHand.trim() || d.debts.length > 0);
    case 6:
      return Boolean(d.bills.length > 0 || d.subs.length > 0 || d.budgets.length > 0);
    case 7:
      return Boolean(d.currentWeight.trim() || d.goalWeight.trim() || d.heightCm.trim());
    case 9:
      return Boolean(d.habits.length > 0 || d.people.length > 0);
    default:
      return true;
  }
}

function SealHoldButton({ onComplete, reduced, minHeight }: { onComplete: () => void; reduced: boolean; minHeight?: number }) {
  const [holding, setHolding] = useState(false);
  const [progress, setProgress] = useState(0);
  const [sealed, setSealed] = useState(false);
  const [hint, setHint] = useState(false);
  const rafRef = useRef<number | null>(null);
  const startRef = useRef<number>(0);
  const hintTimerRef = useRef<number | null>(null);

  const stopRaf = () => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  };

  useEffect(() => () => {
    stopRaf();
    if (hintTimerRef.current !== null) window.clearTimeout(hintTimerRef.current);
  }, []);

  const triggerComplete = () => {
    stopRaf();
    setHolding(false);
    setProgress(1);
    setHint(false);
    setSealed(true);
    hapticSuccess();
    onComplete();
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (sealed || e.button !== 0) return;
    if (reduced) {
      triggerComplete();
      return;
    }
    hapticTap();
    if (hintTimerRef.current !== null) window.clearTimeout(hintTimerRef.current);
    setHint(false);
    setHolding(true);
    startRef.current = performance.now();
    const tick = (now: number) => {
      const p = Math.min(1, (now - startRef.current) / 900);
      setProgress(p);
      if (p >= 1) {
        triggerComplete();
        return;
      }
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
  };

  const cancelHold = (showHint: boolean) => {
    if (sealed) return;
    const wasHolding = holding;
    stopRaf();
    setHolding(false);
    setProgress(0);
    if (showHint && wasHolding) {
      setHint(true);
      if (hintTimerRef.current !== null) window.clearTimeout(hintTimerRef.current);
      hintTimerRef.current = window.setTimeout(() => setHint(false), 2000);
    }
  };

  const r = 7;
  const c = 2 * Math.PI * r;

  return (
    <button
      type="button"
      onPointerDown={handlePointerDown}
      onPointerUp={() => cancelHold(true)}
      onPointerLeave={() => cancelHold(false)}
      onPointerCancel={() => cancelHold(false)}
      onKeyDown={(e) => {
        if ((e.key === 'Enter' || e.key === ' ') && !sealed) {
          e.preventDefault();
          triggerComplete();
        }
      }}
      style={{
        flex: 2,
        position: 'relative',
        overflow: 'hidden',
        borderRadius: 'var(--r-pill)',
        padding: '10px 18px',
        minHeight,
        fontSize: 13.5,
        fontWeight: 500,
        background: 'var(--accent)',
        color: 'var(--accent-contrast)',
        boxShadow: 'var(--shadow-card)',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        userSelect: 'none',
        touchAction: 'none',
        cursor: sealed ? 'default' : 'pointer',
      }}
    >
      <span
        aria-hidden
        style={{
          position: 'absolute',
          inset: 0,
          width: `${progress * 100}%`,
          background: 'linear-gradient(90deg, var(--accent), var(--sand))',
          pointerEvents: 'none',
          transition: holding ? 'none' : 'width 180ms ease-out',
        }}
      />
      <svg
        width="18"
        height="18"
        viewBox="0 0 18 18"
        style={{ position: 'relative', transform: 'rotate(-90deg)', flexShrink: 0 }}
        aria-hidden
      >
        <circle cx="9" cy="9" r={r} fill="none" stroke="rgba(255,255,255,0.3)" strokeWidth="2" />
        <circle
          cx="9"
          cy="9"
          r={r}
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - progress)}
        />
      </svg>
      <span style={{ position: 'relative' }}>
        {sealed
          ? 'Day 1 begins…'
          : holding
            ? 'Sealing Day 0…'
            : hint
              ? 'Hold for 1 second to seal Day 0'
              : reduced
                ? 'Seal Day 0 & begin'
                : 'Hold to seal Day 0'}
      </span>
    </button>
  );
}

const saveDraft = (d: OnboardingDraft) => {
  try { localStorage.setItem(DRAFT_KEY, JSON.stringify(d)); } catch { /* ignore */ }
};

const clearDraft = () => {
  try { localStorage.removeItem(DRAFT_KEY); } catch { /* ignore */ }
};

function DecInput({
  value, onChange, placeholder, integer = false, enterKeyHint,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  integer?: boolean;
  enterKeyHint?: React.InputHTMLAttributes<HTMLInputElement>['enterKeyHint'];
}) {
  return (
    <TextInput
      type="text"
      inputMode={integer ? 'numeric' : 'decimal'}
      enterKeyHint={enterKeyHint}
      placeholder={placeholder}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}

function MoneySplitBar({
  incomeCents, fixedBillsCents, budgetsCents, currency,
}: {
  incomeCents: number; fixedBillsCents: number; budgetsCents: number; currency: string;
}) {
  const remaining = Math.max(0, incomeCents - fixedBillsCents - budgetsCents);
  const chartData = [
    {
      name: 'Split',
      fixed: Math.round(fixedBillsCents / 100),
      budgets: Math.round(budgetsCents / 100),
      free: Math.round(remaining / 100),
    },
  ];
  const total = fixedBillsCents + budgetsCents + remaining;
  if (total <= 0) return null;

  return (
    <div style={{ width: '100%' }}>
      <div style={{ width: '100%', height: 42 }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={chartData} layout="vertical" margin={{ top: 6, right: 0, bottom: 6, left: 0 }}>
            <XAxis type="number" hide domain={[0, Math.round(total / 100) || 1]} />
            <YAxis type="category" dataKey="name" hide />
            <RechartsTooltip
              cursor={false}
              content={({ active }) =>
                active ? (
                  <div className="card-solid" style={{ padding: '6px 10px', borderRadius: 'var(--r-sm)', fontSize: 11.5, boxShadow: 'var(--shadow-lift)' }}>
                    <span style={{ color: 'var(--sand)', fontWeight: 500 }}>Fixed {money(fixedBillsCents, currency)}</span>
                    {' · '}
                    <span style={{ color: 'var(--accent)', fontWeight: 500 }}>Budgets {money(budgetsCents, currency)}</span>
                    {' · '}
                    <span style={{ color: 'var(--good)', fontWeight: 500 }}>Unallocated {money(remaining, currency)}</span>
                  </div>
                ) : null
              }
            />
            <Bar dataKey="fixed" stackId="a" fill="var(--sand)" radius={[8, 0, 0, 8]} barSize={16} />
            <Bar dataKey="budgets" stackId="a" fill="var(--accent)" barSize={16} />
            <Bar dataKey="free" stackId="a" fill="var(--good)" radius={[0, 8, 8, 0]} barSize={16} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: 'var(--text-muted)', flexWrap: 'wrap', gap: 6 }}>
        <span>● <span style={{ color: 'var(--sand)' }}>Fixed</span> {money(fixedBillsCents, currency)}</span>
        <span>● <span style={{ color: 'var(--accent)' }}>Budgets</span> {money(budgetsCents, currency)}</span>
        <span>● <span style={{ color: 'var(--good)' }}>Free buffer</span> {money(remaining, currency)}</span>
      </div>
    </div>
  );
}

const slideVariants = {
  enter: { opacity: 0, y: 20, filter: 'blur(4px)' },
  center: { opacity: 1, y: 0, filter: 'blur(0px)', transition: { duration: 0.44, ease: easeSilk } },
  exit: { opacity: 0, y: -12, filter: 'blur(3px)', transition: { duration: 0.22, ease: [0.4, 0, 1, 1] as const } },
};

export function Onboarding() {
  const { data, update } = useStore();
  const toast = useToast();
  const reduced = useReducedMotion();
  const compactScreen = useIsCompact();
  const mobileWatch = isAndroidNative() || compactScreen;

  const [draft, setDraft] = useState<OnboardingDraft>(() => loadDraft());
  const [celebrate, setCelebrate] = useState(0);
  const bodyRef = useRef<HTMLDivElement>(null);
  const touchStartRef = useRef<{ x: number; y: number; ignore: boolean } | null>(null);
  const set = <K extends keyof OnboardingDraft>(key: K, val: OnboardingDraft[K]) =>
    setDraft((prev) => ({ ...prev, [key]: val }));

  useEffect(() => { saveDraft(draft); }, [draft]);
  useEffect(() => { bodyRef.current?.scrollTo({ top: 0 }); }, [draft.step]);

  // Keep status bar icons light over the dark Step 0 Welcome screen, restore theme otherwise.
  useEffect(() => {
    const restore = () => {
      const dark = document.documentElement.getAttribute('data-theme') === 'dark';
      void syncSystemBars(dark, dark ? '#11161f' : '#eef1f6');
    };
    if (draft.step === 0) {
      void syncSystemBars(true, '#141a2b');
    } else {
      restore();
    }
    return () => { restore(); };
  }, [draft.step]);

  // Step 0 cinematic opening sequence
  const [introReady, setIntroReady] = useState(Boolean(reduced || draft.step > 0));
  useEffect(() => {
    if (introReady || draft.step > 0) return;
    const t = window.setTimeout(() => setIntroReady(true), 2500);
    return () => window.clearTimeout(t);
  }, [introReady, draft.step]);

  useEffect(() => {
    if (draft.step !== 0 || introReady) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === ' ' || e.key === 'Enter') setIntroReady(true);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [draft.step, introReady]);

  const lastStepAt = useRef(0);
  const finishedRef = useRef(false);

  const goTo = (target: number) => {
    const now = Date.now();
    if (now - lastStepAt.current < 240) return;
    lastStepAt.current = now;
    hapticTap();
    setDraft((prev) => ({ ...prev, step: Math.max(0, Math.min(TOTAL_STEPS - 1, target)) }));
  };

  const goStep = (delta: -1 | 1) => goTo(draft.step + delta);

  // Restore sheet
  const [restoreOpen, setRestoreOpen] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const [syncUrl, setSyncUrl] = useState(() => getSavedSyncUrl());
  const [syncPin, setSyncPin] = useState('');
  const [syncBusy, setSyncBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  // Android hardware Back button / gesture: close sheets or step back cleanly.
  useAndroidBackButton(() => {
    if (qrOpen) { setQrOpen(false); return true; }
    if (restoreOpen) { setRestoreOpen(false); return true; }
    if (draft.step > 0) { goStep(-1); return true; }
    return false;
  }, true);

  // Inline adders
  const [billName, setBillName] = useState('');
  const [billAmt, setBillAmt] = useState('');
  const [billDay, setBillDay] = useState('');
  const [subName, setSubName] = useState('');
  const [subAmt, setSubAmt] = useState('');
  const [budgetCat, setBudgetCat] = useState('');
  const [budgetAmt, setBudgetAmt] = useState('');
  const [debtName, setDebtName] = useState('');
  const [debtAmt, setDebtAmt] = useState('');
  const [customSite, setCustomSite] = useState('');
  const [customHabit, setCustomHabit] = useState('');
  const [personName, setPersonName] = useState('');
  const [personCadence, setPersonCadence] = useState<'weekly' | 'monthly'>('weekly');

  const applyRestored = (clean: AppData, label: string) => {
    hapticSuccess();
    clearDraft();
    update((d) => {
      Object.assign(d, clean);
      d.settings.onboarded = true;
      d.settings.tourSeen = true;
    });
    toast(label);
  };

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      void (async () => {
        try {
          const parsed = JSON.parse(reader.result as string) as unknown;
          const clean = await ingestTransferData(parsed);
          applyRestored(clean, 'Backup restored — welcome back');
        } catch {
          toast("That file didn't look right");
        }
      })();
    };
    reader.readAsText(file);
  };

  const handlePullSync = async (overrideUrl?: string, overridePin?: string) => {
    const url = overrideUrl ?? syncUrl;
    const pin = overridePin ?? syncPin;
    setSyncBusy(true);
    try {
      const clean = await pullFromSyncHost(url, pin);
      applyRestored(clean, 'Synced from PC — welcome back');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Sync failed');
    } finally {
      setSyncBusy(false);
    }
  };

  const requestLocation = () => {
    hapticTap();
    if (!('geolocation' in navigator)) {
      toast('Location unavailable on this device');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setDraft((prev) => ({
          ...prev,
          locationSet: true,
          locationLat: pos.coords.latitude,
          locationLon: pos.coords.longitude,
        }));
        hapticSuccess();
        toast('Location saved for Golden Hour & GPS walks');
      },
      () => toast('Location skipped — you can add it later in Settings'),
      { timeout: 8000 },
    );
  };

  const askNotifications = async () => {
    hapticTap();
    const ok = await requestNotificationPermission();
    set('notificationsSet', ok);
    if (ok) hapticSuccess();
    toast(ok ? 'Gentle reminders enabled' : 'Notifications skipped');
  };

  // Live money math
  const incomeNum = parseDec(draft.income) ?? 0;
  const incomeCents = Math.max(0, Math.round(incomeNum * 100));
  const fixedBillsCents = draft.bills.reduce((s, b) => s + Math.max(0, Math.round((parseDec(b.amount) ?? 0) * 100)), 0);
  const subsCents = draft.subs.reduce((s, x) => s + Math.max(0, Math.round((parseDec(x.amount) ?? 0) * 100)), 0);
  const committedCents = fixedBillsCents + subsCents;
  const freeToSpendCents = incomeCents - committedCents;
  const budgetsCents = draft.budgets.reduce((s, b) => s + Math.max(0, Math.round((parseDec(b.limit) ?? 0) * 100)), 0);
  const totalDebtCents = draft.debts.reduce((s, x) => s + Math.max(0, Math.round((parseDec(x.total) ?? 0) * 100)), 0);
  const suggestedHourly = incomeNum > 0 ? (incomeNum / 160).toFixed(1) : null;
  const hourlyNum = parseDec(draft.hourlyValue);

  const commitFinish = () => {
    const now = Date.now();
    if (finishedRef.current || now - lastStepAt.current < 240) return;
    finishedRef.current = true;
    setCelebrate((c) => c + 1);
    const t = todayISO();

    const paydayRaw = parseInt(draft.payday, 10);
    const payday = Number.isFinite(paydayRaw) ? Math.min(28, Math.max(1, paydayRaw)) : 1;
    const cashNum = parseDec(draft.cashOnHand);
    const currWeightNum = parseDec(draft.currentWeight);
    const goalWeightNum = parseDec(draft.goalWeight);
    const heightNum = parseDec(draft.heightCm);
    const customOutNum = parseInt(draft.outdoorCustom, 10);
    const outdoorGoalMin = Number.isFinite(customOutNum) && customOutNum >= 5 ? customOutNum : draft.outdoorGoal;
    const sunsetClean = parseHHMM(draft.sunset) !== null ? draft.sunset : '22:00';

    const baseline: DayZeroBaseline = {
      createdAt: t,
      why: draft.why.trim() || undefined,
      screenHours: draft.screenHours ?? undefined,
      outdoorMinutes: draft.outdoorNow ?? undefined,
      sleepHours: draft.sleepNow ?? undefined,
      weightKg: currWeightNum !== null && currWeightNum > 0 ? currWeightNum : undefined,
      startingBalanceCents: cashNum !== null ? Math.round(cashNum * 100) : undefined,
      fixedBillsCents: draft.bills.length || draft.subs.length ? committedCents : undefined,
      totalDebtCents: draft.debts.length ? totalDebtCents : undefined,
    };

    const delayMs = reduced ? 0 : 320;
    window.setTimeout(() => {
      update((d) => {
        d.profile.name = draft.name.trim() || 'friend';
        d.profile.currency = draft.currency;
        d.profile.payday = payday;
        d.profile.monthlyIncomeCents = incomeCents;
        d.profile.startingBalanceCents = cashNum !== null ? Math.round(cashNum * 100) : undefined;
        d.profile.startWeightKg = currWeightNum !== null && currWeightNum > 0 ? currWeightNum : undefined;
        d.profile.goalWeightKg = goalWeightNum !== null && goalWeightNum > 0 ? goalWeightNum : undefined;
        d.profile.heightCm = heightNum !== null && heightNum > 0 ? heightNum : undefined;

        d.fixedBills = draft.bills.map((b) => {
          const dayNum = parseInt(b.day, 10);
          const dayOfMonth = Number.isFinite(dayNum) && dayNum >= 1 && dayNum <= 28 ? dayNum : undefined;
          return {
            id: b.id,
            name: b.name.trim(),
            amountCents: Math.max(0, Math.round((parseDec(b.amount) ?? 0) * 100)),
            dayOfMonth,
          };
        });

        for (const s of draft.subs) {
          const amtCents = Math.max(0, Math.round((parseDec(s.amount) ?? 0) * 100));
          if (s.name.trim() && amtCents > 0) {
            d.transactions.push({
              id: uid(),
              date: t,
              title: s.name.trim(),
              amountCents: -amtCents,
              category: 'Subscriptions',
              recurring: 'monthly',
              tag: 'stuff',
            });
          }
        }

        d.budgets = draft.budgets.map((b) => ({
          category: b.category.trim(),
          limitCents: Math.max(0, Math.round((parseDec(b.limit) ?? 0) * 100)),
        }));

        d.debts = draft.debts.map((x) => ({
          id: x.id,
          name: x.name.trim(),
          totalCents: Math.max(0, Math.round((parseDec(x.total) ?? 0) * 100)),
          paidCents: 0,
        }));

        if (currWeightNum !== null && currWeightNum > 0) {
          d.weighIns = [{ id: uid(), date: t, kg: currWeightNum, note: 'Day 0 baseline' }];
        }

        if (draft.screenHours !== null) {
          d.screenLogs = [{ date: t, hours: draft.screenHours }];
        }

        d.habits = draft.habits.map((h) => ({
          id: h.id,
          name: h.name,
          kind: h.kind,
          icon: h.icon,
          targetPerWeek: h.target,
          color: h.color,
          keystone: h.keystone || undefined,
        }));

        d.people = draft.people.map((p) => ({
          id: p.id,
          name: p.name,
          contact: p.contact,
          cadence: p.cadence,
        }));

        const winOpt = draft.firstWin ? FIRST_WIN_OPTIONS.find((w) => w.id === draft.firstWin) : undefined;
        if (winOpt) {
          d.tasks.push({
            id: uid(),
            title: winOpt.title,
            date: t,
            done: false,
            area: winOpt.area,
          });
        }

        d.baseline = baseline;

        d.settings.locationLat = draft.locationLat;
        d.settings.locationLon = draft.locationLon;
        d.settings.notificationsEnabled = draft.notificationsSet;
        d.settings.hourlyValueCents = hourlyNum !== null && hourlyNum > 0 ? Math.round(hourlyNum * 100) : 0;
        d.settings.sleepGoalHours = draft.sleepGoal;
        d.settings.waterGoal = draft.waterGoal;
        d.settings.outdoorGoalMin = outdoorGoalMin;
        d.settings.sunsetTime = sunsetClean;
        d.settings.guardEnabled = draft.guardEnabled;
        d.settings.softCurtainEnabled = draft.softCurtainEnabled;
        d.settings.distractionSites = draft.watchedSites.map((site) => ({ id: uid(), name: site }));
        d.settings.onboarded = true;
        d.settings.tourSeen = true;
      });
      clearDraft();
    }, delayMs);
  };

  const meta = CHAPTER_META[draft.step] ?? CHAPTER_META[1];

  const addBill = (presetName?: string) => {
    const n = (presetName ?? billName).trim();
    if (!n) return;
    if (presetName) { setBillName(presetName); return; }
    const dayNum = parseInt(billDay, 10);
    const dayClean = Number.isFinite(dayNum) && dayNum >= 1 && dayNum <= 28 ? String(dayNum) : '';
    setDraft((prev) => ({
      ...prev,
      bills: [...prev.bills, { id: uid(), name: n, amount: billAmt.trim() || '0', day: dayClean }],
    }));
    setBillName(''); setBillAmt(''); setBillDay('');
  };

  const addSub = (presetName?: string) => {
    const n = (presetName ?? subName).trim();
    if (!n) return;
    if (presetName) { setSubName(presetName); return; }
    setDraft((prev) => ({
      ...prev,
      subs: [...prev.subs, { id: uid(), name: n, amount: subAmt.trim() || '0' }],
    }));
    setSubName(''); setSubAmt('');
  };

  const addBudget = (presetCat?: string) => {
    const c = (presetCat ?? budgetCat).trim();
    if (!c) return;
    if (presetCat) { setBudgetCat(presetCat); return; }
    if (draft.budgets.some((b) => b.category.toLowerCase() === c.toLowerCase())) {
      setBudgetCat(''); return;
    }
    setDraft((prev) => ({
      ...prev,
      budgets: [...prev.budgets, { id: uid(), category: c, limit: budgetAmt.trim() || '0' }],
    }));
    setBudgetCat(''); setBudgetAmt('');
  };

  const addDebt = () => {
    const n = debtName.trim();
    if (!n) return;
    setDraft((prev) => ({
      ...prev,
      debts: [...prev.debts, { id: uid(), name: n, total: debtAmt.trim() || '0' }],
    }));
    setDebtName(''); setDebtAmt('');
  };

  const toggleSite = (site: string) => {
    hapticTap();
    setDraft((prev) => ({
      ...prev,
      watchedSites: prev.watchedSites.includes(site)
        ? prev.watchedSites.filter((s) => s !== site)
        : [...prev.watchedSites, site],
    }));
  };

  const addCustomSite = () => {
    const raw = customSite.trim();
    if (!raw) return;
    const looksLikeDomain = raw.includes('.') || /^https?:\/\//i.test(raw);
    const clean = looksLikeDomain
      ? raw.toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').split('/')[0]
      : raw;
    if (!clean) return;
    hapticTap();
    if (!draft.watchedSites.includes(clean)) set('watchedSites', [...draft.watchedSites, clean]);
    setCustomSite('');
  };

  const toggleHabitPreset = (p: (typeof HABIT_PRESETS)[number]) => {
    hapticTap();
    setDraft((prev) => {
      const exists = prev.habits.some((h) => h.name.toLowerCase() === p.name.toLowerCase());
      if (exists) return { ...prev, habits: prev.habits.filter((h) => h.name.toLowerCase() !== p.name.toLowerCase()) };
      return {
        ...prev,
        habits: [...prev.habits, { id: uid(), name: p.name, kind: p.kind, icon: p.icon, target: p.target, color: p.color, keystone: prev.habits.length === 0 }],
      };
    });
  };

  const addCustomHabit = () => {
    const n = customHabit.trim();
    if (!n) return;
    setDraft((prev) => ({
      ...prev,
      habits: [...prev.habits, { id: uid(), name: n, kind: 'movement', icon: 'Check', target: 5, color: 'accent', keystone: prev.habits.length === 0 }],
    }));
    setCustomHabit('');
  };

  const starKeystone = (id: string) => {
    setDraft((prev) => ({
      ...prev,
      habits: prev.habits.map((h) => ({ ...h, keystone: h.id === id ? !h.keystone : false })),
    }));
  };

  const addPerson = () => {
    const n = personName.trim();
    if (!n) return;
    setDraft((prev) => ({
      ...prev,
      people: [...prev.people, { id: uid(), name: n, contact: 'call', cadence: personCadence }],
    }));
    setPersonName('');
  };

  const progressPct = (draft.step / 10) * 100;

  return (
    <AnimatePresence mode="wait">
      {/* ==================== Step 0: Cinematic Opening Sequence ==================== */}
      {draft.step === 0 ? (
      <motion.div
        key="onboarding-intro"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1, transition: { duration: 0.45, ease: easeSilk } }}
        exit={{ opacity: 0, scale: 1.015, filter: 'blur(6px)', transition: { duration: 0.4, ease: easeSilk } }}
        onClick={() => { if (!introReady) setIntroReady(true); }}
        style={{
          position: 'fixed', inset: 0, zIndex: 100,
          background: 'radial-gradient(120% 90% at 50% 10%, #243359 0%, #141a2b 52%, #0c101b 100%)',
          display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
          padding: 'calc(24px + env(safe-area-inset-top)) 24px calc(24px + env(safe-area-inset-bottom))',
          overflow: 'hidden', color: '#fff',
        }}
      >
        {/* Multi-layer ambient dawn glow */}
        <motion.div
          aria-hidden
          initial={{ opacity: 0, scale: 0.65 }}
          animate={{ opacity: 0.85, scale: 1.15 }}
          transition={{ duration: reduced ? 0.01 : 2.3, ease: [0.22, 1, 0.36, 1], delay: reduced ? 0 : 0.5 }}
          style={{
            position: 'absolute', width: 620, height: 620, borderRadius: '50%',
            background: 'radial-gradient(circle, rgba(242, 198, 140, 0.34) 0%, rgba(124, 155, 255, 0.20) 42%, transparent 72%)',
            filter: 'blur(20px)', pointerEvents: 'none',
          }}
        />

        {/* Floating ambient light motes */}
        {!reduced && MOTES.map((m, i) => (
          <motion.span
            key={i}
            aria-hidden
            initial={{ opacity: 0, y: 0 }}
            animate={{ opacity: [0, 0.6, 0], y: -110 }}
            transition={{ duration: m.dur, delay: m.delay, repeat: Infinity, ease: 'easeInOut' }}
            style={{
              position: 'absolute',
              left: m.left,
              bottom: m.bottom,
              width: m.size,
              height: m.size,
              borderRadius: '50%',
              background: i % 2 === 0 ? '#f4d9b5' : '#9bb3ff',
              pointerEvents: 'none',
            }}
          />
        ))}

        {/* Phase 1: "Clearing the noise" bars drift outward + breath ring */}
        {!reduced && (
          <>
            <div aria-hidden style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', gap: 16, pointerEvents: 'none' }}>
              {[-2, -1, 0, 1, 2].map((idx) => (
                <motion.span
                  key={idx}
                  initial={{ opacity: 0.28, x: 0, scaleX: 0.85 }}
                  animate={{ opacity: 0, x: idx % 2 === 0 ? -150 : 150, scaleX: 1.4 }}
                  transition={{ duration: 1.15, delay: 0.08 + Math.abs(idx) * 0.06, ease: [0.3, 0.9, 0.3, 1] }}
                  style={{
                    width: 220 + Math.abs(idx) * 28,
                    height: 2,
                    borderRadius: 99,
                    background: 'linear-gradient(90deg, transparent, rgba(255,255,255,0.6), transparent)',
                  }}
                />
              ))}
            </div>
            <motion.div
              aria-hidden
              initial={{ scale: 0.4, opacity: 0.55 }}
              animate={{ scale: 2.3, opacity: 0 }}
              transition={{ duration: 1.8, delay: 0.5, ease: 'easeOut' }}
              style={{
                position: 'absolute', width: 120, height: 120, borderRadius: '50%',
                border: '1px solid rgba(242, 198, 140, 0.5)', pointerEvents: 'none',
              }}
            />
          </>
        )}

        {/* Phase 2 & 3: Day One Seal + Custom Animated Horizon SVG + Title */}
        <div style={{ position: 'relative', textAlign: 'center', maxWidth: 490, width: '100%' }}>
          <motion.div
            initial={{ opacity: 0, y: 8, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: reduced ? 0.01 : 0.7, delay: reduced ? 0 : 0.95 }}
            style={{
              display: 'inline-flex', alignItems: 'center', gap: 7,
              padding: '5px 14px', borderRadius: 'var(--r-pill)',
              background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(242, 198, 140, 0.28)',
              fontSize: 11, letterSpacing: '0.16em', textTransform: 'uppercase', color: '#f4d9b5',
              marginBottom: 18,
            }}
          >
            <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#f4d9b5' }} />
            Day 1 · {prettyDate(todayISO())}
          </motion.div>

          {/* Animated Horizon & Sunrise SVG Emblem */}
          <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 14 }}>
            <svg width="160" height="92" viewBox="0 0 160 92" fill="none">
              <defs>
                <radialGradient id="lr-sun-grad" cx="50%" cy="35%" r="65%">
                  <stop offset="0%" stopColor="#fff1da" />
                  <stop offset="65%" stopColor="#f0b56d" />
                  <stop offset="100%" stopColor="rgba(240,181,109,0.18)" />
                </radialGradient>
                <clipPath id="lr-horizon-clip">
                  <rect x="0" y="0" width="160" height="68" />
                </clipPath>
              </defs>

              {/* Soft rays */}
              {[-55, -28, 0, 28, 55].map((deg, idx) => (
                <motion.line
                  key={deg}
                  x1="80"
                  y1="66"
                  x2={80 + Math.sin((deg * Math.PI) / 180) * 52}
                  y2={66 - Math.cos((deg * Math.PI) / 180) * 52}
                  stroke="rgba(244,217,181,0.34)"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  initial={{ pathLength: 0, opacity: 0 }}
                  animate={{ pathLength: 1, opacity: 0.7 }}
                  transition={{ duration: reduced ? 0.01 : 0.9, delay: reduced ? 0 : 1.0 + idx * 0.06 }}
                />
              ))}

              {/* Rising sun clipped above horizon */}
              <g clipPath="url(#lr-horizon-clip)">
                <motion.circle
                  cx="80"
                  cy="68"
                  r="26"
                  fill="url(#lr-sun-grad)"
                  initial={{ cy: 96, opacity: 0 }}
                  animate={{ cy: 62, opacity: 1 }}
                  transition={{ duration: reduced ? 0.01 : 1.4, delay: reduced ? 0 : 0.65, ease: [0.22, 1, 0.36, 1] }}
                />
              </g>

              {/* Horizon curves */}
              <motion.path
                d="M14 68 H146"
                stroke="#f4d9b5"
                strokeWidth="2"
                strokeLinecap="round"
                initial={{ pathLength: 0 }}
                animate={{ pathLength: 1 }}
                transition={{ duration: reduced ? 0.01 : 0.95, delay: reduced ? 0 : 0.45, ease: [0.22, 1, 0.36, 1] }}
              />
              <motion.path
                d="M38 77 H122"
                stroke="rgba(244,217,181,0.4)"
                strokeWidth="1.5"
                strokeLinecap="round"
                initial={{ pathLength: 0 }}
                animate={{ pathLength: 1 }}
                transition={{ duration: reduced ? 0.01 : 0.85, delay: reduced ? 0 : 0.75, ease: 'easeOut' }}
              />
              <motion.path
                d="M58 84 H102"
                stroke="rgba(244,217,181,0.22)"
                strokeWidth="1.2"
                strokeLinecap="round"
                initial={{ pathLength: 0 }}
                animate={{ pathLength: 1 }}
                transition={{ duration: reduced ? 0.01 : 0.8, delay: reduced ? 0 : 0.9, ease: 'easeOut' }}
              />
            </svg>
          </div>

          <h1 className="voice" style={{ fontSize: 36, fontWeight: 400, letterSpacing: '-0.02em', lineHeight: 1.18, display: 'flex', justifyContent: 'center', flexWrap: 'wrap', gap: '0 10px' }}>
            {['Welcome', 'to', 'LifeReimagined'].map((word, idx) => (
              <motion.span
                key={word}
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: reduced ? 0.01 : 0.65, delay: reduced ? 0 : 1.05 + idx * 0.12, ease: [0.22, 1, 0.36, 1] }}
              >
                {word}
              </motion.span>
            ))}
          </h1>

          <motion.p
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 0.78, y: 0 }}
            transition={{ duration: reduced ? 0.01 : 0.7, delay: reduced ? 0 : 1.5 }}
            style={{ fontSize: 14.5, marginTop: 12, lineHeight: 1.6 }}
          >
            Less noise. More life.<br />
            No fake numbers, no guessing — just where you actually are today.
          </motion.p>

          <motion.div
            initial={false}
            animate={{ opacity: introReady ? 1 : 0, y: introReady ? 0 : 14 }}
            transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
            style={{ marginTop: 34, pointerEvents: introReady ? 'auto' : 'none', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 14 }}
          >
            <Shimmer style={{ borderRadius: 'var(--r-pill)', boxShadow: '0 12px 34px rgba(240,181,109,0.28)' }}>
              <button
                type="button"
                onClick={() => goTo(1)}
                className="press"
                style={{
                  background: 'linear-gradient(135deg, #f4d9b5 0%, #e5b378 100%)',
                  color: '#192030', borderRadius: 'var(--r-pill)',
                  padding: '13px 34px', fontSize: 15, fontWeight: 500,
                  display: 'inline-flex', alignItems: 'center', gap: 8,
                }}
              >
                Begin setup <Icon name="ChevronRight" size={16} />
              </button>
            </Shimmer>
            <button
              type="button"
              onClick={() => setRestoreOpen(true)}
              style={{ fontSize: 12.5, color: 'rgba(255,255,255,0.72)', textDecoration: 'underline', textUnderlineOffset: 3 }}
            >
              Restoring a backup or syncing from PC?
            </button>
          </motion.div>

          {!introReady && (
            <p style={{ fontSize: 11, color: 'rgba(255,255,255,0.38)', marginTop: 18 }}>Tap anywhere to skip</p>
          )}
        </div>

        <Sheet open={restoreOpen} onClose={() => setRestoreOpen(false)} title="Restore your data">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div>
              <p style={{ fontSize: 13.5, fontWeight: 500, marginBottom: 6 }}>Import a backup file (.json)</p>
              <Button onClick={() => fileRef.current?.click()} style={{ width: '100%', justifyContent: 'center' }}>
                <Icon name="Upload" size={15} /> Choose backup file
              </Button>
              <input ref={fileRef} type="file" accept="application/json" onChange={handleImportFile} style={{ display: 'none' }} />
            </div>
            <div style={{ height: 1, background: 'var(--line)' }} />
            <div>
              <p style={{ fontSize: 13.5, fontWeight: 500, marginBottom: 8 }}>Or pull from PC over Wi-Fi</p>
              <Button
                onClick={() => { hapticTap(); setQrOpen(true); }}
                style={{ width: '100%', justifyContent: 'center', marginBottom: 12, minHeight: compactScreen ? 44 : undefined }}
              >
                <Icon name="Compass" size={15} /> Scan QR from PC
              </Button>
              <Field label="PC sync address">
                <TextInput placeholder="http://192.168.1.10:54321" value={syncUrl} onChange={(e) => setSyncUrl(e.target.value)} enterKeyHint="next" />
              </Field>
              <Field label="6-digit PIN">
                <TextInput placeholder="123456" inputMode="numeric" value={syncPin} onChange={(e) => setSyncPin(e.target.value)} enterKeyHint="done" />
              </Field>
              <Button variant="ghost" disabled={syncBusy} onClick={() => { void handlePullSync(); }} style={{ width: '100%', justifyContent: 'center', minHeight: compactScreen ? 44 : undefined }}>
                <Icon name="Wifi" size={15} /> Pull from PC
              </Button>
            </div>
          </div>
        </Sheet>
        <QrScannerSheet
          open={qrOpen}
          onClose={() => setQrOpen(false)}
          onScanned={({ url, pin }) => {
            setSyncUrl(url);
            setSyncPin(pin);
            void handlePullSync(url, pin);
          }}
        />
      </motion.div>
      ) : (
      /* ==================== Steps 1–10: Luminous Glass Setup Stage ==================== */
      <motion.div
        key="onboarding-stage"
        initial={{ opacity: 0, filter: 'blur(6px)' }}
        animate={{ opacity: 1, filter: 'blur(0px)', transition: { duration: 0.48, ease: easeSilk } }}
        exit={{ opacity: 0, filter: 'blur(4px)', transition: { duration: 0.3, ease: easeSilk } }}
        style={{
          position: 'fixed', inset: 0, zIndex: 100,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          padding: compactScreen ? 0 : 16,
        }}
      >
        <div className="app-canvas" />
        <Celebration trigger={celebrate} />

        <motion.div
          initial={{ opacity: 0, y: 18, scale: 0.985 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={springGentle}
          className={compactScreen ? undefined : 'card'}
          style={compactScreen
            ? {
                width: '100%', maxWidth: 'none', height: '100dvh',
                display: 'flex', flexDirection: 'column',
                padding: 'calc(20px + env(safe-area-inset-top)) 18px calc(14px + env(safe-area-inset-bottom))',
                position: 'relative', borderRadius: 0, border: 'none',
                background: 'transparent', boxShadow: 'none', backdropFilter: 'none',
                overflow: 'hidden',
              }
            : {
                width: '100%', maxWidth: 560, height: 'min(650px, 90vh)',
                display: 'flex', flexDirection: 'column',
                padding: '24px 26px 22px', position: 'relative', borderRadius: 'var(--r-lg)',
                overflow: 'hidden',
              }}
        >
        {/* Soft colored aura at top of glass stage */}
        <div
          aria-hidden
          style={{
            position: 'absolute', top: -80, left: '50%', transform: 'translateX(-50%)',
            width: 360, height: 150, borderRadius: '50%',
            background: `radial-gradient(circle, ${meta.soft}, transparent 72%)`,
            pointerEvents: 'none',
          }}
        />

        {/* Continuous progress rail + clickable completed dots */}
        <div style={{ position: 'relative', marginBottom: 18, flexShrink: 0 }}>
          <div style={{ height: 4, borderRadius: 99, background: 'var(--surface-tint-strong)', overflow: 'hidden', marginBottom: 10 }}>
            <motion.div
              animate={{ width: `${progressPct}%` }}
              transition={springSoft}
              style={{ height: '100%', borderRadius: 99, background: 'linear-gradient(90deg, var(--accent), var(--sand))' }}
            />
          </div>
          <div style={{ display: 'flex', gap: 5, justifyContent: 'center' }}>
            {Array.from({ length: 10 }).map((_, i) => {
              const idx = i + 1;
              const active = draft.step === idx;
              const done = draft.step > idx;
              return (
                <Tip key={idx} label={`${idx}. ${CHAPTER_META[idx].title}`}>
                  <button
                    type="button"
                    onClick={() => { if (done || active) goTo(idx); }}
                    aria-label={`${idx}. ${CHAPTER_META[idx].title}`}
                    style={{ padding: 2, cursor: done ? 'pointer' : 'default' }}
                  >
                    <motion.span
                      animate={{
                        width: active ? 20 : 6,
                        background: active ? 'var(--accent)' : done ? 'var(--sand)' : 'var(--surface-tint-strong)',
                      }}
                      transition={springSoft}
                      style={{ height: 6, borderRadius: 99, display: 'block' }}
                    />
                  </button>
                </Tip>
              );
            })}
          </div>
        </div>

        {/* Animated Chapter Icon Medallion & Heading */}
        <div style={{ position: 'relative', textAlign: 'center', marginBottom: 18, flexShrink: 0 }}>
          <AnimatePresence mode="wait">
            <motion.div
              key={`head-${draft.step}`}
              initial={{ opacity: 0, y: 12, filter: 'blur(3px)' }}
              animate={{ opacity: 1, y: 0, filter: 'blur(0px)', transition: { duration: 0.38, ease: easeSilk } }}
              exit={{ opacity: 0, y: -8, filter: 'blur(2px)', transition: { duration: 0.18, ease: [0.4, 0, 1, 1] } }}
            >
              <div
                style={{
                  width: 48, height: 48, borderRadius: 16, margin: '0 auto 12px',
                  background: meta.soft, border: '1px solid var(--line)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  boxShadow: 'var(--shadow-card)',
                }}
              >
                <Icon name={meta.icon} size={22} style={{ color: meta.tone }} />
              </div>
              <p className="eyebrow">{meta.eyebrow}</p>
              <h2 className="voice" style={{ fontSize: 24, fontWeight: 400, letterSpacing: '-0.02em', marginTop: 4 }}>{meta.title}</h2>
              <p style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 4, lineHeight: 1.5 }}>{meta.subtitle}</p>
            </motion.div>
          </AnimatePresence>
        </div>

        <div
          ref={bodyRef}
          className="scroll-y"
          onTouchStart={(e) => {
            const target = e.target as HTMLElement | null;
            const ignore = Boolean(target?.closest('input, textarea, button, [role="slider"]'));
            const t = e.touches[0];
            touchStartRef.current = t ? { x: t.clientX, y: t.clientY, ignore } : null;
          }}
          onTouchEnd={(e) => {
            const start = touchStartRef.current;
            touchStartRef.current = null;
            if (!start || start.ignore) return;
            const t = e.changedTouches[0];
            if (!t) return;
            const dx = t.clientX - start.x;
            const dy = t.clientY - start.y;
            if (Math.abs(dx) > 64 && Math.abs(dx) > Math.abs(dy) * 1.5) {
              if (dx > 0) {
                goStep(-1);
              } else if (draft.step < 10) {
                goStep(1);
              }
            }
          }}
          onFocusCapture={(e) => {
            if (!compactScreen) return;
            const el = e.target as HTMLElement | null;
            if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA')) {
              window.setTimeout(() => {
                el.scrollIntoView({ behavior: 'smooth', block: 'center' });
              }, 260);
            }
          }}
          style={{ flex: 1, minHeight: 0, overflowX: 'hidden', paddingRight: 4, paddingBottom: 6 }}
        >
        <AnimatePresence mode="wait">
          <motion.div
            key={draft.step}
            variants={slideVariants}
            initial="enter"
            animate="center"
            exit="exit"
            style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
          >
            {/* 1. Look & Feel + Live Mini-App Preview + 4 Live Color Palettes */}
            {draft.step === 1 && (() => {
              const compact = data.settings.layoutDensity === 'compact';
              const activePalette = PALETTES.find((p) => p.id === data.settings.accentPalette) ?? PALETTES[0];
              const themeLabel = data.settings.theme === 'system' ? 'System' : data.settings.theme === 'light' ? 'Light' : 'Dark';
              const densityLabel = compact ? 'Compact' : 'Comfortable';
              return (
              <>
                <div
                  style={{
                    background: 'var(--surface-tint)',
                    border: '1px solid var(--line)',
                    borderRadius: 'var(--r-md)',
                    padding: compact ? 8 : 11,
                    height: 112,
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'center',
                    transition: 'padding 180ms ease',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: compact ? 6 : 8, fontSize: 10.5, color: 'var(--text-muted)' }}>
                    <span style={{ fontWeight: 500, color: 'var(--text-secondary)' }}>{activePalette.label}</span>
                    <span>{themeLabel} · {densityLabel}</span>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: compact ? 6 : 10 }}>
                    <div
                      className="card"
                      style={{
                        borderRadius: 'var(--r-sm)',
                        padding: compact ? 8 : 11,
                        display: 'flex',
                        alignItems: 'center',
                        gap: compact ? 8 : 10,
                      }}
                    >
                      <Ring value={0.75} size={34} stroke={4}>
                        <span className="num" style={{ fontSize: 10, fontWeight: 600 }}>3/4</span>
                      </Ring>
                      <div style={{ minWidth: 0 }}>
                        <p style={{ fontSize: 11.5, fontWeight: 500, lineHeight: 1.2 }}>Today</p>
                        <p style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 1 }}>Habits</p>
                      </div>
                    </div>
                    <div
                      style={{
                        borderRadius: 'var(--r-sm)',
                        padding: compact ? 8 : 11,
                        background: 'var(--hero-grad)',
                        color: '#fff',
                        position: 'relative',
                        overflow: 'hidden',
                        display: 'flex',
                        flexDirection: 'column',
                        justifyContent: 'center',
                      }}
                    >
                      <div
                        aria-hidden
                        style={{
                          position: 'absolute', top: -18, right: -16, width: 58, height: 58, borderRadius: '50%',
                          background: 'radial-gradient(circle, var(--hero-glow), transparent 70%)',
                          opacity: 0.6, pointerEvents: 'none',
                        }}
                      />
                      <p style={{ fontSize: 9.5, color: 'var(--text-on-dark-secondary)', letterSpacing: '0.06em', textTransform: 'uppercase', position: 'relative' }}>Safe to spend</p>
                      <p className="num voice" style={{ fontSize: 15, fontWeight: 500, color: '#fff', marginTop: 2, position: 'relative' }}>42 / day</p>
                    </div>
                  </div>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                  <span style={{ fontSize: 13.5, color: 'var(--text-secondary)' }}>Theme</span>
                  <Segmented
                    value={data.settings.theme}
                    onChange={(v) => { hapticTick(); update((d) => { d.settings.theme = v; }); }}
                    options={[
                      { value: 'system', label: 'System' },
                      { value: 'light', label: 'Light' },
                      { value: 'dark', label: 'Dark' },
                    ]}
                  />
                </div>

                <div>
                  <p className="eyebrow" style={{ marginBottom: 8 }}>Color palette</p>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 9 }}>
                    {PALETTES.map((p) => {
                      const active = data.settings.accentPalette === p.id;
                      return (
                        <SpotlightCard key={p.id} style={{ borderRadius: 'var(--r-md)', minWidth: 0 }}>
                          <motion.button
                            type="button"
                            whileHover={{ y: -2 }}
                            whileTap={{ scale: 0.98 }}
                            transition={springSoft}
                            onClick={() => { hapticTick(); update((d) => { d.settings.accentPalette = p.id; }); }}
                            style={{
                              width: '100%',
                              display: 'flex', alignItems: 'center', gap: compactScreen ? 8 : 11, textAlign: 'left',
                              padding: compactScreen ? '10px 10px' : '11px 12px', borderRadius: 'var(--r-md)',
                              overflow: 'hidden',
                              background: active ? 'var(--surface-glass-strong)' : 'var(--surface-tint)',
                              border: active ? `1.5px solid ${p.accent}` : '1.5px solid transparent',
                              boxShadow: active ? 'var(--shadow-card)' : 'none',
                            }}
                          >
                            <span style={{ display: 'flex', flexShrink: 0, position: 'relative', width: 32, height: 22 }}>
                              <span style={{ width: 22, height: 22, borderRadius: '50%', background: p.accent, border: '2px solid var(--surface-solid)' }} />
                              <span style={{ width: 18, height: 18, borderRadius: '50%', background: p.secondary, border: '2px solid var(--surface-solid)', position: 'absolute', left: 13, top: 2 }} />
                            </span>
                            <span style={{ flex: 1, minWidth: 0 }}>
                              <span style={{ display: 'block', fontSize: 13, fontWeight: 500 }}>{p.label}</span>
                              <span style={{ display: 'block', fontSize: 10.5, color: 'var(--text-muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{p.mood}</span>
                            </span>
                          </motion.button>
                        </SpotlightCard>
                      );
                    })}
                  </div>
                </div>

                <div style={{ height: 1, background: 'var(--line)' }} />
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
                  <div>
                    <p style={{ fontSize: 13.5, color: 'var(--text-secondary)' }}>Immersive time-of-day tint</p>
                    <p style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>Warm dawn, clear midday, cool night.</p>
                  </div>
                  <Toggle
                    checked={data.settings.immersiveMode}
                    onChange={(v) => update((d) => { d.settings.immersiveMode = v; })}
                    label="Immersive mode"
                  />
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                  <span style={{ fontSize: 13.5, color: 'var(--text-secondary)' }}>Card density</span>
                  <Segmented
                    value={data.settings.layoutDensity}
                    onChange={(v) => { hapticTick(); update((d) => { d.settings.layoutDensity = v; }); }}
                    options={[
                      { value: 'comfortable', label: 'Comfortable' },
                      { value: 'compact', label: 'Compact' },
                    ]}
                  />
                </div>
              </>
              );
            })()}

            {/* 2. You & Environment */}
            {draft.step === 2 && (
              <>
                <div style={{ display: 'grid', gridTemplateColumns: compactScreen ? '1fr' : '2fr 1fr', gap: 10 }}>
                  <Field label="Your name">
                    <TextInput placeholder="e.g. Andrei" value={draft.name} onChange={(e) => set('name', e.target.value)} autoFocus={!compactScreen} enterKeyHint="next" />
                  </Field>
                  <Field label="Currency">
                    <GlassSelect
                      value={draft.currency}
                      onChange={(v) => { hapticTick(); set('currency', v); }}
                      ariaLabel="Currency"
                      options={['EUR', 'RON', 'USD', 'GBP', 'CAD', 'AUD'].map((c) => ({ value: c, label: c }))}
                    />
                  </Field>
                </div>
                <div style={{ background: 'var(--surface-tint)', borderRadius: 'var(--r-md)', padding: 14, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
                  <div>
                    <p style={{ fontSize: 13.5, fontWeight: 500 }}>Location (optional)</p>
                    <p style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>Powers exact Golden Hour &amp; GPS walks.</p>
                  </div>
                  {draft.locationSet ? <Chip tone="good">Saved</Chip> : <Button variant="ghost" onClick={requestLocation}>Allow</Button>}
                </div>
                <div style={{ background: 'var(--surface-tint)', borderRadius: 'var(--r-md)', padding: 14, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
                  <div>
                    <p style={{ fontSize: 13.5, fontWeight: 500 }}>Gentle notifications (optional)</p>
                    <p style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>Only 3 pings: afternoon outside, sunset, Sunday review.</p>
                  </div>
                  {draft.notificationsSet ? <Chip tone="good">Enabled</Chip> : <Button variant="ghost" onClick={() => { void askNotifications(); }}>Allow</Button>}
                </div>
                {mobileWatch && (
                  <p style={{ fontSize: 11.5, color: 'var(--text-muted)', lineHeight: 1.45, padding: '0 4px' }}>
                    Android tip: to keep reminders right on time, set LifeReimagined to Unrestricted in App Info → Battery.
                  </p>
                )}
              </>
            )}

            {/* 3. Day 0 Honesty Check */}
            {draft.step === 3 && (
              <>
                <div style={{ background: 'var(--surface-tint)', borderRadius: 'var(--r-md)', padding: 12 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                    <span style={{ fontSize: 13, fontWeight: 500 }}>Avg screen hours / day</span>
                    {draft.screenHours === null ? (
                      <button type="button" onClick={() => set('screenHours', 7)} style={{ fontSize: 12, color: 'var(--accent)', fontWeight: 500 }}>Set</button>
                    ) : (
                      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                        <span className="num" style={{ fontSize: 14, fontWeight: 500 }}>{draft.screenHours.toFixed(1)}h</span>
                        <button type="button" onClick={() => set('screenHours', null)} style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>Blank</button>
                      </div>
                    )}
                  </div>
                  {draft.screenHours !== null && (
                    <GlassSlider
                      min={1}
                      max={14}
                      step={0.5}
                      value={draft.screenHours}
                      onChange={(v) => { if (v !== draft.screenHours) hapticTick(); set('screenHours', v); }}
                      ariaLabel="Average screen hours per day"
                    />
                  )}
                </div>

                <div style={{ background: 'var(--surface-tint)', borderRadius: 'var(--r-md)', padding: 12 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                    <span style={{ fontSize: 13, fontWeight: 500 }}>Current time outside / day</span>
                    {draft.outdoorNow !== null && (
                      <button type="button" onClick={() => set('outdoorNow', null)} style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>Blank</button>
                    )}
                  </div>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {[0, 10, 20, 30, 45, 60].map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => { hapticTap(); set('outdoorNow', draft.outdoorNow === m ? null : m); }}
                        className="press"
                        style={{
                          padding: '5px 11px', borderRadius: 'var(--r-pill)', fontSize: 12, fontWeight: 500,
                          background: draft.outdoorNow === m ? 'var(--accent)' : 'var(--surface-solid)',
                          color: draft.outdoorNow === m ? 'var(--accent-contrast)' : 'var(--text-secondary)',
                        }}
                      >
                        {m}m
                      </button>
                    ))}
                  </div>
                </div>

                <div style={{ background: 'var(--surface-tint)', borderRadius: 'var(--r-md)', padding: 12 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                    <span style={{ fontSize: 13, fontWeight: 500 }}>Current average sleep</span>
                    {draft.sleepNow === null ? (
                      <button type="button" onClick={() => set('sleepNow', 7)} style={{ fontSize: 12, color: 'var(--accent)', fontWeight: 500 }}>Set</button>
                    ) : (
                      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                        <span className="num" style={{ fontSize: 14, fontWeight: 500 }}>{draft.sleepNow.toFixed(1)}h</span>
                        <button type="button" onClick={() => set('sleepNow', null)} style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>Blank</button>
                      </div>
                    )}
                  </div>
                  {draft.sleepNow !== null && (
                    <GlassSlider
                      min={4}
                      max={11}
                      step={0.5}
                      value={draft.sleepNow}
                      onChange={(v) => { if (v !== draft.sleepNow) hapticTick(); set('sleepNow', v); }}
                      ariaLabel="Current average sleep hours"
                    />
                  )}
                </div>

                {(draft.screenHours !== null || draft.outdoorNow !== null || draft.sleepNow !== null) && (() => {
                  const sleepH = draft.sleepNow ?? 0;
                  const screenH = draft.screenHours ?? 0;
                  const outH = (draft.outdoorNow ?? 0) / 60;
                  const used = sleepH + screenH + outH;
                  const denom = Math.max(24, used);
                  const otherH = Math.max(0, 24 - used);
                  const fullDaysYear = draft.screenHours !== null && draft.screenHours > 0
                    ? Math.round((draft.screenHours * 365) / 24)
                    : 0;
                  return (
                    <motion.div
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.35, ease: easeSilk }}
                      style={{
                        background: 'var(--surface-tint)',
                        border: '1px solid var(--line)',
                        borderRadius: 'var(--r-md)',
                        padding: 12,
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 8, gap: 8 }}>
                        <span className="eyebrow">Your 24-hour day</span>
                        {used > 24 && (
                          <span style={{ fontSize: 10.5, color: 'var(--warn)', fontWeight: 500 }}>Overlaps 24h</span>
                        )}
                      </div>
                      <div style={{ height: 10, borderRadius: 99, background: 'var(--surface-tint-strong)', display: 'flex', overflow: 'hidden' }}>
                        {sleepH > 0 && (
                          <motion.div
                            animate={{ width: `${(sleepH / denom) * 100}%` }}
                            transition={springSoft}
                            style={{ height: '100%', background: 'var(--accent)' }}
                          />
                        )}
                        {screenH > 0 && (
                          <motion.div
                            animate={{ width: `${(screenH / denom) * 100}%` }}
                            transition={springSoft}
                            style={{ height: '100%', background: 'var(--bad)' }}
                          />
                        )}
                        {outH > 0 && (
                          <motion.div
                            animate={{ width: `${(outH / denom) * 100}%` }}
                            transition={springSoft}
                            style={{ height: '100%', background: 'var(--good)' }}
                          />
                        )}
                        {otherH > 0 && (
                          <motion.div
                            animate={{ width: `${(otherH / denom) * 100}%` }}
                            transition={springSoft}
                            style={{ height: '100%', background: 'var(--surface-tint-strong)' }}
                          />
                        )}
                      </div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 8, fontSize: 11, color: 'var(--text-muted)' }}>
                        {sleepH > 0 && <span>● <span style={{ color: 'var(--accent)' }}>Sleep</span> {sleepH.toFixed(1)}h</span>}
                        {screenH > 0 && <span>● <span style={{ color: 'var(--bad)' }}>Screens</span> {screenH.toFixed(1)}h</span>}
                        {draft.outdoorNow !== null && <span>● <span style={{ color: 'var(--good)' }}>Outside</span> {draft.outdoorNow}m</span>}
                        {otherH > 0 && <span>● Other {otherH.toFixed(1)}h</span>}
                      </div>
                      {fullDaysYear > 0 && (
                        <p style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 7, lineHeight: 1.4 }}>
                          At {draft.screenHours!.toFixed(1)}h/day on screens, that&apos;s <strong style={{ color: 'var(--text)' }}>{fullDaysYear} full days a year</strong>.
                        </p>
                      )}
                    </motion.div>
                  );
                })()}

                <Field label="One honest line: Why I'm starting this (optional)">
                  <TextArea placeholder="e.g. Tired of losing evenings to my PC. Want my time and health back." value={draft.why} onChange={(e) => set('why', e.target.value)} />
                </Field>
              </>
            )}

            {/* 4. Money 1/3 */}
            {draft.step === 4 && (
              <>
                <div style={{ display: 'grid', gridTemplateColumns: compactScreen ? '1fr' : '2fr 1fr', gap: 10 }}>
                  <Field label={`Monthly take-home income (${draft.currency})`}>
                    <DecInput placeholder="Leave blank if unsure" value={draft.income} onChange={(v) => set('income', v)} enterKeyHint="next" />
                  </Field>
                  <Field label="Payday (1–28)">
                    <DecInput integer placeholder="e.g. 12" value={draft.payday} onChange={(v) => set('payday', v)} enterKeyHint="next" />
                  </Field>
                </div>
                <Field label={`What is 1 hour of your time worth? (${draft.currency})`}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <div style={{ flex: 1 }}>
                      <DecInput placeholder="Optional" value={draft.hourlyValue} onChange={(v) => set('hourlyValue', v)} />
                    </div>
                    <Tip label="Every expense shows how many hours of your life it costs — makes impulse buys feel real.">
                      <span style={{ width: 28, height: 28, borderRadius: '50%', background: 'var(--surface-tint)', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, cursor: 'help', flexShrink: 0 }}>?</span>
                    </Tip>
                  </div>
                  {suggestedHourly && draft.hourlyValue !== suggestedHourly && (
                    <button
                      type="button"
                      onClick={() => set('hourlyValue', suggestedHourly)}
                      className="press"
                      style={{ fontSize: 11.5, color: 'var(--accent)', fontWeight: 500, marginTop: 6 }}
                    >
                      Use {suggestedHourly} {draft.currency}/h (income ÷ 160h)
                    </button>
                  )}
                </Field>
                <p style={{ fontSize: 12, color: 'var(--text-muted)', textAlign: 'center' }}>
                  You can skip any money step and fill it in later in Money / Settings.
                </p>
              </>
            )}

            {/* 5. Money 2/3 */}
            {draft.step === 5 && (
              <>
                <Field label={`Current cash & bank balance (${draft.currency}, optional)`}>
                  <DecInput placeholder="Leave blank for now" value={draft.cashOnHand} onChange={(v) => set('cashOnHand', v)} />
                </Field>
                <div style={{ background: 'var(--surface-tint)', borderRadius: 'var(--r-md)', padding: 12 }}>
                  <p style={{ fontSize: 13, fontWeight: 500, marginBottom: 8 }}>Debts to track quietly (leave empty if debt-free)</p>
                  <div style={{ display: 'flex', gap: 6, marginBottom: 8 }}>
                    <TextInput placeholder="Name (e.g. Credit card)" value={debtName} onChange={(e) => setDebtName(e.target.value)} style={{ flex: 2 }} />
                    <DecInput placeholder={draft.currency} value={debtAmt} onChange={setDebtAmt} />
                    <Button variant="ghost" onClick={addDebt}><Icon name="Plus" size={14} /></Button>
                  </div>
                  {draft.debts.length === 0 ? (
                    <p style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>No debts added — debt-free or skipping for now.</p>
                  ) : (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                      {draft.debts.map((x) => (
                        <Chip key={x.id}>
                          {x.name} · {x.total} {draft.currency}{' '}
                          <button type="button" onClick={() => set('debts', draft.debts.filter((y) => y.id !== x.id))} aria-label={`Remove ${x.name}`}>×</button>
                        </Chip>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}

            {/* 6. Money 3/3 + Live Recharts Split Bar */}
            {draft.step === 6 && (
              <>
                {(incomeCents > 0 || committedCents > 0 || budgetsCents > 0) && (
                  <div style={{ background: 'var(--hero-grad)', color: '#fff', borderRadius: 'var(--r-md)', padding: '12px 14px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 6 }}>
                      <Tip label="Monthly income minus your fixed recurring bills and subscriptions.">
                        <span style={{ fontSize: 12, color: 'var(--text-on-dark-secondary)', cursor: 'help' }}>
                          {money(incomeCents, draft.currency)} income − {money(committedCents, draft.currency)} fixed
                        </span>
                      </Tip>
                      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
                        <span className="num voice" style={{ fontSize: 19, fontWeight: 500, color: freeToSpendCents < 0 ? '#f0a89d' : 'var(--hero-glow)' }}>
                          <AnimatedNumber value={freeToSpendCents / 100} currency={draft.currency} /> free
                        </span>
                        {incomeCents > 0 && (
                          <span className="num" style={{ fontSize: 11.5, color: 'var(--text-on-dark-secondary)' }}>
                            ≈ {money(Math.round(freeToSpendCents / 30), draft.currency)} / day
                          </span>
                        )}
                      </div>
                    </div>
                    <MoneySplitBar
                      incomeCents={incomeCents}
                      fixedBillsCents={committedCents}
                      budgetsCents={budgetsCents}
                      currency={draft.currency}
                    />
                  </div>
                )}

                <div style={{ background: 'var(--surface-tint)', borderRadius: 'var(--r-md)', padding: 12 }}>
                  <p style={{ fontSize: 13, fontWeight: 500, marginBottom: 6 }}>Fixed monthly bills</p>
                  <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', marginBottom: 8 }}>
                    {BILL_PRESETS.map((p) => (
                      <button key={p} type="button" onClick={() => addBill(p)} className="press" style={{ fontSize: 11, padding: '3px 9px', borderRadius: 'var(--r-pill)', background: 'var(--surface-solid)', color: 'var(--text-secondary)' }}>
                        + {p}
                      </button>
                    ))}
                  </div>
                  <div style={{ display: 'flex', gap: 6, marginBottom: 8, flexWrap: compactScreen ? 'wrap' : 'nowrap' }}>
                    <TextInput
                      placeholder="Bill name"
                      value={billName}
                      onChange={(e) => setBillName(e.target.value)}
                      enterKeyHint="next"
                      style={{ flex: compactScreen ? '1 1 100%' : 2, minWidth: 0 }}
                    />
                    <div style={{ flex: compactScreen ? '1 1 0' : undefined, width: compactScreen ? undefined : 84, flexShrink: 0 }}>
                      <DecInput placeholder={draft.currency} value={billAmt} onChange={setBillAmt} enterKeyHint="next" />
                    </div>
                    <div style={{ width: compactScreen ? 76 : 62, flexShrink: 0 }}>
                      <DecInput integer placeholder="Day" value={billDay} onChange={setBillDay} enterKeyHint="done" />
                    </div>
                    <Button variant="ghost" onClick={() => { hapticTap(); addBill(); }} style={{ padding: '9px 12px', minHeight: compactScreen ? 44 : undefined, flexShrink: 0 }}><Icon name="Plus" size={14} /></Button>
                  </div>
                  {draft.bills.length > 0 && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                      {draft.bills.map((b) => (
                        <Chip key={b.id}>
                          {b.name} · {b.amount} {draft.currency}{b.day ? ` · day ${b.day}` : ''}{' '}
                          <button type="button" onClick={() => set('bills', draft.bills.filter((y) => y.id !== b.id))} aria-label={`Remove ${b.name}`}>×</button>
                        </Chip>
                      ))}
                    </div>
                  )}
                </div>

                <div style={{ background: 'var(--surface-tint)', borderRadius: 'var(--r-md)', padding: 12 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', flexWrap: 'wrap', gap: 6, marginBottom: 6 }}>
                    <p style={{ fontSize: 13, fontWeight: 500 }}>Recurring subscriptions (optional)</p>
                    {subsCents > 0 && (
                      <span className="num" style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                        {money(subsCents, draft.currency)}/mo
                        {hourlyNum !== null && hourlyNum > 0 && (
                          <span style={{ color: 'var(--sand)', marginLeft: 5 }}>
                            ≈ {(subsCents / 100 / hourlyNum).toFixed(1)}h of your life/mo
                          </span>
                        )}
                      </span>
                    )}
                  </div>
                  <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', marginBottom: 8 }}>
                    {SUB_PRESETS.map((p) => (
                      <button key={p} type="button" onClick={() => addSub(p)} className="press" style={{ fontSize: 11, padding: '3px 9px', borderRadius: 'var(--r-pill)', background: 'var(--surface-solid)', color: 'var(--text-secondary)' }}>
                        + {p}
                      </button>
                    ))}
                  </div>
                  <div style={{ display: 'flex', gap: 6, marginBottom: draft.subs.length ? 8 : 0, flexWrap: compactScreen ? 'wrap' : 'nowrap' }}>
                    <TextInput
                      placeholder="Service"
                      value={subName}
                      onChange={(e) => setSubName(e.target.value)}
                      enterKeyHint="next"
                      style={{ flex: compactScreen ? '1 1 100%' : 2, minWidth: 0 }}
                    />
                    <div style={{ flex: compactScreen ? '1 1 0' : undefined, width: compactScreen ? undefined : 92, flexShrink: 0 }}>
                      <DecInput placeholder={draft.currency} value={subAmt} onChange={setSubAmt} enterKeyHint="done" />
                    </div>
                    <Button variant="ghost" onClick={() => { hapticTap(); addSub(); }} style={{ padding: '9px 12px', minHeight: compactScreen ? 44 : undefined, flexShrink: 0 }}><Icon name="Plus" size={14} /></Button>
                  </div>
                  {draft.subs.length > 0 && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                      {draft.subs.map((s) => (
                        <Chip key={s.id} tone="warn">
                          {s.name} · {s.amount} {draft.currency}/mo{' '}
                          <button type="button" onClick={() => set('subs', draft.subs.filter((y) => y.id !== s.id))} aria-label={`Remove ${s.name}`}>×</button>
                        </Chip>
                      ))}
                    </div>
                  )}
                </div>

                <div style={{ background: 'var(--surface-tint)', borderRadius: 'var(--r-md)', padding: 12 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                    <p style={{ fontSize: 13, fontWeight: 500 }}>Flexible category budgets (optional)</p>
                    {budgetsCents > 0 && <span className="num" style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{money(budgetsCents, draft.currency)} allocated</span>}
                  </div>
                  <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', marginBottom: 8 }}>
                    {BUDGET_PRESETS.map((p) => (
                      <button key={p} type="button" onClick={() => addBudget(p)} className="press" style={{ fontSize: 11, padding: '3px 9px', borderRadius: 'var(--r-pill)', background: 'var(--surface-solid)', color: 'var(--text-secondary)' }}>
                        + {p}
                      </button>
                    ))}
                  </div>
                  <div style={{ display: 'flex', gap: 6, marginBottom: 8, flexWrap: compactScreen ? 'wrap' : 'nowrap' }}>
                    <TextInput
                      placeholder="Category"
                      value={budgetCat}
                      onChange={(e) => setBudgetCat(e.target.value)}
                      enterKeyHint="next"
                      style={{ flex: compactScreen ? '1 1 100%' : 2, minWidth: 0 }}
                    />
                    <div style={{ flex: compactScreen ? '1 1 0' : undefined, width: compactScreen ? undefined : 96, flexShrink: 0 }}>
                      <DecInput placeholder={draft.currency} value={budgetAmt} onChange={setBudgetAmt} enterKeyHint="done" />
                    </div>
                    <Button variant="ghost" onClick={() => { hapticTap(); addBudget(); }} style={{ padding: '9px 12px', minHeight: compactScreen ? 44 : undefined, flexShrink: 0 }}><Icon name="Plus" size={14} /></Button>
                  </div>
                  {draft.budgets.length > 0 && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                      {draft.budgets.map((b) => (
                        <Chip key={b.id} tone="accent">
                          {b.category} · {b.limit} {draft.currency}{' '}
                          <button type="button" onClick={() => set('budgets', draft.budgets.filter((y) => y.id !== b.id))} aria-label={`Remove ${b.category}`}>×</button>
                        </Chip>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}

            {/* 7. Body & Health Baseline */}
            {draft.step === 7 && (() => {
              const currW = parseDec(draft.currentWeight);
              const goalW = parseDec(draft.goalWeight);
              const hCm = parseDec(draft.heightCm);
              let deltaLine: string | null = null;
              if (currW !== null && currW > 0 && goalW !== null && goalW > 0) {
                const diff = goalW - currW;
                if (Math.abs(diff) < 0.1) {
                  deltaLine = 'At your goal weight';
                } else {
                  const weeks = Math.max(1, Math.round(Math.abs(diff) / 0.5));
                  deltaLine = `${diff > 0 ? '+' : ''}${diff.toFixed(1)} kg to goal · ~${weeks} wk at 0.5 kg/wk`;
                }
              }
              let bmiLine: string | null = null;
              let bmiHealthy = false;
              if (currW !== null && currW > 0 && hCm !== null && hCm >= 100 && hCm <= 250) {
                const bmi = currW / Math.pow(hCm / 100, 2);
                const cat = bmi < 18.5 ? 'Underweight' : bmi < 25 ? 'Healthy range' : bmi < 30 ? 'Overweight' : 'Obese';
                bmiHealthy = bmi >= 18.5 && bmi < 25;
                bmiLine = `BMI ${bmi.toFixed(1)} · ${cat}`;
              }
              return (
              <>
                <div style={{ display: 'grid', gridTemplateColumns: compactScreen ? '1fr 1fr' : 'repeat(3, 1fr)', gap: 10 }}>
                  <Field label="Current (kg)"><DecInput placeholder="Optional" value={draft.currentWeight} onChange={(v) => set('currentWeight', v)} enterKeyHint="next" /></Field>
                  <Field label="Goal (kg)"><DecInput placeholder="Optional" value={draft.goalWeight} onChange={(v) => set('goalWeight', v)} enterKeyHint="next" /></Field>
                  <div style={compactScreen ? { gridColumn: '1 / -1' } : undefined}>
                    <Field label="Height (cm)"><DecInput integer placeholder="Optional" value={draft.heightCm} onChange={(v) => set('heightCm', v)} enterKeyHint="done" /></Field>
                  </div>
                </div>
                {(deltaLine || bmiLine) && (
                  <motion.div
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.34, ease: easeSilk }}
                    style={{
                      background: bmiHealthy || deltaLine === 'At your goal weight' ? 'var(--good-soft)' : 'var(--surface-tint)',
                      border: '1px solid var(--line)',
                      borderRadius: 'var(--r-pill)',
                      padding: '8px 14px',
                      display: 'flex',
                      flexWrap: 'wrap',
                      justifyContent: 'center',
                      gap: '4px 12px',
                      fontSize: 12,
                      color: bmiHealthy || deltaLine === 'At your goal weight' ? 'var(--good)' : 'var(--text-secondary)',
                    }}
                  >
                    {deltaLine && <span className="num" style={{ fontWeight: 500 }}>{deltaLine}</span>}
                    {deltaLine && bmiLine && <span style={{ opacity: 0.5 }}>·</span>}
                    {bmiLine && <span className="num">{bmiLine}</span>}
                  </motion.div>
                )}
                <div>
                  <p className="eyebrow" style={{ marginBottom: 8 }}>Sleep target (hours)</p>
                  <div style={{ display: 'flex', gap: 6 }}>
                    {[7, 7.5, 8, 8.5, 9].map((h) => (
                      <button
                        key={h}
                        type="button"
                        onClick={() => set('sleepGoal', h)}
                        className="press"
                        style={{
                          flex: 1, padding: '9px 0', borderRadius: 12, fontSize: 13.5, fontWeight: 500,
                          background: draft.sleepGoal === h ? 'var(--accent)' : 'var(--surface-tint)',
                          color: draft.sleepGoal === h ? 'var(--accent-contrast)' : 'var(--text-secondary)',
                        }}
                      >
                        {h}h
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <p className="eyebrow" style={{ marginBottom: 8 }}>Daily water goal (glasses)</p>
                  <div style={{ display: 'flex', gap: 6 }}>
                    {[6, 8, 10, 12].map((g) => (
                      <button
                        key={g}
                        type="button"
                        onClick={() => set('waterGoal', g)}
                        className="press"
                        style={{
                          flex: 1, padding: '9px 0', borderRadius: 12, fontSize: 13.5, fontWeight: 500,
                          background: draft.waterGoal === g ? 'var(--accent)' : 'var(--surface-tint)',
                          color: draft.waterGoal === g ? 'var(--accent-contrast)' : 'var(--text-secondary)',
                        }}
                      >
                        {g}
                      </button>
                    ))}
                  </div>
                </div>
              </>
              );
            })()}

            {/* 8. Daily Rhythms & Guardrails */}
            {draft.step === 8 && (
              <>
                <div>
                  <p className="eyebrow" style={{ marginBottom: 8 }}>Daily outside goal</p>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                    {[15, 20, 30, 45, 60].map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => { set('outdoorGoal', m); set('outdoorCustom', ''); }}
                        className="press"
                        style={{
                          padding: '8px 14px', borderRadius: 12, fontSize: 13, fontWeight: 500,
                          background: !draft.outdoorCustom && draft.outdoorGoal === m ? 'var(--accent)' : 'var(--surface-tint)',
                          color: !draft.outdoorCustom && draft.outdoorGoal === m ? 'var(--accent-contrast)' : 'var(--text-secondary)',
                        }}
                      >
                        {m}m
                      </button>
                    ))}
                    <div style={{ width: 92 }}>
                      <DecInput integer placeholder="Custom" value={draft.outdoorCustom} onChange={(v) => set('outdoorCustom', v)} />
                    </div>
                  </div>
                </div>

                <div>
                  <p className="eyebrow" style={{ marginBottom: 8 }}>Digital sunset</p>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                    {['21:00', '22:00', '23:00', '00:00'].map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => set('sunset', t)}
                        className="press"
                        style={{
                          padding: '8px 14px', borderRadius: 'var(--r-pill)', fontSize: 13, fontWeight: 500,
                          background: draft.sunset === t ? 'var(--accent)' : 'var(--surface-tint)',
                          color: draft.sunset === t ? 'var(--accent-contrast)' : 'var(--text-secondary)',
                        }}
                      >
                        {t}
                      </button>
                    ))}
                    <TextInput type="time" value={draft.sunset} onChange={(e) => { if (parseHHMM(e.target.value) !== null) set('sunset', e.target.value); }} style={{ width: 112 }} />
                  </div>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: 13, color: 'var(--text-secondary)' }}>Evening wind-down guard</span>
                  <Toggle checked={draft.guardEnabled} onChange={(v) => set('guardEnabled', v)} label="Wind-down guard" />
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Tip label="After your sunset time, Money and Plans tuck away on Today until morning (you can always peek).">
                    <span style={{ fontSize: 13, color: 'var(--text-secondary)', cursor: 'help' }}>Evening soft curtain</span>
                  </Tip>
                  <Toggle checked={draft.softCurtainEnabled} onChange={(v) => set('softCurtainEnabled', v)} label="Soft curtain" />
                </div>

                <div style={{ background: 'var(--surface-tint)', borderRadius: 'var(--r-md)', padding: 12 }}>
                  <p style={{ fontSize: 13, fontWeight: 500, marginBottom: mobileWatch ? 4 : 6 }}>
                    {mobileWatch ? 'Distracting phone apps to pause for (optional)' : 'Distraction sites to watch (optional)'}
                  </p>
                  {mobileWatch && (
                    <p style={{ fontSize: 11.5, color: 'var(--text-muted)', marginBottom: 8, lineHeight: 1.45 }}>
                      Powers your in-app 5-second pause ritual. Android doesn&apos;t let apps block other apps without Accessibility access.
                    </p>
                  )}
                  <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', marginBottom: 8 }}>
                    {(mobileWatch ? MOBILE_APP_PRESETS : SITE_PRESETS).map((site) => {
                      const on = draft.watchedSites.includes(site);
                      return (
                        <button
                          key={site}
                          type="button"
                          onClick={() => toggleSite(site)}
                          className="press"
                          style={{
                            fontSize: 11.5, padding: compactScreen ? '7px 12px' : '4px 10px', borderRadius: 'var(--r-pill)',
                            background: on ? 'var(--accent)' : 'var(--surface-solid)',
                            color: on ? 'var(--accent-contrast)' : 'var(--text-secondary)',
                          }}
                        >
                          {site}
                        </button>
                      );
                    })}
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <TextInput
                      placeholder={mobileWatch ? 'Add app or site (e.g. Twitch)' : 'Add site (e.g. twitch.tv)'}
                      value={customSite}
                      onChange={(e) => setCustomSite(e.target.value)}
                      onKeyDown={(e) => { if (e.key === 'Enter') addCustomSite(); }}
                      enterKeyHint="done"
                      style={{ flex: 1 }}
                    />
                    <Button variant="ghost" onClick={addCustomSite} style={{ minHeight: compactScreen ? 44 : undefined }}><Icon name="Plus" size={14} /></Button>
                  </div>
                </div>
              </>
            )}

            {/* 9. Starter Habits & People */}
            {draft.step === 9 && (
              <>
                <div style={{ background: 'var(--surface-tint)', borderRadius: 'var(--r-md)', padding: 12 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                    <p style={{ fontSize: 13, fontWeight: 500 }}>Starter habits (optional)</p>
                    <Tip label="Tap the star on one habit to make it your Keystone — the single domino that makes every other habit easier.">
                      <span style={{ fontSize: 11, color: 'var(--sand)', cursor: 'help' }}>★ Keystone?</span>
                    </Tip>
                  </div>
                  <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', marginBottom: 8 }}>
                    {HABIT_PRESETS.map((p) => {
                      const on = draft.habits.some((h) => h.name.toLowerCase() === p.name.toLowerCase());
                      return (
                        <button
                          key={p.name}
                          type="button"
                          onClick={() => toggleHabitPreset(p)}
                          className="press"
                          style={{
                            fontSize: 12, padding: '5px 11px', borderRadius: 'var(--r-pill)',
                            background: on ? 'var(--accent)' : 'var(--surface-solid)',
                            color: on ? 'var(--accent-contrast)' : 'var(--text-secondary)',
                          }}
                        >
                          {p.name}
                        </button>
                      );
                    })}
                  </div>
                  <div style={{ display: 'flex', gap: 6, marginBottom: draft.habits.length ? 8 : 0 }}>
                    <TextInput placeholder="Or write your own habit" value={customHabit} onChange={(e) => setCustomHabit(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') addCustomHabit(); }} style={{ flex: 1 }} />
                    <Button variant="ghost" onClick={addCustomHabit}><Icon name="Plus" size={14} /></Button>
                  </div>
                  {draft.habits.length > 0 && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                      {draft.habits.map((h) => (
                        <Chip key={h.id} tone={h.keystone ? 'warn' : 'neutral'}>
                          <button type="button" onClick={() => starKeystone(h.id)} style={{ marginRight: 4, color: h.keystone ? 'var(--sand)' : 'var(--text-muted)' }}>
                            {h.keystone ? '★' : '☆'}
                          </button>
                          {h.name}
                        </Chip>
                      ))}
                    </div>
                  )}
                </div>

                <div style={{ background: 'var(--surface-tint)', borderRadius: 'var(--r-md)', padding: 12 }}>
                  <p style={{ fontSize: 13, fontWeight: 500, marginBottom: 6 }}>People you don't want to drift from (optional)</p>
                  <div style={{ display: 'flex', gap: 6, marginBottom: 8 }}>
                    <TextInput placeholder="Name" value={personName} onChange={(e) => setPersonName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') addPerson(); }} style={{ flex: 1 }} />
                    <GlassSelect
                      value={personCadence}
                      onChange={(v) => setPersonCadence(v as 'weekly' | 'monthly')}
                      ariaLabel="Contact cadence"
                      style={{ width: 112 }}
                      options={[
                        { value: 'weekly', label: 'Weekly' },
                        { value: 'monthly', label: 'Monthly' },
                      ]}
                    />
                    <Button variant="ghost" onClick={addPerson}><Icon name="Plus" size={14} /></Button>
                  </div>
                  {draft.people.length > 0 && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                      {draft.people.map((p) => (
                        <Chip key={p.id}>
                          {p.name} ({p.cadence}){' '}
                          <button type="button" onClick={() => set('people', draft.people.filter((y) => y.id !== p.id))}>×</button>
                        </Chip>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}

            {/* 10. Day 0 Summary */}
            {draft.step === 10 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {draft.why.trim() && (
                  <div style={{ background: 'var(--sand-soft)', borderRadius: 'var(--r-md)', padding: '12px 14px', fontStyle: 'italic', color: 'var(--sand)', fontSize: 13.5 }}>
                    “{draft.why.trim()}”
                  </div>
                )}
                {(incomeCents > 0 || committedCents > 0 || budgetsCents > 0) && (
                  <div style={{ background: 'var(--surface-tint)', borderRadius: 'var(--r-md)', padding: '10px 12px' }}>
                    <MoneySplitBar
                      incomeCents={incomeCents}
                      fixedBillsCents={committedCents}
                      budgetsCents={budgetsCents}
                      currency={draft.currency}
                    />
                  </div>
                )}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 8 }}>
                  <div style={{ background: 'var(--surface-tint)', borderRadius: 'var(--r-sm)', padding: 11 }}>
                    <p className="eyebrow">Name</p>
                    <p style={{ fontSize: 14, fontWeight: 500, marginTop: 2 }}>{draft.name.trim() || 'Not set'}</p>
                  </div>
                  <div style={{ background: 'var(--surface-tint)', borderRadius: 'var(--r-sm)', padding: 11 }}>
                    <p className="eyebrow">Free / month</p>
                    <p className="num" style={{ fontSize: 14, fontWeight: 500, marginTop: 2 }}>
                      {incomeCents > 0 || committedCents > 0 ? (
                        <AnimatedNumber value={freeToSpendCents / 100} currency={draft.currency} />
                      ) : 'Not set'}
                    </p>
                  </div>
                  <div style={{ background: 'var(--surface-tint)', borderRadius: 'var(--r-sm)', padding: 11 }}>
                    <p className="eyebrow">Day 0 weight</p>
                    <p className="num" style={{ fontSize: 14, fontWeight: 500, marginTop: 2 }}>
                      {draft.currentWeight.trim() ? `${draft.currentWeight.trim()} kg` : 'Not set'}
                    </p>
                  </div>
                  <div style={{ background: 'var(--surface-tint)', borderRadius: 'var(--r-sm)', padding: 11 }}>
                    <p className="eyebrow">Outside / Sunset</p>
                    <p className="num" style={{ fontSize: 14, fontWeight: 500, marginTop: 2 }}>
                      {draft.outdoorCustom || draft.outdoorGoal}m · {draft.sunset}
                    </p>
                  </div>
                  <div style={{ background: 'var(--surface-tint)', borderRadius: 'var(--r-sm)', padding: 11 }}>
                    <p className="eyebrow">Habits</p>
                    <p style={{ fontSize: 14, fontWeight: 500, marginTop: 2 }}>
                      {draft.habits.length ? `${draft.habits.length} selected` : 'None yet'}
                    </p>
                  </div>
                  <div style={{ background: 'var(--surface-tint)', borderRadius: 'var(--r-sm)', padding: 11 }}>
                    <p className="eyebrow">Debts / Bills</p>
                    <p className="num" style={{ fontSize: 14, fontWeight: 500, marginTop: 2 }}>
                      {draft.debts.length ? money(totalDebtCents, draft.currency) : 'Debt-free'} · {draft.bills.length} bills{draft.subs.length > 0 ? ` · ${draft.subs.length} subs` : ''}
                    </p>
                  </div>
                </div>
                <div style={{ background: 'var(--surface-tint)', borderRadius: 'var(--r-md)', padding: 12 }}>
                  <p style={{ fontSize: 12.5, fontWeight: 500, marginBottom: 8 }}>First real-world win today (optional)</p>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {FIRST_WIN_OPTIONS.map((opt) => {
                      const active = draft.firstWin === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => { hapticTap(); set('firstWin', active ? null : opt.id); }}
                          className="press"
                          style={{
                            fontSize: 12,
                            fontWeight: 500,
                            padding: compactScreen ? '9px 14px' : '6px 12px',
                            borderRadius: 'var(--r-pill)',
                            background: active ? 'var(--accent)' : 'var(--surface-solid)',
                            color: active ? 'var(--accent-contrast)' : 'var(--text-secondary)',
                          }}
                        >
                          {opt.title}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <p style={{ fontSize: 12, color: 'var(--text-muted)', textAlign: 'center', marginTop: 2 }}>
                  Everything stays on your device. You can edit any of this anytime.
                </p>
              </div>
            )}
          </motion.div>
        </AnimatePresence>
        </div>

        <div style={{ display: 'flex', gap: 10, flexShrink: 0, paddingTop: 16, marginTop: 10, borderTop: '1px solid var(--line)' }}>
          <Button variant="ghost" onClick={() => goStep(-1)} style={{ flex: 1, justifyContent: 'center', minHeight: compactScreen ? 44 : undefined }}>
            Back
          </Button>
          {draft.step === 10 ? (
            <SealHoldButton reduced={Boolean(reduced)} onComplete={commitFinish} minHeight={compactScreen ? 44 : undefined} />
          ) : (() => {
            const hasInput = stepHasInput(draft.step, draft);
            return (
              <Button
                variant={hasInput ? 'primary' : 'ghost'}
                onClick={() => goStep(1)}
                style={{ flex: 2, justifyContent: 'center', minHeight: compactScreen ? 44 : undefined }}
              >
                {draft.step === 9
                  ? (hasInput ? 'Review baseline' : 'Skip to summary')
                  : (hasInput ? 'Continue' : 'Skip for now')}
                <Icon name="ChevronRight" size={15} />
              </Button>
            );
          })()}
        </div>
      </motion.div>
      </motion.div>
      )}
    </AnimatePresence>
  );
}
