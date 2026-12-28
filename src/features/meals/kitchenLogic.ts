// Recipes from what's in your kitchen. You keep a short list of what you have
// (Meals → Kitchen); this file matches it against your own recipes and a small
// set of simple starter recipes, so there is always something to suggest.
// Salt, pepper, oil and water are taken as always there.
import type { AppData, KitchenItem, Recipe } from '../../types';
import { ingredientName } from '../../lib/selectors';

/** Always assumed to be in the kitchen, so they never count as missing. */
export const BASICS = ['salt', 'pepper', 'black pepper', 'oil', 'olive oil', 'vegetable oil', 'water'];

/** Quick picks for filling the kitchen list in a few taps. */
export const COMMON_ITEMS = [
  'Eggs', 'Milk', 'Butter', 'Cheese', 'Yogurt', 'Bread', 'Rice', 'Pasta', 'Oats', 'Potatoes',
  'Onion', 'Garlic', 'Tomatoes', 'Spinach', 'Carrots', 'Peppers', 'Mushrooms', 'Lemon', 'Bananas', 'Apples',
  'Chicken', 'Minced meat', 'Tuna', 'Beans', 'Chickpeas', 'Lentils', 'Tortillas', 'Flour', 'Peanut butter', 'Frozen peas',
];

/** Simple starter recipes, so suggestions work before you've saved any of your own. Ids start with "starter-". */
export const STARTER_RECIPES: Recipe[] = [
  { id: 'starter-omelette', name: 'Cheese and spinach omelette', kind: 'breakfast', minutes: 10, kcal: 380, protein: 24,
    ingredients: ['Eggs 3', 'Cheese 30 g', 'Spinach 1 handful', 'Butter 1 tsp'],
    steps: ['Beat the eggs with a pinch of salt.', 'Melt the butter in a pan and wilt the spinach.', 'Pour in the eggs, scatter the cheese, fold when set.'] },
  { id: 'starter-oats', name: 'Banana oats', kind: 'breakfast', minutes: 6, kcal: 390, protein: 13,
    ingredients: ['Oats 60 g', 'Milk 250 ml', 'Bananas 1', 'Peanut butter 1 tbsp'],
    steps: ['Simmer the oats in the milk for 4 minutes, stirring.', 'Slice the banana on top and add the peanut butter.'] },
  { id: 'starter-toast-eggs', name: 'Eggs on toast', kind: 'breakfast', minutes: 8, kcal: 350, protein: 18,
    ingredients: ['Eggs 2', 'Bread 2 slices', 'Butter 1 tsp'],
    steps: ['Toast the bread.', 'Scramble or fry the eggs in the butter.', 'Pile onto the toast with salt and pepper.'] },
  { id: 'starter-yogurt-bowl', name: 'Yogurt, apple and oats bowl', kind: 'breakfast', minutes: 3, kcal: 300, protein: 15,
    ingredients: ['Yogurt 200 g', 'Apples 1', 'Oats 30 g'],
    steps: ['Chop the apple.', 'Spoon the yogurt into a bowl and top with the apple and oats.'] },
  { id: 'starter-pancakes', name: 'Three-ingredient pancakes', kind: 'breakfast', minutes: 15, kcal: 420, protein: 14,
    ingredients: ['Flour 100 g', 'Eggs 1', 'Milk 200 ml'],
    steps: ['Whisk everything into a smooth batter.', 'Cook ladles of it in a hot oiled pan, a minute or two each side.'] },
  { id: 'starter-egg-fried-rice', name: 'Egg fried rice', kind: 'dinner', minutes: 15, kcal: 520, protein: 18,
    ingredients: ['Rice 1 cup cooked', 'Eggs 2', 'Frozen peas 1 handful', 'Onion 1', 'Soy sauce 1 tbsp'],
    steps: ['Fry the chopped onion in oil until soft.', 'Add the rice and peas, fry for 3 minutes.', 'Push aside, scramble the eggs, mix in with the soy sauce.'] },
  { id: 'starter-tomato-pasta', name: 'Garlic tomato pasta', kind: 'dinner', minutes: 20, kcal: 560, protein: 18,
    ingredients: ['Pasta 100 g', 'Tomatoes 3', 'Garlic 2 cloves', 'Cheese 20 g'],
    steps: ['Boil the pasta in salted water.', 'Fry the sliced garlic in oil, add the chopped tomatoes and cook down for 8 minutes.', 'Toss with the pasta and top with cheese.'] },
  { id: 'starter-tuna-pasta', name: 'Tuna and pea pasta', kind: 'dinner', minutes: 15, kcal: 580, protein: 35,
    ingredients: ['Pasta 100 g', 'Tuna 1 can', 'Frozen peas 1 handful', 'Lemon 1/2'],
    steps: ['Boil the pasta, adding the peas for the last 3 minutes.', 'Drain and mix with the tuna, a squeeze of lemon and a little oil.'] },
  { id: 'starter-mushroom-pasta', name: 'Creamy mushroom pasta', kind: 'dinner', minutes: 20, kcal: 620, protein: 20,
    ingredients: ['Pasta 100 g', 'Mushrooms 200 g', 'Garlic 1 clove', 'Cheese 30 g', 'Milk 100 ml'],
    steps: ['Boil the pasta.', 'Fry the sliced mushrooms and garlic until golden.', 'Add the milk and cheese, stir until creamy, toss with the pasta.'] },
  { id: 'starter-chicken-rice', name: 'Chicken, rice and peppers', kind: 'dinner', minutes: 25, kcal: 610, protein: 42,
    ingredients: ['Chicken 150 g', 'Rice 75 g', 'Peppers 1', 'Onion 1'],
    steps: ['Cook the rice.', 'Fry the chicken in strips until cooked through.', 'Add the sliced pepper and onion for 5 minutes, serve on the rice.'] },
  { id: 'starter-chicken-wrap', name: 'Chicken wraps', kind: 'lunch', minutes: 15, kcal: 520, protein: 38,
    ingredients: ['Chicken 120 g', 'Tortillas 2', 'Peppers 1', 'Yogurt 2 tbsp'],
    steps: ['Fry the chicken strips and sliced pepper.', 'Spread yogurt on the tortillas, fill and roll.'] },
  { id: 'starter-bean-quesadilla', name: 'Bean and cheese quesadilla', kind: 'lunch', minutes: 10, kcal: 540, protein: 24,
    ingredients: ['Tortillas 2', 'Beans 1/2 can', 'Cheese 40 g'],
    steps: ['Mash the beans with a pinch of salt.', 'Spread on a tortilla, add cheese, top with the other tortilla.', 'Toast in a dry pan, 2 minutes each side.'] },
  { id: 'starter-chili', name: 'Quick chili', kind: 'dinner', minutes: 30, kcal: 560, protein: 34,
    ingredients: ['Minced meat 150 g', 'Beans 1 can', 'Tomatoes 1 can', 'Onion 1', 'Garlic 1 clove'],
    steps: ['Brown the mince with the chopped onion and garlic.', 'Add the tomatoes and beans, simmer for 20 minutes.', 'Serve with rice or bread if you have some.'] },
  { id: 'starter-lentil-soup', name: 'Red lentil soup', kind: 'dinner', minutes: 30, kcal: 420, protein: 22,
    ingredients: ['Lentils 100 g', 'Carrots 2', 'Onion 1', 'Garlic 1 clove', 'Tomatoes 1 can'],
    steps: ['Soften the chopped onion, carrot and garlic in oil.', 'Add the lentils, tomatoes and 700 ml water.', 'Simmer 20 minutes and blend or mash.'] },
  { id: 'starter-chickpea-curry', name: 'Chickpea and spinach curry', kind: 'dinner', minutes: 25, kcal: 480, protein: 18,
    ingredients: ['Chickpeas 1 can', 'Spinach 2 handfuls', 'Tomatoes 1 can', 'Onion 1', 'Garlic 2 cloves', 'Curry powder 1 tbsp'],
    steps: ['Fry the onion and garlic, stir in the curry powder.', 'Add the tomatoes and chickpeas, simmer 15 minutes.', 'Stir in the spinach until it wilts.'] },
  { id: 'starter-baked-potato', name: 'Baked potato with beans and cheese', kind: 'lunch', minutes: 50, kcal: 510, protein: 22,
    ingredients: ['Potatoes 1 large', 'Beans 1/2 can', 'Cheese 30 g'],
    steps: ['Prick the potato and bake at 200°C for 45 minutes (or microwave 8–10).', 'Warm the beans, split the potato and top with beans and cheese.'] },
  { id: 'starter-potato-hash', name: 'Potato and egg hash', kind: 'breakfast', minutes: 20, kcal: 450, protein: 17,
    ingredients: ['Potatoes 2', 'Onion 1', 'Eggs 2'],
    steps: ['Dice the potatoes small and fry with the onion until golden, about 12 minutes.', 'Make two gaps, crack in the eggs, cover until set.'] },
  { id: 'starter-shakshuka', name: 'Shakshuka', kind: 'dinner', minutes: 20, kcal: 400, protein: 20,
    ingredients: ['Eggs 3', 'Tomatoes 1 can', 'Peppers 1', 'Onion 1', 'Garlic 1 clove'],
    steps: ['Soften the onion, pepper and garlic.', 'Add the tomatoes and simmer 8 minutes.', 'Make wells, crack in the eggs, cover until just set.'] },
  { id: 'starter-veg-stir-fry', name: 'Vegetable stir fry with rice', kind: 'dinner', minutes: 20, kcal: 470, protein: 12,
    ingredients: ['Rice 75 g', 'Carrots 1', 'Peppers 1', 'Mushrooms 100 g', 'Garlic 1 clove', 'Soy sauce 1 tbsp'],
    steps: ['Cook the rice.', 'Stir fry the sliced vegetables and garlic on high heat for 5 minutes.', 'Add the soy sauce and serve on the rice.'] },
  { id: 'starter-tuna-melt', name: 'Tuna melt', kind: 'lunch', minutes: 10, kcal: 480, protein: 32,
    ingredients: ['Bread 2 slices', 'Tuna 1/2 can', 'Cheese 30 g', 'Yogurt 1 tbsp'],
    steps: ['Mix the tuna with the yogurt and a pinch of pepper.', 'Spread on the bread, top with cheese.', 'Grill until bubbling.'] },
  { id: 'starter-cheese-toastie', name: 'Cheese and tomato toastie', kind: 'lunch', minutes: 8, kcal: 450, protein: 18,
    ingredients: ['Bread 2 slices', 'Cheese 40 g', 'Tomatoes 1', 'Butter 1 tsp'],
    steps: ['Butter the outsides of the bread.', 'Fill with cheese and sliced tomato.', 'Toast in a pan, pressing down, 3 minutes each side.'] },
  { id: 'starter-rice-beans', name: 'Rice and beans', kind: 'dinner', minutes: 20, kcal: 520, protein: 18,
    ingredients: ['Rice 75 g', 'Beans 1 can', 'Onion 1', 'Garlic 1 clove'],
    steps: ['Cook the rice.', 'Fry the onion and garlic, add the beans with a splash of water and warm through.', 'Serve the beans over the rice.'] },
  { id: 'starter-apple-pb', name: 'Apple with peanut butter', kind: 'snack', minutes: 2, kcal: 250, protein: 7,
    ingredients: ['Apples 1', 'Peanut butter 1 tbsp'],
    steps: ['Slice the apple and dip.'] },
  { id: 'starter-hummus', name: 'Quick chickpea dip', kind: 'snack', minutes: 5, kcal: 280, protein: 10,
    ingredients: ['Chickpeas 1 can', 'Garlic 1 clove', 'Lemon 1/2'],
    steps: ['Blend or mash the chickpeas with garlic, lemon, oil and a splash of water.', 'Eat with bread, carrots or peppers.'] },
];

/** Ask Meals to open on a view next time it shows (Today's dinner card uses this for Kitchen). */
export const MEALS_VIEW_KEY = 'lr-meals-open-view';

export const isStarter = (r: Recipe) => r.id.startsWith('starter-');

/** Lower-case, trimmed, plurals folded ("tomatoes" → "tomato", "eggs" → "egg"). */
export function stem(word: string): string {
  let w = word.toLowerCase().replace(/[^a-z\u00c0-\u024f]/g, '');
  if (w.length > 4 && w.endsWith('oes')) w = w.slice(0, -2);
  else if (w.length > 4 && w.endsWith('ies')) w = w.slice(0, -3) + 'y';
  else if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) w = w.slice(0, -1);
  return w;
}

const words = (name: string) => name.split(/[\s,/-]+/).map(stem).filter((w) => w.length >= 2);

/** Does something you have cover this ingredient? "Chicken" covers "Chicken breast"; "Cheddar cheese" covers "Cheese". */
export function covers(have: string, ingredient: string): boolean {
  const h = words(have);
  const i = words(ingredient);
  if (!h.length || !i.length) return false;
  return h.every((w) => i.includes(w)) || i.every((w) => h.includes(w));
}

// Exact names only: "pepper" is a basic, "peppers" (the vegetable) is not.
const isBasic = (name: string) => BASICS.includes(name.trim().toLowerCase());

/** Ingredients that are their own thing: "Butter" doesn't cover "Peanut butter". */
const COMPOUNDS = ['peanut butter', 'coconut milk', 'cream cheese', 'soy sauce', 'sweet potato', 'curry powder', 'tomato puree', 'tomato paste', 'spring onion', 'baking powder'];

/** Like covers(), but a compound ingredient needs the whole compound. */
function haveCovers(have: string, ingredient: string): boolean {
  const ing = words(ingredient).join(' ');
  const compound = COMPOUNDS.map((c) => words(c).join(' ')).find((c) => ing.includes(c));
  if (compound && !words(have).join(' ').includes(compound)) return false;
  return covers(have, ingredient);
}

export interface KitchenMatch {
  recipe: Recipe;
  have: string[];
  missing: string[];
  /** Your own recipe (true) or a starter one. */
  mine: boolean;
}

/** Match one recipe against what you have. */
export function matchRecipe(recipe: Recipe, kitchen: { name: string }[], mine: boolean): KitchenMatch {
  const have: string[] = [];
  const missing: string[] = [];
  for (const ing of recipe.ingredients) {
    const name = ingredientName(ing);
    if (!name) continue;
    if (isBasic(name)) continue;
    if (kitchen.some((k) => haveCovers(k.name, name))) have.push(name);
    else missing.push(name);
  }
  return { recipe, have, missing, mine };
}

/**
 * What you could cook: recipes with at most `maxMissing` things missing and at
 * least one thing you have, best first. Your own recipes come before starter
 * ones with the same fit, and a starter you already saved isn't shown twice.
 */
export function cookable(data: Pick<AppData, 'recipes' | 'kitchen'>, maxMissing = 2): KitchenMatch[] {
  if (!data.kitchen.length) return [];
  const ownNames = new Set(data.recipes.map((r) => r.name.toLowerCase()));
  const pool: KitchenMatch[] = [
    ...data.recipes.map((r) => matchRecipe(r, data.kitchen, true)),
    ...STARTER_RECIPES.filter((r) => !ownNames.has(r.name.toLowerCase())).map((r) => matchRecipe(r, data.kitchen, false)),
  ];
  return pool
    .filter((m) => m.have.length > 0 && m.missing.length <= maxMissing)
    .sort((a, b) =>
      a.missing.length - b.missing.length
      || Number(b.mine) - Number(a.mine)
      || Number(!!b.recipe.favorite) - Number(!!a.recipe.favorite)
      || b.have.length - a.have.length
      || a.recipe.minutes - b.recipe.minutes);
}

/** Kitchen meal type that fits the hour: breakfast before 11, lunch before 16, then dinner. */
export function mealForHour(hour: number): Recipe['kind'] {
  return hour < 11 ? 'breakfast' : hour < 16 ? 'lunch' : 'dinner';
}

/** The best thing to cook right now, for Today's dinner card. Only recipes you have everything for. */
export function readyNow(data: Pick<AppData, 'recipes' | 'kitchen'>, kind?: Recipe['kind']): KitchenMatch | null {
  const all = cookable(data, 0);
  const fit = kind ? all.filter((m) => m.recipe.kind === kind || (kind !== 'breakfast' && m.recipe.kind !== 'breakfast' && m.recipe.kind !== 'snack')) : all;
  return fit[0] ?? null;
}

/** Add names to the kitchen list, skipping ones already there. Returns the new items. */
export function addToKitchen(list: KitchenItem[], names: string[], today: string, makeId: () => string): KitchenItem[] {
  const added: KitchenItem[] = [];
  for (const raw of names) {
    const name = raw.trim().replace(/\s+/g, ' ');
    if (!name || name.length > 40) continue;
    const exists = [...list, ...added].some((k) => stem(k.name) === stem(name) || words(k.name).join(' ') === words(name).join(' '));
    if (exists) continue;
    added.push({ id: makeId(), name: name.charAt(0).toUpperCase() + name.slice(1), addedOn: today });
  }
  return added;
}
