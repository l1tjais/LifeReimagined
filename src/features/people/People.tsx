// Life › People: who matters, when you last saw them and last talked, a gentle
// nudge when someone's due, and (Android, off until switched on) calls and texts
// counted as people time.
import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useState } from 'react';
import type { Person } from '../../types';
import { useStore } from '../../lib/store';
import { useToast } from '../../ui/Toast';
import { addDays, prettyDate, todayISO } from '../../lib/date';
import { uid } from '../../lib/format';
import { hapticSuccess, hapticTap } from '../../lib/native';
import { Button, Card, Chip, Icon, Toggle } from '../../ui/bits';
import { DatePicker } from '../../ui/DatePicker';
import { Field, Select, Sheet, TextInput } from '../../ui/Sheet';
import { SwipeToDelete } from '../../ui/SwipeToDelete';
import { springSnappy, springSoft } from '../../ui/motion';
import {
  EVERY_OPTIONS, NUDGE_GAP_DAYS, agoWords, cadenceFor, cleanPhone, daysBetween, everyDays, everyLabel, nudgesOn,
  peopleWeek, personWeek, phoneKey, talkWords,
} from './peopleLogic';
import {
  FIRST_READ_DAYS, askPeopleTime, forgetPeopleTime, openAppInfo, peopleTimeBuiltIn, peopleTimeStatus, pickContact,
} from '../../lib/peopleTime';

const HOW_LABEL: Record<Person['contact'], string> = { call: 'Call', text: 'Message', meet: 'Meet up' };

/** "Seen 3 weeks ago · talked yesterday" */
function lastLine(p: Person, today: string): string {
  const seen = daysBetween(p.lastMet, today);
  const talked = daysBetween(p.lastContact, today);
  const parts = [seen === null ? 'Not seen yet' : `Seen ${agoWords(seen)}`];
  if (talked !== null && (seen === null || talked < seen)) parts.push(`talked ${agoWords(talked)}`);
  return parts.join(' · ');
}

/** Days left until this person's nudge (negative = overdue). */
function dueIn(p: Person, today: string): number {
  const since = daysBetween(p.contact === 'meet' ? p.lastMet ?? p.lastContact : p.lastContact, today);
  return since === null ? everyDays(p) : everyDays(p) - since;
}

export function People() {
  const { data, update } = useStore();
  const toast = useToast();
  const today = todayISO();
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Person | null>(null);

  const sorted = [...data.people].sort((a, b) => dueIn(a, today) - dueIn(b, today));
  const week = peopleWeek(data, today);
  const talk = talkWords(week);

  // Friendship radar: who has slipped past the "seen in person" window?
  const radarDays = data.settings.radarDays;
  const onRadar = data.people.filter((p) => {
    const since = daysBetween(p.lastMet, today);
    return since !== null && since > radarDays;
  });

  const talked = (p: Person) => {
    hapticSuccess();
    update((d) => { const x = d.people.find((y) => y.id === p.id); if (x) x.lastContact = todayISO(); });
    toast(`Good. ${p.name} will be glad you did.`);
  };

  const metUp = (p: Person) => {
    hapticSuccess();
    update((d) => { const x = d.people.find((y) => y.id === p.id); if (x) { x.lastMet = todayISO(); x.lastContact = todayISO(); } });
    toast('The best kind of catching up.');
  };

  const removePerson = (id: string) => {
    const removed = data.people.find((p) => p.id === id);
    if (!removed) return;
    update((d) => { d.people = d.people.filter((p) => p.id !== id); });
    setEditing(null);
    toast(`Removed ${removed.name}`, () => { update((d) => { d.people.push(removed); }); });
  };

  return (
    <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={springSoft}
      style={{ display: 'flex', flexDirection: 'column', gap: 'var(--page-gap)' }}>
      <Card style={{ padding: 20 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
          <div>
            <p style={{ fontSize: 15, fontWeight: 500 }}>Who matters</p>
            <p style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>
              A life is made of people. This just keeps them from drifting.
            </p>
          </div>
          <Button variant="ghost" onClick={() => setAdding(true)}><Icon name="Plus" size={15} /> Add person</Button>
        </div>

        {data.people.length > 0 && (
          <p style={{ fontSize: 12, color: 'var(--text-secondary)', marginBottom: 12, lineHeight: 1.5 }}>
            <span style={{ fontWeight: 500, color: 'var(--text)' }}>This week:</span>{' '}
            {week.seen ? `saw ${week.seen} ${week.seen === 1 ? 'person' : 'people'}` : 'no meetups yet'}
            {week.talked ? ` · in touch with ${week.talked}` : ''}
            {talk ? ` · ${talk}` : ''}
          </p>
        )}

        {onRadar.length > 0 && (
          <div style={{ background: 'var(--sand-soft)', borderRadius: 'var(--r-md)', padding: '12px 14px', marginBottom: 12 }}>
            <p style={{ fontSize: 13, fontWeight: 500, color: 'var(--sand)' }}>
              <Icon name="Flame" size={14} style={{ verticalAlign: -2, marginRight: 6 }} />
              Friendship radar
            </p>
            <p style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 3, lineHeight: 1.5 }}>
              {onRadar.map((p) => p.name).join(', ')}: it&apos;s been over {radarDays} days since you were actually
              together. A call is good; a walk is better.
            </p>
          </div>
        )}

        {sorted.length === 0 ? (
          <p style={{ fontSize: 14, color: 'var(--text-muted)', padding: '12px 0' }}>Add a few people you don&apos;t want to lose touch with.</p>
        ) : (
          <AnimatePresence initial={false}>
            {sorted.map((p, i) => {
              const left = dueIn(p, today);
              const overdue = left < 0;
              const due = left >= 0 && left <= 1;
              const pw = talkWords(personWeek(p, today));
              return (
                <motion.div
                  key={p.id}
                  layout
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, x: -24, transition: { duration: 0.16 } }}
                  transition={{ ...springSnappy, delay: i * 0.04 }}
                  style={{ borderBottom: i < sorted.length - 1 ? '1px solid var(--line)' : 'none' }}
                >
                  <SwipeToDelete label={p.name} onDelete={() => removePerson(p.id)}>
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => { hapticTap(); setEditing(p); }}
                      onKeyDown={(e) => { if (e.key === 'Enter') setEditing(p); }}
                      style={{ display: 'flex', alignItems: 'center', gap: 11, padding: '13px 4px', flexWrap: 'wrap', cursor: 'pointer' }}
                    >
                      <span style={{
                        width: 38, height: 38, borderRadius: 'var(--r-sm)', flexShrink: 0,
                        background: overdue ? 'var(--sand-soft)' : 'var(--accent-soft)',
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        fontWeight: 500, fontSize: 14, color: overdue ? 'var(--sand)' : 'var(--accent)',
                      }}>
                        {p.name.slice(0, 1).toUpperCase()}
                      </span>
                      <div style={{ flex: 1, minWidth: 130 }}>
                        <p style={{ fontSize: 14, fontWeight: 500 }}>{p.name}</p>
                        <p style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{lastLine(p, today)}</p>
                        <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 1 }}>
                          {pw ? `${pw} this week` : `${HOW_LABEL[p.contact]} · ${everyLabel(p)}`}
                          {p.nudge === false ? ' · no nudges' : ''}
                        </p>
                      </div>
                      {overdue && <Chip tone="warn">been a while</Chip>}
                      {due && !overdue && <Chip tone="accent">due now</Chip>}
                      <div style={{ display: 'flex', gap: 6 }} onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
                        <Button variant={overdue && p.contact === 'meet' ? 'primary' : 'ghost'} onClick={() => metUp(p)}>Met up</Button>
                        <Button variant={overdue && p.contact !== 'meet' ? 'primary' : 'ghost'} onClick={() => talked(p)}>Talked</Button>
                      </div>
                    </div>
                  </SwipeToDelete>
                </motion.div>
              );
            })}
          </AnimatePresence>
        )}
      </Card>

      <PeopleSettingsCard />

      <PersonSheet
        key={editing?.id ?? (adding ? 'new' : 'none')}
        open={adding || !!editing}
        person={editing}
        onClose={() => { setAdding(false); setEditing(null); }}
        onRemove={removePerson}
      />
    </motion.div>
  );
}

// ==================== One person ====================

function PersonSheet({ open, person, onClose, onRemove }: {
  open: boolean;
  person: Person | null;
  onClose: () => void;
  onRemove: (id: string) => void;
}) {
  const { data, update } = useStore();
  const toast = useToast();
  const today = todayISO();
  const [name, setName] = useState(person?.name ?? '');
  const [contact, setContact] = useState<Person['contact']>(person?.contact ?? 'call');
  const [every, setEvery] = useState(person ? everyDays(person) : 7);
  const [lastMet, setLastMet] = useState(person?.lastMet ?? '');
  const [lastContact, setLastContact] = useState(person?.lastContact ?? (person ? '' : today));
  const [phones, setPhones] = useState<string[]>(person?.phones ?? []);
  const [phoneDraft, setPhoneDraft] = useState('');
  const [nudge, setNudge] = useState(person?.nudge !== false);
  const native = peopleTimeBuiltIn();
  const showPhones = native || phones.length > 0 || !!data.settings.people?.fromPhone;

  const addPhone = (raw: string) => {
    const n = cleanPhone(raw);
    if (phoneKey(n).length < 6) { toast('That number looks too short'); return; }
    if (phones.some((x) => phoneKey(x) === phoneKey(n))) { setPhoneDraft(''); return; }
    setPhones([...phones, n]);
    setPhoneDraft('');
  };

  const pick = async () => {
    hapticTap();
    const c = await pickContact();
    if (!c) return;
    if (!name.trim() && c.name) setName(c.name);
    addPhone(c.number);
  };

  const save = () => {
    const n = name.trim();
    if (!n) return;
    hapticSuccess();
    const phonesChanged = (person?.phones ?? []).map(phoneKey).sort().join() !== phones.map(phoneKey).sort().join();
    update((d) => {
      let p = person ? d.people.find((x) => x.id === person.id) : undefined;
      if (!p) {
        p = { id: uid(), name: n, contact, cadence: cadenceFor(every) };
        d.people.push(p);
      }
      p.name = n;
      p.contact = contact;
      p.everyDays = every;
      p.cadence = cadenceFor(every);
      if (lastMet) p.lastMet = lastMet; else delete p.lastMet;
      if (lastContact) p.lastContact = lastContact; else delete p.lastContact;
      // Seeing someone is also being in touch.
      if (p.lastMet && (!p.lastContact || p.lastMet > p.lastContact)) p.lastContact = p.lastMet;
      if (nudge) delete p.nudge; else p.nudge = false;
      if (phones.length) p.phones = phones; else delete p.phones;
      if (phonesChanged) {
        // Count the recent weeks again with the new numbers (never twice).
        const from = addDays(todayISO(), -FIRST_READ_DAYS);
        if (p.talks) p.talks = p.talks.filter((t) => t.date < from);
        delete p.talksUpTo;
      }
    });
    onClose();
  };

  const quick = (set: (v: string) => void, value: string) => (
    <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
      {[{ label: 'Today', v: today }, { label: 'Yesterday', v: addDays(today, -1) }].map((o) => (
        <button key={o.label} type="button" className={`chip-btn${value === o.v ? ' on' : ''}`}
          onClick={() => { hapticTap(); set(o.v); }}
          style={{
            fontSize: 12, padding: '5px 11px', borderRadius: 'var(--r-pill)', cursor: 'pointer',
            background: value === o.v ? 'var(--accent-soft)' : 'var(--surface-tint)',
            color: value === o.v ? 'var(--accent)' : 'var(--text-secondary)', border: 'none',
          }}>
          {o.label}
        </button>
      ))}
    </div>
  );

  return (
    <Sheet open={open} onClose={onClose} title={person ? person.name : 'Add a person'}>
      <Field label="Name"><TextInput value={name} onChange={(e) => setName(e.target.value)} autoFocus={!person} /></Field>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
        <Field label="How you keep in touch">
          <Select value={contact} onChange={(e) => setContact(e.target.value as Person['contact'])}>
            <option value="call">Call</option>
            <option value="text">Message</option>
            <option value="meet">Meet up</option>
          </Select>
        </Field>
        <Field label="Nudge me">
          <Select value={String(every)} onChange={(e) => setEvery(Number(e.target.value))}>
            {EVERY_OPTIONS.map((o) => <option key={o.days} value={o.days}>{o.label}</option>)}
          </Select>
        </Field>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
        <Field label="Last seen in person">
          <DatePicker value={lastMet} onChange={setLastMet} placeholder="Not yet" />
          {quick(setLastMet, lastMet)}
        </Field>
        <Field label="Last talked">
          <DatePicker value={lastContact} onChange={setLastContact} placeholder="Not yet" />
          {quick(setLastContact, lastContact)}
        </Field>
      </div>

      {showPhones && (
        <Field label="Phone number">
          {phones.map((n) => (
            <div key={n} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '4px 0', fontSize: 14 }}>
              <Icon name="Phone" size={14} style={{ color: 'var(--text-muted)' }} />
              <span style={{ flex: 1 }}>{n}</span>
              <button type="button" className="icon-btn" aria-label={`Unlink ${n}`} onClick={() => setPhones(phones.filter((x) => x !== n))}>
                <Icon name="X" size={14} />
              </button>
            </div>
          ))}
          <div style={{ display: 'flex', gap: 8 }}>
            <TextInput type="tel" inputMode="tel" placeholder="Type a number" value={phoneDraft}
              onChange={(e) => setPhoneDraft(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && phoneDraft.trim()) addPhone(phoneDraft); }} />
            {phoneDraft.trim()
              ? <Button variant="ghost" onClick={() => addPhone(phoneDraft)}>Add</Button>
              : native && <Button variant="ghost" onClick={() => { void pick(); }}>Pick contact</Button>}
          </div>
          <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 6, lineHeight: 1.45 }}>
            Only used to count your calls and texts with {name.trim() || 'them'}, if you turn that on below the list.
          </p>
        </Field>
      )}

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '6px 0 10px' }}>
        <p style={{ fontSize: 14 }}>Gentle nudges about {name.trim() || 'them'}</p>
        <Toggle checked={nudge} onChange={(v) => { hapticTap(); setNudge(v); }} label="Gentle nudges" />
      </div>

      <Button onClick={save} disabled={!name.trim()} style={{ width: '100%', justifyContent: 'center' }}>
        {person ? 'Save' : 'Add person'}
      </Button>
      {person && (
        <Button variant="danger" onClick={() => onRemove(person.id)} style={{ width: '100%', justifyContent: 'center', marginTop: 8 }}>
          Remove {person.name}
        </Button>
      )}
      {person?.lastMet && (
        <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 10, textAlign: 'center' }}>
          Last together on {prettyDate(person.lastMet)}
        </p>
      )}
    </Sheet>
  );
}

// ==================== Nudges and calls and texts ====================

function PeopleSettingsCard() {
  const { data, update } = useStore();
  const toast = useToast();
  const native = peopleTimeBuiltIn();
  const ps = data.settings.people;
  const fromPhone = !!ps?.fromPhone;
  const [allowed, setAllowed] = useState<{ calls: boolean; texts: boolean } | null>(null);
  const [blocked, setBlocked] = useState(false);
  const [asking, setAsking] = useState(false);
  const [showWhat, setShowWhat] = useState(false);

  useEffect(() => {
    if (!native) return;
    let alive = true;
    const check = () => { void peopleTimeStatus().then((s) => { if (alive) setAllowed(s); }); };
    check();
    // Coming back from App info after allowing it there.
    document.addEventListener('visibilitychange', check);
    return () => { alive = false; document.removeEventListener('visibilitychange', check); };
  }, [native]);

  const setPeople = (patch: Partial<NonNullable<typeof ps>>) => {
    update((d) => { d.settings.people = { ...(d.settings.people ?? {}), ...patch }; });
  };

  const turnOn = async () => {
    hapticTap();
    setAsking(true);
    const s = await askPeopleTime();
    setAsking(false);
    setAllowed(s);
    if (!s.calls && !s.texts) { setBlocked(true); return; }
    setBlocked(false);
    setPeople({ fromPhone: true });
    hapticSuccess();
    const linked = data.people.filter((p) => p.phones?.length).length;
    toast(linked ? 'On. Calls and texts with your people now count.' : 'On. Tap a person to link their number.');
  };

  const turnOff = () => {
    hapticTap();
    setPeople({ fromPhone: false });
    toast('Stopped counting calls and texts. What was counted stays until you forget it.');
  };

  const forget = () => {
    const before = data.people.map((p) => ({ id: p.id, talks: p.talks, talksUpTo: p.talksUpTo }));
    update((d) => forgetPeopleTime(d));
    toast('Forgot counted calls and texts', () => {
      update((d) => {
        for (const b of before) {
          const p = d.people.find((x) => x.id === b.id);
          if (!p) continue;
          if (b.talks) p.talks = b.talks;
          if (b.talksUpTo) p.talksUpTo = b.talksUpTo;
        }
      });
    });
  };

  const hasTalks = data.people.some((p) => p.talks?.length);
  const linked = data.people.filter((p) => p.phones?.length);
  const notificationsOff = !data.settings.notificationsEnabled;

  return (
    <Card style={{ padding: 20 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <div style={{ flex: 1 }}>
          <p style={{ fontSize: 14, fontWeight: 500 }}>A gentle nudge when someone&apos;s due</p>
          <p style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2, lineHeight: 1.45 }}>
            One reminder at a time, at most every {NUDGE_GAP_DAYS} days, never in a phone-free morning or bedtime.
            {notificationsOff && ' Reminders are off in Settings, so this shows here in Out and people only.'}
          </p>
        </div>
        <Toggle checked={nudgesOn(data)} onChange={(v) => { hapticTap(); setPeople({ nudges: v }); }} label="Gentle nudges" />
      </div>

      {(native || fromPhone || hasTalks) && (
        <div style={{ borderTop: '1px solid var(--line)', marginTop: 16, paddingTop: 16 }}>
          <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
            <div style={{ flex: 1 }}>
              <p style={{ fontSize: 14, fontWeight: 500 }}>Count calls and texts as people time</p>
              <p style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2, lineHeight: 1.45 }}>
                {fromPhone
                  ? linked.length
                    ? `On for ${linked.map((p) => p.name).join(', ')}. "Last talked" fills in by itself.`
                    : 'On. Tap a person above and link their number, and their calls and texts start to count.'
                  : 'Off. When it\'s on, a call or text with someone on your list moves their "last talked" by itself.'}
              </p>
            </div>
            {fromPhone && <Chip tone="good">on</Chip>}
          </div>

          {fromPhone && allowed && (!allowed.calls || !allowed.texts) && (
            <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 8, lineHeight: 1.45 }}>
              {!allowed.calls && !allowed.texts
                ? 'Android isn\'t allowing either right now, so nothing new is counted. Tap Allow again below.'
                : !allowed.calls ? 'Only texts count: calls aren\'t allowed.' : 'Only calls count: texts aren\'t allowed.'}
            </p>
          )}

          <button type="button" onClick={() => { hapticTap(); setShowWhat((v) => !v); }}
            style={{ background: 'none', border: 'none', padding: 0, marginTop: 10, color: 'var(--accent)', fontSize: 12, cursor: 'pointer' }}>
            {showWhat ? 'Hide' : 'What it reads and keeps'}
          </button>
          <AnimatePresence initial={false}>
            {showWhat && (
              <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} style={{ overflow: 'hidden' }}>
                <ul style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.55, margin: '8px 0 0', paddingLeft: 18 }}>
                  <li><b>Reads:</b> your phone&apos;s call history and text list, looking only for numbers you linked to people here.</li>
                  <li><b>Keeps:</b> for each person, one line a day: how many calls (picked up only), the minutes, and how many texts.</li>
                  <li><b>Never:</b> what messages say, missed calls, or any other number. Nothing is sent anywhere.</li>
                  <li><b>Where:</b> on this phone, in your backups, and on your PC if you sync to it.</li>
                  <li><b>Not seen:</b> WhatsApp, Instagram and other apps. Only normal calls and SMS.</li>
                  <li>The first time, it looks back {FIRST_READ_DAYS} days. Turn it off whenever you like, and forget what it counted.</li>
                </ul>
              </motion.div>
            )}
          </AnimatePresence>

          {blocked && (
            <div style={{ background: 'var(--surface-tint)', borderRadius: 'var(--r-md)', padding: '12px 14px', marginTop: 12 }}>
              <p style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                Android didn&apos;t allow it. If it never asked you, open App info, tap ⋮ at the top right, choose
                &quot;Allow restricted settings&quot;, then come back and try again. Android asks for this step for apps
                installed outside the Play Store.
              </p>
              <Button variant="ghost" onClick={() => { void openAppInfo(); }} style={{ marginTop: 10 }}>Open app info</Button>
            </div>
          )}

          <div style={{ display: 'flex', gap: 8, marginTop: 14, flexWrap: 'wrap' }}>
            {native && !fromPhone && (
              <Button onClick={() => { void turnOn(); }} disabled={asking}>
                <Icon name="Phone" size={15} /> {asking ? 'Waiting for Android…' : 'Turn on'}
              </Button>
            )}
            {native && fromPhone && allowed && !allowed.calls && !allowed.texts && (
              <Button onClick={() => { void turnOn(); }} disabled={asking}>{asking ? 'Waiting for Android…' : 'Allow again'}</Button>
            )}
            {fromPhone && <Button variant="ghost" onClick={turnOff}>Turn off</Button>}
            {hasTalks && <Button variant="ghost" onClick={forget}>Forget counted calls and texts</Button>}
          </div>
          {!native && !fromPhone && (
            <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 8 }}>Turn this on in the app on your Android phone.</p>
          )}
        </div>
      )}
    </Card>
  );
}
