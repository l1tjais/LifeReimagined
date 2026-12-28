import type { AppData, DashboardCards, TodayLayout, TodayWidgetId } from '../../types';
import type { IconName } from '../../ui/bits';
import { DEFAULT_DASHBOARD_CARDS } from '../../lib/seed';

/** How a card sits on a wide screen: across the whole row, one column, or half a column (stacked in pairs). */
export type WidgetSize = 'full' | 'col' | 'half';

export interface TodayWidget {
  id: TodayWidgetId;
  name: string;
  desc: string;
  icon: IconName;
  size: WidgetSize;
  /** Shown while editing when the card has nothing to show right now. */
  whenHidden?: string;
}

export const TODAY_WIDGETS: TodayWidget[] = [
  { id: 'place', name: 'Where you are', desc: 'Home, Work, Commute or Out. Today adapts to it.', icon: 'MapPin', size: 'full' },
  { id: 'focus', name: 'Do this now', desc: 'The one thing worth doing next, with your rings.', icon: 'Sparkles', size: 'full' },
  { id: 'bigThing', name: 'One big thing', desc: 'Pick the one thing that would make today count.', icon: 'Flame', size: 'full' },
  { id: 'nextUp', name: 'Next up', desc: 'The next few things from your day.', icon: 'CalendarCheck', size: 'col', whenHidden: 'Tucked away in the evening' },
  { id: 'glance', name: 'One quick glance', desc: 'Week, a bill or dinner, whichever fits the time.', icon: 'Compass', size: 'full' },
  { id: 'rings', name: 'Ring row', desc: 'Water, weight, streak and energy in one line.', icon: 'Activity', size: 'full' },
  { id: 'week', name: 'Your week', desc: 'Seven days of outside time, energy and screens.', icon: 'Sun', size: 'col' },
  { id: 'spend', name: 'This month', desc: 'Where your money went this month.', icon: 'Wallet', size: 'half', whenHidden: 'Tucked away in the evening' },
  { id: 'tonight', name: 'Tonight', desc: 'Tonight’s dinner, or a nudge to plan one.', icon: 'ChefHat', size: 'half' },
  { id: 'energy', name: 'Energy', desc: 'Check in how you feel and keep the 7-day trail.', icon: 'Battery4', size: 'col' },
  { id: 'water', name: 'Water', desc: 'Glasses today, with a one-tap +1.', icon: 'GlassFilled', size: 'col' },
  { id: 'sleep', name: 'Sleep', desc: 'Last night’s sleep and a quick log.', icon: 'Bed', size: 'col' },
  { id: 'timeBack', name: 'Time you got back', desc: 'Less screen time this week, and what you did instead.', icon: 'Clock', size: 'col' },
  { id: 'reading', name: 'Reading', desc: 'The book you’re on and your page.', icon: 'Book', size: 'col' },
  { id: 'daySeal', name: 'Evening wrap-up', desc: 'Close the day with a press-and-hold.', icon: 'MoonStars', size: 'full', whenHidden: 'Shows up from 6 pm' },
];

const BY_ID = new Map(TODAY_WIDGETS.map((w) => [w.id, w]));
export const widgetInfo = (id: TodayWidgetId): TodayWidget => BY_ID.get(id)!;

export type LayoutKey = Exclude<keyof TodayLayout, 'mine'>;

/** What Today shows when you haven't arranged it yourself. Follows the older show/hide switches. */
export function defaultLayout(key: LayoutKey, cards?: Partial<DashboardCards>): TodayWidgetId[] {
  const c = { ...DEFAULT_DASHBOARD_CARDS, ...cards };
  const list: (TodayWidgetId | false)[] = key === 'phone'
    ? ['place', 'focus', 'bigThing', c.nextUp && 'nextUp', c.weekGlance && 'glance', c.daySeal && 'daySeal']
    : ['place', 'focus', 'bigThing', c.vitals && 'rings', c.nextUp && 'nextUp', c.weekGlance && 'week', c.weekGlance && 'spend', c.weekGlance && 'tonight', c.daySeal && 'daySeal'];
  return list.filter((x): x is TodayWidgetId => !!x);
}

/** Ready-made layouts, one tap away while editing. */
export interface Preset { id: string; name: string; desc: string; icon: IconName; list: TodayWidgetId[] }

export const PRESETS: Preset[] = [
  { id: 'workday', name: 'Workday', desc: 'Focus, your next things, water', icon: 'DeviceDesktop', list: ['place', 'focus', 'bigThing', 'nextUp', 'water', 'daySeal'] },
  { id: 'dayoff', name: 'Day off', desc: 'Outside, your week, dinner, a book', icon: 'Sun', list: ['place', 'bigThing', 'focus', 'week', 'tonight', 'reading', 'daySeal'] },
  { id: 'low', name: 'Low energy', desc: 'Just the gentle basics', icon: 'Battery', list: ['bigThing', 'energy', 'water', 'daySeal'] },
];

export const sameList = (a: TodayWidgetId[], b: TodayWidgetId[]): boolean => a.length === b.length && a.every((x, i) => x === b[i]);

export function cleanList(saved: unknown): TodayWidgetId[] | null {
  if (!Array.isArray(saved)) return null;
  const seen = new Set<TodayWidgetId>();
  return (saved as TodayWidgetId[]).filter((id) => BY_ID.has(id) && !seen.has(id) && !!seen.add(id));
}

/** The cards on Today for this screen, in order, with anything unknown or doubled left out. */
export function todayLayout(data: AppData, key: LayoutKey): TodayWidgetId[] {
  return cleanList(data.settings.todayLayout?.[key]) ?? defaultLayout(key, data.settings.dashboardCards);
}

/** Wide screens: pair up neighbouring half cards, so two of them share one column. */
export type WideCell = { ids: TodayWidgetId[]; size: 'full' | 'col'; span?: number };

export function wideCells(list: TodayWidgetId[], cols: number): WideCell[] {
  const cells: WideCell[] = [];
  for (const id of list) {
    const size = widgetInfo(id).size;
    const last = cells[cells.length - 1];
    if (size === 'half' && last && last.size === 'col' && last.ids.length === 1 && widgetInfo(last.ids[0]).size === 'half') {
      last.ids.push(id);
    } else {
      cells.push({ ids: [id], size: size === 'full' ? 'full' : 'col' });
    }
  }
  // A row of one-column cards that doesn't fill the width: the last one stretches, so nothing sits empty.
  let pos = 0;
  cells.forEach((cell, i) => {
    if (cell.size === 'full') { pos = 0; return; }
    pos = (pos % cols) + 1;
    const next = cells[i + 1];
    if ((!next || next.size === 'full') && pos < cols) cell.span = cols - pos + 1;
  });
  return cells;
}
