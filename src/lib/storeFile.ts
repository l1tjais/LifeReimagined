import { useEffect, useRef, useState } from 'react';
import type { AppData } from '../types';
import { DEFAULT_DASHBOARD_CARDS, initialCleanData, seedData } from './seed';
import { migratePalette, cleanLook } from './palettes';
import { migrateFeatureFlags } from './features';

const KEY = 'lifereimagined-data-v1';

function definedEntries<T extends object>(obj: Partial<T> | null | undefined): Partial<T> {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return {};
  const out: Partial<T> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined && v !== null) (out as Record<string, unknown>)[k] = v;
  }
  return out;
}

// Backfill: merge stored data over defaults so new fields never break old saves.
export function normalize(d: Partial<AppData> | null | undefined): AppData {
  const base = seedData();
  if (!d || typeof d !== 'object' || Array.isArray(d)) return base;
  const settings = { ...base.settings, ...definedEntries(d.settings) };
  return {
    ...base,
    ...d,
    profile: { ...base.profile, ...definedEntries(d.profile) },
    // Distraction sites: preserve an explicitly empty user list; only backfill
    // starter sites when the field is missing (older save).
    settings: {
      ...settings,
      // Old color themes (Horizon, Forest Dawn, Dusk Violet, Warm Ember) move to Midnight; light/dark stays as it was.
      accentPalette: migratePalette(settings.accentPalette),
      look: cleanLook(settings.look),
      // Screens and parts you switched off keep their choice after the categories were reworked.
      features: migrateFeatureFlags(settings.features),
      distractionSites: Array.isArray(d.settings?.distractionSites)
        ? d.settings.distractionSites
        : base.settings.distractionSites,
      dashboardCards: {
        ...DEFAULT_DASHBOARD_CARDS,
        ...definedEntries(d.settings?.dashboardCards),
      },
    },
    habits: Array.isArray(d.habits) ? d.habits : [],
    checks: Array.isArray(d.checks) ? d.checks : [],
    weighIns: Array.isArray(d.weighIns) ? d.weighIns : [],
    transactions: Array.isArray(d.transactions) ? d.transactions : [],
    budgets: Array.isArray(d.budgets) ? d.budgets : [],
    recipes: Array.isArray(d.recipes) ? d.recipes : [],
    mealPlan: Array.isArray(d.mealPlan) ? d.mealPlan : [],
    shopping: Array.isArray(d.shopping) ? d.shopping : [],
    kitchen: Array.isArray(d.kitchen) ? d.kitchen.filter((k) => k && typeof k === 'object' && typeof k.name === 'string') : [],
    tasks: Array.isArray(d.tasks) ? d.tasks : [],
    ratings: Array.isArray(d.ratings) ? d.ratings : [],
    focusSessions: Array.isArray(d.focusSessions) ? d.focusSessions : [],
    outdoor: Array.isArray(d.outdoor) ? d.outdoor : [],
    people: Array.isArray(d.people) ? d.people : [],
    reviews: Array.isArray(d.reviews) ? d.reviews : [],
    energy: Array.isArray(d.energy) ? d.energy : [],
    moods: Array.isArray(d.moods) ? d.moods : [],
    pauses: Array.isArray(d.pauses) ? d.pauses : [],
    appPauses: Array.isArray(d.appPauses) ? d.appPauses : [],
    places: Array.isArray(d.places) ? d.places : [],
    water: Array.isArray(d.water) ? d.water : [],
    memories: Array.isArray(d.memories) ? d.memories : [],
    outings: Array.isArray(d.outings) ? d.outings : [],
    seals: Array.isArray(d.seals) ? d.seals : [],
    bins: Array.isArray(d.bins) ? d.bins : [],
    debts: Array.isArray(d.debts) ? d.debts : [],
    lightChecks: Array.isArray(d.lightChecks) ? d.lightChecks : [],
    sleepLogs: Array.isArray(d.sleepLogs) ? d.sleepLogs : [],
    screenLogs: Array.isArray(d.screenLogs) ? d.screenLogs : [],
    books: Array.isArray(d.books) ? d.books : [],
    fixedBills: Array.isArray(d.fixedBills) ? d.fixedBills : [],
    wants: Array.isArray(d.wants) ? d.wants : [],
    schoolClasses: Array.isArray(d.schoolClasses) ? d.schoolClasses : [],
    stepDays: Array.isArray(d.stepDays) ? d.stepDays : [],
    workouts: Array.isArray(d.workouts) ? d.workouts : [],
    foods: Array.isArray(d.foods) ? d.foods.filter((f) => f && typeof f === 'object' && typeof f.name === 'string' && f.per100) : [],
    foodLog: Array.isArray(d.foodLog) ? d.foodLog.filter((f) => f && typeof f === 'object' && typeof f.date === 'string') : [],
    checkins: Array.isArray(d.checkins) ? d.checkins.filter((c) => c && typeof c === 'object' && typeof c.date === 'string') : [],
    foodDays: Array.isArray(d.foodDays) ? d.foodDays.filter((f) => f && typeof f === 'object' && typeof f.date === 'string') : [],
    skills: Array.isArray(d.skills) ? d.skills.filter((k) => k && typeof k === 'object' && Array.isArray(k.steps)).map((k) => ({ ...k, practice: Array.isArray(k.practice) ? k.practice : [] })) : [],
    noSpendDays: Array.isArray(d.noSpendDays) ? d.noSpendDays.filter((x) => typeof x === 'string') : [],
    moneyCheckins: Array.isArray(d.moneyCheckins) ? d.moneyCheckins.filter((c) => c && typeof c === 'object' && typeof c.month === 'string') : [],
    chapters: Array.isArray(d.chapters) ? d.chapters.filter((c) => c && typeof c === 'object' && typeof c.start === 'string' && typeof c.end === 'string') : [],
    wins: Array.isArray(d.wins) ? d.wins.filter((w) => w && typeof w === 'object' && typeof w.text === 'string' && typeof w.date === 'string') : [],
    baseline: d.baseline && typeof d.baseline === 'object' && !Array.isArray(d.baseline) ? d.baseline : undefined,
    about: d.about && typeof d.about === 'object' && !Array.isArray(d.about) ? d.about : undefined,
  };
}

export function useAppData(): { data: AppData; update: (fn: (d: AppData) => void) => void } {
  const [data, setData] = useState<AppData>(() => {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) return normalize(JSON.parse(raw) as Partial<AppData>);
    } catch {
      // fall through to clean initial state
    }
    return initialCleanData();
  });

  const ref = useRef(data);
  ref.current = data;
  const storageWarned = useRef(false);
  const dirtyRef = useRef(false);
  const saveTimerRef = useRef<number | null>(null);

  const flushSave = () => {
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    if (!dirtyRef.current) return;
    dirtyRef.current = false;
    try {
      localStorage.setItem(KEY, JSON.stringify(ref.current));
      storageWarned.current = false;
    } catch {
      if (!storageWarned.current) {
        storageWarned.current = true;
        window.dispatchEvent(new CustomEvent('lr:storage-error'));
      }
    }
  };

  const update = (fn: (d: AppData) => void) => {
    const draft = structuredClone(ref.current);
    fn(draft);
    ref.current = draft;
    dirtyRef.current = true;
    setData(draft);
  };

  useEffect(() => {
    if (!dirtyRef.current) return;
    if (saveTimerRef.current !== null) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(flushSave, 220);
    return () => {
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  useEffect(() => {
    const onHide = () => { if (document.hidden) flushSave(); };
    const onPageHide = () => flushSave();
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', onPageHide);
      flushSave();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Cross-tab sync
  useEffect(() => {
    const h = (e: StorageEvent) => {
      if (e.key === KEY && e.newValue) {
        try {
          setData(normalize(JSON.parse(e.newValue) as Partial<AppData>));
        } catch {
          // ignore
        }
      }
    };
    window.addEventListener('storage', h);
    return () => window.removeEventListener('storage', h);
  }, []);

  return { data, update };
}
