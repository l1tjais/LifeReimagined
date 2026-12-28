// Meals → Kitchen: what you have, and what you could cook with it.
// Matching lives in kitchenLogic.ts. Ticking something off the shopping list
// adds it here (Meals.tsx does that), so the list mostly fills itself.
import { AnimatePresence, motion } from 'framer-motion';
import { useMemo, useState } from 'react';
import { useStore } from '../../lib/store';
import { useToast } from '../../ui/Toast';
import { todayISO } from '../../lib/date';
import { uid } from '../../lib/format';
import { hapticTap } from '../../lib/native';
import { Button, Card, Icon } from '../../ui/bits';
import { TextInput } from '../../ui/Sheet';
import { springSnappy } from '../../ui/motion';
import type { KitchenItem, Recipe } from '../../types';
import { COMMON_ITEMS, addToKitchen, cookable, stem, type KitchenMatch } from './kitchenLogic';

const GROUPS: { missing: number; title: string; hint: string }[] = [
  { missing: 0, title: 'Ready to cook', hint: 'You have everything' },
  { missing: 1, title: 'One thing missing', hint: '' },
  { missing: 2, title: 'Two things missing', hint: '' },
];
const SHOW = 4;

export function Kitchen({ onOpen }: { onOpen: (r: Recipe) => void }) {
  const { data, update } = useStore();
  const toast = useToast();
  const [draft, setDraft] = useState('');
  const [allCommon, setAllCommon] = useState(false);
  const [more, setMore] = useState<Record<number, boolean>>({});

  const matches = useMemo(() => cookable(data, 2), [data.recipes, data.kitchen]);
  const inKitchen = (name: string) => data.kitchen.some((k) => stem(k.name) === stem(name));
  const common = COMMON_ITEMS.filter((c) => !inKitchen(c));

  const add = (names: string[]) => {
    const added = addToKitchen(data.kitchen, names, todayISO(), uid);
    if (!added.length) return;
    hapticTap();
    update((d) => { d.kitchen.push(...added); });
  };

  const addDraft = () => {
    add(draft.split(/[,;\n]+/));
    setDraft('');
  };

  const remove = (item: KitchenItem) => {
    hapticTap();
    update((d) => { d.kitchen = d.kitchen.filter((k) => k.id !== item.id); });
    toast(`${item.name} used up`, () => { update((d) => { d.kitchen.push(item); }); });
  };

  const clearAll = () => {
    const before = data.kitchen;
    update((d) => { d.kitchen = []; });
    toast('Kitchen list cleared', () => { update((d) => { d.kitchen = before; }); });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <Card style={{ padding: 18 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 10 }}>
          <p style={{ fontSize: 14, fontWeight: 600 }}>In your kitchen</p>
          {data.kitchen.length > 0 && (
            <button type="button" onClick={clearAll} style={{ fontSize: 12, color: 'var(--text-muted)' }}>Clear all</button>
          )}
        </div>
        <p style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 3, lineHeight: 1.45 }}>
          Tap something when it's used up. Things you tick off the shopping list land here by themselves.
        </p>

        <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
          <TextInput
            placeholder="Add what you have (eggs, rice…)"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') addDraft(); }}
            style={{ flex: 1 }}
            aria-label="Add to your kitchen"
          />
          <Button onClick={addDraft} disabled={!draft.trim()}><Icon name="Plus" size={15} /> Add</Button>
        </div>

        {data.kitchen.length > 0 && (
          <div className="lr-kitchen-chips" style={{ marginTop: 12 }}>
            <AnimatePresence initial={false}>
              {data.kitchen.map((k) => (
                <motion.button
                  key={k.id}
                  layout
                  type="button"
                  initial={{ opacity: 0, scale: 0.8 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.8, transition: { duration: 0.14 } }}
                  transition={springSnappy}
                  className="lr-kitchen-chip press"
                  onClick={() => remove(k)}
                  aria-label={`${k.name}, tap when used up`}
                >
                  {k.name}
                  <Icon name="X" size={12} />
                </motion.button>
              ))}
            </AnimatePresence>
          </div>
        )}

        {common.length > 0 && (
          <>
            <p className="eyebrow" style={{ marginTop: 16, marginBottom: 8 }}>Quick add</p>
            <div className="lr-kitchen-chips">
              {(allCommon ? common : common.slice(0, 10)).map((c) => (
                <button key={c} type="button" className="lr-kitchen-chip is-add press" onClick={() => add([c])}>
                  <Icon name="Plus" size={12} />{c}
                </button>
              ))}
              {common.length > 10 && (
                <button type="button" className="lr-kitchen-more" onClick={() => setAllCommon((v) => !v)}>
                  {allCommon ? 'Fewer' : `${common.length - 10} more`}
                </button>
              )}
            </div>
          </>
        )}
      </Card>

      <Card style={{ padding: '18px 18px 10px' }}>
        <p style={{ fontSize: 14, fontWeight: 600 }}>What you could cook</p>
        {data.kitchen.length === 0 ? (
          <p style={{ fontSize: 13, color: 'var(--text-secondary)', margin: '6px 0 10px', lineHeight: 1.5 }}>
            Add a few things you have, and recipes that use them show up here: your own first, then simple starter ones.
          </p>
        ) : matches.length === 0 ? (
          <p style={{ fontSize: 13, color: 'var(--text-secondary)', margin: '6px 0 10px', lineHeight: 1.5 }}>
            Nothing fits yet. Add a couple more things, or save a recipe you like making.
          </p>
        ) : (
          GROUPS.map((g) => {
            const list = matches.filter((m) => m.missing.length === g.missing);
            if (!list.length) return null;
            const shown = more[g.missing] ? list : list.slice(0, SHOW);
            return (
              <div key={g.missing} style={{ marginTop: 12 }}>
                <p className="eyebrow" style={{ color: g.missing === 0 ? 'var(--good)' : undefined }}>{g.title}</p>
                {shown.map((m) => <MatchRow key={m.recipe.id} m={m} onOpen={onOpen} />)}
                {list.length > SHOW && (
                  <button type="button" className="lr-kitchen-more" style={{ margin: '6px 0 4px' }} onClick={() => setMore((x) => ({ ...x, [g.missing]: !x[g.missing] }))}>
                    {more[g.missing] ? 'Show fewer' : `Show ${list.length - SHOW} more`}
                  </button>
                )}
              </div>
            );
          })
        )}
        <p style={{ fontSize: 12, color: 'var(--text-muted)', margin: '12px 0 6px' }}>
          Salt, pepper, oil and water are counted as always there.
        </p>
      </Card>
    </div>
  );
}

function MatchRow({ m, onOpen }: { m: KitchenMatch; onOpen: (r: Recipe) => void }) {
  const r = m.recipe;
  return (
    <button type="button" className="lr-kitchen-row press" onClick={() => { hapticTap(); onOpen(r); }}>
      <span className="lr-kitchen-row-icon"><Icon name="ChefHat" size={15} /></span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span className="lr-kitchen-row-name">{r.name}</span>
        <span className="lr-kitchen-row-meta">
          <span style={{ textTransform: 'capitalize' }}>{r.kind}</span> · {r.minutes} min
          {m.missing.length > 0 ? <> · needs {m.missing.join(' and ').toLowerCase()}</> : null}
          {!m.mine && <> · starter</>}
        </span>
      </span>
      <Icon name="ChevronRight" size={15} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
    </button>
  );
}
