import { AnimatePresence, motion } from 'framer-motion';
import { useState } from 'react';
import { useStore } from '../../lib/store';
import { useToast } from '../../ui/Toast';
import {
  budgetTotals, monthlySafeSummary, nextBillDate, outingPot, daysToPayday, safeToSpend, spentInCategory, totalIncomeThisMonth, totalSpentThisMonth, txThisMonth,
} from '../../lib/selectors';
import { prettyDate, todayISO } from '../../lib/date';
import { money, uid } from '../../lib/format';
import { Button, Card, EmptyState, Icon, Toggle, colorVar } from '../../ui/bits';
import { AnimatedNumber } from '../../ui/Animate';
import { ChooseWhatShows, FoldLabel, FoldList } from '../../ui/Fold';
import { EarningCard } from './Earning';
import type { FoldListItem } from '../../ui/Fold';
import { SwipeToDelete } from '../../ui/SwipeToDelete';
import { featureCheck } from '../../lib/features';
import { useUI } from '../../lib/ui';
import { Stagger, StaggerItem, springSnappy } from '../../ui/motion';
import { Field, NumberInput, Sheet, TextInput } from '../../ui/Sheet';
import { useAddEffect } from '../../lib/useAddEffect';
import { VelocityCard, SubscriptionRadar, BinsCard, SnowballCard, ExperienceRatioCard, NoSpendCard, LifeValueSettingsRow, LifeValueHint } from './MoneyEngine';
import { BillHeadsUp, BillsCard, ChoiceChip, OutingPotCard, WaitListCard, WantsReady, useAddUsual, useAddWant, useUsuals } from './MoneyPlus';
import { BankNotesCard, CheckAdded, CheckinCard, CheckinPrompt, CheckinSheet, NoSpendButton } from './MoneySelf';
import { checkinFor } from './checkin';
import type { Budget, Transaction } from '../../types';

const CATEGORY_COLORS: Record<string, string> = {
  Groceries: 'accent', 'Eating out': 'sand', Transport: 'good', Home: 'accent', Health: 'good', Fun: 'warn',
};
const FALLBACK_CATEGORIES = ['Groceries', 'Eating out', 'Transport', 'Home', 'Health', 'Fun', 'Other'];

export function Money() {
  const { data, update } = useStore();
  const toast = useToast();
  const [showAllTx, setShowAllTx] = useState(false);
  const [checkinOpen, setCheckinOpen] = useState(false);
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
  const paydayDays = daysToPayday(data);
  const safe = Math.max(0, safeToSpend(data));
  const safeSummary = monthlySafeSummary(data);
  const safeRing = safeSummary.limit > 0 ? Math.max(0, safeSummary.remaining) / safeSummary.limit : 0;
  const categories = data.budgets.map((b) => ({
    ...b, spent: spentInCategory(data, b.category), color: CATEGORY_COLORS[b.category] ?? 'accent',
  }));
  const tx = [...txThisMonth(data)].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 8);

  const pot = outingPot(data);
  // Parts you switched off in Settings > What you use stay hidden; their data stays.
  const on = featureCheck(data);
  const { navigate } = useUI();
  const potSet = pot.limit > 0 && on('money.saving');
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
  const ym = todayISO().slice(0, 7);
  const nextBill = data.fixedBills
    .filter((b) => b.dayOfMonth && b.paidMonth !== ym)
    .map((b) => ({ name: b.name, days: nextBillDate(b.dayOfMonth!).daysUntil }))
    .sort((a, b) => a.days - b.days)[0];
  const billStatus = nextBill
    ? `next: ${nextBill.name} ${nextBill.days === 0 ? 'today' : nextBill.days === 1 ? 'tomorrow' : `in ${nextBill.days} days`}`
    : data.fixedBills.length ? `${data.fixedBills.length} bill${data.fixedBills.length === 1 ? '' : 's'}` : 'none yet';
  const overCount = categories.filter((c) => c.limitCents > 0 && c.spent > c.limitCents).length;
  const budgetStatus = !categories.length ? 'none yet' : overCount ? `${overCount} over` : 'all on pace';
  const potCount = data.bins.length + (potSet ? 1 : 0);
  const savingStatus = [
    potCount ? `${potCount} pot${potCount === 1 ? '' : 's'}` : null,
    data.debts.length ? `${data.debts.length} debt${data.debts.length === 1 ? '' : 's'}` : null,
  ].filter(Boolean).join(' · ') || 'none yet';

  return (
    <div style={{ maxWidth: 'var(--content-max)', margin: '0 auto' }}>
      <Stagger style={{ display: 'flex', flexDirection: 'column', gap: 'var(--page-gap)' }}>
        <StaggerItem>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: 10 }}>
            <div>
              <p className="eyebrow">{new Date().toLocaleDateString(undefined, { month: 'long' })}</p>
              <h1 className="lr-page-title">Income</h1>
            </div>
          </div>
        </StaggerItem>

        {/* What needs you: a bill coming up, or something you waited on */}
        {on('money.bills') && <BillHeadsUp />}
        {on('money.beforeBuy') && <WantsReady />}
        {on('money.checkin') && <CheckinPrompt onStart={() => setCheckinOpen(true)} />}


        {/* Safe to spend: one number, one bar, two small facts */}
        <StaggerItem>
          <Card style={{ padding: '20px 20px 18px' }}>
            <p style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-muted)' }}>Safe to spend today</p>
            <p className="num" style={{ fontSize: 44, fontWeight: 680, letterSpacing: '-0.03em', lineHeight: 1.1, margin: '2px 0 14px' }}>
              <AnimatedNumber value={safe / 100} currency={currency} />
            </p>
            <div style={{ height: 8, borderRadius: 'var(--r-pill)', background: 'var(--surface-tint-strong)', overflow: 'hidden' }}>
              <motion.div
                initial={{ width: 0 }}
                animate={{ width: `${Math.min(1, safeRing) * 100}%` }}
                transition={{ ...springSnappy, delay: 0.1 }}
                style={{ height: '100%', borderRadius: 'var(--r-pill)', background: 'var(--ring-money)' }}
              />
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, marginTop: 9, fontSize: 13, color: 'var(--text-muted)' }}>
              <span className="num" style={{ color: leftValue < 0 ? 'var(--bad)' : undefined }}>
                {leftValue < 0 ? `${money(-leftValue, currency)} over this month` : `${money(leftValue, currency)} left this month`}
              </span>
              <span>{paydayDays === 0 ? 'payday today' : `payday in ${paydayDays} day${paydayDays === 1 ? '' : 's'}`}</span>
            </div>
          </Card>
        </StaggerItem>
        {on('money.noSpend') && <NoSpendButton />}
        {on('money.bankNotes') && <CheckAdded />}

        {/* Lately: the last few, swipe one left to delete it */}
        <StaggerItem>
          <Card style={{ padding: '6px 0 4px', overflow: 'hidden' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 18px 4px' }}>
              <p style={{ fontSize: 15, fontWeight: 600 }}>Lately</p>
              {tx.length > 3 && (
                <button type="button" className="press" onClick={() => setShowAllTx((v) => !v)} style={{ fontSize: 14, fontWeight: 600, color: 'var(--accent)' }}>
                  {showAllTx ? 'Show fewer' : 'See all'}
                </button>
              )}
            </div>
            {tx.length === 0 ? (
              <EmptyState icon="Wallet" title="No activity yet" body="Add your first expense to see where your money goes." action={<Button onClick={() => setOpen(true)}>Add expense</Button>} />
            ) : (
              <AnimatePresence initial={false}>
              {(showAllTx ? tx : tx.slice(0, 3)).map((t, i, list) => {
                const isIncome = t.amountCents > 0;
                return (
                  <motion.div
                    key={t.id}
                    layout
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, height: 0, transition: { duration: 0.16 } }}
                    transition={{ ...springSnappy, delay: i * 0.03 }}
                  >
                    <SwipeToDelete label={t.title} onDelete={() => removeTx(t.id)}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 12, margin: '0 18px', padding: '11px 0', borderBottom: i < list.length - 1 ? '1px solid var(--line)' : 'none' }}>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <p style={{ fontSize: 15, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.title}</p>
                          <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                            {t.category} · {prettyDate(t.date)}{t.pot === 'outing' ? ' · from the pot' : ''}{t.fromApp ? ` · from ${t.fromApp}` : ''}
                          </p>
                        </div>
                        <span className="num" style={{ fontSize: 15, fontWeight: 600, color: isIncome ? 'var(--good)' : 'var(--text)' }}>
                          {isIncome ? '+' : ''}{money(t.amountCents, currency)}
                        </span>
                      </div>
                    </SwipeToDelete>
                  </motion.div>
                );
              })}
              </AnimatePresence>
            )}
          </Card>
        </StaggerItem>

        {/* What comes in: this month's income, payday, and adding money that came in */}
        {on('money.earning') && (<>
          <FoldLabel>Earning</FoldLabel>
          <StaggerItem><EarningCard /></StaggerItem>
        </>)}

        {/* Everything else in three quiet groups: what you spend, what's coming up, what you're saving */}
        {(() => {
          const items = ([
            {
              id: 'budgets', part: 'money.budgets', title: 'Budgets', status: budgetStatus,
              children: (
                <div className="lr-fold-stack">
                  <BudgetsCard categories={categories} currency={currency} onEdit={openBudgetsEditor} />
                  <VelocityCard />
                  {on('money.noSpend') && <NoSpendCard />}
                </div>
              ),
            },
            {
              id: 'bankNotes', part: 'money.bankNotes', title: 'From bank notifications',
              status: data.settings.bankNotes?.enabled ? 'on' : 'off',
              children: <BankNotesCard />,
            },
          ] as (FoldListItem & { part: Parameters<typeof on>[0] })[]).filter((it) => on(it.part));
          return items.length ? (<>
            <FoldLabel>Spending</FoldLabel>
            <StaggerItem><FoldList id="money-spending" items={items} /></StaggerItem>
          </>) : null;
        })()}
        {(() => {
          const items = ([
            {
              id: 'bills', part: 'money.bills', title: 'Bills', status: billStatus,
              children: <div className="lr-fold-stack"><BillsCard /><SubscriptionRadar /></div>,
            },
            {
              id: 'waiting', part: 'money.beforeBuy', title: 'Waiting a day', status: waitingCount ? `${waitingCount} thing${waitingCount === 1 ? '' : 's'}` : 'nothing yet',
              children: (
                <div className="lr-fold-stack">
                  <WaitListCard />
                  <ExperienceRatioCard />
                  <Card style={{ padding: '14px 18px' }}><LifeValueSettingsRow /></Card>
                </div>
              ),
            },
          ] as (FoldListItem & { part: Parameters<typeof on>[0] })[]).filter((it) => on(it.part));
          return items.length ? (<>
            <FoldLabel>Coming up</FoldLabel>
            <StaggerItem><FoldList id="money-coming" items={items} /></StaggerItem>
          </>) : null;
        })()}
        {(() => {
          const items = ([
            {
              id: 'saving', part: 'money.saving', title: 'Saving', status: savingStatus,
              children: <div className="lr-fold-stack"><OutingPotCard /><BinsCard /><SnowballCard /></div>,
            },
            {
              id: 'checkin', part: 'money.checkin', title: 'Monthly check-in',
              status: checkinFor(data) ? 'done this month' : 'five minutes',
              children: <CheckinCard onStart={() => setCheckinOpen(true)} />,
            },
          ] as (FoldListItem & { part: Parameters<typeof on>[0] })[]).filter((it) => on(it.part));
          return items.length ? (<>
            <FoldLabel>Saving</FoldLabel>
            <StaggerItem><FoldList id="money-saving" items={items} /></StaggerItem>
          </>) : null;
        })()}
        <ChooseWhatShows onOpen={() => navigate('settings')} />
      </Stagger>

      <CheckinSheet open={checkinOpen} onClose={() => setCheckinOpen(false)} />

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
              <p className="num" style={{ fontSize: 12, color: 'var(--text-muted)' }}>{money(pot.left, currency)} left this month</p>
            </div>
            <Toggle checked={fromPot} onChange={setFromPot} label="Pay from the going-out pot" />
          </div>
        )}
        <Button onClick={addExpense} disabled={amountCents <= 0} style={{ width: '100%', justifyContent: 'center', marginTop: 2 }}>Add expense</Button>
        {on('money.beforeBuy') && <button
          type="button"
          onClick={waitFirst}
          disabled={amountCents <= 0}
          className="press"
          style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, width: '100%', marginTop: 10, padding: '8px 0', fontSize: 12, fontWeight: 500, color: amountCents > 0 ? 'var(--accent)' : 'var(--text-muted)' }}
        >
          <Icon name="Clock" size={14} /> Not bought yet? Wait a day first
        </button>}
      </Sheet>

      <Sheet open={budgetsOpen} onClose={() => setBudgetsOpen(false)} title="Edit category budgets">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 14 }}>
          {budgetDrafts.map((b, idx) => (
            <div key={`${b.category}-${idx}`} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ flex: 1, fontSize: 14, fontWeight: 500 }}>{b.category}</span>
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

/** The category limits, each with a slim bar. */
function BudgetsCard({ categories, currency, onEdit }: {
  categories: (Budget & { spent: number; color: string })[];
  currency: string;
  onEdit: () => void;
}) {
  return (
    <Card style={{ padding: 20 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
        <p style={{ fontSize: 14, fontWeight: 500 }}>Category budgets</p>
        <button type="button" onClick={onEdit} className="press" style={{ fontSize: 12, color: 'var(--accent)', fontWeight: 500 }}>
          Edit budgets
        </button>
      </div>
      {categories.length === 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 10 }}>
          <p style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.55 }}>
            No limits yet. Give groceries or eating out a monthly limit and you'll see how close you are at a glance.
          </p>
          <Button onClick={onEdit}><Icon name="Plus" size={14} /> Set a limit</Button>
        </div>
      )}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--page-gap)' }}>
        {categories.map((c) => {
          const frac = Math.min(1, c.limitCents ? c.spent / c.limitCents : 0);
          const over = c.spent > c.limitCents;
          return (
            <div key={c.category}>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 5 }}>
                <span style={{ fontSize: 12, fontWeight: 500 }}>{c.category}</span>
                <span className="num" style={{ fontSize: 12, color: over ? 'var(--bad)' : 'var(--text-muted)' }}>
                  {money(c.spent, currency)} / {money(c.limitCents, currency)}
                </span>
              </div>
              <div style={{ height: 6, borderRadius: 'var(--r-pill)', background: 'var(--surface-tint-strong)', overflow: 'hidden' }}>
                <motion.div
                  initial={{ width: 0 }}
                  animate={{ width: `${frac * 100}%` }}
                  transition={{ ...springSnappy, delay: 0.1 }}
                  style={{ height: '100%', borderRadius: 'var(--r-pill)', background: over ? 'var(--bad)' : colorVar(c.color) }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </Card>
  );
}
