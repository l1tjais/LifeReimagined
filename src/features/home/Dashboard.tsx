import { useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { useStore } from '../../lib/store';
import { requestPlansView, useUI } from '../../lib/ui';
import { addDays, greeting, isPastSunset, prettyDate, todayISO, lastNDays, reviewWeekOf } from '../../lib/date';
import { money, uid } from '../../lib/format';
import { DEFAULT_DASHBOARD_CARDS } from '../../lib/seed';
import {
  checkedOn, daysLeftInMonth, daysSinceStart, doneCountToday, energyToday, habitsToday,
  habitStreak, latestWeight, monthlySafeSummary, tasksToday, upcomingBills,
} from '../../lib/selectors';
import { DEFAULT_COORDS, formatHHMM, solarTimes } from '../../lib/solar';
import { requestReview } from '../../lib/deeplink';
import { startFocusPreset } from '../life/Life';
import type { AppData, DashboardCards, Habit } from '../../types';
import { ContextCard, EnergyQuestCard } from '../energy/EnergyQuest';
import { AnimatedNumber, Celebration } from '../../ui/Animate';
import { WeekGlanceCard } from './WeekGlanceCard';
import { FocusHero, LaterTodayCard, MonthSpendCard, RingTile, TonightCard, pickFocus } from './TodayFocus';
import type { HeroRing } from './TodayFocus';
import { EnergySheet } from '../energy/EnergyLog';
import { useAddEffect } from '../../lib/useAddEffect';
import { Button, Card, Chip, Icon, Sparkline, Toggle } from '../../ui/bits';
import type { IconName } from '../../ui/bits';
import { Sheet } from '../../ui/Sheet';
import { Stagger, StaggerItem, springControl, springSoft } from '../../ui/motion';
import { useToast } from '../../ui/Toast';
import { useIsDesktop } from '../../app/Shell';
import type { TabId } from '../../app/Shell';
import type { AddTarget } from '../../ui/AddMenu';
import { hapticSuccess, hapticTap, hapticTick, useIsCompact } from '../../lib/native';

const CARD_TOGGLES: { key: keyof DashboardCards; label: string; desc: string }[] = [
  { key: 'nextUp', label: 'Later today', desc: 'What is still ahead today: habits, meals and tasks.' },
  { key: 'vitals', label: 'Ring cards', desc: 'Water, weight, best streak and energy rings.' },
  { key: 'weekGlance', label: 'Week at a glance', desc: '7-day outdoor, energy, and screen chart.' },
  { key: 'monthSpend', label: 'This month', desc: 'Where your money went this month.' },
  { key: 'tonight', label: 'Tonight', desc: 'Tonight’s planned dinner.' },
  { key: 'energyQuest', label: 'Daily energy quest', desc: 'Your daily check-in ring and 7-day trail.' },
  { key: 'weight', label: 'Weight journey', desc: 'Baseline progress or trend sparkline.' },
  { key: 'daySeal', label: 'Done-for-the-day seal', desc: 'Evening closing ritual with hold-to-seal.' },
];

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
  const ui = useUI();

  const now = new Date();
  const t = todayISO();
  const pastSunset = isPastSunset(data.settings.sunsetTime, now);
  const habits = habitsToday(data);
  const done = doneCountToday(data);
  const weight = latestWeight(data);
  const safeSummary = monthlySafeSummary(data);
  const daysLeft = daysLeftInMonth();
  const billsDue = upcomingBills(data, 5);
  const tasks = tasksToday(data);
  const dayNum = daysSinceStart(data);

  const cards: DashboardCards = { ...DEFAULT_DASHBOARD_CARDS, ...data.settings.dashboardCards };
  const [customizeOpen, setCustomizeOpen] = useState(false);

  const nudges = computeNudges(data, now, onTab);

  // Global "add" targeting energy opens the check-in sheet right here on home.
  const [energyOpen, setEnergyOpen] = useState(false);
  const [celebrate, setCelebrate] = useState(0);
  useAddEffect((target) => { if (target === 'energy') setEnergyOpen(true); });

  const outMinToday = data.outdoor.filter((o) => o.date === t).reduce((s, o) => s + o.minutes, 0);
  const outGoal = data.settings.outdoorGoalMin || 20;
  const waterToday = data.water.filter((w) => w.date === t).reduce((s, w) => s + w.glasses, 0);
  const waterGoal = data.settings.waterGoal || 8;

  const cardPad = compact ? 15 : 20;

  // Quick actions with Undo & native haptics
  const quickLogWalk = () => {
    hapticTap();
    const entry = { id: uid(), date: t, minutes: 20, kind: 'walk' as const };
    update((d) => { d.outdoor.push(entry); });
    toast('+20 min outside — nice one', () => {
      update((d) => { d.outdoor = d.outdoor.filter((o) => o.id !== entry.id); });
    });
  };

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
    const entry = { id: uid(), habitId: h.id, date: t };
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

  const mode = data.settings.contextMode;
  const isHome = mode === 'home';
  const isOutdoors = mode === 'outdoors';
  const isWork = mode === 'work';
  const isCommute = mode === 'commute';
  const [curtainLifted, setCurtainLifted] = useState(false);
  const curtainActive = pastSunset && data.settings.softCurtainEnabled && !curtainLifted;

  const sortedWeighIns = data.weighIns.slice().sort((a, b) => a.date.localeCompare(b.date));
  const weightSeriesPts = sortedWeighIns.slice(-10).map((w) => w.kg);

  const quickActions: { label: string; icon: IconName; fn: () => void }[] = isOutdoors
    ? [
        { label: 'Log 20m walk', icon: 'Walk', fn: quickLogWalk },
        { label: '+1 glass water', icon: 'GlassFilled', fn: quickAddWater },
        { label: 'Walk tracker', icon: 'Sun', fn: () => { hapticTap(); onTab('life'); } },
      ]
    : isWork
      ? [
          { label: 'Start 25m focus', icon: 'Clock', fn: () => { hapticTap(); startFocusPreset(25); onTab('life'); } },
          { label: 'Add task', icon: 'CalendarCheck', fn: () => { hapticTap(); ui.openAdd('task' as AddTarget); } },
          { label: '+1 glass water', icon: 'GlassFilled', fn: quickAddWater },
          { label: 'Log energy', icon: 'Battery4', fn: () => { hapticTap(); setEnergyOpen(true); } },
        ]
      : [
          { label: 'Log 20m walk', icon: 'Walk', fn: quickLogWalk },
          { label: '+1 glass water', icon: 'GlassFilled', fn: quickAddWater },
          { label: 'Add expense', icon: 'Wallet', fn: () => { hapticTap(); ui.openAdd('expense' as AddTarget); } },
          { label: 'Add task', icon: 'CalendarCheck', fn: () => { hapticTap(); ui.openAdd('task' as AddTarget); } },
          { label: 'Log energy', icon: 'Battery4', fn: () => { hapticTap(); setEnergyOpen(true); } },
        ];

  const weightSub = (() => {
    const goal = data.profile.goalWeightKg;
    if (weight !== null && goal !== undefined && goal > 0) {
      const diff = weight - goal;
      if (Math.abs(diff) < 0.15) return 'at your goal';
      return `${Math.abs(diff).toFixed(1)} kg ${diff > 0 ? 'to goal' : 'past goal'}`;
    }
    return weightTrend(data);
  })();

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
    requestPlansView('myday');
    onTab('plans');
  };

  const suggestions = pickFocus({
    data, now, pastSunset, outMin: outMinToday, outGoal, waterToday, waterGoal, onTab,
    logWalk, addWater: quickAddWater, toggleHabit: toggleHabitById, completeTask,
  });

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

  const heroRings: HeroRing[] = [
    ...(!curtainActive
      ? [{
          key: 'spend',
          label: 'Safe to spend',
          color: '#5fd09d',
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
      color: 'color-mix(in oklab, var(--accent) 55%, white)',
      value: habits.length ? done / habits.length : 0,
      text: <>{done}<small>/{habits.length} done</small></>,
      onClick: () => { hapticTap(); onTab('health'); },
    },
    {
      key: 'outside',
      label: 'Outside',
      color: '#ffb86b',
      value: outMinToday / outGoal,
      text: <>{outMinToday}<small>/{outGoal} min</small></>,
      onClick: () => { hapticTap(); onTab('life'); },
    },
  ];

  return (
    <div style={{ width: '100%', maxWidth: compact ? 'none' : 'var(--today-max)', margin: '0 auto' }}>
      <Stagger style={{ display: 'flex', flexDirection: 'column', gap: compact ? 10 : 'var(--page-gap)' }}>
        {/* Header */}
        <StaggerItem>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
            <div style={{ minWidth: 0, flex: 1 }}>
              <p className="eyebrow">
                {prettyDate(t)}
                {dayNum !== null && <span style={{ color: 'var(--sand)', marginLeft: 6 }}>· Day {dayNum}</span>}
              </p>
              <h1 style={{ fontSize: compact ? 23 : 26, fontWeight: 500, letterSpacing: '-0.02em', marginTop: 2 }}>
                {greeting()}, {data.profile.name || 'friend'}
              </h1>
              {data.baseline?.why && (
                <p
                  style={{
                    fontSize: 12.5,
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
                    borderRadius: 12,
                    background: 'var(--surface-tint)',
                    border: '1px solid var(--line)',
                    color: 'var(--text-secondary)',
                    fontSize: 12.5,
                  }}
                >
                  <Icon name="Search" size={14} />
                  <span>Search…</span>
                  <kbd
                    style={{
                      fontSize: 10.5,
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
              <motion.button
                type="button"
                onClick={() => { hapticTap(); setCustomizeOpen(true); }}
                whileTap={{ scale: 0.92 }}
                aria-label="Customize Today"
                title="Customize Today"
                className="press"
                style={{
                  width: isDesktop ? 36 : 40,
                  height: isDesktop ? 36 : 40,
                  borderRadius: 12,
                  background: 'var(--surface-tint)',
                  border: '1px solid var(--line)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: 'var(--text-secondary)',
                }}
              >
                <Icon name="Sliders" size={18} />
              </motion.button>
              {!isDesktop && (
                <motion.button
                  type="button"
                  onClick={() => { hapticTap(); onTab('settings'); }}
                  whileTap={{ scale: 0.92 }}
                  aria-label="Settings"
                  title="Settings"
                  className="press"
                  style={{
                    width: 40,
                    height: 40,
                    borderRadius: 12,
                    background: 'var(--surface-tint)',
                    border: '1px solid var(--line)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: 'var(--text-secondary)',
                  }}
                >
                  <Icon name="Settings" size={18} />
                </motion.button>
              )}
            </div>
          </div>
        </StaggerItem>

        {/* One focus: "Do this now" with nested rings */}
        <StaggerItem>
          <FocusHero suggestions={suggestions} rings={heroRings} onOpenDay={openMyDay} />
        </StaggerItem>

        {/* Soft curtain banner (after digital sunset) */}
        {curtainActive && (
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

        {/* Later today + ring tiles */}
        {((cards.nextUp && !curtainActive) || cards.vitals) && (
          <StaggerItem>
            <div className="lr-today-row2" style={cards.nextUp && !curtainActive && cards.vitals ? undefined : { gridTemplateColumns: '1fr' }}>
              {cards.nextUp && !curtainActive && (
                <LaterTodayCard
                  onToggleHabit={toggleHabitById}
                  onCompleteTask={completeTask}
                  onOpenDay={openMyDay}
                  onTab={onTab}
                />
              )}
              {cards.vitals && (
                <div className="lr-ringtiles">
                  <RingTile
                    value={waterToday / waterGoal}
                    color="#3aa6e0"
                    label="Water"
                    text={<>{waterToday}<small>/{waterGoal}</small></>}
                    sub={waterToday >= waterGoal ? 'goal met' : 'tap for +1 glass'}
                    onClick={quickAddWater}
                  />
                  <RingTile
                    value={weightProgress}
                    color="var(--good)"
                    label="Weight"
                    text={weight !== null ? <>{weight.toFixed(1)}<small> kg</small></> : 'Log'}
                    sub={weightSub}
                    onClick={() => { hapticTap(); onTab('health'); }}
                  />
                  <RingTile
                    value={streak / streakGoal}
                    color="var(--sand)"
                    label="Best streak"
                    text={<>{streak}<small> days</small></>}
                    sub={`${streakGoal - streak} to ${streakGoal}`}
                    onClick={() => { hapticTap(); onTab('health'); }}
                  />
                  <RingTile
                    value={(energyNow ?? 0) / 5}
                    color="#8b6cf0"
                    label="Energy"
                    text={energyNow !== null ? <>{energyNow}<small>/5</small></> : 'Check in'}
                    sub={energyNow !== null ? 'today' : 'how do you feel?'}
                    onClick={() => { hapticTap(); setEnergyOpen(true); }}
                  />
                  {!curtainActive && billsDue.length > 0 && (
                    <button type="button" className="lr-billnote press" onClick={() => { hapticTap(); onTab('money'); }}>
                      <Icon name="Clock" size={15} style={{ color: 'var(--sand)', flexShrink: 0 }} />
                      <span style={{ flex: 1, minWidth: 0 }}>
                        {billsDue[0].name} {billsDue[0].daysUntil === 0 ? 'is due today' : billsDue[0].daysUntil === 1 ? 'is due tomorrow' : `is due in ${billsDue[0].daysUntil} days`}
                        {billsDue.length > 1 && <span style={{ color: 'var(--text-muted)' }}> · +{billsDue.length - 1} more</span>}
                      </span>
                      <b className="num">{money(billsDue[0].amountCents, data.profile.currency)}</b>
                    </button>
                  )}
                </div>
              )}
            </div>
          </StaggerItem>
        )}

        {/* Week chart, this month's spending, tonight's dinner */}
        {((cards.weekGlance && !curtainActive) || (cards.monthSpend && !curtainActive) || cards.tonight) && (
          <StaggerItem>
            <div className="lr-today-row3">
              {cards.weekGlance && !curtainActive && <WeekGlanceCard />}
              {cards.monthSpend && !curtainActive && <MonthSpendCard onTab={onTab} />}
              {cards.tonight && <TonightCard onTab={onTab} />}
            </div>
          </StaggerItem>
        )}

        {/* Nudge engine: gentle prompts, one at a time */}
        {nudges.map((n) => (
          <StaggerItem key={n.id}>
            <NudgeBanner
              icon={n.icon}
              tone={n.tone}
              title={n.title}
              body={n.body}
              actionLabel={n.actionLabel}
              onAction={n.onAction}
              dismissScope={n.dismissScope}
            />
          </StaggerItem>
        ))}

        {/* Where are you right now? (Living Context) */}
        <ContextCard />
        {(isOutdoors || isWork || isCommute) && (
          <ModeSpotlightCard
            mode={mode}
            outMin={outMinToday}
            outGoal={outGoal}
            openTaskCount={tasks.length}
            onQuickWalk={quickLogWalk}
            onTab={onTab}
            cardPad={cardPad}
          />
        )}

        {/* Quick actions (horizontal scroll rail on Android/compact, grid on desktop) */}
        <StaggerItem>
          <div
            className={compact ? 'no-scrollbar' : undefined}
            style={compact
              ? { display: 'flex', gap: 8, overflowX: 'auto', flexWrap: 'nowrap', paddingBottom: 4, WebkitOverflowScrolling: 'touch' }
              : { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 8 }}
          >
            {quickActions.map((a) => (
              <motion.button
                key={a.label}
                type="button"
                onClick={a.fn}
                whileHover={compact ? undefined : { y: -2 }}
                whileTap={{ scale: 0.96 }}
                transition={springControl}
                className="card press"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  padding: compact ? '10px 14px' : '9px 12px',
                  minHeight: compact ? 44 : undefined,
                  borderRadius: 'var(--r-pill)',
                  fontSize: 12.5,
                  fontWeight: 500,
                  cursor: 'pointer',
                  justifyContent: 'center',
                  whiteSpace: 'nowrap',
                  flexShrink: compact ? 0 : undefined,
                }}
              >
                <Icon name={a.icon} size={15} style={{ color: 'var(--accent)' }} />
                {a.label}
              </motion.button>
            ))}
          </div>
        </StaggerItem>

        {/* Energy quest + weight journey */}
        {(cards.energyQuest || (isHome && !curtainActive && cards.weight)) && (
        <div style={{ display: 'grid', gridTemplateColumns: compact ? '1fr' : 'repeat(auto-fit, minmax(290px, 1fr))', gap: compact ? 10 : 14 }}>
          {cards.energyQuest && <EnergyQuestCard />}
          {isHome && !curtainActive && cards.weight && (
            <StaggerItem>
              <Card style={{ padding: cardPad, height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 }}>
                  <p style={{ fontSize: 14, fontWeight: 500 }}>Weight journey</p>
                  {weightSeriesPts.length > 1 && (
                    <Chip tone={weightSeriesPts[weightSeriesPts.length - 1] <= weightSeriesPts[0] ? 'good' : 'warn'}>
                      {(weightSeriesPts[weightSeriesPts.length - 1] - weightSeriesPts[0]).toFixed(1)} kg
                    </Chip>
                  )}
                  {weightSeriesPts.length === 1 && data.profile.goalWeightKg !== undefined && (
                    <Chip tone="accent">
                      {(weightSeriesPts[0] - data.profile.goalWeightKg > 0 ? '−' : '+')}
                      {Math.abs(weightSeriesPts[0] - data.profile.goalWeightKg).toFixed(1)} kg goal
                    </Chip>
                  )}
                </div>

                {weightSeriesPts.length >= 2 ? (
                  <>
                    <div style={{ marginTop: 14 }}>
                      <Sparkline points={weightSeriesPts} color="var(--accent)" />
                    </div>
                    <button
                      type="button"
                      onClick={() => { hapticTap(); onTab('health'); }}
                      style={{ fontSize: 12, color: 'var(--accent)', fontWeight: 500, marginTop: 10, alignSelf: 'flex-start' }}
                    >
                      Open the full journey →
                    </button>
                  </>
                ) : weightSeriesPts.length === 1 ? (
                  <>
                    <div style={{ background: 'var(--surface-tint)', borderRadius: 'var(--r-md)', padding: '12px 14px', marginTop: 12 }}>
                      <p className="eyebrow">Day 0 baseline</p>
                      <p className="num voice" style={{ fontSize: 22, fontWeight: 500, marginTop: 3 }}>
                        {weightSeriesPts[0].toFixed(1)} kg
                        {data.profile.goalWeightKg !== undefined && (
                          <span style={{ fontSize: 14, color: 'var(--text-muted)', fontWeight: 400 }}>
                            {' '}→ {data.profile.goalWeightKg.toFixed(1)} kg
                          </span>
                        )}
                      </p>
                      <p style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 4, lineHeight: 1.45 }}>
                        Log another weigh-in to draw your trend curve.
                      </p>
                    </div>
                    <Button variant="ghost" onClick={() => { hapticTap(); ui.openAdd('weigh' as AddTarget); }} style={{ marginTop: 12, alignSelf: 'flex-start' }}>
                      <Icon name="Plus" size={14} /> Log weight
                    </Button>
                  </>
                ) : (
                  <>
                    <p style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 12, lineHeight: 1.5 }}>
                      No weigh-ins yet. Your first log sets your honest Day 0 baseline.
                    </p>
                    <Button variant="ghost" onClick={() => { hapticTap(); ui.openAdd('weigh' as AddTarget); }} style={{ marginTop: 12, alignSelf: 'flex-start' }}>
                      <Icon name="Plus" size={14} /> Log first weigh-in
                    </Button>
                  </>
                )}
              </Card>
            </StaggerItem>
          )}

        </div>
        )}

        {/* Done for the day seal */}
        {cards.daySeal && <DaySealCard pastSunset={pastSunset} nowHour={now.getHours()} />}

        <Sheet open={customizeOpen} onClose={() => setCustomizeOpen(false)} title="Customize Today">
          <p style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginBottom: 14, lineHeight: 1.5 }}>
            Show only the cards that actually help you right now. You can toggle any of them back anytime.
          </p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {CARD_TOGGLES.map((item) => (
              <div key={item.key} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
                <div>
                  <p style={{ fontSize: 13.5, fontWeight: 500 }}>{item.label}</p>
                  <p style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 1 }}>{item.desc}</p>
                </div>
                <Toggle
                  checked={cards[item.key]}
                  label={item.label}
                  onChange={(v) => {
                    hapticTick();
                    update((d) => {
                      d.settings.dashboardCards = {
                        ...DEFAULT_DASHBOARD_CARDS,
                        ...d.settings.dashboardCards,
                        [item.key]: v,
                      };
                    });
                  }}
                />
              </div>
            ))}
          </div>
        </Sheet>

        <EnergySheet open={energyOpen} onClose={() => setEnergyOpen(false)} />
        <Celebration trigger={celebrate} />
      </Stagger>
    </div>
  );
}

// ==================== Adaptive Mode Spotlight ====================
function ModeSpotlightCard({
  mode,
  outMin,
  outGoal,
  openTaskCount,
  onQuickWalk,
  onTab,
  cardPad,
}: {
  mode: string;
  outMin: number;
  outGoal: number;
  openTaskCount: number;
  onQuickWalk: () => void;
  onTab: (t: TabId) => void;
  cardPad: number;
}) {
  const { data, update } = useStore();
  const toast = useToast();

  if (mode === 'outdoors') {
    const now = new Date();
    const lat = data.settings.locationLat ?? DEFAULT_COORDS.lat;
    const lon = data.settings.locationLon ?? DEFAULT_COORDS.lon;
    const solar = solarTimes(now, lat, lon);
    const nowMin = now.getHours() * 60 + now.getMinutes();
    const goldenText = (() => {
      if (!solar) return 'Step out and catch the light.';
      if (nowMin < solar.goldenHourStartMin) {
        const diff = solar.goldenHourStartMin - nowMin;
        const h = Math.floor(diff / 60);
        const m = diff % 60;
        return `Golden hour at ${formatHHMM(solar.goldenHourStartMin)} (in ${h > 0 ? `${h}h ` : ''}${m}m)`;
      }
      if (nowMin <= solar.sunsetMin) {
        return `Golden hour is right now · sunset ${formatHHMM(solar.sunsetMin)}`;
      }
      return `Sunset passed (${formatHHMM(solar.sunsetMin)}) · evening air still counts`;
    })();

    return (
      <StaggerItem>
        <Card style={{ padding: cardPad, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
          <div style={{ flex: 1, minWidth: 200 }}>
            <p className="eyebrow" style={{ color: 'var(--sand)' }}>Outdoors mode</p>
            <p style={{ fontSize: 15, fontWeight: 500, marginTop: 3 }}>{goldenText}</p>
            <p className="num" style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginTop: 2 }}>
              Today outside: {outMin} / {outGoal} min
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <Button onClick={onQuickWalk}><Icon name="Walk" size={14} /> +20m walk</Button>
            <Button variant="ghost" onClick={() => { hapticTap(); onTab('life'); }}>Open walk tracker</Button>
          </div>
        </Card>
      </StaggerItem>
    );
  }

  if (mode === 'work') {
    const launch = (m: number) => {
      hapticTap();
      startFocusPreset(m);
      onTab('life');
    };
    return (
      <StaggerItem>
        <Card style={{ padding: cardPad, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
          <div style={{ flex: 1, minWidth: 200 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <p className="eyebrow" style={{ color: 'var(--accent)' }}>Work focus launcher</p>
              <Chip tone="neutral">{openTaskCount} open task{openTaskCount === 1 ? '' : 's'}</Chip>
            </div>
            <p style={{ fontSize: 14.5, fontWeight: 500, marginTop: 4 }}>Pick a block and put the phone face down.</p>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <Button onClick={() => launch(25)}><Icon name="Clock" size={14} /> 25 min Pomodoro</Button>
            <Button variant="ghost" onClick={() => launch(45)}>45 min Deep work</Button>
          </div>
        </Card>
      </StaggerItem>
    );
  }

  // Commute mode: reading progress + people due for reach-out
  const activeBook = data.books.find((b) => !b.finishedAt && b.currentPage < b.totalPages);
  const t = todayISO();
  const duePeople = data.people.filter((p) => {
    const last = p.lastMet ?? p.lastContact;
    if (!last) return true;
    const windowDays = p.cadence === 'weekly' ? 7 : 30;
    const cutoff = addDays(t, -windowDays);
    return last <= cutoff;
  });

  const addPages = () => {
    if (!activeBook) return;
    hapticTap();
    const prevPage = activeBook.currentPage;
    const prevFinished = activeBook.finishedAt;
    const nextPage = Math.min(activeBook.totalPages, activeBook.currentPage + 10);
    update((d) => {
      const b = d.books.find((x) => x.id === activeBook.id);
      if (!b) return;
      b.currentPage = nextPage;
      if (nextPage >= b.totalPages) b.finishedAt = t;
    });
    toast(nextPage >= activeBook.totalPages ? `Finished "${activeBook.title}"!` : `+10 pages (${nextPage}/${activeBook.totalPages})`, () => {
      update((d) => {
        const b = d.books.find((x) => x.id === activeBook.id);
        if (!b) return;
        b.currentPage = prevPage;
        b.finishedAt = prevFinished;
      });
    });
  };

  return (
    <StaggerItem>
      <Card style={{ padding: cardPad, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
        <div style={{ flex: 1, minWidth: 200 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <p className="eyebrow" style={{ color: 'var(--sand)' }}>Commute mode</p>
            <Chip tone={duePeople.length > 0 ? 'warn' : 'good'}>
              {duePeople.length > 0 ? `${duePeople.length} person${duePeople.length === 1 ? '' : 's'} due` : 'All caught up'}
            </Chip>
          </div>
          {activeBook ? (
            <p style={{ fontSize: 14, fontWeight: 500, marginTop: 4 }}>
              Reading: {activeBook.title}{' '}
              <span className="num" style={{ fontSize: 12.5, color: 'var(--text-muted)', fontWeight: 400 }}>
                ({activeBook.currentPage}/{activeBook.totalPages}p)
              </span>
            </p>
          ) : (
            <p style={{ fontSize: 13.5, color: 'var(--text-secondary)', marginTop: 4 }}>
              No active book yet — bring a physical book or send a quick voice note to someone you miss.
            </p>
          )}
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {activeBook && (
            <Button onClick={addPages}><Icon name="Book" size={14} /> +10 pages</Button>
          )}
          <Button variant="ghost" onClick={() => { hapticTap(); onTab('life'); }}>
            Open Life &amp; People
          </Button>
        </div>
      </Card>
    </StaggerItem>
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
              borderRadius: 14,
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
            <p style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginTop: 1 }}>{sealed.summary}</p>
          </div>
        </Card>
      </StaggerItem>
    );
  }

  const isEvening = nowHour >= 17 || pastSunset || expandedEarly;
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
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--text-muted)', fontSize: 12.5 }}>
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
  const habitsTotal = habitsToday(data).length;
  const tasksDone = data.tasks.filter((x) => x.done && x.date === t).length;
  const outMin = data.outdoor.filter((o) => o.date === t).reduce((s, o) => s + o.minutes, 0);
  const summary = `${habitsDone}/${habitsTotal} habits · ${outMin} min outside · ${tasksDone} task${tasksDone === 1 ? '' : 's'} done`;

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
            borderRadius: 14,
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
          <p style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginTop: 1 }}>{summary}</p>
        </div>
        <DaySealHoldButton reduced={Boolean(reduced)} onComplete={seal} />
      </Card>
    </StaggerItem>
  );
}

function weightTrend(data: Parameters<typeof latestWeight>[0]): string {
  const sorted = [...data.weighIns].sort((a, b) => a.date.localeCompare(b.date));
  if (sorted.length < 2) return sorted.length === 1 ? 'Day 0 baseline' : 'log your first weigh-in';
  const delta = sorted[sorted.length - 1].kg - sorted[0].kg;
  if (Math.abs(delta) < 0.15) return 'steady';
  return delta < 0 ? `down ${Math.abs(delta).toFixed(1)} kg` : `up ${delta.toFixed(1)} kg`;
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
        onAction: () => { onTab('life'); requestReview(); },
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

function NudgeBanner({
  icon, tone, title, body, actionLabel, onAction, dismissScope,
}: {
  icon: IconName;
  tone?: 'sand' | 'good';
  title: string;
  body: string;
  actionLabel: string;
  onAction: () => void;
  dismissScope?: string;
}) {
  const [gone, setGone] = useState(false);
  if (gone) return null;
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -6 }}
      transition={springSoft}
      onClick={onAction}
      style={{
        borderRadius: 'var(--r-lg)',
        padding: '16px 20px',
        background: tone === 'sand' ? 'var(--sand-soft)' : 'var(--surface-tint)',
        boxShadow: 'var(--shadow-card)',
        display: 'flex',
        alignItems: 'center',
        gap: 14,
        overflow: 'hidden',
        position: 'relative',
        cursor: 'pointer',
        textAlign: 'left',
        width: '100%',
        flexWrap: 'wrap',
      }}
    >
      <span
        style={{
          width: 40,
          height: 40,
          borderRadius: 13,
          flexShrink: 0,
          background: tone === 'sand' ? 'rgba(0,0,0,0.05)' : 'var(--accent-soft)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Icon name={icon} size={20} style={{ color: tone === 'sand' ? 'var(--sand)' : 'var(--accent)' }} />
      </span>
      <div style={{ flex: 1, minWidth: 180 }}>
        <p style={{ fontSize: 14.5, fontWeight: 500 }}>{title}</p>
        <p style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginTop: 2, lineHeight: 1.5 }}>{body}</p>
      </div>
      <button
        type="button"
        onClick={(e) => { e.stopPropagation(); hapticTap(); onAction(); }}
        className="press"
        style={{
          background: tone === 'sand' ? 'var(--sand)' : 'var(--accent)',
          color: 'var(--accent-contrast)',
          borderRadius: 'var(--r-pill)',
          padding: '8px 16px',
          fontSize: 12.5,
          fontWeight: 500,
          flexShrink: 0,
        }}
      >
        {actionLabel}
      </button>
      {dismissScope && (
        <button
          type="button"
          aria-label="Dismiss"
          onClick={(e) => { e.stopPropagation(); hapticTap(); dismissNudge(dismissScope); setGone(true); }}
          className="press"
          style={{
            position: 'absolute',
            top: 8,
            right: 8,
            width: 26,
            height: 26,
            borderRadius: 9,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: 'var(--text-muted)',
            background: 'transparent',
          }}
        >
          <Icon name="X" size={14} />
        </button>
      )}
    </motion.div>
  );
}
