// Adding food: find it (your foods first, then the basics), scan its barcode, or type
// the label in once. Then pick how much with a slider, in grams or ml.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from '../../lib/store';
import { useToast } from '../../ui/Toast';
import { todayISO } from '../../lib/date';
import { uid } from '../../lib/format';
import { hapticSuccess, hapticTick } from '../../lib/native';
import { Button, Chip, Icon, Segmented } from '../../ui/bits';
import { Field, NumberInput, Sheet, TextInput } from '../../ui/Sheet';
import type { FoodEntry, FoodItem, FoodSlot, Per100 } from '../../types';
import { makeDetector } from '../life/ScanBook';
import '../life/books.css';
import './food.css';
import { SLOTS, SLOT_LABEL, findFood, forGrams, likelyNow, mealTotals, searchFoods, slotForTime } from './foodLogic';
import { lookupBarcode } from './offLookup';

type Step =
  | { kind: 'find' }
  | { kind: 'scan' }
  | { kind: 'new'; barcode?: string; note?: string }
  | { kind: 'amount'; food: FoodItem; grams: number; editId?: string; note?: string };

const nowHHMM = () => {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

/** A food made up from an entry whose food was removed, so it can still be edited. */
const fromEntry = (e: FoodEntry): FoodItem => {
  const g = e.grams || 100;
  return {
    id: e.foodId ?? `entry:${e.id}`, name: e.name, unit: 'g', source: 'own',
    per100: { kcal: (e.kcal * 100) / g, protein: (e.protein * 100) / g, carbs: (e.carbs * 100) / g, fat: (e.fat * 100) / g },
  };
};

export function AddFoodSheet({ open, onClose, start, slot: startSlot, edit, preset }: {
  open: boolean; onClose: () => void; start?: 'find' | 'scan'; slot?: FoodSlot; edit?: FoodEntry | null;
  /** Open straight on "How much?" for this food (from a "Likely right now" suggestion). */
  preset?: { food: FoodItem; grams: number };
}) {
  const { data, update } = useStore();
  const toast = useToast();
  const [step, setStep] = useState<Step>({ kind: 'find' });
  const [slot, setSlot] = useState<FoodSlot>(startSlot ?? slotForTime());
  const [q, setQ] = useState('');

  useEffect(() => {
    if (!open) return;
    setQ('');
    if (edit) {
      setSlot(edit.slot);
      setStep({ kind: 'amount', food: findFood(data, edit.foodId) ?? fromEntry(edit), grams: edit.grams, editId: edit.id });
    } else if (preset) {
      setSlot(startSlot ?? slotForTime());
      setStep({ kind: 'amount', food: preset.food, grams: preset.grams });
    } else {
      setSlot(startSlot ?? slotForTime());
      setStep({ kind: start === 'scan' ? 'scan' : 'find' });
    }
    // Only when the sheet opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const results = useMemo(() => searchFoods(data, q), [data, q]);
  const likely = useMemo(() => (q ? [] : likelyNow(data, slot)), [data, slot, q]);

  const logOne = (food: FoodItem, grams: number, editId?: string) => {
    const a = forGrams(food.per100, grams);
    const base: FoodEntry = {
      id: editId ?? uid(), date: todayISO(), at: nowHHMM(), slot,
      foodId: food.id.startsWith('entry:') ? undefined : food.id,
      name: food.brand ? `${food.name} (${food.brand})` : food.name,
      grams, ...a,
    };
    if (editId) {
      update((d) => {
        const e = d.foodLog.find((x) => x.id === editId);
        if (e) Object.assign(e, { ...base, date: e.date, at: e.at });
      });
      toast('Updated');
    } else {
      update((d) => { d.foodLog.push(base); });
      toast(`Added ${base.name}, ${a.kcal} kcal`, () => update((d) => { d.foodLog = d.foodLog.filter((x) => x.id !== base.id); }));
    }
    hapticSuccess();
    onClose();
  };

  const logMeal = (meal: FoodItem) => {
    const ids: string[] = [];
    update((d) => {
      for (const p of meal.parts ?? []) {
        const f = findFood(d, p.foodId);
        if (!f) continue;
        const id = uid(); ids.push(id);
        d.foodLog.push({ id, date: todayISO(), at: nowHHMM(), slot, foodId: f.id, name: f.brand ? `${f.name} (${f.brand})` : f.name, grams: p.grams, ...forGrams(f.per100, p.grams) });
      }
    });
    hapticSuccess();
    toast(`Added ${meal.name}`, () => update((d) => { d.foodLog = d.foodLog.filter((x) => !ids.includes(x.id)); }));
    onClose();
  };

  const pick = (f: FoodItem, grams?: number) => {
    if (f.parts?.length) { logMeal(f); return; }
    hapticTick();
    setStep({ kind: 'amount', food: f, grams: grams ?? f.serving ?? 100 });
  };

  const onCode = async (code: string) => {
    const own = data.foods.find((f) => f.barcode === code);
    if (own) { pick(own); return; }
    if (data.settings.food?.lookup === false) {
      setStep({ kind: 'new', barcode: code, note: 'Barcode saved. Type the numbers from the label once, and next time it fills in.' });
      return;
    }
    setStep({ kind: 'new', barcode: code, note: 'Looking it up…' });
    const r = await lookupBarcode(code);
    if ('found' in r) {
      const food: FoodItem = { ...r.found, id: uid() };
      update((d) => { d.foods.push(food); });
      setStep({ kind: 'amount', food, grams: food.serving ?? 100, note: 'From Open Food Facts. Worth a quick look against the label.' });
    } else {
      setStep({
        kind: 'new', barcode: code,
        note: 'offline' in r ? 'Couldn’t reach Open Food Facts. Type the numbers from the label, and next time it fills in.' : 'Open Food Facts doesn’t know this one yet. Type the numbers from the label once.',
      });
    }
  };

  const title = step.kind === 'scan' ? 'Scan a barcode' : step.kind === 'new' ? 'New food' : step.kind === 'amount' ? (step.editId ? 'Change amount' : 'How much?') : 'Add food';

  return (
    <Sheet open={open} onClose={onClose} title={title}>
      {step.kind === 'find' && (
        <div>
          <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
            <TextInput value={q} placeholder="Search your foods" onChange={(e) => setQ(e.target.value)} aria-label="Search your foods" />
            <Button variant="ghost" onClick={() => setStep({ kind: 'scan' })} style={{ flexShrink: 0 }}><Icon name="Barcode" size={16} /> Scan</Button>
          </div>
          <div style={{ marginBottom: 12 }}>
            <Segmented value={slot} onChange={setSlot} options={SLOTS.map((s) => ({ value: s, label: SLOT_LABEL[s] }))} />
          </div>
          {likely.length > 0 && (
            <div style={{ marginBottom: 12 }}>
              <p className="eyebrow" style={{ marginBottom: 6 }}>Likely right now</p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {likely.map(({ food, grams }) => (
                  <button key={food.id} type="button" className="press lr-food-chip" onClick={() => pick(food, grams)}>
                    {food.name} <span>{grams} {food.unit}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
          <div className="lr-food-results">
            {results.map((f) => {
              const meal = f.parts?.length ? mealTotals(data, f) : null;
              return (
                <button key={f.id} type="button" className="press lr-food-row" onClick={() => pick(f)}>
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span className="lr-food-name">{f.name}{f.brand ? <small> · {f.brand}</small> : null}</span>
                    <span className="lr-food-sub">
                      {meal ? `Saved meal · ${meal.per.kcal} kcal · ${Math.round(meal.per.protein)} g protein` : `${Math.round(f.per100.kcal)} kcal · ${f.per100.protein} g protein per 100 ${f.unit}`}
                    </span>
                  </span>
                  {meal ? <Chip tone="accent">Add all</Chip> : f.source === 'basic' ? null : <Chip>{f.source === 'off' ? 'Scanned' : 'Yours'}</Chip>}
                </button>
              );
            })}
            {results.length === 0 && (
              <p style={{ fontSize: 13, color: 'var(--text-muted)', padding: '10px 2px' }}>Nothing called that yet.</p>
            )}
          </div>
          <div style={{ marginTop: 12 }}>
            <Button variant="ghost" onClick={() => setStep({ kind: 'new' })}><Icon name="Plus" size={15} /> New food from a label</Button>
          </div>
        </div>
      )}

      {step.kind === 'scan' && <ScanFood onCode={(c) => { void onCode(c); }} onBack={() => setStep({ kind: 'find' })} />}

      {step.kind === 'new' && (
        <NewFood
          barcode={step.barcode}
          note={step.note}
          startName={q}
          onCancel={() => setStep({ kind: 'find' })}
          onSave={(food) => {
            update((d) => { d.foods.push(food); });
            setStep({ kind: 'amount', food, grams: food.serving ?? 100 });
          }}
        />
      )}

      {step.kind === 'amount' && (
        <Amount
          food={step.food}
          grams={step.grams}
          note={step.note}
          slot={slot}
          onSlot={setSlot}
          editing={!!step.editId}
          onGrams={(g) => setStep({ ...step, grams: g })}
          onAdd={() => logOne(step.food, step.grams, step.editId)}
          onDelete={step.editId ? () => {
            const id = step.editId!;
            const prev = data.foodLog.find((x) => x.id === id);
            update((d) => { d.foodLog = d.foodLog.filter((x) => x.id !== id); });
            if (prev) toast('Removed', () => update((d) => { d.foodLog.push(prev); }));
            onClose();
          } : undefined}
        />
      )}
    </Sheet>
  );
}

// ---------- How much ----------
function Amount({ food, grams, note, slot, onSlot, editing, onGrams, onAdd, onDelete }: {
  food: FoodItem; grams: number; note?: string; slot: FoodSlot; onSlot: (s: FoodSlot) => void; editing: boolean;
  onGrams: (g: number) => void; onAdd: () => void; onDelete?: () => void;
}) {
  const max = Math.max(500, (food.serving ?? 0) * 4, Math.ceil((grams * 1.5) / 50) * 50);
  const step = max > 1000 ? 10 : 5;
  const a = forGrams(food.per100, grams);
  const presets = [...new Set([food.serving, 100, food.serving ? food.serving * 2 : 200].filter((x): x is number => !!x))];
  return (
    <div>
      <p style={{ fontSize: 16, fontWeight: 600 }}>{food.name}</p>
      {food.brand && <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>{food.brand}</p>}
      {note && <p className="lr-food-note">{note}</p>}
      <div className="lr-food-amount">
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 6 }}>
          <NumberInput
            aria-label={`Amount in ${food.unit}`}
            value={grams || ''}
            onChange={(e) => onGrams(Math.max(0, Math.round(parseFloat(e.target.value) || 0)))}
            style={{ width: 96, fontSize: 22, fontWeight: 600, padding: '6px 10px' }}
          />
          <span style={{ fontSize: 15, color: 'var(--text-secondary)' }}>{food.unit}</span>
        </div>
        <input
          type="range" min={0} max={max} step={step} value={Math.min(grams, max)}
          onChange={(e) => { hapticTick(); onGrams(parseInt(e.target.value, 10)); }}
          className="lr-food-slider" aria-label="Amount slider"
        />
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {presets.map((p) => (
            <button key={p} type="button" className="press lr-food-chip" onClick={() => onGrams(p)}>
              {p === food.serving ? `1 portion (${p} ${food.unit})` : `${p} ${food.unit}`}
            </button>
          ))}
        </div>
      </div>
      <Macros a={a} />
      <div style={{ margin: '14px 0' }}>
        <Segmented value={slot} onChange={onSlot} options={SLOTS.map((s) => ({ value: s, label: SLOT_LABEL[s] }))} />
      </div>
      <div style={{ display: 'flex', gap: 8, justifyContent: 'space-between' }}>
        {onDelete ? <Button variant="danger" onClick={onDelete}>Remove</Button> : <span />}
        <Button onClick={onAdd} disabled={!grams}>{editing ? 'Save' : 'Add'}</Button>
      </div>
    </div>
  );
}

export function Macros({ a }: { a: Per100 }) {
  return (
    <div className="lr-food-macros">
      <span><b className="num">{a.kcal}</b>kcal</span>
      <span><b className="num">{Math.round(a.protein)}</b>protein</span>
      <span><b className="num">{Math.round(a.carbs)}</b>carbs</span>
      <span><b className="num">{Math.round(a.fat)}</b>fat</span>
    </div>
  );
}

// ---------- A new food from its label ----------
function NewFood({ barcode, note, startName, onCancel, onSave }: {
  barcode?: string; note?: string; startName: string; onCancel: () => void; onSave: (f: FoodItem) => void;
}) {
  const [name, setName] = useState(startName);
  const [brand, setBrand] = useState('');
  const [unit, setUnit] = useState<'g' | 'ml'>('g');
  const [kcal, setKcal] = useState('');
  const [protein, setProtein] = useState('');
  const [carbs, setCarbs] = useState('');
  const [fat, setFat] = useState('');
  const [serving, setServing] = useState('');
  const n = (s: string) => Math.max(0, parseFloat(s.replace(',', '.')) || 0);
  const ok = name.trim() && kcal.trim();
  return (
    <div>
      {note && <p className="lr-food-note" style={{ marginTop: 0 }}>{note}</p>}
      <Field label="Name"><TextInput value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Skyr natural" /></Field>
      <Field label="Brand (optional)"><TextInput value={brand} onChange={(e) => setBrand(e.target.value)} /></Field>
      <div style={{ marginBottom: 12 }}>
        <Segmented value={unit} onChange={setUnit} options={[{ value: 'g', label: 'Per 100 g' }, { value: 'ml', label: 'Per 100 ml' }]} />
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0 10px' }}>
        <Field label="Calories (kcal)"><NumberInput value={kcal} onChange={(e) => setKcal(e.target.value)} /></Field>
        <Field label="Protein (g)"><NumberInput value={protein} onChange={(e) => setProtein(e.target.value)} /></Field>
        <Field label="Carbs (g)"><NumberInput value={carbs} onChange={(e) => setCarbs(e.target.value)} /></Field>
        <Field label="Fat (g)"><NumberInput value={fat} onChange={(e) => setFat(e.target.value)} /></Field>
      </div>
      <Field label={`One portion in ${unit} (optional)`}><NumberInput value={serving} onChange={(e) => setServing(e.target.value)} placeholder="e.g. 150" /></Field>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
        <Button variant="ghost" onClick={onCancel}>Back</Button>
        <Button
          disabled={!ok}
          onClick={() => onSave({
            id: uid(), name: name.trim(), brand: brand.trim() || undefined, barcode, unit, source: 'own',
            per100: { kcal: Math.round(n(kcal)), protein: n(protein), carbs: n(carbs), fat: n(fat) },
            serving: n(serving) || undefined,
          })}
        >
          Save and pick amount
        </Button>
      </div>
    </div>
  );
}

// ---------- The camera ----------
// Reading the barcode happens on the phone. The picture never leaves it.
function ScanFood({ onCode, onBack }: { onCode: (code: string) => void; onBack: () => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [typed, setTyped] = useState('');
  const codeRef = useRef(onCode);
  codeRef.current = onCode;

  useEffect(() => {
    let stream: MediaStream | null = null;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const stop = () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
      if (videoRef.current) videoRef.current.srcObject = null;
    };
    (async () => {
      if (!navigator.mediaDevices?.getUserMedia) { setError('The camera isn’t available here. Type the number under the barcode instead.'); return; }
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
      } catch {
        if (!stopped) setError('The app couldn’t use the camera. You can allow it in the phone’s settings, or type the number under the barcode.');
        return;
      }
      if (stopped) { stream.getTracks().forEach((t) => t.stop()); return; }
      const video = videoRef.current;
      if (!video) return;
      video.srcObject = stream;
      void video.play().catch(() => {});
      const detect = await makeDetector(['ean_13', 'ean_8', 'upc_a', 'upc_e']).catch(() => null);
      if (!detect) { setError('Barcode reading isn’t available on this device. Type the number under the barcode instead.'); return; }
      const loop = async () => {
        if (stopped) return;
        const v = videoRef.current; const c = canvasRef.current;
        if (v && c && v.readyState >= 2) {
          const raw = await detect(v, c).catch(() => null);
          if (stopped) return;
          const code = raw?.replace(/\D/g, '');
          if (code && code.length >= 8) { stop(); hapticSuccess(); codeRef.current(code); return; }
        }
        timer = setTimeout(() => { void loop(); }, 180);
      };
      void loop();
    })();
    return stop;
  }, []);

  const digits = typed.replace(/\D/g, '');
  return (
    <div>
      {error ? (
        <p className="lr-food-note" style={{ marginTop: 0 }}>{error}</p>
      ) : (
        <>
          <div className="lr-scan-box">
            <video ref={videoRef} playsInline muted />
            <span className="lr-scan-guide" aria-hidden><span className="lr-scan-line" /></span>
          </div>
          <p style={{ fontSize: 12, color: 'var(--text-secondary)', textAlign: 'center', margin: '10px 0 16px' }}>Hold the barcode inside the box.</p>
        </>
      )}
      <canvas ref={canvasRef} style={{ display: 'none' }} />
      <Field label="Or type the number under the barcode">
        <div style={{ display: 'flex', gap: 8 }}>
          <TextInput inputMode="numeric" value={typed} placeholder="594…" onChange={(e) => setTyped(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && digits.length >= 8) onCode(digits); }} />
          <Button variant="ghost" disabled={digits.length < 8} onClick={() => onCode(digits)} style={{ flexShrink: 0, whiteSpace: 'nowrap' }}>Use it</Button>
        </div>
      </Field>
      <Button variant="ghost" onClick={onBack}>Back to search</Button>
    </div>
  );
}
