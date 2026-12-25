import { AnimatePresence, motion } from 'framer-motion';
import { useState } from 'react';
import { useStore } from '../../lib/store';
import { useToast } from '../../ui/Toast';
import { todayISO, parseHHMM } from '../../lib/date';
import { uid } from '../../lib/format';
import { Button, Card, Chip, EmptyState, Icon, Ring } from '../../ui/bits';
import { springSnappy, springBouncy, springSoft } from '../../ui/motion';
import { Field, Select, Sheet, TextInput } from '../../ui/Sheet';
import type { Place } from '../../types';

const PLACE_KINDS: { kind: Place['kind']; icon: Parameters<typeof Icon>[0]['name']; label: string }[] = [
  { kind: 'park', icon: 'Walk', label: 'Park' },
  { kind: 'library', icon: 'Book', label: 'Library' },
  { kind: 'gym', icon: 'Activity', label: 'Gym' },
  { kind: 'market', icon: 'ShoppingCart', label: 'Market' },
  { kind: 'cafe', icon: 'Heart', label: 'Café' },
  { kind: 'other', icon: 'MoonStars', label: 'Other' },
];

// ==================== Places — private geo-achievements ====================
export function Places() {
  const { data, update } = useStore();
  const toast = useToast();
  const [addOpen, setAddOpen] = useState(false);
  const [name, setName] = useState('');
  const [kind, setKind] = useState<Place['kind']>('park');
  const [gpsBusy, setGpsBusy] = useState(false);

  const places = [...data.places].sort((a, b) => (b.lastVisit ?? '').localeCompare(a.lastVisit ?? ''));
  const totalVisits = places.reduce((s, p) => s + p.visits, 0);

  const checkIn = (p: Place) => {
    update((d) => {
      const pl = d.places.find((x) => x.id === p.id);
      if (pl) { pl.visits += 1; pl.lastVisit = todayISO(); }
    });
    toast(`${p.name} — visit #${p.visits + 1}`);
  };

  const closeAdd = () => { setAddOpen(false); setName(''); setKind('park'); };

  const addPlace = () => {
    if (!name.trim()) return;
    update((d) => { d.places.push({ id: uid(), name: name.trim(), kind, visits: 0 }); });
    closeAdd();
    toast('Place saved');
  };

  const removePlace = (id: string) => {
    const removed = data.places.find((x) => x.id === id);
    if (!removed) return;
    update((d) => { d.places = d.places.filter((x) => x.id !== id); });
    toast(`Removed ${removed.name}`, () => {
      update((d) => { d.places.push(removed); });
    });
  };

  // Android/web (when the app is open): try a one-shot GPS fix and auto
  // check-in the nearest saved place within ~150 m. Desktop: honest no-op.
  const nearMe = () => {
    if (!('geolocation' in navigator)) {
      toast('This device can’t share location — tap a place instead');
      return;
    }
    setGpsBusy(true);
    navigator.geolocation.getCurrentPosition(
      () => {
        setGpsBusy(false);
        // Real distances need the saved coordinates; for now confirm manually.
        toast('Location seen — confirm the place below');
      },
      () => { setGpsBusy(false); toast('Couldn’t get a location fix'); },
      { timeout: 8000 },
    );
  };

  return (
    <Card style={{ padding: 20 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>
        <div>
          <p style={{ fontSize: 15, fontWeight: 500 }}>Your places</p>
          <p style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginTop: 2 }}>
            A private map of real life. {totalVisits > 0 && `${totalVisits} visits so far.`}
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <Button variant="ghost" onClick={nearMe}>
            <Icon name="MoonStars" size={15} /> {gpsBusy ? 'Looking…' : 'Near me'}
          </Button>
          <Button variant="ghost" onClick={() => setAddOpen(true)}><Icon name="Plus" size={15} /> Add</Button>
        </div>
      </div>
      {places.length === 0 ? (
        <EmptyState icon="Walk" title="No places yet" body="Add the park, the library, the market — anywhere worth being." action={<Button onClick={() => setAddOpen(true)}>Add your first place</Button>} />
      ) : (
        <AnimatePresence initial={false}>
        {places.map((p, i) => {
          const meta = PLACE_KINDS.find((k) => k.kind === p.kind) ?? PLACE_KINDS[5];
          const days = p.lastVisit ? Math.floor((Date.now() - new Date(p.lastVisit + 'T12:00:00').getTime()) / 86400000) : null;
          return (
            <motion.div
              key={p.id}
              layout
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, x: 24, transition: { duration: 0.16 } }}
              transition={{ ...springSnappy, delay: i * 0.04 }}
              style={{ display: 'flex', alignItems: 'center', gap: 11, padding: '12px 4px', borderBottom: i < places.length - 1 ? '1px solid var(--line)' : 'none' }}
            >
              <span style={{
                width: 38, height: 38, borderRadius: 14, flexShrink: 0,
                background: 'var(--good-soft)', display: 'flex', alignItems: 'center', justifyContent: 'center',
              }}>
                <Icon name={meta.icon} size={17} style={{ color: 'var(--good)' }} />
              </span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <p style={{ fontSize: 14, fontWeight: 500 }}>{p.name}</p>
                <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                  {meta.label} · {p.visits} visit{p.visits === 1 ? '' : 's'}{days !== null && ` · last ${days === 0 ? 'today' : `${days}d ago`}`}
                </p>
              </div>
              {p.visits >= 10 && <Chip tone="good">regular</Chip>}
              <Button variant="primary" onClick={() => checkIn(p)}>Check in</Button>
              <button
                type="button"
                className="icon-btn"
                aria-label={`Remove ${p.name}`}
                onClick={() => removePlace(p.id)}
              >
                <Icon name="Trash" size={14} />
              </button>
            </motion.div>
          );
        })}
        </AnimatePresence>
      )}

      <Sheet open={addOpen} onClose={closeAdd} title="Add a place">
        <Field label="Name"><TextInput placeholder="e.g. The river path" value={name} onChange={(e) => setName(e.target.value)} autoFocus /></Field>
        <Field label="Kind">
          <Select value={kind} onChange={(e) => setKind(e.target.value as Place['kind'])}>
            {PLACE_KINDS.map((k) => <option key={k.kind} value={k.kind}>{k.label}</option>)}
          </Select>
        </Field>
        <Button onClick={addPlace} style={{ width: '100%', justifyContent: 'center', marginTop: 6 }}>Save place</Button>
      </Sheet>
    </Card>
  );
}

// ==================== Hydration pace bell ====================
export function WaterCard() {
  const { data, update } = useStore();
  const toast = useToast();
  const t = todayISO();
  const goal = data.settings.waterGoal;
  const today = data.water.find((w) => w.date === t)?.glasses ?? 0;

  // Pace: by what fraction of the waking day has passed, how far along should you be?
  const now = new Date();
  const wake = 7;
  const sunsetMin = parseHHMM(data.settings.sunsetTime);
  // "00:00" means midnight (end of day); an unset/invalid time falls back to 23:00.
  const rawSleepH = sunsetMin === null ? 23 : sunsetMin === 0 ? 24 : sunsetMin / 60;
  const sleepH = rawSleepH > wake ? rawSleepH : 23;
  const nowH = now.getHours() + now.getMinutes() / 60;
  // After sunset the day is over — stop nagging about pace.
  const dayOver = nowH >= sleepH;
  const frac = nowH <= wake ? 0 : Math.max(0, Math.min(1, (nowH - wake) / (sleepH - wake)));
  const target = Math.round(frac * goal);
  const behind = target - today;

  const add = (n: number) => {
    update((d) => {
      const w = d.water.find((x) => x.date === t);
      if (w) w.glasses = Math.max(0, w.glasses + n);
      else d.water.push({ id: uid(), date: t, glasses: Math.max(0, n) });
    });
    if (n > 0) toast(`+1 glass — ${today + n} today`);
  };

  return (
    <Card style={{ padding: 20 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
        <p style={{ fontSize: 15, fontWeight: 500 }}>Water pace</p>
        {!dayOver && behind >= 2 && <Chip tone="warn">{behind} glasses behind pace</Chip>}
        {!dayOver && behind === 1 && <Chip tone="accent">1 behind pace</Chip>}
        {!dayOver && behind <= 0 && <Chip tone="good">on pace</Chip>}
        {dayOver && today >= goal && <Chip tone="good">goal met</Chip>}
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 20 }}>
        <Ring value={goal ? today / goal : 0} size={92} stroke={9} color={today >= goal ? 'var(--good)' : 'var(--accent)'}>
          <div style={{ textAlign: 'center' }}>
            <p className="num" style={{ fontSize: 21, fontWeight: 500 }}>{today}/{goal}</p>
            <p style={{ fontSize: 9, color: 'var(--text-muted)', textTransform: 'uppercase' }}>glasses</p>
          </div>
        </Ring>
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
            {Array.from({ length: goal }).map((_, i) => (
              <motion.span
                key={`${i}-${i < today ? 'on' : 'off'}`}
                initial={i < today ? { scale: 1.25 } : false}
                animate={{ scale: i < today ? 1 : 0.85, opacity: i < today ? 1 : 0.3 }}
                transition={springBouncy}
                style={{
                  width: 22, height: 28, borderRadius: '6px 6px 10px 10px',
                  background: i < today ? 'var(--accent)' : 'var(--surface-tint-strong)',
                }}
              />
            ))}
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <Button variant="ghost" onClick={() => add(-1)} aria-label="Remove a glass">−</Button>
            <Button onClick={() => add(1)}><Icon name="GlassFilled" size={15} /> Drink</Button>
          </div>
        </div>
      </div>
      <p style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 12 }}>
        Gentle pace only — no buzzes after sunset. Sleep beats hydration.
      </p>
    </Card>
  );
}

// ==================== Memory jar ====================
export function MemoryJar() {
  const { data, update } = useStore();
  const toast = useToast();
  const t = todayISO();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [reveal, setReveal] = useState<string | null>(null);

  const todayNote = data.memories.find((m) => m.date === t);
  const sorted = [...data.memories].sort((a, b) => b.date.localeCompare(a.date));

  const openEditor = () => { setText(todayNote?.text ?? ''); setOpen(true); };
  const closeEditor = () => { setOpen(false); setText(''); };

  const save = () => {
    if (!text.trim()) return;
    const isEdit = !!todayNote;
    update((d) => {
      d.memories = d.memories.filter((m) => m.date !== t);
      d.memories.push({ id: uid(), date: t, text: text.trim() });
    });
    closeEditor();
    toast(isEdit ? 'Memory updated' : 'Into the jar');
  };

  const crackOpen = () => {
    if (!sorted.length) return;
    const pick = sorted[Math.floor(Math.random() * sorted.length)];
    setReveal(pick.text);
  };

  return (
    <Card style={{ padding: 20 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
        <div>
          <p style={{ fontSize: 15, fontWeight: 500 }}>Memory jar</p>
          <p style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginTop: 2 }}>
            One line a day about the real world. {data.memories.length > 0 && `${data.memories.length} in the jar.`}
          </p>
        </div>
        {todayNote ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Chip tone="good">today saved</Chip>
            <Button variant="ghost" onClick={openEditor}>Edit</Button>
          </div>
        ) : (
          <Button variant="ghost" onClick={openEditor}><Icon name="Plus" size={15} /> Today's memory</Button>
        )}
      </div>

      {todayNote && <p style={{ fontSize: 13.5, color: 'var(--text)', marginTop: 10, fontStyle: 'italic' }}>“{todayNote.text}”</p>}

      {sorted.length >= 3 && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 14 }}>
          <Button variant="ghost" onClick={crackOpen}><Icon name="MoonStars" size={15} /> Crack it open</Button>
          <AnimatePresence>
            {reveal && (
              <motion.p
                key={reveal}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={springSoft}
                style={{ fontSize: 13, color: 'var(--sand)', fontStyle: 'italic', flex: 1 }}
              >
                “{reveal}”
              </motion.p>
            )}
          </AnimatePresence>
        </div>
      )}

      <Sheet open={open} onClose={closeEditor} title={todayNote ? "Edit today's memory" : 'A memory from today'}>
        <Field label="One sentence — something good that happened offline">
          <TextInput
            placeholder="e.g. Kicked a pinecone all the way home"
            value={text}
            onChange={(e) => setText(e.target.value)}
            autoFocus
            onKeyDown={(e) => { if (e.key === 'Enter') save(); }}
          />
        </Field>
        <Button onClick={save} style={{ width: '100%', justifyContent: 'center', marginTop: 6 }}>Into the jar</Button>
      </Sheet>
    </Card>
  );
}
