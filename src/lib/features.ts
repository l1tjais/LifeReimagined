// What you use. Every part of the app can be switched off in Settings > What you use.
// Switching something off only hides it: nothing you saved is deleted, and turning it
// back on brings it all back as it was. Today and Settings are always there.
import type { AppData, TodayWidgetId } from '../types';
import type { IconName } from '../ui/bits';

/** A whole screen (a tab). Ids stay as they were, so what you saved keeps working:
 *  'focus' is shown as Mind, 'health' as Body, 'money' as Income, 'life' as Out and people. */
export type AreaId = 'health' | 'money' | 'meals' | 'plans' | 'life' | 'focus';

/** A part of a screen. */
export type PartId =
  | 'focus.checkin' | 'focus.energy' | 'focus.timer' | 'focus.screens' | 'focus.skills' | 'focus.reading' | 'focus.lookingBack' | 'focus.wins'
  | 'health.habits' | 'health.food' | 'health.moving' | 'health.weight' | 'health.water' | 'health.sleep'
  | 'meals.kitchen'
  | 'money.earning' | 'money.bills' | 'money.budgets' | 'money.saving' | 'money.beforeBuy' | 'money.checkin' | 'money.noSpend' | 'money.bankNotes'
  | 'plans.myDay' | 'plans.rhythm' | 'plans.school' | 'plans.week' | 'plans.chapters'
  | 'life.outside' | 'life.bored' | 'life.people' | 'life.places';

export type FeatureId = AreaId | PartId;

export interface FeaturePart { id: PartId; name: string; desc: string }
export interface FeatureArea { id: AreaId; name: string; desc: string; icon: IconName; parts: FeaturePart[] }

export const FEATURE_AREAS: FeatureArea[] = [
  {
    id: 'focus', name: 'Mind', desc: 'Mood, focus, less phone, learning and looking back', icon: 'Brain',
    parts: [
      { id: 'focus.checkin', name: 'Check-in', desc: 'Mood, energy and how the day was' },
      { id: 'focus.energy', name: 'Energy quest', desc: 'One energy check-in a day and your goal level' },
      { id: 'focus.timer', name: 'Focus timer', desc: 'A calm timer for deep work, with the breathing screen' },
      { id: 'focus.screens', name: 'Screen time', desc: 'One honest number a day, and the time you got back' },
      { id: 'focus.skills', name: 'Skills', desc: 'Things you’re learning, in tiny practice steps' },
      { id: 'focus.reading', name: 'Reading', desc: 'The book you are on, and book scanning' },
      { id: 'focus.wins', name: 'Big wins', desc: 'Things you’re proud of, shown back on rough days' },
      { id: 'focus.lookingBack', name: 'Looking back', desc: 'Your days, the memory jar, patterns and your year' },
    ],
  },
  {
    id: 'health', name: 'Body', desc: 'Habits, sleep, water, weight and how you move', icon: 'Heart',
    parts: [
      { id: 'health.habits', name: 'Habits', desc: 'Your daily habits and their week' },
      { id: 'health.food', name: 'Food', desc: 'What you ate, calories and protein, barcode scanning and your calorie target' },
      { id: 'health.moving', name: 'Steps and workouts', desc: 'Filled in from your phone (Health Connect)' },
      { id: 'health.sleep', name: 'Sleep and morning light', desc: 'When you slept, light in the first hour' },
      { id: 'health.water', name: 'Water', desc: 'Glasses a day' },
      { id: 'health.weight', name: 'Weight', desc: 'Weigh-ins, the chart and your goal' },
    ],
  },
  {
    id: 'meals', name: 'Meals', desc: 'Recipes, meal plan and shopping (sits beside Body)', icon: 'ChefHat',
    parts: [
      { id: 'meals.kitchen', name: 'Kitchen', desc: 'What you have, and recipes you could make with it' },
    ],
  },
  {
    id: 'money', name: 'Income', desc: 'Earning, spending, what’s coming up, saving', icon: 'Wallet',
    parts: [
      { id: 'money.earning', name: 'Earning', desc: 'What came in this month, payday, adding income' },
      { id: 'money.budgets', name: 'Budgets and pace', desc: 'Monthly limits per category' },
      { id: 'money.noSpend', name: 'No-spend days', desc: 'Mark a day you spent nothing' },
      { id: 'money.bankNotes', name: 'Payments from bank notifications', desc: 'Android only, and off until you switch it on' },
      { id: 'money.bills', name: 'Bills and subscriptions', desc: 'A heads-up before each one' },
      { id: 'money.beforeBuy', name: 'Before you buy', desc: 'Wait a day before buying' },
      { id: 'money.saving', name: 'Saving and debts', desc: 'Saving goals, going-out pot, debts' },
      { id: 'money.checkin', name: 'Monthly check-in', desc: 'Five minutes at the start of each month' },
    ],
  },
  {
    id: 'life', name: 'Out and people', desc: 'Going out, people and places', icon: 'Sun',
    parts: [
      { id: 'life.outside', name: 'Time outside', desc: 'Your outside goal, walks, the daily outing, golden hour' },
      { id: 'life.bored', name: 'I’m bored', desc: 'Three real things to do instead, or roll the adventure dice' },
      { id: 'life.people', name: 'People', desc: 'Who you miss, and a nudge to reach out' },
      { id: 'life.places', name: 'Your places', desc: 'A private map of where you’ve been and want to try' },
    ],
  },
  {
    id: 'plans', name: 'Plans', desc: 'Your to-do list, your day, your week and your chapter', icon: 'CalendarCheck',
    parts: [
      { id: 'plans.myDay', name: 'My day', desc: 'Your day as a timeline' },
      { id: 'plans.school', name: 'School', desc: 'Your school week' },
      { id: 'plans.rhythm', name: 'Morning and evening', desc: 'A 20-second morning launch with 3 wins, and a calm wind-down at night' },
      { id: 'plans.week', name: 'Your week', desc: 'On Sunday: close last week, then plan the next' },
      { id: 'plans.chapters', name: 'Chapters', desc: 'A three-month theme Today leans toward' },
    ],
  },
];

/**
 * Saved on/off choices from before the categories were reworked (v0.3.4 and older),
 * carried over to the new names. Two parts that became one stay on if either was on.
 */
export function migrateFeatureFlags(off: Partial<Record<string, boolean>> | undefined): Partial<Record<string, boolean>> | undefined {
  if (!off || typeof off !== 'object') return off;
  const out: Partial<Record<string, boolean>> = { ...off };
  const move = (from: string, to: string) => {
    if (from in out) { if (!(to in out)) out[to] = out[from]; delete out[from]; }
  };
  move('health.checkin', 'focus.checkin');
  move('health.patterns', 'focus.energy');
  move('health.screens', 'focus.screens');
  move('health.reading', 'focus.reading');
  move('life.focus', 'focus.timer');
  move('life.skills', 'focus.skills');
  move('life.wins', 'focus.wins');
  move('life.lookingBack', 'focus.lookingBack');
  move('life.chapters', 'plans.chapters');
  const merge = (a: string, b: string, to: string) => {
    if (!(a in out) && !(b in out)) return;
    const bothOff = out[a] === false && out[b] === false;
    delete out[a]; delete out[b];
    if (bothOff) out[to] = false;
  };
  merge('life.review', 'plans.weekPlan', 'plans.week');
  merge('life.dice', 'life.bored', 'life.bored');
  return out;
}

const areaOf = (id: FeatureId): AreaId => id.split('.')[0] as AreaId;

/** Is this part of the app in use? A part is on only when its screen is on too. Missing means on. */
export function featureOn(data: AppData, id: FeatureId): boolean {
  const off = data.settings.features;
  if (!off) return true;
  if (off[areaOf(id)] === false) return false;
  return off[id] !== false;
}

/** A shortcut for screens: `const on = featureCheck(data); on('money.bills')`. */
export const featureCheck = (data: AppData) => (id: FeatureId) => featureOn(data, id);

/** Which part each Today card belongs to. Cards not listed belong to Today itself. */
const WIDGET_FEATURE: Partial<Record<TodayWidgetId, FeatureId>> = {
  spend: 'money',
  tonight: 'meals',
  energy: 'focus.checkin',
  water: 'health.water',
  sleep: 'health.sleep',
  reading: 'focus.reading',
  timeBack: 'focus.screens',
};

export const widgetOn = (data: AppData, id: TodayWidgetId): boolean => {
  const f = WIDGET_FEATURE[id];
  return !f || featureOn(data, f);
};

/** Rings on Today, by their key. */
const RING_FEATURE: Record<string, FeatureId> = {
  spend: 'money', habits: 'health.habits', outside: 'life.outside',
  water: 'health.water', weight: 'health.weight', streak: 'health.habits', energy: 'focus.checkin',
};
export const ringOn = (data: AppData, key: string): boolean => {
  const f = RING_FEATURE[key];
  return !f || featureOn(data, f);
};

/** Suggestions in "Do this now", by their key. */
export function suggestionOn(data: AppData, key: string): boolean {
  const on = (id: FeatureId) => featureOn(data, id);
  if (key.startsWith('habit-')) return on('health.habits');
  if (key.startsWith('task-') || key === 'plan') return on('plans');
  if (key.startsWith('bill-')) return on('money.bills');
  if (key.startsWith('slip-')) return on('health.habits');
  if (key.startsWith('chapter-')) return on('plans.chapters') && (key !== 'chapter-people' || on('life.people'));
  switch (key) {
    case 'walk': case 'outside-goal': case 'free-out': return on('life.outside');
    case 'water': return on('health.water');
    case 'focus': return on('focus.timer');
    case 'dinner': case 'shopping': return on('meals');
    case 'spend': return on('money');
    case 'sunday-review': return on('plans.week');
    case 'win-remind': return on('focus.wins');
    default: return true;
  }
}

/** The + menu and quick add, by what they add. */
const ADD_FEATURE: Record<string, FeatureId> = {
  task: 'plans', expense: 'money', meal: 'meals', weigh: 'health.weight', food: 'health.food', energy: 'focus.checkin', habit: 'health.habits',
};
export const addOn = (data: AppData, target: string): boolean => {
  const f = ADD_FEATURE[target];
  return !f || featureOn(data, f);
};

/** Ask Settings to open "What you use" (from the link at the bottom of a screen). */
export const OPEN_FEATURES_EVENT = 'lr:open-features';
