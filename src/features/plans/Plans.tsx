import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useState } from 'react';
import { useStore } from '../../lib/store';
import { useToast } from '../../ui/Toast';
import { prettyDate, todayISO } from '../../lib/date';
import { uid } from '../../lib/format';
import { Button, Card, Chip, EmptyState, Icon, Segmented } from '../../ui/bits';
import { MyDay } from './MyDay';
import { plansViewRequest } from '../../lib/ui';
import { Stagger, StaggerItem, springSnappy, springBouncy } from '../../ui/motion';
import { Field, Select, Sheet, TextInput } from '../../ui/Sheet';
import { DatePicker } from '../../ui/DatePicker';
import { useAddEffect } from '../../lib/useAddEffect';
import type { Task } from '../../types';

const AREA_META: Record<Task['area'], { label: string; icon: Parameters<typeof Icon>[0]['name']; color: string }> = {
  health: { label: 'Health', icon: 'Heart', color: 'var(--good)' },
  money: { label: 'Money', icon: 'Wallet', color: 'var(--accent)' },
  meals: { label: 'Meals', icon: 'ChefHat', color: 'var(--sand)' },
  personal: { label: 'Personal', icon: 'CalendarCheck', color: 'var(--warn)' },
};

// Module-level so typing in the "Add task" sheet doesn't remount every row.
function Row({ t, i, onComplete, onRemove }: { t: Task; i: number; onComplete: (id: string) => void; onRemove: (id: string) => void }) {
  const meta = AREA_META[t.area];
  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, x: 30, transition: { duration: 0.18 } }}
      transition={{ ...springSnappy, delay: i * 0.03 }}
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
      <span style={{ width: 30, height: 30, borderRadius: 10, background: 'var(--surface-tint)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
        <Icon name={meta.icon} size={15} style={{ color: meta.color }} />
      </span>
      <div style={{ flex: 1, minWidth: 0 }}>
        <p style={{ fontSize: 14, fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.title}</p>
        <p style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
          {meta.label}{t.date ? ` · ${prettyDate(t.date)}` : ' · Someday'}{t.time ? ` · ${t.time}` : ''}
        </p>
      </div>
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

  const [view, setView] = useState<'list' | 'myday'>(() => {
    const v = plansViewRequest.pending ?? 'list';
    plansViewRequest.pending = null;
    return v;
  });

  useAddEffect((t) => { if (t === 'task') setOpen(true); });

  // The Today screen's "See my day" link opens this tab on My day.
  useEffect(() => {
    const onView = (e: Event) => {
      const v = (e as CustomEvent<string>).detail;
      if (v === 'myday' || v === 'list') { setView(v); plansViewRequest.pending = null; }
    };
    window.addEventListener('lr:plans-view', onView);
    return () => window.removeEventListener('lr:plans-view', onView);
  }, []);

  const active = data.tasks.filter((t) => !t.done);
  const today = active.filter((t) => t.date === todayISO()).sort((a, b) => (a.time ?? '').localeCompare(b.time ?? ''));
  const overdue = active.filter((t) => t.date && t.date < todayISO()).sort((a, b) => (a.date! + (a.time ?? '')).localeCompare(b.date! + (b.time ?? '')));
  const upcoming = active.filter((t) => t.date && t.date > todayISO()).sort((a, b) => (a.date! + (a.time ?? '')).localeCompare(b.date! + (b.time ?? '')));
  const someday = active.filter((t) => !t.date);
  const done = data.tasks.filter((t) => t.done).slice(-4);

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
              <h1 style={{ fontSize: 26, fontWeight: 500, letterSpacing: '-0.02em' }}>{view === 'myday' ? 'My day' : 'One calm list'}</h1>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <Segmented
                value={view}
                onChange={setView}
                options={[{ value: 'list', label: 'List' }, { value: 'myday', label: 'My day' }]}
              />
              {view === 'list' && (
                <Button variant="ghost" onClick={() => setOpen(true)}>
                  <Icon name="Plus" size={15} /> Add task
                </Button>
              )}
            </div>
          </div>
        </StaggerItem>

        {view === 'myday' && (
          <StaggerItem>
            <MyDay onAddTask={() => setOpen(true)} />
          </StaggerItem>
        )}

        {view === 'list' && (<>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 14, alignItems: 'start' }}>
          <StaggerItem>
            <Card style={{ padding: '8px 8px' }}>
              <div style={{ padding: '12px 14px 8px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <p style={{ fontSize: 14, fontWeight: 500 }}>Today</p>
                <Chip tone={overdue.length ? 'warn' : today.length ? 'accent' : 'good'}>
                  {overdue.length ? `${overdue.length} overdue` : today.length ? `${today.length} to do` : 'All clear'}
                </Chip>
              </div>
              {overdue.length > 0 && (
                <p style={{ fontSize: 10.5, textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--sand)', padding: '2px 14px 4px', fontWeight: 500 }}>
                  Still open from earlier
                </p>
              )}
              <AnimatePresence initial={false}>
                {overdue.length === 0 && today.length === 0 ? (
                  <EmptyState icon="Check" title="Nothing due today" body="A clear day — or add one thing that matters." action={<Button onClick={() => setOpen(true)}>Add a task</Button>} />
                ) : (
                  [...overdue, ...today].map((t, i) => <Row key={t.id} t={t} i={i} onComplete={complete} onRemove={remove} />)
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
                  [...upcoming, ...someday].map((t, i) => <Row key={t.id} t={t} i={i} onComplete={complete} onRemove={remove} />)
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
                  <p style={{ fontSize: 13.5, color: 'var(--text-muted)', textDecoration: 'line-through' }}>{t.title}</p>
                </div>
              ))}
            </Card>
          </StaggerItem>
        )}
        </>)}
      </Stagger>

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
