// Life → Skills: things you're learning, one tiny practice step at a time.
// The card shows the next step of the skill you've left longest, a short
// practice timer (phone face down), and the rest of your skills as slim rows.
import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { useStore } from '../../lib/store';
import { useToast } from '../../ui/Toast';
import { Button, Card, Icon, Ring, Segmented, Toggle } from '../../ui/bits';
import { Field, Sheet, TextInput } from '../../ui/Sheet';
import { springSnappy } from '../../ui/motion';
import { uid } from '../../lib/format';
import { todayISO } from '../../lib/date';
import { hapticSuccess, hapticTap } from '../../lib/native';
import type { Skill } from '../../types';
import './skills.css';
import {
  SKILL_EXAMPLES, activeSkills, encouragement, logPractice, minutesLine, newSkill, nextStage, nextStep,
  sinceLine, skillStats, skillToPractice, starterSteps, toSteps, undoPractice,
} from './skillLogic';
import { PATH_GROUPS, SKILL_PATHS, pathsIn } from './skillPaths';
import type { PathGroup, SkillPath } from './skillPaths';

// ---------- Practice timer (module-level, so it survives switching tabs) ----------
// Time left always comes from a deadline, never from counting ticks.
type Practice = { skillId: string; stepId?: string; minutes: number; endAt: number; left: number; up: boolean } | null;
let practice: Practice = null;
const subs = new Set<() => void>();
let tick: ReturnType<typeof setInterval> | null = null;
const emit = () => subs.forEach((f) => f());
const setPractice = (p: Practice) => { practice = p; emit(); };
const stopTick = () => { if (tick) { clearInterval(tick); tick = null; } };

function syncPractice() {
  if (!practice || practice.up) return;
  const left = Math.max(0, Math.ceil((practice.endAt - Date.now()) / 1000));
  if (left <= 0) {
    stopTick();
    setPractice({ ...practice, left: 0, up: true });
    hapticSuccess(); // a soft chime, so you can keep the phone face down
  } else if (left !== practice.left) {
    setPractice({ ...practice, left });
  }
}

/** Start a practice of this skill's next step. Used by the card and by "I'm bored". */
export function startSkillPractice(skill: Skill): void {
  stopTick();
  const step = nextStep(skill);
  setPractice({ skillId: skill.id, stepId: step?.id, minutes: skill.minutes, endAt: Date.now() + skill.minutes * 60000, left: skill.minutes * 60, up: false });
  tick = setInterval(syncPractice, 500);
}
const endPractice = () => { stopTick(); setPractice(null); };
const usePractice = () => useSyncExternalStore((cb) => { subs.add(cb); return () => { subs.delete(cb); }; }, () => practice);

const MINUTE_OPTIONS = [
  { value: '5', label: '5 min' },
  { value: '10', label: '10 min' },
  { value: '15', label: '15 min' },
  { value: '20', label: '20 min' },
];

// ==================== The card on Life ====================

export function SkillsCard() {
  const { data, update } = useStore();
  const toast = useToast();
  const p = usePractice();
  const [editing, setEditing] = useState<Skill | 'new' | null>(null);
  const [newName, setNewName] = useState('');
  const [smaller, setSmaller] = useState<Skill | null>(null);

  const skills = activeSkills(data);
  const practicing = p ? data.skills.find((k) => k.id === p.skillId) : undefined;
  const main = practicing ?? skillToPractice(data) ?? skills[0] ?? data.skills[0];
  const others = (data.skills ?? []).filter((k) => k.id !== main?.id);

  // A skill deleted mid-practice: drop the timer quietly.
  useEffect(() => { if (p && !practicing) endPractice(); }, [p, practicing]);

  const openNew = (name = '') => { hapticTap(); setNewName(name); setEditing('new'); };

  /** Log a practice; tick the step when it was finished. */
  const log = (k: Skill, finished: boolean, minutes = k.minutes) => {
    const step = finished ? (p?.skillId === k.id && p.stepId ? k.steps.find((s) => s.id === p.stepId) : nextStep(k)) : undefined;
    let pid: string | null = null;
    update((d) => { pid = logPractice(d, k.id, minutes, step?.id); });
    endPractice();
    hapticSuccess();
    const allDone = step && k.steps.filter((s) => !s.doneAt && s.id !== step.id).length === 0;
    toast(
      step ? (allDone ? `Every step of ${k.name} done. Proud of you.` : 'Step done. That is real progress.') : `${minutes} min of ${k.name} logged. It all adds up.`,
      () => { if (pid) { const id = pid; update((d) => undoPractice(d, k.id, id)); } },
    );
  };

  /** Add the path's next stage to a finished skill. */
  const addNextStage = (k: Skill) => {
    const more = nextStage(k);
    if (!more.length) return;
    update((d) => { const x = d.skills.find((y) => y.id === k.id); if (x) x.steps.push(...toSteps(more)); });
    hapticSuccess();
    toast(`${more.length} new steps for ${k.name}. On to the next stage.`);
  };

  // ---------- Nothing yet ----------
  if (!main) {
    return (
      <Card style={{ padding: 20 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 }}>
          <span className="lr-skill-icon"><Icon name="Seedling" size={19} /></span>
          <p style={{ fontSize: 15, fontWeight: 600 }}>What do you want to get better at?</p>
        </div>
        <p style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.5, marginBottom: 12 }}>
          Pick a skill and the app breaks it into tiny steps, ten minutes each, away from the screen.
        </p>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {SKILL_EXAMPLES.map((ex) => (
            <button key={ex} type="button" className="press lr-skill-chip" onClick={() => openNew(ex)}>{ex}</button>
          ))}
          <button type="button" className="press lr-skill-chip" onClick={() => openNew()}><Icon name="Plus" size={13} /> {SKILL_PATHS.length} more, or your own</button>
        </div>
        <SkillSheet skill={editing} startName={newName} onClose={() => setEditing(null)} />
      </Card>
    );
  }

  const step = p && practicing ? practicing.steps.find((s) => s.id === p.stepId) ?? nextStep(main) : nextStep(main);
  const st = skillStats(main);
  const stepNo = step ? main.steps.indexOf(step) + 1 : st.total;

  return (
    <Card style={{ padding: 20 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 12 }}>
        <button type="button" className="press" onClick={() => { hapticTap(); setEditing(main); }} style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0, textAlign: 'left' }}>
          <span className="lr-skill-icon"><Icon name="Stairs" size={19} /></span>
          <span style={{ minWidth: 0 }}>
            <span className="eyebrow" style={{ display: 'block' }}>Skill · {main.name}</span>
            <span style={{ display: 'block', fontSize: 12, color: 'var(--text-secondary)', marginTop: 1 }}>
              {st.total ? `Step ${Math.min(stepNo, st.total)} of ${st.total}` : 'No steps yet'} · {sinceLine(st)}
            </span>
          </span>
        </button>
        <WeekDots days={st.weekDays} />
      </div>

      <AnimatePresence mode="wait" initial={false}>
        {p && practicing ? (
          <motion.div key="practice" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={springSnappy}
            style={{ display: 'flex', gap: 16, alignItems: 'center' }}>
            <Ring value={1 - p.left / (p.minutes * 60)} size={78} stroke={7} color={p.up ? 'var(--good)' : 'var(--accent)'}>
              {p.up ? <Icon name="Check" size={24} style={{ color: 'var(--good)' }} /> : (
                <p className="num" style={{ fontSize: 17, fontWeight: 500 }}>{Math.floor(p.left / 60)}:{String(p.left % 60).padStart(2, '0')}</p>
              )}
            </Ring>
            <div style={{ flex: 1, minWidth: 0 }}>
              <p style={{ fontSize: 15, fontWeight: 600, lineHeight: 1.35 }}>{step?.title ?? `Practice ${main.name}`}</p>
              <p style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 3 }}>
                {p.up ? 'Time is up. Did you get the step done?' : 'Phone face down. It will chime when time is up.'}
              </p>
              <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
                {step && <Button onClick={() => log(main, true)}><Icon name="Check" size={15} /> Got it</Button>}
                <Button variant="ghost" onClick={() => log(main, false, p.up ? p.minutes : Math.max(1, Math.round((p.minutes * 60 - p.left) / 60)))}>
                  {p.up ? 'Not yet, keep it' : 'Stop and log'}
                </Button>
                {!p.up && <button type="button" className="press" onClick={() => { hapticTap(); endPractice(); }} style={{ fontSize: 12, color: 'var(--text-muted)', padding: '0 4px' }}>Cancel</button>}
              </div>
            </div>
          </motion.div>
        ) : (
          <motion.div key="next" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={springSnappy}>
            <p className="eyebrow" style={{ color: 'var(--text-muted)' }}>{step ? 'Next tiny step' : 'All steps done'}</p>
            <p style={{ fontSize: 17, fontWeight: 600, lineHeight: 1.35, marginTop: 4 }}>
              {step?.title ?? `Keep practicing ${main.name}, or add the next steps`}
            </p>
            <p style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 4, lineHeight: 1.45 }}>{encouragement(main)}</p>
            <div style={{ display: 'flex', gap: 8, marginTop: 14, flexWrap: 'wrap', alignItems: 'center' }}>
              <Button onClick={() => { hapticTap(); startSkillPractice(main); }}><Icon name="Clock" size={15} /> Practice {main.minutes} min</Button>
              {step ? (
                <Button variant="ghost" onClick={() => log(main, true)}>I did it</Button>
              ) : nextStage(main).length ? (
                <Button variant="ghost" onClick={() => addNextStage(main)}><Icon name="Stairs" size={15} /> Next {nextStage(main).length} steps</Button>
              ) : (
                <Button variant="ghost" onClick={() => { hapticTap(); setEditing(main); }}><Icon name="Plus" size={15} /> Add steps</Button>
              )}
              {step && (
                <button type="button" className="press" onClick={() => { hapticTap(); setSmaller(main); }} style={{ fontSize: 12, color: 'var(--accent)', fontWeight: 500, padding: '0 4px' }}>
                  Too big?
                </button>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Other skills, one slim row each */}
      {others.length > 0 && (
        <div style={{ marginTop: 16, paddingTop: 12, borderTop: '1px solid var(--line)', display: 'flex', flexDirection: 'column', gap: 2 }}>
          {others.map((k) => {
            const s = skillStats(k);
            const n = nextStep(k);
            return (
              <button key={k.id} type="button" className="press lr-skill-row" onClick={() => { hapticTap(); setEditing(k); }} style={{ opacity: k.resting ? 0.6 : 1 }}>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: 'block', fontSize: 14, fontWeight: 500 }}>{k.name}{k.resting ? ' · set aside' : ''}</span>
                  <span style={{ display: 'block', fontSize: 12, color: 'var(--text-secondary)', marginTop: 1, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {n ? `Next: ${n.title}` : s.total ? 'Every step done' : 'No steps yet'}
                  </span>
                </span>
                <span className="lr-skill-bar" aria-label={`${s.done} of ${s.total} steps`}>
                  <span style={{ width: `${s.total ? (s.done / s.total) * 100 : 0}%` }} />
                </span>
                <Icon name="ChevronRight" size={15} style={{ color: 'var(--text-muted)' }} />
              </button>
            );
          })}
        </div>
      )}
      <button type="button" className="press" onClick={() => openNew()} style={{ marginTop: 12, fontSize: 12, color: 'var(--accent)', fontWeight: 500, display: 'inline-flex', alignItems: 'center', gap: 5 }}>
        <Icon name="Plus" size={14} /> Add a skill
      </button>

      <SkillSheet skill={editing} startName={newName} onClose={() => setEditing(null)} />
      <SmallerSheet skill={smaller} onClose={() => setSmaller(null)} />
    </Card>
  );
}

function WeekDots({ days }: { days: boolean[] }) {
  return (
    <span style={{ display: 'flex', gap: 4, flexShrink: 0 }} aria-label={`Practiced ${days.filter(Boolean).length} of the last 7 days`}>
      {days.map((on, i) => (
        <span key={i} style={{ width: 7, height: 7, borderRadius: 4, background: on ? 'var(--good)' : 'var(--surface-tint-strong)' }} />
      ))}
    </span>
  );
}

// ==================== Add or change a skill ====================

function SkillSheet({ skill, startName, onClose }: { skill: Skill | 'new' | null; startName: string; onClose: () => void }) {
  const { data, update } = useStore();
  const toast = useToast();
  const isNew = skill === 'new';
  const live = !isNew && skill ? data.skills.find((k) => k.id === skill.id) : undefined;

  // New skill form
  const [name, setName] = useState('');
  const [why, setWhy] = useState('');
  const [minutes, setMinutes] = useState('10');
  const [draft, setDraft] = useState<string[]>([]);
  const [pathId, setPathId] = useState<string | undefined>();
  const [group, setGroup] = useState<PathGroup | null>(null);
  const [stepText, setStepText] = useState('');
  const [editStep, setEditStep] = useState<string | null>(null);

  useEffect(() => {
    if (skill === 'new') {
      const st = startName ? starterSteps(startName) : null;
      setName(startName); setWhy(''); setMinutes('10'); setDraft(st ? st.steps : []); setPathId(st?.pathId);
      setGroup(startName ? null : PATH_GROUPS[0].group);
    }
    else if (skill) { setName(skill.name); setWhy(skill.why ?? ''); setMinutes(String(skill.minutes)); }
    setStepText(''); setEditStep(null);
  }, [skill, startName]);

  const starter = starterSteps(name);
  const close = () => { onClose(); };

  const saveNew = () => {
    const n = name.trim();
    if (!n) return;
    const steps = draft.map((s) => s.trim()).filter(Boolean);
    update((d) => { d.skills.push(newSkill(n, parseInt(minutes, 10) || 10, steps, why.trim(), pathId)); });
    hapticSuccess();
    toast(`${n} added. First step is ready on Out and people.`);
    close();
  };

  const patch = (fn: (k: Skill) => void) => { if (live) update((d) => { const k = d.skills.find((x) => x.id === live.id); if (k) fn(k); }); };

  const addStep = () => {
    const t = stepText.trim();
    if (!t) return;
    hapticTap();
    if (isNew) setDraft((x) => [...x, t]);
    else patch((k) => { k.steps.push({ id: uid(), title: t }); });
    setStepText('');
  };

  const remove = () => {
    if (!live) return;
    const copy = structuredClone(live);
    const at = data.skills.findIndex((k) => k.id === live.id);
    update((d) => { d.skills = d.skills.filter((k) => k.id !== live.id); });
    toast(`${live.name} removed`, () => update((d) => { d.skills.splice(Math.min(at, d.skills.length), 0, copy); }));
    close();
  };

  const st = live ? skillStats(live) : null;

  return (
    <Sheet open={!!skill} onClose={close} title={isNew ? 'A new skill' : live?.name ?? 'Skill'}>
      {st && (
        <p style={{ fontSize: 12, color: 'var(--text-secondary)', marginBottom: 14, lineHeight: 1.5 }}>
          {st.practices ? `${st.practices} ${st.practices === 1 ? 'practice' : 'practices'}, ${minutesLine(st.minutes)} in all · ${st.week} of the last 7 days` : 'Not practiced yet'} · {st.done} of {st.total} steps
        </p>
      )}
      {isNew && <PathPicker group={group} setGroup={setGroup} picked={pathId}
        onPick={(p) => { hapticTap(); setName(p.name); setDraft(p.steps); setPathId(p.id); }} />}
      <Field label={isNew ? 'Or name your own' : 'What do you want to learn?'}>
        <TextInput value={name} placeholder="Guitar, drawing, Spanish…"
          onChange={(e) => setName(e.target.value)}
          onBlur={() => { if (!isNew && name.trim() && name.trim() !== live?.name) patch((k) => { k.name = name.trim(); }); }} />
      </Field>
      <Field label="Why it matters to you (optional)">
        <TextInput value={why} placeholder="What it would let you do"
          onChange={(e) => setWhy(e.target.value)}
          onBlur={() => { if (!isNew) patch((k) => { k.why = why.trim() || undefined; }); }} />
      </Field>
      <Field label="One practice is">
        <Segmented value={minutes} options={MINUTE_OPTIONS} onChange={(v) => { hapticTap(); setMinutes(v); if (!isNew) patch((k) => { k.minutes = parseInt(v, 10); }); }} />
      </Field>

      <p className="eyebrow" style={{ marginBottom: 6 }}>Tiny steps, in order</p>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginBottom: 8 }}>
        {isNew ? draft.map((t, i) => (
          <div key={i} className="lr-skill-step">
            <span className="lr-skill-num">{i + 1}</span>
            <span style={{ flex: 1 }}>{t}</span>
            <button type="button" aria-label="Remove step" className="press" onClick={() => setDraft((x) => x.filter((_, j) => j !== i))} style={{ color: 'var(--text-muted)' }}><Icon name="X" size={15} /></button>
          </div>
        )) : live?.steps.map((s, i) => (
          <div key={s.id} className="lr-skill-step">
            <button type="button" aria-label={s.doneAt ? 'Mark not done' : 'Mark done'} className="press lr-skill-tick" data-on={s.doneAt ? '1' : undefined}
              onClick={() => { hapticTap(); patch((k) => { const x = k.steps.find((y) => y.id === s.id); if (x) { if (x.doneAt) delete x.doneAt; else x.doneAt = todayISO(); } }); }}>
              {s.doneAt ? <Icon name="Check" size={13} /> : i + 1}
            </button>
            {editStep === s.id ? (
              <TextInput defaultValue={s.title} autoFocus style={{ flex: 1, padding: '6px 8px' }}
                onBlur={(e) => { const v = e.target.value.trim(); if (v) patch((k) => { const x = k.steps.find((y) => y.id === s.id); if (x) x.title = v; }); setEditStep(null); }}
                onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} />
            ) : (
              <button type="button" className="press" onClick={() => setEditStep(s.id)} style={{ flex: 1, textAlign: 'left', textDecoration: s.doneAt ? 'line-through' : undefined, color: s.doneAt ? 'var(--text-muted)' : undefined }}>{s.title}</button>
            )}
            <button type="button" aria-label="Move up" className="press" disabled={i === 0} onClick={() => patch((k) => { const j = k.steps.findIndex((y) => y.id === s.id); if (j > 0) [k.steps[j - 1], k.steps[j]] = [k.steps[j], k.steps[j - 1]]; })} style={{ color: 'var(--text-muted)', opacity: i === 0 ? 0.3 : 1 }}><Icon name="ArrowUp" size={14} /></button>
            <button type="button" aria-label="Remove step" className="press" onClick={() => patch((k) => { k.steps = k.steps.filter((y) => y.id !== s.id); })} style={{ color: 'var(--text-muted)' }}><Icon name="X" size={15} /></button>
          </div>
        ))}
      </div>
      {(isNew ? draft.length === 0 : (live?.steps.length ?? 0) === 0) && name.trim() && (
        <button type="button" className="press lr-skill-chip" style={{ marginBottom: 10 }}
          onClick={() => { hapticTap(); if (isNew) { setDraft(starter.steps); setPathId(starter.pathId); } else patch((k) => { k.steps = toSteps(starter.steps); if (starter.pathId) k.pathId = starter.pathId; }); }}>
          <Icon name="Wand" size={13} /> {starter.fits ? `Use starter steps for ${name.trim()}` : 'Use simple first steps'}
        </button>
      )}
      {live && nextStage(live).length > 0 && (
        <button type="button" className="press lr-skill-chip" style={{ marginBottom: 10 }}
          onClick={() => { hapticSuccess(); const more = nextStage(live); patch((k) => { k.steps.push(...toSteps(more)); }); }}>
          <Icon name="Stairs" size={13} /> Add the next stage ({nextStage(live).length} steps)
        </button>
      )}
      <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
        <TextInput value={stepText} placeholder="Add a step, small enough for one practice" onChange={(e) => setStepText(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') addStep(); }} />
        <Button variant="ghost" onClick={addStep} disabled={!stepText.trim()}>Add</Button>
      </div>

      {isNew ? (
        <Button onClick={saveNew} disabled={!name.trim()} style={{ width: '100%', justifyContent: 'center' }}>Start learning</Button>
      ) : live && (
        <>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '10px 0', borderTop: '1px solid var(--line)' }}>
            <div>
              <p style={{ fontSize: 14, fontWeight: 500 }}>Set aside for now</p>
              <p style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>Kept as it is, but not offered on Out and people or in "I'm bored".</p>
            </div>
            <Toggle checked={!!live.resting} label="Set aside for now" onChange={(v) => patch((k) => { if (v) k.resting = true; else delete k.resting; })} />
          </div>
          <Button variant="danger" onClick={remove} style={{ width: '100%', justifyContent: 'center', marginTop: 8 }}><Icon name="Trash" size={15} /> Remove {live.name}</Button>
        </>
      )}
    </Sheet>
  );
}

// ==================== Ready-made paths ====================

function PathPicker({ group, setGroup, picked, onPick }: {
  group: PathGroup | null; setGroup: (g: PathGroup | null) => void; picked?: string; onPick: (p: SkillPath) => void;
}) {
  return (
    <div style={{ marginBottom: 14 }}>
      <p className="eyebrow" style={{ marginBottom: 6 }}>Pick a ready-made path</p>
      <div className="lr-path-groups" role="tablist" aria-label="Kinds of skill">
        {PATH_GROUPS.map((g) => (
          <button key={g.group} type="button" role="tab" aria-selected={group === g.group} className="press lr-path-group"
            data-on={group === g.group ? '1' : undefined} onClick={() => { hapticTap(); setGroup(group === g.group ? null : g.group); }}>
            {g.group}
          </button>
        ))}
      </div>
      <AnimatePresence initial={false} mode="wait">
        {group && (
          <motion.div key={group} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4, transition: { duration: 0.12 } }} transition={springSnappy}
            style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
            {pathsIn(group).map((p) => (
              <button key={p.id} type="button" className="press lr-skill-chip" data-on={picked === p.id ? '1' : undefined} onClick={() => onPick(p)}>
                <Icon name={p.icon} size={13} /> {p.name}
                <span style={{ opacity: 0.6, fontWeight: 400 }}>{p.steps.length + p.next.length}</span>
              </button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

// ==================== "Too big?": put a smaller step first ====================

function SmallerSheet({ skill, onClose }: { skill: Skill | null; onClose: () => void }) {
  const { update } = useStore();
  const toast = useToast();
  const [text, setText] = useState('');
  useEffect(() => { setText(''); }, [skill]);
  const step = skill ? nextStep(skill) : undefined;
  const save = () => {
    const t = text.trim();
    if (!skill || !step || !t) return;
    update((d) => {
      const k = d.skills.find((x) => x.id === skill.id);
      if (!k) return;
      const at = k.steps.findIndex((s) => s.id === step.id);
      k.steps.splice(Math.max(0, at), 0, { id: uid(), title: t });
    });
    hapticSuccess();
    toast('Smaller step added first. Much easier to start.');
    onClose();
  };
  return (
    <Sheet open={!!skill} onClose={onClose} title="Make it smaller">
      <p style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.5, marginBottom: 12 }}>
        "{step?.title}" feels like too much? Write a smaller piece of it. It goes first, and the big one waits until after.
      </p>
      <Field label="A smaller first step">
        <TextInput value={text} autoFocus placeholder="Just the first half, or only for five minutes"
          onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') save(); }} />
      </Field>
      <Button onClick={save} disabled={!text.trim()} style={{ width: '100%', justifyContent: 'center' }}>Put it first</Button>
    </Sheet>
  );
}
