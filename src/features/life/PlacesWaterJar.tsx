import { AnimatePresence, motion } from 'framer-motion';
import { useState } from 'react';
import { useStore } from '../../lib/store';
import { useToast } from '../../ui/Toast';
import { todayISO, parseHHMM } from '../../lib/date';
import { uid } from '../../lib/format';
import { Button, Card, Chip, Icon, Ring } from '../../ui/bits';
import { springBouncy, springSoft } from '../../ui/motion';
import { Field, Sheet, TextInput } from '../../ui/Sheet';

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
        <Ring celebrate="water" value={goal ? today / goal : 0} size={92} stroke={9} color={today >= goal ? 'var(--good)' : 'var(--accent)'}>
          <div style={{ textAlign: 'center' }}>
            <p className="num" style={{ fontSize: 20, fontWeight: 500 }}>{today}/{goal}</p>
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
      <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 12 }}>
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
          <p style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>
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

      {todayNote && <p style={{ fontSize: 14, color: 'var(--text)', marginTop: 10, fontStyle: 'italic' }}>“{todayNote.text}”</p>}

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
