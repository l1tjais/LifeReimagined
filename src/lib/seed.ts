import type { AppData, ContextCard, DashboardCards, HabitKind } from '../types';
import { addDays, todayISO } from './date';

export const DEFAULT_DASHBOARD_CARDS: DashboardCards = {
  vitals: true,
  weekGlance: true,
  energyQuest: true,
  weight: true,
  nextUp: true,
  daySeal: true,
  monthSpend: true,
  tonight: true,
};

// ---- Living Context dashboard cards ----
// Each context mode ("Where are you right now?") surfaces its own one-line
// prompt at the top of the dashboard, so the home screen adapts to the moment.
export const CONTEXT_META: Record<string, { label: string; icon: string }> = {
  home: { label: 'At home', icon: 'Home' },
  work: { label: 'At work', icon: 'DeviceDesktop' },
  commute: { label: 'Commuting', icon: 'Walk' },
  outdoors: { label: 'Outdoors', icon: 'Sun' },
};

export const contextCards: ContextCard[] = [
  { id: 'home', icon: 'Home', title: 'Slow morning, {name}.', body: 'You’re home — the easiest win is right outside the door. A 10-minute loop resets the whole day.' },
  { id: 'work', icon: 'DeviceDesktop', title: 'One thing at a time.', body: 'You’re at work. Batch the noise: a single focus block beats a scattered hour. Phone face down.' },
  { id: 'commute', icon: 'Walk', title: 'The in-between.', body: 'On the move. Look up from the screen — the commute counts as outside time if you let it.' },
  { id: 'outdoors', icon: 'Sun', title: 'You’re already out.', body: 'Make it count: a few slow breaths of real air before you dive back into the day.' },
];

export const defaultProfile = {
  name: 'Andrei',
  currency: 'EUR',
  payday: 12,
  monthlyIncomeCents: 220000,
};

const H = (id: string, name: string, kind: HabitKind, icon: string, targetPerWeek: number, color: string) => ({
  id,
  name,
  kind,
  icon,
  targetPerWeek,
  color,
  keystone: false as boolean | undefined,
});

export const seedData = (): AppData => {
  const t = todayISO();
  const habits = [
    H('h-move', 'Morning walk', 'movement', 'Walk', 5, 'accent'),
    H('h-water', 'Drink water', 'water', 'GlassFilled', 7, 'accent'),
    H('h-sleep', 'Lights out by 11', 'sleep', 'MoonStars', 6, 'sand'),
    H('h-stretch', 'Stretch 10 min', 'movement', 'Stretching', 4, 'good'),
    H('h-read', 'Read 20 pages', 'sleep', 'Book', 5, 'sand'),
  ];
  habits[0].keystone = true;

  const checks = [];
  const pattern: Record<string, number[]> = {
    'h-move': [2, 3, 4, 5, 6],
    'h-water': [0, 1, 2, 3, 4, 5, 6],
    'h-sleep': [1, 2, 3, 5],
    'h-stretch': [2, 4, 5],
    'h-read': [0, 1, 3, 4],
  };
  for (let w = 3; w >= 0; w--) {
    for (const [habitId, days] of Object.entries(pattern)) {
      for (const d of days) {
        const offset = w * 7 + (6 - d);
        if (offset === 0) continue; // leave today open
        checks.push({ id: `c-${habitId}-${w}-${d}`, habitId, date: addDays(t, -offset) });
      }
    }
  }

  const weighIns = [
    { daysAgo: 84, kg: 82.4 }, { daysAgo: 77, kg: 82.0 }, { daysAgo: 70, kg: 81.6 },
    { daysAgo: 63, kg: 81.2 }, { daysAgo: 56, kg: 80.9 }, { daysAgo: 49, kg: 80.5 },
    { daysAgo: 42, kg: 80.3 }, { daysAgo: 35, kg: 79.9 }, { daysAgo: 28, kg: 79.6 },
    { daysAgo: 21, kg: 79.4 }, { daysAgo: 14, kg: 78.8 }, { daysAgo: 7, kg: 78.5 },
    { daysAgo: 0, kg: 78.2 },
  ].map((w, i) => ({ id: `w-${i}`, date: addDays(t, -w.daysAgo), kg: w.kg }));

  const transactions = [
    { id: 'tx1', date: addDays(t, -1), title: 'Groceries — Mega', amountCents: -5420, category: 'Groceries', tag: 'stuff' as const },
    { id: 'tx2', date: addDays(t, -2), title: 'Bus pass', amountCents: -1300, category: 'Transport', tag: 'experience' as const },
    { id: 'tx3', date: addDays(t, -3), title: 'Coffee with Alex', amountCents: -950, category: 'Eating out', tag: 'experience' as const },
    { id: 'tx4', date: addDays(t, -5), title: 'Pharmacy', amountCents: -2300, category: 'Health', tag: 'stuff' as const },
    { id: 'tx5', date: addDays(t, -6), title: 'Rent', amountCents: -55000, category: 'Home', recurring: 'monthly' as const },
    { id: 'tx6', date: addDays(t, -8), title: 'Electricity', amountCents: -6800, category: 'Home', recurring: 'monthly' as const },
    { id: 'tx7', date: addDays(t, -10), title: 'Salary', amountCents: 220000, category: 'Income' },
    { id: 'tx8', date: addDays(t, -12), title: 'Gym membership', amountCents: -3500, category: 'Health', recurring: 'monthly' as const },
    { id: 'tx9', date: addDays(t, -14), title: 'Books', amountCents: -2900, category: 'Fun', tag: 'experience' as const },
    { id: 'tx10', date: addDays(t, -40), title: 'Streaming — Max', amountCents: -1099, category: 'Fun', recurring: 'monthly' as const },
    { id: 'tx11', date: addDays(t, -40), title: 'Cloud storage', amountCents: -299, category: 'Fun', recurring: 'monthly' as const },
  ];

  const budgets = [
    { category: 'Groceries', limitCents: 40000 },
    { category: 'Eating out', limitCents: 12000 },
    { category: 'Transport', limitCents: 8000 },
    { category: 'Fun', limitCents: 10000 },
    { category: 'Health', limitCents: 8000 },
    { category: 'Home', limitCents: 62000 },
  ];

  const recipes = [
    {
      id: 'r1', name: 'Overnight oats & berries', kind: 'breakfast' as const, minutes: 10, kcal: 340, protein: 14,
      ingredients: ['Oats 60 g', 'Greek yogurt 150 g', 'Mixed berries 100 g', 'Honey 1 tsp', 'Chia 1 tbsp'],
      steps: ['Layer oats, yogurt and chia in a jar.', 'Add a splash of milk, cover, refrigerate overnight.', 'Top with berries and honey before eating.'],
      favorite: true,
    },
    {
      id: 'r2', name: 'Chicken tray bake', kind: 'dinner' as const, minutes: 45, kcal: 520, protein: 42,
      ingredients: ['Chicken thighs 4', 'Potatoes 400 g', 'Red onion 1', 'Olive oil 2 tbsp', 'Paprika 1 tsp', 'Lemon 1'],
      steps: ['Heat oven to 200°C.', 'Toss chicken and chopped veg with oil and spices.', 'Roast 35–40 min, finish with lemon.'],
      favorite: true,
    },
    {
      id: 'r3', name: 'Lentil & spinach soup', kind: 'lunch' as const, minutes: 30, kcal: 380, protein: 20,
      ingredients: ['Red lentils 200 g', 'Spinach 150 g', 'Carrot 2', 'Onion 1', 'Cumin 1 tsp', 'Veg stock 1 L'],
      steps: ['Sauté onion and carrot.', 'Add lentils, cumin and stock; simmer 20 min.', 'Stir in spinach until wilted, blend partly.'],
    },
    {
      id: 'r4', name: 'Cottage cheese toast', kind: 'breakfast' as const, minutes: 7, kcal: 290, protein: 22,
      ingredients: ['Wholegrain bread 2 slices', 'Cottage cheese 150 g', 'Tomato 1', 'Black pepper', 'Olive oil drizzle'],
      steps: ['Toast the bread.', 'Spread cottage cheese, top with tomato and pepper.'],
    },
    {
      id: 'r5', name: 'Salmon & greens', kind: 'dinner' as const, minutes: 25, kcal: 480, protein: 38,
      ingredients: ['Salmon fillet 2', 'Broccoli 1 head', 'Green beans 200 g', 'Soy 1 tbsp', 'Garlic 2 cloves'],
      steps: ['Pan-sear salmon 4 min per side.', 'Steam greens, toss with garlic and soy.'],
    },
    {
      id: 'r6', name: 'Apple & peanut snack', kind: 'snack' as const, minutes: 3, kcal: 210, protein: 7,
      ingredients: ['Apple 1', 'Peanut butter 2 tbsp'],
      steps: ['Slice apple, spread with peanut butter.'],
    },
  ];

  const mealPlan = [
    { id: 'mp1', date: t, slot: 'breakfast' as const, recipeId: 'r1' },
    { id: 'mp2', date: t, slot: 'dinner' as const, recipeId: 'r2' },
    { id: 'mp3', date: addDays(t, 1), slot: 'lunch' as const, recipeId: 'r3' },
    { id: 'mp4', date: addDays(t, 1), slot: 'dinner' as const, recipeId: 'r5' },
    { id: 'mp5', date: addDays(t, 2), slot: 'breakfast' as const, recipeId: 'r4' },
    { id: 'mp6', date: addDays(t, 2), slot: 'dinner' as const, recipeId: 'r3' },
  ];

  const shopping = [
    { id: 's1', name: 'Oats', checked: true, addedFrom: 'r1' },
    { id: 's2', name: 'Greek yogurt', checked: false, addedFrom: 'r1' },
    { id: 's3', name: 'Chicken thighs', checked: false, addedFrom: 'r2' },
    { id: 's4', name: 'Spinach', checked: false, addedFrom: 'r3' },
    { id: 's5', name: 'Salmon fillet', checked: false, addedFrom: 'r5' },
    { id: 's6', name: 'Peanut butter', checked: false },
  ];

  const tasks = [
    { id: 't1', title: 'Pay electricity bill', date: addDays(t, 1), time: '18:00', done: false, area: 'money' as const },
    { id: 't2', title: 'Meal prep Sunday', date: addDays(t, 2), time: '11:00', done: false, area: 'meals' as const },
    { id: 't3', title: 'Call mum', date: t, time: '19:30', done: false, area: 'personal' as const },
    { id: 't4', title: 'Book dentist', date: addDays(t, 4), done: false, area: 'health' as const },
    { id: 't5', title: 'Cancel unused subscription', date: addDays(t, -1), done: true, area: 'money' as const },
  ];

  const energy = [
    { daysAgo: 8, level: 4, note: 'Slept in, slow morning' },
    { daysAgo: 7, level: 3 },
    { daysAgo: 7, level: 4 },
    { daysAgo: 6, level: 2, note: 'Rough night' },
    { daysAgo: 6, level: 4 },
    { daysAgo: 5, level: 4 },
    { daysAgo: 5, level: 5, note: 'Good run' },
    { daysAgo: 4, level: 3 },
    { daysAgo: 4, level: 3 },
    { daysAgo: 3, level: 2, note: 'Woke up tired' },
    { daysAgo: 3, level: 4, note: 'Walk helped' },
    { daysAgo: 2, level: 4 },
    { daysAgo: 2, level: 4 },
    { daysAgo: 1, level: 3 },
    { daysAgo: 1, level: 5, note: 'Deep work block' },
    { daysAgo: 0, level: 4, note: 'Coffee did its thing' },
  ].map((e, i) => ({
    id: `en-${i}`,
    date: addDays(t, -e.daysAgo),
    level: e.level as 1 | 2 | 3 | 4 | 5,
    note: e.note,
  }));

  return {
    profile: { ...defaultProfile },
    habits,
    checks,
    weighIns,
    transactions,
    budgets,
    recipes,
    mealPlan,
    shopping,
    kitchen: ['Eggs', 'Rice', 'Onion', 'Garlic', 'Spinach', 'Cheese', 'Pasta', 'Tomatoes'].map((name, i) => ({ id: `k${i}`, name, addedOn: t })),
    tasks,
    ratings: [],
    moods: [],
    focusSessions: [],
    outdoor: [],
    people: [
      { id: 'p1', name: 'Mum', contact: 'call', lastContact: addDays(t, -9), lastMet: addDays(t, -21), cadence: 'weekly' },
      { id: 'p2', name: 'Alex', contact: 'meet', lastContact: addDays(t, -16), lastMet: addDays(t, -16), cadence: 'monthly' },
      { id: 'p3', name: 'Radu', contact: 'text', lastContact: addDays(t, -4), lastMet: addDays(t, -40), cadence: 'weekly' },
    ],
    reviews: [],
    energy,
    appPauses: [],
    pauses: [
      { id: 'pa1', date: addDays(t, -1), kind: 'intercept' },
      { id: 'pa2', date: addDays(t, -1), kind: 'intercept' },
      { id: 'pa3', date: addDays(t, -2), kind: 'intercept' },
      { id: 'pa4', date: addDays(t, -4), kind: 'intercept' },
    ],
    places: [
      { id: 'pl1', name: 'The big park', kind: 'park', visits: 6, lastVisit: addDays(t, -3) },
      { id: 'pl2', name: 'City library', kind: 'library', visits: 2, lastVisit: addDays(t, -12) },
      { id: 'pl3', name: 'Farmers market', kind: 'market', visits: 4, lastVisit: addDays(t, -6) },
    ],
    water: [{ id: 'w1', date: t, glasses: 3 }],
    lightChecks: [
      { date: addDays(t, -1), minutes: 15 },
      { date: addDays(t, -2), minutes: 20 },
      { date: addDays(t, -3), minutes: 10 },
    ],
    sleepLogs: [
      { date: addDays(t, -1), bedTime: '23:10', wakeTime: '07:20', minutes: 490 },
      { date: addDays(t, -2), bedTime: '22:50', wakeTime: '07:00', minutes: 490 },
      { date: addDays(t, -3), bedTime: '23:40', wakeTime: '06:50', minutes: 430 },
      { date: addDays(t, -4), bedTime: '23:00', wakeTime: '07:10', minutes: 490 },
    ],
    screenLogs: [
      { date: addDays(t, -1), hours: 7.5 },
      { date: addDays(t, -2), hours: 5.0 },
      { date: addDays(t, -3), hours: 9.0 },
    ],
    books: [
      { id: 'bk1', title: 'Digital Minimalism', author: 'Cal Newport', totalPages: 304, currentPage: 84 },
    ],
    fixedBills: [
      { id: 'fb1', name: 'Rent', amountCents: 55000, dayOfMonth: 1 },
      { id: 'fb2', name: 'Electricity', amountCents: 6800, dayOfMonth: 15 },
      { id: 'fb3', name: 'Gym membership', amountCents: 3500, dayOfMonth: 5 },
    ],
    wants: [],
    memories: [
      { id: 'm1', date: addDays(t, -1), text: 'The barista remembered my order.' },
      { id: 'm2', date: addDays(t, -3), text: 'Saw a heron by the river on my walk.' },
    ],
    outings: [],
    schoolClasses: [],
    stepDays: [],
    workouts: [],
    foods: [],
    foodLog: [],
    foodDays: [],
    checkins: [],
    skills: [
      {
        id: 'sk1', name: 'Guitar', why: 'Play one song for friends', minutes: 10, createdAt: addDays(t, -6),
        steps: [
          { id: 'sk1a', title: 'Tune the guitar with a tuner', doneAt: addDays(t, -6) },
          { id: 'sk1b', title: 'Hold the E minor chord for one minute', doneAt: addDays(t, -4) },
          { id: 'sk1c', title: 'Switch between E minor and C, slowly, ten times' },
          { id: 'sk1d', title: 'Strum down four times on each chord' },
          { id: 'sk1e', title: 'Add the G chord' },
        ],
        practice: [
          { id: 'sp1', date: addDays(t, -6), minutes: 10, stepId: 'sk1a' },
          { id: 'sp2', date: addDays(t, -4), minutes: 10, stepId: 'sk1b' },
          { id: 'sp3', date: addDays(t, -2), minutes: 10 },
        ],
      },
    ],
    noSpendDays: [],
    moneyCheckins: [],
    chapters: [{
      id: 'ch1', title: 'Winter: get outside more', lean: 'outside', why: 'I feel better on days I have been out',
      steps: ['A walk after school or work', 'Lunch outside', 'One new place a week'],
      start: addDays(t, -24), end: addDays(t, 66),
      done: { [addDays(t, -1)]: 'Lunch outside', [addDays(t, -2)]: 'A walk after school or work', [addDays(t, -4)]: 'A walk after school or work' },
    }],
    wins: [
      { id: 'w1', date: addDays(t, -40), text: 'Went to the library on my own for the first time' },
      { id: 'w2', date: addDays(t, -19), text: 'Finished a whole book without my phone nearby' },
      { id: 'w3', date: addDays(t, -6), text: 'Walked to the lake and back, 9 km' },
    ],
    seals: [],
    bins: [
      { id: 'b1', name: 'Summer trip', targetCents: 60000, savedCents: 18000 },
      { id: 'b2', name: 'New running gear', targetCents: 15000, savedCents: 9000 },
      { id: 'b3', name: 'Camera', targetCents: 45000, savedCents: 6000 },
    ],
    debts: [],
    settings: { theme: 'system', accentPalette: 'midnight', reducedMotion: false, immersiveMode: true, sunsetTime: '22:00', outdoorGoalMin: 20, outsideNotify: true, notificationsEnabled: false, guardEnabled: true, softCurtainEnabled: true, onboarded: false, tourSeen: false, contextMode: 'home', distractionSites: [
      { id: 'ds1', name: 'reddit.com' },
      { id: 'ds2', name: 'youtube.com' },
      { id: 'ds3', name: 'x.com' },
      { id: 'ds4', name: 'news.ycombinator.com' },
    ], energyGoal: 4, interceptorEnabled: true, focusGuardEnabled: false, automationsEnabled: true, waterGoal: 8, radarDays: 14, hourlyValueCents: 2000, sleepGoalHours: 8, layoutDensity: 'comfortable', contentWidth: 'centered', dashboardCards: { ...DEFAULT_DASHBOARD_CARDS } },
  };
};

// True clean state for fresh installs — zero fake numbers, zero sample items.
export const initialCleanData = (): AppData => ({
  profile: {
    name: '',
    currency: 'EUR',
    payday: 1,
    monthlyIncomeCents: 0,
  },
  habits: [],
  checks: [],
  weighIns: [],
  transactions: [],
  budgets: [],
  recipes: [],
  mealPlan: [],
  shopping: [],
  kitchen: [],
  tasks: [],
  ratings: [],
  moods: [],
  focusSessions: [],
  outdoor: [],
  people: [],
  reviews: [],
  energy: [],
  pauses: [],
  appPauses: [],
  places: [],
  water: [],
  memories: [],
  outings: [],
  schoolClasses: [],
  stepDays: [],
  workouts: [],
    foods: [],
    foodLog: [],
    foodDays: [],
    checkins: [],
  skills: [],
  noSpendDays: [],
  moneyCheckins: [],
  chapters: [],
  wins: [],
  seals: [],
  bins: [],
  debts: [],
  lightChecks: [],
  sleepLogs: [],
  screenLogs: [],
  books: [],
  fixedBills: [],
  wants: [],
  baseline: undefined,
  settings: {
    theme: 'system',
    accentPalette: 'midnight',
    reducedMotion: false,
    immersiveMode: true,
    sunsetTime: '22:00',
    outdoorGoalMin: 20,
    outsideNotify: true,
    notificationsEnabled: false,
    guardEnabled: true,
    softCurtainEnabled: true,
    onboarded: false,
    tourSeen: true,
    contextMode: 'home',
    distractionSites: [],
    energyGoal: 4,
    interceptorEnabled: true,
    focusGuardEnabled: false,
    automationsEnabled: true,
    waterGoal: 8,
    radarDays: 14,
    hourlyValueCents: 0,
    sleepGoalHours: 8,
    layoutDensity: 'comfortable',
    contentWidth: 'centered',
    dashboardCards: { ...DEFAULT_DASHBOARD_CARDS },
  },
});

// Clean slate for starting real use: keeps profile, settings (onboarded), and
// budget categories so dropdowns remain populated, while clearing all sample items.
export const blankData = (current: AppData): AppData => ({
  profile: { ...structuredClone(current.profile), startingBalanceCents: undefined },
  settings: { ...structuredClone(current.settings), onboarded: true, tourSeen: true },
  budgets: current.budgets.length ? structuredClone(current.budgets) : seedData().budgets,
  habits: [],
  checks: [],
  weighIns: [],
  transactions: [],
  recipes: [],
  mealPlan: [],
  shopping: [],
  kitchen: [],
  tasks: [],
  ratings: [],
  moods: [],
  focusSessions: [],
  outdoor: [],
  people: [],
  reviews: [],
  energy: [],
  pauses: [],
  appPauses: [],
  places: [],
  water: [],
  memories: [],
  outings: [],
  schoolClasses: [],
  stepDays: [],
  workouts: [],
    foods: [],
    foodLog: [],
    foodDays: [],
    checkins: [],
  skills: [],
  noSpendDays: [],
  moneyCheckins: [],
  chapters: [],
  wins: [],
  seals: [],
  bins: [],
  debts: [],
  lightChecks: [],
  sleepLogs: [],
  screenLogs: [],
  books: [],
  fixedBills: [],
  wants: [],
  baseline: undefined,
});
