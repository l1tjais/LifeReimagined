// Money helpers that make the everyday parts quicker and calmer:
//  - your usual payments, one tap each
//  - a heads-up before bills, and a place to keep them
//  - wait a day before buying something you want
//  - a going-out pot, so fun is already paid for
import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useMemo, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { useStore } from '../../lib/store';
import { useToast } from '../../ui/Toast';
import { addDays, prettyDate, todayISO } from '../../lib/date';
import { nextBillDate, outingPot, upcomingBills } from '../../lib/selectors';
import { money, uid } from '../../lib/format';
import { hapticSuccess, hapticTap } from '../../lib/native';
import { Button, Card, Icon } from '../../ui/bits';
import { springSnappy, springSoft } from '../../ui/motion';
import { Field, NumberInput, Sheet, TextInput } from '../../ui/Sheet';
import { LifeValueHint, QUICK_PRESETS } from './MoneyEngine';
import type { AppData, FixedBill, Transaction, WantItem } from '../../types';
import { featureOn } from '../../lib/features';
import { afterQuiet } from '../quiet/quietLogic';

// ==================== Small shared bits ====================

/** A pill you tap to pick one option. */
export function ChoiceChip({ active, onClick, children, style }: { active: boolean; onClick: () => void; children: ReactNode; style?: CSSProperties }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="press"
      aria-pressed={active}
      style={{
        padding: '7px 13px', borderRadius: 'var(--r-pill)', fontSize: 12, fontWeight: 500,
        background: active ? 'var(--accent-soft)' : 'var(--surface-tint)',
        color: active ? 'var(--accent)' : 'var(--text-secondary)',
        border: `1.5px solid ${active ? 'var(--accent)' : 'transparent'}`,
        ...style,
      }}
    >
      {children}
    </button>
  );
}

/** Re-render once a minute, for countdowns. */
function useMinuteTick(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const iv = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(iv);
  }, []);
  return now;
}

const dueLabel = (days: number) => (days === 0 ? 'Due today' : days === 1 ? 'Due tomorrow' : `Due in ${days} days`);

export const headsUpDays = (d: AppData): number => {
  const v = d.settings.billHeadsUpDays;
  return typeof v === 'number' && v >= 0 ? v : 2;
};

// ==================== Your usuals (one tap) ====================

export interface Usual { key: string; title: string; amountCents: number; category: string; tag: Transaction['tag']; pot?: Transaction['pot'] }

const norm = (t: string) => t.trim().toLowerCase().replace(/\s+/g, ' ');

/**
 * What you pay most often: the same name and amount, at least twice in the
 * last 90 days. Bills and subscriptions stay out. New users get a few starters.
 */
export function useUsuals(limit = 4): Usual[] {
  const { data } = useStore();
  return useMemo(() => {
    const since = addDays(todayISO(), -90);
    const groups = new Map<string, Usual & { count: number; last: string }>();
    for (const t of data.transactions) {
      if (t.amountCents >= 0 || t.recurring || t.date < since || !t.title.trim()) continue;
      const key = `${norm(t.title)}|${Math.abs(t.amountCents)}`;
      const g = groups.get(key);
      if (g) {
        g.count += 1;
        if (t.date >= g.last) { g.last = t.date; g.category = t.category; g.tag = t.tag; g.pot = t.pot; }
      } else {
        groups.set(key, { key, title: t.title.trim(), amountCents: Math.abs(t.amountCents), category: t.category, tag: t.tag, pot: t.pot, count: 1, last: t.date });
      }
    }
    const learned = [...groups.values()]
      .filter((g) => g.count >= 2)
      .sort((a, b) => b.count - a.count || b.last.localeCompare(a.last))
      .slice(0, limit)
      .map(({ count: _c, last: _l, ...u }) => u);
    if (learned.length >= 3) return learned;
    const seen = new Set(learned.map((u) => norm(u.title)));
    const starters = QUICK_PRESETS
      .filter((p) => !seen.has(norm(p.title)))
      .map((p) => ({ key: `preset-${p.title}`, title: p.title, amountCents: p.amountCents, category: p.category, tag: p.tag }));
    return [...learned, ...starters].slice(0, Math.max(3, learned.length));
  }, [data.transactions, limit]);
}

/** Adds a usual right away, with undo. */
export function useAddUsual(): (u: Usual) => void {
  const { data, update } = useStore();
  const toast = useToast();
  return (u: Usual) => {
    const potOn = u.pot === 'outing' && (data.settings.outingPotCents ?? 0) > 0;
    const tx: Transaction = {
      id: uid(), date: todayISO(), title: u.title, amountCents: -u.amountCents, category: u.category, tag: u.tag,
      ...(potOn ? { pot: 'outing' as const } : {}),
    };
    hapticSuccess();
    update((d) => { d.transactions.push(tx); });
    toast(`${u.title} · ${money(u.amountCents, data.profile.currency)}${potOn ? ' from the going-out pot' : ''}`, () => {
      update((d) => { d.transactions = d.transactions.filter((x) => x.id !== tx.id); });
    });
  };
}

export function UsualsRow({ onOther }: { onOther: () => void }) {
  const { data } = useStore();
  const usuals = useUsuals();
  const add = useAddUsual();
  const cur = data.profile.currency;
  return (
    <div className="lr-usuals" style={{ display: 'flex', gap: 8, overflowX: 'auto', paddingBottom: 2, scrollbarWidth: 'none' }}>
      {usuals.map((u) => (
        <motion.button
          key={u.key}
          whileTap={{ scale: 0.95 }}
          transition={springSoft}
          onClick={() => add(u)}
          className="card press"
          aria-label={`Add ${u.title}, ${money(u.amountCents, cur)}`}
          style={{ display: 'flex', alignItems: 'center', gap: 7, padding: '8px 14px', borderRadius: 'var(--r-pill)', fontSize: 12, fontWeight: 500, cursor: 'pointer', flexShrink: 0, whiteSpace: 'nowrap' }}
        >
          <Icon name="Plus" size={13} style={{ color: 'var(--sand)' }} />
          {u.title}
          <span className="num" style={{ color: 'var(--text-muted)', fontWeight: 400 }}>{money(u.amountCents, cur)}</span>
        </motion.button>
      ))}
      <motion.button
        whileTap={{ scale: 0.95 }}
        transition={springSoft}
        onClick={onOther}
        className="press"
        style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '8px 14px', borderRadius: 'var(--r-pill)', fontSize: 12, fontWeight: 500, flexShrink: 0, background: 'var(--surface-tint)', color: 'var(--text-secondary)' }}
      >
        Something else
      </motion.button>
    </div>
  );
}

// ==================== Bills: heads-up and list ====================

/** Bills coming up soon, at the top of Money. "Paid" quiets one for this month. */
export function BillHeadsUp() {
  const { data, update } = useStore();
  const toast = useToast();
  const days = headsUpDays(data);
  const due = days > 0 ? upcomingBills(data, days) : [];
  const cur = data.profile.currency;
  if (due.length === 0) return null;

  const markPaid = (id: string, month: string) => {
    const bill = data.fixedBills.find((b) => b.id === id);
    if (!bill) return;
    const before = bill.paidMonth;
    hapticSuccess();
    update((d) => { const b = d.fixedBills.find((x) => x.id === id); if (b) b.paidMonth = month; });
    toast(`${bill.name} marked paid`, () => {
      update((d) => { const b = d.fixedBills.find((x) => x.id === id); if (b) b.paidMonth = before; });
    });
  };

  return (
    <Card style={{ padding: '6px 6px', borderLeft: '3px solid var(--sand)' }}>
      <AnimatePresence initial={false}>
        {due.map((b, i) => (
          <motion.div
            key={b.id}
            layout
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, x: 24, transition: { duration: 0.16 } }}
            transition={springSnappy}
            style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 12px', borderTop: i > 0 ? '1px solid var(--line)' : 'none' }}
          >
            <span style={{ width: 34, height: 34, borderRadius: 'var(--r-sm)', flexShrink: 0, background: 'var(--sand-soft)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="CalendarCheck" size={16} style={{ color: 'var(--sand)' }} />
            </span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <p style={{ fontSize: 14, fontWeight: 500 }}>{b.name} <span className="num" style={{ color: 'var(--text-secondary)', fontWeight: 400 }}>· {money(b.amountCents, cur)}</span></p>
              <p style={{ fontSize: 12, color: b.daysUntil === 0 ? 'var(--warn)' : 'var(--text-muted)' }}>{dueLabel(b.daysUntil)}</p>
            </div>
            <Button variant="ghost" onClick={() => markPaid(b.id, b.date.slice(0, 7))} style={{ padding: '6px 12px', fontSize: 12 }}>
              <Icon name="Check" size={13} /> Paid
            </Button>
          </motion.div>
        ))}
      </AnimatePresence>
    </Card>
  );
}

const HEADS_UP_OPTIONS: { v: number; label: string }[] = [
  { v: 0, label: 'Off' }, { v: 1, label: '1 day' }, { v: 2, label: '2 days' }, { v: 3, label: '3 days' }, { v: 7, label: 'A week' },
];

export function BillsCard() {
  const { data, update } = useStore();
  const toast = useToast();
  const cur = data.profile.currency;
  const [editing, setEditing] = useState<FixedBill | null>(null);
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [day, setDay] = useState('');
  const days = headsUpDays(data);

  const bills = [...data.fixedBills].sort((a, b) => {
    const da = a.dayOfMonth ? nextBillDate(a.dayOfMonth).daysUntil : 99;
    const db = b.dayOfMonth ? nextBillDate(b.dayOfMonth).daysUntil : 99;
    return da - db;
  });
  const total = data.fixedBills.reduce((s, b) => s + Math.max(0, b.amountCents), 0);

  const openNew = () => { setEditing({ id: '', name: '', amountCents: 0 }); setName(''); setAmount(''); setDay(''); };
  const openEdit = (b: FixedBill) => { setEditing(b); setName(b.name); setAmount(b.amountCents ? String(b.amountCents / 100) : ''); setDay(b.dayOfMonth ? String(b.dayOfMonth) : ''); };
  const close = () => setEditing(null);

  const save = () => {
    if (!editing) return;
    const c = Math.round((parseFloat(amount.replace(',', '.')) || 0) * 100);
    const dn = parseInt(day, 10);
    if (!name.trim() || c <= 0) return;
    const dayOfMonth = Number.isFinite(dn) && dn >= 1 && dn <= 31 ? dn : undefined;
    update((d) => {
      const existing = editing.id ? d.fixedBills.find((x) => x.id === editing.id) : undefined;
      if (existing) {
        existing.name = name.trim(); existing.amountCents = c; existing.dayOfMonth = dayOfMonth;
      } else {
        d.fixedBills.push({ id: uid(), name: name.trim(), amountCents: c, dayOfMonth });
      }
    });
    close();
    toast(editing.id ? 'Bill updated' : `${name.trim()} added`);
  };

  const remove = () => {
    if (!editing?.id) return;
    const removed = data.fixedBills.find((x) => x.id === editing.id);
    if (!removed) return;
    update((d) => { d.fixedBills = d.fixedBills.filter((x) => x.id !== removed.id); });
    close();
    toast(`Removed "${removed.name}"`, () => { update((d) => { d.fixedBills.push(removed); }); });
  };

  return (
    <Card style={{ padding: 20 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
        <p style={{ fontSize: 15, fontWeight: 500 }}>Bills</p>
        <Button variant="ghost" onClick={openNew} style={{ padding: '6px 12px', fontSize: 12 }}><Icon name="Plus" size={13} /> Add bill</Button>
      </div>
      <p style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.5, marginBottom: 12 }}>
        {bills.length
          ? <>Rent, phone, power and the like: <span className="num">{money(total, cur)}</span> a month, already taken out of what's safe to spend.</>
          : 'Add rent, phone, power and the like. The app gives you a heads-up before each one is due.'}
      </p>
      {bills.map((b) => {
        const next = b.dayOfMonth ? nextBillDate(b.dayOfMonth) : null;
        const paid = next && b.paidMonth === next.date.slice(0, 7);
        return (
          <button
            key={b.id}
            type="button"
            onClick={() => openEdit(b)}
            className="press"
            style={{ display: 'flex', alignItems: 'center', gap: 12, width: '100%', textAlign: 'left', padding: '10px 0', borderTop: '1px solid var(--line)' }}
          >
            <div style={{ flex: 1, minWidth: 0 }}>
              <p style={{ fontSize: 14, fontWeight: 500 }}>{b.name}</p>
              <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                {next ? (paid ? `Paid · next on ${prettyDate(nextBillDate(b.dayOfMonth!, addDays(next.date, 1)).date)}` : `${dueLabel(next.daysUntil)} · ${prettyDate(next.date)}`) : 'No day set, so no heads-up'}
              </p>
            </div>
            <span className="num" style={{ fontSize: 14, fontWeight: 500 }}>{money(b.amountCents, cur)}</span>
            <Icon name="Pencil" size={13} style={{ color: 'var(--text-muted)' }} />
          </button>
        );
      })}
      <div style={{ borderTop: '1px solid var(--line)', paddingTop: 12, marginTop: bills.length ? 0 : 4 }}>
        <p style={{ fontSize: 12, fontWeight: 500, marginBottom: 8 }}>Heads-up before a bill</p>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {HEADS_UP_OPTIONS.map((o) => (
            <ChoiceChip key={o.v} active={days === o.v} onClick={() => { hapticTap(); update((d) => { d.settings.billHeadsUpDays = o.v; }); }}>
              {o.label}
            </ChoiceChip>
          ))}
        </div>
        {days > 0 && (
          <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 8, lineHeight: 1.5 }}>
            {data.settings.notificationsEnabled
              ? `Your phone reminds you at 9 in the morning, ${days === 1 ? 'the day before' : days === 7 ? 'a week before' : `${days} days before`}.`
              : 'Shown at the top of Money. Turn on reminders in Settings to get it on your phone too.'}
          </p>
        )}
      </div>

      <Sheet open={!!editing} onClose={close} title={editing?.id ? 'Edit bill' : 'Add a bill'}>
        <Field label="What is it?"><TextInput placeholder="e.g. Rent" value={name} onChange={(e) => setName(e.target.value)} autoFocus={!editing?.id} /></Field>
        <div style={{ display: 'flex', gap: 10 }}>
          <div style={{ flex: 1 }}><Field label={`Amount (${cur})`}><NumberInput placeholder="550" value={amount} onChange={(e) => setAmount(e.target.value)} /></Field></div>
          <div style={{ width: 120 }}><Field label="Day of month"><NumberInput inputMode="numeric" placeholder="1" min={1} max={31} value={day} onChange={(e) => setDay(e.target.value)} /></Field></div>
        </div>
        <Button onClick={save} style={{ width: '100%', justifyContent: 'center', marginTop: 4 }}>{editing?.id ? 'Save' : 'Add bill'}</Button>
        {editing?.id && (
          <Button variant="danger" onClick={remove} style={{ width: '100%', justifyContent: 'center', marginTop: 8 }}><Icon name="Trash" size={14} /> Remove bill</Button>
        )}
      </Sheet>
    </Card>
  );
}

// ==================== Wait a day before buying ====================

export const WAIT_OPTIONS: { hours: number; label: string }[] = [
  { hours: 24, label: 'A day' }, { hours: 72, label: '3 days' }, { hours: 168, label: 'A week' },
];

const readyAt = (w: WantItem) => w.addedAt + w.waitHours * 3_600_000;

const timeLeft = (ms: number): string => {
  const h = Math.ceil(ms / 3_600_000);
  if (h <= 1) return 'under an hour left';
  if (h < 24) return `${h} h left`;
  const dd = Math.round(h / 24);
  return `${dd} day${dd === 1 ? '' : 's'} left`;
};

/** Put something on the waiting list. Returns the new item. */
export function useAddWant(): (w: { name: string; priceCents: number; category: string; waitHours?: number }) => void {
  const { update } = useStore();
  const toast = useToast();
  return ({ name, priceCents, category, waitHours = 24 }) => {
    const item: WantItem = { id: uid(), name: name.trim(), priceCents, category, addedAt: Date.now(), waitHours };
    hapticTap();
    update((d) => { d.wants.push(item); });
    const label = WAIT_OPTIONS.find((o) => o.hours === waitHours)?.label.toLowerCase() ?? 'a day';
    toast(`"${item.name}" can wait ${label}. You'll be asked again.`, () => {
      update((d) => { d.wants = d.wants.filter((x) => x.id !== item.id); });
    });
  };
}

function useDecideWant() {
  const { data, update } = useStore();
  const toast = useToast();
  const cur = data.profile.currency;
  return (w: WantItem, choice: 'bought' | 'skipped') => {
    const tx: Transaction | null = choice === 'bought'
      ? { id: uid(), date: todayISO(), title: w.name, amountCents: -w.priceCents, category: w.category, tag: 'stuff' }
      : null;
    if (choice === 'skipped') hapticSuccess(); else hapticTap();
    update((d) => {
      const x = d.wants.find((y) => y.id === w.id);
      if (x) { x.decided = choice; x.decidedOn = todayISO(); }
      if (tx) d.transactions.push(tx);
    });
    toast(choice === 'bought' ? `Bought ${w.name} · ${money(w.priceCents, cur)}` : `Let go of ${w.name}. ${money(w.priceCents, cur)} stays with you.`, () => {
      update((d) => {
        const x = d.wants.find((y) => y.id === w.id);
        if (x) { delete x.decided; delete x.decidedOn; }
        if (tx) d.transactions = d.transactions.filter((y) => y.id !== tx.id);
      });
    });
  };
}

/** "Still want it?" for things whose wait is over. Sits at the top of Money. */
export function WantsReady() {
  const { data } = useStore();
  const now = useMinuteTick();
  const decide = useDecideWant();
  const cur = data.profile.currency;
  const ready = data.wants.filter((w) => !w.decided && readyAt(w) <= now);
  if (ready.length === 0) return null;
  return (
    <AnimatePresence initial={false}>
      {ready.slice(0, 2).map((w) => {
        const waited = WAIT_OPTIONS.find((o) => o.hours === w.waitHours)?.label.toLowerCase() ?? 'a while';
        return (
          <motion.div key={w.id} layout initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.97, transition: { duration: 0.16 } }} transition={springSnappy}>
            <Card style={{ padding: 18 }}>
              <p style={{ fontSize: 12, fontWeight: 600, letterSpacing: '0.06em', textTransform: 'uppercase', color: 'var(--text-muted)' }}>You waited {waited}</p>
              <p style={{ fontSize: 17, fontWeight: 600, marginTop: 4 }}>Still want {w.name}?</p>
              <p className="num" style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>
                {money(w.priceCents, cur)} <LifeValueHint amountCents={w.priceCents} />
              </p>
              <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
                <Button onClick={() => decide(w, 'bought')} style={{ flex: 1, justifyContent: 'center' }}>Yes, buy it</Button>
                <Button variant="ghost" onClick={() => decide(w, 'skipped')} style={{ flex: 1, justifyContent: 'center' }}>Let it go</Button>
              </div>
            </Card>
          </motion.div>
        );
      })}
    </AnimatePresence>
  );
}

export function WaitListCard() {
  const { data, update } = useStore();
  const toast = useToast();
  const now = useMinuteTick();
  const addWant = useAddWant();
  const cur = data.profile.currency;
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [price, setPrice] = useState('');
  const [wait, setWait] = useState(24);

  const waiting = data.wants.filter((w) => !w.decided).sort((a, b) => readyAt(a) - readyAt(b));
  const keptCents = data.wants.filter((w) => w.decided === 'skipped').reduce((s, w) => s + w.priceCents, 0);
  const keptCount = data.wants.filter((w) => w.decided === 'skipped').length;

  const close = () => { setOpen(false); setName(''); setPrice(''); setWait(24); };
  const add = () => {
    const c = Math.round((parseFloat(price.replace(',', '.')) || 0) * 100);
    if (!name.trim() || c <= 0) return;
    addWant({ name, priceCents: c, category: 'Other', waitHours: wait });
    close();
  };
  const remove = (w: WantItem) => {
    update((d) => { d.wants = d.wants.filter((x) => x.id !== w.id); });
    toast(`Removed "${w.name}"`, () => { update((d) => { d.wants.push(w); }); });
  };

  return (
    <Card style={{ padding: 20 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
        <p style={{ fontSize: 15, fontWeight: 500 }}>Wait before buying</p>
        <Button variant="ghost" onClick={() => setOpen(true)} style={{ padding: '6px 12px', fontSize: 12 }}><Icon name="Plus" size={13} /> Something I want</Button>
      </div>
      <p style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.5, marginBottom: 10 }}>
        Put it here instead of buying it now. When the wait is over, the app asks if you still want it.
      </p>
      {waiting.map((w) => {
        const left = readyAt(w) - now;
        return (
          <div key={w.id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 0', borderTop: '1px solid var(--line)' }}>
            <span style={{ width: 32, height: 32, borderRadius: 'var(--r-sm)', flexShrink: 0, background: 'var(--surface-tint)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="Clock" size={15} style={{ color: 'var(--text-secondary)' }} />
            </span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <p style={{ fontSize: 14, fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{w.name}</p>
              <p style={{ fontSize: 12, color: left <= 0 ? 'var(--accent)' : 'var(--text-muted)' }}>{left <= 0 ? 'Ready to decide' : timeLeft(left)}</p>
            </div>
            <span className="num" style={{ fontSize: 14, fontWeight: 500 }}>{money(w.priceCents, cur)}</span>
            <button type="button" className="icon-btn" aria-label={`Remove ${w.name}`} onClick={() => remove(w)}><Icon name="Trash" size={14} /></button>
          </div>
        );
      })}
      {keptCount > 0 && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: waiting.length ? 8 : 4, padding: '10px 12px', borderRadius: 'var(--r-sm)', background: 'var(--good-soft)' }}>
          <Icon name="Leaf" size={15} style={{ color: 'var(--good)' }} />
          <p style={{ fontSize: 12, color: 'var(--good)', fontWeight: 500 }}>
            Waiting kept <span className="num">{money(keptCents, cur)}</span> with you ({keptCount} thing{keptCount === 1 ? '' : 's'} you let go)
          </p>
        </div>
      )}

      <Sheet open={open} onClose={close} title="Something you want">
        <Field label="What is it?"><TextInput placeholder="e.g. New headphones" value={name} onChange={(e) => setName(e.target.value)} autoFocus /></Field>
        <Field label={`Price (${cur})`}>
          <NumberInput placeholder="80" value={price} onChange={(e) => setPrice(e.target.value)} />
          {price && parseFloat(price) > 0 && <div style={{ marginTop: 6 }}><LifeValueHint amountCents={Math.round(parseFloat(price) * 100)} /></div>}
        </Field>
        <Field label="How long to wait?">
          <div style={{ display: 'flex', gap: 6 }}>
            {WAIT_OPTIONS.map((o) => <ChoiceChip key={o.hours} active={wait === o.hours} onClick={() => setWait(o.hours)} style={{ flex: 1 }}>{o.label}</ChoiceChip>)}
          </div>
        </Field>
        <Button onClick={add} style={{ width: '100%', justifyContent: 'center', marginTop: 4 }}>Wait, then ask me</Button>
      </Sheet>
    </Card>
  );
}

// ==================== Going-out pot ====================

export function OutingPotCard() {
  const { data, update } = useStore();
  const cur = data.profile.currency;
  const pot = outingPot(data);
  const [open, setOpen] = useState(false);
  const [val, setVal] = useState('');
  const set = pot.limit > 0;
  const frac = set ? Math.min(1, pot.spent / pot.limit) : 0;

  const openEdit = () => { setVal(set ? String(pot.limit / 100) : ''); setOpen(true); };
  const save = () => {
    const c = Math.max(0, Math.round((parseFloat(val.replace(',', '.')) || 0) * 100));
    update((d) => { d.settings.outingPotCents = c; });
    setOpen(false);
  };
  const turnOff = () => { update((d) => { d.settings.outingPotCents = 0; }); setOpen(false); };

  return (
    <Card style={{ padding: 20, height: '100%' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span style={{ width: 34, height: 34, borderRadius: 'var(--r-sm)', background: 'var(--sand-soft)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="Trees" size={17} style={{ color: 'var(--sand)' }} />
          </span>
          <div>
            <p style={{ fontSize: 14, fontWeight: 500 }}>Going-out pot</p>
            <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>{set ? 'Fun this month, already paid for' : 'Set money aside for going out'}</p>
          </div>
        </div>
        <button type="button" onClick={openEdit} className="press" style={{ fontSize: 12, color: 'var(--accent)', fontWeight: 500 }}>{set ? 'Change' : 'Set it up'}</button>
      </div>
      {set ? (
        <>
          <p className="num" style={{ fontSize: 26, fontWeight: 600, letterSpacing: '-0.02em', marginTop: 14 }}>
            {money(pot.left, cur)} <span style={{ fontSize: 13, fontWeight: 500, color: 'var(--text-muted)', letterSpacing: 0 }}>left of {money(pot.limit, cur)}</span>
          </p>
          <div style={{ height: 8, borderRadius: 'var(--r-pill)', background: 'var(--surface-tint-strong)', overflow: 'hidden', marginTop: 8 }}>
            <motion.div initial={{ width: 0 }} animate={{ width: `${frac * 100}%` }} transition={{ ...springSnappy, delay: 0.1 }} style={{ height: '100%', borderRadius: 'var(--r-pill)', background: pot.over > 0 ? 'var(--warn)' : 'var(--sand)' }} />
          </div>
          <p style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 8, lineHeight: 1.5 }}>
            {pot.over > 0
              ? `${money(pot.over, cur)} past the pot. That part comes out of your everyday money.`
              : pot.spent === 0
                ? 'Nothing used yet. Go do something: a film, a meal out, a trip somewhere.'
                : 'Spending from the pot does not lower what is safe to spend today.'}
          </p>
        </>
      ) : (
        <p style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 12, lineHeight: 1.5 }}>
          Pick an amount for the month. When you go out, mark the payment as "from the pot" and it won't eat into your daily number.
        </p>
      )}

      <Sheet open={open} onClose={() => setOpen(false)} title="Going-out pot">
        <Field label={`Each month (${cur})`}><NumberInput placeholder="60" value={val} onChange={(e) => setVal(e.target.value)} autoFocus /></Field>
        <p style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.5, marginBottom: 14 }}>
          This money is set aside first, so going out with friends, a film or a day trip never feels like a slip. It starts fresh each month.
        </p>
        <Button onClick={save} style={{ width: '100%', justifyContent: 'center' }}>Save</Button>
        {set && <Button variant="ghost" onClick={turnOff} style={{ width: '100%', justifyContent: 'center', marginTop: 8 }}>Turn the pot off</Button>}
      </Sheet>
    </Card>
  );
}

// ==================== Phone reminders (Android) ====================
// Bill heads-ups use ids 2000-2999, "still want it?" uses 3000-3999.
const BILL_BASE = 2000;
const WANT_BASE = 3000;
// The monthly money check-in: one reminder on the 1st of next month, 10:00.
const CHECKIN_ID = 4001;

/** The next 9:00 heads-up for a bill that is still in the future, or null. */
export const billHeadsUpTime = (b: FixedBill, days: number, now: Date = new Date()): { at: Date; due: string } | null => {
  if (!b.dayOfMonth || days <= 0) return null;
  let from = todayISO();
  for (let i = 0; i < 2; i += 1) {
    const next = nextBillDate(b.dayOfMonth, from);
    const paid = b.paidMonth === next.date.slice(0, 7);
    const at = new Date(`${addDays(next.date, -days)}T09:00:00`);
    if (!paid && at.getTime() > now.getTime()) return { at, due: next.date };
    from = addDays(next.date, 1);
  }
  return null;
};

export async function syncMoneyNotifications(data: AppData): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    const pending = await LocalNotifications.getPending();
    const ours = pending.notifications.filter((n) => (n.id >= BILL_BASE && n.id < WANT_BASE + 1000) || n.id === CHECKIN_ID).map((n) => ({ id: n.id }));
    if (ours.length) await LocalNotifications.cancel({ notifications: ours });
  } catch {
    return;
  }
  if (!data.settings.notificationsEnabled) return;
  try {
    const perm = await LocalNotifications.checkPermissions();
    if (perm.display !== 'granted') return;
  } catch {
    return;
  }

  const cur = data.profile.currency;
  const days = headsUpDays(data);
  const notifications: Parameters<typeof LocalNotifications.schedule>[0]['notifications'] = [];
  // Nothing from a part you switched off in Settings > What you use.
  const billsOn = featureOn(data, 'money.bills');
  const wantsOn = featureOn(data, 'money.beforeBuy');
  data.fixedBills.slice(0, 900).forEach((b, i) => {
    if (!billsOn) return;
    const h = billHeadsUpTime(b, days);
    if (!h) return;
    notifications.push({
      id: BILL_BASE + i,
      title: `${b.name} is due ${days === 1 ? 'tomorrow' : `in ${days} days`}`,
      body: `${money(b.amountCents, cur)} on ${prettyDate(h.due)}. Nothing to do now, just so you know.`,
      schedule: { at: afterQuiet(data, h.at), allowWhileIdle: true },
    });
  });
  const now = Date.now();
  data.wants.filter((w) => !w.decided).slice(0, 900).forEach((w, i) => {
    if (!wantsOn) return;
    const at = readyAt(w);
    if (at <= now) return;
    notifications.push({
      id: WANT_BASE + i,
      title: `Still want ${w.name}?`,
      body: 'Your wait is over. Open Money to buy it or let it go.',
      schedule: { at: afterQuiet(data, new Date(at)), allowWhileIdle: true },
    });
  });
  if (featureOn(data, 'money.checkin')) {
    const first = new Date();
    first.setMonth(first.getMonth() + 1, 1);
    first.setHours(10, 0, 0, 0);
    notifications.push({
      id: CHECKIN_ID,
      title: 'Your five-minute money check-in',
      body: 'A new month. Look at last month, your bills, and pick one line for this one.',
      schedule: { at: afterQuiet(data, first), allowWhileIdle: true },
    });
  }
  if (!notifications.length) return;
  try {
    await LocalNotifications.schedule({ notifications });
  } catch {
    // ignore schedule errors on unsupported emulators
  }
}
