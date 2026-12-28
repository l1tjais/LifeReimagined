import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { useStore } from '../../lib/store';
import { requestPlansView } from '../../lib/ui';
import { greeting, isPastSunset, parseHHMM, prettyDate, todayISO, lastNDays, reviewWeekOf } from '../../lib/date';
import { money, uid } from '../../lib/format';
import { markVisitedById } from '../../lib/places';
import { DEFAULT_DASHBOARD_CARDS } from '../../lib/seed';
import {
  checkedOn, daysLeftInMonth, daysSinceStart, doneCountToday, energyToday, habitsToday,
  habitStreak, latestWeight, monthlySafeSummary, upcomingBills,
} from '../../lib/selectors';
import { startFocusPreset } from '../focus/FocusTimer';
import type { AppData, Habit, TodayWidgetId } from '../../types';
import { cleanList, todayLayout, wideCells } from './todayWidgets';
import { featureCheck, featureOn, ringOn, widgetOn } from '../../lib/features';
import type { AreaId } from '../../lib/features';
import { phoneBarLayout } from '../../app/Shell';
import type { LayoutKey } from './todayWidgets';
import { HoldToEdit, TodayEditor } from './TodayEdit';
import { BigThingCard, bigThingToday } from './BigThing';
import { EnergyQuestCard } from '../energy/EnergyQuest';
import { WaterCard } from '../life/PlacesWaterJar';
import { ReadingCard } from '../life/ReadingCard';
import { TimeBackCard } from '../timeback/TimeBackCard';
import { SleepCard } from '../health/HealthExtras';
import { AnimatedNumber, Celebration } from '../../ui/Animate';
import { SeasonalTouch } from './Seasonal';
import { WeekGlanceCard } from './WeekGlanceCard';
import { DayLine, SkyScope } from './TodaySky';
import { nowHHMM } from '../../lib/dayplan';
import { openAboutYou } from '../about/learn';
import { countTile, finishExperiment } from '../about/learnMore';
import { openFold } from '../../ui/Fold';
import { dropIdeas, dropReviewDue } from '../../lib/dropReview';
import { chapterWeek, currentChapter, endedChapter, openChapterCard } from '../chapters/chapterLogic';
import { TO_CLEAR, chapterNumber, goalStates, hasNewlyReached, recordReached, starText } from '../chapters/chapterGoals';
import '../chapters/chapters.css';
import { FocusHero, GlanceLine, LaterTodayCard, MonthSpendCard, PlaceSwitch, SlimRingRow, TonightCard, pickFocus, pickGlanceTab } from './TodayFocus';
import type { HeroRing } from './TodayFocus';
import { EnergySheet } from '../energy/EnergyLog';
import { useAddEffect } from '../../lib/useAddEffect';
import { Button, Card, HeaderButton, Icon } from '../../ui/bits';
import type { IconName } from '../../ui/bits';
import { Stagger, StaggerItem, springSoft } from '../../ui/motion';
import { useToast } from '../../ui/Toast';
import { useIsDesktop } from '../../app/Shell';
import type { TabId } from '../../app/Shell';
import { hapticSuccess, hapticTap, useIsCompact } from '../../lib/native';
import { RoughDayCard, RoughDaySheet, WinsReminderCard, openRoughDay, openWins } from '../rough/RoughDay';
import { roughSignal, roughToday, whenAgo, winsToShow } from '../rough/roughLogic';
import { MorningLaunchSheet, WindDownSheet } from '../rhythm/Rhythm';
import { launchDue, winsOn, windDownDue } from '../rhythm/rhythmLogic';

export function Dashboard({
  onTab,
  onOpenPalette,
}: {
  onTab: (t: TabId) => void;
  onOpenPalette?: () => void;
}) {
  const { data, update } = useStore();
  const isDesktop = useIsDesktop();
  const compact = useIsCompact();
  const toast = useToast();

  const now = new Date();
  const t = todayISO();
  const pastSunset = isPastSunset(data.settings.sunsetTime, now);
  const habits = habitsToday(data);
  const done = doneCountToday(data);
  const weight = latestWeight(data);
  const safeSummary = monthlySafeSummary(data);
  const daysLeft = daysLeftInMonth();
  const billsDue = upcomingBills(data, 5);
  const dayNum = daysSinceStart(data);

  const [editing, setEditing] = useState(false);
  const startEditing = () => { setEditing(true); };
  const layoutKey: LayoutKey = isDesktop ? 'wide' : 'phone';
  // Cards for parts you switched off (Settings > What you use) are left out, but stay
  // saved in your layout, so they come back where they were when you turn them on.
  const fullLayout = todayLayout(data, layoutKey);
  const shownCard = (id: TodayWidgetId) => widgetOn(data, id);
  const layout = fullLayout.filter(shownCard);
  const wideCols = useWideCols();
  const saveLayout = (next: TodayWidgetId[]) => {
    const kept = fullLayout.filter((id) => !shownCard(id) && !next.includes(id));
    update((d) => { d.settings.todayLayout = { ...d.settings.todayLayout, [layoutKey]: [...next, ...kept] }; });
  };
  const resetLayout = () => {
    update((d) => {
      const rest = { ...d.settings.todayLayout };
      delete rest[layoutKey];
      d.settings.todayLayout = rest;
      d.settings.dashboardCards = { ...DEFAULT_DASHBOARD_CARDS };
    });
    toast('Today is back to how it started');
  };

  const nudges = computeNudges(data, now, onTab);
  const on = featureCheck(data);
  const plansFromToday = on('plans') && !!phoneBarLayout(data.settings.phoneBar, (x) => x === 'home' || x === 'settings' || on(x as AreaId)).parents.plans;

  // Global "add" targeting energy opens the check-in sheet right here on home.
  const [energyOpen, setEnergyOpen] = useState(false);
  const [celebrate, setCelebrate] = useState(0);
  const [rhythmOpen, setRhythmOpen] = useState<'morning' | 'evening' | null>(null);
  useAddEffect((target) => { if (target === 'energy') setEnergyOpen(true); });

  const outMinToday = data.outdoor.filter((o) => o.date === t).reduce((s, o) => s + o.minutes, 0);
  const outGoal = data.settings.outdoorGoalMin || 20;
  const waterToday = data.water.filter((w) => w.date === t).reduce((s, w) => s + w.glasses, 0);
  const waterGoal = data.settings.waterGoal || 8;


  const quickAddWater = () => {
    hapticTap();
    const entry = { id: uid(), date: t, glasses: 1 };
    update((d) => { d.water.push(entry); });
    const nextTotal = waterToday + 1;
    toast(nextTotal >= waterGoal ? `Water goal met (${nextTotal}/${waterGoal})` : `+1 glass of water (${nextTotal}/${waterGoal})`, () => {
      update((d) => { d.water = d.water.filter((w) => w.id !== entry.id); });
    });
  };

  const toggleHabit = (h: Habit) => {
    const isChecked = checkedOn(data, h.id, t);
    if (isChecked) {
      hapticTap();
      const removed = data.checks.filter((c) => c.habitId === h.id && c.date === t);
      update((d) => { d.checks = d.checks.filter((c) => !(c.habitId === h.id && c.date === t)); });
      toast(`Unchecked ${h.name}`, () => {
        update((d) => { d.checks.push(...removed); });
      });
      return;
    }
    const remaining = habits.filter((x) => !checkedOn(data, x.id, t)).length;
    const entry = { id: uid(), habitId: h.id, date: t, at: nowHHMM() };
    update((d) => { d.checks.push(entry); });
    if (remaining <= 1) {
      hapticSuccess();
      setCelebrate((c) => c + 1);
    } else {
      hapticTap();
    }
    toast(`${h.name} done`, () => {
      update((d) => { d.checks = d.checks.filter((c) => c.id !== entry.id); });
    });
  };

  const completeTask = (taskId: string, title: string) => {
    hapticSuccess();
    update((d) => {
      const target = d.tasks.find((x) => x.id === taskId);
      if (target) target.done = true;
    });
    toast(`Done: ${title}`, () => {
      update((d) => {
        const target = d.tasks.find((x) => x.id === taskId);
        if (target) target.done = false;
      });
    });
  };

  const reopenTask = (taskId: string, title: string) => {
    hapticTap();
    update((d) => { const x = d.tasks.find((k) => k.id === taskId); if (x) x.done = false; });
    toast(`Reopened ${title}`, () => update((d) => { const x = d.tasks.find((k) => k.id === taskId); if (x) x.done = true; }));
  };

  const [curtainLifted, setCurtainLifted] = useState(false);
  const curtainActive = pastSunset && data.settings.softCurtainEnabled && !curtainLifted;

  const sortedWeighIns = data.weighIns.slice().sort((a, b) => a.date.localeCompare(b.date));
  const toggleHabitById = (habitId: string) => {
    const h = habits.find((x) => x.id === habitId);
    if (h) toggleHabit(h);
  };

  const logWalk = (minutes: number) => {
    hapticSuccess();
    const entry = { id: uid(), date: t, minutes, kind: 'walk' as const };
    update((d) => { d.outdoor.push(entry); });
    toast(`+${minutes} min outside — nice one`, () => {
      update((d) => { d.outdoor = d.outdoor.filter((o) => o.id !== entry.id); });
    });
  };

  const openMyDay = () => {
    if (!featureOn(data, 'plans')) return;
    if (featureOn(data, 'plans.myDay')) requestPlansView('myday');
    onTab('plans');
  };

  // What you chose in the pause shows up here: an outing in progress or a rest.
  const pauseS = data.settings.appPause;
  const pauseTiles: { key: string; label: string; icon: IconName; score: number; title: string; body: string; cta: string; onAction: () => void }[] = [];
  if (pauseS?.outingSince && Date.now() - pauseS.outingSince < 6 * 3600_000) {
    const mins = Math.max(1, Math.round((Date.now() - pauseS.outingSince) / 60_000));
    pauseTiles.push({
      key: 'pause-outing', label: "You're out", icon: 'Walk', score: 200,
      title: pauseS.outingTitle ?? 'Time outside',
      body: `${pauseS.outingFrom === 'today' ? 'Enjoy it.' : 'You chose this instead of a game.'} ${mins} minute${mins === 1 ? '' : 's'} so far.`,
      cta: `I'm back · log ${Math.min(mins, 240)} min`,
      onAction: () => {
        update((d) => {
          const fromPause = d.settings.appPause?.outingFrom !== 'today';
          if (d.settings.appPause) { d.settings.appPause.outingSince = undefined; d.settings.appPause.outingTitle = undefined; d.settings.appPause.outingFrom = undefined; }
          const last = fromPause ? [...d.appPauses].reverse().find((p) => p.need === 'outside' || p.need === 'lonely') : undefined;
          if (last && !last.helped) last.helped = 'went';
        });
        logWalk(Math.min(mins, 240));
        // One tap to say it was good, so the app can suggest more like it.
        const title = (pauseS.outingTitle ?? '').replace(/^Go to /, '').replace(/\?$/, '');
        if (title && title !== 'A walk outside' && title !== 'Time outside') {
          window.setTimeout(() => toast(`Did you enjoy ${title}?`, () => {
            hapticSuccess();
            update((d) => {
              const a = (d.about ??= {});
              const kind = d.places.some((p) => p.name === title) ? 'place' as const : 'outing' as const;
              a.loved = [...(a.loved ?? []).filter((l) => l.title !== title), { title, kind, date: t }].slice(-30);
            });
          }, 'Loved it'), 1600);
        }
      },
    });
  }
  if (pauseS?.restUntil && pauseS.restUntil > Date.now()) {
    const until = new Date(pauseS.restUntil);
    pauseTiles.push({
      key: 'pause-rest', label: 'Resting', icon: 'Moon', score: 190,
      title: `Rest until ${String(until.getHours()).padStart(2, '0')}:${String(until.getMinutes()).padStart(2, '0')}`,
      body: 'A real break, away from screens. Nothing counts against you.',
      cta: "I'm done resting",
      onAction: () => update((d) => { if (d.settings.appPause) d.settings.appPause.restUntil = undefined; }),
    });
  }

  const bigThing = bigThingToday(data);
  // A rough day cuts Today down to three small things (and your wins), unless you ask for the rest.
  const rough = roughToday(data, t);
  const roughOnly = !!rough && !rough.showAll;
  const lowDay = !rough ? roughSignal(data, now) : null;
  const winToday = lowDay && featureOn(data, 'focus.wins') ? winsToShow(data, 1)[0] : undefined;
  // Whatever the big tile shows is left out of Next up and the big-thing ideas, so it shows once.
  const [heroTitle, setHeroTitle] = useState<string | null>(null);
  const skipTitle = layout.includes('focus') ? heroTitle : null;
  // Which suggestions you take and which you skip, kept until you leave Today so the order doesn't jump while you look.
  const tileLog = useRef<{ key: string; took: boolean }[]>([]);
  useEffect(() => {
    const flush = () => {
      const xs = tileLog.current;
      if (!xs.length) return;
      tileLog.current = [];
      update((d) => { const a = (d.about ??= {}); for (const x of xs) countTile(a, x.key, x.took); });
    };
    const onHide = () => { if (document.visibilityState === 'hidden') flush(); };
    const onTabChange = (e: Event) => { if ((e as CustomEvent<string>).detail !== 'home') flush(); };
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('lr:tab', onTabChange);
    return () => { document.removeEventListener('visibilitychange', onHide); window.removeEventListener('lr:tab', onTabChange); flush(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const picked = pickFocus({
    data, now, pastSunset, outMin: outMinToday, outGoal, waterToday, waterGoal, onTab, openMyDay,
    logWalk, addWater: quickAddWater, toggleHabit: toggleHabitById, completeTask,
    startFocus: (min) => { hapticTap(); startFocusPreset(min); onTab('focus'); },
    openAbout: () => { hapticTap(); openAboutYou(() => onTab('settings')); },
    experimentDone: () => {
      hapticSuccess();
      update((d) => { const e = d.about?.experiment; if (e && !e.done.includes(t)) e.done.push(t); });
      toast('Counted. Same again tomorrow.', () => update((d) => { const e = d.about?.experiment; if (e) e.done = e.done.filter((x) => x !== t); }));
    },
    experimentFinish: () => {
      hapticSuccess();
      update((d) => {
        const e = d.about?.experiment;
        if (!e || !d.about) return;
        d.about.experiments = [...(d.about.experiments ?? []), finishExperiment(d, e)];
        d.about.experiment = undefined;
      });
      openAboutYou(() => onTab('settings'));
    },
    openThenNow: () => {
      hapticTap();
      update((d) => { (d.about ??= {}).thenNowSeen = t.slice(0, 7); });
      openFold('mind-back');
      onTab('focus');
      window.setTimeout(() => document.getElementById('then-now')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 500);
    },
    goOut: (title, placeId) => {
      hapticSuccess();
      update((d) => {
        const s = d.settings.appPause ?? { enabled: false, apps: [], askAgainMin: 10 };
        s.outingSince = Date.now();
        s.outingTitle = title;
        s.outingFrom = 'today';
        d.settings.appPause = s;
        markVisitedById(d, placeId, t);
      });
      toast('Enjoy it. Tap "I\'m back" here when you return.');
    },
    fixHabit: (habitId, change) => {
      hapticSuccess();
      const before = data.habits.find((h) => h.id === habitId);
      if (!before) return;
      const prev = { tiny: before.tiny, at: before.at };
      update((d) => {
        const h = d.habits.find((x) => x.id === habitId);
        if (h) { if (change.tiny) h.tiny = change.tiny; if (change.at) h.at = change.at; }
        (d.about ??= {}).snoozed = { ...(d.about?.snoozed ?? {}), [`slip-${habitId}`]: t };
      });
      toast(change.tiny ? 'Added. Change it any time in Body.' : `Moved to ${change.at}. Change it any time in Body.`, () => {
        update((d) => {
          const h = d.habits.find((x) => x.id === habitId);
          if (h) { h.tiny = prev.tiny; h.at = prev.at; }
          if (d.about?.snoozed) delete d.about.snoozed[`slip-${habitId}`];
        });
      });
    },
    say: (msg) => toast(msg),
    openChapter: (lookBack) => { hapticTap(); openChapterCard(() => { requestPlansView('week'); onTab('plans'); }, lookBack); },
    markChapterSeen: () => update((d) => { const c = d.chapters.find((x) => !x.closedOn); if (c) c.clearSeen = true; }),
    doChapterStep: (step) => {
      const ch = currentChapter(data, t);
      if (!ch) return;
      hapticSuccess();
      update((d) => { const c = d.chapters.find((x) => x.id === ch.id); if (c) c.done = { ...(c.done ?? {}), [t]: step }; });
      toast('Nice. That counts for your chapter today.', () => {
        update((d) => { const c = d.chapters.find((x) => x.id === ch.id); if (c?.done) delete c.done[t]; });
      });
    },
    extra: [
      ...pauseTiles,
      // Morning launch: 20 seconds to sort what's left from before and pick today's wins.
      ...(launchDue(data, now) ? [{
        key: 'launch', label: 'Morning launch', icon: 'Sun' as IconName, score: 150,
        title: 'Pick today’s 3 wins',
        body: 'Twenty seconds: what would make today count? Then you’re clear for the day.',
        cta: 'Start', onAction: () => { hapticTap(); setRhythmOpen('morning'); },
      }] : []),
      // Evening wind-down: tick your wins, how you feel, then the screen goes away.
      ...(windDownDue(data, now) ? [{
        key: 'wind-down', label: 'Wind down', icon: 'MoonStars' as IconName, score: 150,
        title: (() => { const w = winsOn(data, t); const d = w.filter((x) => x.done).length; return w.length ? `${d} of ${w.length} wins today` : 'Close the day'; })(),
        body: 'A minute to look back: your wins, how you feel, time on the PC or TV. Then rest.',
        cta: 'Wind down', onAction: () => { hapticTap(); setRhythmOpen('evening'); },
      }] : []),
      // A low mood or energy today, or a low forecast: offer to make the day small.
      ...(lowDay ? [{
        key: 'rough-offer', label: 'Go easy', icon: 'Umbrella' as IconName, score: lowDay === 'forecast' ? 64 : 84,
        title: 'Rough day? Make it three small things',
        body: lowDay === 'forecast'
          ? 'Today might be a lower one. You can cut it down to three small things and let the rest wait.'
          : 'You said you feel low. Cut today down to three small things and let the rest wait.',
        cta: 'Make today small', onAction: openRoughDay,
      }] : []),
      ...(winToday ? [{
        key: 'win-remind', label: 'You did this', icon: 'Trophy' as IconName, score: lowDay === 'forecast' ? 50 : 77,
        title: winToday.text,
        body: `That was ${whenAgo(winToday.date, t)}. Hard days pass, and that was you.`,
        cta: 'See your wins', onAction: () => openWins(() => onTab('focus')),
      }] : []),
      // Once a month: the things you haven't used lately, with an offer to hide them.
      ...(dropReviewDue(data, t) ? [{
        key: 'drop-review', label: 'Monthly tidy', icon: 'Leaf' as IconName, score: 44,
        title: dropTitle(dropIdeas(data, t).length),
        body: 'Hide them to keep the app light. Nothing gets deleted, and you can bring them back any time.',
        cta: 'Have a look',
        onAction: () => {
          hapticTap();
          update((d) => { d.settings.dropReview = { ...d.settings.dropReview, seen: t.slice(0, 7) }; });
          openFold('set-features');
          onTab('settings');
          window.setTimeout(() => document.getElementById('drop-review')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 450);
        },
      }] : []),
      ...(bigThing && !bigThing.doneAt && !layout.includes('bigThing') ? [{
        key: 'big-thing', label: 'Your big thing', icon: 'Flame' as IconName, score: now.getHours() < 15 ? 130 : 75,
        title: bigThing.text,
        body: 'The one thing you picked for today. Everything else can wait.',
        cta: 'Done it',
        onAction: () => {
          hapticSuccess();
          update((d) => { if (d.settings.bigThing) d.settings.bigThing.doneAt = new Date().toISOString(); });
          setCelebrate((c) => c + 1);
          toast('That was the big one. Well done.', () => {
            update((d) => { if (d.settings.bigThing) d.settings.bigThing.doneAt = undefined; });
          });
        },
      }] : []),
      ...billsDue.filter((b) => b.daysUntil <= 1 && !curtainActive).slice(0, 1).map((b) => ({
        key: `bill-${b.id}`, label: 'Bill due', icon: 'Wallet' as IconName, score: 62,
        title: `${b.name} is due ${b.daysUntil === 0 ? 'today' : 'tomorrow'}`,
        body: `${money(b.amountCents, data.profile.currency)}. Pay it now and forget about it.`,
        cta: 'Open Money', onAction: () => onTab('money'),
      })),
      ...nudges.map((n) => ({
      key: n.id, label: 'Worth a moment', icon: n.icon, score: 57, title: n.title, body: n.body, cta: n.actionLabel,
      onAction: () => { if (n.dismissScope) dismissNudge(n.dismissScope); n.onAction(); },
    })),
    ],
  });
  const suggestions = picked.map((s) => ({ ...s, onAction: () => { tileLog.current.push({ key: s.key, took: true }); s.onAction(); } }));
  const glanceTab = pickGlanceTab(now, data.settings.contextMode);


  const streak = bestStreak(data);
  const streakGoal = [7, 14, 30, 60, 100, 200, 365].find((m) => m > streak) ?? streak + 100;
  const energyNow = energyToday(data);
  const weightProgress = (() => {
    const start = data.profile.startWeightKg ?? sortedWeighIns[0]?.kg;
    const goal = data.profile.goalWeightKg;
    if (weight === null || start === undefined) return 0;
    // No goal set: show progress toward a 10% change from where you started.
    if (goal === undefined || start === goal) return Math.max(0, Math.min(1, Math.abs(start - weight) / (start * 0.1)));
    return Math.max(0, Math.min(1, (start - weight) / (start - goal)));
  })();

  const heroRings: HeroRing[] = ([
    ...(!curtainActive
      ? [{
          key: 'spend',
          celebrate: false, // starts the month full, so closing isn't a win
          label: 'Safe to spend',
          color: 'var(--ring-money)',
          value: safeSummary.source === 'unset' || safeSummary.limit <= 0 ? 0 : safeSummary.remaining / safeSummary.limit,
          text: safeSummary.source === 'unset'
            ? 'Set up'
            : <><AnimatedNumber value={safeSummary.dailySafe / 100} currency={data.profile.currency} /><small>/day</small></>,
          sub: safeSummary.source === 'unset' ? 'add a budget in Money' : `${daysLeft} day${daysLeft === 1 ? '' : 's'} left this month`,
          onClick: () => { hapticTap(); onTab('money'); },
        }]
      : []),
    {
      key: 'habits',
      label: 'Habits',
      color: 'var(--ring-habits)',
      value: habits.length ? done / habits.length : 0,
      text: <><AnimatedNumber value={done} /><small>/{habits.length} done</small></>,
      onClick: () => { hapticTap(); onTab('health'); },
    },
    {
      key: 'outside',
      label: 'Outside',
      color: 'var(--ring-outside)',
      value: outMinToday / outGoal,
      text: <><AnimatedNumber value={outMinToday} /><small>/{outGoal} min</small></>,
      onClick: () => { hapticTap(); onTab('life'); },
    },
  ] as HeroRing[]).filter((r) => ringOn(data, r.key));

  const slimRings = [
    { key: 'water', value: waterToday / waterGoal, color: '#3aa6e0', label: 'Water', text: <><AnimatedNumber value={waterToday} /><small>/{waterGoal}</small></>, onClick: quickAddWater },
    { key: 'weight', value: weightProgress, color: 'var(--good)', label: 'Weight', text: weight !== null ? <AnimatedNumber value={weight} decimals={1} /> : '—', onClick: () => { hapticTap(); onTab('health'); } },
    { key: 'streak', value: streak / streakGoal, color: 'var(--sand)', label: 'Streak', text: <><AnimatedNumber value={streak} /><small>d</small></>, onClick: () => { hapticTap(); onTab('health'); } },
    { key: 'energy', celebrate: false, value: (energyNow ?? 0) / 5, color: '#8b6cf0', label: 'Energy', text: energyNow !== null ? <><AnimatedNumber value={energyNow} decimals={1} /><small>/5</small></> : 'Log', onClick: () => { hapticTap(); setEnergyOpen(true); } },
  ].filter((r) => ringOn(data, r.key));
  const evening = pastSunset || now.getHours() >= 18;

  // One card on Today. While editing, every card shows, even ones that are
  // waiting for the evening or tucked away, so you can see what you're moving.
  const renderWidget = (id: TodayWidgetId, preview: boolean): ReactNode => {
    switch (id) {
      case 'place': return <PlaceSwitch />;
      case 'focus': return <FocusHero key={data.settings.contextMode} suggestions={suggestions} rings={heroRings} onOpenDay={openMyDay} onShown={setHeroTitle} onSkip={(key) => tileLog.current.push({ key, took: false })} />;
      case 'bigThing': return <BigThingCard onDone={() => setCelebrate((c) => c + 1)} skipTitle={skipTitle} />;
      case 'nextUp':
        if (curtainActive && !preview) return null;
        return <LaterTodayCard onToggleHabit={toggleHabitById} onCompleteTask={completeTask} onReopenTask={reopenTask} onOpenDay={openMyDay} onTab={onTab} limit={isDesktop ? 4 : 3} skipTitle={skipTitle} />;
      case 'glance': return !(on('meals') || on('life.outside') || on('money.bills')) ? null : <GlanceLine tab={glanceTab} hideMoney={curtainActive} onTab={onTab} />;
      case 'rings': return slimRings.length ? <SlimRingRow rings={slimRings} /> : null;
      case 'week': return <WeekGlanceCard />;
      case 'spend':
        if (curtainActive && !preview) return null;
        return <MonthSpendCard onTab={onTab} />;
      case 'tonight': return <TonightCard onTab={onTab} />;
      case 'energy': return <EnergyQuestCard />;
      case 'water': return <WaterCard />;
      case 'sleep': return <SleepCard />;
      case 'reading': return <ReadingCard />;
      case 'timeBack': return <TimeBackCard compact />;
      case 'daySeal':
        if (!evening && !preview) return null;
        return <DaySealCard pastSunset={pastSunset} nowHour={now.getHours()} />;
      default: return null;
    }
  };

  // A chapter goal reached by living since last time: save it and cheer, once.
  const chapterOn = featureOn(data, 'plans.chapters');
  const newlyReached = chapterOn && hasNewlyReached(data, t);
  useEffect(() => {
    if (!newlyReached) return;
    const c = data.chapters.find((x) => !x.closedOn);
    if (!c) return;
    const fresh = goalStates(data, c, t).filter((g) => g.value >= g.goal.target && !c.reached?.[g.goal.id]);
    const before = Object.keys(c.reached ?? {}).length;
    update((d) => { recordReached(d, t); });
    if (!fresh.length) return;
    const n = chapterNumber(data, c);
    const nowStars = before + fresh.length;
    hapticSuccess();
    setCelebrate((x) => x + 1);
    toast(!c.clearedOn && nowStars >= TO_CLEAR
      ? `Chapter ${n} cleared ${starText(nowStars)} Chapter ${n + 1} is open.`
      : `Goal reached ${starText(nowStars)} ${fresh[0].label}.`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [newlyReached]);

  // Your chapter sits under the greeting while it runs (it takes the place of your "why").
  const chapterLine = (() => {
    if (!featureOn(data, 'plans.chapters')) return null;
    const ended = endedChapter(data, t);
    if (ended) return { title: ended.title, meta: 'time to look back', stars: '', ended: true };
    const c = currentChapter(data, t);
    if (!c) return null;
    const w = chapterWeek(c, t);
    const stars = goalStates(data, c, t).filter((g) => g.done).length;
    return { title: c.title, meta: `Chapter ${chapterNumber(data, c)} · week ${w.week} of ${w.weeks}`, stars: starText(stars), ended: false };
  })();

  return (
    <SkyScope style={{ width: '100%', maxWidth: compact ? 'none' : 'var(--today-max)', margin: '0 auto' }}>
      <Stagger style={{ display: 'flex', flexDirection: 'column', gap: compact ? 10 : 'var(--page-gap)' }}>
        {/* Header */}
        <StaggerItem>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
            <div style={{ minWidth: 0, flex: 1 }}>
              <p className="eyebrow" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {prettyDate(t)} · {partOfDay(now)}
                {dayNum !== null && <span style={{ color: 'var(--sand)', marginLeft: 6 }}>· Day {dayNum}</span>}
              </p>
              <h1 className="lr-page-title" style={{ marginTop: 2 }}>
                {isDesktop ? `${greeting()}, ${data.profile.name || 'friend'}` : `Hi, ${data.profile.name || 'friend'}`}
              </h1>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
              {isDesktop && onOpenPalette && (
                <button
                  type="button"
                  onClick={onOpenPalette}
                  className="press"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 8,
                    height: 36,
                    padding: '0 12px',
                    borderRadius: 'var(--r-sm)',
                    background: 'var(--surface-tint)',
                    border: '1px solid var(--line)',
                    color: 'var(--text-secondary)',
                    fontSize: 12,
                  }}
                >
                  <Icon name="Search" size={14} />
                  <span>Search…</span>
                  <kbd
                    style={{
                      fontSize: 11,
                      padding: '1px 6px',
                      borderRadius: 6,
                      background: 'var(--surface-solid)',
                      border: '1px solid var(--line)',
                      color: 'var(--text-muted)',
                      fontFamily: 'inherit',
                    }}
                  >
                    Ctrl+K
                  </kbd>
                </button>
              )}
              {!isDesktop && plansFromToday && (
                // When Plans has no place in the bottom bar, it opens from here.
                <HeaderButton icon="CalendarCheck" label="Plans" onClick={() => onTab('plans')} />
              )}
              {!rough && !editing && (
                <HeaderButton icon="Umbrella" label="Rough day? Make today three small things" onClick={openRoughDay} />
              )}
              <HeaderButton icon="Sliders" label={editing ? 'Done editing Today' : 'Edit Today'} pressed={editing} onClick={() => setEditing((v) => !v)} />
              {!isDesktop && <HeaderButton icon="Settings" label="Settings" onClick={() => onTab('settings')} />}
            </div>
          </div>
          {chapterLine ? (
            <button
              type="button"
              className="press lr-today-chapter"
              onClick={() => { hapticTap(); openChapterCard(() => { requestPlansView('week'); onTab('plans'); }, chapterLine.ended); }}
              title={`${chapterLine.title} · ${chapterLine.meta}`}
            >
              <Icon name="Compass" size={13} style={{ flexShrink: 0 }} />
              <span>{chapterLine.title}</span>
              {chapterLine.stars && <small className="lr-today-chapter-stars">{chapterLine.stars}</small>}
              {(isDesktop || chapterLine.ended) && <small>· {chapterLine.meta}</small>}
            </button>
          ) : data.baseline?.why && (
            <p
              style={{
                fontSize: 12,
                fontStyle: 'italic',
                color: 'var(--sand)',
                marginTop: 4,
                lineHeight: 1.4,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
              title={data.baseline.why}
            >
              “{data.baseline.why}”
            </p>
          )}
          <DayLine />
        </StaggerItem>

        {/* Soft curtain banner (after digital sunset) */}
        {curtainActive && !editing && (
          <StaggerItem>
            <Card style={{ padding: '14px 18px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', background: 'var(--surface-tint)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <Icon name="MoonStars" size={18} style={{ color: 'var(--sand)' }} />
                <p style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
                  Evening mode — Money &amp; Plans tucked away till morning.
                </p>
              </div>
              <Button variant="ghost" style={{ padding: '5px 12px', fontSize: 12 }} onClick={() => setCurtainLifted(true)}>
                Peek anyway
              </Button>
            </Card>
          </StaggerItem>
        )}

        {rough && !editing && (
          <StaggerItem>
            {/* On a wide screen the three things and your wins sit side by side, so the width is used. */}
            <div className={roughOnly && isDesktop ? 'lr-rough-pair' : 'lr-rough-stack'}>
              <RoughDayCard showingAll={!roughOnly} onAllDone={() => setCelebrate((c) => c + 1)} />
              {roughOnly && <WinsReminderCard onOpenWins={() => openWins(() => onTab('focus'))} />}
            </div>
          </StaggerItem>
        )}

        {roughOnly && !editing ? null : editing ? (
          <TodayEditor
            list={layout}
            mine={cleanList(data.settings.todayLayout?.mine)}
            onSaveMine={(list) => {
              update((d) => { d.settings.todayLayout = { ...d.settings.todayLayout, mine: list }; });
              toast('Saved. Find it under Layouts as “Mine”.');
            }}
            onChange={saveLayout}
            onReset={resetLayout}
            onDone={() => setEditing(false)}
            render={(id) => renderWidget(id, true)}
            available={shownCard}
          />
        ) : isDesktop ? (
          <StaggerItem>
            <div className="lr-today-grid" style={{ gridTemplateColumns: `repeat(${wideCols}, minmax(0, 1fr))` }}>
              {wideCells(layout.filter((id) => renderWidget(id, false) !== null), wideCols).map((cell) => (
                <div
                  key={cell.ids.join('+')}
                  className={cell.ids.length > 1 ? 'lr-today-stack' : 'lr-today-cell'}
                  style={{ gridColumn: cell.size === 'full' ? '1 / -1' : cell.span ? `span ${cell.span}` : undefined }}
                >
                  {cell.ids.map((id) => <HoldToEdit key={id} className="lr-today-slot" onHold={startEditing}>{renderWidget(id, false)}</HoldToEdit>)}
                </div>
              ))}
            </div>
          </StaggerItem>
        ) : (
          layout.map((id) => {
            const node = renderWidget(id, false);
            return node === null ? null : <StaggerItem key={id}><HoldToEdit onHold={startEditing}>{node}</HoldToEdit></StaggerItem>;
          })
        )}

        {!editing && !roughOnly && layout.length === 0 && (
          <button type="button" className="card press lr-edit-empty" onClick={() => { hapticTap(); setEditing(true); }}>
            Today is empty. Tap to add some cards back.
          </button>
        )}

        <EnergySheet open={energyOpen} onClose={() => setEnergyOpen(false)} />
        <RoughDaySheet />
        <MorningLaunchSheet open={rhythmOpen === 'morning'} onClose={() => setRhythmOpen(null)} />
        <WindDownSheet open={rhythmOpen === 'evening'} onClose={() => setRhythmOpen(null)} />
        <Celebration trigger={celebrate} />
        <SeasonalTouch />
      </Stagger>
    </SkyScope>
  );
}

// ==================== Water Stat Tile (with direct +1 tap) ====================
// ==================== Done for the Day Seal (Press-and-Hold) ====================
function DaySealHoldButton({ onComplete, reduced }: { onComplete: () => void; reduced: boolean }) {
  const [holding, setHolding] = useState(false);
  const [progress, setProgress] = useState(0);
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

  const finish = () => {
    stopRaf();
    setHolding(false);
    setProgress(1);
    setHint(false);
    hapticSuccess();
    onComplete();
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return;
    if (reduced) {
      finish();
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
        finish();
        return;
      }
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
  };

  const cancel = (showHint: boolean) => {
    const wasHolding = holding;
    stopRaf();
    setHolding(false);
    setProgress(0);
    if (showHint && wasHolding) {
      setHint(true);
      if (hintTimerRef.current !== null) window.clearTimeout(hintTimerRef.current);
      hintTimerRef.current = window.setTimeout(() => setHint(false), 1800);
    }
  };

  const r = 7;
  const c = 2 * Math.PI * r;

  return (
    <button
      type="button"
      onPointerDown={handlePointerDown}
      onPointerUp={() => cancel(true)}
      onPointerLeave={() => cancel(false)}
      onPointerCancel={() => cancel(false)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          finish();
        }
      }}
      style={{
        position: 'relative',
        overflow: 'hidden',
        borderRadius: 'var(--r-pill)',
        padding: '9px 18px',
        minHeight: 40,
        fontSize: 13,
        fontWeight: 500,
        background: 'var(--accent)',
        color: 'var(--accent-contrast)',
        boxShadow: 'var(--shadow-card)',
        display: 'inline-flex',
        alignItems: 'center',
        gap: 8,
        userSelect: 'none',
        touchAction: 'none',
        cursor: 'pointer',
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
      <svg width="16" height="16" viewBox="0 0 18 18" style={{ position: 'relative', transform: 'rotate(-90deg)', flexShrink: 0 }} aria-hidden>
        <circle cx="9" cy="9" r={r} fill="none" stroke="rgba(255,255,255,0.3)" strokeWidth="2" />
        <circle cx="9" cy="9" r={r} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - progress)} />
      </svg>
      <span style={{ position: 'relative', whiteSpace: 'nowrap' }}>
        {holding ? 'Sealing…' : hint ? 'Hold to seal' : reduced ? 'Seal the day' : 'Hold to seal'}
      </span>
    </button>
  );
}

function DaySealCard({ pastSunset, nowHour }: { pastSunset: boolean; nowHour: number }) {
  const { data, update } = useStore();
  const toast = useToast();
  const reduced = useReducedMotion();
  const t = todayISO();
  const sealed = data.seals.find((s) => s.date === t);
  const [expandedEarly, setExpandedEarly] = useState(false);

  if (sealed) {
    return (
      <StaggerItem>
        <Card style={{ padding: '16px 20px', display: 'flex', alignItems: 'center', gap: 14 }}>
          <motion.span
            initial={{ scale: 0, rotate: -30 }}
            animate={{ scale: 1, rotate: 0 }}
            transition={springSoft}
            style={{
              width: 40,
              height: 40,
              borderRadius: 'var(--r-sm)',
              flexShrink: 0,
              background: 'var(--good-soft)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Icon name="Check" size={20} style={{ color: 'var(--good)' }} />
          </motion.span>
          <div>
            <p style={{ fontSize: 14, fontWeight: 500 }}>The day is sealed.</p>
            <p style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 1 }}>{sealed.summary}</p>
          </div>
        </Card>
      </StaggerItem>
    );
  }

  // Offer to close the day an hour before your digital sunset (never before 19:00), not as soon as it's evening.
  const sunsetMin = parseHHMM(data.settings.sunsetTime) ?? 22 * 60;
  const nowMinOfDay = nowHour * 60 + new Date().getMinutes();
  const isEvening = nowMinOfDay >= Math.max(19 * 60, sunsetMin - 60) || pastSunset || expandedEarly;
  if (!isEvening) {
    return (
      <StaggerItem>
        <div
          className="card"
          style={{
            padding: '11px 16px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            background: 'var(--surface-tint)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--text-muted)', fontSize: 12 }}>
            <Icon name="MoonStars" size={15} style={{ color: 'var(--sand)' }} />
            <span>Done for the day?</span>
          </div>
          <Button variant="ghost" style={{ padding: '5px 12px', fontSize: 12 }} onClick={() => { hapticTap(); setExpandedEarly(true); }}>
            Wrap up early
          </Button>
        </div>
      </StaggerItem>
    );
  }

  const habitsDone = habitsToday(data).filter((h) => checkedOn(data, h.id, t)).length;
  const tasksDone = data.tasks.filter((x) => x.done && x.date === t).length;
  const outMin = data.outdoor.filter((o) => o.date === t).reduce((s, o) => s + o.minutes, 0);
  // Only what you did, never a row of zeros.
  const doneBits = [
    habitsDone > 0 ? `${habitsDone} habit${habitsDone === 1 ? '' : 's'}` : null,
    outMin > 0 ? `${outMin} min outside` : null,
    tasksDone > 0 ? `${tasksDone} task${tasksDone === 1 ? '' : 's'} done` : null,
  ].filter(Boolean);
  const summary = doneBits.length > 0 ? doneBits.join(' · ') : 'A quiet day. That counts too.';

  const seal = () => {
    update((d) => {
      d.seals = d.seals.filter((s) => s.date !== t);
      d.seals.push({ date: t, sealedAt: new Date().toISOString(), summary });
    });
    toast('Sealed. The evening is yours.');
  };

  return (
    <StaggerItem>
      <Card style={{ padding: '16px 20px', display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
        <span
          style={{
            width: 40,
            height: 40,
            borderRadius: 'var(--r-sm)',
            flexShrink: 0,
            background: 'var(--sand-soft)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Icon name="MoonStars" size={20} style={{ color: 'var(--sand)' }} />
        </span>
        <div style={{ flex: 1, minWidth: 160 }}>
          <p style={{ fontSize: 14, fontWeight: 500 }}>Done for the day?</p>
          <p style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 1 }}>{summary}</p>
        </div>
        <DaySealHoldButton reduced={Boolean(reduced)} onComplete={seal} />
      </Card>
    </StaggerItem>
  );
}

function partOfDay(now: Date): string {
  const h = now.getHours();
  if (h < 5) return 'Night';
  if (h < 12) return 'Morning';
  if (h < 18) return 'Afternoon';
  if (h < 22) return 'Evening';
  return 'Night';
}

function bestStreak(data: Parameters<typeof habitStreak>[0]): number {
  return data.habits.reduce((max, h) => Math.max(max, habitStreak(data, h.id)), 0);
}

// ==================== Nudge engine ====================
interface Nudge {
  id: string;
  icon: IconName;
  tone?: 'sand' | 'good';
  title: string;
  body: string;
  actionLabel: string;
  onAction: () => void;
  dismissScope?: string;
}

const isSunday = (now: Date): boolean => now.getDay() === 0;

const dismissedIn = (scope: string): boolean => {
  try { return sessionStorage.getItem(`lr-nudge-${scope}`) === '1'; } catch { return false; }
};
const dismissNudge = (scope: string): void => {
  try { sessionStorage.setItem(`lr-nudge-${scope}`, '1'); } catch { /* private mode */ }
};

function computeNudges(data: AppData, now: Date, onTab: (t: TabId) => void): Nudge[] {
  const out: Nudge[] = [];
  const t = todayISO();
  const goal = data.settings.outdoorGoalMin;
  const weekOf = reviewWeekOf(now);

  if (isSunday(now) || (now.getDay() === 1 && now.getHours() < 11)) {
    const reviewed = data.reviews.some((r) => r.weekOf === weekOf);
    if (!reviewed && !dismissedIn(`review-${weekOf}`)) {
      out.push({
        id: 'sunday-review',
        icon: 'Clock',
        title: isSunday(now) ? 'Sunday review pending' : "The week isn't closed yet",
        body: isSunday(now)
          ? 'Five quiet minutes to look back before the week turns. Wins, slips, one focus.'
          : 'Sunday slipped by. Take five minutes now and close the week properly.',
        actionLabel: 'Open review',
        onAction: () => { requestPlansView('week'); onTab('plans'); },
        dismissScope: `review-${weekOf}`,
      });
    }
  }

  if (goal > 0 && data.settings.outsideNotify && now.getHours() >= 14 && now.getHours() < 20) {
    const mins = data.outdoor.filter((o) => o.date === t).reduce((s, o) => s + o.minutes, 0);
    if (mins < goal && !dismissedIn(`outside-${t}`)) {
      const left = goal - mins;
      const days = lastNDays(7).map((d) =>
        data.outdoor.filter((o) => o.date === d).reduce((s, o) => s + o.minutes, 0) >= goal);
      const hit7 = days.filter(Boolean).length;
      out.push({
        id: 'outside-goal',
        icon: 'Walk',
        tone: 'sand',
        title: mins === 0 ? 'You haven’t been outside yet today.' : `${left} min of outside left today.`,
        body: hit7 >= 5
          ? `You hit your outside goal ${hit7} of the last 7 days — today’s ${left} min keeps the streak honest.`
          : 'Fresh air is the cheapest reset there is. A short loop around the block counts.',
        actionLabel: 'Log time outside',
        onAction: () => onTab('life'),
        dismissScope: `outside-${t}`,
      });
    }
  }

  return out.slice(0, 1);
}


// How many columns Today uses on a wide screen.
function useWideCols(): number {
  const q = '(min-width: 1181px)';
  const [wide, setWide] = useState(() => typeof window !== 'undefined' && window.matchMedia(q).matches);
  useEffect(() => {
    const mq = window.matchMedia(q);
    const on = () => setWide(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return wide ? 3 : 2;
}

/** "3 things you haven't used in a month" */
const dropTitle = (n: number) => (n === 1 ? 'One thing you haven’t used in a month' : `${n} things you haven’t used in a month`);
