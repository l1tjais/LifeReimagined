// The thinking behind the pause: what real thing to offer right now, which
// small step fits what you're putting off, and the gentle weekly look back.
// It only ever suggests things the app actually knows (your places, people,
// plans and books) or ideas that are true anywhere. It never makes up a place.
import type { AppData, AppPauseEntry, PauseNeed } from '../../types';
import type { IconName } from '../../ui/bits';
import { addDays, isPastSunset, lastNDays, todayISO } from '../../lib/date';
import { buildDay, fmtMinute, solarToday } from '../../lib/dayplan';
import { featureOn } from '../../lib/features';

export interface RealThing {
  kind: 'place' | 'walk' | 'person' | 'task' | 'lift' | 'tea';
  icon: IconName;
  eyebrow: string;
  title: string;
  body: string;
  cta: string;
  placeId?: string;
  personId?: string;
  taskTitle?: string;
}

const minuteOf = (d: Date) => d.getHours() * 60 + d.getMinutes();

/** When the light goes, if we know where you are. Never guessed from a default city. */
export function lightLeft(data: AppData, now: Date): { daylight: boolean; sunsetMin: number | null } {
  const known = data.settings.locationLat !== undefined && data.settings.locationLon !== undefined;
  const nowMin = minuteOf(now);
  if (known) {
    const solar = solarToday(data, now);
    if (solar) return { daylight: nowMin >= solar.sunriseMin && nowMin < solar.sunsetMin - 10, sunsetMin: solar.sunsetMin };
  }
  return { daylight: now.getHours() >= 8 && now.getHours() < 17, sunsetMin: null };
}

export function outsideMinutesToday(data: AppData): number {
  const t = todayISO();
  return data.outdoor.filter((o) => o.date === t).reduce((s, o) => s + o.minutes, 0);
}

function daysSince(iso: string | undefined, today: string): number | null {
  if (!iso) return null;
  return Math.round((new Date(today + 'T12:00:00').getTime() - new Date(iso + 'T12:00:00').getTime()) / 86400000);
}

/** People you've saved, the ones you haven't talked to longest first. */
export function peopleToReach(data: AppData): { id: string; name: string; line: string }[] {
  const t = todayISO();
  if (!featureOn(data, 'life.people')) return []; // switched off in Settings > What you use
  return data.people
    .map((p) => ({ p, since: daysSince(p.lastContact, t) }))
    .sort((a, b) => (b.since ?? 999) - (a.since ?? 999))
    .map(({ p, since }) => ({
      id: p.id,
      name: p.name,
      line: since === null ? 'Not in touch yet' : since === 0 ? 'Talked today' : since === 1 ? 'Last talked yesterday' : `Last talked ${since} days ago`,
    }));
}

const PLACE_ICON: Record<string, IconName> = { park: 'Trees', library: 'Book', gym: 'Activity', market: 'ShoppingCart', cafe: 'MapPin', food: 'ChefHat', sight: 'Compass', other: 'MapPin' };
export const placeIcon = (kind: string): IconName => PLACE_ICON[kind] ?? 'MapPin';

/** Your saved places, the one you've been away from longest first, parks before the rest. */
export function placesToGo(data: AppData) {
  const t = todayISO();
  return data.places
    .slice()
    .sort((a, b) => {
      const pa = a.kind === 'park' ? 1 : 0;
      const pb = b.kind === 'park' ? 1 : 0;
      if (pa !== pb) return pb - pa;
      return (daysSince(b.lastVisit, t) ?? 999) - (daysSince(a.lastVisit, t) ?? 999);
    })
    .map((p) => ({
      ...p,
      line: p.status === 'want' ? 'On your want-to-try list' : p.visits > 0 ? `You've been ${p.visits} time${p.visits === 1 ? '' : 's'}` : 'Somewhere you saved',
    }));
}

/** The one real thing shown first on the pause (version B). */
export function realThingNow(data: AppData, now = new Date(), feed = false): RealThing {
  const stillThere = feed ? 'It will still be there.' : 'The game will still be here.';
  const { daylight, sunsetMin } = lightLeft(data, now);
  const dark = !daylight || isPastSunset(data.settings.sunsetTime, now);
  const light = sunsetMin !== null ? ` Light until ${fmtMinute(sunsetMin)}.` : '';
  const outMin = outsideMinutesToday(data);
  const outLine = outMin === 0 ? "You haven't been outside yet today." : `${outMin} minutes outside so far today.`;

  if (!dark) {
    const place = placesToGo(data)[0];
    if (place) {
      return {
        kind: 'place', icon: placeIcon(place.kind), eyebrow: 'Right now',
        title: `Go to ${place.name}?`,
        body: `${place.line}. ${outLine}${light} ${stillThere}`,
        cta: "I'll go", placeId: place.id,
      };
    }
    return {
      kind: 'walk', icon: 'Walk', eyebrow: 'Right now',
      title: 'Step outside for 10 minutes',
      body: `Around the block and back. ${outLine}${light} ${stillThere}`,
      cta: "I'll go",
    };
  }

  const person = peopleToReach(data).find((p) => p.line !== 'Talked today');
  if (person) {
    return {
      kind: 'person', icon: 'Message', eyebrow: 'Right now',
      title: `Send ${person.name} a message?`,
      body: `${person.line}. Just a "hey, how are you". It takes a minute.`,
      cta: 'I sent it', personId: person.id,
    };
  }

  const nowMin = minuteOf(now);
  const task = buildDay(data, now).find((i) => i.kind === 'task' && !i.done && (i.minute === null || i.minute >= nowMin - 60));
  if (task) {
    const first = data.tasks.find((k) => k.id === task.taskId)?.firstStep;
    return {
      kind: 'task', icon: 'Check', eyebrow: 'Still on today',
      title: task.title,
      body: first ? `Your first step: ${first} Just five minutes. That counts.` : 'Do just the first five minutes of it. That counts.',
      cta: 'Start 5 minutes', taskTitle: task.title,
    };
  }

  const lift = data.about?.lifts?.[0];
  if (lift) {
    return {
      kind: 'lift', icon: 'Heart', eyebrow: 'Right now',
      title: `${lift}?`,
      body: `You said this lifts you when you feel flat. ${stillThere}`,
      cta: "I'll do it",
    };
  }

  return {
    kind: 'tea', icon: 'Leaf', eyebrow: 'Right now',
    title: 'Make a cup of tea first',
    body: `Five minutes away from the screen, then decide. ${stillThere}`,
    cta: "I'll make one",
  };
}

// ---------- One small step ----------
export interface StepTopic { key: string; label: string; step: string; smaller: string }

export function stepTopics(data: AppData): StepTopic[] {
  const book = data.books.find((b) => !b.finishedAt);
  return [
    { key: 'work', label: 'Work stuff', step: 'Open your work list and pick one thing.', smaller: 'Just open the list. Picking can wait.' },
    { key: 'tidy', label: 'Tidying up', step: 'Clear one surface. Only one.', smaller: 'Put away three things. Then stop.' },
    { key: 'move', label: 'Moving my body', step: 'Put your shoes on and walk to the door.', smaller: 'Stand up and stretch for one minute.' },
    { key: 'healthy', label: 'Something healthy', step: 'Drink a glass of water and stretch for two minutes.', smaller: 'Fill a glass of water. That is the whole step.' },
    { key: 'grow', label: 'Growing, learning', step: book ? `Read two pages of ${book.title}.` : 'Read two pages of a book.', smaller: book ? `Open ${book.title} and read one paragraph.` : 'Read one paragraph of anything on paper.' },
    { key: 'cook', label: 'Cooking', step: 'Look in the fridge and decide what you will eat tonight.', smaller: 'Take one thing out for later.' },
    { key: 'message', label: 'A message I owe', step: 'Write the first line of it. You can send it later.', smaller: 'Open the chat. Writing can wait.' },
  ];
}

export const OTHER_STEP = { step: 'Do the first two minutes of it, then decide if you want to keep going.', smaller: 'Write down what the very first move would be.' };

// ---------- Late at night ----------
/** Late evening, and the pause has already come up tonight. */
export function isLateAgain(data: AppData, now = new Date()): boolean {
  const h = now.getHours();
  const late = h >= 21 || h < 4;
  if (!late) return false;
  const t = todayISO();
  const tonight = data.appPauses.filter((p) => p.date === t && p.at >= '19:00').length;
  const pastMidnight = h < 4 ? data.appPauses.filter((p) => p.date === addDays(t, -1) && p.at >= '19:00').length : 0;
  return tonight + pastMidnight >= 1;
}

// ---------- The weekly look back ----------
const NEED_LABEL: Record<PauseNeed, string> = {
  outside: 'Bored',
  lonely: 'Lonely',
  rest: 'Needed rest',
  tired: 'Tired',
  avoid: 'Avoiding something',
  mind: 'Something on my mind',
  play: 'Just wanted to play',
  skip: "Didn't say",
  back: 'Turned back',
};

const NEED_COLOR: Record<PauseNeed, string> = {
  outside: 'var(--good)', lonely: 'var(--good)', rest: 'var(--accent)', tired: 'var(--accent)',
  avoid: 'var(--ring-habits, var(--accent))', mind: 'var(--ring-habits, var(--accent))', play: 'var(--sand)', skip: 'var(--text-muted)', back: 'var(--good)',
};

const HELPED: Record<NonNullable<AppPauseEntry['helped']>, { label: string; icon: IconName }> = {
  went: { label: 'Going outside', icon: 'Trees' },
  rested: { label: 'A real rest', icon: 'Moon' },
  step: { label: 'One small step', icon: 'Shoe' },
  reached: { label: 'Reaching out to someone', icon: 'Message' },
  stopped: { label: 'Stopping when time was up', icon: 'Gamepad' },
  noted: { label: 'Writing it down', icon: 'Notes' },
  back: { label: 'Turning back after one breath', icon: 'Leaf' },
};

const amountWord = (n: number, max: number) => (n === max ? 'most' : n / max >= 0.6 ? 'often' : n / max >= 0.3 ? 'some' : 'a little');
const timesWord = (n: number) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);

export interface LookBack {
  reasons: { label: string; word: string; share: number; color: string }[];
  window: string | null;
  helped: { label: string; icon: IconName; when: string }[];
  idea: { text: string; taskTitle: string; time: string } | null;
}

export function lookBack(data: AppData, today = todayISO()): LookBack | null {
  const days = new Set(lastNDays(7, today));
  const week = data.appPauses.filter((p) => days.has(p.date));
  if (week.length < 3) return null;

  // Bored and lonely both came from the same answer in the pause; keep them apart only when it was said.
  const counts = new Map<PauseNeed, number>();
  for (const p of week) counts.set(p.need, (counts.get(p.need) ?? 0) + 1);
  const named = [...counts.entries()].filter(([k]) => k !== 'skip' && k !== 'back').sort((a, b) => b[1] - a[1]);
  const max = named[0]?.[1] ?? 1;
  const reasons = named.slice(0, 4).map(([k, n]) => ({ label: NEED_LABEL[k], word: amountWord(n, max), share: n / max, color: NEED_COLOR[k] }));

  // The two-hour window it came up most.
  const buckets = new Map<number, number>();
  for (const p of week) {
    const h = parseInt(p.at.slice(0, 2), 10);
    if (Number.isNaN(h)) continue;
    const b = Math.floor(h / 2) * 2;
    buckets.set(b, (buckets.get(b) ?? 0) + 1);
  }
  const top = [...buckets.entries()].sort((a, b) => b[1] - a[1])[0];
  const window = top && top[1] >= 2 ? `Mostly between ${String(top[0]).padStart(2, '0')}:00 and ${String((top[0] + 2) % 24).padStart(2, '0')}:00.` : null;

  const helpedCounts = new Map<NonNullable<AppPauseEntry['helped']>, number>();
  for (const p of week) if (p.helped) helpedCounts.set(p.helped, (helpedCounts.get(p.helped) ?? 0) + 1);
  const helped = [...helpedCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, n]) => ({ ...HELPED[k], when: timesWord(n) }));

  let idea: LookBack['idea'] = null;
  if (top) {
    const startH = top[0];
    const part = startH < 12 ? 'Mornings' : startH < 17 ? 'Afternoons' : 'Evenings';
    const topNeed = named[0]?.[0];
    const time = `${String(startH).padStart(2, '0')}:30`;
    if (topNeed === 'avoid') {
      const what = week.filter((p) => p.avoiding).map((p) => p.avoiding!)[0];
      idea = { text: `${part} are the hard part. Plan 5 minutes on ${what ? what.toLowerCase() : 'what you keep putting off'} at ${time}?`, taskTitle: `5 minutes: ${what ?? 'the thing I keep putting off'}`, time };
    } else if (startH >= 21 || startH < 4) {
      idea = { text: `Late nights are the hard part. Plan to put the phone away at ${time}?`, taskTitle: 'Phone away, wind down', time };
    } else {
      idea = { text: `${part} are the hard part. Plan a short walk at ${time}?`, taskTitle: 'Short walk outside', time };
    }
  }
  return { reasons, window, helped, idea };
}
