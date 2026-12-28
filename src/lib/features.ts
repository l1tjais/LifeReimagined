// What you use. Every part of the app can be switched off in Settings > What you use.
// Switching something off only hides it: nothing you saved is deleted, and turning it
// back on brings it all back as it was. Today and Settings are always there.
import type { AppData, TodayWidgetId } from '../types';
import type { IconName } from '../ui/bits';

/** A whole screen (a tab). */
export type AreaId = 'health' | 'money' | 'meals' | 'plans' | 'life';

/** A part of a screen. */
export type PartId =
  | 'health.habits' | 'health.checkin' | 'health.moving' | 'health.weight' | 'health.water' | 'health.sleep'
  | 'health.screens' | 'health.reading' | 'health.patterns'
  | 'meals.kitchen'
  | 'money.bills' | 'money.budgets' | 'money.saving' | 'money.beforeBuy' | 'money.checkin' | 'money.noSpend' | 'money.bankNotes'
  | 'plans.myDay' | 'plans.school' | 'plans.weekPlan'
  | 'life.outside' | 'life.focus' | 'life.bored' | 'life.dice' | 'life.skills' | 'life.people' | 'life.places' | 'life.lookingBack' | 'life.review' | 'life.chapters' | 'life.wins';

export type FeatureId = AreaId | PartId;

export interface FeaturePart { id: PartId; name: string; desc: string }
export interface FeatureArea { id: AreaId; name: string; desc: string; icon: IconName; parts: FeaturePart[] }

export const FEATURE_AREAS: FeatureArea[] = [
  {
    id: 'health', name: 'Health', desc: 'Habits, check-ins and your body', icon: 'Heart',
    parts: [
      { id: 'health.habits', name: 'Habits', desc: 'Your daily habits and their week' },
      { id: 'health.checkin', name: 'Check-in', desc: 'Mood, energy and how the day was' },
      { id: 'health.moving', name: 'Steps and workouts', desc: 'Filled in from your phone (Health Connect)' },
      { id: 'health.weight', name: 'Weight', desc: 'Weigh-ins, the chart and your goal' },
      { id: 'health.water', name: 'Water', desc: 'Glasses a day' },
      { id: 'health.sleep', name: 'Sleep and morning light', desc: 'When you slept, light in the first hour' },
      { id: 'health.screens', name: 'Screen time', desc: 'One honest number a day' },
      { id: 'health.reading', name: 'Reading', desc: 'The book you are on' },
      { id: 'health.patterns', name: 'Patterns', desc: 'Energy trail, what drives it, your year' },
    ],
  },
  {
    id: 'money', name: 'Money', desc: 'Spending, safe to spend, bills', icon: 'Wallet',
    parts: [
      { id: 'money.bills', name: 'Bills and subscriptions', desc: 'A heads-up before each one' },
      { id: 'money.budgets', name: 'Budgets and pace', desc: 'Monthly limits per category' },
      { id: 'money.saving', name: 'Saving and debts', desc: 'Saving goals, going-out pot, debts' },
      { id: 'money.beforeBuy', name: 'Before you buy', desc: 'Wait a day before buying' },
      { id: 'money.noSpend', name: 'No-spend days', desc: 'Mark a day you spent nothing' },
      { id: 'money.checkin', name: 'Monthly check-in', desc: 'Five minutes at the start of each month' },
      { id: 'money.bankNotes', name: 'Payments from bank notifications', desc: 'Android only, and off until you switch it on' },
    ],
  },
  {
    id: 'meals', name: 'Meals', desc: 'Recipes, meal plan and shopping', icon: 'ChefHat',
    parts: [
      { id: 'meals.kitchen', name: 'Kitchen', desc: 'What you have, and recipes you could make with it' },
    ],
  },
  {
    id: 'plans', name: 'Plans', desc: 'Your to-do list', icon: 'CalendarCheck',
    parts: [
      { id: 'plans.myDay', name: 'My day', desc: 'Your day as a timeline' },
      { id: 'plans.school', name: 'School', desc: 'Your school week' },
      { id: 'plans.weekPlan', name: 'Plan the week', desc: 'Five minutes on Sunday' },
    ],
  },
  {
    id: 'life', name: 'Life', desc: 'Going out, people, looking back', icon: 'Sun',
    parts: [
      { id: 'life.outside', name: 'Time outside', desc: 'Your outside goal, walks, golden hour' },
      { id: 'life.focus', name: 'Focus timer', desc: 'A calm timer for deep work' },
      { id: 'life.bored', name: 'I’m bored', desc: 'Three real things to do instead' },
      { id: 'life.dice', name: 'Adventure dice', desc: 'Roll for a random outing' },
      { id: 'life.skills', name: 'Skills', desc: 'Things you’re learning, in tiny practice steps' },
      { id: 'life.people', name: 'People', desc: 'Who you miss, and a nudge to reach out' },
      { id: 'life.places', name: 'Your places', desc: 'A private map of where you’ve been and want to try' },
      { id: 'life.lookingBack', name: 'Looking back', desc: 'Your days, the memory jar' },
      { id: 'life.wins', name: 'Big wins', desc: 'Things you’re proud of, shown back on rough days' },
      { id: 'life.review', name: 'Sunday review', desc: 'Close the week in five minutes' },
      { id: 'life.chapters', name: 'Chapters', desc: 'A three-month theme Today leans toward' },
    ],
  },
];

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
  energy: 'health.checkin',
  water: 'health.water',
  sleep: 'health.sleep',
  reading: 'health.reading',
  timeBack: 'health.screens',
};

export const widgetOn = (data: AppData, id: TodayWidgetId): boolean => {
  const f = WIDGET_FEATURE[id];
  return !f || featureOn(data, f);
};

/** Rings on Today, by their key. */
const RING_FEATURE: Record<string, FeatureId> = {
  spend: 'money', habits: 'health.habits', outside: 'life.outside',
  water: 'health.water', weight: 'health.weight', streak: 'health.habits', energy: 'health.checkin',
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
  if (key.startsWith('chapter-')) return on('life.chapters') && (key !== 'chapter-people' || on('life.people'));
  switch (key) {
    case 'walk': case 'outside-goal': case 'free-out': return on('life.outside');
    case 'water': return on('health.water');
    case 'focus': return on('life.focus');
    case 'dinner': case 'shopping': return on('meals');
    case 'spend': return on('money');
    case 'sunday-review': return on('life.review');
    case 'win-remind': return on('life.wins');
    default: return true;
  }
}

/** The + menu and quick add, by what they add. */
const ADD_FEATURE: Record<string, FeatureId> = {
  task: 'plans', expense: 'money', meal: 'meals', weigh: 'health.weight', energy: 'health.checkin', habit: 'health.habits',
};
export const addOn = (data: AppData, target: string): boolean => {
  const f = ADD_FEATURE[target];
  return !f || featureOn(data, f);
};

/** Ask Settings to open "What you use" (from the link at the bottom of a screen). */
export const OPEN_FEATURES_EVENT = 'lr:open-features';
