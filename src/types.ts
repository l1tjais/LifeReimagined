// ---- Domain types for LifeReimagined ----

export type HabitKind = 'movement' | 'water' | 'sleep';

export interface Habit {
  id: string;
  name: string;
  kind: HabitKind;
  icon: string; // tabler icon name, e.g. 'Walk'
  targetPerWeek: number;
  color: string; // token key: 'accent' | 'sand' | 'good' | 'warn' | 'bad'
  keystone?: boolean; // the one habit that makes all others easier
  archived?: boolean;
}

export interface HabitCheck {
  id: string;
  habitId: string;
  date: string; // YYYY-MM-DD
  at?: string; // HH:mm when it was ticked (used to learn your usual time)
}

export interface WeighIn {
  id: string;
  date: string; // YYYY-MM-DD
  kg: number;
  note?: string;
  photo?: string; // dataURL — progress photo (downscaled)
}

export interface Transaction {
  id: string;
  date: string; // YYYY-MM-DD
  title: string;
  amountCents: number; // negative = expense, positive = income
  category: string;
  recurring?: 'monthly' | 'weekly';
  tag?: 'stuff' | 'experience'; // buy-vs-experience tracker
}

export interface Budget {
  category: string;
  limitCents: number;
}

export interface Recipe {
  id: string;
  name: string;
  kind: 'breakfast' | 'lunch' | 'dinner' | 'snack';
  minutes: number;
  kcal: number;
  protein: number;
  ingredients: string[];
  steps: string[];
  favorite?: boolean;
}

export interface MealPlanEntry {
  id: string;
  date: string; // YYYY-MM-DD
  slot: 'breakfast' | 'lunch' | 'dinner' | 'snack';
  recipeId: string;
}

export interface ShoppingItem {
  id: string;
  name: string;
  checked: boolean;
  addedFrom?: string; // recipeId
}

export interface Task {
  id: string;
  title: string;
  date?: string; // YYYY-MM-DD or undefined = someday
  time?: string; // HH:mm
  done: boolean;
  area: 'health' | 'money' | 'meals' | 'personal';
}

export interface Profile {
  name: string;
  startWeightKg?: number;
  goalWeightKg?: number;
  heightCm?: number;
  currency: string;
  payday: number; // 1-28
  monthlyIncomeCents: number;
  startingBalanceCents?: number; // exact Day 0 cash/bank balance (optional)
}

export interface DayRating {
  date: string; // YYYY-MM-DD
  rating: 1 | 2 | 3 | 4 | 5;
  note?: string;
}

export interface LightCheck {
  date: string; // YYYY-MM-DD
  minutes: number; // morning light minutes
}

export interface SleepLog {
  date: string; // YYYY-MM-DD (wake date)
  bedTime: string; // HH:mm
  wakeTime: string; // HH:mm
  minutes: number; // computed sleep minutes
}

export interface ScreenLog {
  date: string; // YYYY-MM-DD
  hours: number; // self-reported screen hours (1 decimal)
}

export interface FocusSession {
  id: string;
  date: string; // YYYY-MM-DD
  minutes: number;
  kind: 'deep' | 'read' | 'move'; // what the session was for
}

export interface OutdoorEntry {
  id: string;
  date: string; // YYYY-MM-DD
  minutes: number;
  kind: 'walk' | 'errand' | 'nature' | 'sport';
  note?: string;
}

export interface Person {
  id: string;
  name: string;
  contact: 'call' | 'text' | 'meet';
  lastContact?: string; // YYYY-MM-DD
  lastMet?: string; // YYYY-MM-DD — last time seen in person (friendship radar)
  cadence: 'weekly' | 'monthly';
}

export interface WeeklyReview {
  id: string;
  weekOf: string; // YYYY-MM-DD (Monday)
  wins: string;
  slips: string;
  energy: 1 | 2 | 3 | 4 | 5;
  outdoorMinutes: number;
  focusNext: string;
}

export type ContextMode = 'home' | 'work' | 'commute' | 'outdoors';

export type AccentPalette = 'midnight' | 'paper' | 'dawn' | 'custom';

export interface ContextCard {
  id: string; // contextMode this card belongs to
  icon: string; // tabler icon name
  title: string;
  body: string; // may reference {name}, {n} placeholders
}

export interface EnergyEntry {
  id: string;
  date: string; // YYYY-MM-DD
  level: 1 | 2 | 3 | 4 | 5; // 1 drained, 5 energized
  note?: string;
}

export interface DistractionSite {
  id: string;
  name: string;
  url?: string;
}

export interface PauseEntry {
  id: string;
  date: string; // YYYY-MM-DD
  kind: 'intercept';
}

/** What you picked when the pause asked "What do you need right now?" */
export type PauseNeed = 'outside' | 'rest' | 'avoid' | 'lonely' | 'play' | 'skip' | 'tired' | 'mind' | 'back';

/** One pause before a game or app you picked (Android). Stays on this phone. */
export interface AppPauseEntry {
  id: string;
  date: string; // YYYY-MM-DD
  at: string; // HH:mm
  app: string; // the app's name, as Android shows it
  need: PauseNeed;
  avoiding?: string; // what was waiting, when you said you were avoiding something
  helped?: 'went' | 'rested' | 'step' | 'reached' | 'stopped' | 'noted' | 'back';
}

export interface PauseApp { pkg: string; label: string; game: boolean }

export interface AppPauseSettings {
  enabled: boolean;
  apps: PauseApp[];
  askAgainMin: number; // after "open it without choosing", stay quiet this long
  outingSince?: number; // epoch ms: you chose to go out from the pause
  outingTitle?: string;
  restUntil?: number; // epoch ms: a rest you started from the pause
  feedsOffered?: boolean; // asked once whether to add social media apps too
}

export interface Place {
  id: string;
  name: string;
  kind: 'park' | 'library' | 'gym' | 'market' | 'cafe' | 'other';
  visits: number;
  lastVisit?: string; // YYYY-MM-DD
}

export interface WaterEntry {
  id: string;
  date: string; // YYYY-MM-DD
  glasses: number;
}

export interface MemoryNote {
  id: string;
  date: string; // YYYY-MM-DD
  text: string;
}

export interface DaySeal {
  date: string; // YYYY-MM-DD
  sealedAt: string; // ISO timestamp
  summary: string; // one-line auto summary
}

export interface GoalBin {
  id: string;
  name: string;
  targetCents: number;
  savedCents: number;
}

export interface Debt {
  id: string;
  name: string;
  totalCents: number;
  paidCents: number;
}

export interface Book {
  id: string;
  title: string;
  author?: string;
  totalPages: number;
  currentPage: number;
  finishedAt?: string; // YYYY-MM-DD
}

export interface FixedBill {
  id: string;
  name: string;
  amountCents: number;
  dayOfMonth?: number; // 1-28
}

export interface DayZeroBaseline {
  createdAt: string; // YYYY-MM-DD
  why?: string;
  screenHours?: number;
  outdoorMinutes?: number;
  sleepHours?: number;
  weightKg?: number;
  startingBalanceCents?: number;
  fixedBillsCents?: number;
  totalDebtCents?: number;
}

export interface DashboardCards {
  vitals: boolean;
  weekGlance: boolean;
  energyQuest: boolean;
  weight: boolean;
  nextUp: boolean;
  daySeal: boolean;
  monthSpend: boolean;
  tonight: boolean;
}

export interface AppData {
  profile: Profile;
  habits: Habit[];
  checks: HabitCheck[];
  weighIns: WeighIn[];
  transactions: Transaction[];
  budgets: Budget[];
  recipes: Recipe[];
  mealPlan: MealPlanEntry[];
  shopping: ShoppingItem[];
  tasks: Task[];
  ratings: DayRating[];
  focusSessions: FocusSession[];
  outdoor: OutdoorEntry[];
  people: Person[];
  reviews: WeeklyReview[];
  energy: EnergyEntry[];
  pauses: PauseEntry[]; // each time you chose "Back to my life" in the pause
  appPauses: AppPauseEntry[]; // the pause before games and apps you picked (Android)
  places: Place[]; // geo-achievements: private real-world pins
  water: WaterEntry[]; // hydration pace log (glasses per day)
  memories: MemoryNote[]; // memory jar: one line per day
  seals: DaySeal[]; // "done for the day" closing ritual
  bins: GoalBin[]; // seasonal savings bins ("Summer trip", "Running gear")
  debts: Debt[]; // quiet snowball: smallest first
  lightChecks: LightCheck[]; // morning light ritual
  sleepLogs: SleepLog[]; // sleep window
  screenLogs: ScreenLog[]; // screen-honesty slider
  books: Book[]; // physical reading tracker
  fixedBills: FixedBill[]; // exact recurring monthly commitments
  baseline?: DayZeroBaseline; // honest Day 0 snapshot
  settings: {
    theme: 'system' | 'light' | 'dark';
    accentPalette: AccentPalette;
    /** The color picked for the "Your color" theme. */
    customAccent?: string;
    reducedMotion: boolean;
    immersiveMode: boolean; // time-of-day ambient tinting (morning / afternoon / night)
    sunsetTime: string; // HH:mm digital sunset
    outdoorGoalMin: number;
    outsideNotify: boolean;
    notificationsEnabled: boolean; // native local / desktop notifications master switch
    guardEnabled: boolean; // evening wind-down guard
    softCurtainEnabled: boolean; // tuck Money/Plans away after digital sunset
    onboarded: boolean; // first-run flow done
    tourSeen: boolean; // guided spotlight tour shown
    locationLat?: number; // saved coords for offline golden-hour calculation
    locationLon?: number;
    contextMode: ContextMode;
    distractionSites: DistractionSite[]; // no longer used (the link interceptor is gone); kept so older saves load
    energyGoal: number; // 1-5
    interceptorEnabled: boolean; // no longer used (the link interceptor is gone); kept so older saves load
    focusGuardEnabled: boolean; // auto-suggest an interceptor pause when a focus block ends
    automationsEnabled: boolean; // master switch for quiet automations (rollover, shopping digest)
    waterGoal: number; // glasses per day (hydration pace bell)
    radarDays: number; // friendship radar window (days since last met)
    hourlyValueCents: number; // "my time is worth X/h" — powers the real-life value converter
    sleepGoalHours: number; // personal sleep target
    layoutDensity: 'comfortable' | 'compact'; // card realignment: spacious vs tight
    contentWidth: 'centered' | 'full'; // centered column vs edge-to-edge
    dashboardCards?: DashboardCards;
    placeAuto?: PlaceAuto; // automatic Home / Work / Commute / Outdoors switching
    appPause?: AppPauseSettings; // the pause before games and apps you picked (Android)
  };
}

export interface SavedPlace { lat: number; lon: number }

export interface PlaceAuto {
  enabled: boolean;
  useLocation: boolean; // phone: compare your position to saved Home / Work
  home?: SavedPlace;
  work?: SavedPlace;
  workDays: number[]; // 0 = Sunday … 6 = Saturday
  workStart: string; // HH:mm
  workEnd: string; // HH:mm
  commuteMin: number; // minutes before start / after end counted as commute
  manualUntil?: number; // epoch ms: a manual pick wins until then
}
