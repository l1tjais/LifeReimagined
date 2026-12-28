import { AnimatePresence, motion } from 'framer-motion';
import './plans.css';
import { useEffect, useState } from 'react';
import { useStore } from '../../lib/store';
import { useToast } from '../../ui/Toast';
import { prettyDate, todayISO } from '../../lib/date';
import { uid } from '../../lib/format';
import { Button, Card, Chip, EmptyState, Icon, Segmented } from '../../ui/bits';
import { MyDay } from './MyDay';
import { AllDone } from '../home/TodaySky';
import { plansViewRequest, useUI } from '../../lib/ui';
import { featureCheck } from '../../lib/features';
import { ChooseWhatShows, Fold } from '../../ui/Fold';
import type { PlansView } from '../../lib/ui';
import { School } from './School';
import { Stagger, StaggerItem, springSnappy, springBouncy } from '../../ui/motion';
import { Field, Select, Sheet, TextInput } from '../../ui/Sheet';
import { DatePicker } from '../../ui/DatePicker';
import { useAddEffect } from '../../lib/useAddEffect';
import type { Task } from '../../types';
import { addDays } from '../../lib/date';
import { FirstStepSheet } from './FirstStep';
import { MoveOnCard } from './MoveOn';
import { WeekPlanSheet, WeekPromptCard } from './WeekPlan';
import { feelsStuck, moveTask, weekToPlan } from './planLogic';
import { SundayReview } from './WeekReview';
import { ChapterCard, chapterSummary } from '../chapters/Chapters';
import { CHAPTER_FOLD } from '../chapters/chapterLogic';

const AREA_META: Record<Task['area'], { label: string; icon: Parameters<typeof Icon>[0]['name']; color: string }> = {
  health: { label: 'Health', icon: 'Heart', color: 'var(--good)' },
  money: { label: 'Money', icon: 'Wallet', color: 'var(--accent)' },
  meals: { label: 'Meals', icon: 'ChefHat', color: 'var(--sand)' },
  personal: { label: 'Personal', icon: 'CalendarCheck', color: 'var(--warn)' },
};

// Module-level so typing in the "Add task" sheet doesn't remount every row.
function Row({ t, i, onComplete, onReopen, onRemove, onSmaller, onTomorrow }: {
  t: Task; i: number; onComplete: (id: string) => void; onReopen?: (id: string) => void; onRemove: (id: string) => void; onSmaller: (t: Task) => void; onTomorrow?: (t: Task) => void;
}) {
  const meta = AREA_META[t.area];
  const stuck = feelsStuck(t);
  // A finished task stays in its list, faded, at the bottom. Tap its check to bring it back.
  if (t.done) {
    return (
      <motion.div
        layout
        initial={false}
        animate={{ opacity: 0.5 }}
        exit={{ opacity: 0, transition: { duration: 0.18 } }}
        transition={{ ...springSnappy, opacity: { duration: 0.6, ease: 'easeOut' } }}
        className="lr-task-row is-done"
        style={{ display: 'flex', alignItems: 'center', gap: 13, padding: '12px 14px', borderBottom: '1px solid var(--line)' }}
      >
        <motion.button
          onClick={() => onReopen?.(t.id)}
          whileTap={{ scale: 0.8 }}
          transition={springBouncy}
          aria-label={`Mark ${t.title} not done`}
          style={{
            width: 24, height: 24, borderRadius: 'var(--r-pill)', flexShrink: 0,
            border: '2px solid var(--good)', background: 'var(--good)',
            display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff',
          }}
        >
          <Icon name="Check" size={12} />
        </motion.button>
        <span style={{ width: 30, height: 30, borderRadius: 'var(--r-sm)', background: 'var(--surface-tint)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
          <Icon name={meta.icon} size={15} style={{ color: meta.color }} />
        </span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <p className="lr-task-title" style={{ fontSize: 14, fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.title}</p>
          <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>Done</p>
        </div>
      </motion.div>
    );
  }
  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, x: 30, transition: { duration: 0.18 } }}
      transition={{ ...springSnappy, delay: i * 0.03 }}
      className="lr-task-row"
      style={{ display: 'flex', alignItems: 'center', gap: 13, padding: '12px 14px', borderBottom: '1px solid var(--line)' }}
    >
      <motion.button
        onClick={() => onComplete(t.id)}
        whileTap={{ scale: 0.8 }}
        animate={{ scale: 1 }}
        transition={springBouncy}
        aria-label={`Complete ${t.title}`}
        style={{
          width: 24, height: 24, borderRadius: 'var(--r-pill)', flexShrink: 0,
          border: '2px solid var(--line-strong)', background: 'transparent',
          display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--good)',
        }}
      >
        <motion.span initial={{ scale: 0 }} whileHover={{ scale: 1 }} style={{ display: 'flex' }}>
          <Icon name="Check" size={12} />
        </motion.span>
      </motion.button>
      <span style={{ width: 30, height: 30, borderRadius: 'var(--r-sm)', background: 'var(--surface-tint)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
        <Icon name={meta.icon} size={15} style={{ color: meta.color }} />
      </span>
      <div style={{ flex: 1, minWidth: 0 }}>
        <p style={{ fontSize: 14, fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.title}</p>
        <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>
          {meta.label}{t.date ? ` · ${prettyDate(t.date)}` : ' · Someday'}{t.time ? ` · ${t.time}` : ''}
        </p>
        {t.firstStep ? (
          <button type="button" className="lr-firststep press" onClick={() => onSmaller(t)}>
            <Icon name="Shoe" size={12} /> First: {t.firstStep}
          </button>
        ) : stuck ? (
          <button type="button" className="lr-firststep is-ask press" onClick={() => onSmaller(t)}>
            <Icon name="Shoe" size={12} /> Been waiting a while. Make it smaller?
          </button>
        ) : null}
      </div>
      {!t.firstStep && !stuck && (
        <button onClick={() => onSmaller(t)} aria-label={`Find a tiny first step for ${t.title}`} className="press lr-row-icon" title="Tiny first step">
          <Icon name="Shoe" size={15} />
        </button>
      )}
      {onTomorrow && (
        <button onClick={() => onTomorrow(t)} className="press lr-pill sm" aria-label={`Move ${t.title} to tomorrow`}>Tomorrow</button>
      )}
      <button onClick={() => onRemove(t.id)} aria-label="Delete task" className="press" style={{ color: 'var(--text-muted)', padding: 4 }}>
        <Icon name="Trash" size={15} />
      </button>
    </motion.div>
  );
}

export function Plans() {
  const { data, update } = useStore();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [date, setDate] = useState(todayISO());
  const [time, setTime] = useState('');
  const [area, setArea] = useState<Task['area']>('personal');
  const [smallerId, setSmallerId] = useState<string | null>(null);
  const smallerTask = smallerId ? data.tasks.find((t) => t.id === smallerId) ?? null : null;
  const [weekOpen, setWeekOpen] = useState(false);

  const [pickedView, setView] = useState<PlansView>(() => {
    const v = plansViewRequest.pending ?? 'myday';
    plansViewRequest.pending = null;
    return v;
  });
  // Parts you switched off in Settings > What you use stay hidden; their data stays.
  const on = featureCheck(data);
  const { navigate } = useUI();
  const viewOn = (v: PlansView) => v === 'list' || (v === 'myday' ? on('plans.myDay') : v === 'school' ? on('plans.school') : on('plans.week') || on('plans.chapters'));
  const view: PlansView = viewOn(pickedView) ? pickedView : 'list';
  const viewOptions = ([{ value: 'list', label: 'List' }, { value: 'myday', label: 'My day' }, { value: 'school', label: 'School' }, { value: 'week', label: 'Week' }] as { value: PlansView; label: string }[])
    .filter((o) => viewOn(o.value));

  // Starts on today's date each time, even if the app stayed open past midnight.
  const openAdd = () => { setDate(todayISO()); setOpen(true); };

  useAddEffect((t) => { if (t === 'task') openAdd(); });

  // The Today screen's "See my day" link opens this tab on My day.
  useEffect(() => {
    const onView = (e: Event) => {
      const v = (e as CustomEvent<string>).detail;
      if (v === 'myday' || v === 'list' || v === 'school' || v === 'week') { setView(v); plansViewRequest.pending = null; }
    };
    window.addEventListener('lr:plans-view', onView);
    return () => window.removeEventListener('lr:plans-view', onView);
  }, []);

  const active = data.tasks.filter((t) => !t.done);
  const today = active.filter((t) => t.date === todayISO()).sort((a, b) => (a.time ?? '').localeCompare(b.time ?? ''));
  const overdue = active.filter((t) => t.date && t.date < todayISO()).sort((a, b) => (a.date! + (a.time ?? '')).localeCompare(b.date! + (b.time ?? '')));
  const upcoming = active.filter((t) => t.date && t.date > todayISO()).sort((a, b) => (a.date! + (a.time ?? '')).localeCompare(b.date! + (b.time ?? '')));
  const someday = active.filter((t) => !t.date);
  // Finished today: they stay in the Today list, faded at the bottom, instead of vanishing.
  const doneToday = data.tasks.filter((t) => t.done && t.date === todayISO());
  const done = data.tasks.filter((t) => t.done && t.date !== todayISO()).slice(-4);

  const addTask = () => {
    if (!title.trim()) return;
    const t: Task = { id: uid(), title: title.trim(), date: date || undefined, time: time || undefined, done: false, area };
    update((d) => { d.tasks.push(t); });
    setOpen(false); setTitle(''); setDate(todayISO()); setTime(''); setArea('personal');
    toast('Task added', () => { update((d) => { d.tasks = d.tasks.filter((x) => x.id !== t.id); }); });
  };

  const complete = (id: string) => {
    update((d) => { const t = d.tasks.find((x) => x.id === id); if (t) t.done = true; });
    toast('Done — nice', () => { update((d) => { const t = d.tasks.find((x) => x.id === id); if (t) t.done = false; }); });
  };

  const reopen = (id: string) => {
    update((d) => { const t = d.tasks.find((x) => x.id === id); if (t) t.done = false; });
    toast('Back on the list', () => { update((d) => { const t = d.tasks.find((x) => x.id === id); if (t) t.done = true; }); });
  };

  const toTomorrow = (t: Task) => {
    const before = { date: t.date, moved: t.moved };
    update((d) => moveTask(d, t.id, addDays(todayISO(), 1)));
    toast('Moved to tomorrow', () => update((d) => { const x = d.tasks.find((k) => k.id === t.id); if (x) { x.date = before.date; x.moved = before.moved; } }));
  };
  const smaller = (t: Task) => setSmallerId(t.id);

  const remove = (id: string) => {
    const removed = data.tasks.find((x) => x.id === id);
    update((d) => { d.tasks = d.tasks.filter((x) => x.id !== id); });
    if (removed) toast('Task deleted', () => { update((d) => { d.tasks.push(removed); }); });
  };

  return (
    <div style={{ maxWidth: 'var(--content-max)', margin: '0 auto' }}>
      <Stagger style={{ display: 'flex', flexDirection: 'column', gap: 'var(--page-gap)' }}>
        <StaggerItem>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: 10 }}>
            <div>
              <p className="eyebrow">Plans</p>
              <h1 className="lr-page-title">{view === 'myday' ? 'My day' : view === 'school' ? 'School' : view === 'week' ? 'Your week' : 'To-do list'}</h1>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              {viewOptions.length > 1 && (
                <Segmented
                  value={view}
                  onChange={setView}
                  options={viewOptions}
                />
              )}
              {view === 'list' && (
                <Button variant="ghost" onClick={() => openAdd()}>
                  <Icon name="Plus" size={15} /> Add task
                </Button>
              )}
            </div>
          </div>
        </StaggerItem>

        {(view === 'list' || view === 'myday') && on('plans.week') && <WeekPromptCard onOpen={() => setView('week')} />}

        {/* Your week: close last week, plan the next, and the three-month chapter it all leans toward */}
        {view === 'week' && (<>
          {on('plans.week') && (
            <StaggerItem>
              <Card style={{ padding: 20, display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
                <div style={{ flex: 1, minWidth: 200 }}>
                  <p style={{ fontSize: 15, fontWeight: 500 }}>Plan the next week</p>
                  <p style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2, lineHeight: 1.5 }}>
                    {data.settings.weekPlannedFor === weekToPlan() ? 'Done for this week. Open it again to change anything.' : 'Five minutes: see what’s on, give waiting things a day, pick one thing for you.'}
                  </p>
                </div>
                <Button onClick={() => setWeekOpen(true)}><Icon name="CalendarCheck" size={15} /> Plan the week</Button>
              </Card>
            </StaggerItem>
          )}
          {on('plans.chapters') && (
            <Fold id={CHAPTER_FOLD} icon="Compass" tone="var(--accent)" title="Chapter" summary={chapterSummary(data)}>
              <ChapterCard />
            </Fold>
          )}
          {on('plans.week') && <SundayReview />}
        </>)}

        {view === 'school' && (
          <StaggerItem>
            <School />
          </StaggerItem>
        )}

        {view === 'myday' && (
          <StaggerItem>
            <MyDay onAddTask={() => openAdd()} onSmaller={smaller} onOpenSchool={() => setView('school')} />
          </StaggerItem>
        )}

        {view === 'list' && (<>
        <MoveOnCard />

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 14, alignItems: 'start' }}>
          <StaggerItem>
            <Card style={{ padding: '8px 8px' }}>
              <div style={{ padding: '12px 14px 8px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <p style={{ fontSize: 14, fontWeight: 500 }}>Today</p>
                <Chip tone={overdue.length + today.length ? 'accent' : 'good'}>
                  {overdue.length + today.length ? `${overdue.length + today.length} to do` : 'All clear'}
                </Chip>
              </div>
              {overdue.length > 0 && (
                <p style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--sand)', padding: '2px 14px 4px', fontWeight: 500 }}>
                  From before
                </p>
              )}
              {overdue.length === 0 && today.length === 0 && doneToday.length > 0 && (
                <AllDone evening={new Date().getHours() >= 18} compact />
              )}
              <AnimatePresence initial={false}>
                {overdue.length === 0 && today.length === 0 && doneToday.length === 0 ? (
                  <EmptyState icon="Check" title="Nothing due today" body="A clear day — or add one thing that matters." action={<Button onClick={() => openAdd()}>Add a task</Button>} />
                ) : (
                  [...overdue, ...today, ...doneToday].map((t, i) => <Row key={t.id} t={t} i={i} onComplete={complete} onReopen={reopen} onRemove={remove} onSmaller={smaller} onTomorrow={toTomorrow} />)
                )}
              </AnimatePresence>
            </Card>
          </StaggerItem>

          <StaggerItem>
            <Card style={{ padding: '8px 8px' }}>
              <div style={{ padding: '12px 14px 8px' }}>
                <p style={{ fontSize: 14, fontWeight: 500 }}>Coming up</p>
              </div>
              <AnimatePresence initial={false}>
                {upcoming.length === 0 && someday.length === 0 ? (
                  <p style={{ fontSize: 13, color: 'var(--text-muted)', padding: '8px 14px 16px' }}>Nothing scheduled ahead.</p>
                ) : (
                  [...upcoming, ...someday].map((t, i) => <Row key={t.id} t={t} i={i} onComplete={complete} onRemove={remove} onSmaller={smaller} />)
                )}
              </AnimatePresence>
            </Card>
          </StaggerItem>
        </div>

        {done.length > 0 && (
          <StaggerItem>
            <Card style={{ padding: '8px 8px', opacity: 0.85 }}>
              <div style={{ padding: '12px 14px 8px' }}>
                <p style={{ fontSize: 14, fontWeight: 500 }}>Recently done</p>
              </div>
              {done.map((t) => (
                <div key={t.id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 14px' }}>
                  <span style={{ width: 22, height: 22, borderRadius: 'var(--r-pill)', background: 'var(--good)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff' }}>
                    <Icon name="Check" size={12} />
                  </span>
                  <p style={{ fontSize: 14, color: 'var(--text-muted)', textDecoration: 'line-through' }}>{t.title}</p>
                </div>
              ))}
            </Card>
          </StaggerItem>
        )}
        </>)}
        <ChooseWhatShows onOpen={() => navigate('settings')} />
      </Stagger>

      <FirstStepSheet task={smallerTask} onClose={() => setSmallerId(null)} />
      <WeekPlanSheet open={weekOpen} onClose={() => setWeekOpen(false)} />

      <Sheet open={open} onClose={() => { setOpen(false); setTitle(''); setDate(todayISO()); setTime(''); setArea('personal'); }} title="Add task">
        <Field label="What needs doing?">
          <TextInput placeholder="e.g. Book dentist" value={title} onChange={(e) => setTitle(e.target.value)} autoFocus />
        </Field>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <Field label="Date"><DatePicker value={date} onChange={setDate} placeholder="Someday" /></Field>
          <Field label="Time (optional)"><TextInput type="time" value={time} onChange={(e) => setTime(e.target.value)} /></Field>
        </div>
        <Field label="Area">
          <Select value={area} onChange={(e) => setArea(e.target.value as Task['area'])}>
            {Object.entries(AREA_META).map(([k, m]) => <option key={k} value={k}>{m.label}</option>)}
          </Select>
        </Field>
        <Button onClick={addTask} style={{ width: '100%', justifyContent: 'center', marginTop: 6 }}>Add task</Button>
      </Sheet>
    </div>
  );
}
