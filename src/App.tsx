import { lazy, memo, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, MotionConfig } from 'framer-motion';
import { Shell, useIsDesktop } from './app/Shell';
import type { TabId } from './app/Shell';
import { useAppData } from './lib/storeFile';
import { StoreContext, useStore } from './lib/store';
import { needsNote, noteOpened } from './lib/dropReview';
import { UIContext } from './lib/ui';
import { ToastHost, useToast } from './ui/Toast';
import { TooltipProvider } from './ui/Tooltip';
import { AddMenu } from './ui/AddMenu';
import type { AddTarget } from './ui/AddMenu';
import { Dashboard } from './features/home/Dashboard';
import { Health } from './features/health/Health';
import { Money } from './features/money/Money';
import { Meals } from './features/meals/Meals';
import { Plans } from './features/plans/Plans';
import { Life } from './features/life/Life';
import { Focus } from './features/focus/Focus';
import { Icon } from './ui/bits';
import { openFold } from './ui/Fold';
import { springBouncy } from './ui/motion';
import { Palette } from './ui/Palette';
import { LaunchSplash } from './features/onboarding/LaunchSplash';
import { Tour } from './features/onboarding/Tour';
import { WindDownGuard } from './features/onboarding/WindDownGuard';
import { EnoughScreen, daySealedToday } from './features/home/EnoughScreen';
import { PauseFlow } from './features/pause/PauseFlow';
import { usePause } from './features/pause/usePause';
import { QuietClockHost, useQuietTime } from './features/quiet/QuietClock';
import { useAppIconSync } from './features/calm/AppIcon';
import { useAutomations } from './features/automations/Automations';
import { useNotifications } from './lib/notifications';
import { isPhotoRef, savePhoto, toPhotoRef } from './lib/photoStore';
import { ingestTransferData } from './lib/sync';
import { savePreSyncSnapshot } from './lib/syncBackup';
import { isAndroidNative, setVibrationEnabled, syncSystemBars, useAndroidBackButton } from './lib/native';
import { checkForGitHubUpdate, notifyOtaReady } from './lib/updater';
import { runWeeklyBackupIfDue } from './lib/weeklyBackup';
import { daypart } from './lib/date';
import { usePlaceAuto } from './lib/place';
import { installTapSounds, setSoundsEnabled } from './lib/sound';
import { useScreenTimeAuto } from './lib/screenTimeAuto';
import { usePhoneHealthAuto } from './lib/phoneHealth';
import { useBankNotesAuto } from './lib/bankNotes';
import { money } from './lib/format';
import { usePeopleTimeAuto } from './lib/peopleTime';
import { requestPeople } from './lib/deeplink';
import { LocalNotifications } from '@capacitor/local-notifications';
import { Capacitor } from '@capacitor/core';
import { addOn } from './lib/features';
import type { AreaId } from './lib/features';
import { CUSTOM_VARS, DEFAULT_CUSTOM_ACCENT, canvasColor, customAccentVars, isEveningNow, isNightNow, migratePalette } from './lib/palettes';
import type { AccentPalette, LookSettings } from './types';

function useTheme(
  theme: 'system' | 'sun' | 'light' | 'dark',
  accentPalette: AccentPalette,
  customAccent: string | undefined,
  layoutDensity: 'comfortable' | 'compact',
  contentWidth: 'centered' | 'full',
  reducedMotion: boolean,
  look: LookSettings | undefined,
  sunsetTime: string,
  lat: number | undefined,
  lon: number | undefined,
) {
  const main = look?.main ?? 'navy';
  const rings = look?.rings ?? 'bright';
  const canvas = look?.canvas ?? 'cool';
  const darkStyle = look?.dark ?? 'blue';
  const evening = look?.evening ?? 'off';
  const lively = look?.lively !== false;
  useEffect(() => {
    const root = document.documentElement;

    const isDark = () =>
      theme === 'dark' ||
      (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches) ||
      (theme === 'sun' && isNightNow(lat, lon));

    const apply = () => {
      // "Evening": from digital sunset until 5 am the app can go dark, and grey too.
      const eveningOn = evening !== 'off' && isEveningNow(sunsetTime);
      const dark = isDark() || eveningOn;
      root.setAttribute('data-theme', dark ? 'dark' : 'light');
      const palette = migratePalette(accentPalette);
      root.setAttribute('data-palette', palette);
      // "Your color" builds its accent, hero and ring color from the picked color.
      const vars = palette === 'custom' ? customAccentVars(customAccent || DEFAULT_CUSTOM_ACCENT, dark) : null;
      for (const k of CUSTOM_VARS) {
        if (vars) root.style.setProperty(k, vars[k]); else root.style.removeProperty(k);
      }

      // Layout & motion controls from Settings
      root.setAttribute('data-main', main);
      root.setAttribute('data-lively', lively ? 'on' : 'off');
      root.setAttribute('data-rings', rings);
      root.setAttribute('data-canvas', canvas);
      root.setAttribute('data-dark', darkStyle);
      root.setAttribute('data-evening', eveningOn && evening === 'grey' ? 'grey' : 'off');
      root.setAttribute('data-density', layoutDensity);
      root.setAttribute('data-width', contentWidth);
      root.setAttribute('data-reduced-motion', String(reducedMotion));

      // Dawn to dusk follows the clock: warm mornings, clear days, deep blue evenings.
      const dp = daypart();
      root.setAttribute('data-daypart', dp);
      const bgHex = canvasColor(palette, dark, dp, { canvas, dark: darkStyle });
      const meta = document.querySelector('meta[name="theme-color"]');
      if (meta) {
        meta.setAttribute('content', bgHex);
      }
      void syncSystemBars(dark, bgHex);
    };

    apply();

    // Re-check the clock so the canvas drifts as morning→afternoon→night.
    const tick = window.setInterval(apply, 60_000);
    // Catch up immediately when the tab/window is brought back.
    const onVis = () => { if (!document.hidden) apply(); };
    document.addEventListener('visibilitychange', onVis);

    let mq: MediaQueryList | undefined;
    if (theme === 'system') {
      mq = window.matchMedia('(prefers-color-scheme: dark)');
      mq.addEventListener('change', apply);
    }
    return () => {
      window.clearInterval(tick);
      document.removeEventListener('visibilitychange', onVis);
      mq?.removeEventListener('change', apply);
    };
  }, [theme, accentPalette, customAccent, layoutDensity, contentWidth, reducedMotion, main, rings, canvas, darkStyle, evening, sunsetTime, lively, lat, lon]);
}

function FloatingAdd({ onClick, open = false }: { onClick: () => void; open?: boolean }) {
  return (
    <motion.button
      onClick={onClick}
      animate={{ rotate: open ? 45 : 0 }}
      whileHover={{ scale: 1.06 }}
      whileTap={{ scale: 0.92 }}
      transition={springBouncy}
      aria-label="Add"
      className="lr-fab"
      style={{
        width: 48, height: 48, borderRadius: 'var(--r-pill)',
        background: 'var(--text)', color: 'var(--bg)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        boxShadow: '0 4px 12px rgba(0, 0, 0, 0.16)',
      }}
    >
      <Icon name="Plus" size={22} />
    </motion.button>
  );
}

// Loaded only when needed, so the app starts faster: setup runs once, and
// Settings (with the QR code tools) is opened now and then.
const Settings = lazy(() => import('./features/settings/Settings').then((m) => ({ default: m.Settings })));
const Onboarding = lazy(() => import('./features/onboarding/Onboarding').then((m) => ({ default: m.Onboarding })));

const DevAgentation = import.meta.env.DEV
  ? lazy(() => import('agentation').then((m) => ({ default: m.Agentation })))
  : null;

function StorageWatcher() {
  const toast = useToast();
  useEffect(() => {
    const h = () => {
      toast("Storage is full — changes couldn't be saved. Export a backup or remove old photos.");
    };
    window.addEventListener('lr:storage-error', h);
    return () => window.removeEventListener('lr:storage-error', h);
  }, [toast]);
  return null;
}

// Screens work out "today" and "now" while they draw, so redraw them once a
// minute and as soon as the app comes back to the front. Without this, the
// app left open overnight still showed (and saved checks on) yesterday.
function useClockTick(): number {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let last = '';
    const stamp = () => {
      const n = new Date();
      return `${n.getFullYear()}-${n.getMonth()}-${n.getDate()} ${n.getHours()}:${n.getMinutes()}`;
    };
    const bump = () => {
      if (document.hidden) return;
      const s = stamp();
      if (s !== last) { last = s; setTick((x) => x + 1); }
    };
    last = stamp();
    const iv = window.setInterval(bump, 20_000);
    document.addEventListener('visibilitychange', bump);
    document.addEventListener('resume', bump);
    window.addEventListener('focus', bump);
    return () => {
      window.clearInterval(iv);
      document.removeEventListener('visibilitychange', bump);
      document.removeEventListener('resume', bump);
      window.removeEventListener('focus', bump);
    };
  }, []);
  return tick;
}

export default function App() {
  const { data, update } = useAppData();
  const tick = useClockTick();
  // A new value each minute makes every screen that reads the store redraw.
  const store = useMemo(() => ({ data, update }), [data, update, tick]);
  useTheme(
    data.settings.theme,
    data.settings.accentPalette,
    data.settings.customAccent,
    data.settings.layoutDensity,
    data.settings.contentWidth,
    data.settings.reducedMotion,
    data.settings.look,
    data.settings.sunsetTime,
    data.settings.locationLat,
    data.settings.locationLon,
  );

  const soundsOn = data.settings.sounds !== false;
  useEffect(() => { setSoundsEnabled(soundsOn); }, [soundsOn]);
  useEffect(() => installTapSounds(), []);
  const vibrationOn = data.settings.vibration !== false;
  useEffect(() => { setVibrationEnabled(vibrationOn); }, [vibrationOn]);

  return (
    <StoreContext.Provider value={store}>
      <MotionConfig reducedMotion={data.settings.reducedMotion ? 'always' : 'user'}>
        <Main />
      </MotionConfig>
    </StoreContext.Provider>
  );
}

const TabSlot = memo(
  function TabSlot({ active, children }: { active: boolean; children: React.ReactNode }) {
    void active;
    return <>{children}</>;
  },
  (prev, next) => !next.active && prev.active === next.active,
);

// Everything that reads the store through context lives below the provider —
// including the pause and automations, which run app-wide.
function Main() {
  const { data, update } = useStore();
  const dataRef = useRef(data);
  dataRef.current = data;
  const toast = useToast();
  const [tab, setTab] = useState<TabId>('home');
  const [visitedTabs, setVisitedTabs] = useState<TabId[]>(['home']);
  // Screens stay mounted when you switch tabs; this tells them when you've left.
  useEffect(() => { window.dispatchEvent(new CustomEvent('lr:tab', { detail: tab })); }, [tab]);
  // Notes which screens you open (one save per screen per day), for the monthly "what to drop".
  useEffect(() => {
    if (needsNote(dataRef.current, tab)) update((d) => { noteOpened(d, tab); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);
  const [addOpen, setAddOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const isDesktop = useIsDesktop();
  const openPalette = useCallback(() => setPaletteOpen(true), []);

  useEffect(() => {
    setVisitedTabs((prev) => (prev.includes(tab) ? prev : [...prev, tab]));
  }, [tab]);

  // Tabs you switched off in Settings > What you use. Today and Settings always stay.
  const offList = data.settings.features;
  const tabShown = useCallback(
    (t: TabId) => t === 'home' || t === 'settings' || offList?.[t as AreaId] !== false,
    [offList],
  );
  // A screen you just switched off sends you back to Today.
  useEffect(() => { if (!tabShown(tab)) setTab('home'); }, [tab, tabShown]);

  // Quiet automations: rollover, shopping digest, win celebrations.
  useAutomations();
  // Local / desktop gentle notifications (off by default).
  useNotifications();
  // Automatic Home / Work / Commute / Outdoors (manual picks win for a while).
  usePlaceAuto(data, update);
  // Screen time filled in from the phone (Android, once usage access is on).
  useScreenTimeAuto(data, update);
  // Steps, sleep and workouts filled in from the phone (Android, once Health Connect is connected).
  usePhoneHealthAuto(data, update);
  // Payments from bank notifications (Android, off until switched on in Money).
  useBankNotesAuto(data, update, (added) => {
    const total = added.reduce((sum, t) => sum - t.amountCents, 0);
    toast(added.length === 1
      ? `Added ${money(total, data.profile.currency)} · ${added[0].title} from ${added[0].fromApp ?? 'your bank'}`
      : `Added ${added.length} payments from your bank · ${money(total, data.profile.currency)}`);
  });
  // Calls and texts with your people, counted as people time (Android, only once you switch it on).
  usePeopleTimeAuto(data, update);
  // Tapping the gentle "someone you miss" reminder opens Life › People.
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    const handle = LocalNotifications.addListener('localNotificationActionPerformed', (e) => {
      if ((e.notification.extra as { open?: string } | undefined)?.open === 'people') { setTab('life'); requestPeople(); }
    });
    return () => { void handle.then((h) => h.remove()); };
  }, []);
  // The pause before games and apps you picked (Android only).
  const goHome = useCallback(() => setTab('home'), []);
  const pause = usePause(data, goHome);
  useEffect(() => {
    const onTry = (e: Event) => { const d = (e as CustomEvent<{ mode?: 'open' | 'timeup'; pkg?: string; label?: string }>).detail; pause.tryIt(d?.mode, d?.pkg, d?.label); };
    window.addEventListener('lr:try-pause', onTry);
    return () => window.removeEventListener('lr:try-pause', onTry);
  }, [pause.tryIt]);

  // Phone-free mornings and bedtimes: the app is only a clock then.
  const quiet = useQuietTime(data);
  // The home screen icon follows the season or your chapter, if you picked that (Android).
  useAppIconSync(data);
  // "Change times" on the phone-free clock: its settings live on Focus (or in Settings when Focus is off).
  const focusShown = tabShown('focus');
  const openQuietSettings = useCallback(() => {
    setTab(focusShown ? 'focus' : 'settings');
    openFold(focusShown ? 'focus-quiet' : 'set-quiet');
  }, [focusShown]);

  // Android hardware Back button post-onboarding: close overlays or return to Today.
  useAndroidBackButton(() => {
    if (paletteOpen) { setPaletteOpen(false); return true; }
    if (addOpen) { setAddOpen(false); return true; }
    if (tab !== 'home') { setTab('home'); return true; }
    return false;
  }, data.settings.onboarded);

  // Tag platform for mobile-tuned GPU styles (avoids expensive WebView blur-over-aurora).
  useEffect(() => {
    document.documentElement.setAttribute('data-platform', isAndroidNative() ? 'android' : 'web');
  }, []);

  // Confirm Android OTA bundle booted cleanly so CapacitorUpdater never rolls back.
  useEffect(() => {
    notifyOtaReady();
  }, []);

  // Weekly backup file on the phone: checked a few seconds after opening and
  // whenever the app comes back, so it happens without anyone thinking about it.
  useEffect(() => {
    if (!data.settings.onboarded || data.settings.weeklyBackup === false) return;
    const tryNow = () => { void runWeeklyBackupIfDue(dataRef.current); };
    const timer = window.setTimeout(tryNow, 6000);
    const onVis = () => { if (!document.hidden) window.setTimeout(tryNow, 3000); };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [data.settings.onboarded, data.settings.weeklyBackup]);

  // Quiet background update check once per session after startup.
  useEffect(() => {
    if (!data.settings.onboarded) return;
    try {
      if (sessionStorage.getItem('lr-update-checked') === '1') return;
    } catch {
      return;
    }
    const timer = window.setTimeout(() => {
      try { sessionStorage.setItem('lr-update-checked', '1'); } catch { /* ignore */ }
      void checkForGitHubUpdate()
        .then((res) => {
          if (res.hasUpdate) {
            toast(`LifeReimagined v${res.latestVersion} is ready`, () => setTab('settings'), 'Update');
          }
        })
        .catch(() => { /* silent when offline */ });
    }, 5000);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data.settings.onboarded]);

  // Migrate any inline base64 progress photos into IndexedDB once.
  useEffect(() => {
    const inline = data.weighIns.filter((w) => w.photo && w.photo.startsWith('data:') && !isPhotoRef(w.photo));
    if (inline.length === 0) return;
    let cancelled = false;
    void (async () => {
      await Promise.all(inline.map((w) => savePhoto(w.id, w.photo!)));
      if (cancelled) return;
      const migratedIds = new Set(inline.map((w) => w.id));
      update((d) => {
        for (const w of d.weighIns) {
          if (migratedIds.has(w.id) && w.photo && w.photo.startsWith('data:')) {
            w.photo = toPhotoRef(w.id);
          }
        }
      });
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data.weighIns]);

  const handlePick = (t: AddTarget) => {
    setAddOpen(false);
    const map: Record<AddTarget, TabId> = { expense: 'money', task: 'plans', weigh: 'health', food: 'health', meal: 'meals', habit: 'health', energy: 'home' };
    setTab(map[t]);
    // small delay so the page mounts, then trigger its add — screens read this via a custom event
    setTimeout(() => window.dispatchEvent(new CustomEvent('lr:add', { detail: t })), 50);
  };

  const openAdd = (t?: AddTarget) => {
    if (t) handlePick(t);
    else setAddOpen(true);
  };

  // Ctrl+K / Cmd+K palette + "/" quick add shortcuts
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);

  // Desktop shell: global quick-capture hotkey (Ctrl+Shift+L) + incoming Wi-Fi sync push
  useEffect(() => {
    type Shell = {
      onQuickCapture?: (cb: () => void) => () => void;
      onSyncReceived?: (cb: (json: string) => void) => () => void;
    };
    const shell = (window as unknown as { lrShell?: Shell }).lrShell;
    const offQuick = shell?.onQuickCapture?.(() => setPaletteOpen(true));
    const offSync = shell?.onSyncReceived?.((json) => {
      void (async () => {
        try {
          const parsed = JSON.parse(json) as unknown;
          const clean = await ingestTransferData(parsed);
          const backup = structuredClone(dataRef.current);
          // Keep a lasting copy of what was here, in case Undo is missed.
          await savePreSyncSnapshot(backup, 'sync-from-phone');
          update((d) => { Object.assign(d, clean); });
          toast('Synced from phone', () => { update((d) => { Object.assign(d, backup); }); });
        } catch {
          toast('Received invalid sync payload');
        }
      })();
    });
    return () => {
      offQuick?.();
      offSync?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const renderTab = useCallback((id: TabId): React.ReactNode => {
    switch (id) {
      case 'home': return <Dashboard onTab={setTab} onOpenPalette={openPalette} />;
      case 'health': return <Health />;
      case 'money': return <Money />;
      case 'meals': return <Meals />;
      case 'plans': return <Plans />;
      case 'life': return <Life />;
      case 'focus': return <Focus />;
      case 'settings': return <Suspense fallback={null}><Settings /></Suspense>;
    }
  }, [openPalette]);

  const panels = useMemo(
    () => visitedTabs.filter(tabShown).map((id) => ({
      id,
      node: <TabSlot active={id === tab}>{renderTab(id)}</TabSlot>,
    })),
    [visitedTabs, tab, renderTab, tabShown],
  );

  return (
    <UIContext.Provider value={{ openAdd, navigate: setTab }}>
      <TooltipProvider delayDuration={300}>
      <ToastHost>
        <StorageWatcher />
        <div className="app-canvas" />
        <Shell tab={tab} onTab={setTab} name={data.profile.name} bar={data.settings.phoneBar} shown={tabShown} panels={panels} fab={isDesktop ? undefined : <FloatingAdd open={addOpen} onClick={() => setAddOpen((v) => !v)} />} />

        {/* Desktop floating add */}
        {isDesktop && (
          <div style={{ position: 'fixed', right: 26, bottom: 26, zIndex: 30 }}>
            <FloatingAdd open={addOpen} onClick={() => setAddOpen((v) => !v)} />
          </div>
        )}
        <AddMenu open={addOpen} onPick={handlePick} onClose={() => setAddOpen(false)} centered={!isDesktop} shown={(t) => addOn(data, t)} />
        <Palette
          open={paletteOpen}
          onClose={() => setPaletteOpen(false)}
          onNavigate={setTab}
          onQuickAdd={handlePick}
          shownTab={tabShown}
          shownAdd={(t) => addOn(data, t)}
        />
        {data.settings.onboarded && !quiet && data.settings.guardEnabled && !daySealedToday(data.seals) && <WindDownGuard sunset={data.settings.sunsetTime} />}
        {data.settings.onboarded && !quiet && <EnoughScreen />}
        {data.settings.onboarded && !quiet && !data.settings.tourSeen && <Tour />}
        <QuietClockHost quiet={pause.trigger ? null : quiet} onSettings={openQuietSettings} />
        <AnimatePresence>
          {pause.trigger && data.settings.onboarded && (
            <PauseFlow key={pause.trigger.n} trigger={pause.trigger} onClose={pause.close} onGoToday={goHome} />
          )}
        </AnimatePresence>
        {data.settings.onboarded && <LaunchSplash name={data.profile.name} skip={Boolean(pause.trigger) || Boolean(quiet)} />}
        {!data.settings.onboarded && <Suspense fallback={null}><Onboarding /></Suspense>}
        {DevAgentation && (
          <Suspense fallback={null}>
            <DevAgentation endpoint="http://localhost:4747" />
          </Suspense>
        )}
      </ToastHost>
      </TooltipProvider>
    </UIContext.Provider>
  );
}
