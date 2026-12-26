// Plan the week in five minutes, on Sunday. Three short steps: see what's on,
// give the waiting things a day, and pick one thing just for you.
import { motion } from 'framer-motion';
import { useMemo, useState } from 'react';
import { useStore } from '../../lib/store';
import { uid } from '../../lib/format';
import { todayISO, weekdayShort } from '../../lib/date';
import { Button, Icon } from '../../ui/bits';
import { Sheet, TextInput } from '../../ui/Sheet';
import { hapticSuccess, hapticTap } from '../../lib/native';
import { ideasForWeek, moveTask, showWeekPrompt, weekDates, weekToPlan } from './planLogic';

export function WeekPromptCard({ onOpen }: { onOpen: () => void }) {
  const { data } = useStore();
  if (!showWeekPrompt(data)) return null;
  return (
    <motion.button
      type="button"
      className="lr-hero lr-weekprompt"
      onClick={() => { hapticTap(); onOpen(); }}
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      whileTap={{ scale: 0.98 }}
    >
      <span>
        <span className="lr-hero-label">{new Date().getDay() === 0 ? 'Sunday' : 'New week'}</span>
        <span style={{ display: 'block', fontSize: 17, fontWeight: 650, color: '#fff', marginTop: 4 }}>Plan the week in five minutes</span>
        <span style={{ display: 'block', fontSize: 13, color: 'var(--text-on-dark-secondary)', marginTop: 2 }}>See what's on, give waiting things a day, pick one thing for you.</span>
      </span>
      <Icon name="ChevronRight" size={20} style={{ color: '#fff', flexShrink: 0 }} />
    </motion.button>
  );
}

type Step = 0 | 1 | 2 | 3;

export function WeekPlanSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { data, update } = useStore();
  const [step, setStep] = useState<Step>(0);
  const [newTitle, setNewTitle] = useState('');
  const [picked, setPicked] = useState<string | null>(null);
  const [pickedDay, setPickedDay] = useState<string | null>(null);

  const monday = weekToPlan();
  const days = weekDates(monday);
  const today = todayISO();
  const usable = days.filter((d) => d >= today);
  const ideas = useMemo(() => ideasForWeek(data), [data]);

  const onWeek = data.tasks.filter((t) => !t.done && t.date && days.includes(t.date));
  // Frozen when step 2 opens, so a thing stays in view after you give it a day.
  const [waitIds, setWaitIds] = useState<string[]>([]);
  const waiting = waitIds.map((id) => data.tasks.find((t) => t.id === id)).filter((t): t is NonNullable<typeof t> => !!t);
  const toStep1 = () => {
    if (step === 0) setWaitIds(data.tasks.filter((t) => !t.done && (!t.date || t.date < (usable[0] ?? today))).slice(0, 8).map((t) => t.id));
    hapticTap(); setStep(1);
  };

  const close = () => { setStep(0); setWaitIds([]); setPicked(null); setPickedDay(null); setNewTitle(''); onClose(); };

  const give = (id: string, day: string) => {
    hapticTap();
    update((d) => moveTask(d, id, day));
  };

  const addNew = () => {
    if (!newTitle.trim()) return;
    const id = uid();
    update((d) => { d.tasks.push({ id, title: newTitle.trim(), done: false, area: 'personal' }); });
    setWaitIds((w) => [...w, id]);
    setNewTitle('');
  };

  const finish = () => {
    const idea = ideas.find((i) => i.key === picked);
    update((d) => {
      if (idea && pickedDay) d.tasks.push({ id: uid(), title: idea.title, date: pickedDay, time: idea.time, done: false, area: idea.area });
      d.settings.weekPlannedFor = monday;
    });
    hapticSuccess();
    setStep(3);
  };

  const DayChips = ({ value, onPick }: { value?: string; onPick: (d: string) => void }) => (
    <div className="lr-daychips">
      {usable.map((d) => (
        <button key={d} type="button" className={`lr-daychip press${value === d ? ' on' : ''}`} onClick={() => onPick(d)}>
          {d === today ? 'Today' : weekdayShort(d)}
        </button>
      ))}
    </div>
  );

  const counts = days.map((d) => ({ d, n: data.tasks.filter((t) => !t.done && t.date === d).length }));
  const maxN = Math.max(1, ...counts.map((c) => c.n));

  return (
    <Sheet open={open} onClose={close} title="Plan the week" maxWidth={520}>
      <div className="lr-weekdots" aria-hidden>
        {[0, 1, 2].map((i) => <span key={i} className={i <= step ? 'on' : ''} />)}
      </div>

      {step === 0 && (
        <div className="lr-weekstep">
          <p className="eyebrow">1 of 3 · What's on</p>
          <p className="lr-weekstep-title">Your week from {new Date(monday + 'T12:00:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}</p>
          <div className="lr-weekbars">
            {counts.map(({ d, n }) => (
              <div key={d} className={`lr-weekbar${d < today ? ' is-past' : ''}`}>
                <span className="lr-weekbar-n">{n || ''}</span>
                <span className="lr-weekbar-fill" style={{ height: `${10 + (n / maxN) * 54}px` }} />
                <span className="lr-weekbar-day">{weekdayShort(d)}</span>
              </div>
            ))}
          </div>
          {onWeek.length === 0 ? (
            <p className="lr-weekstep-sub">Nothing planned yet. A light week is fine.</p>
          ) : (
            <div className="lr-weeklist">
              {onWeek.sort((a, b) => (a.date! + (a.time ?? '')).localeCompare(b.date! + (b.time ?? ''))).slice(0, 6).map((t) => (
                <div key={t.id}><span>{weekdayShort(t.date!)}{t.time ? ` ${t.time}` : ''}</span>{t.title}</div>
              ))}
              {onWeek.length > 6 && <p className="lr-weekstep-sub">and {onWeek.length - 6} more</p>}
            </div>
          )}
          <Button onClick={toStep1} style={{ alignSelf: 'flex-end' }}>Next</Button>
        </div>
      )}

      {step === 1 && (
        <div className="lr-weekstep">
          <p className="eyebrow">2 of 3 · Waiting</p>
          <p className="lr-weekstep-title">{waiting.length ? 'Give the waiting things a day' : 'Nothing is waiting'}</p>
          <p className="lr-weekstep-sub">{waiting.length ? 'Tap a day, or leave it for someday. Not everything needs a day.' : 'Add anything that is on your mind for this week.'}</p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12, maxHeight: '38vh', overflowY: 'auto' }}>
            {waiting.map((t) => (
              <div key={t.id}>
                <p style={{ fontSize: 14, fontWeight: 550, marginBottom: 6 }}>{t.title}</p>
                <DayChips value={t.date} onPick={(d) => give(t.id, d)} />
              </div>
            ))}
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <TextInput placeholder="Something else for this week" value={newTitle} onChange={(e) => setNewTitle(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') addNew(); }} />
            <Button variant="ghost" onClick={addNew}><Icon name="Plus" size={15} /></Button>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <Button variant="ghost" onClick={() => setStep(0)}>Back</Button>
            <Button onClick={() => { hapticTap(); setStep(2); }}>Next</Button>
          </div>
        </div>
      )}

      {step === 2 && (
        <div className="lr-weekstep">
          <p className="eyebrow">3 of 3 · For you</p>
          <p className="lr-weekstep-title">One thing just for you</p>
          <p className="lr-weekstep-sub">Something that gets you out, or away from the screen.</p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {ideas.map((i) => (
              <button key={i.key} type="button" className={`lr-idea press${picked === i.key ? ' on' : ''}`} onClick={() => { hapticTap(); setPicked(picked === i.key ? null : i.key); }}>
                <Icon name={i.icon} size={17} />
                <span style={{ flex: 1, minWidth: 0, textAlign: 'left' }}>
                  <span style={{ display: 'block', fontSize: 14, fontWeight: 600 }}>{i.title}</span>
                  <span style={{ display: 'block', fontSize: 12, color: 'var(--text-muted)' }}>{i.why}</span>
                </span>
                {picked === i.key && <Icon name="Check" size={16} />}
              </button>
            ))}
          </div>
          {picked && (
            <div>
              <p style={{ fontSize: 13, fontWeight: 600, marginBottom: 6 }}>Which day?</p>
              <DayChips value={pickedDay ?? undefined} onPick={(d) => { hapticTap(); setPickedDay(d); }} />
            </div>
          )}
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <Button variant="ghost" onClick={() => setStep(1)}>Back</Button>
            <Button onClick={finish} disabled={!!picked && !pickedDay}>{picked ? 'Done' : 'Skip and finish'}</Button>
          </div>
        </div>
      )}

      {step === 3 && (
        <div className="lr-weekstep" style={{ alignItems: 'center', textAlign: 'center', padding: '10px 0' }}>
          <motion.span initial={{ scale: 0.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', stiffness: 260, damping: 16 }} className="lr-weekdone">
            <Icon name="Check" size={26} />
          </motion.span>
          <p className="lr-weekstep-title">Your week is ready</p>
          <p className="lr-weekstep-sub">It can change. That's fine. You'll see each day in My day.</p>
          <Button onClick={close}>Close</Button>
        </div>
      )}
    </Sheet>
  );
}
