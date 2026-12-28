// Money that keeps track by itself: the no-spend day button, the five-minute
// monthly check-in, and payments picked up from bank notifications (Android,
// off until you switch it on).
import { AnimatePresence, motion } from 'framer-motion';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useStore } from '../../lib/store';
import { useToast } from '../../ui/Toast';
import { addDays, prettyDate, todayISO } from '../../lib/date';
import { money } from '../../lib/format';
import { noSpendSummary } from '../../lib/selectors';
import { hapticSuccess, hapticTap } from '../../lib/native';
import { Button, Card, Chip, Icon, Toggle } from '../../ui/bits';
import { Celebration } from '../../ui/Animate';
import { springSnappy } from '../../ui/motion';
import { Field, NumberInput, Select, Sheet, TextArea, TextInput } from '../../ui/Sheet';
import { ChoiceChip } from './MoneyPlus';
import { findSubscriptions } from './MoneyEngine';
import { checkinDue, checkinFor, monthName, monthTotals, prevMonth } from './checkin';
import {
  bankNotesAvailable, bankNotesStatus, looksLikeBank, openNotificationAccess,
} from '../../lib/bankNotes';
import type { NoticeStatus } from '../../lib/bankNotes';
import { listPhoneApps, openAppSettings } from '../../lib/pauseGuard';
import type { PhoneApp } from '../../lib/pauseGuard';
import type { MoneyCheckin } from '../../types';

const FALLBACK_CATEGORIES = ['Groceries', 'Eating out', 'Transport', 'Home', 'Health', 'Fun', 'Other'];

const rowIcon = (bg: string) => ({
  width: 34, height: 34, borderRadius: 'var(--r-sm)', flexShrink: 0, background: bg,
  display: 'flex', alignItems: 'center', justifyContent: 'center',
} as const);

// ==================== No-spend day ====================

/** One quiet line under "Safe to spend": tap to say today is a no-spend day. Hidden once something is spent today. */
export function NoSpendButton() {
  const { data, update } = useStore();
  const toast = useToast();
  const [party, setParty] = useState(0);
  const s = noSpendSummary(data);
  const today = todayISO();
  if (!s.noSpendToday) return null;

  const mark = () => {
    hapticSuccess();
    setParty((n) => n + 1);
    update((d) => { if (!d.noSpendDays.includes(today)) d.noSpendDays.push(today); });
    toast('No-spend day. Anything free you fancy doing?', () => {
      update((d) => { d.noSpendDays = d.noSpendDays.filter((x) => x !== today); });
    });
  };
  const unmark = () => {
    hapticTap();
    update((d) => { d.noSpendDays = d.noSpendDays.filter((x) => x !== today); });
  };

  // Marked days in a row before today, so the line can say what today adds.
  let before = 0;
  for (let day = addDays(today, -1); data.noSpendDays.includes(day) && before < 365; day = addDays(day, -1)) before += 1;

  return (
    <Card style={{ padding: '14px 16px' }}>
      <Celebration trigger={party} />
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <span style={rowIcon(s.markedToday ? 'var(--good)' : 'var(--good-soft)')}>
          <Icon name={s.markedToday ? 'Check' : 'Leaf'} size={16} style={{ color: s.markedToday ? 'var(--accent-contrast)' : 'var(--good)' }} />
        </span>
        <div style={{ flex: 1, minWidth: 0 }}>
          {s.markedToday ? (
            <>
              <p style={{ fontSize: 14, fontWeight: 600 }}>No-spend day</p>
              <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                {before > 0 ? `${before + 1} days in a row` : 'Nice. Free days count too.'}
              </p>
            </>
          ) : (
            <>
              <p style={{ fontSize: 14, fontWeight: 600 }}>Nothing spent today?</p>
              <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                {before > 0 ? `Make it ${before + 1} days in a row` : 'Mark it as a no-spend day'}
              </p>
            </>
          )}
        </div>
        {s.markedToday ? (
          <button type="button" className="press" onClick={unmark} style={{ fontSize: 12, fontWeight: 500, color: 'var(--text-muted)', padding: '6px 4px' }}>Undo</button>
        ) : (
          <Button variant="ghost" onClick={mark} style={{ padding: '7px 14px', fontSize: 13, flexShrink: 0 }}>Mark it</Button>
        )}
      </div>
    </Card>
  );
}

// ==================== Monthly check-in ====================

/** On Money in the first days of a month: start the check-in, or not this month. */
export function CheckinPrompt({ onStart }: { onStart: () => void }) {
  const { data, update } = useStore();
  if (!checkinDue(data)) return null;
  const ym = todayISO().slice(0, 7);
  return (
    <Card style={{ padding: '14px 16px', borderLeft: '3px solid var(--accent)' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <span style={rowIcon('var(--accent-soft)')}><Icon name="CalendarCheck" size={16} style={{ color: 'var(--accent)' }} /></span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <p style={{ fontSize: 14, fontWeight: 600 }}>Your {monthName(ym)} money check-in</p>
          <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>Five minutes: last month, bills, this month, one line.</p>
        </div>
      </div>
      <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
        <Button onClick={onStart} style={{ flex: 1, justifyContent: 'center' }}>Start</Button>
        <Button variant="ghost" onClick={() => update((d) => { d.settings.checkinSkipped = ym; })}>Not this month</Button>
      </div>
    </Card>
  );
}

/** Inside Money's quiet list: this month's line, or a way to start, and the last few months. */
export function CheckinCard({ onStart }: { onStart: () => void }) {
  const { data } = useStore();
  const cur = data.profile.currency;
  const ym = todayISO().slice(0, 7);
  const done = checkinFor(data, ym);
  const past = [...(data.moneyCheckins ?? [])].filter((c) => c.month !== ym).sort((a, b) => b.month.localeCompare(a.month)).slice(0, 3);
  return (
    <Card style={{ padding: 20 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 10 }}>
        <p style={{ fontSize: 14, fontWeight: 500 }}>{monthName(ym)} check-in</p>
        {done ? <Chip tone="good">Done {prettyDate(done.doneOn)}</Chip> : null}
      </div>
      {done ? (
        done.line ? <p style={{ fontSize: 15, lineHeight: 1.5, fontWeight: 500 }}>"{done.line}"</p>
          : <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>Done for this month.</p>
      ) : (
        <p style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
          Five minutes to look at last month, your bills, this month's limits, and one line for the month ahead.
        </p>
      )}
      <Button variant={done ? 'ghost' : 'primary'} onClick={onStart} style={{ marginTop: 12 }}>
        {done ? 'Do it again' : 'Start the check-in'}
      </Button>
      {past.length > 0 && (
        <div style={{ marginTop: 16, borderTop: '1px solid var(--line)', paddingTop: 10 }}>
          {past.map((c) => (
            <div key={c.month} style={{ padding: '6px 0' }}>
              <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                {monthName(c.month)} · {monthName(prevMonth(c.month))} came to <span className="num">{money(c.lastSpentCents, cur)}</span>
              </p>
              {c.line && <p style={{ fontSize: 14 }}>"{c.line}"</p>}
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}

const STEPS = ['Last month', 'Bills and subscriptions', 'This month', 'Saving', 'One line'];

/** The check-in itself: five short steps, about a minute each. Nothing changes until you finish. */
export function CheckinSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { data, update } = useStore();
  const toast = useToast();
  const cur = data.profile.currency;
  const ym = todayISO().slice(0, 7);
  const last = prevMonth(ym);
  const before = prevMonth(last);
  const lastT = useMemo(() => monthTotals(data, last), [data, last]);
  const beforeT = useMemo(() => monthTotals(data, before), [data, before]);
  // Bills are listed on their own, so they're left out of the repeat payments.
  const subs = useMemo(() => {
    const bills = new Set(data.fixedBills.map((b) => b.name.trim().toLowerCase()));
    return findSubscriptions(data).filter((g) => !bills.has(g.key));
  }, [data]);

  const [step, setStep] = useState(0);
  const [cancel, setCancel] = useState<Set<string>>(new Set());
  const [limits, setLimits] = useState<Record<string, string>>({});
  const [pot, setPot] = useState('');
  const [binId, setBinId] = useState('');
  const [binAmount, setBinAmount] = useState('');
  const [line, setLine] = useState('');
  const [party, setParty] = useState(0);

  // Start fresh each time it opens.
  useEffect(() => {
    if (!open) return;
    setStep(0);
    setCancel(new Set());
    setLimits(Object.fromEntries(data.budgets.map((b) => [b.category, String(Math.round(b.limitCents / 100))])));
    setPot((data.settings.outingPotCents ?? 0) > 0 ? String((data.settings.outingPotCents ?? 0) / 100) : '');
    setBinId(data.bins[0]?.id ?? '');
    setBinAmount('');
    setLine(checkinFor(data, ym)?.line ?? '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const cents = (v: string) => Math.max(0, Math.round((parseFloat(v.replace(',', '.')) || 0) * 100));
  const lastByCat = new Map(lastT.byCategory.map((c) => [c.category, c.cents]));
  const billsTotal = data.fixedBills.reduce((s, b) => s + Math.max(0, b.amountCents), 0);
  const kept = lastT.income - lastT.spent;
  const diff = lastT.spent - beforeT.spent;

  const finish = () => {
    const on = todayISO();
    const entry: MoneyCheckin = { month: ym, doneOn: on, line: line.trim() || undefined, lastSpentCents: lastT.spent, lastIncomeCents: lastT.income };
    const addToBin = cents(binAmount);
    update((d) => {
      d.moneyCheckins = [...(d.moneyCheckins ?? []).filter((c) => c.month !== ym), entry];
      if (cancel.size) {
        const keys = [...cancel];
        d.settings.cancelledSubs = [...(d.settings.cancelledSubs ?? []).filter((c) => !keys.includes(c.key)), ...keys.map((key) => ({ key, on }))];
      }
      d.budgets = d.budgets.map((b) => (limits[b.category] !== undefined ? { ...b, limitCents: cents(limits[b.category]) } : b));
      if (pot.trim() !== '' || (d.settings.outingPotCents ?? 0) > 0) d.settings.outingPotCents = cents(pot);
      const bin = d.bins.find((b) => b.id === binId);
      if (bin && addToBin > 0) bin.savedCents += addToBin;
    });
    hapticSuccess();
    setParty((n) => n + 1);
    toast(`${monthName(ym)} check-in done`);
    onClose();
  };

  const next = () => { hapticTap(); if (step < STEPS.length - 1) setStep(step + 1); else finish(); };

  return (
    <>
      <Celebration trigger={party} />
      <Sheet open={open} onClose={onClose} title={`${monthName(ym)} money check-in`}>
        <div style={{ display: 'flex', gap: 4, marginBottom: 6 }}>
          {STEPS.map((s, i) => (
            <div key={s} style={{ flex: 1, height: 4, borderRadius: 'var(--r-pill)', background: i <= step ? 'var(--accent)' : 'var(--surface-tint-strong)', transition: 'background 200ms' }} />
          ))}
        </div>
        <p style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 14 }}>Step {step + 1} of {STEPS.length} · {STEPS[step]}</p>

        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={step} initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -16 }} transition={springSnappy}>
            {step === 0 && (
              <div>
                <p style={{ fontSize: 14, color: 'var(--text-secondary)' }}>{monthName(last)} came to</p>
                <p className="num" style={{ fontSize: 36, fontWeight: 680, letterSpacing: '-0.02em', margin: '2px 0 6px' }}>{money(lastT.spent, cur)}</p>
                <p style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 14 }}>
                  {lastT.count} payment{lastT.count === 1 ? '' : 's'}
                  {beforeT.spent > 0 && <> · {diff === 0 ? 'the same as' : `${money(Math.abs(diff), cur)} ${diff > 0 ? 'more than' : 'less than'}`} {monthName(before)}</>}
                  {lastT.income > 0 && <> · {kept >= 0 ? `${money(kept, cur)} kept` : `${money(-kept, cur)} more out than in`}</>}
                  {lastT.noSpendDays > 0 && <> · {lastT.noSpendDays} no-spend day{lastT.noSpendDays === 1 ? '' : 's'}</>}
                </p>
                {lastT.byCategory.length === 0 ? (
                  <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>Nothing was logged last month. That's fine: this month starts clean.</p>
                ) : (
                  lastT.byCategory.slice(0, 4).map((c) => (
                    <div key={c.category} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '7px 0' }}>
                      <span style={{ flex: 1, fontSize: 14 }}>{c.category}</span>
                      <div style={{ width: 90, height: 6, borderRadius: 'var(--r-pill)', background: 'var(--surface-tint-strong)', overflow: 'hidden' }}>
                        <div style={{ width: `${Math.round((c.cents / lastT.byCategory[0].cents) * 100)}%`, height: '100%', background: 'var(--ring-money)' }} />
                      </div>
                      <span className="num" style={{ width: 80, textAlign: 'right', fontSize: 13 }}>{money(c.cents, cur)}</span>
                    </div>
                  ))
                )}
              </div>
            )}

            {step === 1 && (
              <div>
                <p style={{ fontSize: 14, color: 'var(--text-secondary)', lineHeight: 1.5, marginBottom: 10 }}>
                  {data.fixedBills.length ? <>Your bills come to <b className="num">{money(billsTotal, cur)}</b> a month. </> : null}
                  Anything here you don't use any more? Tap it, then cancel it with the company.
                </p>
                {subs.length === 0 && data.fixedBills.length === 0 && (
                  <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>No bills or repeat payments spotted. Nothing to do here.</p>
                )}
                {data.fixedBills.map((b) => (
                  <div key={b.id} style={{ display: 'flex', justifyContent: 'space-between', padding: '7px 0', borderBottom: '1px solid var(--line)', fontSize: 14 }}>
                    <span>{b.name}</span><span className="num" style={{ color: 'var(--text-muted)' }}>{money(b.amountCents, cur)}</span>
                  </div>
                ))}
                {subs.length > 0 && <p style={{ fontSize: 12, fontWeight: 500, color: 'var(--text-muted)', margin: '12px 0 6px' }}>Payments that repeat</p>}
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {subs.map((g) => (
                    <ChoiceChip
                      key={g.key}
                      active={cancel.has(g.key)}
                      onClick={() => setCancel((prev) => { const n = new Set(prev); if (n.has(g.key)) n.delete(g.key); else n.add(g.key); return n; })}
                    >
                      {cancel.has(g.key) ? 'Cancelling ' : ''}{g.title} <span className="num" style={{ color: 'var(--text-muted)' }}>{money(g.cents, cur)}</span>
                    </ChoiceChip>
                  ))}
                </div>
              </div>
            )}

            {step === 2 && (
              <div>
                {data.budgets.length === 0 ? (
                  <p style={{ fontSize: 14, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                    You don't have monthly limits yet. You can add them any time under Budgets on Money. Skip ahead for now.
                  </p>
                ) : (
                  <>
                    <p style={{ fontSize: 14, color: 'var(--text-secondary)', lineHeight: 1.5, marginBottom: 10 }}>
                      Your limits for {monthName(ym)}, with what last month came to beside each.
                    </p>
                    {data.budgets.map((b) => (
                      <div key={b.category} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '6px 0' }}>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <p style={{ fontSize: 14, fontWeight: 500 }}>{b.category}</p>
                          <p className="num" style={{ fontSize: 12, color: 'var(--text-muted)' }}>{monthName(last)}: {money(lastByCat.get(b.category) ?? 0, cur)}</p>
                        </div>
                        <NumberInput
                          style={{ width: 100 }}
                          value={limits[b.category] ?? ''}
                          onChange={(e) => { const v = e.target.value; setLimits((p) => ({ ...p, [b.category]: v })); }}
                          aria-label={`${b.category} limit for ${monthName(ym)}`}
                        />
                      </div>
                    ))}
                    <button
                      type="button"
                      className="press"
                      onClick={() => setLimits(Object.fromEntries(data.budgets.map((b) => [b.category, String(Math.round((lastByCat.get(b.category) ?? b.limitCents) / 100))])))}
                      style={{ marginTop: 8, fontSize: 12, fontWeight: 500, color: 'var(--accent)' }}
                    >
                      Use what last month came to
                    </button>
                  </>
                )}
              </div>
            )}

            {step === 3 && (
              <div>
                <Field label="Going-out pot this month (leave empty for none)">
                  <NumberInput placeholder="0" value={pot} onChange={(e) => setPot(e.target.value)} />
                </Field>
                {data.bins.length > 0 ? (
                  <>
                    <Field label="Put something aside? (optional)">
                      <div style={{ display: 'flex', gap: 8 }}>
                        <Select value={binId} onChange={(e) => setBinId(e.target.value)} style={{ flex: 1 }}>
                          {data.bins.map((b) => <option key={b.id} value={b.id}>{b.name} ({money(b.savedCents, cur)} of {money(b.targetCents, cur)})</option>)}
                        </Select>
                        <NumberInput placeholder="0" value={binAmount} onChange={(e) => setBinAmount(e.target.value)} style={{ width: 100 }} />
                      </div>
                    </Field>
                  </>
                ) : (
                  <p style={{ fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.5 }}>Saving goals live under Saving on Money, if you want one later.</p>
                )}
              </div>
            )}

            {step === 4 && (
              <Field label={`What do you want your money to do in ${monthName(ym)}?`}>
                <TextArea
                  rows={3}
                  placeholder="Spend less on takeaways, save for the trip, more going out with friends…"
                  value={line}
                  onChange={(e) => setLine(e.target.value.slice(0, 160))}
                />
              </Field>
            )}
          </motion.div>
        </AnimatePresence>

        <div style={{ display: 'flex', gap: 8, marginTop: 16 }}>
          {step > 0 && <Button variant="ghost" onClick={() => setStep(step - 1)}>Back</Button>}
          <Button onClick={next} style={{ flex: 1, justifyContent: 'center' }}>{step < STEPS.length - 1 ? 'Next' : 'Finish'}</Button>
        </div>
      </Sheet>
    </>
  );
}

// ==================== Payments from bank notifications ====================

/** Top of Money: payments that were added from notifications, to look over once. */
export function CheckAdded() {
  const { data, update } = useStore();
  const toast = useToast();
  const cur = data.profile.currency;
  const list = data.transactions.filter((t) => t.toCheck).sort((a, b) => b.date.localeCompare(a.date));
  const [showAll, setShowAll] = useState(false);
  if (list.length === 0) return null;
  const cats = data.budgets.length ? data.budgets.map((b) => b.category) : FALLBACK_CATEGORIES;

  const allGood = () => {
    hapticSuccess();
    update((d) => { d.transactions.forEach((t) => { if (t.toCheck) delete t.toCheck; }); });
  };
  const setCat = (id: string, category: string) => update((d) => { const t = d.transactions.find((x) => x.id === id); if (t) t.category = category; });
  const setTitle = (id: string, title: string) => update((d) => { const t = d.transactions.find((x) => x.id === id); if (t && title.trim()) t.title = title.trim(); });
  const remove = (id: string) => {
    const t = data.transactions.find((x) => x.id === id);
    if (!t) return;
    update((d) => { d.transactions = d.transactions.filter((x) => x.id !== id); });
    toast(`Took out "${t.title}"`, () => update((d) => { d.transactions.push(t); }));
  };
  const shown = showAll ? list : list.slice(0, 4);

  return (
    <Card style={{ padding: '14px 16px', borderLeft: '3px solid var(--good)' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 6 }}>
        <div>
          <p style={{ fontSize: 14, fontWeight: 600 }}>Added from your bank</p>
          <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>Already counted. Fix the shop or category if it's off.</p>
        </div>
        <Button variant="ghost" onClick={allGood} style={{ padding: '7px 14px', fontSize: 13 }}><Icon name="Check" size={13} /> Looks right</Button>
      </div>
      <AnimatePresence initial={false}>
        {shown.map((t) => (
          <motion.div
            key={t.id}
            layout
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, height: 0, transition: { duration: 0.16 } }}
            transition={springSnappy}
            style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 0', borderTop: '1px solid var(--line)' }}
          >
            <div style={{ flex: 1, minWidth: 0 }}>
              <input
                defaultValue={t.title}
                onBlur={(e) => setTitle(t.id, e.target.value)}
                aria-label="Shop"
                style={{ width: '100%', fontSize: 14, fontWeight: 600, background: 'transparent', border: 'none', color: 'var(--text)', padding: 0 }}
              />
              <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>{prettyDate(t.date)}{t.fromApp ? ` · ${t.fromApp}` : ''}</p>
            </div>
            <Select value={t.category} onChange={(e) => setCat(t.id, e.target.value)} style={{ width: 118, padding: '6px 8px', fontSize: 12 }} aria-label="Category">
              {[...new Set([...cats, t.category])].map((c) => <option key={c} value={c}>{c}</option>)}
            </Select>
            <span className="num" style={{ width: 70, textAlign: 'right', fontSize: 14, fontWeight: 600 }}>{money(t.amountCents, cur)}</span>
            <button type="button" className="icon-btn" aria-label={`Not a payment: ${t.title}`} onClick={() => remove(t.id)}>
              <Icon name="X" size={14} />
            </button>
          </motion.div>
        ))}
      </AnimatePresence>
      {list.length > 4 && (
        <button type="button" className="press" onClick={() => setShowAll((v) => !v)} style={{ fontSize: 12, fontWeight: 500, color: 'var(--accent)', marginTop: 6 }}>
          {showAll ? 'Show fewer' : `And ${list.length - 4} more`}
        </button>
      )}
    </Card>
  );
}

/** Android's state for this, refreshed whenever you come back to the app (after the settings screen, say). */
function useNoticeStatus(): NoticeStatus | null {
  const [st, setSt] = useState<NoticeStatus | null>(null);
  const refresh = useCallback(() => { void bankNotesStatus().then(setSt); }, []);
  useEffect(() => {
    refresh();
    const h = () => { if (document.visibilityState === 'visible') refresh(); };
    document.addEventListener('visibilitychange', h);
    const iv = window.setInterval(refresh, 4000);
    return () => { document.removeEventListener('visibilitychange', h); window.clearInterval(iv); };
  }, [refresh]);
  return st;
}

/** The setting: what it reads and keeps, the switch, which apps, and Android's permission. */
export function BankNotesCard() {
  const { data, update } = useStore();
  const cfg = data.settings.bankNotes;
  const on = !!cfg?.enabled;
  const apps = cfg?.apps ?? [];
  const available = bankNotesAvailable();
  const status = useNoticeStatus();
  const [picking, setPicking] = useState(false);

  const setOn = (v: boolean) => {
    update((d) => { d.settings.bankNotes = { ...(d.settings.bankNotes ?? { apps: [] }), enabled: v }; });
    if (v && apps.length === 0) setPicking(true);
  };
  const added = data.transactions.filter((t) => t.fromApp).length;

  return (
    <Card style={{ padding: 20 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <span style={rowIcon('var(--accent-soft)')}><Icon name="Bolt" size={16} style={{ color: 'var(--accent)' }} /></span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <p style={{ fontSize: 14, fontWeight: 500 }}>Payments from bank notifications</p>
          <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>{on ? (apps.length ? `On · ${apps.map((a) => a.label).join(', ')}` : 'On · pick your bank app') : 'Off'}</p>
        </div>
        {available && <Toggle checked={on} onChange={setOn} label="Add payments from bank notifications" />}
      </div>

      <div style={{ marginTop: 14, padding: '12px 14px', borderRadius: 'var(--r-sm)', background: 'var(--surface-tint)', fontSize: 12, lineHeight: 1.55, color: 'var(--text-secondary)' }}>
        <p style={{ fontWeight: 600, color: 'var(--text)', marginBottom: 4 }}>What it reads and keeps</p>
        <p>When your bank app shows a payment notification, the amount and the shop name are added to Money by themselves.</p>
        <p style={{ marginTop: 6 }}>It only looks at notifications from the apps you pick here, and only ones that mention an amount of money. Those wait on your phone until you next open LifeReimagined. Then it keeps the amount, the shop name and the time, and throws the rest of the text away.</p>
        <p style={{ marginTop: 6 }}>Notifications from every other app are ignored and never saved. Nothing leaves your phone.</p>
        <p style={{ marginTop: 6 }}>Money coming in, declined cards, login codes and offers are skipped.</p>
      </div>

      {!available && (
        <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 12 }}>This works in the Android app only.</p>
      )}

      {available && on && (
        <>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginTop: 14 }}>
            {apps.map((a) => <Chip key={a.pkg}>{a.label}</Chip>)}
            <button type="button" className="press" onClick={() => setPicking(true)} style={{ fontSize: 12, fontWeight: 500, color: 'var(--accent)' }}>
              {apps.length ? 'Change apps' : 'Pick your bank app'}
            </button>
          </div>
          {status && !status.access && (
            <div style={{ marginTop: 14, padding: '12px 14px', borderRadius: 'var(--r-sm)', border: '1px solid var(--warn)', fontSize: 12, lineHeight: 1.55 }}>
              <p style={{ fontWeight: 600 }}>One step in Android settings</p>
              <p style={{ color: 'var(--text-secondary)', margin: '4px 0 10px' }}>
                Android needs you to allow notification access for LifeReimagined. Android's switch covers all notifications; the app still ignores every app you didn't pick.
              </p>
              <Button onClick={() => void openNotificationAccess()}>Open Android settings</Button>
              <p style={{ color: 'var(--text-muted)', marginTop: 10 }}>
                If Android says it's a restricted setting: open App info, tap the ⋮ menu at the top, choose "Allow restricted settings", then try again.
              </p>
              <button type="button" className="press" onClick={() => void openAppSettings()} style={{ fontSize: 12, fontWeight: 500, color: 'var(--accent)', marginTop: 4 }}>Open App info</button>
            </div>
          )}
          {status?.access && apps.length > 0 && (
            <p style={{ fontSize: 12, color: 'var(--good)', marginTop: 12 }}>
              Ready. {added > 0 ? `${added} payment${added === 1 ? '' : 's'} added so far.` : 'Your next card payment will show up here.'}
            </p>
          )}
        </>
      )}

      {available && !on && status?.access && (
        <div style={{ marginTop: 12, fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.5 }}>
          <p>Android still allows notification access, but the app ignores everything while this is off. You can take the access away too.</p>
          <button type="button" className="press" onClick={() => void openNotificationAccess()} style={{ fontSize: 12, fontWeight: 500, color: 'var(--accent)', marginTop: 4 }}>Open Android settings</button>
        </div>
      )}

      <PickBankApps open={picking} onClose={() => setPicking(false)} />
    </Card>
  );
}

function PickBankApps({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { data, update } = useStore();
  const [apps, setApps] = useState<PhoneApp[] | null>(null);
  const [q, setQ] = useState('');
  const [picked, setPicked] = useState<Map<string, string>>(new Map());

  useEffect(() => {
    if (!open) return;
    setQ('');
    setPicked(new Map((data.settings.bankNotes?.apps ?? []).map((a) => [a.pkg, a.label])));
    if (!apps) void listPhoneApps().then(setApps);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const list = useMemo(() => {
    const all = (apps ?? []).slice().sort((a, b) => Number(looksLikeBank(b.label)) - Number(looksLikeBank(a.label)) || a.label.localeCompare(b.label));
    const s = q.trim().toLowerCase();
    return s ? all.filter((a) => a.label.toLowerCase().includes(s)) : all;
  }, [apps, q]);

  const toggle = (a: PhoneApp) => setPicked((prev) => {
    const n = new Map(prev);
    if (n.has(a.pkg)) n.delete(a.pkg); else n.set(a.pkg, a.label);
    return n;
  });
  const save = () => {
    update((d) => {
      d.settings.bankNotes = { ...(d.settings.bankNotes ?? { enabled: true }), apps: [...picked].map(([pkg, label]) => ({ pkg, label })) };
    });
    onClose();
  };

  return (
    <Sheet open={open} onClose={onClose} title="Which apps show your payments?">
      <p style={{ fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.5, marginBottom: 10 }}>
        Pick your bank, and Google Wallet if you pay with your phone. Only these apps' notifications are read.
      </p>
      <TextInput placeholder="Search apps" value={q} onChange={(e) => setQ(e.target.value)} />
      <div style={{ maxHeight: '46vh', overflowY: 'auto', margin: '10px 0 14px' }}>
        {apps === null && <p style={{ fontSize: 13, color: 'var(--text-muted)', padding: 8 }}>Looking at your apps…</p>}
        {apps !== null && list.length === 0 && <p style={{ fontSize: 13, color: 'var(--text-muted)', padding: 8 }}>No apps found.</p>}
        {list.map((a) => {
          const sel = picked.has(a.pkg);
          return (
            <button
              key={a.pkg}
              type="button"
              className="press"
              onClick={() => toggle(a)}
              aria-pressed={sel}
              style={{ display: 'flex', alignItems: 'center', gap: 12, width: '100%', padding: '8px 6px', borderBottom: '1px solid var(--line)', textAlign: 'left' }}
            >
              {a.icon ? <img src={a.icon} alt="" width={30} height={30} style={{ borderRadius: 8 }} /> : <span style={{ width: 30, height: 30, borderRadius: 8, background: 'var(--surface-tint)' }} />}
              <span style={{ flex: 1, fontSize: 14 }}>{a.label}</span>
              <span style={{ width: 22, height: 22, borderRadius: 'var(--r-pill)', border: `1.5px solid ${sel ? 'var(--accent)' : 'var(--line-strong)'}`, background: sel ? 'var(--accent)' : 'transparent', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                {sel && <Icon name="Check" size={13} style={{ color: 'var(--accent-contrast)' }} />}
              </span>
            </button>
          );
        })}
      </div>
      <Button onClick={save} style={{ width: '100%', justifyContent: 'center' }}>
        {picked.size ? `Use ${picked.size} app${picked.size === 1 ? '' : 's'}` : 'Save'}
      </Button>
    </Sheet>
  );
}
