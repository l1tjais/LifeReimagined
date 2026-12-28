// The top of the Life tab: "I'm bored", today's small outing (with a photo
// from outside), and a nudge about someone you've been missing.
import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from '../../lib/store';
import { useToast } from '../../ui/Toast';
import { Button, Card, Chip, Icon, Toggle } from '../../ui/bits';
import { Sheet } from '../../ui/Sheet';
import { springSnappy, springSoft } from '../../ui/motion';
import { addDays, lastNDays, todayISO, weekdayShort } from '../../lib/date';
import { uid } from '../../lib/format';
import { markVisitedById } from '../../lib/places';
import { hapticSuccess, hapticTap } from '../../lib/native';
import { getPhotos, photoKeyFromRef, savePhoto, toPhotoRef, isPhotoRef } from '../../lib/photoStore';
import type { AppData } from '../../types';
import { nudgeWords } from '../people/peopleLogic';
import { boredThings, nextOuting, nextSaturday, outingToday, personToMiss, pickThree } from './lifeIdeas';
import type { BoredThing } from './lifeIdeas';
import { startSkillPractice } from '../skills/Skills';

type Update = (fn: (d: AppData) => void) => void;

function markPlaceVisit(update: Update, placeId?: string) {
  if (!placeId) return;
  update((d) => { markVisitedById(d, placeId); });
}

// ==================== I'm bored ====================

export function BoredButton({ onGo, onFocus5, onDice }: { onGo: (title: string) => void; onFocus5: () => void; onDice?: () => void }) {
  const { data, update } = useStore();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [shown, setShown] = useState<BoredThing[]>([]);
  const seen = useRef(new Set<string>());

  const deal = () => {
    const all = boredThings(data);
    const three = pickThree(all, seen.current);
    if (three.every((t) => seen.current.has(t.key))) seen.current.clear();
    three.forEach((t) => seen.current.add(t.key));
    setShown(three);
  };

  const openIt = () => { hapticTap(); seen.current.clear(); deal(); setOpen(true); };

  const act = (t: BoredThing) => {
    hapticSuccess();
    setOpen(false);
    if (t.kind === 'place' || t.kind === 'walk' || t.kind === 'outing') {
      markPlaceVisit(update, t.placeId);
      onGo(t.title);
      return;
    }
    if (t.kind === 'person' && t.personId) {
      update((d) => { const p = d.people.find((x) => x.id === t.personId); if (p) p.lastContact = todayISO(); });
      toast('Nice. People matter more than plans.');
      return;
    }
    if (t.kind === 'task') { onFocus5(); return; }
    if (t.kind === 'skill' && t.skillId) {
      const k = data.skills.find((x) => x.id === t.skillId);
      if (k) { startSkillPractice(k); toast(`${k.minutes} minutes of ${k.name}. Phone face down, it will chime.`); }
      return;
    }
    toast('Good choice. Enjoy it.');
  };

  return (
    <>
      <motion.button
        type="button"
        onClick={openIt}
        whileTap={{ scale: 0.97 }}
        className="card press"
        style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '16px 18px', textAlign: 'left', width: '100%' }}
      >
        <span style={{ width: 42, height: 42, borderRadius: 'var(--r-sm)', background: 'var(--sand-soft)', color: 'var(--sand)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
          <Icon name="Smile" size={22} />
        </span>
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ display: 'block', fontSize: 15, fontWeight: 600 }}>I'm bored</span>
          <span style={{ display: 'block', fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>{onDice ? 'Three real things, or roll the adventure dice' : 'Three real things you could do right now'}</span>
        </span>
        <Icon name="ChevronRight" size={18} style={{ color: 'var(--text-muted)' }} />
      </motion.button>

      <Sheet open={open} onClose={() => setOpen(false)} title="Three real things">
        <p style={{ fontSize: 13, color: 'var(--text-secondary)', marginBottom: 14, lineHeight: 1.5 }}>
          Pick one. Small is fine. The screen will still be here after.
        </p>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <AnimatePresence mode="popLayout" initial={false}>
            {shown.map((t, i) => (
              <motion.div
                key={t.key}
                layout
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8, transition: { duration: 0.14 } }}
                transition={{ ...springSnappy, delay: i * 0.05 }}
                style={{ display: 'flex', gap: 12, alignItems: 'center', padding: '12px 14px', borderRadius: 'var(--r-md)', background: 'var(--surface-tint)' }}
              >
                <span style={{ width: 36, height: 36, borderRadius: 'var(--r-sm)', background: 'var(--surface-solid)', color: 'var(--accent)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                  <Icon name={t.icon} size={18} />
                </span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <p style={{ fontSize: 14, fontWeight: 500 }}>{t.title}</p>
                  <p style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2, lineHeight: 1.45 }}>{t.body}</p>
                </div>
                <Button onClick={() => act(t)} style={{ flexShrink: 0 }}>{t.cta}</Button>
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
        <Button variant="ghost" onClick={() => { hapticTap(); deal(); }} style={{ width: '100%', justifyContent: 'center', marginTop: 12 }}>
          <Icon name="Refresh" size={15} /> Three others
        </Button>
        {onDice && (
          <Button variant="ghost" onClick={() => { hapticTap(); setOpen(false); onDice(); }} style={{ width: '100%', justifyContent: 'center', marginTop: 4 }}>
            <Icon name="Dice" size={15} /> Roll the adventure dice instead
          </Button>
        )}
      </Sheet>
    </>
  );
}

// ==================== One small outing a day ====================

/** Shrinks a camera photo so a year of them stays small on the phone. */
function shrinkPhoto(file: File, maxSide = 960): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('read'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('decode'));
      img.onload = () => {
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        const c = document.createElement('canvas');
        c.width = Math.round(img.width * scale);
        c.height = Math.round(img.height * scale);
        c.getContext('2d')?.drawImage(img, 0, 0, c.width, c.height);
        resolve(c.toDataURL('image/jpeg', 0.78));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export function OutingCard({ onGo }: { onGo: (title: string) => void }) {
  const { data, update } = useStore();
  const toast = useToast();
  const t = todayISO();
  const { rec, pick } = outingToday(data, t);
  const done = Boolean(rec?.done);
  const [askMin, setAskMin] = useState(false);
  const [photos, setPhotos] = useState<Record<string, string>>({});
  const [bigPhoto, setBigPhoto] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  // The last two weeks of photos from outside.
  const days = useMemo(() => lastNDays(14, t), [t]);
  const refs = data.outings.filter((o) => days.includes(o.date) && o.photo && isPhotoRef(o.photo));
  const refKey = refs.map((o) => o.photo).join('|');
  useEffect(() => {
    let off = false;
    void getPhotos(refs.map((o) => photoKeyFromRef(o.photo!))).then((m) => { if (!off) setPhotos(m); });
    return () => { off = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refKey]);

  const saveRec = (patch: Partial<NonNullable<typeof rec>>) => {
    update((d) => {
      const cur = d.outings.find((o) => o.date === t);
      if (cur) Object.assign(cur, patch);
      else d.outings.push({ date: t, title: pick.title, placeId: pick.placeId, ...patch });
      // Keep a year at most.
      const cutoff = addDays(t, -366);
      d.outings = d.outings.filter((o) => o.date >= cutoff);
    });
  };

  const another = () => {
    hapticTap();
    const next = nextOuting(data, pick.title);
    saveRec({ title: next.title, placeId: next.placeId });
  };

  const go = () => { hapticTap(); onGo(pick.title); };

  const went = (min: number | null) => {
    hapticSuccess();
    setAskMin(false);
    saveRec({ done: true });
    markPlaceVisit(update, pick.placeId);
    if (min) {
      const entry = { id: uid(), date: t, minutes: min, kind: pick.placeId ? 'nature' as const : 'walk' as const, note: pick.title };
      update((d) => { d.outdoor.push(entry); });
    }
    toast(min ? `Outing done, +${min} min outside` : 'Outing done. Nice one.', () => {
      update((d) => {
        const cur = d.outings.find((o) => o.date === t);
        if (cur) cur.done = false;
        if (min) d.outdoor = d.outdoor.filter((o) => !(o.date === t && o.note === pick.title && o.minutes === min));
      });
    });
  };

  const onPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const url = await shrinkPhoto(file);
      const key = `outing-${t}`;
      await savePhoto(key, url);
      setPhotos((m) => ({ ...m, [key]: url }));
      saveRec({ photo: toPhotoRef(key) });
      hapticSuccess();
      toast("Today's photo is saved");
    } catch {
      toast("Couldn't read that photo");
    }
  };

  const todayPhoto = rec?.photo ? photos[photoKeyFromRef(rec.photo)] : undefined;
  const strip = days.slice(0, -1).map((d) => {
    const o = data.outings.find((x) => x.date === d);
    return { date: d, url: o?.photo ? photos[photoKeyFromRef(o.photo)] : undefined, done: Boolean(o?.done) };
  }).slice(-6);

  return (
    <Card style={{ padding: 20 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 12 }}>
        <p className="eyebrow" style={{ margin: 0 }}>Today's small outing</p>
        {done ? <Chip tone="good">Done</Chip> : <Chip tone="neutral">One a day</Chip>}
      </div>

      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={pick.title + String(done)} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={springSoft}
          style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
          <span style={{ width: 44, height: 44, borderRadius: 'var(--r-sm)', flexShrink: 0, background: done ? 'var(--good-soft)' : 'var(--accent-soft)', color: done ? 'var(--good)' : 'var(--accent)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Icon name={done ? 'Check' : pick.icon} size={22} />
          </span>
          <div style={{ minWidth: 0 }}>
            <p style={{ fontSize: 15, fontWeight: 600, lineHeight: 1.3 }}>{pick.title}</p>
            <p style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>
              {done ? 'You went out today. That counts.' : pick.line || 'Small on purpose. Ten minutes is enough.'}
            </p>
          </div>
        </motion.div>
      </AnimatePresence>

      {!done && !askMin && (
        <div style={{ display: 'flex', gap: 8, marginTop: 14, flexWrap: 'wrap' }}>
          <Button onClick={go}><Icon name="Walk" size={15} /> Go now</Button>
          <Button variant="ghost" onClick={() => { hapticTap(); setAskMin(true); }}>I went</Button>
          <Button variant="ghost" onClick={another}>Another idea</Button>
        </div>
      )}
      {!done && askMin && (
        <div style={{ marginTop: 14 }}>
          <p style={{ fontSize: 12, color: 'var(--text-secondary)', marginBottom: 8 }}>About how long were you out?</p>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {[10, 20, 30, 60].map((m) => (
              <button key={m} type="button" className="press" onClick={() => went(m)}
                style={{ padding: '8px 14px', borderRadius: 'var(--r-pill)', background: 'var(--accent-soft)', color: 'var(--accent)', fontSize: 13, fontWeight: 500 }}>
                {m} min
              </button>
            ))}
            <button type="button" className="press" onClick={() => went(null)}
              style={{ padding: '8px 14px', borderRadius: 'var(--r-pill)', background: 'var(--surface-tint)', color: 'var(--text-secondary)', fontSize: 13, fontWeight: 500 }}>
              Already logged
            </button>
          </div>
        </div>
      )}

      {/* A photo a day from outside */}
      <div style={{ height: 1, background: 'var(--line)', margin: '16px 0 14px' }} />
      <input ref={fileRef} type="file" accept="image/*" capture="environment" onChange={(e) => { void onPhoto(e); }} style={{ display: 'none' }} />
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        {todayPhoto ? (
          <button type="button" className="press" onClick={() => setBigPhoto(todayPhoto)} aria-label="Today's photo"
            style={{ width: 56, height: 56, borderRadius: 'var(--r-sm)', overflow: 'hidden', flexShrink: 0, padding: 0 }}>
            <img src={todayPhoto} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
          </button>
        ) : (
          <span style={{ width: 56, height: 56, borderRadius: 'var(--r-sm)', flexShrink: 0, border: '1.5px dashed var(--line-strong)', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="Camera" size={20} />
          </span>
        )}
        <div style={{ flex: 1, minWidth: 0 }}>
          <p style={{ fontSize: 14, fontWeight: 500 }}>{todayPhoto ? "Today's photo from outside" : 'A photo from outside'}</p>
          <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>{todayPhoto ? 'Tap to see it big.' : 'One a day, of anything you see out there.'}</p>
        </div>
        <Button variant="ghost" onClick={() => { hapticTap(); fileRef.current?.click(); }}>
          <Icon name="Camera" size={15} /> {todayPhoto ? 'Retake' : 'Take'}
        </Button>
      </div>
      {strip.some((s) => s.url || s.done) && (
        <div style={{ display: 'flex', gap: 6, marginTop: 12 }}>
          {strip.map((s) => (
            <div key={s.date} style={{ flex: 1, textAlign: 'center' }}>
              <button type="button" className="press" disabled={!s.url} onClick={() => s.url && setBigPhoto(s.url)} aria-label={`Photo from ${s.date}`}
                style={{ width: '100%', aspectRatio: '1', borderRadius: 'var(--r-sm)', overflow: 'hidden', padding: 0, background: s.done ? 'var(--good-soft)' : 'var(--surface-tint)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--good)' }}>
                {s.url ? <img src={s.url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} /> : s.done ? <Icon name="Check" size={14} /> : null}
              </button>
              <p style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 3 }}>{weekdayShort(s.date)[0]}</p>
            </div>
          ))}
        </div>
      )}

      <Sheet open={bigPhoto !== null} onClose={() => setBigPhoto(null)} title="From outside">
        {bigPhoto && <img src={bigPhoto} alt="" style={{ width: '100%', borderRadius: 'var(--r-md)', display: 'block' }} />}
      </Sheet>
    </Card>
  );
}

/** The on/off for the daily outing, with a line on what it does. */
export function OutingSetting() {
  const { data, update } = useStore();
  const on = Boolean(data.settings.dailyOutingGoal);
  return (
    <Card style={{ padding: 20 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16 }}>
        <div>
          <p style={{ fontSize: 15, fontWeight: 500 }}>One small outing a day</p>
          <p style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 4, lineHeight: 1.5, maxWidth: 380 }}>
            Each day, one short trip out: a place you saved, or something that works anywhere. It comes with a photo a day from outside. Up to you.
          </p>
        </div>
        <Toggle checked={on} onChange={(v) => { hapticTap(); update((d) => { d.settings.dailyOutingGoal = v; }); }} label="One small outing a day" />
      </div>
    </Card>
  );
}

// ==================== Someone you miss ====================

const SNOOZE_KEY = 'lr-people-snooze';
const readSnoozed = (): string[] => {
  try {
    const raw = JSON.parse(localStorage.getItem(SNOOZE_KEY) ?? 'null') as { date: string; ids: string[] } | null;
    return raw && raw.date === todayISO() ? raw.ids : [];
  } catch { return []; }
};

export function PeopleNudge() {
  const { data, update } = useStore();
  const toast = useToast();
  const [snoozed, setSnoozed] = useState<string[]>(readSnoozed);
  const due = personToMiss(data, snoozed);
  if (!due) return null;
  const { person, days, seen } = due;
  const words = nudgeWords(person, days, seen);

  const notToday = () => {
    hapticTap();
    const ids = [...snoozed, person.id];
    setSnoozed(ids);
    try { localStorage.setItem(SNOOZE_KEY, JSON.stringify({ date: todayISO(), ids })); } catch { /* fine */ }
  };

  const reached = () => {
    hapticSuccess();
    update((d) => { const p = d.people.find((x) => x.id === person.id); if (p) p.lastContact = todayISO(); });
    toast(`Good. ${person.name} will be glad you did.`);
  };

  const metUp = () => {
    hapticSuccess();
    update((d) => { const p = d.people.find((x) => x.id === person.id); if (p) { p.lastMet = todayISO(); p.lastContact = todayISO(); } });
    toast('The best kind of catching up.');
  };

  const planMeet = () => {
    hapticSuccess();
    const date = nextSaturday();
    update((d) => { d.tasks.push({ id: uid(), title: `Meet up with ${person.name}`, date, done: false, area: 'personal' }); });
    toast(`Added to your plans for ${date === todayISO() ? 'today' : 'Saturday'}`);
  };

  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={springSoft}>
      <Card style={{ padding: 18 }}>
        <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
          <span style={{ width: 42, height: 42, borderRadius: 'var(--r-sm)', flexShrink: 0, background: 'var(--sand-soft)', color: 'var(--sand)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 600, fontSize: 15 }}>
            {person.name.slice(0, 1).toUpperCase()}
          </span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <p className="eyebrow" style={{ margin: 0 }}>Someone you miss</p>
            <p style={{ fontSize: 15, fontWeight: 600, marginTop: 2 }}>{person.name}</p>
            <p style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 1 }}>
              {words.line} {words.ask}
            </p>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8, marginTop: 14, flexWrap: 'wrap' }}>
          {person.contact === 'meet' ? (
            <>
              <Button onClick={planMeet}><Icon name="CalendarCheck" size={15} /> Plan a meetup</Button>
              <Button variant="ghost" onClick={metUp}>We met up</Button>
            </>
          ) : (
            <Button onClick={reached}>
              <Icon name={person.contact === 'call' ? 'Phone' : 'Message'} size={15} /> {person.contact === 'call' ? 'I called' : 'I sent one'}
            </Button>
          )}
          <Button variant="ghost" onClick={notToday}>Not today</Button>
        </div>
      </Card>
    </motion.div>
  );
}
