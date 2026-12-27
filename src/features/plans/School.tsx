// Plans → School: the weekly timetable. On the phone you pick a day and see its
// classes; on a wide screen the whole week sits side by side. Classes show up
// in My day and on Today, and free time is worked out around them.
import { AnimatePresence, motion } from 'framer-motion';
import { useMemo, useState } from 'react';
import { useStore } from '../../lib/store';
import { useToast } from '../../ui/Toast';
import { addDays, isoOf, parseHHMM, prettyDate, todayISO } from '../../lib/date';
import { uid } from '../../lib/format';
import { fmtMinute } from '../../lib/dayplan';
import { Button, Icon, colorVar } from '../../ui/bits';
import { Field, Sheet, TextInput } from '../../ui/Sheet';
import { DatePicker } from '../../ui/DatePicker';
import { hapticSuccess, hapticTap } from '../../lib/native';
import type { SchoolClass } from '../../types';
import {
  CLASS_COLORS, DAY_NAMES, DAY_SHORT, SCHOOL_DAYS_ORDER, classesForWeekday, clashes, freshColor,
  isSchoolOff, knownSubjects, nextClassDate, nowAndNext, schoolDay,
} from './schoolLogic';

const plusMinutes = (hhmm: string, n: number): string => fmtMinute(Math.min(23 * 60 + 55, (parseHHMM(hhmm) ?? 8 * 60) + n));
const lengthOf = (c: Pick<SchoolClass, 'start' | 'end'>) => (parseHHMM(c.end) ?? 0) - (parseHHMM(c.start) ?? 0);

/** This week's date for a weekday, Monday first. */
function dateThisWeek(day: number, now = new Date()): string {
  const today = isoOf(now);
  const fromMon = (now.getDay() + 6) % 7;
  const target = (day + 6) % 7;
  return addDays(today, target - fromMon);
}

interface Draft {
  id?: string;
  subject: string;
  days: number[];
  start: string;
  end: string;
  room: string;
  teacher: string;
  color: string;
}

function TodayCard({ onOpenBreak }: { onOpenBreak: () => void }) {
  const { data, update } = useStore();
  const toast = useToast();
  const t = todayISO();
  const now = new Date();
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const day = schoolDay(data, t);
  const hasClassesToday = classesForWeekday(data, now.getDay()).length > 0;
  const off = data.settings.schoolOff;
  const onBreak = !!off?.until && t <= off.until;
  const dayOff = !!off?.days?.includes(t);
  const { current, next } = nowAndNext(data, now);

  const setDayOff = (on: boolean) => {
    const before = data.settings.schoolOff;
    update((d) => {
      const o = { ...(d.settings.schoolOff ?? {}) };
      // Old single days off are cleared out as they pass.
      const days = (o.days ?? []).filter((x) => x >= t && x !== t);
      o.days = on ? [...days, t] : days;
      d.settings.schoolOff = o;
    });
    hapticTap();
    toast(on ? 'No school today' : 'School is back on today', () => update((d) => { d.settings.schoolOff = before; }));
  };
  const endBreak = () => {
    const before = data.settings.schoolOff;
    update((d) => { d.settings.schoolOff = { ...(d.settings.schoolOff ?? {}), until: undefined }; });
    hapticTap();
    toast('Break ended', () => update((d) => { d.settings.schoolOff = before; }));
  };

  let title: string;
  let line: string;
  if (onBreak) {
    title = 'On a break';
    line = `No school until after ${prettyDate(off!.until!)}. Enjoy it.`;
  } else if (dayOff) {
    title = 'No school today';
    line = 'Your classes are off My day and Today for today.';
  } else if (!day) {
    title = 'No school today';
    const nextDay = SCHOOL_DAYS_ORDER.map((_, i) => addDays(t, i + 1)).find((iso) => schoolDay(data, iso));
    line = nextDay ? `Next school day: ${DAY_NAMES[new Date(nextDay + 'T12:00:00').getDay()]}.` : 'Nothing set for the rest of the week.';
  } else if (nowMin < day.start) {
    title = `School ${fmtMinute(day.start)}–${fmtMinute(day.end)}`;
    const first = day.classes[0];
    line = `${day.classes.length} class${day.classes.length === 1 ? '' : 'es'}. First: ${first.subject}${first.room ? ` in ${first.room}` : ''} at ${first.start}.`;
  } else if (nowMin >= day.end) {
    title = 'School is done for today';
    line = 'The rest of the day is yours.';
  } else {
    title = current ? current.subject : 'Break';
    line = [
      current ? `Until ${current.end}${current.room ? ` · ${current.room}` : ''}` : '',
      next ? `Next: ${next.subject} at ${next.start}${next.room ? ` in ${next.room}` : ''}` : 'Last class of the day',
    ].filter(Boolean).join(' · ');
  }

  return (
    <div className="lr-hero lr-school-hero">
      <div style={{ flex: 1, minWidth: 0 }}>
        <span className="lr-hero-label">{DAY_NAMES[now.getDay()]}</span>
        <p style={{ fontSize: 19, fontWeight: 650, color: '#fff', marginTop: 4 }}>{title}</p>
        <p style={{ fontSize: 13, color: 'var(--text-on-dark-secondary)', marginTop: 2 }}>{line}</p>
      </div>
      <div className="lr-school-hero-actions">
        {onBreak ? (
          <button type="button" className="lr-pill sm press" onClick={endBreak}>End break</button>
        ) : (
          <>
            {(hasClassesToday || dayOff) && (
              <button type="button" className="lr-pill sm press" onClick={() => setDayOff(!dayOff)}>
                {dayOff ? 'School today after all' : 'No school today'}
              </button>
            )}
            <button type="button" className="lr-pill sm press" onClick={onOpenBreak}>Holiday or break</button>
          </>
        )}
      </div>
    </div>
  );
}

function ClassRow({ c, isNow, onOpen, i }: { c: SchoolClass; isNow: boolean; onOpen: (c: SchoolClass) => void; i: number }) {
  return (
    <motion.button
      type="button"
      layout
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, transition: { duration: 0.15 } }}
      transition={{ duration: 0.22, delay: Math.min(i, 8) * 0.03 }}
      className={`lr-class press${isNow ? ' is-now' : ''}`}
      style={{ ['--c' as string]: colorVar(c.color) }}
      onClick={() => { hapticTap(); onOpen(c); }}
    >
      <span className="lr-class-time">
        <span>{c.start}</span>
        <span className="lr-class-end">{c.end}</span>
      </span>
      <span className="lr-class-bar" />
      <span className="lr-class-main">
        <span className="lr-class-subject">{c.subject}</span>
        {(c.room || c.teacher) && <span className="lr-class-sub">{[c.room, c.teacher].filter(Boolean).join(' · ')}</span>}
      </span>
      {isNow && <span className="lr-class-now">Now</span>}
    </motion.button>
  );
}

export function School() {
  const { data, update } = useStore();
  const toast = useToast();
  const now = new Date();
  const todayDay = now.getDay();
  const nowHM = fmtMinute(now.getHours() * 60 + now.getMinutes());

  const weekend = data.schoolClasses.some((c) => c.day === 0 || c.day === 6);
  const [showWeekend, setShowWeekend] = useState(weekend);
  const days = SCHOOL_DAYS_ORDER.filter((d) => showWeekend || weekend || (d !== 0 && d !== 6));
  const [picked, setPicked] = useState<number>(() => (days.includes(todayDay) ? todayDay : 1));

  const [draft, setDraft] = useState<Draft | null>(null);
  const [breakOpen, setBreakOpen] = useState(false);
  const [breakUntil, setBreakUntil] = useState('');
  const subjects = useMemo(() => knownSubjects(data), [data]);

  const newDraft = (day: number) => {
    const last = classesForWeekday(data, day).at(-1);
    const start = last ? last.end : '08:00';
    setDraft({ subject: '', days: [day], start, end: plusMinutes(start, 45), room: '', teacher: '', color: freshColor(data) });
  };
  const editDraft = (c: SchoolClass) =>
    setDraft({ id: c.id, subject: c.subject, days: [c.day], start: c.start, end: c.end, room: c.room ?? '', teacher: c.teacher ?? '', color: c.color });

  const startChanged = (start: string) => {
    if (!draft) return;
    // Keep the class the same length when the start moves.
    const len = lengthOf(draft) > 0 ? lengthOf(draft) : 45;
    setDraft({ ...draft, start, end: start ? plusMinutes(start, len) : draft.end });
  };

  const valid = !!draft && draft.subject.trim() !== '' && draft.days.length > 0 && parseHHMM(draft.start) !== null && parseHHMM(draft.end) !== null && lengthOf(draft) > 0;
  const clashList = draft && valid
    ? draft.days.flatMap((day) => clashes(data, { id: draft.id ?? '', day, start: draft.start, end: draft.end }))
    : [];

  const save = () => {
    if (!draft || !valid) return;
    const base = {
      subject: draft.subject.trim(),
      start: draft.start,
      end: draft.end,
      room: draft.room.trim() || undefined,
      teacher: draft.teacher.trim() || undefined,
      color: draft.color,
    };
    if (draft.id) {
      const before = data.schoolClasses.find((c) => c.id === draft.id);
      update((d) => { const c = d.schoolClasses.find((x) => x.id === draft.id); if (c) Object.assign(c, base, { day: draft.days[0] }); });
      hapticSuccess();
      toast(`${base.subject} saved`, () => update((d) => { const c = d.schoolClasses.find((x) => x.id === draft.id); if (c && before) Object.assign(c, before); }));
    } else {
      const added: SchoolClass[] = draft.days.map((day) => ({ id: uid(), day, ...base }));
      update((d) => { d.schoolClasses.push(...added); });
      hapticSuccess();
      const ids = new Set(added.map((c) => c.id));
      toast(added.length === 1 ? `${base.subject} added on ${DAY_NAMES[added[0].day]}` : `${base.subject} added on ${added.length} days`,
        () => update((d) => { d.schoolClasses = d.schoolClasses.filter((c) => !ids.has(c.id)); }));
    }
    setDraft(null);
  };

  const remove = () => {
    if (!draft?.id) return;
    const removed = data.schoolClasses.find((c) => c.id === draft.id);
    update((d) => { d.schoolClasses = d.schoolClasses.filter((c) => c.id !== draft.id); });
    hapticTap();
    if (removed) toast(`${removed.subject} removed from ${DAY_NAMES[removed.day]}`, () => update((d) => { d.schoolClasses.push(removed); }));
    setDraft(null);
  };

  const addHomework = () => {
    if (!draft?.subject.trim()) return;
    const subject = draft.subject.trim();
    const classDate = nextClassDate(data, subject);
    // Due the evening before the next class, so it's done in time.
    const due = classDate ? (addDays(classDate, -1) >= todayISO() ? addDays(classDate, -1) : classDate) : todayISO();
    const task = { id: uid(), title: `Homework: ${subject}`, date: due, done: false, area: 'personal' as const };
    update((d) => { d.tasks.push(task); });
    hapticSuccess();
    toast(classDate ? `Homework added for ${prettyDate(due)}, before ${DAY_NAMES[new Date(classDate + 'T12:00:00').getDay()]}'s class` : 'Homework added for today',
      () => update((d) => { d.tasks = d.tasks.filter((x) => x.id !== task.id); }));
    setDraft(null);
  };

  const saveBreak = () => {
    if (!breakUntil) return;
    const before = data.settings.schoolOff;
    update((d) => { d.settings.schoolOff = { ...(d.settings.schoolOff ?? {}), until: breakUntil }; });
    hapticSuccess();
    toast(`On a break until ${prettyDate(breakUntil)}`, () => update((d) => { d.settings.schoolOff = before; }));
    setBreakOpen(false); setBreakUntil('');
  };

  const empty = data.schoolClasses.length === 0;
  const weekMins = data.schoolClasses.reduce((s, c) => s + Math.max(0, lengthOf(c)), 0);

  return (
    <div className="lr-school">
      {!empty && <TodayCard onOpenBreak={() => { setBreakUntil(''); setBreakOpen(true); }} />}

      {empty ? (
        <div className="card lr-school-empty">
          <span className="lr-school-empty-icon"><Icon name="School" size={26} /></span>
          <p style={{ fontSize: 17, fontWeight: 650 }}>Your school week</p>
          <p style={{ fontSize: 13.5, color: 'var(--text-muted)', maxWidth: 360 }}>
            Add your classes once and they repeat every week. They show up in My day and on Today, and free time is worked out around them.
          </p>
          <Button onClick={() => newDraft(days.includes(todayDay) ? todayDay : 1)}>
            <Icon name="Plus" size={15} /> Add your first class
          </Button>
        </div>
      ) : (
        <>
          <div className="lr-school-bar">
            <div className="lr-school-days" role="tablist" aria-label="Day">
              {days.map((d) => {
                const n = classesForWeekday(data, d).length;
                return (
                  <button
                    key={d}
                    type="button"
                    role="tab"
                    aria-selected={picked === d}
                    className={`lr-school-day press${picked === d ? ' is-picked' : ''}${d === todayDay ? ' is-today' : ''}`}
                    onClick={() => { hapticTap(); setPicked(d); }}
                  >
                    <span>{DAY_SHORT[d]}</span>
                    <span className="lr-school-day-n">{n || '–'}</span>
                  </button>
                );
              })}
            </div>
            <p className="lr-school-total">
              {data.schoolClasses.length} classes · {Math.round(weekMins / 60)} h a week
            </p>
          </div>

          <div className="lr-school-week">
            {days.map((d) => {
              const list = classesForWeekday(data, d);
              const iso = dateThisWeek(d, now);
              const off = isSchoolOff(data, iso);
              return (
                <div key={d} className={`card lr-school-col${picked === d ? ' is-picked' : ''}${d === todayDay ? ' is-today' : ''}`}>
                  <div className="lr-school-col-head">
                    <p style={{ fontSize: 14, fontWeight: 600 }}>{DAY_NAMES[d]}</p>
                    {off && list.length > 0 ? <span className="lr-school-off">Off</span> : list.length > 0 && (
                      <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{list[0].start}–{list.reduce((m, c) => (c.end > m ? c.end : m), list[0].end)}</span>
                    )}
                  </div>
                  <div className="lr-school-list">
                    <AnimatePresence initial={false}>
                      {list.map((c, i) => (
                        <ClassRow key={c.id} c={c} i={i} onOpen={editDraft} isNow={d === todayDay && !off && c.start <= nowHM && nowHM < c.end} />
                      ))}
                    </AnimatePresence>
                    {list.length === 0 && <p style={{ fontSize: 13, color: 'var(--text-muted)', padding: '6px 2px' }}>No classes.</p>}
                  </div>
                  <button type="button" className="lr-school-add press" onClick={() => { hapticTap(); newDraft(d); }}>
                    <Icon name="Plus" size={14} /> Add class
                  </button>
                </div>
              );
            })}
          </div>

          {!weekend && (
            <button type="button" className="lr-school-weekend press" onClick={() => { hapticTap(); setShowWeekend(!showWeekend); if (showWeekend && (picked === 0 || picked === 6)) setPicked(5); }}>
              {showWeekend ? 'Hide the weekend' : 'Show Saturday and Sunday'}
            </button>
          )}
        </>
      )}

      <Sheet open={!!draft} onClose={() => setDraft(null)} title={draft?.id ? 'Edit class' : 'Add class'}>
        {draft && (
          <>
            <Field label="Subject">
              <TextInput placeholder="e.g. Maths" value={draft.subject} onChange={(e) => setDraft({ ...draft, subject: e.target.value })} autoFocus={!draft.id} />
            </Field>
            {!draft.id && subjects.length > 0 && (
              <div className="lr-school-chips" style={{ marginTop: -4, marginBottom: 12 }}>
                {subjects.slice(0, 12).map((s) => (
                  <button
                    key={s.subject}
                    type="button"
                    className={`lr-school-chip press${draft.subject.trim().toLowerCase() === s.subject.toLowerCase() ? ' is-on' : ''}`}
                    style={{ ['--c' as string]: colorVar(s.color) }}
                    onClick={() => setDraft({ ...draft, subject: s.subject, color: s.color, room: draft.room || s.room || '', teacher: draft.teacher || s.teacher || '' })}
                  >
                    {s.subject}
                  </button>
                ))}
              </div>
            )}

            <Field label={draft.id ? 'Day' : 'Days (pick more than one if it repeats)'}>
              <div className="lr-school-chips">
                {SCHOOL_DAYS_ORDER.map((d) => {
                  const on = draft.days.includes(d);
                  return (
                    <button
                      key={d}
                      type="button"
                      className={`lr-school-chip press${on ? ' is-on' : ''}`}
                      onClick={() => {
                        if (draft.id) setDraft({ ...draft, days: [d] });
                        else setDraft({ ...draft, days: on ? draft.days.filter((x) => x !== d) : [...draft.days, d] });
                      }}
                    >
                      {DAY_SHORT[d]}
                    </button>
                  );
                })}
              </div>
            </Field>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <Field label="Starts"><TextInput type="time" value={draft.start} onChange={(e) => startChanged(e.target.value)} /></Field>
              <Field label="Ends"><TextInput type="time" value={draft.end} onChange={(e) => setDraft({ ...draft, end: e.target.value })} /></Field>
            </div>
            {draft.start && draft.end && lengthOf(draft) <= 0 && (
              <p className="lr-school-note is-warn">It needs to end after it starts.</p>
            )}
            {clashList.length > 0 && (
              <p className="lr-school-note">
                Overlaps with {clashList.map((c) => `${c.subject} (${DAY_SHORT[c.day]} ${c.start})`).join(', ')}. That's fine if it's meant to.
              </p>
            )}

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <Field label="Room (optional)"><TextInput placeholder="e.g. B12" value={draft.room} onChange={(e) => setDraft({ ...draft, room: e.target.value })} /></Field>
              <Field label="Teacher (optional)"><TextInput placeholder="e.g. Ms Lee" value={draft.teacher} onChange={(e) => setDraft({ ...draft, teacher: e.target.value })} /></Field>
            </div>

            <Field label="Color">
              <div className="lr-school-chips">
                {CLASS_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    aria-label={`Color ${c}`}
                    aria-pressed={draft.color === c}
                    className={`lr-school-swatch press${draft.color === c ? ' is-on' : ''}`}
                    style={{ background: colorVar(c) }}
                    onClick={() => setDraft({ ...draft, color: c })}
                  />
                ))}
              </div>
            </Field>

            <Button onClick={save} disabled={!valid} style={{ width: '100%', justifyContent: 'center', marginTop: 6 }}>
              {draft.id ? 'Save' : draft.days.length > 1 ? `Add on ${draft.days.length} days` : 'Add class'}
            </Button>
            {draft.id && (
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginTop: 10 }}>
                <Button variant="ghost" onClick={addHomework} style={{ justifyContent: 'center' }}>
                  <Icon name="Notes" size={15} /> Add homework
                </Button>
                <Button variant="danger" onClick={remove} style={{ justifyContent: 'center' }}>
                  <Icon name="Trash" size={15} /> Remove
                </Button>
              </div>
            )}
          </>
        )}
      </Sheet>

      <Sheet open={breakOpen} onClose={() => setBreakOpen(false)} title="Holiday or break">
        <p style={{ fontSize: 13.5, color: 'var(--text-muted)', marginBottom: 14 }}>
          Your timetable stays saved. Classes just stop showing in My day and on Today until the break is over.
        </p>
        <Field label="Last day off">
          <DatePicker value={breakUntil} onChange={setBreakUntil} placeholder="Pick the last day off" allowClear={false} />
        </Field>
        <Button onClick={saveBreak} disabled={!breakUntil || breakUntil < todayISO()} style={{ width: '100%', justifyContent: 'center', marginTop: 6 }}>
          Start the break
        </Button>
      </Sheet>
    </div>
  );
}
