import { AnimatePresence, motion } from 'framer-motion';
import { useState } from 'react';
import { useStore } from '../../lib/store';
import { useToast } from '../../ui/Toast';
import {
  budgetTotals, daysLeftInMonth, monthlySafeSummary, outingPot, daysToPayday, safeToSpend, spentInCategory, totalIncomeThisMonth, totalSpentThisMonth, txThisMonth,
} from '../../lib/selectors';
import { prettyDate, todayISO } from '../../lib/date';
import { money, uid } from '../../lib/format';
import { Button, Card, Chip, EmptyState, Icon, Toggle, colorVar } from '../../ui/bits';
import { AnimatedNumber } from '../../ui/Animate';
import { NestedRings } from '../home/TodayFocus';
import { Fold, FoldLabel } from '../../ui/Fold';
import { Stagger, StaggerItem, springSnappy } from '../../ui/motion';
import { Field, NumberInput, Sheet, TextInput } from '../../ui/Sheet';
import { useAddEffect } from '../../lib/useAddEffect';
import { VelocityCard, SubscriptionRadar, BinsCard, SnowballCard, ExperienceRatioCard, NoSpendCard, LifeValueSettingsRow, LifeValueHint } from './MoneyEngine';
import { BillHeadsUp, BillsCard, ChoiceChip, OutingPotCard, UsualsRow, WaitListCard, WantsReady, useAddUsual, useAddWant, useUsuals } from './MoneyPlus';
import type { Budget, Transaction } from '../../types';

const CATEGORY_COLORS: Record<string, string> = {
  Groceries: 'accent', 'Eating out': 'sand', Transport: 'good', Home: 'accent', Health: 'good', Fun: 'warn',
};
const FALLBACK_CATEGORIES = ['Groceries', 'Eating out', 'Transport', 'Home', 'Health', 'Fun', 'Other'];

export function Money() {
  const { data, update } = useStore();
  const toast = useToast();
  const [showAllTx, setShowAllTx] = useState(false);
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  // The first choice in the list, so what's saved always matches what's shown.
  const defaultCategory = data.budgets[0]?.category ?? FALLBACK_CATEGORIES[0];
  const [category, setCategory] = useState(defaultCategory);
  const [tag, setTag] = useState<'stuff' | 'experience'>('stuff');
  const [fromPot, setFromPot] = useState(false);
  const usuals = useUsuals();
  const addUsual = useAddUsual();
  const addWant = useAddWant();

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
    // A new category typed in but not yet added with + still counts.
    const pendingName = newCat.trim();
    const pending = pendingName && !budgetDrafts.some((b) => b.category.toLowerCase() === pendingName.toLowerCase())
      ? [{ category: pendingName, limit: newCatLimit }]
      : [];
    const next: Budget[] = [...budgetDrafts, ...pending]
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
  const safeSummary = monthlySafeSummary(data);
  const safeRing = safeSummary.limit > 0 ? Math.max(0, safeSummary.remaining) / safeSummary.limit : 0;
  const categories = data.budgets.map((b) => ({
    ...b, spent: spentInCategory(data, b.category), color: CATEGORY_COLORS[b.category] ?? 'accent',
  }));
  const tx = [...txThisMonth(data)].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 8);

  const pot = outingPot(data);
  const potSet = pot.limit > 0;
  const resetSheet = () => { setOpen(false); setTitle(''); setAmount(''); setCategory(defaultCategory); setTag('stuff'); setFromPot(false); };
  const amountCents = Math.round((parseFloat(amount.replace(',', '.')) || 0) * 100);
  const sheetCategories = data.budgets.length ? data.budgets.map((b) => b.category) : FALLBACK_CATEGORIES;

  const addExpense = () => {
    if (amountCents <= 0) return;
    const usePot = potSet && fromPot;
    const newTx: Transaction = {
      id: uid(), date: todayISO(), title: title.trim() || category,
      amountCents: -amountCents, category, tag,
      ...(usePot ? { pot: 'outing' as const } : {}),
    };
    update((d) => { d.transactions.push(newTx); });
    resetSheet();
    toast(`Added ${money(-newTx.amountCents, currency)} · ${usePot ? 'from the going-out pot' : category}`, () => {
      update((d) => { d.transactions = d.transactions.filter((t) => t.id !== newTx.id); });
    });
  };

  const waitFirst = () => {
    if (amountCents <= 0) return;
    addWant({ name: title.trim() || category, priceCents: amountCents, category });
    resetSheet();
  };

  const waitingCount = data.wants.filter((w) => !w.decided).length;
  const billCount = data.fixedBills.length;

  return (
    <div style={{ maxWidth: 'var(--content-max)', margin: '0 auto' }}>
      <Stagger style={{ display: 'flex', flexDirection: 'column', gap: 'var(--page-gap)' }}>
        <StaggerItem>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: 10 }}>
            <div>
              <p className="eyebrow">{new Date().toLocaleDateString(undefined, { month: 'long' })}</p>
              <h1 className="lr-page-title">Money</h1>
            </div>
            <Button variant="ghost" onClick={() => setOpen(true)}>
              <Icon name="Plus" size={15} /> Add expense
            </Button>
          </div>
        </StaggerItem>

        {/* What needs you: a bill coming up, or something you waited on */}
        <BillHeadsUp />
        <WantsReady />

        {/* Your usual payments: one tap adds one */}
        <StaggerItem>
          <UsualsRow onOther={() => setOpen(true)} />
        </StaggerItem>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 14 }}>
          {/* Safe to spend hero */}
          <StaggerItem style={{ height: '100%' }}>
            <Card style={{ padding: 20, height: '100%' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
                <NestedRings rings={[{ key: 'safe', value: safeRing, color: 'var(--ring-money)' }]} size={96} stroke={12} />
                <div style={{ minWidth: 0 }}>
                  <p style={{ fontSize: 12.5, fontWeight: 500, color: 'var(--text-muted)' }}>Safe to spend today</p>
                  <p className="num" style={{ fontSize: 38, fontWeight: 700, letterSpacing: '-0.03em', lineHeight: 1.1, marginTop: 2 }}>
                    <AnimatedNumber value={safe / 100} currency={currency} />
                  </p>
                  <p style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 2 }}>{daysLeft} day{daysLeft === 1 ? '' : 's'} left · {paydayDays}d to payday</p>
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 10, marginTop: 18, paddingTop: 14, borderTop: '1px solid var(--line)' }}>
                <div>
                  <p style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>Spent</p>
                  <p className="num" style={{ fontSize: 16, fontWeight: 600 }}>
                    <AnimatedNumber value={spent / 100} currency={currency} />
                  </p>
                </div>
                <div>
                  <p style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>Income</p>
                  <p className="num" style={{ fontSize: 16, fontWeight: 600 }}>
                    <AnimatedNumber value={income / 100} currency={currency} />
                  </p>
                </div>
                <div>
                  <p style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{hasBudgets ? 'Budget left' : 'Left this month'}</p>
                  <p className="num" style={{ fontSize: 16, fontWeight: 600, color: leftValue < 0 ? 'var(--bad)' : undefined }}>
                    <AnimatedNumber value={leftValue / 100} currency={currency} />
                  </p>
                </div>
              </div>
            </Card>
          </StaggerItem>
          {potSet && (
            <StaggerItem style={{ height: '100%' }}>
              <OutingPotCard />
            </StaggerItem>
          )}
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
              {(showAllTx ? tx : tx.slice(0, 4)).map((t, i, list) => {
                const isIncome = t.amountCents > 0;
                return (
                  <motion.div
                    key={t.id}
                    layout
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, x: 24, transition: { duration: 0.16 } }}
                    transition={{ ...springSnappy, delay: i * 0.03 }}
                    style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 14px', borderBottom: i < list.length - 1 ? '1px solid var(--line)' : 'none' }}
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
                        {t.pot === 'outing' && <span style={{ color: 'var(--sand)', fontSize: 11, marginLeft: 6 }}>· pot</span>}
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
            {tx.length > 4 && (
              <button type="button" onClick={() => setShowAllTx((v) => !v)} className="lr-fold-less" style={{ marginBottom: 4 }}>
                <Icon name={showAllTx ? 'ChevronUp' : 'ChevronDown'} size={14} /> {showAllTx ? 'Show fewer' : `Show ${tx.length - 4} more`}
              </button>
            )}
          </Card>
        </StaggerItem>

        {/* Everything else folds away: one line each */}
        <FoldLabel>More</FoldLabel>
        <Fold id="money-g-bills" icon="CalendarCheck" tone="var(--sand)" title="Bills and subscriptions" summary={billCount ? `${billCount} bill${billCount === 1 ? '' : 's'} · heads-up before each one` : 'Rent, bills and what repeats every month'}>
          <div className="lr-fold-stack">
            <BillsCard />
            <SubscriptionRadar />
          </div>
        </Fold>
        <Fold id="money-g-budgets" icon="Wallet" tone="var(--accent)" title="Budgets and pace" summary={categories.length ? `${categories.length} monthly limit${categories.length === 1 ? '' : 's'}${categories.some((c) => c.spent > c.limitCents) ? ' · one is over' : ''}` : 'Limits, month pace, no-spend days'}>
          <div className="lr-fold-stack">
          <Card style={{ padding: 20, }}>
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
        
            <VelocityCard />
            <NoSpendCard />
          </div>
        </Fold>
        <Fold id="money-g-saving" icon="Sparkles" tone="#8b6cf0" title="Saving and debts" summary={[
          data.bins.length ? `${data.bins.length} saving goal${data.bins.length === 1 ? '' : 's'}` : 'Saving goals',
          !potSet ? 'going-out pot' : null,
          data.debts.length ? `${data.debts.length} debt${data.debts.length === 1 ? '' : 's'}` : null,
        ].filter(Boolean).join(' · ')}>
          <div className="lr-fold-stack">
            <BinsCard />
            {!potSet && <OutingPotCard />}
            <SnowballCard />
          </div>
        </Fold>
        <Fold id="money-g-buying" icon="Clock" tone="var(--accent)" title="Before you buy" summary={waitingCount ? `${waitingCount} thing${waitingCount === 1 ? '' : 's'} waiting` : 'Wait a day, and what it is worth to you'}>
          <div className="lr-fold-stack">
            <WaitListCard />
            <ExperienceRatioCard />
            <Card style={{ padding: '14px 18px' }}><LifeValueSettingsRow /></Card>
          </div>
        </Fold>
      </Stagger>

      <Sheet open={open} onClose={resetSheet} title="Add expense">
        {usuals.length > 0 && (
          <div style={{ marginBottom: 14 }}>
            <p style={{ fontSize: 12, fontWeight: 500, color: 'var(--text-muted)', marginBottom: 6 }}>One tap</p>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {usuals.map((u) => (
                <ChoiceChip key={u.key} active={false} onClick={() => { addUsual(u); resetSheet(); }}>
                  {u.title} <span className="num" style={{ color: 'var(--text-muted)' }}>{money(u.amountCents, currency)}</span>
                </ChoiceChip>
              ))}
            </div>
          </div>
        )}
        <Field label="Amount">
          <NumberInput
            placeholder="0.00"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') addExpense(); }}
            autoFocus
            style={{ fontSize: 22, fontWeight: 600, padding: '12px 14px' }}
          />
          {amountCents > 0 && (
            <div style={{ marginTop: 6 }}>
              <LifeValueHint amountCents={amountCents} />
            </div>
          )}
        </Field>
        <Field label="Category">
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {sheetCategories.map((c) => (
              <ChoiceChip key={c} active={category === c} onClick={() => setCategory(c)}>{c}</ChoiceChip>
            ))}
          </div>
        </Field>
        <Field label="What was it for? (optional)">
          <TextInput placeholder={category} value={title} onChange={(e) => setTitle(e.target.value)} />
        </Field>
        <Field label="Is this stuff, or an experience?">
          <div style={{ display: 'flex', gap: 8 }}>
            {([['stuff', 'Stuff'], ['experience', 'Experience']] as const).map(([v, label]) => (
              <button
                key={v}
                onClick={() => { setTag(v); if (potSet) setFromPot(v === 'experience'); }}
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
        {potSet && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 12px', borderRadius: 'var(--r-sm)', background: 'var(--surface-tint)', marginBottom: 14 }}>
            <Icon name="Trees" size={16} style={{ color: 'var(--sand)' }} />
            <div style={{ flex: 1 }}>
              <p style={{ fontSize: 13, fontWeight: 500 }}>From the going-out pot</p>
              <p className="num" style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{money(pot.left, currency)} left this month</p>
            </div>
            <Toggle checked={fromPot} onChange={setFromPot} label="Pay from the going-out pot" />
          </div>
        )}
        <Button onClick={addExpense} disabled={amountCents <= 0} style={{ width: '100%', justifyContent: 'center', marginTop: 2 }}>Add expense</Button>
        <button
          type="button"
          onClick={waitFirst}
          disabled={amountCents <= 0}
          className="press"
          style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, width: '100%', marginTop: 10, padding: '8px 0', fontSize: 12.5, fontWeight: 500, color: amountCents > 0 ? 'var(--accent)' : 'var(--text-muted)' }}
        >
          <Icon name="Clock" size={14} /> Not bought yet? Wait a day first
        </button>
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
