// Body > Food: what you ate today against a calorie target that learns from your
// weight trend. Calories and protein up front, carbs and fat underneath.
import { useMemo, useState } from 'react';
import { useStore } from '../../lib/store';
import { useToast } from '../../ui/Toast';
import { useAddEffect } from '../../lib/useAddEffect';
import { todayISO, weekdayShort } from '../../lib/date';
import { uid } from '../../lib/format';
import { hapticSuccess, hapticTick } from '../../lib/native';
import { Button, Card, Icon, Ring, Segmented, Toggle } from '../../ui/bits';
import { Field, NumberInput, Sheet, TextInput } from '../../ui/Sheet';
import type { FoodEntry, FoodItem, FoodSettings, FoodSlot } from '../../types';
import { AddFoodSheet } from './AddFood';
import './food.css';
import { SLOTS, SLOT_LABEL, burnEstimate, dayTotals, latestTrend, likelyNow, slotForTime, targets, weekIntake } from './foodLogic';

export function FoodToday() {
  const { data, update } = useStore();
  const toast = useToast();
  const today = todayISO();
  const [add, setAdd] = useState<{ start?: 'find' | 'scan'; slot?: FoodSlot; edit?: FoodEntry | null; preset?: { food: FoodItem; grams: number } } | null>(null);
  const [whyOpen, setWhyOpen] = useState(false);
  const [dayOpen, setDayOpen] = useState(false);

  useAddEffect((t) => { if (t === 'food') setAdd({}); });

  const est = useMemo(() => burnEstimate(data), [data]);
  const tg = useMemo(() => targets(data, est), [data, est]);
  const tot = dayTotals(data, today);
  const mark = data.foodDays.find((f) => f.date === today);
  const left = tg.kcal - tot.kcal;
  const slotNow = slotForTime();
  const likely = likelyNow(data, slotNow, 3);

  const saveMeal = (slot: FoodSlot, entries: FoodEntry[]) => {
    const parts = entries.filter((e) => e.foodId).map((e) => ({ foodId: e.foodId!, grams: e.grams }));
    if (parts.length < 2) return;
    const name = `My ${SLOT_LABEL[slot].toLowerCase().replace('snacks', 'snack')}`;
    const id = uid();
    update((d) => { d.foods.push({ id, name, unit: 'g', source: 'own', per100: { kcal: 0, protein: 0, carbs: 0, fat: 0 }, parts }); });
    toast(`Saved as "${name}". Find it when you add food.`);
  };

  const clearMark = () => update((d) => { d.foodDays = d.foodDays.filter((f) => f.date !== today); });

  return (
    <Card style={{ padding: '16px 18px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
        <p style={{ fontSize: 15, fontWeight: 600 }}>Food today</p>
        <div style={{ display: 'flex', gap: 6 }}>
          <Button variant="ghost" onClick={() => setAdd({ start: 'scan' })} style={{ padding: '5px 12px', fontSize: 12 }}>
            <Icon name="Barcode" size={14} /> Scan
          </Button>
          <Button onClick={() => setAdd({})} style={{ padding: '5px 12px', fontSize: 12 }}>
            <Icon name="Plus" size={14} /> Add food
          </Button>
        </div>
      </div>

      {mark ? (
        <div className="lr-food-mark">
          <p>
            {mark.kind === 'untracked'
              ? 'Today is marked as not tracked. It’s left out of your calorie maths, so nothing gets thrown off.'
              : `Today counts as about ${mark.kcal?.toLocaleString()} kcal.`}
          </p>
          <button type="button" className="press" onClick={clearMark}>Undo</button>
        </div>
      ) : (
        <div style={{ display: 'flex', gap: 16, alignItems: 'center', marginTop: 12 }}>
          <Ring value={tg.kcal ? tot.kcal / tg.kcal : 0} size={84} stroke={10} color={left < 0 ? 'var(--sand)' : 'var(--ring-money)'}>
            <div style={{ textAlign: 'center', lineHeight: 1.1 }}>
              <p className="num" style={{ fontSize: 18, fontWeight: 650 }}>{Math.abs(left).toLocaleString()}</p>
              <p style={{ fontSize: 10, color: 'var(--text-muted)' }}>{left < 0 ? 'over' : 'kcal left'}</p>
            </div>
          </Ring>
          <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 7 }}>
            <Bar label="Protein" value={tot.protein} goal={tg.protein} color="var(--ring-habits)" strong />
            <Bar label="Carbs" value={tot.carbs} goal={tg.carbs} color="var(--ring-outside)" />
            <Bar label="Fat" value={tot.fat} goal={tg.fat} color="#bf5af2" />
          </div>
        </div>
      )}

      <button type="button" className="press lr-food-why" onClick={() => setWhyOpen(true)}>
        {tot.kcal.toLocaleString()} of {tg.kcal.toLocaleString()} kcal
        {tg.goal === 'lose' ? ` · losing ${tg.pace} kg a week` : tg.goal === 'gain' ? ` · gaining ${tg.pace} kg a week` : ' · keeping steady'}
        <span>Why?</span>
      </button>

      {!mark && likely.length > 0 && (
        <div style={{ marginTop: 12 }}>
          <p className="eyebrow" style={{ marginBottom: 6 }}>Likely right now</p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {likely.map(({ food, grams }) => (
              <button key={food.id} type="button" className="press lr-food-chip" onClick={() => setAdd({ slot: slotNow, preset: { food, grams } })}>
                {food.name} <span>{grams} {food.unit}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {SLOTS.map((slot) => {
        const entries = tot.entries.filter((e) => e.slot === slot);
        if (!entries.length) return null;
        const kcal = entries.reduce((s, e) => s + e.kcal, 0);
        return (
          <div key={slot} className="lr-food-slot">
            <div className="lr-food-slot-head">
              <span>{SLOT_LABEL[slot]}</span>
              <span className="num">{kcal} kcal</span>
            </div>
            {entries.map((e) => (
              <button key={e.id} type="button" className="press lr-food-entry" onClick={() => setAdd({ edit: e })}>
                <span className="lr-food-entry-name">{e.name}</span>
                <span className="lr-food-entry-sub num">{e.grams} g · {Math.round(e.protein)} g protein</span>
                <span className="lr-food-entry-kcal num">{e.kcal}</span>
              </button>
            ))}
            {entries.filter((e) => e.foodId).length >= 2 && (
              <button type="button" className="press lr-food-savemeal" onClick={() => saveMeal(slot, entries)}>Save as a meal</button>
            )}
          </div>
        );
      })}

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 12 }}>
        <WeekDots />
        {!mark && (
          <button type="button" className="press lr-food-link" onClick={() => setDayOpen(true)}>Didn’t track today?</button>
        )}
      </div>

      <AddFoodSheet open={!!add} onClose={() => setAdd(null)} start={add?.start} slot={add?.slot} edit={add?.edit ?? null} preset={add?.preset} />
      <WhySheet open={whyOpen} onClose={() => setWhyOpen(false)} />
      <DayMarkSheet open={dayOpen} onClose={() => setDayOpen(false)} onDone={(msg) => { hapticSuccess(); toast(msg); }} />
    </Card>
  );
}

function Bar({ label, value, goal, color, strong }: { label: string; value: number; goal: number; color: string; strong?: boolean }) {
  const v = goal ? Math.min(1, value / goal) : 0;
  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 3 }}>
        <span style={{ color: strong ? 'var(--text)' : 'var(--text-secondary)', fontWeight: strong ? 600 : 500 }}>{label}</span>
        <span className="num" style={{ color: 'var(--text-secondary)' }}><b style={{ color: 'var(--text)', fontWeight: 600 }}>{Math.round(value)}</b> / {goal} g</span>
      </div>
      <div className="lr-food-bar"><span style={{ width: `${v * 100}%`, background: color }} /></div>
    </div>
  );
}

function WeekDots() {
  const { data } = useStore();
  const tg = targets(data);
  const week = weekIntake(data);
  return (
    <div className="lr-food-week" aria-label="Calories this week">
      {week.map((d) => {
        const frac = d.kcal ? Math.min(1.25, d.kcal / tg.kcal) : 0;
        return (
          <span key={d.date} title={`${weekdayShort(d.date)}: ${d.mark === 'untracked' ? 'not tracked' : d.kcal ? `${d.kcal} kcal` : 'nothing logged'}`}>
            <i style={{ height: `${Math.max(3, (frac / 1.25) * 22)}px`, opacity: d.mark === 'untracked' ? 0.25 : 1, background: frac > 1.05 ? 'var(--sand)' : 'var(--accent)' }} />
            <small>{weekdayShort(d.date).slice(0, 1)}</small>
          </span>
        );
      })}
    </div>
  );
}

// ---------- A day you didn't log every bite ----------
function DayMarkSheet({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: (msg: string) => void }) {
  const { update } = useStore();
  const [rough, setRough] = useState('');
  const set = (kind: 'untracked' | 'rough', kcal?: number) => {
    const date = todayISO();
    update((d) => {
      d.foodDays = d.foodDays.filter((f) => f.date !== date);
      d.foodDays.push({ date, kind, ...(kcal ? { kcal } : {}) });
    });
    onDone(kind === 'untracked' ? 'Left out of the maths. Enjoy it.' : `Counted as about ${kcal} kcal.`);
    setRough('');
    onClose();
  };
  const n = parseInt(rough, 10);
  return (
    <Sheet open={open} onClose={onClose} title="Didn’t track today?">
      <p style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.5, marginBottom: 14 }}>
        A dinner out or a busy day is fine. Pick one and your calorie target stays accurate.
      </p>
      <button type="button" className="press lr-food-option" onClick={() => set('untracked')}>
        <b>Leave today out</b>
        <span>It won’t count for or against anything.</span>
      </button>
      <div className="lr-food-option" style={{ cursor: 'default' }}>
        <b>Give a rough total</b>
        <span>A guess is better than nothing. Roughly how much today?</span>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 10 }}>
          {[1800, 2200, 2600, 3000].map((k) => (
            <button key={k} type="button" className="press lr-food-chip" onClick={() => set('rough', k)}>~{k.toLocaleString()} kcal</button>
          ))}
        </div>
        <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
          <NumberInput value={rough} placeholder="Your own number" onChange={(e) => setRough(e.target.value)} />
          <Button variant="ghost" disabled={!(n > 300)} onClick={() => set('rough', n)} style={{ flexShrink: 0, whiteSpace: 'nowrap' }}>Use it</Button>
        </div>
      </div>
    </Sheet>
  );
}

// ---------- Why this target, and your choices ----------
function WhySheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { data, update } = useStore();
  const est = burnEstimate(data);
  const tg = targets(data, est);
  const s = data.settings.food ?? {};
  const set = (patch: Partial<FoodSettings>) => update((d) => { d.settings.food = { ...(d.settings.food ?? {}), ...patch }; });
  const trend = latestTrend(data);
  const [protein, setProtein] = useState('');
  const [startBurn, setStartBurn] = useState('');
  const goal = s.goal ?? 'lose';

  const rows: [string, string][] = [];
  if (est.stage === 'guess') {
    rows.push(['What you burn a day', `${est.burn.toLocaleString()} kcal, a starting guess${s.startBurn ? ' you set' : ` from your weight (${trend ?? data.profile.startWeightKg ?? 75} kg × 30)`}`]);
  } else {
    rows.push(['You ate on average', `${est.avgIntake?.toLocaleString()} kcal a day, over ${est.knownDays} days`]);
    rows.push(['Your trend weight moved', `${est.trendChange! > 0 ? '+' : ''}${est.trendChange?.toFixed(2)} kg in ${est.spanDays} days`]);
    rows.push(['So you burn about', `${est.fromData?.toLocaleString()} kcal a day (${est.avgIntake?.toLocaleString()} ${est.trendChange! > 0 ? '−' : '+'} ${Math.abs(Math.round((est.trendChange! * 7700) / est.spanDays))} from the weight change)`]);
    if (est.stage === 'learning') rows.push(['Mixed with the starting guess', `${est.start.toLocaleString()} kcal, until there are about 3 weeks of logs. Now: ${est.burn.toLocaleString()} kcal`]);
  }
  if (est.skippedDays) rows.push(['Left out', `${est.skippedDays} day${est.skippedDays === 1 ? '' : 's'} not tracked or only half logged`]);
  if (goal !== 'maintain') rows.push([goal === 'lose' ? `To lose ${tg.pace} kg a week` : `To gain ${tg.pace} kg a week`, `${goal === 'lose' ? '−' : '+'} ${tg.change} kcal a day (${tg.pace} × 7,700 ÷ 7)`]);
  rows.push(['Your target', `${tg.kcal.toLocaleString()} kcal, ${tg.protein} g protein, ${tg.carbs} g carbs, ${tg.fat} g fat`]);

  return (
    <Sheet open={open} onClose={onClose} title="Why this target?">
      <p style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.5, marginBottom: 12 }}>
        {est.stage === 'guess'
          ? 'For now it’s a starting guess. Weigh in most mornings and log what you eat, and after a week or two it learns what you really burn.'
          : est.stage === 'learning'
            ? 'It’s learning from your weight trend and what you logged. It gets steadier as the weeks go by.'
            : 'Worked out from your last 4 weeks of weight trend and food. It keeps adjusting as you go.'}
      </p>
      <div className="lr-food-why-rows">
        {rows.map(([k, v]) => (<div key={k}><span>{k}</span><b>{v}</b></div>))}
      </div>

      <p className="eyebrow" style={{ margin: '18px 0 8px' }}>Your goal</p>
      <Segmented value={goal} onChange={(v) => { hapticTick(); set({ goal: v }); }} options={[{ value: 'lose', label: 'Lose' }, { value: 'maintain', label: 'Keep steady' }, { value: 'gain', label: 'Gain' }]} />
      {goal !== 'maintain' && (
        <div style={{ marginTop: 10 }}>
          <Segmented
            value={String(tg.pace)}
            onChange={(v) => set({ pace: parseFloat(v) })}
            options={(goal === 'lose' ? ['0.25', '0.5', '0.75'] : ['0.25', '0.5']).map((p) => ({ value: p, label: `${p} kg` }))}
          />
          <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 6, lineHeight: 1.45 }}>
            {goal === 'lose' ? 'A week. 0.5 kg is steady: it protects your energy and muscle.' : 'A week. Slow gains keep it mostly muscle.'}
          </p>
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0 10px', marginTop: 16 }}>
        <Field label="Protein, grams">
          <div style={{ display: 'flex', gap: 6 }}>
            <NumberInput value={protein} placeholder={s.protein ? String(s.protein) : `Auto (${tg.protein})`} onChange={(e) => setProtein(e.target.value)} />
            <Button variant="ghost" style={{ padding: '6px 10px' }} onClick={() => { const v = parseInt(protein, 10); set({ protein: v > 0 ? v : undefined }); setProtein(''); }}>Set</Button>
          </div>
        </Field>
        <Field label="Starting guess, kcal">
          <div style={{ display: 'flex', gap: 6 }}>
            <NumberInput value={startBurn} placeholder={s.startBurn ? String(s.startBurn) : `Auto (${est.start})`} onChange={(e) => setStartBurn(e.target.value)} />
            <Button variant="ghost" style={{ padding: '6px 10px' }} onClick={() => { const v = parseInt(startBurn, 10); set({ startBurn: v > 800 ? v : undefined }); setStartBurn(''); }}>Set</Button>
          </div>
        </Field>
      </div>
      <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: -6, lineHeight: 1.45 }}>Leave them empty to let the app work them out. Protein on auto is 1.8 g per kg of your trend weight.</p>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16, marginTop: 16, paddingTop: 14, borderTop: '1px solid var(--line)' }}>
        <div>
          <p style={{ fontSize: 13, fontWeight: 500 }}>Look up scanned barcodes online</p>
          <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2, lineHeight: 1.45 }}>Only the barcode goes to Open Food Facts. Off means you type the label in once.</p>
        </div>
        <Toggle checked={s.lookup !== false} label="Look up scanned barcodes online" onChange={(v) => set({ lookup: v })} />
      </div>
      <FoodLibraryNote />
    </Sheet>
  );
}

function FoodLibraryNote() {
  const { data, update } = useStore();
  const [open, setOpen] = useState(false);
  const [rename, setRename] = useState<{ id: string; name: string } | null>(null);
  if (!data.foods.length) return null;
  return (
    <div style={{ marginTop: 14, paddingTop: 14, borderTop: '1px solid var(--line)' }}>
      <button type="button" className="press lr-food-link" onClick={() => setOpen((o) => !o)}>
        Your foods and meals ({data.foods.length}) {open ? '▴' : '▾'}
      </button>
      {open && data.foods.map((f) => (
        <div key={f.id} className="lr-food-libraryrow">
          {rename?.id === f.id ? (
            <TextInput autoFocus value={rename.name} onChange={(e) => setRename({ id: f.id, name: e.target.value })}
              onBlur={() => { const n = rename.name.trim(); if (n) update((d) => { const x = d.foods.find((y) => y.id === f.id); if (x) x.name = n; }); setRename(null); }} />
          ) : (
            <button type="button" className="press" style={{ flex: 1, textAlign: 'left', fontSize: 13 }} onClick={() => setRename({ id: f.id, name: f.name })}>
              {f.name}{f.parts ? ' · meal' : ''}{f.brand ? ` · ${f.brand}` : ''}
            </button>
          )}
          <button type="button" className="icon-btn" aria-label={`Remove ${f.name}`} onClick={() => update((d) => { d.foods = d.foods.filter((x) => x.id !== f.id); })}>
            <Icon name="Trash" size={13} />
          </button>
        </div>
      ))}
    </div>
  );
}
