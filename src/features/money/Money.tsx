import { AnimatePresence, motion } from 'framer-motion';
import { useState } from 'react';
import { useStore } from '../../lib/store';
import { useToast } from '../../ui/Toast';
import {
  budgetTotals, daysLeftInMonth, daysToPayday, safeToSpend, spentInCategory, totalIncomeThisMonth, totalSpentThisMonth, txThisMonth,
} from '../../lib/selectors';
import { prettyDate, todayISO } from '../../lib/date';
import { money, uid } from '../../lib/format';
import { Button, Card, Chip, EmptyState, Icon, colorVar } from '../../ui/bits';
import { AnimatedNumber, Shimmer } from '../../ui/Animate';
import { Stagger, StaggerItem, springSnappy } from '../../ui/motion';
import { Field, NumberInput, Select, Sheet, TextInput } from '../../ui/Sheet';
import { useAddEffect } from '../../lib/useAddEffect';
import { VelocityCard, SubscriptionRadar, BinsCard, SnowballCard, ExperienceRatioCard, NoSpendCard, QuickCashRow, LifeValueSettingsRow, LifeValueHint } from './MoneyEngine';
import type { Budget, Transaction } from '../../types';

const CATEGORY_COLORS: Record<string, string> = {
  Groceries: 'accent', 'Eating out': 'sand', Transport: 'good', Home: 'accent', Health: 'good', Fun: 'warn',
};
const FALLBACK_CATEGORIES = ['Groceries', 'Eating out', 'Transport', 'Home', 'Health', 'Fun', 'Other'];

export function Money() {
  const { data, update } = useStore();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState(() => data.budgets[0]?.category ?? 'Groceries');
  const [tag, setTag] = useState<'stuff' | 'experience'>('stuff');

  const [budgetsOpen, setBudgetsOpen] = useState(false);
  const [budgetDrafts, setBudgetDrafts] = useState<{ category: string; limit: string }[]>([]);
  const [newCat, setNewCat] = useState('');
  const [newCatLimit, setNewCatLimit] = useState('');

  const openBudgetsEditor = () => {
    setBudgetDrafts(data.budgets.map((b) => ({ category: b.category, limit: String(Math.round(b.limitCents / 100)) })));
    setNewCat('');
    setNewCatLimit('');
    setBudgetsOpen(true);
  };

  const saveBudgets = () => {
    const next: Budget[] = budgetDrafts
      .map((b) => ({
        category: b.category.trim(),
        limitCents: Math.max(0, Math.round((parseFloat(b.limit) || 0) * 100)),
      }))
      .filter((b) => b.category.length > 0);
    if (next.length === 0) return;
    update((d) => { d.budgets = next; });
    setBudgetsOpen(false);
    toast('Budgets updated');
  };

  const addBudgetCategory = () => {
    const name = newCat.trim();
    const limit = parseFloat(newCatLimit) || 0;
    if (!name || budgetDrafts.some((b) => b.category.toLowerCase() === name.toLowerCase())) return;
    setBudgetDrafts((prev) => [...prev, { category: name, limit: String(Math.max(0, limit)) }]);
    setNewCat('');
    setNewCatLimit('');
  };

  const removeTx = (id: string) => {
    const removed = data.transactions.find((x) => x.id === id);
    if (!removed) return;
    update((d) => { d.transactions = d.transactions.filter((x) => x.id !== id); });
    toast(`Deleted "${removed.title}"`, () => {
      update((d) => { d.transactions.push(removed); });
    });
  };

  useAddEffect((t) => { if (t === 'expense') setOpen(true); });

  const currency = data.profile.currency;
  const spent = totalSpentThisMonth(data);
  const income = totalIncomeThisMonth(data);
  const budget = budgetTotals(data);
  const hasBudgets = data.budgets.some((b) => b.limitCents > 0);
  const leftValue = hasBudgets ? budget.remaining : income - spent;
  const daysLeft = daysLeftInMonth();
  const paydayDays = daysToPayday(data);
  const safe = Math.max(0, safeToSpend(data));
  const categories = data.budgets.map((b) => ({
    ...b, spent: spentInCategory(data, b.category), color: CATEGORY_COLORS[b.category] ?? 'accent',
  }));
  const tx = [...txThisMonth(data)].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 8);

  const addExpense = () => {
    const v = parseFloat(amount);
    if (!title.trim() || !v || v <= 0) return;
    const newTx: Transaction = {
      id: uid(), date: todayISO(), title: title.trim(),
      amountCents: -Math.round(v * 100), category, tag,
    };
    update((d) => { d.transactions.push(newTx); });
    setOpen(false); setTitle(''); setAmount(''); setCategory('Groceries'); setTag('stuff');
    toast(`Added ${money(-newTx.amountCents, currency)} · ${category}`, () => {
      update((d) => { d.transactions = d.transactions.filter((t) => t.id !== newTx.id); });
    });
  };

  return (
    <div style={{ maxWidth: 'var(--content-max)', margin: '0 auto' }}>
      <Stagger style={{ display: 'flex', flexDirection: 'column', gap: 'var(--page-gap)' }}>
        <StaggerItem>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: 10 }}>
            <div>
              <p className="eyebrow">Money</p>
              <h1 style={{ fontSize: 26, fontWeight: 500, letterSpacing: '-0.02em' }}>Calm about your cash</h1>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 6 }}>
              <Button variant="ghost" onClick={() => setOpen(true)}>
                <Icon name="Plus" size={15} /> Add expense
              </Button>
              <LifeValueSettingsRow />
            </div>
          </div>
        </StaggerItem>

        {/* Quick cash presets */}
        <StaggerItem>
          <QuickCashRow />
        </StaggerItem>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 14 }}>
          {/* Safe to spend hero */}
          <StaggerItem style={{ height: '100%' }}>
            <Shimmer style={{
              borderRadius: 'var(--r-lg)', padding: 22, background: 'var(--hero-grad)',
              boxShadow: 'var(--shadow-card)', height: '100%',
            }}>
              <div style={{ position: 'absolute', top: -50, right: -30, width: 170, height: 170, borderRadius: '50%', background: 'radial-gradient(circle, var(--hero-glow), transparent 68%)', opacity: 0.5 }} />
              <p style={{ fontSize: 11, letterSpacing: '0.07em', textTransform: 'uppercase', color: 'var(--text-on-dark-secondary)' }}>Safe to spend today</p>
              <p className="num voice" style={{ fontSize: 44, fontWeight: 500, color: '#fff', marginTop: 4, letterSpacing: '-0.02em' }}>
                <AnimatedNumber value={safe / 100} currency={currency} />
              </p>
              <p style={{ fontSize: 12.5, color: 'var(--text-on-dark-secondary)', marginTop: 2 }}>{daysLeft} day{daysLeft === 1 ? '' : 's'} left this month · {paydayDays}d to payday</p>
              <div style={{ display: 'flex', gap: 20, marginTop: 18 }}>
                <div>
                  <p style={{ fontSize: 10.5, color: 'var(--text-on-dark-secondary)' }}>Spent</p>
                  <p className="num" style={{ fontSize: 16, fontWeight: 500, color: '#fff' }}>
                    <AnimatedNumber value={spent / 100} currency={currency} />
                  </p>
                </div>
                <div>
                  <p style={{ fontSize: 10.5, color: 'var(--text-on-dark-secondary)' }}>Income</p>
                  <p className="num" style={{ fontSize: 16, fontWeight: 500, color: '#fff' }}>
                    <AnimatedNumber value={income / 100} currency={currency} />
                  </p>
                </div>
                <div>
                  <p style={{ fontSize: 10.5, color: 'var(--text-on-dark-secondary)' }}>{hasBudgets ? 'Budget left' : 'Left this month'}</p>
                  <p className="num" style={{ fontSize: 16, fontWeight: 500, color: leftValue < 0 ? '#f0a89d' : '#fff' }}>
                    <AnimatedNumber value={leftValue / 100} currency={currency} />
                  </p>
                </div>
              </div>
            </Shimmer>
          </StaggerItem>

          {/* Budget overview */}
          <StaggerItem>
            <Card style={{ padding: 20, height: '100%' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
                <p style={{ fontSize: 14, fontWeight: 500 }}>Category budgets</p>
                <button type="button" onClick={openBudgetsEditor} className="press" style={{ fontSize: 12.5, color: 'var(--accent)', fontWeight: 500 }}>
                  Edit budgets
                </button>
              </div>
              {categories.length === 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 10 }}>
                  <p style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.55 }}>
                    No limits yet. Give groceries or eating out a monthly limit and you'll see how close you are at a glance.
                  </p>
                  <Button onClick={openBudgetsEditor}><Icon name="Plus" size={14} /> Set a limit</Button>
                </div>
              )}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--page-gap)' }}>
                {categories.map((c) => {
                  const frac = Math.min(1, c.limitCents ? c.spent / c.limitCents : 0);
                  const over = c.spent > c.limitCents;
                  return (
                    <div key={c.category}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 5 }}>
                        <span style={{ fontSize: 12.5, fontWeight: 500 }}>{c.category}</span>
                        <span className="num" style={{ fontSize: 11.5, color: over ? 'var(--bad)' : 'var(--text-muted)' }}>
                          {money(c.spent, currency)} / {money(c.limitCents, currency)}
                        </span>
                      </div>
                      <div style={{ height: 6, borderRadius: 99, background: 'var(--surface-tint-strong)', overflow: 'hidden' }}>
                        <motion.div
                          initial={{ width: 0 }}
                          animate={{ width: `${frac * 100}%` }}
                          transition={{ ...springSnappy, delay: 0.1 }}
                          style={{ height: '100%', borderRadius: 99, background: over ? 'var(--bad)' : colorVar(c.color) }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </Card>
          </StaggerItem>
        </div>

        {/* Transactions */}
        <StaggerItem>
          <Card style={{ padding: '8px 8px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 14px 8px' }}>
              <p style={{ fontSize: 14, fontWeight: 500 }}>Recent activity</p>
              <Chip>This month</Chip>
            </div>
            {tx.length === 0 ? (
              <EmptyState icon="Wallet" title="No activity yet" body="Add your first expense to see where your money goes." action={<Button onClick={() => setOpen(true)}>Add expense</Button>} />
            ) : (
              <AnimatePresence initial={false}>
              {tx.map((t, i) => {
                const isIncome = t.amountCents > 0;
                return (
                  <motion.div
                    key={t.id}
                    layout
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, x: 24, transition: { duration: 0.16 } }}
                    transition={{ ...springSnappy, delay: i * 0.03 }}
                    style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 14px', borderBottom: i < tx.length - 1 ? '1px solid var(--line)' : 'none' }}
                  >
                    <span style={{
                      width: 36, height: 36, borderRadius: 12, flexShrink: 0,
                      background: isIncome ? 'var(--good-soft)' : 'var(--surface-tint-strong)',
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                    }}>
                      <Icon name={isIncome ? 'TrendingUp' : 'Wallet'} size={16} style={{ color: isIncome ? 'var(--good)' : 'var(--text-secondary)' }} />
                    </span>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <p style={{ fontSize: 13.5, fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {t.title}{t.tag === 'experience' && <span style={{ color: 'var(--sand)', fontSize: 11, marginLeft: 6 }}>◦ exp</span>}
                      </p>
                      <p style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{t.category} · {prettyDate(t.date)}</p>
                    </div>
                    <span className="num" style={{ fontSize: 13.5, fontWeight: 500, color: isIncome ? 'var(--good)' : 'var(--text)' }}>
                      {isIncome ? '+' : ''}{money(t.amountCents, currency)}
                    </span>
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label={`Delete ${t.title}`}
                      onClick={() => removeTx(t.id)}
                    >
                      <Icon name="Trash" size={14} />
                    </button>
                  </motion.div>
                );
              })}
              </AnimatePresence>
            )}
          </Card>
        </StaggerItem>

        {/* Financial peace engine: velocity, no-spend, ratio, radar */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 14 }}>
          <StaggerItem><VelocityCard /></StaggerItem>
          <StaggerItem><NoSpendCard /></StaggerItem>
          <StaggerItem><ExperienceRatioCard /></StaggerItem>
          <StaggerItem><SubscriptionRadar /></StaggerItem>
        </div>

        {/* Bins + snowball */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 14 }}>
          <StaggerItem><BinsCard /></StaggerItem>
          <StaggerItem><SnowballCard /></StaggerItem>
        </div>
      </Stagger>

      <Sheet open={open} onClose={() => { setOpen(false); setTitle(''); setAmount(''); setCategory('Groceries'); setTag('stuff'); }} title="Add expense">
        <Field label="What was it for?">
          <TextInput placeholder="e.g. Weekly shop" value={title} onChange={(e) => setTitle(e.target.value)} autoFocus />
        </Field>
        <Field label="Amount">
          <NumberInput placeholder="0.00" value={amount} onChange={(e) => setAmount(e.target.value)} />
          {amount && parseFloat(amount) > 0 && (
            <div style={{ marginTop: 6 }}>
              <LifeValueHint amountCents={Math.round(parseFloat(amount) * 100)} />
            </div>
          )}
        </Field>
        <Field label="Category">
          <Select value={category} onChange={(e) => setCategory(e.target.value)}>
            {(data.budgets.length ? data.budgets.map((b) => b.category) : FALLBACK_CATEGORIES).map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </Select>
        </Field>
        <Field label="Is this stuff, or an experience?">
          <div style={{ display: 'flex', gap: 8 }}>
            {([['stuff', 'Stuff'], ['experience', 'Experience']] as const).map(([v, label]) => (
              <button
                key={v}
                onClick={() => setTag(v)}
                className="press"
                style={{
                  flex: 1, padding: '9px 0', borderRadius: 'var(--r-sm)', fontSize: 13, fontWeight: 500,
                  background: tag === v ? (v === 'stuff' ? 'var(--surface-tint-strong)' : 'var(--sand-soft)') : 'var(--surface-tint)',
                  color: tag === v ? (v === 'stuff' ? 'var(--text)' : 'var(--sand)') : 'var(--text-muted)',
                  border: tag === v ? `1.5px solid ${v === 'stuff' ? 'var(--line-strong)' : 'var(--sand)'}` : '1.5px solid transparent',
                }}
              >
                {label}
              </button>
            ))}
          </div>
        </Field>
        <Button onClick={addExpense} style={{ width: '100%', justifyContent: 'center', marginTop: 6 }}>Add expense</Button>
      </Sheet>

      <Sheet open={budgetsOpen} onClose={() => setBudgetsOpen(false)} title="Edit category budgets">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 14 }}>
          {budgetDrafts.map((b, idx) => (
            <div key={`${b.category}-${idx}`} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ flex: 1, fontSize: 13.5, fontWeight: 500 }}>{b.category}</span>
              <NumberInput
                style={{ width: 110 }}
                value={b.limit}
                onChange={(e) => {
                  const v = e.target.value;
                  setBudgetDrafts((prev) => prev.map((x, i) => (i === idx ? { ...x, limit: v } : x)));
                }}
                aria-label={`${b.category} monthly limit`}
              />
              {budgetDrafts.length > 1 && (
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={`Remove ${b.category}`}
                  onClick={() => setBudgetDrafts((prev) => prev.filter((_, i) => i !== idx))}
                >
                  <Icon name="Trash" size={14} />
                </button>
              )}
            </div>
          ))}
        </div>
        <div style={{ display: 'flex', gap: 8, paddingTop: 10, borderTop: '1px solid var(--line)', marginBottom: 14 }}>
          <TextInput placeholder="New category" value={newCat} onChange={(e) => setNewCat(e.target.value)} style={{ flex: 1 }} />
          <NumberInput placeholder={currency} value={newCatLimit} onChange={(e) => setNewCatLimit(e.target.value)} style={{ width: 92 }} />
          <Button variant="ghost" onClick={addBudgetCategory}><Icon name="Plus" size={14} /></Button>
        </div>
        <Button onClick={saveBudgets} style={{ width: '100%', justifyContent: 'center' }}>Save budgets</Button>
      </Sheet>
    </div>
  );
}
