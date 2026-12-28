// Life → About you: what you told the app, what it noticed, and the switch
// that stops it learning. Everything here stays on this device.
import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useStore } from '../../lib/store';
import { useToast } from '../../ui/Toast';
import { Button, Card, Icon, Toggle } from '../../ui/bits';
import { TextInput } from '../../ui/Sheet';
import { hapticSuccess, hapticTap } from '../../lib/native';
import { todayISO } from '../../lib/date';
import type { AboutYou as About } from '../../types';
import { QUESTIONS, answersFor, learn, learningOn, setAnswers } from './learn';
import type { Insight, Question } from './learn';
import { EXPERIMENT_IDEAS, experimentDay, experimentIdeas, finishExperiment, moreLikeThis, resultLine, thenAndNow } from './learnMore';
import './about.css';

const about = (d: { about?: About }): About => (d.about ??= {});

/** One line for the folded row: how much it knows so far. */
export function aboutSummary(d: Parameters<typeof learn>[0]): string {
  const told = QUESTIONS.filter((q) => answersFor(d.about, q.id).length > 0).length;
  const seen = learn(d).insights.length;
  if (!learningOn(d)) return `${told} of ${QUESTIONS.length} answered · learning off`;
  return `${told} of ${QUESTIONS.length} answered · ${seen} thing${seen === 1 ? '' : 's'} noticed`;
}

export function AboutYou() {
  const { data, update } = useStore();
  const toast = useToast();
  const on = learningOn(data);
  const { insights, waiting } = learn(data);
  const confirmed = new Set(data.about?.confirmed ?? []);
  const hidden = data.about?.dismissed?.length ?? 0;
  const [forget, setForget] = useState(false);
  const [all, setAll] = useState(false);
  const shown = all ? insights : insights.slice(0, 4);

  const confirm = (i: Insight) => {
    hapticSuccess();
    update((d) => {
      const a = about(d);
      const list = new Set(a.confirmed ?? []);
      if (list.has(i.id)) list.delete(i.id); else list.add(i.id);
      a.confirmed = [...list];
    });
  };
  const dismiss = (i: Insight) => {
    hapticTap();
    update((d) => {
      const a = about(d);
      a.dismissed = [...new Set([...(a.dismissed ?? []), i.id])];
      a.confirmed = (a.confirmed ?? []).filter((x) => x !== i.id);
    });
    toast("Got it. I won't use that one.", () => update((d) => { const a = about(d); a.dismissed = (a.dismissed ?? []).filter((x) => x !== i.id); }));
  };

  return (
    <div id="about-you" className="lr-fold-stack" style={{ scrollMarginTop: 16 }}>
      {/* What it noticed */}
      <Card style={{ padding: 20 }}>
        <div className="lr-about-head">
          <Icon name="Sparkles" size={16} style={{ color: 'var(--accent)' }} />
          <p style={{ fontSize: 15, fontWeight: 500 }}>What I've noticed</p>
        </div>
        <p className="lr-about-sub">
          {on
            ? 'From what you already log. Say "Not really" and I stop using it.'
            : 'Learning is off, so nothing you log is looked at. What you told me below is still used.'}
        </p>
        {on && (
          <div className="lr-about-list">
            <AnimatePresence initial={false}>
              {shown.map((i) => (
                <motion.div key={i.id} layout initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.18 }} className="lr-insight">
                  <span className="lr-insight-icon" style={{ color: i.tone, background: `color-mix(in srgb, ${i.tone} 14%, transparent)` }}>
                    <Icon name={i.icon} size={17} />
                  </span>
                  <div style={{ minWidth: 0 }}>
                    <p className="lr-insight-title">{i.title}</p>
                    <p className="lr-insight-body">{i.body}</p>
                    {i.use && <p className="lr-insight-use">{i.use}</p>}
                    <div className="lr-insight-actions">
                      <button type="button" className="press yes" aria-pressed={confirmed.has(i.id)} onClick={() => confirm(i)}>
                        {confirmed.has(i.id) ? '✓ That\'s me' : 'That\'s me'}
                      </button>
                      <button type="button" className="press" onClick={() => dismiss(i)}>Not really</button>
                    </div>
                  </div>
                </motion.div>
              ))}
            </AnimatePresence>
            {insights.length > shown.length && (
              <button type="button" className="press" onClick={() => { hapticTap(); setAll(true); }} style={{ fontSize: 13, fontWeight: 500, color: 'var(--accent)', alignSelf: 'flex-start' }}>
                Show {insights.length - shown.length} more
              </button>
            )}
            {insights.length === 0 && (
              <p style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                Nothing I'm sure of yet. I only say something once there are enough days behind it.
              </p>
            )}
            {waiting.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 4 }}>
                <p style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)' }}>Still learning</p>
                {waiting.map((w) => (
                  <p key={w.text} className="lr-waiting"><Icon name={w.icon} size={14} style={{ color: 'var(--text-muted)', flexShrink: 0 }} /> {w.text}</p>
                ))}
              </div>
            )}
          </div>
        )}
      </Card>

      <ExperimentCard noticed={insights.map((i) => i.id)} />
      <TryNextCard />

      {/* What you told it */}
      <Card style={{ padding: 20 }}>
        <div className="lr-about-head">
          <Icon name="User" size={16} style={{ color: 'var(--accent)' }} />
          <p style={{ fontSize: 15, fontWeight: 500 }}>What you've told me</p>
        </div>
        <p className="lr-about-sub">Tap what fits. Change it whenever you like.</p>
        {QUESTIONS.map((q) => <QuestionBlock key={q.id} q={q} />)}
      </Card>

      {/* The switch and forgetting */}
      <Card style={{ padding: 20 }}>
        <div className="lr-about-row">
          <div>
            <p style={{ fontSize: 14, fontWeight: 500 }}>Learn from what I log</p>
            <p className="lr-about-sub" style={{ marginTop: 2 }}>Mood, sleep, time outside, screen time, pauses, habits and spending. Never leaves this phone.</p>
          </div>
          <Toggle checked={on} label="Learn from what I log" onChange={(v) => update((d) => { about(d).learning = v; })} />
        </div>
        <div style={{ display: 'flex', gap: 8, marginTop: 14, flexWrap: 'wrap' }}>
          {hidden > 0 && (
            <Button variant="ghost" onClick={() => { update((d) => { about(d).dismissed = []; }); toast(`Brought back ${hidden} hidden pattern${hidden === 1 ? '' : 's'}`); }}>
              Show what I hid ({hidden})
            </Button>
          )}
          <Button
            variant="danger"
            onClick={() => {
              if (!forget) { setForget(true); window.setTimeout(() => setForget(false), 4000); return; }
              const before = data.about;
              setForget(false);
              update((d) => { d.about = d.about?.learning === false ? { learning: false } : undefined; });
              toast('Forgot what you told me', () => update((d) => { d.about = before; }));
            }}
          >
            {forget ? 'Tap again to forget' : 'Forget what I told you'}
          </Button>
        </div>
      </Card>
    </div>
  );
}

function QuestionBlock({ q }: { q: Question }) {
  const { data, update } = useStore();
  const skipped = !!data.about?.skipped?.[q.id];
  return (
    <QuestionChips
      q={q}
      picked={answersFor(data.about, q.id)}
      onChange={(next) => update((d) => setAnswers(about(d), q.id, next))}
      onLater={skipped ? undefined : () => update((d) => { const a = about(d); a.skipped = { ...(a.skipped ?? {}), [q.id]: todayISO() }; })}
    />
  );
}

/** One question as tappable answers. Used here and in setup. */
export function QuestionChips({ q, picked, onChange, onLater, showWhy = true }: {
  q: Question;
  picked: string[];
  onChange: (next: string[]) => void;
  onLater?: () => void;
  showWhy?: boolean;
}) {
  const [typing, setTyping] = useState(false);
  const [own, setOwn] = useState('');
  const custom = picked.filter((p) => !q.options.includes(p));

  const toggle = (v: string) => {
    hapticTap();
    onChange(q.single ? (picked[0] === v ? [] : [v]) : picked.includes(v) ? picked.filter((x) => x !== v) : [...picked, v]);
  };
  const addOwn = () => {
    const v = own.trim();
    if (!v) { setTyping(false); return; }
    hapticSuccess();
    onChange([...picked, v]);
    setOwn('');
    setTyping(false);
  };

  return (
    <div className="lr-q">
      <p className="lr-q-ask">{q.ask}</p>
      {showWhy && <p className="lr-q-why">{q.why}</p>}
      <div className="lr-q-chips">
        {[...q.options, ...custom].map((o) => (
          <button key={o} type="button" className="press" aria-pressed={picked.includes(o)} onClick={() => toggle(o)}>{o}</button>
        ))}
        {q.free && !typing && (
          <button type="button" className="press add" onClick={() => { hapticTap(); setTyping(true); }}>
            + Your own
          </button>
        )}
      </div>
      {typing && (
        <div className="lr-q-own">
          <TextInput autoFocus value={own} maxLength={40} placeholder="Type it in" onChange={(e) => setOwn(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') addOwn(); if (e.key === 'Escape') setTyping(false); }} />
          <Button onClick={addOwn}>Add</Button>
        </div>
      )}
      {picked.length === 0 && onLater && (
        <button type="button" className="press lr-q-later" onClick={onLater}>Ask me later</button>
      )}
    </div>
  );
}

// ---------- B: a 7-day experiment ----------
function ExperimentCard({ noticed }: { noticed: string[] }) {
  const { data, update } = useStore();
  const toast = useToast();
  const t = todayISO();
  const exp = data.about?.experiment;
  const past = data.about?.experiments ?? [];
  const [picking, setPicking] = useState(false);
  const [own, setOwn] = useState('');
  const ideas = experimentIdeas(data, noticed).slice(0, 4);

  const start = (id: string, title: string) => {
    hapticSuccess();
    update((d) => { about(d).experiment = { id, title, start: t, days: 7, done: [] }; });
    setPicking(false);
    setOwn('');
    toast('Started. Today counts as day 1.');
  };

  return (
    <Card style={{ padding: 20 }}>
      <div className="lr-about-head">
        <Icon name="Sparkles" size={16} style={{ color: 'var(--sand)' }} />
        <p style={{ fontSize: 15, fontWeight: 500 }}>Try a small experiment</p>
      </div>
      <p className="lr-about-sub">Do one thing for 7 days. Keep logging your mood or rating your days, and I'll tell you if it made a difference.</p>

      {exp ? (() => {
        const n = experimentDay(exp, t);
        const over = n > exp.days;
        return (
          <div className="lr-insight" style={{ marginTop: 14 }}>
            <span className="lr-insight-icon" style={{ color: 'var(--sand)', background: 'color-mix(in srgb, var(--sand) 14%, transparent)' }}>
              <Icon name={EXPERIMENT_IDEAS.find((i) => i.id === exp.id)?.icon ?? 'Sparkles'} size={17} />
            </span>
            <div style={{ minWidth: 0, flex: 1 }}>
              <p className="lr-insight-title">{exp.title}</p>
              <p className="lr-insight-body">{over ? `Done. You did it ${exp.done.length} of ${exp.days} days.` : `Day ${n} of ${exp.days} · done ${exp.done.length} so far`}</p>
              <div style={{ display: 'flex', gap: 4, marginTop: 8 }} aria-hidden>
                {Array.from({ length: exp.days }, (_, i) => {
                  const day = new Date(exp.start + 'T12:00:00'); day.setDate(day.getDate() + i);
                  const iso = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
                  const did = exp.done.includes(iso);
                  return <span key={i} style={{ flex: 1, height: 6, borderRadius: 3, background: did ? 'var(--sand)' : i < n ? 'var(--line-strong)' : 'var(--surface-solid)' }} />;
                })}
              </div>
              <div className="lr-insight-actions">
                {over ? (
                  <button type="button" className="press yes" aria-pressed="true" onClick={() => {
                    hapticSuccess();
                    update((d) => { const a = about(d); if (!a.experiment) return; a.experiments = [...(a.experiments ?? []), finishExperiment(d, a.experiment)]; a.experiment = undefined; });
                  }}>See the result</button>
                ) : (
                  <button type="button" className="press yes" aria-pressed={exp.done.includes(t)} onClick={() => {
                    hapticTap();
                    update((d) => { const e = d.about?.experiment; if (!e) return; e.done = e.done.includes(t) ? e.done.filter((x) => x !== t) : [...e.done, t]; });
                  }}>{exp.done.includes(t) ? '✓ Done today' : 'I did it today'}</button>
                )}
                <button type="button" className="press" onClick={() => {
                  const before = data.about?.experiment;
                  update((d) => { about(d).experiment = undefined; });
                  toast('Stopped the experiment', () => update((d) => { about(d).experiment = before; }));
                }}>Stop</button>
              </div>
            </div>
          </div>
        );
      })() : picking ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 14 }}>
          {ideas.map((i) => (
            <button key={i.id} type="button" className="press lr-insight" style={{ textAlign: 'left', width: '100%' }} onClick={() => start(i.id, i.title)}>
              <span className="lr-insight-icon" style={{ color: 'var(--sand)', background: 'color-mix(in srgb, var(--sand) 14%, transparent)' }}><Icon name={i.icon} size={17} /></span>
              <span style={{ minWidth: 0 }}>
                <span className="lr-insight-title" style={{ display: 'block' }}>{i.title}</span>
                <span className="lr-insight-body" style={{ display: 'block' }}>{i.why}</span>
              </span>
            </button>
          ))}
          <div className="lr-q-own">
            <TextInput value={own} maxLength={60} placeholder="Or your own, e.g. Cold shower every morning" onChange={(e) => setOwn(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && own.trim()) start('own', own.trim()); }} />
            <Button disabled={!own.trim()} onClick={() => own.trim() && start('own', own.trim())}>Start</Button>
          </div>
        </div>
      ) : (
        <div style={{ marginTop: 14 }}>
          <Button variant="ghost" onClick={() => { hapticTap(); setPicking(true); }}>Pick an experiment</Button>
        </div>
      )}

      {past.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 16 }}>
          <p style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)' }}>What your experiments showed</p>
          {[...past].reverse().slice(0, 4).map((r) => (
            <div key={r.id + r.start}>
              <p style={{ fontSize: 13.5, fontWeight: 600 }}>{r.title}</p>
              <p className="lr-insight-body">{resultLine(r)}</p>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}

// ---------- I: more of what you enjoyed ----------
function TryNextCard() {
  const { data } = useStore();
  const ideas = moreLikeThis(data);
  if (!ideas.length) return null;
  return (
    <Card style={{ padding: 20 }}>
      <div className="lr-about-head">
        <Icon name="Compass" size={16} style={{ color: 'var(--good)' }} />
        <p style={{ fontSize: 15, fontWeight: 500 }}>Things to try next</p>
      </div>
      <p className="lr-about-sub">New things like the ones you enjoyed. Tap "Loved it" after an outing and these get better.</p>
      <div className="lr-about-list">
        {ideas.map((i) => (
          <div key={i.title} className="lr-waiting" style={{ alignItems: 'flex-start' }}>
            <Icon name="Compass" size={14} style={{ color: 'var(--good)', flexShrink: 0, marginTop: 2 }} />
            <span><strong style={{ color: 'var(--text)', fontWeight: 600 }}>{i.title}</strong> · {i.because}</span>
          </div>
        ))}
      </div>
    </Card>
  );
}

// ---------- J: then and now ----------
export function ThenAndNowCard() {
  const { data } = useStore();
  const rows = thenAndNow(data);
  if (rows.length === 0) return null;
  const hasStart = rows.some((r) => r.start);
  return (
    <Card style={{ padding: 20 }}>
      <div id="then-now" className="lr-about-head" style={{ scrollMarginTop: 16 }}>
        <Icon name="TrendingUp" size={16} style={{ color: 'var(--accent)' }} />
        <p style={{ fontSize: 15, fontWeight: 500 }}>Then and now</p>
      </div>
      <p className="lr-about-sub">The last 30 days{hasStart ? ', next to Day 0 and the month before' : ', next to the month before'}.</p>
      <div className="lr-thennow" style={{ gridTemplateColumns: hasStart ? '1fr auto auto auto' : '1fr auto auto' }}>
        <span />
        {hasStart && <span className="lr-thennow-h">Day 0</span>}
        <span className="lr-thennow-h">Before</span>
        <span className="lr-thennow-h">Now</span>
        {rows.map((r) => (
          <div key={r.label} style={{ display: 'contents' }}>
            <span className="lr-thennow-label"><Icon name={r.icon} size={14} style={{ color: 'var(--text-muted)' }} /> {r.label}</span>
            {hasStart && <span className="num lr-thennow-v">{r.start ?? '–'}</span>}
            <span className="num lr-thennow-v">{r.before ?? '–'}</span>
            <span className="num lr-thennow-v" style={{ fontWeight: 600, color: r.better === true ? 'var(--good)' : r.better === false ? 'var(--warn)' : 'var(--text)' }}>{r.now}</span>
          </div>
        ))}
      </div>
    </Card>
  );
}
