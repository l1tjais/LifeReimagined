// Income > Earning: what came in this month, what you expect, when payday is,
// and a quick way to add money that came in (pay, a side job, something sold).
import { AnimatePresence, motion } from 'framer-motion';
import { useState } from 'react';
import { useStore } from '../../lib/store';
import { useToast } from '../../ui/Toast';
import { money, uid } from '../../lib/format';
import { prettyDate, todayISO } from '../../lib/date';
import { daysToPayday, totalIncomeThisMonth, txThisMonth } from '../../lib/selectors';
import { Button, Card, Icon, Toggle } from '../../ui/bits';
import { springSnappy } from '../../ui/motion';
import { Field, NumberInput, Sheet, TextInput } from '../../ui/Sheet';
import { hapticSuccess } from '../../lib/native';

export function EarningCard() {
  const { data, update } = useStore();
  const toast = useToast();
  const currency = data.profile.currency;
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [monthly, setMonthly] = useState(false);

  const got = totalIncomeThisMonth(data);
  const expected = data.profile.monthlyIncomeCents || 0;
  const days = daysToPayday(data);
  const inThisMonth = txThisMonth(data).filter((t) => t.amountCents > 0).sort((a, b) => b.date.localeCompare(a.date));
  const frac = expected > 0 ? Math.min(1, got / expected) : 0;

  const close = () => { setOpen(false); setTitle(''); setAmount(''); setMonthly(false); };
  const add = () => {
    const cents = Math.round((parseFloat(amount.replace(',', '.')) || 0) * 100);
    if (cents <= 0) return;
    const tx = { id: uid(), date: todayISO(), title: title.trim() || 'Income', amountCents: cents, category: 'Income', recurring: monthly ? 'monthly' as const : undefined };
    update((d) => { d.transactions.push(tx); });
    hapticSuccess();
    close();
    toast(`+${money(cents, currency)} came in`, () => update((d) => { d.transactions = d.transactions.filter((x) => x.id !== tx.id); }));
  };

  return (
    <Card style={{ padding: 20 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
        <div>
          <p style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-muted)' }}>Came in this month</p>
          <p className="num" style={{ fontSize: 28, fontWeight: 680, letterSpacing: '-0.02em', marginTop: 2 }}>{money(got, currency)}</p>
        </div>
        <Button variant="ghost" onClick={() => setOpen(true)}><Icon name="Plus" size={15} /> Add income</Button>
      </div>
      {expected > 0 && (
        <>
          <div style={{ height: 8, borderRadius: 'var(--r-pill)', background: 'var(--surface-tint-strong)', overflow: 'hidden', marginTop: 12 }}>
            <motion.div initial={{ width: 0 }} animate={{ width: `${frac * 100}%` }} transition={springSnappy}
              style={{ height: '100%', borderRadius: 'var(--r-pill)', background: 'var(--good)' }} />
          </div>
          <p style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 8 }}>
            {got >= expected ? 'Everything you expect this month is in.' : `${money(expected - got, currency)} still to come of ${money(expected, currency)}`}
            {' · '}{days === 0 ? 'payday today' : `payday in ${days} day${days === 1 ? '' : 's'}`}
          </p>
        </>
      )}
      {inThisMonth.length > 0 && (
        <div style={{ marginTop: 12 }}>
          <AnimatePresence initial={false}>
            {inThisMonth.slice(0, 4).map((t, i, list) => (
              <motion.div key={t.id} layout initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 0', borderBottom: i < list.length - 1 ? '1px solid var(--line)' : 'none' }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <p style={{ fontSize: 14, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.title}</p>
                  <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>{prettyDate(t.date)}{t.recurring === 'monthly' ? ' · every month' : ''}</p>
                </div>
                <span className="num" style={{ fontSize: 14, fontWeight: 600, color: 'var(--good)' }}>+{money(t.amountCents, currency)}</span>
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      )}
      {expected === 0 && inThisMonth.length === 0 && (
        <p style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 10, lineHeight: 1.5 }}>
          Add your pay when it lands, or set what you usually earn in Settings under Profile.
        </p>
      )}

      <Sheet open={open} onClose={close} title="Add income">
        <Field label="Amount"><NumberInput value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="e.g. 1200" autoFocus /></Field>
        <Field label="What was it?"><TextInput value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Pay, side job, sold a bike" /></Field>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, margin: '4px 0 12px' }}>
          <span style={{ fontSize: 14, color: 'var(--text-secondary)' }}>Comes every month</span>
          <Toggle checked={monthly} onChange={setMonthly} label="Comes every month" />
        </div>
        <Button onClick={add} style={{ width: '100%', justifyContent: 'center' }}>Add income</Button>
      </Sheet>
    </Card>
  );
}
