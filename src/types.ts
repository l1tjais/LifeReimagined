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
  tiny?: string; // the tiny version for bad days, e.g. "Walk to the corner and back"
  at?: string; // HH:mm you picked for it; when empty the app learns your usual time
}

export interface HabitCheck {
  id: string;
  habitId: string;
  date: string; // YYYY-MM-DD
  at?: string; // HH:mm when it was ticked (used to learn your usual time)
  tiny?: boolean; // done as the tiny version (still counts for the week and the streak)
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
  pot?: 'outing'; // paid from the going-out pot, so it doesn't eat into "safe to spend"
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

/** One class in the weekly school timetable. It repeats every week on its day. */
export interface SchoolClass {
  id: string;
  day: number; // 0 = Sunday … 6 = Saturday
  start: string; // HH:mm
  end: string; // HH:mm
  subject: string;
  room?: string;
  teacher?: string;
  color: string; // token key: 'accent' | 'sand' | 'good' | 'warn' | 'bad'
}

export interface Task {
  id: string;
  title: string;
  date?: string; // YYYY-MM-DD or undefined = someday
  time?: string; // HH:mm
  done: boolean;
  area: 'health' | 'money' | 'meals' | 'personal';
  /** A tiny first move for something that feels big ("Find the dentist's number"). */
  firstStep?: string;
  /** How many times it has slid to a later day. Only used to offer a smaller first step. */
  moved?: number;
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
  hours: number; // screen hours (1 decimal)
  auto?: boolean; // filled in from the phone; a number you set by hand leaves this off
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

/** Small ways to tune the Calm look. Every field missing means the Calm default. */
export interface LookSettings {
  /** The "Do this now" tile and the main color of buttons and links. */
  main?: 'navy' | 'pine' | 'plum' | 'ocean' | 'ember' | 'graphite';
  /** The three rings: bright (default), soft pastel, or warm sunset tones. */
  rings?: 'bright' | 'soft' | 'warm';
  /** The light background: cool grey (default) or warm stone. */
  canvas?: 'cool' | 'warm';
  /** Dark mode: deep blue (default) or true black. */
  dark?: 'blue' | 'black';
  /** After digital sunset: no change (default), go dark, or go dark and fade the colors. */
  evening?: 'off' | 'dark' | 'grey';
}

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

/** One tap on "How do you feel?". Several a day is fine. */
export interface MoodEntry {
  id: string;
  date: string; // YYYY-MM-DD
  at: string; // HH:mm
  level: 1 | 2 | 3 | 4 | 5; // 1 rough, 5 great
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
  outingFrom?: 'pause' | 'today'; // where the outing was started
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

/** One small outing a day: what was picked for the day, whether you went, and the photo from outside. */
export interface OutingDay {
  date: string; // YYYY-MM-DD
  title: string;
  placeId?: string;
  done?: boolean;
  photo?: string; // idb: reference to a photo taken outside that day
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
  dayOfMonth?: number; // 1-31 (a day past the end of a short month falls on its last day)
  paidMonth?: string; // YYYY-MM: marked paid for that month, so the heads-up goes quiet
}

/** Something you want to buy, waiting a day (or more) before you decide. */
export interface WantItem {
  id: string;
  name: string;
  priceCents: number;
  category: string;
  addedAt: number; // epoch ms
  waitHours: number; // 24, 72 or 168
  decided?: 'bought' | 'skipped';
  decidedOn?: string; // YYYY-MM-DD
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

/** A card that can sit on Today. */
export type TodayWidgetId =
  | 'place' | 'focus' | 'bigThing' | 'nextUp' | 'glance' | 'rings' | 'week' | 'spend'
  | 'tonight' | 'energy' | 'water' | 'sleep' | 'reading' | 'daySeal';

/** Which cards are on Today, top to bottom. Phone and wide screens keep their own list. */
export interface TodayLayout {
  phone?: TodayWidgetId[];
  wide?: TodayWidgetId[];
  /** A layout you saved yourself, to switch back to in one tap. */
  mine?: TodayWidgetId[];
}

/** The one thing that would make today count, picked in the morning. */
export interface BigThing {
  date: string; // YYYY-MM-DD
  text: string;
  doneAt?: string; // ISO timestamp
}

/** What you told the app about yourself, and what you said about what it noticed. Stays on this device. */
export interface AboutYou {
  /** Learn from what you log. Missing means on. What you typed in yourself is always used. */
  learning?: boolean;
  lifts?: string[]; // what lifts you when you feel flat
  pulls?: string[]; // what pulls you in (games, short videos, scrolling…)
  outside?: string[]; // what you like doing outside
  hardTimes?: string[]; // when it's hardest to stay off screens
  goals?: string[]; // what you're working toward right now
  bestTime?: 'morning' | 'afternoon' | 'evening' | 'changes'; // when you have the most energy
  /** Patterns you said are you ("That's me"), by id. */
  confirmed?: string[];
  /** Patterns you said aren't you ("Not really"), by id. They stay hidden. */
  dismissed?: string[];
  /** Questions you skipped, so they aren't asked again for a while: id → day skipped. */
  skipped?: Record<string, string>;
  /** Offers you took or waved off, so they stay quiet for a while: key → day. */
  snoozed?: Record<string, string>;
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
  moods: MoodEntry[]; // one-tap mood check-ins
  pauses: PauseEntry[]; // each time you chose "Back to my life" in the pause
  appPauses: AppPauseEntry[]; // the pause before games and apps you picked (Android)
  places: Place[]; // geo-achievements: private real-world pins
  water: WaterEntry[]; // hydration pace log (glasses per day)
  memories: MemoryNote[]; // memory jar: one line per day
  outings: OutingDay[]; // one small outing a day (only used when dailyOutingGoal is on)
  seals: DaySeal[]; // "done for the day" closing ritual
  bins: GoalBin[]; // seasonal savings bins ("Summer trip", "Running gear")
  debts: Debt[]; // quiet snowball: smallest first
  lightChecks: LightCheck[]; // morning light ritual
  sleepLogs: SleepLog[]; // sleep window
  screenLogs: ScreenLog[]; // screen-honesty slider
  books: Book[]; // physical reading tracker
  fixedBills: FixedBill[]; // exact recurring monthly commitments
  wants: WantItem[]; // "wait a day before buying" list
  schoolClasses: SchoolClass[]; // the weekly school timetable (Plans → School)
  baseline?: DayZeroBaseline; // honest Day 0 snapshot
  about?: AboutYou; // what you told the app about yourself (Life → About you)
  settings: {
    theme: 'system' | 'light' | 'dark';
    accentPalette: AccentPalette;
    /** The color picked for the "Your color" theme. */
    customAccent?: string;
    /** Tweaks to the Calm look (main color, rings, background, dark style, evening). */
    look?: LookSettings;
    reducedMotion: boolean;
    tinyDay?: string; // YYYY-MM-DD: "rough day" is on, so habits show their tiny versions
    /** Soft sounds on taps, switches and finished things. Missing means on. */
    sounds?: boolean;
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
    // Subscriptions you said you cancelled (lower-case title + the day you said so).
    // Past payments stay in your history; a payment after that day brings it back.
    cancelledSubs?: { key: string; on: string }[];
    sleepGoalHours: number; // personal sleep target
    layoutDensity: 'comfortable' | 'compact'; // card realignment: spacious vs tight
    contentWidth: 'centered' | 'full'; // centered column vs edge-to-edge
    dashboardCards?: DashboardCards;
    todayLayout?: TodayLayout;
    bigThing?: BigThing;
    placeAuto?: PlaceAuto; // automatic Home / Work / Commute / Outdoors switching
    dailyOutingGoal?: boolean; // one small outing a day (Life); missing means off
    appPause?: AppPauseSettings; // the pause before games and apps you picked (Android)
    billHeadsUpDays?: number; // remind this many days before a bill (0 = off; unset = 2)
    outingPotCents?: number; // money set aside each month for going out (0/unset = no pot)
    weekPlannedFor?: string; // Monday (YYYY-MM-DD) of the last week planned with "Plan the week"
    /** Days without school: a break until a date, and single days off. */
    schoolOff?: { until?: string; days?: string[] };
    /** Parts of the app you switched off (Settings > What you use). Missing means on; nothing is deleted. */
    features?: Partial<Record<string, boolean>>;
    phoneBar?: 'life' | 'classic'; // phone bottom bar: Today, Life, +, Health, Money (new) or Today, Health, +, Money, Plans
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
