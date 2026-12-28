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
  const picked = answersFor(data.about, q.id);
  const [typing, setTyping] = useState(false);
  const [own, setOwn] = useState('');
  const custom = picked.filter((p) => !q.options.includes(p));
  const skipped = !!data.about?.skipped?.[q.id];

  const toggle = (v: string) => {
    hapticTap();
    update((d) => {
      const a = about(d);
      const cur = answersFor(a, q.id);
      const next = q.single ? (cur[0] === v ? [] : [v]) : cur.includes(v) ? cur.filter((x) => x !== v) : [...cur, v];
      setAnswers(a, q.id, next);
    });
  };
  const addOwn = () => {
    const v = own.trim();
    if (!v) { setTyping(false); return; }
    hapticSuccess();
    update((d) => { const a = about(d); setAnswers(a, q.id, [...answersFor(a, q.id), v]); });
    setOwn('');
    setTyping(false);
  };

  return (
    <div className="lr-q">
      <p className="lr-q-ask">{q.ask}</p>
      <p className="lr-q-why">{q.why}</p>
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
      {picked.length === 0 && !skipped && (
        <button type="button" className="press lr-q-later" onClick={() => update((d) => { const a = about(d); a.skipped = { ...(a.skipped ?? {}), [q.id]: todayISO() }; })}>
          Ask me later
        </button>
      )}
    </div>
  );
}
