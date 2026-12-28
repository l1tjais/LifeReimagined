// Life → Chapter: your story, one chapter at a time. Each chapter is a theme
// for three months with three goals you reach by living (time outside, good
// nights, people seen). Two of three clear it and open the next chapter; the
// journey shows every chapter so far, with its stars. Today leans toward the
// open chapter (see chapterLogic.ts) and cheers when a goal is reached.
import { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { useStore } from '../../lib/store';
import { useToast } from '../../ui/Toast';
import { Button, Card, Icon } from '../../ui/bits';
import { Sheet, TextInput } from '../../ui/Sheet';
import { hapticSuccess, hapticTap } from '../../lib/native';
import { todayISO } from '../../lib/date';
import { uid } from '../../lib/format';
import type { AppData, Chapter, ChapterLean, ChapterPace } from '../../types';
import {
  LEANS, LOOK_BACK_EVENT_NAME, chapterEnd, chapterStats, chapterWeek, defaultTitle, endedChapter,
  chapterDate, leanInfo, openChapter, stepDays, takeLookBackRequest,
} from './chapterLogic';
import {
  GOALS, PACES, TO_CLEAR, attemptOf, chapterNumber, goalStates, isCleared, makeGoals, nextNumber, stageName, starText,
} from './chapterGoals';
import type { GoalState } from './chapterGoals';
import '../about/about.css';
import './chapters.css';

/** One line for the folded row. */
export function chapterSummary(d: AppData): string {
  const c = openChapter(d);
  if (!c) return d.chapters.length ? `Chapter ${nextNumber(d)} is open · start it when you're ready` : 'Your story, three months at a time';
  const n = chapterNumber(d, c);
  const stars = goalStates(d, c).filter((g) => g.done).length;
  if (todayISO() > c.end) return `Chapter ${n} · ended, time to look back`;
  return `Chapter ${n} · ${c.title} · ${starText(stars)}`;
}

const FELT: { id: NonNullable<NonNullable<Chapter['lookBack']>['felt']>; label: string }[] = [
  { id: 'better', label: 'Better than I hoped' },
  { id: 'okay', label: 'It was okay' },
  { id: 'didnt', label: "It didn't stick" },
];

export function ChapterCard() {
  const { data } = useStore();
  const open = openChapter(data);
  const ended = endedChapter(data);
  const [lookBack, setLookBack] = useState(false);
  const [editing, setEditing] = useState(false);

  // Today's "Look back" button opens the look back here.
  useEffect(() => {
    if (takeLookBackRequest()) setLookBack(true);
    const h = () => { takeLookBackRequest(); setLookBack(true); };
    window.addEventListener(LOOK_BACK_EVENT_NAME, h);
    return () => window.removeEventListener(LOOK_BACK_EVENT_NAME, h);
  }, []);

  return (
    <div id="chapter" className="lr-fold-stack" style={{ scrollMarginTop: 16 }}>
      {open && !editing ? (
        <OpenChapter c={open} ended={!!ended} onLookBack={() => setLookBack(true)} onEdit={() => setEditing(true)} />
      ) : (
        <StartChapter key={open?.id ?? `new-${data.chapters.length}`} editing={editing ? open : null} onDone={() => setEditing(false)} />
      )}
      {data.chapters.length > 0 && <Journey />}
      {open && <LookBackSheet c={open} open={lookBack} onClose={() => setLookBack(false)} />}
    </div>
  );
}

// ---------- Starting (or changing) a chapter ----------

function StartChapter({ editing, onDone }: { editing: Chapter | null; onDone: () => void }) {
  const { data, update } = useStore();
  const toast = useToast();
  const t = todayISO();
  const last = [...data.chapters].sort((a, b) => b.start.localeCompare(a.start))[0];
  // Not cleared last time: the same number again, gentler unless you pick otherwise.
  const retry = !editing && !!last?.closedOn && !isCleared(last);
  const number = editing ? chapterNumber(data, editing) : nextNumber(data);
  const [lean, setLean] = useState<ChapterLean | null>(editing?.lean ?? (retry ? last.lean : null));
  const start = editing?.start ?? t;
  const end = editing?.end ?? chapterEnd(start);
  const [title, setTitle] = useState(editing?.title ?? (retry ? defaultTitle(last.lean, start) : ''));
  const [titleTouched, setTitleTouched] = useState(!!editing);
  const [why, setWhy] = useState(editing?.why ?? (retry ? last.why ?? '' : ''));
  const [steps, setSteps] = useState<string[]>(editing?.steps ?? (retry ? last.steps : []));
  const [pace, setPace] = useState<ChapterPace>(editing?.pace ?? (retry ? 'gentle' : 'steady'));
  const [own, setOwn] = useState('');
  const info = lean ? leanInfo(lean) : null;
  const options = info ? [...info.steps, ...steps.filter((s) => !info.steps.includes(s))] : steps;
  const preview = useMemo(() => (lean ? makeGoals(data, lean, start, end, pace, steps.length > 0) : []), [data, lean, start, end, pace, steps.length]);

  const pickLean = (l: ChapterLean) => {
    hapticTap();
    setLean(l);
    if (!titleTouched) setTitle(defaultTitle(l, start));
  };
  const toggleStep = (s: string) => {
    hapticTap();
    setSteps((cur) => (cur.includes(s) ? cur.filter((x) => x !== s) : cur.length >= 3 ? cur : [...cur, s]));
  };
  const addOwn = () => {
    const v = own.trim();
    if (!v || steps.length >= 3) return;
    hapticTap();
    setSteps((cur) => (cur.includes(v) ? cur : [...cur, v]));
    setOwn('');
  };
  const cleanTitle = title.trim().replace(/:\s*$/, '');
  const canSave = !!lean && cleanTitle.length > 0;

  const save = () => {
    if (!lean || !canSave) return;
    hapticSuccess();
    if (editing) {
      update((d) => {
        const c = d.chapters.find((x) => x.id === editing.id);
        if (!c) return;
        const same = c.lean === lean && (c.pace ?? 'steady') === pace && (c.steps.length > 0) === (steps.length > 0);
        c.title = cleanTitle; c.lean = lean; c.why = why.trim() || undefined; c.steps = steps; c.pace = pace;
        if (!same) {
          // New goals; the ones that stayed keep being reached.
          c.goals = makeGoals(d, lean, c.start, c.end, pace, steps.length > 0);
          const ids = new Set(c.goals.map((g) => g.id));
          c.reached = Object.fromEntries(Object.entries(c.reached ?? {}).filter(([k]) => ids.has(k)));
          if (Object.keys(c.reached).length < TO_CLEAR) { c.clearedOn = undefined; c.clearSeen = undefined; }
        }
      });
      toast('Chapter updated');
    } else {
      const ch: Chapter = { id: uid(), title: cleanTitle, lean, why: why.trim() || undefined, steps, start, end, pace, goals: preview };
      update((d) => { d.chapters.push(ch); });
      toast(`Chapter ${number} started. Today will lean toward it.`, () => update((d) => { d.chapters = d.chapters.filter((x) => x.id !== ch.id); }));
    }
    onDone();
  };

  return (
    <Card style={{ padding: 20 }}>
      <p className="lr-chapter-eyebrow">{retry ? `Chapter ${number}, another go` : `Chapter ${number}`}</p>
      <p className="lr-chapter-title" style={{ marginTop: 2 }}>
        {editing ? 'Change this chapter' : number === 1 && !retry ? 'Start your story' : retry ? 'Try it again, your way' : 'Your next chapter is open'}
      </p>
      <p className="lr-about-sub">
        {editing
          ? 'The dates stay the same.'
          : retry
            ? `Last time didn't quite clear. Same theme with gentler goals, or something else. Runs until ${chapterDate(end)}.`
            : `One theme for three months, until ${chapterDate(end)}. Reach ${TO_CLEAR} of its 3 goals by living, and chapter ${number + 1} opens.`}
      </p>

      <div className="lr-q lr-q-next">
        <p className="lr-q-ask">What should it be about?</p>
        <div className="lr-q-chips">
          {LEANS.map((l) => (
            <button key={l.id} type="button" className="press" aria-pressed={lean === l.id} onClick={() => pickLean(l.id)}>{l.name}</button>
          ))}
        </div>
      </div>

      {lean && (
        <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.18 }}>
          <div className="lr-q lr-q-next">
            <p className="lr-q-ask">Give it a name</p>
            <p className="lr-q-why">Shown at the top of Today while it runs.</p>
            <div className="lr-q-own">
              <TextInput value={title} maxLength={48} placeholder={`${defaultTitle(lean, start)}…`} onChange={(e) => { setTitle(e.target.value); setTitleTouched(true); }} />
            </div>
          </div>

          <div className="lr-q">
            <p className="lr-q-ask">What will it look like? <span style={{ fontWeight: 400, color: 'var(--text-muted)' }}>Up to 3</span></p>
            <p className="lr-q-why">Small things, offered on Today one a day. Doing them becomes one of the goals.</p>
            <div className="lr-q-chips">
              {options.map((s) => (
                <button key={s} type="button" className="press" aria-pressed={steps.includes(s)} onClick={() => toggleStep(s)}>{s}</button>
              ))}
            </div>
            {steps.length < 3 && (
              <div className="lr-q-own">
                <TextInput value={own} maxLength={48} placeholder="Or type your own" onChange={(e) => setOwn(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') addOwn(); }} />
                {own.trim() && <Button variant="ghost" onClick={addOwn}>Add</Button>}
              </div>
            )}
          </div>

          <div className="lr-q">
            <p className="lr-q-ask">How hard?</p>
            <div className="lr-q-chips">
              {PACES.map((p) => (
                <button key={p.id} type="button" className="press" aria-pressed={pace === p.id} onClick={() => { hapticTap(); setPace(p.id); }}>{p.name}</button>
              ))}
            </div>
            <p className="lr-q-why" style={{ marginTop: 6 }}>{PACES.find((p) => p.id === pace)?.desc}. Your goals, reach {TO_CLEAR} of 3:</p>
            <div className="lr-chapter-goals" style={{ marginTop: 8 }}>
              {preview.map((g) => (
                <div key={g.id} className="lr-chapter-goal">
                  <span className="lr-chapter-goal-icon"><Icon name={GOALS[g.kind].icon} size={15} /></span>
                  <span className="lr-chapter-goal-label" style={{ alignSelf: 'center' }}>{GOALS[g.kind].label(g.target, data, { start, end } as Chapter)}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="lr-q">
            <p className="lr-q-ask">Why it matters <span style={{ fontWeight: 400, color: 'var(--text-muted)' }}>Optional</span></p>
            <div className="lr-q-own">
              <TextInput value={why} maxLength={80} placeholder="I feel better on days I've been out" onChange={(e) => setWhy(e.target.value)} />
            </div>
          </div>
        </motion.div>
      )}

      <div style={{ display: 'flex', gap: 8, marginTop: 18, flexWrap: 'wrap' }}>
        <Button onClick={save} disabled={!canSave}>{editing ? 'Save' : `Start chapter ${number}`}</Button>
        {editing && <Button variant="ghost" onClick={onDone}>Cancel</Button>}
      </div>
    </Card>
  );
}

// ---------- The open chapter ----------

function GoalRow({ g, tone }: { g: GoalState; tone: string }) {
  return (
    <div className="lr-chapter-goal" data-done={g.done || undefined}>
      <span className="lr-chapter-goal-icon" style={g.done ? { background: 'var(--good)', color: 'var(--surface-solid)' } : undefined}>
        <Icon name={g.done ? 'Check' : g.icon} size={15} />
      </span>
      <div style={{ minWidth: 0, flex: 1 }}>
        <div className="lr-chapter-goal-top">
          <span className="lr-chapter-goal-label">{g.label}</span>
          <span className="lr-chapter-goal-star" style={{ color: g.done ? 'var(--sand)' : 'var(--text-muted)' }}>{g.done ? '★' : '☆'}</span>
        </div>
        <div className="lr-chapter-bar lr-chapter-bar-thin" aria-hidden>
          <motion.span initial={{ width: 0 }} animate={{ width: `${g.share * 100}%` }} transition={{ duration: 0.6, ease: 'easeOut' }} style={{ background: g.done ? 'var(--good)' : tone }} />
        </div>
        <p className="lr-chapter-goal-text">{g.done ? 'Reached' : g.text}</p>
      </div>
    </div>
  );
}

function OpenChapter({ c, ended, onLookBack, onEdit }: { c: Chapter; ended: boolean; onLookBack: () => void; onEdit: () => void }) {
  const { data, update } = useStore();
  const toast = useToast();
  const t = todayISO();
  const info = leanInfo(c.lean);
  const w = chapterWeek(c);
  const goals = goalStates(data, c);
  const stars = goals.filter((g) => g.done).length;
  const cleared = !!c.clearedOn || stars >= TO_CLEAR;
  const n = chapterNumber(data, c);
  const attempt = attemptOf(data, c);
  const sd = stepDays(c);
  const doneToday = c.done?.[t];
  const [endTap, setEndTap] = useState(false);
  // Seen here, so Today doesn't announce it again.
  useEffect(() => {
    if (c.clearedOn && !c.clearSeen) update((d) => { const x = d.chapters.find((y) => y.id === c.id); if (x) x.clearSeen = true; });
  }, [c.clearedOn, c.clearSeen, c.id, update]);

  const tick = (s: string) => {
    if (doneToday === s) {
      hapticTap();
      update((d) => { const x = d.chapters.find((y) => y.id === c.id); if (x?.done) delete x.done[t]; });
      return;
    }
    hapticSuccess();
    update((d) => { const x = d.chapters.find((y) => y.id === c.id); if (x) x.done = { ...(x.done ?? {}), [t]: s }; });
    toast('Nice. That counts for today.');
  };

  const endEarly = () => {
    if (!endTap) { hapticTap(); setEndTap(true); window.setTimeout(() => setEndTap(false), 4000); return; }
    setEndTap(false);
    onLookBack();
  };

  const progress = ended ? 1 : (w.week - 1 + 0.5) / w.weeks;

  return (
    <Card style={{ padding: 20 }}>
      <div className="lr-chapter-top">
        <span className="lr-chapter-num" style={{ background: `color-mix(in srgb, ${info.tone} 16%, transparent)`, color: info.tone }}>{n}</span>
        <div style={{ minWidth: 0, flex: 1 }}>
          <p className="lr-chapter-eyebrow">Chapter {n}{attempt > 1 ? `, try ${attempt}` : ''} · {chapterDate(c.start)} to {chapterDate(c.end)}</p>
          <p className="lr-chapter-title">{c.title}</p>
          {c.why && <p className="lr-chapter-why">“{c.why}”</p>}
        </div>
        <span className="lr-chapter-stars" aria-label={`${stars} of 3 stars`}>{starText(stars)}</span>
      </div>

      <div className="lr-chapter-bar" aria-hidden>
        <motion.span initial={{ width: 0 }} animate={{ width: `${Math.min(100, progress * 100)}%` }} transition={{ duration: 0.6, ease: 'easeOut' }} style={{ background: info.tone }} />
      </div>
      <p className="lr-chapter-meta">
        {ended ? 'The three months are up.' : `Week ${w.week} of ${w.weeks} · ${w.daysLeft} day${w.daysLeft === 1 ? '' : 's'} left`}
      </p>

      {cleared && !ended && (
        <motion.div className="lr-chapter-cleared" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}>
          <p style={{ fontSize: 14, fontWeight: 600 }}>Chapter {n} cleared. Chapter {n + 1} is open.</p>
          <p className="lr-about-sub" style={{ marginTop: 2 }}>
            {stars < 3 ? 'Start the next one now, or stay for the third star until this chapter ends.' : 'All three stars. Move on whenever you like.'}
          </p>
          <Button style={{ marginTop: 10 }} onClick={() => { hapticTap(); onLookBack(); }}>Start chapter {n + 1}</Button>
        </motion.div>
      )}

      {ended && (
        <div className="lr-chapter-ended">
          <p style={{ fontSize: 14, fontWeight: 600 }}>{cleared ? 'Time to look back' : 'Time to look back, then try again'}</p>
          <p className="lr-about-sub" style={{ marginTop: 2 }}>
            {cleared ? `You cleared it. Two minutes, then chapter ${n + 1} is yours.` : `Two minutes on what changed. Chapter ${n} stays open for another go.`}
          </p>
          <Button style={{ marginTop: 10 }} onClick={() => { hapticTap(); onLookBack(); }}>Look back</Button>
        </div>
      )}

      <div className="lr-q">
        <p className="lr-q-ask">Goals <span style={{ fontWeight: 400, color: 'var(--text-muted)' }}>{cleared ? 'cleared' : `reach ${TO_CLEAR} of 3 to clear`}</span></p>
        <div className="lr-chapter-goals">
          {goals.map((g) => <GoalRow key={g.goal.id} g={g} tone={info.tone} />)}
        </div>
      </div>

      {!ended && c.steps.length > 0 && (
        <div className="lr-q">
          <p className="lr-q-ask">Today</p>
          <p className="lr-q-why">Did one of these? Tap it. {sd.done > 0 ? `${sd.done} of ${sd.days} days so far.` : ''}</p>
          <div className="lr-chapter-steps">
            {c.steps.map((s) => (
              <button key={s} type="button" className="press" aria-pressed={doneToday === s} onClick={() => tick(s)}>
                <span className="lr-chapter-tick">{doneToday === s && <Icon name="Check" size={13} />}</span>
                {s}
              </button>
            ))}
          </div>
        </div>
      )}

      {!ended && (
        <div style={{ display: 'flex', gap: 8, marginTop: 16, flexWrap: 'wrap' }}>
          <Button variant="ghost" onClick={() => { hapticTap(); onEdit(); }}><Icon name="Pencil" size={14} /> Change it</Button>
          {!cleared && <Button variant="ghost" onClick={endEarly}>{endTap ? 'Tap again: it won’t count as cleared' : 'End it early'}</Button>}
        </div>
      )}
    </Card>
  );
}

function StatRow({ s }: { s: ReturnType<typeof chapterStats>[number] }) {
  return (
    <div className="lr-chapter-stat">
      <span className="lr-chapter-stat-label">{s.label}</span>
      <span className="lr-chapter-stat-value num">
        {s.before !== null && <span className="lr-chapter-stat-before">{s.before} →</span>}
        <span style={{ color: s.better === true ? 'var(--good)' : undefined }}>{s.during}</span>
      </span>
    </div>
  );
}

// ---------- The look back ----------

function LookBackSheet({ c, open, onClose }: { c: Chapter; open: boolean; onClose: () => void }) {
  const { data, update } = useStore();
  const toast = useToast();
  const t = todayISO();
  const early = t <= c.end;
  const stats = chapterStats(data, c);
  const goals = goalStates(data, c);
  const stars = goals.filter((g) => g.done).length;
  const cleared = !!c.clearedOn || stars >= TO_CLEAR;
  const n = chapterNumber(data, c);
  const info = leanInfo(c.lean);
  const [felt, setFelt] = useState<NonNullable<Chapter['lookBack']>['felt']>(c.lookBack?.felt);
  const [keep, setKeep] = useState(c.lookBack?.keep ?? '');
  const better = stats.filter((s) => s.better === true);

  const close = () => {
    hapticSuccess();
    const before = { closedOn: c.closedOn, lookBack: c.lookBack, end: c.end, clearedOn: c.clearedOn, goals: c.goals };
    update((d) => {
      const x = d.chapters.find((y) => y.id === c.id);
      if (!x) return;
      if (!x.goals) x.goals = goals.map((g) => g.goal);
      if (cleared && !x.clearedOn) x.clearedOn = t;
      x.clearSeen = true;
      x.closedOn = t;
      if (early) x.end = t; // ended early: the chapter is as long as it ran
      x.lookBack = { felt, keep: keep.trim() || undefined };
    });
    onClose();
    toast(cleared ? `Chapter ${n} done. Chapter ${n + 1} is open.` : `Chapter ${n} is open for another go, whenever you like.`, () => update((d) => {
      const x = d.chapters.find((y) => y.id === c.id);
      if (x) { x.closedOn = before.closedOn; x.lookBack = before.lookBack; x.end = before.end; x.clearedOn = before.clearedOn; x.goals = before.goals; }
    }));
  };

  return (
    <Sheet open={open} onClose={onClose} title={early ? (cleared ? `On to chapter ${n + 1}` : 'End this chapter') : 'Look back'}>
      <p className="lr-chapter-eyebrow">Chapter {n} · {chapterDate(c.start)} to {chapterDate(early ? t : c.end)}</p>
      <p className="lr-chapter-title" style={{ marginTop: 2 }}>{c.title}</p>
      <p className="lr-chapter-stars lr-chapter-stars-big" aria-label={`${stars} of 3 stars`}>{starText(stars)}</p>
      <p className="lr-chapter-lead">
        {cleared ? `Cleared, with ${stars} of 3 goals. ` : `Not cleared this time: ${stars} of 3 goals. That's fine, it stays open for another go. `}
        {better.length > 0 ? `Better than before it: ${better.map((s) => s.label.charAt(0).toLowerCase() + s.label.slice(1)).join(', ')}.` : ''}
      </p>

      <div className="lr-chapter-goals" style={{ marginTop: 12 }}>
        {goals.map((g) => <GoalRow key={g.goal.id} g={g} tone={info.tone} />)}
      </div>

      {stats.length > 0 && (
        <>
          <div className="lr-chapter-stats" style={{ marginTop: 12 }}>
            {stats.map((s) => <StatRow key={s.label} s={s} />)}
          </div>
          {stats.some((s) => s.before !== null) && (
            <p className="lr-q-why" style={{ marginTop: 6 }}>The first number is the same stretch of days just before the chapter.</p>
          )}
        </>
      )}

      <div className="lr-q">
        <p className="lr-q-ask">How did it go?</p>
        <div className="lr-q-chips">
          {FELT.map((f) => (
            <button key={f.id} type="button" className="press" aria-pressed={felt === f.id} onClick={() => { hapticTap(); setFelt(felt === f.id ? undefined : f.id); }}>{f.label}</button>
          ))}
        </div>
      </div>
      <div className="lr-q">
        <p className="lr-q-ask">What do you keep from it?</p>
        <p className="lr-q-why">One line. It stays with the chapter in your story.</p>
        <div className="lr-q-own">
          <TextInput value={keep} maxLength={100} placeholder="A walk after school makes the evening better" onChange={(e) => setKeep(e.target.value)} />
        </div>
      </div>

      <div style={{ display: 'flex', gap: 8, marginTop: 20, flexWrap: 'wrap' }}>
        <Button onClick={close}>{cleared ? `Close it, open chapter ${n + 1}` : 'Close the chapter'}</Button>
        <Button variant="ghost" onClick={onClose}>{early ? 'Keep going' : 'Later'}</Button>
      </div>
    </Sheet>
  );
}

// ---------- Your story so far ----------

function Journey() {
  const { data } = useStore();
  const list = [...data.chapters].sort((a, b) => a.start.localeCompare(b.start));
  const cleared = list.filter((c) => c.closedOn && isCleared(c)).length;
  const totalStars = list.reduce((s, c) => s + goalStates(data, c).filter((g) => g.done).length, 0);
  const open = openChapter(data);
  const openN = open ? chapterNumber(data, open) : 0;
  const openCleared = open ? !!open.clearedOn || goalStates(data, open).filter((g) => g.done).length >= TO_CLEAR : false;
  const locked = !!open && !openCleared;
  const last = list[list.length - 1];
  const retry = !open && !!last && !isCleared(last);
  const nextLabel = open ? `Chapter ${openN + 1}${locked ? ` · opens at ${TO_CLEAR} of 3 goals` : ' · open'}` : `Chapter ${nextNumber(data)} · ${retry ? 'ready for another go' : 'open now'}`;

  return (
    <Card style={{ padding: 20 }}>
      <div className="lr-about-head" style={{ justifyContent: 'space-between' }}>
        <div className="lr-about-head">
          <Icon name="Compass" size={16} style={{ color: 'var(--sand)' }} />
          <p style={{ fontSize: 15, fontWeight: 500 }}>Your story</p>
        </div>
        <span className="lr-chapter-stage">{stageName(cleared)}</span>
      </div>
      <p className="lr-about-sub">
        {cleared} chapter{cleared === 1 ? '' : 's'} cleared · {totalStars} star{totalStars === 1 ? '' : 's'} · only life off the screen counts
      </p>
      <ol className="lr-journey">
        {list.map((c) => {
          const info = leanInfo(c.lean);
          const n = chapterNumber(data, c);
          const stars = goalStates(data, c).filter((g) => g.done).length;
          const isOpen = !c.closedOn;
          const ok = isCleared(c);
          const felt = FELT.find((f) => f.id === c.lookBack?.felt)?.label;
          return (
            <li key={c.id} className="lr-journey-node" data-state={isOpen ? 'now' : ok ? 'cleared' : 'tried'}>
              <span className="lr-journey-dot" style={{ background: isOpen || ok ? info.tone : undefined }}>{ok && !isOpen ? <Icon name="Check" size={13} /> : n}</span>
              <div style={{ minWidth: 0, flex: 1 }}>
                <p className="lr-journey-title">
                  Chapter {n}{isOpen ? ' · now' : ok ? '' : ' · not cleared'}
                  <span className="lr-chapter-stars" style={{ marginLeft: 8 }}>{starText(stars)}</span>
                </p>
                <p className="lr-insight-body">{c.title} · {chapterDate(c.start)} to {chapterDate(c.end)}{felt ? ` · ${felt}` : ''}</p>
                {c.lookBack?.keep && <p className="lr-insight-use">Kept: {c.lookBack.keep}</p>}
              </div>
            </li>
          );
        })}
        <li className="lr-journey-node" data-state={locked ? 'locked' : 'next'}>
          <span className="lr-journey-dot">{locked ? <Icon name="Shield" size={13} /> : <Icon name="Plus" size={13} />}</span>
          <div style={{ minWidth: 0, flex: 1 }}>
            <p className="lr-journey-title">{nextLabel}</p>
            <p className="lr-insight-body">{locked ? 'Opens by living: going out, moving, sleeping well, seeing people.' : open ? 'Start it when you are ready, or stay for the third star first.' : 'Pick its theme whenever you are ready.'}</p>
          </div>
        </li>
      </ol>
    </Card>
  );
}
