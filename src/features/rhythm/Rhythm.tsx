// The morning launch (20 seconds: sort what's left from before, pick today's 3 wins)
// and the evening wind-down (tick your wins, how you feel, PC and TV time, one good thing).
import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useState } from 'react';
import { IconMoodCry, IconMoodEmpty, IconMoodHappy, IconMoodSad, IconMoodSmile } from '@tabler/icons-react';
import { useStore } from '../../lib/store';
import { useToast } from '../../ui/Toast';
import { addDays, prettyDate, todayISO } from '../../lib/date';
import { uid } from '../../lib/format';
import { hapticSuccess, hapticTick, hapticWin } from '../../lib/native';
import { cheer } from '../../lib/celebrate';
import { Button, Icon, Toggle } from '../../ui/bits';
import { Sheet, TextInput } from '../../ui/Sheet';
import { springBouncy } from '../../ui/motion';
import { MOOD_LEVELS } from '../health/moodLogic';
import { fromBefore, moveTask } from '../plans/planLogic';
import type { AppData, RhythmSettings, Task } from '../../types';
import { PC_TV_CHOICES, checkinOn, checkinRow, winIdeas, winsOn } from './rhythmLogic';
import './rhythm.css';

const FACES = [IconMoodCry, IconMoodSad, IconMoodEmpty, IconMoodSmile, IconMoodHappy];

const nowHHMM = () => {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

// ==================== Morning launch ====================
export function MorningLaunchSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { data, update } = useStore();
  const toast = useToast();
  const today = todayISO();
  const left = fromBefore(data, today);
  const [step, setStep] = useState<'triage' | 'wins'>('wins');
  const [wins, setWins] = useState<{ text: string; taskId?: string }[]>([]);
  const [typed, setTyped] = useState('');

  useEffect(() => {
    if (!open) return;
    setStep(fromBefore(data, today).length ? 'triage' : 'wins');
    // Wins you already picked today come back, so you can change them.
    setWins(winsOn(data, today).map((t) => ({ text: t.title, taskId: t.id })));
    setTyped('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const triage = (t: Task, to: 'today' | 'later' | 'drop') => {
    hapticTick();
    if (to === 'drop') {
      const prev = t;
      update((d) => { d.tasks = d.tasks.filter((x) => x.id !== t.id); });
      toast('Dropped. No guilt.', () => update((d) => { d.tasks.push(prev); }));
    } else {
      update((d) => moveTask(d, t.id, to === 'today' ? today : undefined));
    }
  };

  const ideas = winIdeas(data, today).filter((i) => !wins.some((w) => w.text.toLowerCase() === i.text.toLowerCase()));
  const add = (w: { text: string; taskId?: string }) => {
    if (!w.text.trim() || wins.length >= 3) return;
    hapticTick();
    setWins((ws) => [...ws, { ...w, text: w.text.trim().slice(0, 120) }]);
  };

  const launch = () => {
    hapticSuccess();
    update((d) => {
      // Wins you took off the list go back to being ordinary tasks.
      for (const t of d.tasks) if (t.win && t.date === today && !wins.some((w) => w.taskId === t.id)) t.win = undefined;
      for (const w of wins) {
        const existing = w.taskId ? d.tasks.find((t) => t.id === w.taskId) : undefined;
        if (existing) { existing.win = true; existing.date = today; continue; }
        d.tasks.push({ id: uid(), title: w.text, date: today, done: false, area: 'personal', win: true });
      }
      // Your first win is the day's big thing, unless you already picked one.
      if (wins[0] && !(d.settings.bigThing && d.settings.bigThing.date === today)) {
        d.settings.bigThing = { date: today, text: wins[0].text };
      }
      checkinRow(d, today).launchedAt = new Date().toISOString();
    });
    toast(wins.length ? `You're set. ${wins.length === 1 ? 'One win' : `${wins.length} wins`} for today.` : 'You’re set for today.');
    onClose();
  };

  const notToday = () => {
    update((d) => { checkinRow(d, today).skippedLaunch = true; });
    onClose();
  };

  return (
    <Sheet open={open} onClose={onClose} title={step === 'triage' ? 'Before you start' : 'Today’s 3 wins'}>
      {step === 'triage' ? (
        <div>
          <p className="lr-rhythm-lead">{left.length === 1 ? 'One thing' : `${left.length} things`} from before. Keep, move or drop each one. Five seconds.</p>
          <div className="lr-rhythm-list">
            <AnimatePresence initial={false}>
              {left.map((t) => (
                <motion.div key={t.id} layout initial={{ opacity: 1 }} exit={{ opacity: 0, height: 0 }} className="lr-rhythm-triage">
                  <div style={{ minWidth: 0 }}>
                    <p className="lr-rhythm-title">{t.title}</p>
                    <p className="lr-rhythm-sub">From {t.date ? prettyDate(t.date) : 'before'}</p>
                  </div>
                  <div className="lr-rhythm-triage-btns">
                    <button type="button" className="press" onClick={() => triage(t, 'today')}>Today</button>
                    <button type="button" className="press" onClick={() => triage(t, 'later')}>Later</button>
                    <button type="button" className="press" onClick={() => triage(t, 'drop')}>Drop</button>
                  </div>
                </motion.div>
              ))}
            </AnimatePresence>
          </div>
          <div className="lr-rhythm-foot">
            <button type="button" className="press lr-rhythm-link" onClick={() => setStep('wins')}>{left.length ? 'Leave the rest for now' : ''}</button>
            <Button onClick={() => setStep('wins')}>Next</Button>
          </div>
        </div>
      ) : (
        <div>
          <p className="lr-rhythm-lead">What would make today a win? Pick up to three. The first one is your big thing.</p>
          <div className="lr-rhythm-wins">
            {[0, 1, 2].map((i) => {
              const w = wins[i];
              return (
                <div key={i} className={`lr-rhythm-win${w ? ' on' : ''}`}>
                  <span className="lr-rhythm-num">{i + 1}</span>
                  {w ? (
                    <>
                      <span className="lr-rhythm-title" style={{ flex: 1 }}>{w.text}</span>
                      <button type="button" className="icon-btn" aria-label={`Remove ${w.text}`} onClick={() => setWins((ws) => ws.filter((_, j) => j !== i))}>
                        <Icon name="X" size={14} />
                      </button>
                    </>
                  ) : i === wins.length ? (
                    <TextInput
                      value={typed}
                      placeholder={i === 0 ? 'e.g. Walk to the park' : 'Another win, or pick below'}
                      onChange={(e) => setTyped(e.target.value)}
                      onKeyDown={(e) => { if (e.key === 'Enter' && typed.trim()) { add({ text: typed }); setTyped(''); } }}
                      onBlur={() => { if (typed.trim()) { add({ text: typed }); setTyped(''); } }}
                      style={{ background: 'transparent', border: 'none', padding: '4px 0' }}
                    />
                  ) : <span className="lr-rhythm-sub">…</span>}
                </div>
              );
            })}
          </div>
          {wins.length < 3 && ideas.length > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 12 }}>
              {ideas.map((i) => (
                <button key={i.text} type="button" className="press lr-rhythm-chip" onClick={() => add(i)}>+ {i.text}</button>
              ))}
            </div>
          )}
          <div className="lr-rhythm-foot">
            <button type="button" className="press lr-rhythm-link" onClick={notToday}>Not today</button>
            <Button onClick={launch} disabled={!wins.length && !typed.trim()}>Start the day</Button>
          </div>
          <Reminder kind="morning" />
        </div>
      )}
    </Sheet>
  );
}

// ==================== Evening wind-down ====================
export function WindDownSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { data, update } = useStore();
  const toast = useToast();
  const today = todayISO();
  const wins = winsOn(data, today);
  const row = checkinOn(data, today);
  const [good, setGood] = useState('');
  const [burst, setBurst] = useState(0);

  useEffect(() => { if (open) setGood(row?.goodThing ?? ''); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [open]);

  const toggleWin = (t: Task) => {
    const done = !t.done;
    update((d) => { const x = d.tasks.find((y) => y.id === t.id); if (x) x.done = done; });
    if (done) {
      const all = wins.filter((w) => w.id !== t.id).every((w) => w.done);
      if (all) { hapticWin(); cheer(true); setBurst((b) => b + 1); } else { hapticSuccess(); cheer(false); }
    } else hapticTick();
  };

  const setMood = (level: 1 | 2 | 3 | 4 | 5) => {
    hapticTick();
    update((d) => {
      const c = checkinRow(d, today);
      // One mood from the wind-down a day: changing it replaces the last one.
      if (c.moodId) d.moods = d.moods.filter((m) => m.id !== c.moodId);
      c.mood = level;
      c.moodId = uid();
      d.moods.push({ id: c.moodId, date: today, at: nowHHMM(), level });
    });
  };

  const setPcTv = (min: number) => {
    hapticTick();
    update((d) => { checkinRow(d, today).pcTvMin = min; });
  };

  const finish = () => {
    hapticSuccess();
    update((d) => {
      const c = checkinRow(d, today);
      c.windDownAt = new Date().toISOString();
      const g = good.trim();
      if (g && g !== c.goodThing) {
        c.goodThing = g;
        d.memories.push({ id: uid(), date: today, text: g });
      }
    });
    const done = wins.filter((w) => w.done).length;
    toast(done === wins.length && wins.length ? 'Every win today. Sleep well.' : done ? `${done} of ${wins.length} wins. That counts. Sleep well.` : 'Day closed. Sleep well.');
    onClose();
  };

  const notTonight = () => {
    update((d) => { checkinRow(d, today).skippedWindDown = true; });
    onClose();
  };

  return (
    <Sheet open={open} onClose={onClose} title="Wind down">
      <p className="lr-rhythm-lead">A minute to close the day. Then put the screen away.</p>

      {wins.length > 0 && (
        <section className="lr-rhythm-section">
          <p className="eyebrow">Today’s wins</p>
          <div className="lr-rhythm-wins" style={{ position: 'relative' }}>
            {wins.map((t) => (
              <button key={t.id} type="button" className={`press lr-rhythm-win tick${t.done ? ' done' : ''}`} onClick={() => toggleWin(t)} aria-pressed={!!t.done}>
                <motion.span key={`${t.id}-${t.done}`} initial={t.done ? { scale: 0.5 } : false} animate={{ scale: 1 }} transition={springBouncy} className="lr-rhythm-check">
                  {t.done && <Icon name="Check" size={14} />}
                </motion.span>
                <span className="lr-rhythm-title" style={{ flex: 1, textAlign: 'left' }}>{t.title}</span>
              </button>
            ))}
            {burst > 0 && <WinBurst key={burst} />}
          </div>
        </section>
      )}

      <section className="lr-rhythm-section">
        <p className="eyebrow">How was today?</p>
        <div className="lr-rhythm-moods" role="group" aria-label="How was today?">
          {MOOD_LEVELS.map((m, i) => {
            const Face = FACES[i];
            const on = row?.mood === m.level;
            return (
              <motion.button key={m.level} type="button" whileTap={{ scale: 0.86 }} transition={springBouncy} onClick={() => setMood(m.level)} aria-pressed={on} aria-label={m.label}
                style={{ background: on ? m.soft : 'var(--surface-tint)', color: on ? m.color : 'var(--text-secondary)', borderColor: on ? m.color : 'transparent' }}>
                <Face size={24} stroke={1.7} />
                <span>{m.label}</span>
              </motion.button>
            );
          })}
        </div>
      </section>

      <section className="lr-rhythm-section">
        <p className="eyebrow">Time on the PC or TV today</p>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {PC_TV_CHOICES.map((c) => (
            <button key={c.min} type="button" className={`press lr-rhythm-chip${row?.pcTvMin === c.min ? ' on' : ''}`} onClick={() => setPcTv(c.min)}>{c.label}</button>
          ))}
        </div>
        <PcTvLine data={data} />
      </section>

      <section className="lr-rhythm-section">
        <p className="eyebrow">One good thing from today</p>
        <TextInput value={good} placeholder="Optional. It goes in your memory jar." onChange={(e) => setGood(e.target.value)} />
      </section>

      <div className="lr-rhythm-foot">
        <button type="button" className="press lr-rhythm-link" onClick={notTonight}>Not tonight</button>
        <Button onClick={finish}>Close the day</Button>
      </div>
      <Reminder kind="evening" />
    </Sheet>
  );
}

/** Your PC and TV time over the last week, in one calm line. */
function PcTvLine({ data }: { data: AppData }) {
  const today = todayISO();
  const days = Array.from({ length: 7 }, (_, i) => checkinOn(data, addDays(today, i - 7))?.pcTvMin).filter((x): x is number => typeof x === 'number');
  if (days.length < 3) return null;
  const avg = Math.round(days.reduce((s, x) => s + x, 0) / days.length);
  const h = Math.floor(avg / 60); const m = avg % 60;
  return <p className="lr-rhythm-sub" style={{ marginTop: 8 }}>The last week averaged {h ? `${h} h ` : ''}{m ? `${m} min` : h ? '' : 'none'} a day.</p>;
}

function WinBurst() {
  const sparks = Array.from({ length: 14 }, (_, i) => i);
  const colors = ['var(--ring-money)', 'var(--ring-habits)', 'var(--ring-outside)', '#ff6b8b'];
  return (
    <span aria-hidden className="lr-rhythm-burst">
      {sparks.map((i) => {
        const a = (i / sparks.length) * Math.PI * 2;
        return (
          <motion.i key={i} initial={{ x: 0, y: 0, opacity: 1, scale: 1 }}
            animate={{ x: Math.cos(a) * 90, y: Math.sin(a) * 50, opacity: 0, scale: 0.4 }}
            transition={{ duration: 0.8, ease: [0.2, 0.8, 0.3, 1] }}
            style={{ background: colors[i % colors.length] }} />
        );
      })}
    </span>
  );
}

// ==================== Reminder switch ====================
function Reminder({ kind }: { kind: 'morning' | 'evening' }) {
  const { data, update } = useStore();
  const r = data.settings.rhythm ?? {};
  const on = kind === 'morning' ? !!r.morning : !!r.evening;
  const at = kind === 'morning' ? r.morningAt ?? '08:00' : r.eveningAt ?? '21:00';
  const set = (patch: Partial<RhythmSettings>) => update((d) => { d.settings.rhythm = { ...(d.settings.rhythm ?? {}), ...patch }; });
  return (
    <div className="lr-rhythm-reminder">
      <div style={{ flex: 1 }}>
        <p style={{ fontSize: 13, fontWeight: 500 }}>Remind me {kind === 'morning' ? 'each morning' : 'each evening'}</p>
        <p className="lr-rhythm-sub">
          Only if it’s not done yet.{!data.settings.notificationsEnabled && on ? ' Turn on notifications in Settings for it to arrive.' : ''}
        </p>
      </div>
      {on && (
        <input type="time" value={at} aria-label="Reminder time" className="lr-rhythm-time"
          onChange={(e) => e.target.value && set(kind === 'morning' ? { morningAt: e.target.value } : { eveningAt: e.target.value })} />
      )}
      <Toggle checked={on} label={`Remind me ${kind === 'morning' ? 'each morning' : 'each evening'}`} onChange={(v) => set(kind === 'morning' ? { morning: v } : { evening: v })} />
    </div>
  );
}
