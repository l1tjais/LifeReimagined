// Life → Chapter: start a three-month theme, see how it's going, and look back
// when it ends. Today leans toward the open chapter (see chapters.ts).
import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { useStore } from '../../lib/store';
import { useToast } from '../../ui/Toast';
import { Button, Card, Icon } from '../../ui/bits';
import { Sheet, TextInput } from '../../ui/Sheet';
import { hapticSuccess, hapticTap } from '../../lib/native';
import { todayISO } from '../../lib/date';
import { uid } from '../../lib/format';
import type { AppData, Chapter, ChapterLean } from '../../types';
import {
  LEANS, LOOK_BACK_EVENT_NAME, chapterEnd, chapterName, chapterStats, chapterWeek, defaultTitle, endedChapter,
  chapterDate, leanInfo, openChapter, stepDays, takeLookBackRequest,
} from './chapterLogic';
import '../about/about.css';
import './chapters.css';

/** One line for the folded row. */
export function chapterSummary(d: AppData): string {
  const c = openChapter(d);
  if (!c) return d.chapters.length ? 'No chapter right now · start the next one' : 'A theme for the next three months';
  if (todayISO() > c.end) return `${c.title} · ended, time to look back`;
  const w = chapterWeek(c);
  return `${c.title} · week ${w.week} of ${w.weeks}`;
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

  const past = data.chapters.filter((c) => c.closedOn).sort((a, b) => b.start.localeCompare(a.start));

  return (
    <div id="chapter" className="lr-fold-stack" style={{ scrollMarginTop: 16 }}>
      {open && !editing ? (
        <OpenChapter c={open} ended={!!ended} onLookBack={() => setLookBack(true)} onEdit={() => setEditing(true)} />
      ) : (
        <StartChapter key={open?.id ?? 'new'} editing={editing ? open : null} onDone={() => setEditing(false)} />
      )}
      {past.length > 0 && <PastChapters list={past} />}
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
  const [lean, setLean] = useState<ChapterLean | null>(editing?.lean ?? null);
  const [title, setTitle] = useState(editing?.title ?? '');
  const [titleTouched, setTitleTouched] = useState(!!editing);
  const [why, setWhy] = useState(editing?.why ?? '');
  const [steps, setSteps] = useState<string[]>(editing?.steps ?? []);
  const [own, setOwn] = useState('');
  const start = editing?.start ?? t;
  const end = editing?.end ?? chapterEnd(start);
  const info = lean ? leanInfo(lean) : null;
  const options = info ? [...info.steps, ...steps.filter((s) => !info.steps.includes(s))] : steps;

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
        if (c) { c.title = cleanTitle; c.lean = lean; c.why = why.trim() || undefined; c.steps = steps; }
      });
      toast('Chapter updated');
    } else {
      const ch: Chapter = { id: uid(), title: cleanTitle, lean, why: why.trim() || undefined, steps, start, end };
      update((d) => { d.chapters.push(ch); });
      toast('Chapter started. Today will lean toward it.', () => update((d) => { d.chapters = d.chapters.filter((x) => x.id !== ch.id); }));
    }
    onDone();
  };

  return (
    <Card style={{ padding: 20 }}>
      <div className="lr-about-head">
        <Icon name="Compass" size={16} style={{ color: 'var(--accent)' }} />
        <p style={{ fontSize: 15, fontWeight: 500 }}>{editing ? 'Change this chapter' : last ? 'Start the next chapter' : 'Start a chapter'}</p>
      </div>
      <p className="lr-about-sub">
        {editing
          ? 'The dates stay the same.'
          : `One theme for three months, until ${chapterDate(end)}. Today leans toward it, and when it ends you get a short look back.`}
      </p>

      <div className="lr-q">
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
            <p className="lr-q-why">Small things, offered on Today one a day. Tick them when you do them.</p>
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
            <p className="lr-q-ask">Why it matters <span style={{ fontWeight: 400, color: 'var(--text-muted)' }}>Optional</span></p>
            <div className="lr-q-own">
              <TextInput value={why} maxLength={80} placeholder="I feel better on days I've been out" onChange={(e) => setWhy(e.target.value)} />
            </div>
          </div>
        </motion.div>
      )}

      <div style={{ display: 'flex', gap: 8, marginTop: 18, flexWrap: 'wrap' }}>
        <Button onClick={save} disabled={!canSave}>{editing ? 'Save' : 'Start the chapter'}</Button>
        {editing && <Button variant="ghost" onClick={onDone}>Cancel</Button>}
      </div>
    </Card>
  );
}

// ---------- The open chapter ----------

function OpenChapter({ c, ended, onLookBack, onEdit }: { c: Chapter; ended: boolean; onLookBack: () => void; onEdit: () => void }) {
  const { data, update } = useStore();
  const toast = useToast();
  const t = todayISO();
  const info = leanInfo(c.lean);
  const w = chapterWeek(c);
  const stats = chapterStats(data, c).slice(0, 2);
  const sd = stepDays(c);
  const doneToday = c.done?.[t];
  const [endTap, setEndTap] = useState(false);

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
        <span className="lr-insight-icon" style={{ color: info.tone, background: `color-mix(in srgb, ${info.tone} 14%, transparent)` }}>
          <Icon name={info.icon} size={17} />
        </span>
        <div style={{ minWidth: 0, flex: 1 }}>
          <p className="lr-chapter-eyebrow">{chapterName(c)} · {chapterDate(c.start)} to {chapterDate(c.end)}</p>
          <p className="lr-chapter-title">{c.title}</p>
          {c.why && <p className="lr-chapter-why">“{c.why}”</p>}
        </div>
      </div>

      <div className="lr-chapter-bar" aria-hidden>
        <motion.span initial={{ width: 0 }} animate={{ width: `${Math.min(100, progress * 100)}%` }} transition={{ duration: 0.6, ease: 'easeOut' }} style={{ background: info.tone }} />
      </div>
      <p className="lr-chapter-meta">
        {ended ? 'The three months are up.' : `Week ${w.week} of ${w.weeks} · ${w.daysLeft} day${w.daysLeft === 1 ? '' : 's'} left`}
      </p>

      {ended && (
        <div className="lr-chapter-ended">
          <p style={{ fontSize: 14, fontWeight: 600 }}>Time to look back</p>
          <p className="lr-about-sub" style={{ marginTop: 2 }}>Two minutes: what changed, how it felt, and what you keep.</p>
          <Button style={{ marginTop: 10 }} onClick={() => { hapticTap(); onLookBack(); }}>Look back</Button>
        </div>
      )}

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

      {!ended && stats.length > 0 && (
        <div className="lr-q">
          <p className="lr-q-ask">So far</p>
          <div className="lr-chapter-stats">
            {stats.map((s) => <StatRow key={s.label} s={s} />)}
          </div>
        </div>
      )}

      {!ended && (
        <div style={{ display: 'flex', gap: 8, marginTop: 16, flexWrap: 'wrap' }}>
          <Button variant="ghost" onClick={() => { hapticTap(); onEdit(); }}><Icon name="Pencil" size={14} /> Change it</Button>
          <Button variant="ghost" onClick={endEarly}>{endTap ? 'Tap again to end it now' : 'End it early'}</Button>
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
  const sd = stepDays(c);
  const [felt, setFelt] = useState<NonNullable<Chapter['lookBack']>['felt']>(c.lookBack?.felt);
  const [keep, setKeep] = useState(c.lookBack?.keep ?? '');
  const better = stats.filter((s) => s.better === true);

  const close = () => {
    hapticSuccess();
    const before = { closedOn: c.closedOn, lookBack: c.lookBack, end: c.end };
    update((d) => {
      const x = d.chapters.find((y) => y.id === c.id);
      if (!x) return;
      x.closedOn = t;
      if (early) x.end = t; // ended early: the chapter is as long as it ran
      x.lookBack = { felt, keep: keep.trim() || undefined };
    });
    onClose();
    toast('Chapter closed. Start the next one whenever you like.', () => update((d) => {
      const x = d.chapters.find((y) => y.id === c.id);
      if (x) { x.closedOn = before.closedOn; x.lookBack = before.lookBack; x.end = before.end; }
    }));
  };

  return (
    <Sheet open={open} onClose={onClose} title={early ? 'End this chapter' : 'Look back'}>
      <p className="lr-chapter-eyebrow">{chapterDate(c.start)} to {chapterDate(early ? t : c.end)}</p>
      <p className="lr-chapter-title" style={{ marginTop: 2 }}>{c.title}</p>
      {c.why && <p className="lr-chapter-why">“{c.why}”</p>}

      <p className="lr-chapter-lead">
        {better.length > 0
          ? `Better than before the chapter: ${better.map((s) => s.label.charAt(0).toLowerCase() + s.label.slice(1)).join(', ')}.`
          : sd.done > 0
            ? `You did one of its small things on ${sd.done} day${sd.done === 1 ? '' : 's'}.`
            : 'Whatever the numbers say, you gave it a go.'}
      </p>

      {(stats.length > 0 || c.steps.length > 0) && (
        <div className="lr-chapter-stats" style={{ marginTop: 12 }}>
          {c.steps.length > 0 && (
            <StatRow s={{ label: 'Days with one of its small things', during: `${sd.done} of ${sd.days}`, before: null, better: null }} />
          )}
          {stats.map((s) => <StatRow key={s.label} s={s} />)}
        </div>
      )}
      {stats.some((s) => s.before !== null) && (
        <p className="lr-q-why" style={{ marginTop: 6 }}>The first number is the same stretch of days just before the chapter.</p>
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
        <p className="lr-q-why">One line. It stays with the chapter.</p>
        <div className="lr-q-own">
          <TextInput value={keep} maxLength={100} placeholder="A walk after school makes the evening better" onChange={(e) => setKeep(e.target.value)} />
        </div>
      </div>

      <div style={{ display: 'flex', gap: 8, marginTop: 20, flexWrap: 'wrap' }}>
        <Button onClick={close}>Close the chapter</Button>
        <Button variant="ghost" onClick={onClose}>{early ? 'Keep going' : 'Later'}</Button>
      </div>
    </Sheet>
  );
}

// ---------- Earlier chapters ----------

function PastChapters({ list }: { list: Chapter[] }) {
  return (
    <Card style={{ padding: 20 }}>
      <div className="lr-about-head">
        <Icon name="Notes" size={16} style={{ color: 'var(--sand)' }} />
        <p style={{ fontSize: 15, fontWeight: 500 }}>Earlier chapters</p>
      </div>
      <div className="lr-about-list">
        {list.map((c) => {
          const info = leanInfo(c.lean);
          const felt = FELT.find((f) => f.id === c.lookBack?.felt)?.label;
          return (
            <div key={c.id} className="lr-insight">
              <span className="lr-insight-icon" style={{ color: info.tone, background: `color-mix(in srgb, ${info.tone} 14%, transparent)` }}>
                <Icon name={info.icon} size={17} />
              </span>
              <div style={{ minWidth: 0 }}>
                <p className="lr-insight-title">{c.title}</p>
                <p className="lr-insight-body">{chapterDate(c.start)} to {chapterDate(c.end)}{felt ? ` · ${felt}` : ''}</p>
                {c.lookBack?.keep && <p className="lr-insight-use">Kept: {c.lookBack.keep}</p>}
              </div>
            </div>
          );
        })}
      </div>
    </Card>
  );
}
