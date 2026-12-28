import { TINY_IDEAS } from '../about/learn';
import { nowHHMM } from '../../lib/dayplan';
import { AnimatePresence, motion } from 'framer-motion';
import { useState } from 'react';
import { useStore } from '../../lib/store';
import { habitStreak, habitsToday, checkedOn, weightSeries } from '../../lib/selectors';
import { lastNDays, todayISO, weekdayShort } from '../../lib/date';
import { kg } from '../../lib/format';
import { Button, Card, Chip, EmptyState, Icon, Ring, Toggle, colorSoftVar, colorVar } from '../../ui/bits';
import { AnimatedNumber } from '../../ui/Animate';
import { Stagger, StaggerItem, springSnappy, springBouncy } from '../../ui/motion';
import { Field, NumberInput, Select, Sheet, TextInput } from '../../ui/Sheet';
import { useToast } from '../../ui/Toast';
import { ScrubLine, scrubDay, scrubDim, useScrub } from '../../ui/Scrub';
import { useAddEffect } from '../../lib/useAddEffect';
import { useIsCompact } from '../../lib/native';
import { ChooseWhatShows, Fold, FoldLabel } from '../../ui/Fold';
import { featureCheck } from '../../lib/features';
import { useUI } from '../../lib/ui';
import { uid } from '../../lib/format';
import { LightCard, SleepCard, ScreenCard, InsightsCard } from './HealthExtras';
import { YourYear } from '../year/YourYear';
import { WeightChart } from './WeightChart';
import { MovingCard, movingSummary } from './PhoneHealth';
import { EnergyQuestCard } from '../energy/EnergyQuest';
import { MoodCard } from './Mood';
import { WaterCard } from '../life/PlacesWaterJar';
import { ReadingCard } from '../life/ReadingCard';
import { TimeBackCard } from '../timeback/TimeBackCard';
import { hoursAndMinutes, timeBack } from '../timeback/timeBack';
import type { Habit, WeighIn } from '../../types';
import type { IconName } from '../../ui/bits';

// A tiny version idea for each icon, shown as the placeholder when you add one.


const HABIT_ICONS: IconName[] = [
  'Walk', 'GlassFilled', 'MoonStars', 'Stretching', 'Book', 'Activity',
  'Heart', 'Sun', 'Clock', 'Flame', 'ChefHat', 'Check',
];

export function Health() {
  const { data, update } = useStore();
  const toast = useToast();
  const [weighOpen, setWeighOpen] = useState(false);
  const [habitOpen, setHabitOpen] = useState(false);
  const [editingHabitId, setEditingHabitId] = useState<string | null>(null);
  const compact = useIsCompact();
  const [newHabitName, setNewHabitName] = useState('');
  const [newHabitTarget, setNewHabitTarget] = useState('5');
  const [newHabitColor, setNewHabitColor] = useState('accent');
  const [newHabitIcon, setNewHabitIcon] = useState<IconName>('Check');
  const [newHabitKeystone, setNewHabitKeystone] = useState(false);
  const [newHabitTiny, setNewHabitTiny] = useState('');
  const [newHabitAt, setNewHabitAt] = useState('');
  const [newWeight, setNewWeight] = useState('');
  const [newWeightNote, setNewWeightNote] = useState('');

  useAddEffect((t) => {
    if (t === 'weigh') setWeighOpen(true);
    if (t === 'habit') setHabitOpen(true);
  });

  // Parts you switched off in Settings > What you use stay hidden; their data stays.
  const on = featureCheck(data);
  // The Screen time fold says how much time came back this week, once there's something to compare.
  const tbMin = timeBack(data).minutes;
  const screenSummary = tbMin !== null && tbMin >= 10 ? `${hoursAndMinutes(tbMin)} back this week` : 'One honest number a day';
  const { navigate } = useUI();
  const anyMore = (['health.moving', 'health.weight', 'health.water', 'health.sleep', 'health.screens', 'health.reading', 'health.patterns'] as const).some(on);
  const nothingOn = !anyMore && !on('health.habits') && !on('health.checkin');

  const habits = habitsToday(data);
  const doneToday = habits.filter((h) => checkedOn(data, h.id, todayISO())).length;
  const week = lastNDays(7);
  const weekScrub = useScrub({ count: week.length });
  const scrubbedDay = weekScrub.active !== null ? week[weekScrub.active] : null;
  const series = weightSeries(data, 90);
  const latest = series.length ? series[series.length - 1].kg : null;

  // "Rough day": for today, every habit with a tiny version shows that instead,
  // and ticking it counts the same for the week and the streak.
  const roughDay = data.settings.tinyDay === todayISO();
  const anyTiny = habits.some((h) => h.tiny);
  const setRoughDay = (on: boolean) => {
    update((d) => { d.settings.tinyDay = on ? todayISO() : undefined; });
    if (on) toast('Rough day. Tiny versions count today.');
  };

  const toggle = (habitId: string, tiny = false) => {
    const date = todayISO();
    const on = checkedOn(data, habitId, date);
    if (on) {
      update((d) => { d.checks = d.checks.filter((c) => !(c.habitId === habitId && c.date === date)); });
    } else {
      update((d) => { d.checks.push({ id: uid(), habitId, date, at: nowHHMM(), ...(tiny ? { tiny: true } : {}) }); });
    }
  };

  const saveWeight = () => {
    const v = parseFloat(newWeight);
    if (!v || v < 30 || v > 300) return;
    const t = todayISO();
    // Today may already have a weigh-in (with a progress photo) — keep the photo.
    const prev = data.weighIns.find((w) => w.date === t);
    const entry: WeighIn = {
      id: uid(), date: t, kg: v,
      note: newWeightNote.trim() || undefined,
      photo: prev?.photo,
    };
    update((d) => {
      d.weighIns = d.weighIns.filter((w) => w.date !== t);
      d.weighIns.push(entry);
    });
    setWeighOpen(false);
    setNewWeight('');
    setNewWeightNote('');
    toast(`Logged ${v.toFixed(1)} kg`, () => {
      // Undo puts back exactly what was there before (today's old entry, or nothing).
      update((d) => {
        d.weighIns = d.weighIns.filter((w) => w.id !== entry.id);
        if (prev) d.weighIns.push(prev);
      });
    });
  };

  const resetHabitDraft = () => {
    setEditingHabitId(null);
    setNewHabitName('');
    setNewHabitTarget('5');
    setNewHabitColor('accent');
    setNewHabitIcon('Check');
    setNewHabitKeystone(false);
    setNewHabitTiny('');
    setNewHabitAt('');
  };

  const openEditHabit = (h: Habit) => {
    setEditingHabitId(h.id);
    setNewHabitName(h.name);
    setNewHabitTarget(String(h.targetPerWeek));
    setNewHabitColor(h.color);
    setNewHabitIcon((h.icon as IconName) || 'Check');
    setNewHabitKeystone(!!h.keystone);
    setNewHabitTiny(h.tiny ?? '');
    setNewHabitAt(h.at ?? '');
    setHabitOpen(true);
  };

  const moveHabit = (habitId: string, dir: -1 | 1) => {
    update((d) => {
      const idx = d.habits.findIndex((h) => h.id === habitId);
      const nextIdx = idx + dir;
      if (idx < 0 || nextIdx < 0 || nextIdx >= d.habits.length) return;
      const [item] = d.habits.splice(idx, 1);
      d.habits.splice(nextIdx, 0, item);
    });
  };

  const saveHabit = () => {
    if (!newHabitName.trim()) return;
    const target = Math.max(1, parseInt(newHabitTarget, 10) || 5);
    if (editingHabitId) {
      update((d) => {
        if (newHabitKeystone) {
          for (const h of d.habits) h.keystone = false;
        }
        const h = d.habits.find((x) => x.id === editingHabitId);
        if (h) {
          h.name = newHabitName.trim();
          h.targetPerWeek = target;
          h.color = newHabitColor;
          h.icon = newHabitIcon;
          h.keystone = newHabitKeystone || undefined;
          h.tiny = newHabitTiny.trim() || undefined;
          h.at = newHabitAt || undefined;
        }
      });
      toast('Habit updated');
    } else {
      update((d) => {
        if (newHabitKeystone) {
          for (const h of d.habits) h.keystone = false;
        }
        d.habits.push({
          id: uid(), name: newHabitName.trim(), kind: 'movement', icon: newHabitIcon,
          targetPerWeek: target, color: newHabitColor,
          keystone: newHabitKeystone || undefined,
          tiny: newHabitTiny.trim() || undefined,
          at: newHabitAt || undefined,
        });
      });
    }
    setHabitOpen(false);
    resetHabitDraft();
  };

  const toggleKeystone = (habitId: string) => {
    const target = data.habits.find((h) => h.id === habitId);
    if (!target) return;
    const turningOn = !target.keystone;
    update((d) => {
      for (const h of d.habits) {
        h.keystone = h.id === habitId ? turningOn : false;
      }
    });
    toast(turningOn ? `${target.name} is now your keystone habit` : `${target.name} unmarked as keystone`);
  };

  const removeHabit = (habitId: string) => {
    const removedHabit = data.habits.find((h) => h.id === habitId);
    if (!removedHabit) return;
    const removedChecks = data.checks.filter((c) => c.habitId === habitId);
    update((d) => {
      d.habits = d.habits.filter((h) => h.id !== habitId);
      d.checks = d.checks.filter((c) => c.habitId !== habitId);
    });
    toast(`Deleted "${removedHabit.name}"`, () => {
      update((d) => {
        d.habits.push(removedHabit);
        d.checks.push(...removedChecks);
      });
    });
  };

  return (
    <div style={{ maxWidth: 'var(--content-max)', margin: '0 auto' }}>
      <Stagger style={{ display: 'flex', flexDirection: 'column', gap: 'var(--page-gap)' }}>
        <StaggerItem>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: 10 }}>
            <div>
              <p className="eyebrow">Small steps, every day</p>
              <h1 className="lr-page-title">Health</h1>
            </div>
            {on('health.weight') && (
              <Button variant="ghost" onClick={() => setWeighOpen(true)}>
                <Icon name="Scale" size={15} /> Log weight
              </Button>
            )}
          </div>
        </StaggerItem>

        {on('health.habits') && (<>
        {/* Today's habits ring with the week underneath, in one card */}
        <StaggerItem>
          <Card style={{ padding: '16px 18px' }}>
            <div style={{ display: 'flex', gap: 16, alignItems: 'center' }}>
              <Ring value={habits.length ? doneToday / habits.length : 0} size={70} stroke={9} celebrate="habits">
                <p className="num" style={{ fontSize: 17, fontWeight: 600 }}>
                  <AnimatedNumber value={doneToday} />/{habits.length}
                </p>
              </Ring>
              <div style={{ flex: 1, minWidth: 0 }}>
                <ScrubLine
                  style={{ fontSize: 15, lineHeight: '22px', fontWeight: 600, color: 'var(--text)', whiteSpace: 'normal' }}
                  text={scrubbedDay ? `${scrubDay(scrubbedDay)}: ${habits.filter((h) => checkedOn(data, h.id, scrubbedDay)).length} of ${habits.length} habits` : null}
                  idle={doneToday === habits.length && habits.length > 0 ? 'All done. Well played.' : `${habits.length - doneToday} habit${habits.length - doneToday === 1 ? '' : 's'} left today`}
                />
                <div {...weekScrub.bind} style={{ ...weekScrub.bind.style, display: 'flex', gap: 5, marginTop: 9 }} aria-label="This week. Slide along to read each day.">
                  {week.map((day, i) => {
                    const isToday = day === todayISO();
                    const dayDone = habits.filter((h) => checkedOn(data, h.id, day)).length;
                    const frac = habits.length ? dayDone / habits.length : 0;
                    return (
                      <div key={day} title={`${weekdayShort(day)}: ${dayDone}/${habits.length}`} style={{ flex: 1, textAlign: 'center', ...scrubDim(weekScrub.active, i) }}>
                        <div style={{ height: 22, borderRadius: 7, background: 'var(--surface-tint)', overflow: 'hidden', display: 'flex', alignItems: 'flex-end', outline: isToday ? '1.5px solid var(--accent)' : 'none', outlineOffset: 1 }}>
                          <div style={{ width: '100%', height: `${frac * 100}%`, background: 'var(--accent)', opacity: 0.75 }} />
                        </div>
                        <p style={{ fontSize: 10, color: isToday ? 'var(--accent)' : 'var(--text-muted)', marginTop: 3, fontWeight: isToday ? 600 : 400 }}>
                          {weekdayShort(day).slice(0, 1)}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </Card>
        </StaggerItem>

        {/* Habit list */}
        <StaggerItem>
          <Card style={{ padding: '8px 8px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 14px 4px' }}>
              <p style={{ fontSize: 14, fontWeight: 500 }}>Habits</p>
              <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                {anyTiny && (
                  <button
                    type="button"
                    onClick={() => setRoughDay(!roughDay)}
                    aria-pressed={roughDay}
                    className="press"
                    style={{
                      display: 'inline-flex', alignItems: 'center', gap: 5,
                      padding: '5px 11px', borderRadius: 'var(--r-pill)', fontSize: 12, fontWeight: 500,
                      background: roughDay ? 'var(--sand-soft)' : 'transparent',
                      color: roughDay ? 'var(--sand)' : 'var(--text-secondary)',
                      border: `1px solid ${roughDay ? 'var(--sand)' : 'var(--line)'}`,
                    }}
                  >
                    <Icon name="Leaf" size={13} /> Rough day
                  </button>
                )}
                <Button variant="ghost" onClick={() => setHabitOpen(true)} style={{ padding: '5px 12px', fontSize: 12 }}>
                  <Icon name="Plus" size={14} /> Add habit
                </Button>
              </div>
            </div>
            <AnimatePresence initial={false}>
              {roughDay && (
                <motion.p
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  style={{ fontSize: 12, color: 'var(--text-secondary)', padding: '2px 14px 6px', lineHeight: 1.45, overflow: 'hidden' }}
                >
                  Just the tiny versions today. They keep your streak going. Tomorrow it switches back on its own.
                </motion.p>
              )}
            </AnimatePresence>
            {habits.length === 0 ? (
              <EmptyState
                icon="Heart"
                title="No habits yet"
                body="Start with one small habit you can do in five minutes."
                action={<Button onClick={() => setHabitOpen(true)}>Add your first habit</Button>}
              />
            ) : (
              <AnimatePresence initial={false}>
              {habits.map((h, i) => {
                const on = checkedOn(data, h.id, todayISO());
                const streak = habitStreak(data, h.id);
                const weekCount = week.filter((day) => checkedOn(data, h.id, day)).length;
                const keystone = !!h.keystone;
                const check = on ? data.checks.find((c) => c.habitId === h.id && c.date === todayISO()) : undefined;
                const doneTiny = !!check?.tiny;
                const showTiny = roughDay && !!h.tiny;
                return (
                  <motion.div
                    key={h.id}
                    layout
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, x: 24, transition: { duration: 0.16 } }}
                    transition={{ ...springSnappy, delay: i * 0.03 }}
                    style={{
                      display: 'flex', alignItems: 'center', gap: 12, padding: '12px 14px',
                      borderBottom: i < habits.length - 1 ? '1px solid var(--line)' : 'none',
                      background: keystone && on ? 'var(--good-soft)' : 'transparent',
                      borderRadius: keystone && on ? 'var(--r-sm)' : 0,
                    }}
                  >
                    <motion.button
                      onClick={() => toggle(h.id, showTiny)}
                      whileTap={{ scale: 0.82 }}
                      animate={{ scale: 1 }}
                      transition={springBouncy}
                      aria-label={showTiny ? `Check the tiny version of ${h.name}` : `Check ${h.name}`}
                      className={streak >= 7 ? 'streak-glow' : undefined}
                      style={{
                        width: 40, height: 40, borderRadius: 'var(--r-sm)', flexShrink: 0,
                        background: on && !doneTiny ? colorVar(h.color) : colorSoftVar(h.color),
                        color: on && !doneTiny ? '#fff' : colorVar(h.color),
                        border: doneTiny ? `1.5px solid ${colorVar(h.color)}` : '1.5px solid transparent',
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                      }}
                    >
                      <AnimatePresence mode="wait" initial={false}>
                        <motion.span
                          key={on ? 'on' : 'off'}
                          initial={{ scale: 0.4, opacity: 0 }}
                          animate={{ scale: 1, opacity: 1 }}
                          exit={{ scale: 0.4, opacity: 0 }}
                          transition={springBouncy}
                          style={{ display: 'flex' }}
                        >
                          <Icon name={on ? 'Check' : (h.icon as never)} size={on ? 18 : 19} />
                        </motion.span>
                      </AnimatePresence>
                    </motion.button>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <p style={{ fontSize: 14, fontWeight: 500, textDecoration: on ? 'line-through' : 'none', color: on ? 'var(--text-muted)' : 'var(--text)' }}>
                        {showTiny ? h.tiny : h.name}
                        {keystone && <span style={{ fontSize: 11, color: 'var(--sand)', fontWeight: 500, marginLeft: 8 }}>★ keystone</span>}
                      </p>
                      <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 1 }}>
                        {showTiny && <>{h.name} · </>}
                        {weekCount}/{h.targetPerWeek} this week
                        {doneTiny && <span style={{ color: 'var(--sand)' }}> · tiny version</span>}
                        {streak > 1 && <> · <span style={{ color: 'var(--sand)' }}>{streak}-day streak</span></>}
                        {keystone && on && <span style={{ color: 'var(--good)' }}> · keystone day</span>}
                      </p>
                      {!on && !roughDay && h.tiny && (
                        <button
                          type="button"
                          onClick={() => toggle(h.id, true)}
                          className="press"
                          style={{ fontSize: 12, color: 'var(--sand)', marginTop: 3, textAlign: 'left', display: 'inline-flex', alignItems: 'center', gap: 4 }}
                        >
                          <Icon name="Leaf" size={11} /> Just the tiny one: {h.tiny}
                        </button>
                      )}
                    </div>
                    {!h.keystone && streak >= 3 && (
                      <Chip tone="warn"><span style={{ display: 'flex', alignItems: 'center', gap: 4 }}><Icon name="Flame" size={12} />{streak}</span></Chip>
                    )}
                    {!compact && (<>
                    <button
                      type="button"
                      onClick={() => moveHabit(h.id, -1)}
                      disabled={i === 0}
                      className="icon-btn"
                      aria-label={`Move ${h.name} up`}
                      style={{ opacity: i === 0 ? 0.25 : 1, width: 24 }}
                    >
                      <Icon name="ArrowUp" size={13} />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveHabit(h.id, 1)}
                      disabled={i === habits.length - 1}
                      className="icon-btn"
                      aria-label={`Move ${h.name} down`}
                      style={{ opacity: i === habits.length - 1 ? 0.25 : 1, width: 24 }}
                    >
                      <Icon name="ArrowDown" size={13} />
                    </button>
                    </>)}
                    <button
                      type="button"
                      onClick={() => openEditHabit(h)}
                      className="icon-btn"
                      aria-label={`Edit ${h.name}`}
                    >
                      <Icon name="Pencil" size={13} />
                    </button>
                    {!compact && (<>
                    <button
                      type="button"
                      onClick={() => toggleKeystone(h.id)}
                      className="icon-btn"
                      title={keystone ? 'Remove keystone' : 'Mark as keystone habit'}
                      aria-label={keystone ? `Remove ${h.name} as keystone` : `Mark ${h.name} as keystone`}
                      style={{ color: keystone ? 'var(--sand)' : undefined, fontSize: 14 }}
                    >
                      {keystone ? '★' : '☆'}
                    </button>
                    <button
                      type="button"
                      onClick={() => removeHabit(h.id)}
                      className="icon-btn"
                      aria-label={`Delete ${h.name}`}
                    >
                      <Icon name="Trash" size={14} />
                    </button>
                    </>)}
                  </motion.div>
                );
              })}
              </AnimatePresence>
            )}
          </Card>
        </StaggerItem>
        </>)}

        {/* Mood in one tap, with what lifts it */}
        {on('health.checkin') && (
          <StaggerItem>
            <MoodCard />
          </StaggerItem>
        )}

        {/* The rest folds away: one line each, open the one you need */}
        {anyMore && <FoldLabel>More</FoldLabel>}
        {nothingOn && <EmptyState icon="Heart" title="Nothing here right now" body="You switched off every part of Health. Turn on the ones you want under What you use." />}
        {on('health.moving') && (
        <Fold id="health-moving" icon="Shoe" tone="var(--accent)" title="Steps and workouts" summary={movingSummary(data.stepDays, data.workouts, !!data.settings.phoneHealth?.on)}>
          <MovingCard />
        </Fold>
        )}
        {on('health.weight') && (
        <Fold id="health-weight" icon="Scale" tone="var(--good)" title="Weight" summary={latest !== null ? `${kg(latest)}${data.profile.goalWeightKg ? ` · ${kg(Math.abs(latest - data.profile.goalWeightKg))} to goal` : ''}` : 'No weigh-ins yet'}>
          <WeightChart />
          {data.profile.goalWeightKg && latest !== null && (
            <p style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 8, padding: '0 20px' }}>
              {kg(Math.abs(latest - data.profile.goalWeightKg))} from your goal of {kg(data.profile.goalWeightKg)}
            </p>
          )}
        </Fold>
        )}
        {on('health.water') && (
        <Fold id="health-water" icon="GlassFilled" tone="#3aa6e0" title="Water" summary={`${data.water.filter((w) => w.date === todayISO()).reduce((n, w) => n + w.glasses, 0)} of ${data.settings.waterGoal || 8} glasses today`}>
          <WaterCard />
        </Fold>
        )}
        {on('health.sleep') && (
        <Fold id="health-g-sleep" icon="Bed" tone="#5e5ce6" title="Sleep and morning light" summary="When you slept, and light in the first hour">
          <div className="lr-fold-stack">
            <SleepCard />
            <LightCard />
          </div>
        </Fold>
        )}
        {on('health.screens') && (
        <Fold id="health-screens" icon="DeviceDesktop" tone="var(--bad)" title="Screen time" summary={screenSummary}>
          <div className="lr-fold-stack">
            <TimeBackCard />
            <ScreenCard />
          </div>
        </Fold>
        )}
        {on('health.reading') && (
        <Fold id="health-reading" icon="Book" tone="var(--accent)" title="Reading" summary={data.books.find((b) => !b.finishedAt)?.title ?? 'No book on the go'}>
          <ReadingCard />
        </Fold>
        )}
        {on('health.patterns') && (
        <Fold id="health-g-patterns" icon="Bolt" tone="#8b6cf0" title="Patterns" summary="Your energy trail, what drives it, your year in squares">
          <div className="lr-fold-stack">
            <EnergyQuestCard />
            <InsightsCard />
            <YourYear />
          </div>
        </Fold>
        )}
        <ChooseWhatShows onOpen={() => navigate('settings')} />
      </Stagger>

      {/* Weigh-in sheet */}
      <Sheet open={weighOpen} onClose={() => { setWeighOpen(false); setNewWeight(''); setNewWeightNote(''); }} title="Log your weight">
        <Field label="Weight (kg)">
          <NumberInput placeholder="e.g. 78.4" value={newWeight} onChange={(e) => setNewWeight(e.target.value)} autoFocus />
        </Field>
        <Field label="Note (optional)">
          <TextInput placeholder="e.g. after morning run" value={newWeightNote} onChange={(e) => setNewWeightNote(e.target.value)} />
        </Field>
        <Button onClick={saveWeight} style={{ width: '100%', justifyContent: 'center', marginTop: 6 }}>Save weigh-in</Button>
      </Sheet>

      {/* New / Edit habit sheet */}
      <Sheet open={habitOpen} onClose={() => { setHabitOpen(false); resetHabitDraft(); }} title={editingHabitId ? 'Edit habit' : 'New habit'}>
        <Field label="Name">
          <TextInput placeholder="e.g. Evening stretch" value={newHabitName} onChange={(e) => setNewHabitName(e.target.value)} autoFocus />
        </Field>
        <Field label="Icon">
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: 8 }}>
            {HABIT_ICONS.map((ic) => {
              const active = newHabitIcon === ic;
              return (
                <button
                  key={ic}
                  type="button"
                  onClick={() => setNewHabitIcon(ic)}
                  aria-label={ic}
                  className="press"
                  style={{
                    height: 36, borderRadius: 'var(--r-sm)', display: 'flex', alignItems: 'center', justifyContent: 'center',
                    background: active ? colorSoftVar(newHabitColor) : 'var(--surface-tint)',
                    color: active ? colorVar(newHabitColor) : 'var(--text-secondary)',
                    border: active ? `1.5px solid ${colorVar(newHabitColor)}` : '1.5px solid transparent',
                  }}
                >
                  <Icon name={ic} size={17} />
                </button>
              );
            })}
          </div>
        </Field>
        <Field label="Tiny version for bad days (optional)">
          <TextInput
            placeholder={`e.g. ${TINY_IDEAS[newHabitIcon] ?? TINY_IDEAS.Check}`}
            value={newHabitTiny}
            onChange={(e) => setNewHabitTiny(e.target.value)}
          />
          <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 5, lineHeight: 1.45 }}>
            So small you can do it on your worst day. It still counts.
          </p>
        </Field>
        <Field label="Time of day (optional)">
          <TextInput type="time" value={newHabitAt} onChange={(e) => setNewHabitAt(e.target.value)} />
          <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 5, lineHeight: 1.45 }}>
            Leave it empty and the app learns when you usually do it.
          </p>
        </Field>
        <Field label="Days per week">
          <Select value={newHabitTarget} onChange={(e) => setNewHabitTarget(e.target.value)}>
            {[7, 6, 5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n} day{ n > 1 ? 's' : ''} per week</option>)}
          </Select>
        </Field>
        <Field label="Color">
          <div style={{ display: 'flex', gap: 10 }}>
            {['accent', 'sand', 'good', 'warn', 'bad'].map((c) => (
              <button
                key={c}
                onClick={() => setNewHabitColor(c)}
                className="press"
                aria-label={c}
                style={{
                  width: 34, height: 34, borderRadius: 'var(--r-pill)',
                  background: colorVar(c),
                  border: newHabitColor === c ? '2.5px solid var(--text)' : '2.5px solid transparent',
                  transition: 'border var(--dur-fast)',
                }}
              />
            ))}
          </div>
        </Field>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
          <div>
            <p style={{ fontSize: 14, color: 'var(--text-secondary)' }}>Keystone habit</p>
            <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>The one habit that makes all others easier.</p>
          </div>
          <Toggle checked={newHabitKeystone} onChange={setNewHabitKeystone} label="Keystone habit" />
        </div>
        <Button onClick={saveHabit} style={{ width: '100%', justifyContent: 'center', marginTop: 6 }}>
          {editingHabitId ? 'Save changes' : 'Create habit'}
        </Button>
        {editingHabitId && (() => {
          const id = editingHabitId;
          const idx = habits.findIndex((x) => x.id === id);
          return (
            <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
              <Button variant="ghost" disabled={idx <= 0} onClick={() => moveHabit(id, -1)} style={{ flex: 1, justifyContent: 'center' }}>
                <Icon name="ArrowUp" size={14} /> Move up
              </Button>
              <Button variant="ghost" disabled={idx < 0 || idx >= habits.length - 1} onClick={() => moveHabit(id, 1)} style={{ flex: 1, justifyContent: 'center' }}>
                <Icon name="ArrowDown" size={14} /> Move down
              </Button>
              <Button variant="ghost" onClick={() => { removeHabit(id); setHabitOpen(false); resetHabitDraft(); }} style={{ flex: 1, justifyContent: 'center', color: 'var(--bad)' }}>
                <Icon name="Trash" size={14} /> Delete
              </Button>
            </div>
          );
        })()}
      </Sheet>
    </div>
  );
}
