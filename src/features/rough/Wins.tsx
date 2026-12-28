import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useStore } from '../../lib/store';
import { todayISO } from '../../lib/date';
import { DatePicker } from '../../ui/DatePicker';
import { uid } from '../../lib/format';
import { hapticSuccess, hapticTap } from '../../lib/native';
import { Button, Card, Icon } from '../../ui/bits';
import { Field, Sheet, TextInput } from '../../ui/Sheet';
import { springSoft } from '../../ui/motion';
import { useToast } from '../../ui/Toast';
import type { Win } from '../../types';
import { spottedWins, whenAgo } from './roughLogic';
import './rough.css';

// ---------- Big wins (Life → Looking back) ----------
// Things you did that you can be proud of. Tap one to change or remove it.
// A few the app spotted wait underneath, to keep with one tap or wave off.
export function WinsJournal() {
  const { data, update } = useStore();
  const toast = useToast();
  const t = todayISO();
  const [editing, setEditing] = useState<Win | 'new' | null>(null);
  const [text, setText] = useState('');
  const [when, setWhen] = useState(t);
  const [all, setAll] = useState(false);

  const wins = [...data.wins].sort((a, b) => b.date.localeCompare(a.date));
  const shown = all ? wins : wins.slice(0, 5);
  const spotted = spottedWins(data, t).slice(0, 3);

  const openNew = () => { hapticTap(); setText(''); setWhen(t); setEditing('new'); };
  const openEdit = (w: Win) => { hapticTap(); setText(w.text); setWhen(w.date); setEditing(w); };
  const close = () => setEditing(null);

  const save = () => {
    const v = text.trim().slice(0, 160);
    if (!v) return;
    const date = when && when <= t ? when : t;
    hapticSuccess();
    if (editing === 'new') {
      update((d) => { d.wins.push({ id: uid(), date, text: v }); });
      toast('Kept. It will be there on a hard day.');
    } else if (editing) {
      const id = editing.id;
      update((d) => { const w = d.wins.find((x) => x.id === id); if (w) { w.text = v; w.date = date; } });
    }
    close();
  };

  const remove = () => {
    if (!editing || editing === 'new') return;
    const gone = editing;
    update((d) => { d.wins = d.wins.filter((x) => x.id !== gone.id); });
    close();
    toast('Removed', () => update((d) => { d.wins.push(gone); }));
  };

  const keep = (s: (typeof spotted)[number]) => {
    hapticSuccess();
    const w: Win = { id: uid(), date: s.date, text: s.text, from: s.from };
    update((d) => { d.wins.push(w); });
    toast('Kept', () => update((d) => { d.wins = d.wins.filter((x) => x.id !== w.id); }));
  };

  const skip = (key: string) => {
    hapticTap();
    update((d) => { d.settings.winSkips = [...(d.settings.winSkips ?? []), key].slice(-200); });
  };

  return (
    <Card style={{ padding: 20 }}>
      <div id="big-wins" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, scrollMarginTop: 80 }}>
        <div style={{ minWidth: 0 }}>
          <p style={{ fontSize: 15, fontWeight: 500 }}>Big wins</p>
          <p style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>
            Things you did that you can be proud of. They come back to you on rough days.
          </p>
        </div>
        <Button variant="ghost" onClick={openNew}><Icon name="Plus" size={15} /> Add a win</Button>
      </div>

      {shown.length > 0 && (
        <div className="lr-wins-list">
          <AnimatePresence initial={false}>
            {shown.map((w) => (
              <motion.button
                key={w.id}
                type="button"
                layout
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, height: 0 }}
                transition={springSoft}
                className="press lr-wins-row"
                onClick={() => openEdit(w)}
              >
                <Icon name="Trophy" size={15} style={{ color: 'var(--sand)', flexShrink: 0, marginTop: 1 }} />
                <span className="lr-wins-text">{w.text}</span>
                <small>{whenAgo(w.date, t)}</small>
              </motion.button>
            ))}
          </AnimatePresence>
          {wins.length > 5 && (
            <button type="button" className="lr-wins-more" onClick={() => { hapticTap(); setAll((v) => !v); }}>
              {all ? 'Show fewer' : `Show all ${wins.length}`}
            </button>
          )}
        </div>
      )}

      {spotted.length > 0 && (
        <div className="lr-wins-spotted">
          <p className="lr-wins-spotted-head">Spotted in what you logged. Keep any?</p>
          {spotted.map((s) => (
            <div key={s.key} className="lr-wins-spot">
              <span className="lr-wins-text">{s.text}<small> · {whenAgo(s.date, t)}</small></span>
              <button type="button" className="press lr-wins-keep" onClick={() => keep(s)}>Keep</button>
              <button type="button" className="press lr-wins-no" onClick={() => skip(s.key)} aria-label={`Not this one: ${s.text}`}>Not this</button>
            </div>
          ))}
        </div>
      )}

      {!shown.length && !spotted.length && (
        <p style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 12 }}>
          Big or small: the first time you went somewhere alone, a hard talk you had, a whole day without games.
        </p>
      )}

      <Sheet open={editing !== null} onClose={close} title={editing === 'new' ? 'A win to keep' : 'Your win'}>
        <Field label="What did you do?">
          <TextInput
            placeholder="e.g. Walked to the lake and back"
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={160}
            autoFocus
            onKeyDown={(e) => { if (e.key === 'Enter') save(); }}
          />
        </Field>
        <Field label="When">
          <DatePicker value={when} onChange={(v) => setWhen(v || t)} allowClear={false} />
        </Field>
        <Button onClick={save} disabled={!text.trim()} style={{ width: '100%', justifyContent: 'center', marginTop: 6 }}>
          {editing === 'new' ? 'Keep it' : 'Save'}
        </Button>
        {editing && editing !== 'new' && (
          <Button variant="danger" onClick={remove} style={{ width: '100%', justifyContent: 'center', marginTop: 8 }}>Remove this win</Button>
        )}
      </Sheet>
    </Card>
  );
}
