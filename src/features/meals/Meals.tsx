import { AnimatePresence, motion } from 'framer-motion';
import { useMemo, useState } from 'react';
import { useStore } from '../../lib/store';
import { useToast } from '../../ui/Toast';
import { ingredientName, kcalToday, proteinToday } from '../../lib/selectors';
import { addDays, todayISO, weekdayShort } from '../../lib/date';
import { uid } from '../../lib/format';
import { Button, Card, Chip, EmptyState, Icon, Segmented } from '../../ui/bits';
import { Stagger, StaggerItem, springSnappy, springSoft } from '../../ui/motion';
import { Field, NumberInput, Select, Sheet, TextArea, TextInput } from '../../ui/Sheet';
import { useAddEffect } from '../../lib/useAddEffect';
import { useIsCompact } from '../../lib/native';
import type { Recipe, ShoppingItem } from '../../types';
import { ChooseWhatShows } from '../../ui/Fold';
import { useUI } from '../../lib/ui';
import { featureOn } from '../../lib/features';
import { Kitchen } from './Kitchen';
import { MEALS_VIEW_KEY, addToKitchen, isStarter, matchRecipe, mealForHour } from './kitchenLogic';

type View = 'plan' | 'kitchen' | 'recipes' | 'shopping';

function takeOpenView(): View {
  try {
    const v = sessionStorage.getItem(MEALS_VIEW_KEY);
    sessionStorage.removeItem(MEALS_VIEW_KEY);
    if (v === 'kitchen' || v === 'recipes' || v === 'shopping') return v;
  } catch { /* ignore */ }
  return 'plan';
}

const AISLE_ORDER = ['Produce', 'Protein', 'Dairy', 'Bakery & Grains', 'Pantry & Other'] as const;
type Aisle = (typeof AISLE_ORDER)[number];

function aisleFor(name: string): Aisle {
  const n = name.toLowerCase();
  if (/(apple|banana|berr|tomato|spinach|broccoli|green bean|carrot|onion|garlic|lemon|lime|avocado|pepper|lettuce|cucumber|potato|herb|salad|mushroom)/.test(n)) {
    return 'Produce';
  }
  if (/(chicken|beef|pork|salmon|fish|tuna|shrimp|turkey|egg|tofu|lentil|bean|chickpea)/.test(n)) {
    return 'Protein';
  }
  if (/(milk|yogurt|cheese|butter|cream|kefir|curd)/.test(n)) {
    return 'Dairy';
  }
  if (/(bread|toast|oat|rice|pasta|noodle|flour|tortilla|wrap|cereal|bagel|chia)/.test(n)) {
    return 'Bakery & Grains';
  }
  return 'Pantry & Other';
}

export function Meals() {
  const { data, update } = useStore();
  const toast = useToast();
  const [view, setView] = useState<View>(takeOpenView);
  const kitchenOn = featureOn(data, 'meals.kitchen');
  const { navigate } = useUI();
  const compact = useIsCompact();
  const [recipeOpen, setRecipeOpen] = useState<Recipe | null>(null);
  const [editingRecipeId, setEditingRecipeId] = useState<string | null>(null);
  const [surprisedId, setSurprisedId] = useState<string | null>(null);
  const [assignOpen, setAssignOpen] = useState<{ date: string; slot: Recipe['kind'] } | null>(null);

  // Recipe form fields (shared for New + Edit)
  const [newName, setNewName] = useState('');
  const [newKind, setNewKind] = useState<Recipe['kind']>('lunch');
  const [newMin, setNewMin] = useState('');
  const [newKcal, setNewKcal] = useState('');
  const [newProtein, setNewProtein] = useState('');
  const [newIng, setNewIng] = useState('');
  const [newSteps, setNewSteps] = useState('');

  // Pantry filter (Feature 8)
  const [pantryQuery, setPantryQuery] = useState('');

  // Shopping manual add & aisle view (Feature 1)
  const [manualItem, setManualItem] = useState('');
  const [groupByAisle, setGroupByAisle] = useState(true);

  const resetRecipeDraft = () => {
    setEditingRecipeId(null);
    setNewName('');
    setNewKind('lunch');
    setNewMin('');
    setNewKcal('');
    setNewProtein('');
    setNewIng('');
    setNewSteps('');
  };

  const openNewRecipe = () => {
    resetRecipeDraft();
    setRecipeOpen({ id: '', name: '', kind: 'lunch', minutes: 20, kcal: 400, protein: 0, ingredients: [], steps: [] });
  };

  const openEditRecipe = (r: Recipe) => {
    setEditingRecipeId(r.id);
    setNewName(r.name);
    setNewKind(r.kind);
    setNewMin(String(r.minutes));
    setNewKcal(String(r.kcal));
    setNewProtein(String(r.protein || 0));
    setNewIng(r.ingredients.join('\n'));
    setNewSteps(r.steps.join('\n'));
    setRecipeOpen({ ...r, id: '' }); // switches sheet to form mode while editingRecipeId tracks target
  };

  useAddEffect((t) => {
    if (t !== 'meal') return;
    setView('plan');
    const today = todayISO();
    const hour = new Date().getHours();
    const preferred: Recipe['kind'] = hour < 11 ? 'breakfast' : hour < 16 ? 'lunch' : 'dinner';
    const slots: Recipe['kind'][] = ['breakfast', 'lunch', 'dinner'];
    const openSlots = slots.filter((s) => !data.mealPlan.some((m) => m.date === today && m.slot === s));
    const slot = openSlots.includes(preferred) ? preferred : (openSlots[0] ?? preferred);
    setAssignOpen({ date: today, slot });
  });

  const week = Array.from({ length: 7 }, (_, i) => addDays(todayISO(), i));
  const shoppingLeft = data.shopping.filter((s) => !s.checked).length;

  const addToPlan = (recipeId: string) => {
    if (!assignOpen) return;
    update((d) => {
      d.mealPlan = d.mealPlan.filter((m) => !(m.date === assignOpen.date && m.slot === assignOpen.slot));
      d.mealPlan.push({ id: uid(), date: assignOpen.date, slot: assignOpen.slot, recipeId });
    });
    const r = data.recipes.find((x) => x.id === recipeId);
    if (r) {
      update((d) => {
        for (const ing of r.ingredients) {
          const name = ingredientName(ing);
          if (!d.shopping.some((s) => s.name.toLowerCase() === name.toLowerCase())) {
            d.shopping.push({ id: uid(), name, checked: false, addedFrom: r.id });
          }
        }
      });
    }
    setAssignOpen(null);
    toast('Added to plan · ingredients to shopping list');
  };

  const removeFromPlan = () => {
    if (!assignOpen) return;
    update((d) => {
      d.mealPlan = d.mealPlan.filter((m) => !(m.date === assignOpen.date && m.slot === assignOpen.slot));
    });
    setAssignOpen(null);
    toast('Removed meal from plan');
  };

  const addMissingToShopping = (r: Recipe, missing: string[]) => {
    if (!missing.length) return;
    const existing = new Set(data.shopping.map((s) => s.name.toLowerCase()));
    const toAdd: ShoppingItem[] = [];
    for (const name of missing) {
      const key = name.toLowerCase();
      if (!key || existing.has(key)) continue;
      existing.add(key);
      toAdd.push({ id: uid(), name, checked: false, addedFrom: r.id });
    }
    if (!toAdd.length) {
      toast('Already on your shopping list');
      return;
    }
    const addedIds = new Set(toAdd.map((x) => x.id));
    update((d) => { d.shopping.push(...toAdd); });
    toast(`Added ${toAdd.length} missing item${toAdd.length === 1 ? '' : 's'}`, () => {
      update((d) => { d.shopping = d.shopping.filter((s) => !addedIds.has(s.id)); });
    });
  };

  // "Surprise me" — pick a random recipe, reveal it in the detail sheet
  // and drop its ingredients onto the shopping list (deduped, undoable).
  const surpriseMe = () => {
    if (data.recipes.length === 0) {
      toast('No recipes yet — add one first');
      return;
    }
    const pool = data.recipes.length > 1
      ? data.recipes.filter((r) => r.id !== surprisedId)
      : data.recipes;
    const pick = pool[Math.floor(Math.random() * pool.length)];
    setSurprisedId(pick.id);
    setEditingRecipeId(null);
    setRecipeOpen(pick);
    const existing = new Set(data.shopping.map((s) => s.name.toLowerCase()));
    const newItems: ShoppingItem[] = [];
    for (const ing of pick.ingredients) {
      const name = ingredientName(ing);
      const key = name.toLowerCase();
      if (!key || existing.has(key)) continue;
      existing.add(key);
      newItems.push({ id: uid(), name, checked: false, addedFrom: pick.id });
    }
    if (newItems.length > 0) {
      const addedIds = new Set(newItems.map((x) => x.id));
      update((d) => {
        d.shopping.push(...newItems);
      });
      toast(`Surprise: ${pick.name} — ${newItems.length} ingredient${newItems.length === 1 ? '' : 's'} added`, () => {
        update((d) => { d.shopping = d.shopping.filter((s) => !addedIds.has(s.id)); });
      });
    } else {
      toast(`Surprise: ${pick.name} — you have everything`);
    }
  };

  const addManualShopping = () => {
    const clean = manualItem.trim();
    if (!clean) return;
    if (data.shopping.some((s) => s.name.toLowerCase() === clean.toLowerCase() && !s.checked)) {
      toast('Already on your list');
      setManualItem('');
      return;
    }
    const item: ShoppingItem = { id: uid(), name: clean, checked: false };
    update((d) => { d.shopping.unshift(item); });
    setManualItem('');
  };

  const toggleShopping = (id: string) => {
    update((d) => {
      const item = d.shopping.find((s) => s.id === id);
      if (!item) return;
      item.checked = !item.checked;
      // Bought it: it's in the kitchen now.
      if (item.checked && kitchenOn) d.kitchen.push(...addToKitchen(d.kitchen, [item.name], todayISO(), uid));
    });
  };

  // "Cook it today": put it in today's meal for this time of day. A starter recipe is saved first.
  const cookToday = (r: Recipe) => {
    const slot = mealForHour(new Date().getHours());
    const today = todayISO();
    const saved = data.recipes.some((x) => x.id === r.id);
    const recipeId = saved ? r.id : uid();
    const before = data.mealPlan.find((m) => m.date === today && m.slot === slot);
    update((d) => {
      if (!saved) d.recipes.push({ ...structuredClone(r), id: recipeId });
      d.mealPlan = d.mealPlan.filter((m) => !(m.date === today && m.slot === slot));
      d.mealPlan.push({ id: uid(), date: today, slot, recipeId });
    });
    setRecipeOpen(null);
    toast(`${r.name} is today's ${slot}`, () => {
      update((d) => {
        d.mealPlan = d.mealPlan.filter((m) => !(m.date === today && m.slot === slot));
        if (before) d.mealPlan.push(before);
        if (!saved) d.recipes = d.recipes.filter((x) => x.id !== recipeId);
      });
    });
  };

  const saveStarter = (r: Recipe) => {
    const id = uid();
    update((d) => { d.recipes.push({ ...structuredClone(r), id }); });
    setRecipeOpen({ ...r, id });
    toast('Saved to your recipes');
  };

  const removeShopping = (id: string) => {
    const removed = data.shopping.find((s) => s.id === id);
    if (!removed) return;
    update((d) => { d.shopping = d.shopping.filter((s) => s.id !== id); });
    toast(`Removed ${removed.name}`, () => {
      update((d) => { d.shopping.push(removed); });
    });
  };

  const clearChecked = () => {
    const removed = data.shopping.filter((s) => s.checked);
    update((d) => { d.shopping = d.shopping.filter((s) => !s.checked); });
    toast(`Cleared ${removed.length} item${removed.length === 1 ? '' : 's'}`, () => {
      update((d) => { d.shopping.push(...structuredClone(removed)); });
    });
  };

  const saveRecipe = () => {
    if (!newName.trim()) return;
    const payload: Recipe = {
      id: editingRecipeId ?? uid(),
      name: newName.trim(),
      kind: newKind,
      minutes: parseInt(newMin, 10) || 20,
      kcal: parseInt(newKcal, 10) || 400,
      protein: Math.max(0, parseInt(newProtein, 10) || 0),
      ingredients: newIng.split('\n').map((s) => s.trim()).filter(Boolean),
      steps: newSteps.split('\n').map((s) => s.trim()).filter(Boolean),
    };
    if (editingRecipeId) {
      update((d) => {
        const idx = d.recipes.findIndex((x) => x.id === editingRecipeId);
        if (idx >= 0) {
          payload.favorite = d.recipes[idx].favorite;
          d.recipes[idx] = payload;
        }
      });
      toast('Recipe updated');
    } else {
      update((d) => { d.recipes.push(payload); });
      toast('Recipe saved');
    }
    setRecipeOpen(null);
    resetRecipeDraft();
  };

  // Pantry matching (Feature 8)
  const pantryTokens = useMemo(
    () =>
      pantryQuery
        .toLowerCase()
        .split(/[,\s]+/)
        .map((s) => s.trim())
        .filter((s) => s.length >= 2),
    [pantryQuery],
  );

  const recipeMatches = useMemo(() => {
    return data.recipes
      .map((r) => {
        const names = r.ingredients.map(ingredientName);
        if (!pantryTokens.length) return { recipe: r, matched: 0, total: names.length, missing: [] as string[] };
        const missing: string[] = [];
        let matched = 0;
        for (const name of names) {
          const lower = name.toLowerCase();
          if (pantryTokens.some((tok) => lower.includes(tok))) matched += 1;
          else missing.push(name);
        }
        return { recipe: r, matched, total: names.length, missing };
      })
      .sort((a, b) => {
        if (!pantryTokens.length) return 0;
        const aRatio = a.total ? a.matched / a.total : 0;
        const bRatio = b.total ? b.matched / b.total : 0;
        if (bRatio !== aRatio) return bRatio - aRatio;
        return b.matched - a.matched;
      });
  }, [data.recipes, pantryTokens]);

  const shoppingGroups = useMemo(() => {
    const unchecked = data.shopping.filter((s) => !s.checked);
    const checked = data.shopping.filter((s) => s.checked);
    if (!groupByAisle) {
      return [{ label: '', items: data.shopping }];
    }
    const groups: { label: string; items: ShoppingItem[] }[] = [];
    for (const aisle of AISLE_ORDER) {
      const items = unchecked.filter((s) => aisleFor(s.name) === aisle);
      if (items.length) groups.push({ label: aisle, items });
    }
    if (checked.length) groups.push({ label: 'Done', items: checked });
    return groups;
  }, [data.shopping, groupByAisle]);

  const currentSlotPlanned = assignOpen
    ? data.mealPlan.find((m) => m.date === assignOpen.date && m.slot === assignOpen.slot)
    : undefined;

  return (
    <div style={{ maxWidth: 'var(--content-max)', margin: '0 auto' }}>
      <Stagger style={{ display: 'flex', flexDirection: 'column', gap: 'var(--page-gap)' }}>
        <StaggerItem>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: 10 }}>
            <div>
              <p className="eyebrow">Plan, cook, enjoy</p>
              <h1 className="lr-page-title">Meals</h1>
            </div>
            {(view === 'recipes' || !compact) && (
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <Button variant="ghost" onClick={surpriseMe}>
                <motion.span
                  key={surprisedId ?? 'idle'}
                  initial={{ rotate: -20, scale: 0.7, opacity: 0 }}
                  animate={{ rotate: 0, scale: 1, opacity: 1 }}
                  transition={springSnappy}
                  style={{ display: 'inline-flex' }}
                >
                  <Icon name="Sparkles" size={15} style={{ color: 'var(--sand)' }} />
                </motion.span>
                Surprise me
              </Button>
              <Button variant="ghost" onClick={openNewRecipe}>
                <Icon name="Plus" size={15} /> New recipe
              </Button>
            </div>
            )}
          </div>
        </StaggerItem>

        <StaggerItem>
          <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
            <Segmented
              value={view}
              onChange={setView}
              options={[
                { value: 'plan', label: compact && kitchenOn ? 'Week' : 'Week plan' },
                ...(kitchenOn ? [{ value: 'kitchen' as const, label: 'Kitchen' }] : []),
                { value: 'recipes', label: 'Recipes' },
                { value: 'shopping', label: `Shopping (${shoppingLeft})` },
              ]}
            />
            {!compact && <Chip tone="accent">{kcalToday(data)} kcal planned today</Chip>}
            {!compact && <Chip>{proteinToday(data)} g protein</Chip>}
          </div>
        </StaggerItem>

        <AnimatePresence mode="wait">
          {view === 'plan' && (
            <motion.div key="plan" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={springSoft}>
              {compact ? (
                <Card style={{ padding: '6px 16px' }}>
                  {week.map((day, di) => {
                    const slots = (['breakfast', 'lunch', 'dinner'] as const).map((slot) => {
                      const entry = data.mealPlan.find((m) => m.date === day && m.slot === slot);
                      return { slot, r: entry ? data.recipes.find((x) => x.id === entry.recipeId) ?? null : null };
                    });
                    const planned = slots.filter((x) => x.r);
                    const empty = slots.filter((x) => !x.r);
                    const isToday = day === todayISO();
                    return (
                      <div key={day} className="lr-mealday">
                        <div className="lr-mealday-head">
                          <span style={{ color: isToday ? 'var(--accent)' : undefined }}>{di === 0 ? 'Today' : weekdayShort(day)}</span>
                          {isToday && planned.length > 0 && <small>{kcalToday(data)} kcal · {proteinToday(data)} g protein</small>}
                        </div>
                        {planned.map(({ slot, r }) => (
                          <button key={slot} type="button" className="lr-mealday-row press" onClick={() => setAssignOpen({ date: day, slot })}>
                            <span className="lr-mealday-slot">{slot}</span>
                            <span className="lr-mealday-name">{r!.name}</span>
                          </button>
                        ))}
                        {empty.length > 0 && (
                          <div className="lr-mealday-add">
                            {empty.map(({ slot }) => (
                              <button key={slot} type="button" onClick={() => setAssignOpen({ date: day, slot })}>+ {slot}</button>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </Card>
              ) : (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 14 }}>
                <Card style={{ padding: 20, gridColumn: '1 / -1' }}>
                  <p style={{ fontSize: 14, fontWeight: 500, marginBottom: 14 }}>Next 7 days</p>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: 10 }}>
                    {week.map((day, di) => (
                      <div key={day} style={{
                        background: 'var(--surface-tint)', borderRadius: 'var(--r-md)', padding: 12, minHeight: 150,
                        border: day === todayISO() ? '1.5px solid var(--accent)' : '1px solid transparent',
                      }}>
                        <p style={{ fontSize: 12, fontWeight: 500, color: day === todayISO() ? 'var(--accent)' : 'var(--text-secondary)', marginBottom: 8 }}>
                          {di === 0 ? 'Today' : weekdayShort(day)}
                        </p>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                          {(['breakfast', 'lunch', 'dinner'] as const).map((slot) => {
                            const entry = data.mealPlan.find((m) => m.date === day && m.slot === slot);
                            const r = entry ? data.recipes.find((x) => x.id === entry.recipeId) : null;
                            return (
                              <motion.button
                                key={slot}
                                whileHover={{ scale: 1.03 }}
                                whileTap={{ scale: 0.97 }}
                                onClick={() => setAssignOpen({ date: day, slot })}
                                className="press"
                                style={{
                                  textAlign: 'left', borderRadius: 'var(--r-sm)', padding: '7px 9px', width: '100%',
                                  background: r ? 'var(--surface-glass-strong)' : 'transparent',
                                  border: r ? '1px solid var(--line)' : '1px dashed var(--line-strong)',
                                }}
                              >
                                <p style={{ fontSize: 9, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-muted)' }}>{slot}</p>
                                <p style={{ fontSize: 12, fontWeight: 500, color: r ? 'var(--text)' : 'var(--text-muted)', lineHeight: 1.3 }}>
                                  {r ? r.name : '+ add'}
                                </p>
                              </motion.button>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                </Card>
              </div>
              )}
            </motion.div>
          )}

          {view === 'kitchen' && kitchenOn && (
            <motion.div key="kitchen" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={springSoft}>
              <Kitchen onOpen={(r) => { setEditingRecipeId(null); setRecipeOpen(r); }} />
            </motion.div>
          )}

          {view === 'recipes' && (
            <motion.div key="recipes" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={springSoft}
              style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {/* Pantry / Cook with what I have */}
              {data.recipes.length > 0 && (
                <Card style={{ padding: '12px 16px', display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                  <Icon name="Search" size={16} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
                  <input
                    value={pantryQuery}
                    onChange={(e) => setPantryQuery(e.target.value)}
                    placeholder="Cook with what you have (e.g. chicken, oats, spinach)…"
                    style={{ flex: 1, minWidth: 180, border: 'none', outline: 'none', background: 'transparent', fontSize: 14 }}
                  />
                  {pantryQuery && (
                    <button type="button" onClick={() => setPantryQuery('')} className="icon-btn" aria-label="Clear pantry filter">
                      <Icon name="X" size={14} />
                    </button>
                  )}
                </Card>
              )}

              {data.recipes.length === 0 ? (
                <Card><EmptyState icon="ChefHat" title="No recipes yet" body="Save your favorites and build weekly plans from them." action={<Button onClick={openNewRecipe}>Add your first recipe</Button>} /></Card>
              ) : (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(250px, 1fr))', gap: 14 }}>
                  {recipeMatches.map(({ recipe: r, matched, total, missing }, i) => (
                    <motion.div
                      key={r.id}
                      layout
                      initial={{ opacity: 0, y: 16 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ ...springSnappy, delay: i * 0.03 }}
                      whileHover={{ y: -3 }}
                      onClick={() => { setEditingRecipeId(null); setRecipeOpen(r); }}
                      className="card press"
                      style={{ textAlign: 'left', padding: 18, cursor: 'pointer', display: 'flex', flexDirection: 'column' }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                        <span style={{
                          width: 38, height: 38, borderRadius: 'var(--r-sm)', background: 'var(--sand-soft)',
                          display: 'flex', alignItems: 'center', justifyContent: 'center',
                        }}>
                          <Icon name="ChefHat" size={18} style={{ color: 'var(--sand)' }} />
                        </span>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                          {pantryTokens.length > 0 && (
                            <Chip tone={missing.length === 0 ? 'good' : matched > 0 ? 'accent' : 'neutral'}>
                              {missing.length === 0 ? 'Ready!' : `${matched}/${total}`}
                            </Chip>
                          )}
                          {r.favorite && <Icon name="Flame" size={16} style={{ color: 'var(--sand)' }} />}
                          {surprisedId === r.id && <Icon name="Sparkles" size={16} style={{ color: 'var(--accent)' }} />}
                        </div>
                      </div>
                      <p style={{ fontSize: 14, fontWeight: 500, marginTop: 12 }}>{r.name}</p>
                      <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 3 }}>
                        <span style={{ textTransform: 'capitalize' }}>{r.kind}</span> · {r.minutes} min · {r.kcal} kcal{r.protein ? ` · ${r.protein}g P` : ''}
                      </p>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, marginTop: 10 }}>
                        {r.ingredients.slice(0, 3).map((ing) => (
                          <span key={ing} style={{ fontSize: 11, background: 'var(--surface-tint)', padding: '3px 8px', borderRadius: 'var(--r-pill)', color: 'var(--text-secondary)' }}>
                            {ingredientName(ing)}
                          </span>
                        ))}
                        {r.ingredients.length > 3 && <span style={{ fontSize: 11, color: 'var(--text-muted)', alignSelf: 'center' }}>+{r.ingredients.length - 3}</span>}
                      </div>
                      {pantryTokens.length > 0 && matched > 0 && missing.length > 0 && (
                        <button
                          type="button"
                          onClick={(e) => { e.stopPropagation(); addMissingToShopping(r, missing); }}
                          className="press"
                          style={{ marginTop: 10, fontSize: 12, color: 'var(--accent)', fontWeight: 500, textAlign: 'left' }}
                        >
                          + {missing.length} missing to shopping list
                        </button>
                      )}
                    </motion.div>
                  ))}
                </div>
              )}
            </motion.div>
          )}

          {view === 'shopping' && (
            <motion.div key="shopping" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={springSoft}>
              <Card style={{ padding: '12px 10px' }}>
                {/* Manual add input (Feature 1) */}
                <div style={{ display: 'flex', gap: 8, padding: '4px 6px 12px' }}>
                  <TextInput
                    placeholder="Add item (e.g. Coffee beans, Soap)…"
                    value={manualItem}
                    onChange={(e) => setManualItem(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter') addManualShopping(); }}
                    style={{ flex: 1 }}
                  />
                  <Button onClick={addManualShopping}><Icon name="Plus" size={15} /> Add</Button>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '4px 8px 10px', flexWrap: 'wrap', gap: 8 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <p style={{ fontSize: 14, fontWeight: 500 }}>Shopping list</p>
                    <button
                      type="button"
                      onClick={() => setGroupByAisle((v) => !v)}
                      className="press"
                      style={{ fontSize: 12, color: 'var(--text-secondary)', background: 'var(--surface-tint)', padding: '3px 9px', borderRadius: 'var(--r-pill)' }}
                    >
                      {groupByAisle ? 'By aisle' : 'Flat list'}
                    </button>
                  </div>
                  {data.shopping.some((s) => s.checked) && (
                    <button onClick={clearChecked} style={{ fontSize: 12, color: 'var(--accent)', fontWeight: 500 }}>Clear done</button>
                  )}
                </div>

                {data.shopping.length === 0 ? (
                  <EmptyState icon="ShoppingCart" title="List is empty" body="Add items above or assign meals to your week plan." />
                ) : (
                  shoppingGroups.map((group) => (
                    <div key={group.label || 'all'} style={{ marginBottom: group.label ? 8 : 0 }}>
                      {group.label && (
                        <p className="eyebrow" style={{ padding: '8px 10px 4px', color: group.label === 'Done' ? 'var(--text-muted)' : 'var(--accent)' }}>
                          {group.label}
                        </p>
                      )}
                      <AnimatePresence initial={false}>
                        {group.items.map((s, i) => (
                          <motion.div
                            key={s.id}
                            layout
                            initial={{ opacity: 0, y: 8 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, x: 24, transition: { duration: 0.16 } }}
                            transition={{ ...springSnappy, delay: i * 0.015 }}
                            style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 10px', borderBottom: '1px solid var(--line)' }}
                          >
                            <motion.button
                              onClick={() => toggleShopping(s.id)}
                              whileTap={{ scale: 0.8 }}
                              animate={{ scale: 1 }}
                              aria-label={`Toggle ${s.name}`}
                              style={{
                                width: 24, height: 24, borderRadius: 'var(--r-pill)', flexShrink: 0,
                                border: s.checked ? 'none' : '2px solid var(--line-strong)',
                                background: s.checked ? 'var(--good)' : 'transparent',
                                color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center',
                              }}
                            >
                              {s.checked && <Icon name="Check" size={13} />}
                            </motion.button>
                            <p style={{ flex: 1, fontSize: 14, color: s.checked ? 'var(--text-muted)' : 'var(--text)', textDecoration: s.checked ? 'line-through' : 'none' }}>{s.name}</p>
                            {s.addedFrom && <Chip>from recipe</Chip>}
                            <button
                              type="button"
                              className="icon-btn"
                              aria-label={`Remove ${s.name}`}
                              onClick={() => removeShopping(s.id)}
                            >
                              <Icon name="Trash" size={14} />
                            </button>
                          </motion.div>
                        ))}
                      </AnimatePresence>
                    </div>
                  ))
                )}
              </Card>
            </motion.div>
          )}
        </AnimatePresence>
        <ChooseWhatShows onOpen={() => navigate('settings')} />
      </Stagger>

      {/* Recipe detail / new / edit sheet */}
      <Sheet
        open={recipeOpen !== null}
        onClose={() => { setRecipeOpen(null); resetRecipeDraft(); }}
        title={recipeOpen?.id ? recipeOpen.name : editingRecipeId ? 'Edit recipe' : 'New recipe'}
        maxWidth={520}
      >
        {recipeOpen && !recipeOpen.id && (
          <>
            <Field label="Name"><TextInput placeholder="e.g. Sunday pasta" value={newName} onChange={(e) => setNewName(e.target.value)} autoFocus /></Field>
            <Field label="Meal type">
              <Select value={newKind} onChange={(e) => setNewKind(e.target.value as Recipe['kind'])}>
                <option value="breakfast">Breakfast</option>
                <option value="lunch">Lunch</option>
                <option value="dinner">Dinner</option>
                <option value="snack">Snack</option>
              </Select>
            </Field>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10 }}>
              <Field label="Minutes"><NumberInput placeholder="20" value={newMin} onChange={(e) => setNewMin(e.target.value)} /></Field>
              <Field label="Calories"><NumberInput placeholder="400" value={newKcal} onChange={(e) => setNewKcal(e.target.value)} /></Field>
              <Field label="Protein (g)"><NumberInput placeholder="0" value={newProtein} onChange={(e) => setNewProtein(e.target.value)} /></Field>
            </div>
            <Field label="Ingredients (one per line)"><TextArea placeholder={'Oats 60 g\nMilk 200 ml'} value={newIng} onChange={(e) => setNewIng(e.target.value)} /></Field>
            <Field label="Steps (one per line)"><TextArea placeholder={'Boil water\nCook 8 min'} value={newSteps} onChange={(e) => setNewSteps(e.target.value)} /></Field>
            <Button onClick={saveRecipe} style={{ width: '100%', justifyContent: 'center', marginTop: 6 }}>
              {editingRecipeId ? 'Save changes' : 'Save recipe'}
            </Button>
          </>
        )}
        {recipeOpen?.id && (() => {
          const savedRecipe = data.recipes.some((x) => x.id === recipeOpen.id);
          const fit = kitchenOn && data.kitchen.length > 0 ? matchRecipe(recipeOpen, data.kitchen, savedRecipe) : null;
          return (
          <>
            <Chip tone="accent">
              {recipeOpen.kind} · {recipeOpen.minutes} min · {recipeOpen.kcal} kcal{recipeOpen.protein ? ` · ${recipeOpen.protein} g protein` : ''}
            </Chip>
            {!savedRecipe && isStarter(recipeOpen) && <span style={{ marginLeft: 6 }}><Chip>Starter recipe</Chip></span>}
            {fit && (
              <div style={{ marginTop: 14, padding: '10px 12px', borderRadius: 'var(--r-md)', background: fit.missing.length ? 'var(--surface-tint)' : 'var(--good-soft)' }}>
                <p style={{ fontSize: 13, fontWeight: 500, color: fit.missing.length ? 'var(--text)' : 'var(--good)' }}>
                  {fit.missing.length === 0 ? 'You have everything for this' : `You have ${fit.have.length} of ${fit.have.length + fit.missing.length}. Missing: ${fit.missing.join(', ').toLowerCase()}`}
                </p>
                {fit.missing.length > 0 && (
                  <button type="button" onClick={() => addMissingToShopping(recipeOpen, fit.missing)} style={{ fontSize: 12, color: 'var(--accent)', fontWeight: 500, marginTop: 4 }}>
                    + Add {fit.missing.length === 1 ? 'it' : 'them'} to the shopping list
                  </button>
                )}
              </div>
            )}
            <p className="eyebrow" style={{ margin: '16px 0 8px' }}>Ingredients</p>
            {recipeOpen.ingredients.map((ing) => (
              <p key={ing} style={{ fontSize: 14, padding: '5px 0', display: 'flex', gap: 9, alignItems: 'center' }}>
                <span style={{ width: 5, height: 5, borderRadius: 'var(--r-pill)', background: 'var(--sand)', flexShrink: 0 }} />{ing}
              </p>
            ))}
            <p className="eyebrow" style={{ margin: '16px 0 8px' }}>Steps</p>
            {recipeOpen.steps.map((st, i) => (
              <p key={i} style={{ fontSize: 14, padding: '6px 0', color: 'var(--text-secondary)', display: 'flex', gap: 10 }}>
                <span className="num" style={{ color: 'var(--sand)', fontWeight: 500 }}>{i + 1}</span>{st}
              </p>
            ))}
            {!savedRecipe ? (
            <div style={{ display: 'flex', gap: 8, marginTop: 18, flexWrap: 'wrap' }}>
              <Button onClick={() => cookToday(recipeOpen)}><Icon name="ChefHat" size={15} /> Cook it today</Button>
              <Button variant="ghost" onClick={() => saveStarter(recipeOpen)}><Icon name="Plus" size={15} /> Save to my recipes</Button>
            </div>
            ) : (
            <div style={{ display: 'flex', gap: 8, marginTop: 18, flexWrap: 'wrap' }}>
              {fit && <Button onClick={() => cookToday(recipeOpen)}><Icon name="ChefHat" size={15} /> Cook it today</Button>}
              <Button variant="ghost" onClick={() => openEditRecipe(recipeOpen)}>
                <Icon name="Pencil" size={14} /> Edit
              </Button>
              <Button variant="ghost" onClick={() => { update((d) => { const r = d.recipes.find((x) => x.id === recipeOpen.id); if (r) r.favorite = !r.favorite; }); setRecipeOpen(null); }}>
                <Icon name="Flame" size={15} /> {recipeOpen.favorite ? 'Unfavorite' : 'Favorite'}
              </Button>
              <Button variant="danger" onClick={() => { const id = recipeOpen.id; update((d) => { d.recipes = d.recipes.filter((x) => x.id !== id); d.mealPlan = d.mealPlan.filter((m) => m.recipeId !== id); }); setRecipeOpen(null); toast('Recipe deleted'); }}>
                <Icon name="Trash" size={15} /> Delete
              </Button>
            </div>
            )}
          </>
          );
        })()}
      </Sheet>

      {/* Assign meal sheet */}
      <Sheet open={assignOpen !== null} onClose={() => setAssignOpen(null)} title={assignOpen ? `Choose ${assignOpen.slot}` : ''}>
        {assignOpen && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 14 }}>
            <div style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 2 }}>
              {week.map((day, di) => {
                const active = assignOpen.date === day;
                return (
                  <button
                    key={day}
                    onClick={() => setAssignOpen({ ...assignOpen, date: day })}
                    className="press"
                    style={{
                      padding: '5px 11px', borderRadius: 'var(--r-pill)', fontSize: 12, fontWeight: 500, flexShrink: 0,
                      background: active ? 'var(--accent)' : 'var(--surface-tint)',
                      color: active ? 'var(--accent-contrast)' : 'var(--text-secondary)',
                    }}
                  >
                    {di === 0 ? 'Today' : weekdayShort(day)}
                  </button>
                );
              })}
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              {(['breakfast', 'lunch', 'dinner'] as const).map((slot) => {
                const active = assignOpen.slot === slot;
                return (
                  <button
                    key={slot}
                    onClick={() => setAssignOpen({ ...assignOpen, slot })}
                    className="press"
                    style={{
                      flex: 1, padding: '6px 0', borderRadius: 'var(--r-sm)', fontSize: 12, fontWeight: 500, textTransform: 'capitalize',
                      background: active ? 'var(--sand-soft)' : 'var(--surface-tint)',
                      color: active ? 'var(--sand)' : 'var(--text-secondary)',
                      border: active ? '1.5px solid var(--sand)' : '1.5px solid transparent',
                    }}
                  >
                    {slot}
                  </button>
                );
              })}
            </div>
            {currentSlotPlanned && (
              <Button variant="danger" onClick={removeFromPlan} style={{ width: '100%', justifyContent: 'center' }}>
                <Icon name="Trash" size={14} /> Remove current meal
              </Button>
            )}
          </div>
        )}
        {data.recipes.map((r) => (
          <motion.button
            key={r.id}
            whileHover={{ x: 4 }}
            onClick={() => addToPlan(r.id)}
            className="press"
            style={{ display: 'flex', alignItems: 'center', gap: 12, width: '100%', textAlign: 'left', padding: '11px 10px', borderRadius: 'var(--r-sm)' }}
          >
            <span style={{ width: 32, height: 32, borderRadius: 'var(--r-sm)', background: 'var(--sand-soft)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
              <Icon name="ChefHat" size={15} style={{ color: 'var(--sand)' }} />
            </span>
            <span style={{ flex: 1 }}>
              <p style={{ fontSize: 14, fontWeight: 500 }}>{r.name}</p>
              <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>{r.minutes} min · {r.kcal} kcal</p>
            </span>
            <Icon name="ChevronRight" size={15} style={{ color: 'var(--text-muted)' }} />
          </motion.button>
        ))}
        {data.recipes.length === 0 && (
          <EmptyState
            icon="ChefHat"
            title="No recipes yet"
            body="Create a recipe first, then plan your week."
            action={
              <Button onClick={() => { setAssignOpen(null); openNewRecipe(); }}>
                <Icon name="Plus" size={15} /> New recipe
              </Button>
            }
          />
        )}
      </Sheet>
    </div>
  );
}
