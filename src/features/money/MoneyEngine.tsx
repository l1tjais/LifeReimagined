import { AnimatePresence, motion } from 'framer-motion';
import { useMemo, useState } from 'react';
import { useStore } from '../../lib/store';
import { useToast } from '../../ui/Toast';
import { todayISO, daysInMonth, weekdayShort } from '../../lib/date';
import { monthlySafeSummary, noSpendSummary } from '../../lib/selectors';
import { money, uid } from '../../lib/format';
import { Button, Card, Chip, Icon, Ring } from '../../ui/bits';
import { springSnappy, springSoft } from '../../ui/motion';
import { Field, NumberInput, Sheet, TextInput } from '../../ui/Sheet';
import type { AppData, Transaction } from '../../types';

// ==================== Velocity meter ====================
// Are you on pace for the month? If not, what daily fix gets you back?
export function VelocityCard() {
  const { data } = useStore();
  const t = todayISO();
  const dayOfMonth = parseInt(t.slice(8), 10);
  const dim = daysInMonth(t);

  // Same limit and spending as the "safe to spend" figure, so the two cards
  // never disagree (budgets count only their categories; income minus bills).
  const summary = monthlySafeSummary(data);
  const spentThisMonth = summary.spent;
  const budget = summary.limit;

  const expectedByNow = Math.round((budget * dayOfMonth) / dim);
  const delta = expectedByNow - spentThisMonth; // positive = under budget (good)
  const onPace = delta >= 0;
  const daysLeft = dim - dayOfMonth;
  const fixPerDay = onPace ? 0 : Math.ceil(Math.abs(delta) / Math.max(1, daysLeft) / 100) * 100; // round up to euro

  const frac = budget > 0 ? Math.min(1, spentThisMonth / budget) : 0;

  return (
    <Card style={{ padding: 20 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
        <p style={{ fontSize: 15, fontWeight: 500 }}>Month velocity</p>
        <Chip tone={onPace ? 'good' : 'warn'}>{onPace ? 'on pace' : 'off pace'}</Chip>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
        <Ring value={frac} size={86} stroke={9} color={onPace ? 'var(--good)' : 'var(--warn)'}>
          <div style={{ textAlign: 'center' }}>
            <p className="num" style={{ fontSize: 17, fontWeight: 500 }}>{Math.round(frac * 100)}%</p>
            <p style={{ fontSize: 9, color: 'var(--text-muted)' }}>of budget</p>
          </div>
        </Ring>
        <div style={{ flex: 1 }}>
          {onPace ? (
            <>
              <p style={{ fontSize: 14, lineHeight: 1.5 }}>
                Spending is <strong style={{ fontWeight: 500, color: 'var(--good)' }}>{money(delta, data.profile.currency)}</strong> under where it should be today.
              </p>
              <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>Keep doing exactly what you're doing.</p>
            </>
          ) : (
            <>
              <p style={{ fontSize: 14, lineHeight: 1.5 }}>
                You're <strong style={{ fontWeight: 500, color: 'var(--warn)' }}>{money(Math.abs(delta), data.profile.currency)}</strong> over where your budget should be by today.
              </p>
              {daysLeft > 0 && (
                <p style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 6, lineHeight: 1.5 }}>
                  The calm fix: spend <strong style={{ fontWeight: 500 }}>{money(fixPerDay, data.profile.currency)}</strong> less per day for {daysLeft} day{daysLeft === 1 ? '' : 's'} and you land even.
                </p>
              )}
            </>
          )}
        </div>
      </div>
    </Card>
  );
}

// ==================== Real-life value converter ====================
// "This costs 3 hours of your life." — calibrates spending against time.
export function LifeValueHint({ amountCents }: { amountCents: number }) {
  const { data } = useStore();
  const h = data.settings.hourlyValueCents;
  if (!h || h <= 0) return null;
  const hours = amountCents / h;
  if (hours < 0.25) return null;
  const label = hours < 1 ? `${Math.round(hours * 60)} min of your time` : `${hours.toFixed(1)} h of your time`;
  return (
    <span style={{ fontSize: 12, color: 'var(--sand)' }} title="Using your hourly value from Settings">
      ≈ {label}
    </span>
  );
}

export function LifeValueSettingsRow() {
  const { data, update } = useStore();
  const [open, setOpen] = useState(false);
  const [val, setVal] = useState(String((data.settings.hourlyValueCents || 0) / 100));
  const cur = data.profile.currency;

  const save = () => {
    const v = Math.round(parseFloat(val) * 100) || 0;
    update((d) => { d.settings.hourlyValueCents = v; });
    setOpen(false);
  };

  return (
    <>
      <button onClick={() => { setVal(String((data.settings.hourlyValueCents || 0) / 100)); setOpen(true); }} className="press" style={{ fontSize: 12, color: 'var(--accent)', fontWeight: 500 }}>
        Hourly value: {data.settings.hourlyValueCents ? money(data.settings.hourlyValueCents, cur) : 'not set'} ✎
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title="What is an hour of your time worth?">
        <Field label={`Hourly value (${cur})`}>
          <NumberInput value={val} onChange={(e) => setVal(e.target.value)} autoFocus />
        </Field>
        <p style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.5, marginBottom: 14 }}>
          Expenses will quietly show what they cost in your time — not to guilt you, just to make the trade visible.
        </p>
        <Button onClick={save} style={{ width: '100%', justifyContent: 'center' }}>Save</Button>
      </Sheet>
    </>
  );
}

// ==================== Subscription radar ====================
// Groups similar recurring expenses; flags them for the monthly purge audit.
const normTitle = (t: string) => t.trim().toLowerCase().replace(/\s+/g, ' ');

/**
 * Payments that repeat: marked monthly or weekly, or the same title in two
 * different months. Ones you said you cancelled stay off unless paid again since.
 * (Also used by the monthly money check-in.)
 */
export function findSubscriptions(data: AppData): { key: string; title: string; cents: number; lastDate: string; months: Set<string>; recurring: boolean }[] {
  const groups = new Map<string, {
    key: string; title: string; cents: number; lastDate: string; months: Set<string>; recurring: boolean; min: number; max: number;
  }>();
  for (const x of data.transactions) {
    if (x.amountCents >= 0) continue;
    const key = normTitle(x.title);
    if (!key) continue;
    const g = groups.get(key);
    if (g) {
      g.recurring = g.recurring || !!x.recurring;
      g.months.add(x.date.slice(0, 7));
      g.min = Math.min(g.min, Math.abs(x.amountCents));
      g.max = Math.max(g.max, Math.abs(x.amountCents));
      // Price and label come from the most recent transaction, not array order.
      if (x.date >= g.lastDate) {
        g.lastDate = x.date;
        g.cents = Math.abs(x.amountCents);
        g.title = x.title;
      }
    } else {
      groups.set(key, {
        key, title: x.title, cents: Math.abs(x.amountCents), lastDate: x.date,
        months: new Set([x.date.slice(0, 7)]), recurring: !!x.recurring,
        min: Math.abs(x.amountCents), max: Math.abs(x.amountCents),
      });
    }
  }
  // A subscription is flagged as recurring, or the same exact title shows up
  // in two different months for about the same price. (Two coffees in one day are not
  // a subscription, and neither is the supermarket you go to every month.)
  const cancelled = new Map((data.settings.cancelledSubs ?? []).map((c) => [c.key, c.on]));
  return [...groups.values()]
    .filter((g) => g.recurring || (g.months.size >= 2 && g.max <= g.min * 1.15))
    // Hidden once you say you cancelled it, unless it gets paid again after that.
    .filter((g) => { const on = cancelled.get(g.key); return on === undefined || g.lastDate > on; })
    .sort((a, b) => b.cents - a.cents)
    .map(({ min: _min, max: _max, ...g }) => g);
}

export function SubscriptionRadar() {
  const { data, update } = useStore();
  const toast = useToast();

  const subs = useMemo(() => findSubscriptions(data), [data.transactions, data.settings.cancelledSubs]);

  const total = subs.reduce((s, g) => s + g.cents, 0);
  const hourly = data.settings.hourlyValueCents;

  // Only takes it off this list. Past payments stay, so your monthly totals don't change.
  const markCancelled = (title: string) => {
    const key = normTitle(title);
    const on = todayISO();
    const before = data.settings.cancelledSubs;
    update((d) => {
      d.settings.cancelledSubs = [...(d.settings.cancelledSubs ?? []).filter((c) => c.key !== key), { key, on }];
    });
    toast(`"${title}" marked as cancelled. Past payments stay in your history.`, () => {
      update((d) => { d.settings.cancelledSubs = before; });
    });
  };


  return (
    <Card style={{ padding: 20 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
        <p style={{ fontSize: 15, fontWeight: 500 }}>Subscription radar</p>
        {subs.length > 0 && <Chip tone={subs.length > 4 ? 'warn' : 'neutral'}>{subs.length} recurring · {money(total, data.profile.currency)}/month</Chip>}
      </div>
      {subs.length === 0 ? (
        <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>Nothing recurring spotted yet. Quiet finances.</p>
      ) : (
        subs.map((g) => (
          <div key={g.key} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 0', borderBottom: '1px solid var(--line)' }}>
            <span style={{ width: 30, height: 30, borderRadius: 'var(--r-sm)', background: 'var(--surface-tint)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
              <Icon name="Clock" size={14} style={{ color: 'var(--text-secondary)' }} />
            </span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <p style={{ fontSize: 14, fontWeight: 500 }}>{g.title}</p>
              <p className="num" style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                {money(g.cents, data.profile.currency)}/month
                {hourly > 0 && <> · ≈ {(g.cents / hourly).toFixed(1)} h of your life</>}
              </p>
            </div>
            <Button variant="ghost" onClick={() => markCancelled(g.title)}>I cancelled it</Button>
          </div>
        ))
      )}
    </Card>
  );
}

// ==================== Savings bins ====================
export function BinsCard() {
  const { data, update } = useStore();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [target, setTarget] = useState('');
  const cur = data.profile.currency;

  const addTo = (id: string) => {
    const b = data.bins.find((x) => x.id === id);
    if (!b) return;
    const step = Math.min(1000, Math.max(0, b.targetCents - b.savedCents));
    if (step <= 0) return;
    update((d) => {
      const target = d.bins.find((x) => x.id === id);
      if (target) target.savedCents = Math.min(target.targetCents, target.savedCents + step);
    });
    toast(`+${money(step, cur)} into "${b.name}"`);
  };

  const closeSheet = () => { setOpen(false); setName(''); setTarget(''); };

  const removeBin = (id: string) => {
    const removed = data.bins.find((x) => x.id === id);
    if (!removed) return;
    update((d) => { d.bins = d.bins.filter((x) => x.id !== id); });
    toast(`Removed "${removed.name}"`, () => {
      update((d) => { d.bins.push(removed); });
    });
  };

  const addBin = () => {
    const c = Math.round(parseFloat(target) * 100) || 0;
    if (!name.trim() || c <= 0) return;
    update((d) => { d.bins.push({ id: uid(), name: name.trim(), targetCents: c, savedCents: 0 }); });
    closeSheet();
  };

  return (
    <Card style={{ padding: 20 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
        <p style={{ fontSize: 15, fontWeight: 500 }}>Savings bins</p>
        <Button variant="ghost" onClick={() => setOpen(true)}><Icon name="Plus" size={14} /> New bin</Button>
      </div>
      {data.bins.length === 0 ? (
        <p style={{ fontSize: 13, color: 'var(--text-muted)', padding: '8px 0' }}>
          Save for things you'll do, not for the number. Name a bin after a plan.
        </p>
      ) : (
        <AnimatePresence initial={false}>
        {data.bins.map((b) => {
          const frac = Math.min(1, b.savedCents / b.targetCents);
          const done = b.savedCents >= b.targetCents;
          return (
            <motion.div
              key={b.id}
              layout
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, x: 20, transition: { duration: 0.16 } }}
              transition={springSnappy}
              style={{ marginBottom: 14 }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 5 }}>
                <span style={{ fontSize: 13, fontWeight: 500 }}>{b.name}</span>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span className="num" style={{ fontSize: 12, color: done ? 'var(--good)' : 'var(--text-muted)' }}>
                    {money(b.savedCents, cur)} / {money(b.targetCents, cur)}
                  </span>
                  <button
                    type="button"
                    className="icon-btn"
                    style={{ width: 22, height: 22 }}
                    aria-label={`Delete ${b.name}`}
                    onClick={() => removeBin(b.id)}
                  >
                    <Icon name="Trash" size={12} />
                  </button>
                </div>
              </div>
              <div style={{ height: 7, borderRadius: 'var(--r-pill)', background: 'var(--surface-tint-strong)', overflow: 'hidden' }}>
                <motion.div
                  initial={{ width: 0 }}
                  animate={{ width: `${frac * 100}%` }}
                  transition={springSnappy}
                  style={{ height: '100%', borderRadius: 'var(--r-pill)', background: done ? 'var(--good)' : 'var(--sand)' }}
                />
              </div>
              {!done && (
                <button onClick={() => addTo(b.id)} className="press lr-addpill">
                  +{money(Math.min(1000, b.targetCents - b.savedCents), cur)}
                </button>
              )}
              {done && <Chip tone="good">ready — go live it</Chip>}
            </motion.div>
          );
        })}
        </AnimatePresence>
      )}

      <Sheet open={open} onClose={closeSheet} title="New savings bin">
        <Field label="What is it for?"><TextInput placeholder="e.g. Weekend in the mountains" value={name} onChange={(e) => setName(e.target.value)} autoFocus /></Field>
        <Field label={`Target (${cur})`}><NumberInput placeholder="400" value={target} onChange={(e) => setTarget(e.target.value)} /></Field>
        <Button onClick={addBin} style={{ width: '100%', justifyContent: 'center', marginTop: 6 }}>Create bin</Button>
      </Sheet>
    </Card>
  );
}

// ==================== Debt snowball (quiet mode) ====================
export function SnowballCard() {
  const { data, update } = useStore();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [total, setTotal] = useState('');
  const cur = data.profile.currency;

  const remaining = (d: { totalCents: number; paidCents: number }) => d.totalCents - d.paidCents;
  // Snowball order: smallest remaining first — the only one you look at.
  const sorted = [...data.debts].sort((a, b) => remaining(a) - remaining(b));
  const focus = sorted.find((x) => remaining(x) > 0);

  const pay = (id: string) => {
    const debt = data.debts.find((y) => y.id === id);
    const step = debt ? Math.min(1000, Math.max(0, remaining(debt))) : 0;
    if (step <= 0) return;
    update((d) => {
      const x = d.debts.find((y) => y.id === id);
      if (x) x.paidCents = Math.min(x.totalCents, x.paidCents + step);
    });
    toast(`+${money(step, cur)} paid`);
  };

  const removeDebt = (id: string) => {
    const removed = data.debts.find((x) => x.id === id);
    if (!removed) return;
    update((d) => { d.debts = d.debts.filter((x) => x.id !== id); });
    toast(`Removed "${removed.name}"`, () => {
      update((d) => { d.debts.push(removed); });
    });
  };

  const closeSheet = () => { setOpen(false); setName(''); setTotal(''); };

  const addDebt = () => {
    const c = Math.round(parseFloat(total) * 100) || 0;
    if (!name.trim() || c <= 0) return;
    update((d) => { d.debts.push({ id: uid(), name: name.trim(), totalCents: c, paidCents: 0 }); });
    closeSheet();
  };

  if (data.debts.length === 0) {
    return (
      <Card style={{ padding: 20 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <p style={{ fontSize: 15, fontWeight: 500 }}>Debt snowball</p>
            <p style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>No debts tracked. May it stay that way.</p>
          </div>
          <Button variant="ghost" onClick={() => setOpen(true)}><Icon name="Plus" size={14} /> Add</Button>
        </div>
        <Sheet open={open} onClose={closeSheet} title="Add a debt (quietly)">
          <Field label="Name"><TextInput placeholder="e.g. Credit line" value={name} onChange={(e) => setName(e.target.value)} autoFocus /></Field>
          <Field label={`Total (${cur})`}><NumberInput placeholder="1200" value={total} onChange={(e) => setTotal(e.target.value)} /></Field>
          <p style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 14 }}>
            The app only ever shows you the smallest one first. One at a time, no totals staring at you.
          </p>
          <Button onClick={addDebt} style={{ width: '100%', justifyContent: 'center' }}>Add</Button>
        </Sheet>
      </Card>
    );
  }

  return (
    <Card style={{ padding: 20 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
        <p style={{ fontSize: 15, fontWeight: 500 }}>Debt snowball</p>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Chip>{data.debts.filter((x) => remaining(x) <= 0).length} cleared</Chip>
          <Button variant="ghost" onClick={() => setOpen(true)} style={{ padding: '4px 10px', fontSize: 12 }}>
            <Icon name="Plus" size={13} /> Add
          </Button>
        </div>
      </div>
      {focus ? (
        <div style={{ background: 'var(--accent-soft)', borderRadius: 'var(--r-md)', padding: 16, marginBottom: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
            <div>
              <p style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--text-muted)' }}>Focus on this one first</p>
              <p style={{ fontSize: 17, fontWeight: 500, marginTop: 4 }}>{focus.name}</p>
            </div>
            <button
              type="button"
              className="icon-btn"
              aria-label={`Delete ${focus.name}`}
              onClick={() => removeDebt(focus.id)}
            >
              <Icon name="Trash" size={14} />
            </button>
          </div>
          <p className="num" style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 2 }}>
            {money(remaining(focus), cur)} left of {money(focus.totalCents, cur)}
          </p>
          <Button onClick={() => pay(focus.id)} style={{ marginTop: 10 }}><Icon name="Check" size={15} /> Pay {money(Math.min(1000, remaining(focus)), cur)}</Button>
        </div>
      ) : (
        <p style={{ fontSize: 14, color: 'var(--good)', fontWeight: 500, padding: '8px 0' }}>All clear. You owe nothing.</p>
      )}
      {/* The rest stay dimmed — quiet mode means no staring at the pile */}
      {sorted.filter((x) => x !== focus && remaining(x) > 0).length > 0 && (
        <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>
          +{sorted.filter((x) => x !== focus && remaining(x) > 0).length} more waiting their turn — you'll see them when it's time.
        </p>
      )}
      <Sheet open={open} onClose={closeSheet} title="Add a debt (quietly)">
        <Field label="Name"><TextInput placeholder="e.g. Credit line" value={name} onChange={(e) => setName(e.target.value)} autoFocus /></Field>
        <Field label={`Total (${cur})`}><NumberInput placeholder="1200" value={total} onChange={(e) => setTotal(e.target.value)} /></Field>
        <Button onClick={addDebt} style={{ width: '100%', justifyContent: 'center' }}>Add</Button>
      </Sheet>
    </Card>
  );
}

// ==================== Experience ratio (dashboard summary) ====================
export function useExperienceRatio(): { stuff: number; experience: number; untagged: number; total: number } {
  const { data } = useStore();
  const month = todayISO().slice(0, 7);
  let stuff = 0; let experience = 0; let untagged = 0;
  for (const x of data.transactions) {
    if (x.amountCents >= 0 || x.date.slice(0, 7) !== month) continue;
    const amt = Math.abs(x.amountCents);
    if (x.tag === 'experience') experience += amt;
    else if (x.tag === 'stuff') stuff += amt;
    else untagged += amt;
  }
  return { stuff, experience, untagged, total: stuff + experience + untagged };
}

export function ExperienceRatioCard() {
  const { data } = useStore();
  const { stuff, experience, untagged, total } = useExperienceRatio();
  const cur = data.profile.currency;
  const expFrac = total > 0 ? experience / total : 0;
  const stuffFrac = total > 0 ? stuff / total : 0;
  const untaggedFrac = total > 0 ? untagged / total : 0;

  return (
    <Card style={{ padding: 20 }}>
      <p style={{ fontSize: 15, fontWeight: 500, marginBottom: 12 }}>Stuff vs. experiences</p>
      <div style={{ display: 'flex', height: 14, borderRadius: 'var(--r-pill)', overflow: 'hidden', marginBottom: 10, background: 'var(--surface-tint)' }}>
        {total > 0 && (
          <>
            <motion.div
              initial={{ width: '0%' }}
              animate={{ width: `${stuffFrac * 100}%` }}
              transition={springSnappy}
              style={{ background: 'var(--surface-tint-strong)' }}
            />
            <motion.div
              initial={{ width: '0%' }}
              animate={{ width: `${untaggedFrac * 100}%` }}
              transition={springSnappy}
              style={{ background: 'var(--line-strong)' }}
            />
            <motion.div
              initial={{ width: '0%' }}
              animate={{ width: `${expFrac * 100}%` }}
              transition={springSnappy}
              style={{ background: 'var(--sand)' }}
            />
          </>
        )}
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, gap: 8 }}>
        <span style={{ color: 'var(--text-secondary)' }}>Stuff · {money(stuff, cur)}</span>
        <span style={{ color: 'var(--sand)', fontWeight: 500 }}>
          {total === 0 ? 'No expenses this month' : `${Math.round(expFrac * 100)}% experiences`}
        </span>
        <span style={{ color: 'var(--text-secondary)' }}>{money(experience, cur)} · Experiences</span>
      </div>
      <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 8 }}>
        {untagged > 0
          ? `${money(untagged, cur)} untagged included in total spending.`
          : "Experiences are the ones you'll remember. Stuff gathers dust."}
      </p>
    </Card>
  );
}

// ==================== No-spend day streak ====================
export function NoSpendCard() {
  const { data } = useStore();
  const s = noSpendSummary(data);

  return (
    <Card style={{ padding: 20 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
        <p style={{ fontSize: 15, fontWeight: 500 }}>No-spend streak</p>
        {s.streak >= 2 ? (
          <Chip tone="good">{s.streak} day{s.streak === 1 ? '' : 's'}</Chip>
        ) : s.noSpendToday ? (
          <Chip tone="good">Nothing spent today</Chip>
        ) : (
          <Chip>Spent something today</Chip>
        )}
      </div>
      <p style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.5, marginBottom: 14 }}>
        {s.countLast7} of the last 7 days had zero spending{s.markedThisMonth > 0 ? `, and you marked ${s.markedThisMonth} no-spend day${s.markedThisMonth === 1 ? '' : 's'} this month` : ''}. Free days — parks, libraries, cooking at home — are where life gets richer.
      </p>
      <div style={{ display: 'flex', gap: 6 }}>
        {s.daysLast7.map((d) => {
          const clean = d.spentCents === 0;
          const isToday = d.date === todayISO();
          return (
            <div
              key={d.date}
              style={{ flex: 1, textAlign: 'center' }}
              title={`${d.date}: ${d.marked ? 'No-spend day (marked)' : clean ? 'Nothing spent' : money(d.spentCents, data.profile.currency)}`}
            >
              <div
                style={{
                  height: 30, borderRadius: 9,
                  background: d.marked ? 'var(--good)' : clean ? 'var(--good-soft)' : 'var(--surface-tint)',
                  border: isToday ? '1.5px solid var(--accent)' : '1px solid transparent',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  color: d.marked ? 'var(--accent-contrast)' : clean ? 'var(--good)' : 'var(--text-muted)', fontSize: 12,
                }}
              >
                {clean ? <Icon name="Check" size={13} /> : '·'}
              </div>
              <p style={{ fontSize: 10, color: isToday ? 'var(--accent)' : 'var(--text-muted)', marginTop: 4 }}>
                {weekdayShort(d.date)[0]}
              </p>
            </div>
          );
        })}
      </div>
    </Card>
  );
}

// ==================== Quick cash presets ====================
export const QUICK_PRESETS: { title: string; amountCents: number; category: string; tag: Transaction['tag'] }[] = [
  { title: 'Lunch out', amountCents: 900, category: 'Eating out', tag: 'experience' },
  { title: 'Coffee', amountCents: 350, category: 'Eating out', tag: 'experience' },
  { title: 'Groceries', amountCents: 2500, category: 'Groceries', tag: 'stuff' },
];

export function QuickCashRow() {
  const { data, update } = useStore();
  const toast = useToast();

  const quick = (p: typeof QUICK_PRESETS[number]) => {
    const tx: Transaction = { id: uid(), date: todayISO(), title: p.title, amountCents: -p.amountCents, category: p.category, tag: p.tag };
    update((d) => { d.transactions.push(tx); });
    toast(`${p.title} · ${money(p.amountCents, data.profile.currency)}`, () => {
      update((d) => { d.transactions = d.transactions.filter((x) => x.id !== tx.id); });
    });
  };

  return (
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
      {QUICK_PRESETS.map((p) => (
        <motion.button
          key={p.title}
          whileHover={{ y: -2 }}
          whileTap={{ scale: 0.96 }}
          transition={springSoft}
          onClick={() => quick(p)}
          className="card press"
          style={{ display: 'flex', alignItems: 'center', gap: 7, padding: '8px 14px', borderRadius: 'var(--r-pill)', fontSize: 12, fontWeight: 500, cursor: 'pointer' }}
        >
          <Icon name="Wallet" size={14} style={{ color: 'var(--sand)' }} />
          {p.title}
        </motion.button>
      ))}
    </div>
  );
}
